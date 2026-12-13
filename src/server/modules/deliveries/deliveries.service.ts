import { createHmac, randomUUID } from "node:crypto";

import { execute, queryRows } from "@/server/lib/db";

import { getWebhookTarget, listSubscribers, type EventName } from "../integrations/integrations.service";

const SEND_TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [60, 5 * 60, 30 * 60, 2 * 3600, 6 * 3600, 12 * 3600, 24 * 3600].map((s) => s * 1000);
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
const DUE_BATCH = 10;

export type DeliveryStatus = "pending" | "delivered" | "failed";

type DeliveryRow = {
    id: number;
    delivery_key: string;
    integration_id: number;
    event: string;
    payload: unknown;
    status: DeliveryStatus;
    attempts: number;
    next_attempt_at: Date | null;
    last_status_code: number | null;
    last_error: string | null;
    created_at: Date;
    delivered_at: Date | null;
};

export type DeliveryView = {
    id: number;
    event: string;
    status: DeliveryStatus;
    attempts: number;
    nextAttemptAt: Date | null;
    lastStatusCode: number | null;
    lastError: string | null;
    createdAt: Date;
    deliveredAt: Date | null;
};

export type SendResult = { ok: boolean; statusCode: number | null; error: string | null };

export function sign(secret: string, timestamp: string, body: string): string {
    return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

async function post(url: string, secret: string, event: string, key: string, payload: unknown): Promise<SendResult> {
    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "User-Agent": "repo-scribe",
                "X-Scribe-Event": event,
                "X-Scribe-Delivery": key,
                "X-Scribe-Timestamp": timestamp,
                "X-Scribe-Signature": sign(secret, timestamp, body),
            },
            body,
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
            redirect: "manual",
        });
        if (response.ok) return { ok: true, statusCode: response.status, error: null };
        const detail = (await response.text().catch(() => "")).slice(0, 200);
        return {
            ok: false,
            statusCode: response.status,
            error: `응답 ${response.status}${detail ? `: ${detail}` : ""}`,
        };
    } catch (err) {
        const cause =
            err instanceof Error ? (err.cause instanceof Error ? err.cause.message : err.message) : String(err);
        return { ok: false, statusCode: null, error: cause.slice(0, 300) };
    }
}

type EnqueueOptions = { logId?: number | null; excludeIntegrationId?: number | null };

export async function enqueueEvent(
    event: EventName,
    data: unknown,
    { logId = null, excludeIntegrationId = null }: EnqueueOptions = {},
): Promise<number> {
    const subscribers = (await listSubscribers(event)).filter((item) => item.id !== excludeIntegrationId);
    const now = new Date();
    for (const subscriber of subscribers) {
        const key = randomUUID();
        const payload = { event, deliveryId: key, createdAt: now.toISOString(), data };
        await execute(
            `INSERT INTO deliveries (delivery_key, integration_id, log_id, integration_name, event, payload, status, attempts,
                                     next_attempt_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`,
            [key, subscriber.id, logId, subscriber.name, event, JSON.stringify(payload), now, now],
        );
    }
    return subscribers.length;
}

async function attempt(row: DeliveryRow) {
    const target = await getWebhookTarget(row.integration_id);
    const attempts = row.attempts + 1;
    const now = new Date();

    if (!target || !target.enabled || !target.webhookUrl) {
        await execute(
            "UPDATE deliveries SET status = 'failed', attempts = ?, next_attempt_at = NULL, last_error = ? WHERE id = ?",
            [attempts, "연동이 꺼졌거나 받을 주소가 없습니다", row.id],
        );
        return;
    }

    const result = await post(target.webhookUrl, target.secret, row.event, row.delivery_key, row.payload);
    if (result.ok) {
        await execute(
            `UPDATE deliveries SET status = 'delivered', attempts = ?, next_attempt_at = NULL, last_status_code = ?,
                    last_error = NULL, delivered_at = ? WHERE id = ?`,
            [attempts, result.statusCode, now, row.id],
        );
        return;
    }

    const giveUp = attempts >= MAX_ATTEMPTS;
    await execute(
        `UPDATE deliveries SET status = ?, attempts = ?, next_attempt_at = ?, last_status_code = ?, last_error = ?
         WHERE id = ?`,
        [
            giveUp ? "failed" : "pending",
            attempts,
            giveUp ? null : new Date(now.getTime() + RETRY_DELAYS_MS[attempts - 1]),
            result.statusCode,
            result.error,
            row.id,
        ],
    );
}

export async function processDueDeliveries(): Promise<number> {
    const due = await queryRows<DeliveryRow>(
        "SELECT * FROM deliveries WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY next_attempt_at, id LIMIT ?",
        [new Date(), DUE_BATCH],
    );
    for (const row of due) await attempt(row);
    return due.length;
}

export async function retryDelivery(id: number) {
    await execute(
        "UPDATE deliveries SET status = 'pending', attempts = 0, next_attempt_at = ?, last_error = NULL WHERE id = ?",
        [new Date(), id],
    );
}

export async function sendPing(integrationId: number): Promise<SendResult> {
    const target = await getWebhookTarget(integrationId);
    if (!target?.webhookUrl) return { ok: false, statusCode: null, error: "받을 주소가 없습니다" };
    const key = randomUUID();
    const payload = {
        event: "ping",
        deliveryId: key,
        createdAt: new Date().toISOString(),
        data: { message: "repo-scribe 연결 확인" },
    };
    return post(target.webhookUrl, target.secret, "ping", key, payload);
}

export async function listRecentDeliveries(integrationId: number, limit = 10): Promise<DeliveryView[]> {
    const rows = await queryRows<DeliveryRow>(
        "SELECT * FROM deliveries WHERE integration_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
        [integrationId, limit],
    );
    return rows.map((row) => ({
        id: row.id,
        event: row.event,
        status: row.status,
        attempts: row.attempts,
        nextAttemptAt: row.next_attempt_at,
        lastStatusCode: row.last_status_code,
        lastError: row.last_error,
        createdAt: row.created_at,
        deliveredAt: row.delivered_at,
    }));
}

export type LogDelivery = { name: string; status: DeliveryStatus; at: Date };

export async function listLogDeliveries(logIds: number[]): Promise<Map<number, LogDelivery[]>> {
    const result = new Map<number, LogDelivery[]>();
    if (logIds.length === 0) return result;
    const rows = await queryRows<{
        log_id: number;
        integration_name: string | null;
        status: DeliveryStatus;
        created_at: Date;
        delivered_at: Date | null;
    }>(
        "SELECT log_id, integration_name, status, created_at, delivered_at FROM deliveries WHERE log_id IN (?) ORDER BY id",
        [logIds],
    );
    for (const row of rows) {
        const list = result.get(row.log_id) ?? [];
        list.push({
            name: row.integration_name ?? "삭제된 연동",
            status: row.status,
            at: row.delivered_at ?? row.created_at,
        });
        result.set(row.log_id, list);
    }
    return result;
}
