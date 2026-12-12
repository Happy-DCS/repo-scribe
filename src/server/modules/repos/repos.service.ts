import { execute, queryRows } from "@/server/lib/db";
import { getBranchHead, listInstalledRepos } from "@/server/lib/github";

import { requireAccount } from "../account/account.service";

export type Repo = {
    id: number;
    github_repo_id: number;
    full_name: string;
    display_name: string;
    plan_text: string | null;
    enabled: number;
    access_status: "ok" | "lost";
    access_error: string | null;
    access_checked_at: Date | null;
    last_logged_sha: string | null;
    last_logged_at: Date | null;
    last_checked_at: Date | null;
    created_at: Date;
};

export function listRepos(): Promise<Repo[]> {
    return queryRows<Repo>("SELECT * FROM repos ORDER BY display_name");
}

export async function getRepo(id: number): Promise<Repo | null> {
    const rows = await queryRows<Repo>("SELECT * FROM repos WHERE id = ?", [id]);
    return rows[0] ?? null;
}

export async function listAddableRepos() {
    const account = await requireAccount();
    const [installed, tracked] = await Promise.all([listInstalledRepos(account.token), listRepos()]);
    const trackedIds = new Set(tracked.map((repo) => Number(repo.github_repo_id)));
    return installed.filter((repo) => !trackedIds.has(repo.id));
}

export async function addRepo(githubRepoId: number) {
    const account = await requireAccount();
    const repo = (await listInstalledRepos(account.token)).find((candidate) => candidate.id === githubRepoId);
    if (!repo) throw new Error("GitHub App이 설치된 저장소가 아닙니다");

    const head = await getBranchHead(account.token, repo.fullName);
    const now = new Date();
    const result = await execute(
        `INSERT INTO repos (github_repo_id, full_name, display_name, last_logged_sha, last_logged_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [repo.id, repo.fullName, repo.name, head.sha, head.sha ? now : null, now, now],
    );
    return result.insertId;
}

export async function updateRepo(
    id: number,
    changes: { displayName: string; planText: string | null; enabled: boolean },
) {
    await execute("UPDATE repos SET display_name = ?, plan_text = ?, enabled = ?, updated_at = ? WHERE id = ?", [
        changes.displayName,
        changes.planText,
        changes.enabled ? 1 : 0,
        new Date(),
        id,
    ]);
}

export async function removeRepo(id: number) {
    await execute("DELETE FROM repos WHERE id = ?", [id]);
}

export async function setBaseline(id: number, sha: string) {
    await execute("UPDATE repos SET last_logged_sha = ?, last_logged_at = ? WHERE id = ?", [sha, new Date(), id]);
}

export async function setAccess(id: number, status: "ok" | "lost", error: string | null = null) {
    await execute("UPDATE repos SET access_status = ?, access_error = ?, access_checked_at = ? WHERE id = ?", [
        status,
        error?.slice(0, 200) ?? null,
        new Date(),
        id,
    ]);
}

export async function markChecked(id: number) {
    await execute("UPDATE repos SET last_checked_at = ? WHERE id = ?", [new Date(), id]);
}
