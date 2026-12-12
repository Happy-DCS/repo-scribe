import Anthropic from "@anthropic-ai/sdk";

import { execute } from "./db";

const PRICES_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
    "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const OPENAI_URL = "https://api.openai.com/v1";
const REMOTE_TIMEOUT_MS = 3 * 60 * 1000;
const LOCAL_TIMEOUT_MS = 10 * 60 * 1000;

export type Usage = {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
};

export type JsonFormat = { type: "json_schema"; schema: Record<string, unknown> };

export type CallResult = {
    text: string;
    model: string;
    stopReason: "end_turn" | "max_tokens" | string | null;
    usage: Usage;
    costUsd: number | null;
};

export type CallOptions = {
    model: string;
    system: string;
    content: string;
    effort?: "low" | "medium" | "high";
    format?: JsonFormat;
    maxTokens?: number;
};

const globalForClients = globalThis as unknown as { anthropicClients?: Map<string, Anthropic> };
const clients = (globalForClients.anthropicClients ??= new Map());

function anthropic(apiKey: string): Anthropic {
    let client = clients.get(apiKey);
    if (!client) {
        client = new Anthropic({ apiKey });
        clients.set(apiKey, client);
    }
    return client;
}

export function estimateCost(model: string, usage: Usage): number | null {
    const price = PRICES_PER_MTOK[model];
    if (!price) return null;
    const cost =
        (usage.input_tokens ?? 0) * price.input +
        (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite +
        (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
        (usage.output_tokens ?? 0) * price.output;
    return cost / 1_000_000;
}

export async function recordUsage(entry: {
    feature: string;
    model: string;
    repoId: number | null;
    usage: Usage;
    costUsd: number | null;
    stopReason: string | null;
}) {
    await execute(
        `INSERT INTO llm_usage (feature, model, repo_id, input_tokens, output_tokens, cache_creation_input_tokens,
                                cache_read_input_tokens, cost_usd, stop_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            entry.feature,
            entry.model.slice(0, 60),
            entry.repoId,
            entry.usage.input_tokens ?? 0,
            entry.usage.output_tokens ?? 0,
            entry.usage.cache_creation_input_tokens ?? 0,
            entry.usage.cache_read_input_tokens ?? 0,
            entry.costUsd,
            entry.stopReason?.slice(0, 30) ?? null,
            new Date(),
        ],
    ).catch((err: Error) => console.error("LLM 사용 기록 실패:", err.message));
}

export async function callClaude(apiKey: string, options: CallOptions): Promise<CallResult> {
    const { model, system, content, effort = "medium", format } = options;
    const params = {
        model,
        max_tokens: options.maxTokens ?? 16000,
        system,
        messages: [{ role: "user" as const, content }],
        output_config: format ? { effort, format } : { effort },
    };
    const client = anthropic(apiKey);
    const message = FALLBACK_MODELS.has(model)
        ? await client.beta.messages
              .stream({ ...params, betas: [FALLBACK_BETA], fallbacks: "default" } as never)
              .finalMessage()
        : await client.messages.stream(params as never).finalMessage();

    const servedModel = message.model ?? model;
    const usage = message.usage as Usage;
    return {
        text: message.content
            .filter((block) => block.type === "text")
            .map((block) => (block as { text: string }).text)
            .join(""),
        model: servedModel,
        stopReason: message.stop_reason,
        usage,
        costUsd: estimateCost(servedModel, usage),
    };
}

export async function callOpenAiCompatible(
    target: { baseUrl: string | null; apiKey: string | null; local: boolean },
    options: CallOptions,
): Promise<CallResult> {
    const baseUrl = (target.baseUrl ?? OPENAI_URL).replace(/\/+$/, "");
    const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(target.apiKey ? { Authorization: `Bearer ${target.apiKey}` } : {}),
        },
        body: JSON.stringify({
            model: options.model,
            messages: [
                { role: "system", content: options.system },
                { role: "user", content: options.content },
            ],
            ...(options.maxTokens ? { max_completion_tokens: options.maxTokens } : {}),
            ...(options.format
                ? {
                      response_format: {
                          type: "json_schema",
                          json_schema: { name: "output", schema: options.format.schema, strict: true },
                      },
                  }
                : {}),
        }),
        signal: AbortSignal.timeout(target.local ? LOCAL_TIMEOUT_MS : REMOTE_TIMEOUT_MS),
    });
    if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 200);
        throw new Error(`응답 ${response.status}${detail ? `: ${detail}` : ""}`);
    }

    const data = (await response.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = data.choices?.[0];
    const finish = choice?.finish_reason ?? null;
    return {
        text: choice?.message?.content ?? "",
        model: data.model ?? options.model,
        stopReason: finish === "stop" ? "end_turn" : finish === "length" ? "max_tokens" : finish,
        usage: { input_tokens: data.usage?.prompt_tokens ?? 0, output_tokens: data.usage?.completion_tokens ?? 0 },
        costUsd: target.local ? 0 : null,
    };
}

export async function countClaudeTokens(apiKey: string, model: string, system: string, content: string) {
    const result = await anthropic(apiKey).messages.countTokens({
        model,
        system,
        messages: [{ role: "user", content }],
    });
    return result.input_tokens;
}
