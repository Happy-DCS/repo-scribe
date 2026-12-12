import { execute, getDb, queryRows } from "@/server/lib/db";

import type { RunMode, RunResult } from "../logs/logs.runner";

export type RunStatus = "queued" | "running" | "done" | "failed" | "blocked";

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
    queued: "대기",
    running: "진행 중",
    done: "완료",
    failed: "실패",
    blocked: "권한 없음",
};

export type RunRow = {
    id: number;
    repo_id: number;
    mode: RunMode;
    trigger_source: "manual" | "schedule";
    status: RunStatus;
    base_sha: string | null;
    result: RunResult | null;
    error: string | null;
    created_at: Date;
    started_at: Date | null;
    finished_at: Date | null;
};

export async function enqueueRun(
    repoId: number,
    mode: RunMode,
    trigger: "manual" | "schedule",
    baseSha: string | null = null,
) {
    const active = await queryRows<{ id: number }>(
        "SELECT id FROM runs WHERE repo_id = ? AND mode = ? AND status IN ('queued', 'running') LIMIT 1",
        [repoId, mode],
    );
    if (active[0]) return active[0].id;
    const result = await execute(
        "INSERT INTO runs (repo_id, mode, trigger_source, status, base_sha, created_at) VALUES (?, ?, ?, 'queued', ?, ?)",
        [repoId, mode, trigger, baseSha, new Date()],
    );
    return result.insertId;
}

export async function claimNextRun(): Promise<RunRow | null> {
    const connection = await getDb().getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            "SELECT * FROM runs WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED",
        );
        const run = (rows as RunRow[])[0];
        if (!run) {
            await connection.commit();
            return null;
        }
        await connection.execute("UPDATE runs SET status = 'running', started_at = ? WHERE id = ?", [
            new Date(),
            run.id,
        ]);
        await connection.commit();
        return run;
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
}

export async function finishRun(id: number, result: RunResult) {
    const status: RunStatus = result.status === "skipped" && result.kind === "access_lost" ? "blocked" : "done";
    await execute("UPDATE runs SET status = ?, result = ?, finished_at = ? WHERE id = ?", [
        status,
        JSON.stringify(result),
        new Date(),
        id,
    ]);
}

export async function failRun(id: number, error: string) {
    await execute("UPDATE runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?", [
        error.slice(0, 1000),
        new Date(),
        id,
    ]);
}

export async function hasScheduledRunSince(repoId: number, since: Date): Promise<boolean> {
    const rows = await queryRows<{ id: number }>(
        "SELECT id FROM runs WHERE repo_id = ? AND trigger_source = 'schedule' AND created_at >= ? LIMIT 1",
        [repoId, since],
    );
    return rows.length > 0;
}

export async function resetStaleRuns() {
    await execute("UPDATE runs SET status = 'queued', started_at = NULL WHERE status = 'running'");
}

export function listRuns(repoId: number, limit = 20) {
    return queryRows<RunRow>("SELECT * FROM runs WHERE repo_id = ? ORDER BY created_at DESC LIMIT ?", [repoId, limit]);
}

export async function getRun(id: number) {
    const rows = await queryRows<RunRow>("SELECT * FROM runs WHERE id = ?", [id]);
    return rows[0] ?? null;
}
