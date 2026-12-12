import Anthropic from "@anthropic-ai/sdk";

import { execute } from "./db";

const PRICES_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
    "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const DEFAULT_MAX_TOKENS = 16000;

export type Usage = {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
};

export type JsonFormat = { type: "json_schema"; schema: Record<string, unknown> };

export type GenerateResult = { text: string; model: string; stopReason: string | null; usage: Usage; costUsd: number };

const globalForClient = globalThis as unknown as { anthropic?: Anthropic };

function client(): Anthropic {
    globalForClient.anthropic ??= new Anthropic();
    return globalForClient.anthropic;
}

export function estimateCost(model: string, usage: Usage): number {
    const price = PRICES_PER_MTOK[model];
    if (!price) return 0;
    const cost =
        (usage.input_tokens ?? 0) * price.input +
        (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite +
        (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
        (usage.output_tokens ?? 0) * price.output;
    return cost / 1_000_000;
}

async function recordUsage(
    feature: string,
    model: string,
    repoId: number | null,
    usage: Usage,
    costUsd: number,
    stopReason: string | null,
) {
    await execute(
        `INSERT INTO llm_usage (feature, model, repo_id, input_tokens, output_tokens, cache_creation_input_tokens,
                                cache_read_input_tokens, cost_usd, stop_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            feature,
            model,
            repoId,
            usage.input_tokens ?? 0,
            usage.output_tokens ?? 0,
            usage.cache_creation_input_tokens ?? 0,
            usage.cache_read_input_tokens ?? 0,
            costUsd,
            stopReason,
            new Date(),
        ],
    );
}

export async function generate(options: {
    feature: string;
    model: string;
    system: string;
    content: string;
    effort?: "low" | "medium" | "high";
    format?: JsonFormat;
    repoId?: number | null;
    maxTokens?: number;
}): Promise<GenerateResult> {
    const { feature, model, system, content, effort = "medium", format, repoId = null } = options;
    const params = {
        model,
        max_tokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
        system,
        messages: [{ role: "user" as const, content }],
        output_config: format ? { effort, format } : { effort },
    };

    const message = FALLBACK_MODELS.has(model)
        ? await client()
              .beta.messages.stream({ ...params, betas: [FALLBACK_BETA], fallbacks: "default" } as never)
              .finalMessage()
        : await client()
              .messages.stream(params as never)
              .finalMessage();

    const servedModel = message.model ?? model;
    const text = message.content
        .filter((block) => block.type === "text")
        .map((block) => (block as { text: string }).text)
        .join("");
    const usage = message.usage as Usage;
    const costUsd = estimateCost(servedModel, usage);

    await recordUsage(feature, servedModel, repoId, usage, costUsd, message.stop_reason).catch((err: Error) =>
        console.error("LLM 사용 기록 실패:", err.message),
    );
    return { text, model: servedModel, stopReason: message.stop_reason, usage, costUsd };
}

export async function countTokens(model: string, system: string, content: string): Promise<number> {
    const result = await client().messages.countTokens({ model, system, messages: [{ role: "user", content }] });
    return result.input_tokens;
}
