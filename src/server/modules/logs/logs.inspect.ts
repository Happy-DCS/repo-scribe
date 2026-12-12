import {
    compareCommits,
    getBranchHead,
    GithubError,
    listBranchShas,
    listForcePushes,
    type Commit,
    type ForcePush,
} from "@/server/lib/github";

import type { RemovedCommit } from "./logs.input";
import { loggedCommits } from "./logs.store";

const NOT_FOUND = 404;
const RECOVER_MARGIN_MS = 24 * 60 * 60 * 1000;
const RECOVER_COMMIT_LIMIT = 500;

export type Inspection = {
    kind: "empty" | "baseline" | "identical" | "ahead" | "behind" | "diverged" | "lost";
    branch: string;
    headSha: string | null;
    baseSha: string | null;
    newCommits: Commit[];
    removedCommits: RemovedCommit[];
    forcePushes: ForcePush[];
};

export type InspectTarget = { id: number; fullName: string; baseSha: string | null; lastLoggedAt: Date | null };

export async function inspect(token: string, target: InspectTarget): Promise<Inspection> {
    const head = await getBranchHead(token, target.fullName);
    const base = {
        branch: head.branch,
        headSha: head.sha,
        baseSha: target.baseSha,
        newCommits: [] as Commit[],
        removedCommits: [] as RemovedCommit[],
        forcePushes: [] as ForcePush[],
    };
    if (!head.sha) return { ...base, kind: "empty" };
    if (!target.baseSha) return { ...base, kind: "baseline" };
    if (target.baseSha === head.sha) return { ...base, kind: "identical" };

    let forward;
    try {
        forward = await compareCommits(token, target.fullName, target.baseSha, head.sha);
    } catch (err) {
        if (err instanceof GithubError && err.status === NOT_FOUND) return { ...base, kind: "lost" };
        throw err;
    }

    const rewritten = forward.status === "behind" || forward.status === "diverged";
    const removedCommits = rewritten
        ? (await compareCommits(token, target.fullName, head.sha, target.baseSha)).commits.map((commit) => ({
              sha: commit.sha,
              title: commit.title,
              author: commit.author,
          }))
        : [];
    const forcePushes = rewritten
        ? await listForcePushes(token, target.fullName, head.branch, target.lastLoggedAt)
        : [];
    const kind =
        forward.status === "ahead" || forward.status === "behind" || forward.status === "diverged"
            ? forward.status
            : "identical";
    return { ...base, kind, newCommits: forward.commits, removedCommits, forcePushes };
}

export async function findSurvivingBase(token: string, repoId: number, fullName: string, branch: string) {
    const logged = await loggedCommits(repoId, RECOVER_COMMIT_LIMIT);
    if (logged.length === 0) return { baseSha: null, removed: [] as RemovedCommit[] };

    const oldest = logged[logged.length - 1].committed_at;
    const alive = await listBranchShas(
        token,
        fullName,
        branch,
        new Date(new Date(oldest).getTime() - RECOVER_MARGIN_MS),
    );
    return {
        baseSha: logged.find((commit) => alive.has(commit.sha))?.sha ?? null,
        removed: logged
            .filter((commit) => !alive.has(commit.sha))
            .map((commit) => ({ sha: commit.sha, title: commit.title, author: commit.author })),
    };
}
