import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { decrypt, encrypt } from "@/server/lib/crypto";
import { execute, queryRows } from "@/server/lib/db";

export const SCOPES = [
    "repos:read",
    "repos:write",
    "logs:read",
    "plans:read",
    "plans:write",
    "proposals:write",
] as const;

export type Scope = (typeof SCOPES)[number];

export const SCOPE_LABEL: Record<Scope, string> = {
    "repos:read": "저장소 조회",
    "repos:write": "저장소 추가·변경",
    "logs:read": "로그 조회",
    "plans:read": "계획서 조회",
    "plans:write": "계획서 수정",
    "proposals:write": "제안 등록",
};

export const EVENTS = ["log.created", "log.updated", "plan.updated"] as const;

export type EventName = (typeof EVENTS)[number];

export const EVENT_LABEL: Record<EventName, string> = {
    "log.created": "로그 기록",
    "log.updated": "로그 수정",
    "plan.updated": "계획서 수정",
};

export const EVENT_SCOPE: Record<EventName, Scope> = {
    "log.created": "logs:read",
    "log.updated": "logs:read",
    "plan.updated": "plans:read",
};

const TOKEN_PREFIX = "rsk_";
const TOKEN_BYTES = 32;

type IntegrationRow = {
    id: number;
    name: string;
    token_hash: string;
    token_encrypted: string;
    token_hint: string;
    scopes: Scope[];
    webhook_url: string | null;
    events: EventName[] | null;
    enabled: number;
    last_used_at: Date | null;
    token_issued_at: Date;
    created_at: Date;
};

export type IntegrationView = {
    id: number;
    name: string;
    tokenHint: string;
    scopes: Scope[];
    webhookUrl: string | null;
    events: EventName[];
    enabled: boolean;
    lastUsedAt: Date | null;
    tokenIssuedAt: Date;
    createdAt: Date;
};

export type VerifiedIntegration = { id: number; name: string; scopes: Scope[] };

function hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

function newToken() {
    const token = `${TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString("base64url")}`;
    return { token, hash: hashToken(token), encrypted: encrypt(token), hint: token.slice(-4) };
}

function cleanScopes(scopes: string[]): Scope[] {
    const allowed: readonly string[] = SCOPES;
    return SCOPES.filter((scope) => scopes.includes(scope) && allowed.includes(scope));
}

export async function listIntegrations(): Promise<IntegrationView[]> {
    const rows = await queryRows<IntegrationRow>("SELECT * FROM integrations ORDER BY created_at");
    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        tokenHint: row.token_hint,
        scopes: row.scopes,
        webhookUrl: row.webhook_url,
        events: row.events ?? [],
        enabled: Boolean(row.enabled),
        lastUsedAt: row.last_used_at,
        tokenIssuedAt: row.token_issued_at,
        createdAt: row.created_at,
    }));
}

export async function createIntegration(name: string, scopes: string[]): Promise<{ id: number; token: string }> {
    const issued = newToken();
    const now = new Date();
    const result = await execute(
        `INSERT INTO integrations (name, token_hash, token_encrypted, token_hint, scopes, enabled, token_issued_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [name, issued.hash, issued.encrypted, issued.hint, JSON.stringify(cleanScopes(scopes)), now, now, now],
    );
    return { id: result.insertId, token: issued.token };
}

function cleanEvents(events: string[]): EventName[] {
    return EVENTS.filter((event) => events.includes(event));
}

export async function updateIntegration(
    id: number,
    changes: { name: string; scopes: string[]; enabled: boolean; webhookUrl: string | null; events: string[] },
) {
    await execute(
        "UPDATE integrations SET name = ?, scopes = ?, enabled = ?, webhook_url = ?, events = ?, updated_at = ? WHERE id = ?",
        [
            changes.name,
            JSON.stringify(cleanScopes(changes.scopes)),
            changes.enabled ? 1 : 0,
            changes.webhookUrl,
            JSON.stringify(cleanEvents(changes.events)),
            new Date(),
            id,
        ],
    );
}

export type Subscriber = { id: number; name: string; webhookUrl: string };

export async function listSubscribers(event: EventName): Promise<Subscriber[]> {
    const rows = await queryRows<IntegrationRow>(
        "SELECT * FROM integrations WHERE enabled = 1 AND webhook_url IS NOT NULL",
    );
    return rows
        .filter((row) => (row.events ?? []).includes(event) && row.scopes.includes(EVENT_SCOPE[event]))
        .map((row) => ({ id: row.id, name: row.name, webhookUrl: row.webhook_url! }));
}

export async function getWebhookTarget(id: number) {
    const rows = await queryRows<IntegrationRow>("SELECT * FROM integrations WHERE id = ?", [id]);
    const row = rows[0];
    if (!row) return null;
    return {
        enabled: Boolean(row.enabled),
        webhookUrl: row.webhook_url,
        secret: decrypt(row.token_encrypted),
    };
}

export async function reissueToken(id: number): Promise<string> {
    const issued = newToken();
    const now = new Date();
    await execute(
        `UPDATE integrations SET token_hash = ?, token_encrypted = ?, token_hint = ?, token_issued_at = ?,
                last_used_at = NULL, updated_at = ? WHERE id = ?`,
        [issued.hash, issued.encrypted, issued.hint, now, now, id],
    );
    return issued.token;
}

export async function deleteIntegration(id: number) {
    await execute("DELETE FROM integrations WHERE id = ?", [id]);
}

export async function verifyToken(token: string | null | undefined): Promise<VerifiedIntegration | null> {
    if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
    const hash = hashToken(token);
    const rows = await queryRows<IntegrationRow>("SELECT * FROM integrations WHERE token_hash = ? AND enabled = 1", [
        hash,
    ]);
    const row = rows[0];
    if (!row || !timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(hash))) return null;
    await execute("UPDATE integrations SET last_used_at = ? WHERE id = ?", [new Date(), row.id]);
    return { id: row.id, name: row.name, scopes: row.scopes };
}

export async function signingSecret(id: number): Promise<string | null> {
    const rows = await queryRows<{ token_encrypted: string }>(
        "SELECT token_encrypted FROM integrations WHERE id = ? AND enabled = 1",
        [id],
    );
    return rows[0] ? decrypt(rows[0].token_encrypted) : null;
}

export async function getWebhook(id: number): Promise<{ url: string | null; events: EventName[] }> {
    const rows = await queryRows<IntegrationRow>("SELECT * FROM integrations WHERE id = ?", [id]);
    return { url: rows[0]?.webhook_url ?? null, events: rows[0]?.events ?? [] };
}

export async function setWebhook(id: number, url: string | null, events: EventName[]) {
    await execute("UPDATE integrations SET webhook_url = ?, events = ?, updated_at = ? WHERE id = ?", [
        url,
        JSON.stringify(events),
        new Date(),
        id,
    ]);
}
