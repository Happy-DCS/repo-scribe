import type { LogCommitRow, LogRow } from "../logs/logs.store";
import type { Repo } from "../repos/repos.service";

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null);

export function repoView(repo: Repo) {
    return {
        id: repo.id,
        githubRepoId: Number(repo.github_repo_id),
        fullName: repo.full_name,
        name: repo.display_name,
        enabled: Boolean(repo.enabled),
        access: { status: repo.access_status, error: repo.access_error, checkedAt: iso(repo.access_checked_at) },
        lastLoggedSha: repo.last_logged_sha,
        lastLoggedAt: iso(repo.last_logged_at),
        lastCheckedAt: iso(repo.last_checked_at),
        createdAt: iso(repo.created_at),
    };
}

export function planView(repo: Repo) {
    return {
        repoId: repo.id,
        planText: repo.plan_text,
        revision: repo.plan_revision,
        updatedAt: iso(repo.plan_updated_at),
    };
}

export function logView(log: LogRow) {
    return {
        id: log.id,
        repoId: log.repo_id,
        title: log.title,
        tags: log.tags,
        period: log.period,
        body: log.body,
        baseSha: log.base_sha,
        headSha: log.head_sha,
        removedCommits: log.removed_commits ?? [],
        costUsd: Number(log.cost_usd),
        createdAt: iso(log.created_at),
        updatedAt: iso(log.updated_at),
    };
}

export function commitView(commit: LogCommitRow) {
    return {
        sha: commit.sha,
        title: commit.title,
        author: commit.author,
        committedAt: iso(commit.committed_at),
        removedAt: iso(commit.removed_at),
    };
}
