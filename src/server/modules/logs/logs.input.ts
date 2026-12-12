import type { CommitDetail, CommitFile, ForcePush, PullRequest } from "@/server/lib/github";

const PATCH_PER_FILE = 3000;
const PATCH_PER_COMMIT = 12000;
const COMMITS_WITH_PATCH = 30;
const PULL_BODY_MAX = 1500;
const NOTES_BATCH_CHARS = 60000;

const SENSITIVE_FILE = [
    /(^|\/)\.env(\.|$)/i,
    /\.(pem|key|p12|pfx|keystore|jks)$/i,
    /(^|\/)id_(rsa|ed25519|ecdsa)/i,
    /secret/i,
    /credential/i,
    /(^|\/)\.npmrc$/i,
];
const SAFE_TEMPLATE = /(^|\/)\.env\.(example|sample|template|dist)$/i;
const LOCK_FILE = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Gemfile\.lock|poetry\.lock)$/i;

export type RemovedCommit = { sha: string; title: string; author: string };

export type HistoryChange = { kind: "behind" | "diverged"; forcePushes: ForcePush[]; removedCommits: RemovedCommit[] };

export type CommitNote = { sha: string; what: string; why: string[] };

export function isSensitive(filename: string): boolean {
    if (SAFE_TEMPLATE.test(filename)) return false;
    return SENSITIVE_FILE.some((pattern) => pattern.test(filename));
}

export function shortSha(sha: string): string {
    return sha.slice(0, 7);
}

function fileLine(file: CommitFile): string {
    return `- ${file.status} ${file.filename} (+${file.additions} -${file.deletions})`;
}

function patchBlocks(files: CommitFile[]): string[] {
    const blocks: string[] = [];
    let budget = PATCH_PER_COMMIT;
    for (const file of files) {
        if (budget <= 0) {
            blocks.push("(남은 파일의 diff는 길이 제한으로 생략)");
            break;
        }
        if (isSensitive(file.filename)) {
            blocks.push(`<diff file="${file.filename}">(민감할 수 있는 파일이라 내용 생략)</diff>`);
            continue;
        }
        if (LOCK_FILE.test(file.filename)) {
            blocks.push(`<diff file="${file.filename}">(의존성 잠금 파일이라 내용 생략)</diff>`);
            continue;
        }
        if (!file.patch) continue;
        const limit = Math.min(PATCH_PER_FILE, budget);
        const patch =
            file.patch.length > limit
                ? `${file.patch.slice(0, limit)}\n(이후 ${file.patch.length - limit}자 생략)`
                : file.patch;
        budget -= patch.length;
        blocks.push(`<diff file="${file.filename}">\n${patch}\n</diff>`);
    }
    return blocks;
}

function commitBlock(commit: CommitDetail, withPatch: boolean): string {
    const lines = [
        `<commit sha="${shortSha(commit.sha)}" author="${commit.author}" date="${commit.committedAt}">`,
        `제목: ${commit.title}`,
    ];
    if (commit.description) lines.push(`본문:\n${commit.description}`);
    lines.push(`바뀐 파일 (+${commit.additions} -${commit.deletions}):`, ...commit.files.map(fileLine));
    if (withPatch) lines.push(...patchBlocks(commit.files));
    lines.push("</commit>");
    return lines.join("\n");
}

function section(tag: string, content: string | null): string {
    return `<${tag}>\n${content || "(없음)"}\n</${tag}>`;
}

function historyBlock(history: HistoryChange): string {
    const lines = [`종류: ${history.kind === "behind" ? "되돌림" : "다시 쓰기"}`];
    for (const push of history.forcePushes) {
        lines.push(`force push: @${push.actor} ${push.at} (${shortSha(push.before)} → ${shortSha(push.after)})`);
    }
    lines.push("사라진 커밋 (코드 내용 없음, 메타데이터만):");
    for (const commit of history.removedCommits) {
        lines.push(`- ${shortSha(commit.sha)} ${commit.title} (@${commit.author})`);
    }
    return lines.join("\n");
}

function pullsBlock(pulls: PullRequest[]): string {
    return pulls
        .map((pull) => {
            const body = pull.body.trim();
            const shown = body.length > PULL_BODY_MAX ? `${body.slice(0, PULL_BODY_MAX)}\n(이후 생략)` : body;
            return [
                `<pull number="${pull.number}" state="${pull.state}">`,
                `제목: ${pull.title}`,
                shown && `본문:\n${shown}`,
                "</pull>",
            ]
                .filter(Boolean)
                .join("\n");
        })
        .join("\n\n");
}

function notesBlock(notes: CommitNote[]): string {
    return notes
        .map((note) =>
            [
                `<note sha="${note.sha}">`,
                `무엇: ${note.what}`,
                ...note.why.map((reason) => `- ${reason}`),
                "</note>",
            ].join("\n"),
        )
        .join("\n\n");
}

export function noteBatches(commits: CommitDetail[]): string[] {
    const blocks = commits.slice(-COMMITS_WITH_PATCH).map((commit) => commitBlock(commit, true));
    const batches: string[] = [];
    let current: string[] = [];
    let size = 0;
    for (const block of blocks) {
        if (current.length > 0 && size + block.length > NOTES_BATCH_CHARS) {
            batches.push(current.join("\n\n"));
            current = [];
            size = 0;
        }
        current.push(block);
        size += block.length;
    }
    if (current.length > 0) batches.push(current.join("\n\n"));
    return batches;
}

export function buildLogInput(input: {
    fullName: string;
    branch: string;
    period: string;
    commits: CommitDetail[];
    notes: CommitNote[];
    pulls: PullRequest[];
    plan: string | null;
    history: HistoryChange | null;
}): string {
    return [
        `저장소: ${input.fullName} (브랜치 ${input.branch})`,
        `커밋 기간: ${input.period}`,
        section("plan", input.plan),
        input.history ? section("history_change", historyBlock(input.history)) : "",
        input.pulls.length > 0 ? section("pull_requests", pullsBlock(input.pulls)) : "",
        input.notes.length > 0 ? section("commit_notes", notesBlock(input.notes)) : "",
        section("commits", input.commits.map((commit) => commitBlock(commit, false)).join("\n\n")),
    ]
        .filter(Boolean)
        .join("\n\n");
}
