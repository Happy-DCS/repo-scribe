import Link from "next/link";
import { notFound } from "next/navigation";

import { formatKst, formatUsd, shortSha } from "@/lib/format";
import { PLAN_MAX } from "@/lib/plan";
import { listLogDeliveries } from "@/server/modules/deliveries/deliveries.service";
import { listLogs } from "@/server/modules/logs/logs.store";
import { getRepo } from "@/server/modules/repos/repos.service";
import { listRuns, RUN_STATUS_LABEL, type RunRow } from "@/server/modules/runs/runs.service";

import { AutoRefresh } from "@/components/AutoRefresh";
import { GithubMark } from "@/components/GithubMark";
import { env } from "@/server/lib/env";

import { enqueueRunAction, recheckAccessAction, removeRepoAction, updateRepoAction } from "../../actions";

export const dynamic = "force-dynamic";

const MODE_LABEL = { estimate: "비용 추정", preview: "미리보기", record: "기록" } as const;
const STATUS_CLASS = {
    queued: "",
    running: "badge-warn",
    done: "badge-good",
    failed: "badge-bad",
    blocked: "badge-bad",
} as const;

function runSummary(run: RunRow): string {
    if (run.status === "failed") return run.error ?? "실패";
    const result = run.result;
    if (!result) return run.status === "queued" ? "대기 중" : "진행 중";
    if (result.status === "skipped" && result.kind === "access_lost") return "GitHub 권한 없음으로 건너뜀";
    if (result.status === "skipped") return `새로 쓸 내용 없음 (${result.kind})`;
    if (result.status === "estimated") return `커밋 ${result.commits}개 · 예상 ${formatUsd(result.estimate.totalUsd)}`;
    if (result.status === "previewed") return `${result.title} · ${formatUsd(result.costUsd)}`;
    return `${result.title} · ${formatUsd(result.costUsd)}`;
}

