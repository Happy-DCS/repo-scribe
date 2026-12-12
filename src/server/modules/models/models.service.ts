import { env } from "@/server/lib/env";
import {
    callClaude,
    callOpenAiCompatible,
    countClaudeTokens,
    estimateCost,
    recordUsage,
    type CallResult,
    type JsonFormat,
} from "@/server/lib/llm";

import { KIND_LABEL, listActiveConnections, type ActiveConnection } from "../settings/settings.service";

export type Step = "log" | "notes";

export type GenerateResult = CallResult & { connection: string };

const CHARS_PER_TOKEN = 2.5;

export class NoConnectionError extends Error {
    constructor() {
        super("사용할 모델 연결이 없습니다. 설정에서 연결을 추가하고 사용으로 켜 주세요.");
    }
}

async function connections(): Promise<ActiveConnection[]> {
    const active = await listActiveConnections();
    if (active.length > 0) return active;

    const envKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!envKey) throw new NoConnectionError();
    return [
        {
            id: null,
            kind: "claude",
            name: ".env.local",
            apiKey: envKey,
            baseUrl: null,
            modelLog: env.modelLog,
            modelNotes: env.modelNotes,
        },
    ];
}

function modelFor(connection: ActiveConnection, step: Step): string {
    return step === "log" ? connection.modelLog : connection.modelNotes;
}

function usageModel(connection: ActiveConnection, model: string): string {
    return connection.kind === "claude" ? model : `${connection.kind}:${model}`;
}

function checkJson(text: string, format: JsonFormat) {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const required = (format.schema.required as string[] | undefined) ?? [];
    const missing = required.filter((key) => !(key in parsed));
    if (missing.length > 0) throw new Error(`JSON 형식이 맞지 않습니다 (빠진 항목: ${missing.join(", ")})`);
}

async function call(
    connection: ActiveConnection,
    step: Step,
    options: Omit<Parameters<typeof callClaude>[1], "model">,
) {
    const model = modelFor(connection, step);
    if (connection.kind === "claude") {
        if (!connection.apiKey) throw new Error("API 키가 없습니다");
        return callClaude(connection.apiKey, { ...options, model });
    }
    if (connection.kind === "local" && !connection.baseUrl) throw new Error("서버 주소가 없습니다");
    if (connection.kind === "openai" && !connection.apiKey) throw new Error("API 키가 없습니다");
    return callOpenAiCompatible(
        {
            baseUrl: connection.kind === "local" ? connection.baseUrl : null,
            apiKey: connection.apiKey,
            local: connection.kind === "local",
        },
        { ...options, model },
    );
}

export async function firstSuccessful<T>(
    list: ActiveConnection[],
    attempt: (connection: ActiveConnection) => Promise<T>,
): Promise<{ value: T; connection: ActiveConnection }> {
    const failures: string[] = [];
    for (const connection of list) {
        try {
            return { value: await attempt(connection), connection };
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            failures.push(`${connection.name}(${KIND_LABEL[connection.kind]}): ${message}`);
            console.error(`[모델] ${connection.name} 실패, 다음 연결로:`, message);
        }
    }
    throw new Error(`모든 모델 연결이 실패했습니다 — ${failures.join(" / ")}`);
}

export function checkResult(result: CallResult, format?: JsonFormat) {
    if (result.stopReason !== "end_turn") throw new Error(`응답이 끝까지 오지 않았습니다 (${result.stopReason})`);
    if (format) checkJson(result.text, format);
}

export async function generate(options: {
    feature: string;
    step: Step;
    system: string;
    content: string;
    effort?: "low" | "medium" | "high";
    format?: JsonFormat;
    repoId?: number | null;
    maxTokens?: number;
}): Promise<GenerateResult> {
    const { feature, step, format, repoId = null, ...rest } = options;
    const { value, connection } = await firstSuccessful(await connections(), async (connection) => {
        const result = await call(connection, step, { ...rest, format });
        await recordUsage({
            feature,
            model: usageModel(connection, result.model),
            repoId,
            usage: result.usage,
            costUsd: result.costUsd,
            stopReason: result.stopReason,
        });
        checkResult(result, format);
        return result;
    });
    return { ...value, connection: connection.name };
}

export type TokenEstimate = { model: string; connection: string; input: number; exact: boolean };

export async function estimateInput(step: Step, system: string, content: string): Promise<TokenEstimate> {
    const [primary] = await connections();
    const model = modelFor(primary, step);
    if (primary.kind === "claude" && primary.apiKey) {
        return {
            model,
            connection: primary.name,
            input: await countClaudeTokens(primary.apiKey, model, system, content),
            exact: true,
        };
    }
    return {
        model: usageModel(primary, model),
        connection: primary.name,
        input: Math.ceil((system.length + content.length) / CHARS_PER_TOKEN),
        exact: false,
    };
}

export async function estimateCostFor(step: Step, input: number, output: number): Promise<number | null> {
    const [primary] = await connections();
    if (primary.kind === "local") return 0;
    if (primary.kind === "openai") return null;
    return estimateCost(modelFor(primary, step), { input_tokens: input, output_tokens: output });
}
