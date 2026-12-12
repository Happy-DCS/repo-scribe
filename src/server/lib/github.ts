import { env } from "./env";

const GITHUB_URL = "https://github.com";
const API_URL = "https://api.github.com";
const TIMEOUT_MS = 10000;
const USER_AGENT = "repo-scribe";
const EMPTY_REPOSITORY = 409;
const COMPARE_LIMIT = 250;
const BRANCH_PAGE_SIZE = 100;
const BRANCH_PAGE_LIMIT = 5;

export class GithubError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly rateLimited = false,
    ) {
        super(message);
    }

    get accessDenied(): boolean {
        return this.status === 404 || (this.status === 403 && !this.rateLimited);
    }
}

export type Commit = {
    sha: string;
    title: string;
    description: string | null;
    author: string;
    committedAt: string | null;
};

export type CommitFile = {
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch: string | null;
};

export type CommitDetail = Commit & { additions: number; deletions: number; files: CommitFile[] };

export type PullRequest = { number: number; title: string; body: string; state: string };

export type ForcePush = { actor: string; at: string; before: string; after: string };

export type InstalledRepo = { id: number; fullName: string; name: string; private: boolean };

type ApiCommit = {
    sha: string;
    commit: { message: string; author?: { name?: string; date?: string } };
    author?: { login?: string } | null;
    stats?: { additions?: number; deletions?: number };
    files?: Array<{ filename: string; status: string; additions: number; deletions: number; patch?: string }>;
};

async function postForm<T>(path: string, params: Record<string, string>): Promise<T> {
    const response = await fetch(`${GITHUB_URL}${path}`, {
        method: "POST",
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new GithubError(`GitHub 응답 ${response.status}`, response.status);
    return response.json() as Promise<T>;
}

async function getApi<T>(path: string, token: string): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": USER_AGENT,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
        const rateLimited =
            (response.status === 403 || response.status === 429) &&
            response.headers.get("x-ratelimit-remaining") === "0";
        throw new GithubError(
            rateLimited ? "GitHub API 사용 한도를 넘었습니다" : `GitHub API 응답 ${response.status}`,
            response.status,
            rateLimited,
        );
    }
    return response.json() as Promise<T>;
}

export type DeviceCode = {
    device_code: string;
    user_code: string;
    verification_uri: string;
    expires_in: number;
    interval: number;
};

export type TokenResult = { access_token?: string; error?: string; interval?: number };

export function requestDeviceCode(): Promise<DeviceCode> {
    return postForm("/login/device/code", { client_id: env.githubClientId });
}

export function requestAccessToken(deviceCode: string): Promise<TokenResult> {
    return postForm("/login/oauth/access_token", {
        client_id: env.githubClientId,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
}

export function fetchUser(token: string): Promise<{ id: number; login: string }> {
    return getApi("/user", token);
}

export async function listInstalledRepos(token: string): Promise<InstalledRepo[]> {
    const { installations } = await getApi<{ installations: Array<{ id: number }> }>("/user/installations", token);
    const repos: InstalledRepo[] = [];
    for (const installation of installations) {
        const { repositories } = await getApi<{
            repositories: Array<{ id: number; full_name: string; name: string; private: boolean }>;
        }>(`/user/installations/${installation.id}/repositories?per_page=100`, token);
        repos.push(
            ...repositories.map((repo) => ({
                id: repo.id,
                fullName: repo.full_name,
                name: repo.name,
                private: repo.private,
            })),
        );
    }
    return repos;
}

function toCommit(commit: ApiCommit): Commit {
    const [title, ...rest] = commit.commit.message.split("\n");
    return {
        sha: commit.sha,
        title,
        description: rest.join("\n").trim() || null,
        author: commit.author?.login ?? commit.commit.author?.name ?? "unknown",
        committedAt: commit.commit.author?.date ?? null,
    };
}

export async function getBranchHead(token: string, fullName: string): Promise<{ branch: string; sha: string | null }> {
    const repo = await getApi<{ default_branch: string }>(`/repos/${fullName}`, token);
    const branch = repo.default_branch;
    try {
        const commit = await getApi<ApiCommit>(`/repos/${fullName}/commits/${encodeURI(branch)}`, token);
        return { branch, sha: commit.sha };
    } catch (err) {
        if (err instanceof GithubError && err.status === EMPTY_REPOSITORY) return { branch, sha: null };
        throw err;
    }
}

export async function compareCommits(token: string, fullName: string, base: string, head: string) {
    const result = await getApi<{
        status: string;
        merge_base_commit?: { sha: string };
        commits: ApiCommit[];
    }>(`/repos/${fullName}/compare/${base}...${head}?per_page=${COMPARE_LIMIT}`, token);
    return {
        status: result.status,
        mergeBaseSha: result.merge_base_commit?.sha ?? null,
        commits: result.commits.map(toCommit),
    };
}

export async function listForcePushes(
    token: string,
    fullName: string,
    branch: string,
    since: Date | null,
): Promise<ForcePush[]> {
    const ref = encodeURIComponent(`refs/heads/${branch}`);
    const activities = await getApi<
        Array<{ actor?: { login?: string }; timestamp: string; before: string; after: string }>
    >(`/repos/${fullName}/activity?ref=${ref}&activity_type=force_push&per_page=30`, token);
    return activities
        .filter((activity) => !since || new Date(activity.timestamp) > since)
        .map((activity) => ({
            actor: activity.actor?.login ?? "unknown",
            at: activity.timestamp,
            before: activity.before,
            after: activity.after,
        }));
}

export async function listBranchShas(token: string, fullName: string, branch: string, since: Date) {
    const shas = new Set<string>();
    const query = `sha=${encodeURIComponent(branch)}&since=${since.toISOString()}&per_page=${BRANCH_PAGE_SIZE}`;
    for (let page = 1; page <= BRANCH_PAGE_LIMIT; page += 1) {
        const commits = await getApi<ApiCommit[]>(`/repos/${fullName}/commits?${query}&page=${page}`, token);
        for (const commit of commits) shas.add(commit.sha);
        if (commits.length < BRANCH_PAGE_SIZE) break;
    }
    return shas;
}

export async function getCommitDetail(token: string, fullName: string, sha: string): Promise<CommitDetail> {
    const commit = await getApi<ApiCommit>(`/repos/${fullName}/commits/${sha}`, token);
    return {
        ...toCommit(commit),
        additions: commit.stats?.additions ?? 0,
        deletions: commit.stats?.deletions ?? 0,
        files: (commit.files ?? []).map((file) => ({
            filename: file.filename,
            status: file.status,
            additions: file.additions,
            deletions: file.deletions,
            patch: file.patch ?? null,
        })),
    };
}

export async function listCommitPulls(token: string, fullName: string, sha: string): Promise<PullRequest[]> {
    const pulls = await getApi<
        Array<{ number: number; title: string; body: string | null; state: string; merged_at: string | null }>
    >(`/repos/${fullName}/commits/${sha}/pulls`, token);
    return pulls.map((pull) => ({
        number: pull.number,
        title: pull.title,
        body: pull.body ?? "",
        state: pull.merged_at ? "merged" : pull.state,
    }));
}
