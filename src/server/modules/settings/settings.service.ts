import { decrypt, encrypt } from "@/server/lib/crypto";
import { execute, getDb, queryRows } from "@/server/lib/db";

export const CLAUDE_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export const KINDS = ["claude", "openai", "local"] as const;

export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = {
    claude: "Claude",
    openai: "OpenAI",
    local: "로컬 모델",
};

const KIND_DEFAULTS: Record<Kind, { modelLog: string | null; modelNotes: string | null }> = {
    claude: { modelLog: "claude-sonnet-5-5", modelNotes: "claude-haiku-5-5" },
    openai: { modelLog: null, modelNotes: null },
    local: { modelLog: null, modelNotes: null },
};

type ConnectionRow = {
    id: number;
    kind: Kind;
    name: string;
    enabled: number;
    priority: number;
    api_key_encrypted: string | null;
    base_url: string | null;
    model_log: string | null;
    model_notes: string | null;
    updated_at: Date;
};

export type ConnectionView = {
    id: number;
    kind: Kind;
    name: string;
    enabled: boolean;
    priority: number;
    keyHint: string | null;
    baseUrl: string;
    modelLog: string;
    modelNotes: string;
    updatedAt: Date;
};

export type ConnectionInput = {
    id: number;
    name: string;
    enabled: boolean;
    priority: number;
    apiKey: string | null;
    clearKey: boolean;
    baseUrl: string | null;
    modelLog: string | null;
    modelNotes: string | null;
};

function keyHint(encrypted: string | null): string | null {
    if (!encrypted) return null;
    try {
        return `…${decrypt(encrypted).slice(-4)}`;
    } catch {
        return "복호화 실패 (다시 입력 필요)";
    }
}

export async function listConnections(): Promise<ConnectionView[]> {
    const rows = await queryRows<ConnectionRow>("SELECT * FROM model_connections ORDER BY priority, id");
    return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        name: row.name,
        enabled: Boolean(row.enabled),
        priority: row.priority,
        keyHint: keyHint(row.api_key_encrypted),
        baseUrl: row.base_url ?? "",
        modelLog: row.model_log ?? "",
        modelNotes: row.model_notes ?? "",
        updatedAt: row.updated_at,
    }));
}

export async function addConnection(kind: Kind): Promise<number> {
    const [stats] = await queryRows<{ last: number | null; sameKind: number }>(
        "SELECT MAX(priority) AS last, SUM(kind = ?) AS sameKind FROM model_connections",
        [kind],
    );
    const sameKind = Number(stats.sameKind ?? 0);
    const suffix = sameKind > 0 ? ` ${sameKind + 1}` : "";
    const now = new Date();
    const defaults = KIND_DEFAULTS[kind];
    const result = await execute(
        `INSERT INTO model_connections (kind, name, enabled, priority, model_log, model_notes, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
        [kind, `${KIND_LABEL[kind]}${suffix}`, (stats.last ?? 0) + 1, defaults.modelLog, defaults.modelNotes, now, now],
    );
    return result.insertId;
}

export async function deleteConnection(id: number) {
    await execute("DELETE FROM model_connections WHERE id = ?", [id]);
}

export async function saveConnections(inputs: ConnectionInput[]) {
    const current = new Map(
        (await queryRows<ConnectionRow>("SELECT * FROM model_connections")).map((row) => [row.id, row]),
    );
    const now = new Date();
    const connection = await getDb().getConnection();
    try {
        await connection.beginTransaction();
        for (const input of inputs) {
            const row = current.get(input.id);
            if (!row) continue;
            const key = input.clearKey ? null : input.apiKey ? encrypt(input.apiKey) : row.api_key_encrypted;
            await connection.execute(
                `UPDATE model_connections SET name = ?, enabled = ?, priority = ?, api_key_encrypted = ?, base_url = ?,
                        model_log = ?, model_notes = ?, updated_at = ? WHERE id = ?`,
                [
                    input.name,
                    input.enabled ? 1 : 0,
                    input.priority,
                    key,
                    input.baseUrl,
                    input.modelLog,
                    input.modelNotes,
                    now,
                    input.id,
                ],
            );
        }
        await connection.commit();
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
}

export type ActiveConnection = {
    id: number | null;
    kind: Kind;
    name: string;
    apiKey: string | null;
    baseUrl: string | null;
    modelLog: string;
    modelNotes: string;
};

export async function listActiveConnections(): Promise<ActiveConnection[]> {
    const rows = await queryRows<ConnectionRow>(
        "SELECT * FROM model_connections WHERE enabled = 1 AND model_log IS NOT NULL ORDER BY priority, id",
    );
    return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        name: row.name,
        apiKey: row.api_key_encrypted ? decrypt(row.api_key_encrypted) : null,
        baseUrl: row.base_url,
        modelLog: row.model_log!,
        modelNotes: row.model_notes || row.model_log!,
    }));
}
