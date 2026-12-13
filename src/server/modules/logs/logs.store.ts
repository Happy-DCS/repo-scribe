import type { PoolConnection, ResultSetHeader } from "mysql2/promise";

import { execute, getDb, queryRows } from "@/server/lib/db";
import type { CommitDetail } from "@/server/lib/github";

import type { RemovedCommit } from "./logs.input";
import type { WrittenLog } from "./logs.writer";

export type LogRow = {
    id: number;
    repo_id: number;
    kind: "dev" | "plan";
    title: string;
    tags: string[];
    body: string;
    period: string;
    base_sha: string;
    head_sha: string;
    removed_commits: RemovedCommit[] | null;
    cost_usd: string;
    delivered_at: Date | null;
    created_at: Date;
    updated_at: Date | null;
};

export type LogCommitRow = {
    sha: string;
    title: string;
    author: string;
    committed_at: Date;
    removed_at: Date | null;
};

export async function insertPlanLog(
    connection: PoolConnection,
    input: { repoId: number; title: string; body: string; createdAt: Date },
): Promise<number> {
    const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO logs (repo_id, kind, title, tags, body, period, base_sha, head_sha, cost_usd, created_at)
         VALUES (?, 'plan', ?, ?, ?, '', '', '', 0, ?)`,
        [input.repoId, input.title.slice(0, 100), JSON.stringify(["계획서"]), input.body, input.createdAt],
    );
    return result.insertId;
}

export async function saveLog(input: {
    repoId: number;
    baseSha: string;
    headSha: string;
    commits: CommitDetail[];
    removed: RemovedCommit[];
    log: WrittenLog;
}): Promise<number> {
    const { repoId, baseSha, headSha, commits, removed, log } = input;
    const now = new Date();
    const connection = await getDb().getConnection();
    try {
        await connection.beginTransaction();
        const [inserted] = await connection.execute(
            `INSERT INTO logs (repo_id, title, tags, body, period, base_sha, head_sha, removed_commits, cost_usd, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                repoId,
                log.title,
                JSON.stringify(log.tags),
                log.body,
                log.period,
                baseSha,
                headSha,
                removed.length > 0 ? JSON.stringify(removed) : null,
                log.costUsd.notes + log.costUsd.log,
                now,
            ],
        );
        const logId = (inserted as { insertId: number }).insertId;
        for (const commit of commits) {
            await connection.execute(
                `INSERT INTO log_commits (log_id, sha, title, description, author, committed_at, files)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    logId,
                    commit.sha,
                    commit.title.slice(0, 500),
                    commit.description,
                    commit.author.slice(0, 100),
                    commit.committedAt ? new Date(commit.committedAt) : now,
                    JSON.stringify(
                        commit.files.map(({ filename, status, additions, deletions }) => ({
                            filename,
                            status,
                            additions,
                            deletions,
                        })),
                    ),
                ],
            );
        }
        if (removed.length > 0) {
            await connection.query(
                `UPDATE log_commits c JOIN logs l ON l.id = c.log_id SET c.removed_at = ?
                 WHERE l.repo_id = ? AND c.removed_at IS NULL AND c.sha IN (?)`,
                [now, repoId, removed.map((commit) => commit.sha)],
            );
        }
        await connection.execute("UPDATE repos SET last_logged_sha = ?, last_logged_at = ? WHERE id = ?", [
            headSha,
            now,
            repoId,
        ]);
        await connection.commit();
        return logId;
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
}

export async function markRemoved(repoId: number, shas: string[]) {
    if (shas.length === 0) return;
    await getDb().query(
        `UPDATE log_commits c JOIN logs l ON l.id = c.log_id SET c.removed_at = ?
         WHERE l.repo_id = ? AND c.removed_at IS NULL AND c.sha IN (?)`,
        [new Date(), repoId, shas],
    );
}

export function loggedCommits(repoId: number, limit: number) {
    return queryRows<{ sha: string; title: string; author: string; committed_at: Date }>(
        `SELECT c.sha, c.title, c.author, c.committed_at FROM log_commits c JOIN logs l ON l.id = c.log_id
         WHERE l.repo_id = ? AND c.removed_at IS NULL ORDER BY c.committed_at DESC LIMIT ?`,
        [repoId, limit],
    );
}

export function listLogs(repoId: number, limit = 50) {
    return queryRows<LogRow>("SELECT * FROM logs WHERE repo_id = ? ORDER BY created_at DESC LIMIT ?", [repoId, limit]);
}

export function listRecentLogs(limit = 20) {
    return queryRows<LogRow & { display_name: string }>(
        `SELECT l.*, r.display_name FROM logs l JOIN repos r ON r.id = l.repo_id ORDER BY l.created_at DESC LIMIT ?`,
        [limit],
    );
}

export function listLogsSince(repoId: number, since: Date | null, limit: number) {
    return since
        ? queryRows<LogRow>(
              "SELECT * FROM logs WHERE repo_id = ? AND kind = 'dev' AND created_at > ? ORDER BY created_at, id LIMIT ?",
              [repoId, since, limit],
          )
        : queryRows<LogRow>("SELECT * FROM logs WHERE repo_id = ? AND kind = 'dev' ORDER BY created_at, id LIMIT ?", [
              repoId,
              limit,
          ]);
}

export async function getLog(id: number) {
    const rows = await queryRows<LogRow>("SELECT * FROM logs WHERE id = ?", [id]);
    const log = rows[0];
    if (!log) return null;
    const commits = await queryRows<LogCommitRow>(
        "SELECT sha, title, author, committed_at, removed_at FROM log_commits WHERE log_id = ? ORDER BY committed_at",
        [id],
    );
    return { log, commits };
}

export async function updateLogContent(id: number, changes: { title: string; body: string; tags: string[] }) {
    await execute("UPDATE logs SET title = ?, body = ?, tags = ?, updated_at = ? WHERE id = ?", [
        changes.title,
        changes.body,
        JSON.stringify(changes.tags),
        new Date(),
        id,
    ]);
}