export default async function RepoPage({ params, searchParams }: PageProps<"/repos/[id]">) {
    const id = Number((await params).id);
    const { error } = await searchParams;
    const repo = Number.isInteger(id) ? await getRepo(id) : null;
    if (!repo) notFound();

    const [logs, runs] = await Promise.all([listLogs(repo.id), listRuns(repo.id)]);
    const deliveries = await listLogDeliveries(logs.map((log) => log.id));
    const update = updateRepoAction.bind(null, repo.id);
    const enqueue = enqueueRunAction.bind(null, repo.id);
    const remove = removeRepoAction.bind(null, repo.id);
    const recheck = recheckAccessAction.bind(null, repo.id);
    const installUrl = env.githubInstallUrl;
    const sending = [...deliveries.values()].flat().some((delivery) => delivery.status === "pending");

    return (
        <>
            {sending && <AutoRefresh />}
            {repo.access_status === "lost" && (
                <section className="notice error access-lost">
                    <div>
                        <strong>GitHub 권한 없음</strong>
                        <p className="muted">
                            {repo.access_error ?? "GitHub App이 이 저장소에 접근할 수 없습니다."} 매일 확인에서 이
                            저장소는 건너뜁니다. 마지막 확인 {formatKst(repo.access_checked_at)}
                        </p>
                    </div>
                    <div className="row">
                        {installUrl && (
                            <a className="btn btn-github" href={installUrl} target="_blank" rel="noreferrer">
                                <GithubMark />
                                권한 추가
                            </a>
                        )}
                        <form action={recheck}>
                            <button className="btn" type="submit">
                                다시 확인
                            </button>
                        </form>
                    </div>
                </section>
            )}

            <section className="panel">
                <div className="panel-head">
                    <div>
                        <h1>{repo.display_name}</h1>
                        <span className="muted mono">{repo.full_name}</span>
                    </div>
                    <span className="muted">
                        기록 커밋 <span className="mono">{shortSha(repo.last_logged_sha)}</span> · 마지막 확인{" "}
                        {formatKst(repo.last_checked_at)}
                    </span>
                </div>
                <form action={enqueue} className="row">
                    <button className="btn" type="submit" name="mode" value="estimate">
                        비용 추정 (무료)
                    </button>
                    <button className="btn" type="submit" name="mode" value="preview">
                        미리보기 (유료, 저장 안 함)
                    </button>
                    <button className="btn btn-primary" type="submit" name="mode" value="record">
                        지금 기록 (유료)
                    </button>
                    <input type="text" name="baseSha" placeholder="시작 커밋 (선택, 테스트용)" className="mono" />
                </form>
                <p className="muted">
                    시작 커밋을 비우면 마지막 기록 커밋부터 확인합니다. 시작 커밋을 지정한 기록은 커서를 최신 커밋으로
                    옮깁니다.
                </p>
            </section>

            <section className="panel">
                <h2>로그</h2>
                {logs.length === 0 ? (
                    <p className="muted">아직 기록된 로그가 없습니다.</p>
                ) : (
                    <table>
                        <tbody>
                            {logs.map((log) => (
                                <tr key={log.id}>
                                    <td>
                                        <Link href={`/logs/${log.id}`}>{log.title}</Link>
                                        <div className="row">
                                            {log.tags.map((tag) => (
                                                <span key={tag} className="badge">
                                                    {tag}
                                                </span>
                                            ))}
                                            {[
                                                ...new Map(
                                                    (deliveries.get(log.id) ?? []).map((item) => [item.name, item]),
                                                ).values(),
                                            ].map((delivery, index) => (
                                                <span
                                                    key={`d${index}`}
                                                    className={`muted delivered-to ${delivery.status === "failed" ? "failed" : ""}`}
                                                >
                                                    → {delivery.name}
                                                    {delivery.status !== "delivered" &&
                                                        ` (${delivery.status === "failed" ? "실패" : "대기"})`}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                    <td className="muted">{formatKst(log.created_at)}</td>
                                    <td className="muted">{log.kind === "dev" ? formatUsd(log.cost_usd) : "-"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="panel">
                <h2>실행 기록</h2>
                {runs.length === 0 ? (
                    <p className="muted">실행 기록이 없습니다.</p>
                ) : (
                    <table className="runs-table">
                        <thead>
                            <tr>
                                <th>시각</th>
                                <th>종류</th>
                                <th>상태</th>
                                <th>결과</th>
                            </tr>
                        </thead>
                        <tbody>
                            {runs.map((run) => (
                                <tr key={run.id}>
                                    <td>
                                        <Link href={`/runs/${run.id}`}>{formatKst(run.created_at)}</Link>
                                    </td>
                                    <td>
                                        {MODE_LABEL[run.mode]}
                                        {run.trigger_source === "schedule" && <span className="muted"> · 매일</span>}
                                    </td>
                                    <td>
                                        <span className={`badge ${STATUS_CLASS[run.status]}`}>
                                            {RUN_STATUS_LABEL[run.status]}
                                        </span>
                                    </td>
                                    <td>{runSummary(run)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="panel">
                <h2>설정</h2>
                {typeof error === "string" && <p className="notice error">{error}</p>}
                <form key={repo.plan_revision} action={update} className="panel" style={{ padding: 0, border: "none" }}>
                    <label className="field">
                        이름
                        <input name="displayName" defaultValue={repo.display_name} maxLength={100} />
                    </label>
                    <label className="field">
                        계획 메모 (선택, 로그를 쓸 때 참고)
                        <textarea name="planText" defaultValue={repo.plan_text ?? ""} maxLength={PLAN_MAX} />
                        <input type="hidden" name="planRevision" value={repo.plan_revision} />
                    </label>
                    <label className="row">
                        <input type="checkbox" name="enabled" defaultChecked={Boolean(repo.enabled)} />
                        매일 자동 확인
                    </label>
                    <div className="row">
                        <button className="btn btn-primary" type="submit">
                            저장
                        </button>
                    </div>
                </form>
                <form action={remove}>
                    <button className="btn btn-danger" type="submit">
                        추적 중단 (로그와 실행 기록도 삭제)
                    </button>
                </form>
            </section>
        </>
    );
}
