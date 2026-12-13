import { getCommitDetail, listCommitPulls, type CommitDetail, type PullRequest } from "@/server/lib/github";

import { requireAccount } from "../account/account.service";
import { commitView, logView, repoView } from "../api/api.views";
import { enqueueEvent } from "../deliveries/deliveries.service";
import { getRepo, setAccess, setBaseline, type Repo } from "../repos/repos.service";
import type { HistoryChange, RemovedCommit } from "./logs.input";
import { AccessLostError, findSurvivingBase, inspect, type Inspection } from "./logs.inspect";
import { getLog, markRemoved, saveLog } from "./logs.store";
import { commitList, estimateLog, writeLog, type LogSources } from "./logs.writer";

const COMMIT_LIMIT = 50;
const WRITABLE = new Set(["ahead", "diverged", "behind"]);

export type RunMode = "estimate" | "preview" | "record";

type Gathered = {
    inspection: Inspection;
    sources: LogSources | null;
    removed: RemovedCommit[];
    rebase: boolean;
};

async function collectPulls(token: string, fullName: string, commits: CommitDetail[]): Promise<PullRequest[]> {
    const pulls = new Map<number, PullRequest>();
    for (const commit of commits) {
        const found = await listCommitPulls(token, fullName, commit.sha).catch(() => []);
        for (const pull of found) pulls.set(pull.number, pull);
    }
    return [...pulls.values()].sort((a, b) => a.number - b.number);
}

async function gather(repo: Repo, token: string, baseOverride: string | null): Promise<Gathered> {
    const target = {
        id: repo.id,
        githubRepoId: repo.github_repo_id,
        fullName: repo.full_name,
        baseSha: baseOverride ?? repo.last_logged_sha,
        lastLoggedAt: repo.last_logged_at,
    };
    let inspection = await inspect(token, target);
    let history: HistoryChange | null = null;
    let removed: RemovedCommit[] = [];

    if (inspection.kind === "lost") {
        const survivor = await findSurvivingBase(token, repo.id, repo.full_name, inspection.branch);
        if (!survivor.baseSha) return { inspection, sources: null, removed: survivor.removed, rebase: true };
        inspection = await inspect(token, { ...target, baseSha: survivor.baseSha });
        removed = [...survivor.removed, ...inspection.removedCommits];
        if (removed.length > 0)
            history = { kind: "diverged", forcePushes: inspection.forcePushes, removedCommits: removed };
    } else if (WRITABLE.has(inspection.kind)) {
        removed = inspection.removedCommits;
        if (inspection.kind !== "ahead") {
            history = {
                kind: inspection.kind as "behind" | "diverged",
                forcePushes: inspection.forcePushes,
                removedCommits: removed,
            };
        }
    } else {
        return { inspection, sources: null, removed, rebase: false };
    }

    const commits: CommitDetail[] = [];
    for (const commit of inspection.newCommits.slice(-COMMIT_LIMIT)) {
        commits.push(await getCommitDetail(token, repo.full_name, commit.sha));
    }
    if (commits.length === 0 && !history) return { inspection, sources: null, removed, rebase: false };

    return {
        inspection,
        removed,
        rebase: false,
        sources: {
            repoId: repo.id,
            fullName: repo.full_name,
            branch: inspection.branch,
            commits,
            pulls: await collectPulls(token, repo.full_name, commits),
            plan: repo.plan_text,
            history,
        },
    };
}

async function announceLog(repo: Repo, logId: number) {
    try {
        const found = await getLog(logId);
        const fresh = await getRepo(repo.id);
        if (!found || !fresh) return;
        await enqueueEvent(
            "log.created",
            {
                repo: repoView(fresh),
                log: { ...logView(found.log), commits: found.commits.map(commitView) },
            },
            { logId },
        );
    } catch (err) {
        console.error("log.created 전달 예약 실패:", err instanceof Error ? err.message : err);
    }
}

export type RunResult =
    | { status: "skipped"; kind: string; removed?: number }
    | { status: "estimated"; kind: string; commits: number; estimate: Awaited<ReturnType<typeof estimateLog>> }
    | {
          status: "previewed";
          kind: string;
          title: string;
          tags: string[];
          body: string;
          commitList: string;
          costUsd: number;
          via: string;
      }
    | { status: "recorded"; kind: string; logId: number; title: string; costUsd: number; via: string };

export async function runRepo(repo: Repo, mode: RunMode, baseOverride: string | null = null): Promise<RunResult> {
    const account = await requireAccount();
    let gathered: Gathered;
    try {
        gathered = await gather(repo, account.token, baseOverride);
    } catch (err) {
        if (!(err instanceof AccessLostError)) throw err;
        await setAccess(repo.id, "lost", err.message);
        return { status: "skipped", kind: "access_lost" };
    }
    if (repo.access_status !== "ok") await setAccess(repo.id, "ok");
    const { inspection, sources, removed, rebase } = gathered;

    if (mode === "record" && !baseOverride) {
        if (rebase) {
            await markRemoved(
                repo.id,
                removed.map((commit) => commit.sha),
            );
            if (inspection.headSha) await setBaseline(repo.id, inspection.headSha);
            return { status: "skipped", kind: "rebased", removed: removed.length };
        }
        if (inspection.kind === "baseline" && inspection.headSha) {
            await setBaseline(repo.id, inspection.headSha);
            return { status: "skipped", kind: "baseline" };
        }
    }
    if (!sources) return { status: "skipped", kind: rebase ? "lost" : inspection.kind, removed: removed.length };

    if (mode === "estimate") {
        return {
            status: "estimated",
            kind: inspection.kind,
            commits: sources.commits.length,
            estimate: await estimateLog(sources),
        };
    }

    const log = await writeLog(sources);
    const costUsd = log.costUsd.notes + log.costUsd.log;
    if (mode === "preview") {
        return {
            status: "previewed",
            kind: inspection.kind,
            title: log.title,
            tags: log.tags,
            body: log.body,
            commitList: commitList(sources.commits),
            costUsd,
            via: log.via,
        };
    }

    const logId = await saveLog({
        repoId: repo.id,
        baseSha: inspection.baseSha ?? "",
        headSha: inspection.headSha ?? "",
        commits: sources.commits,
        removed,
        log,
    });
    await announceLog(repo, logId);
    return { status: "recorded", kind: inspection.kind, logId, title: log.title, costUsd, via: log.via };
}
