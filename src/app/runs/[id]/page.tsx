import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";

import { AutoRefresh } from "@/components/AutoRefresh";
import { formatKst, formatUsd } from "@/lib/format";
import { getRepo } from "@/server/modules/repos/repos.service";
import { getRun, RUN_STATUS_LABEL } from "@/server/modules/runs/runs.service";

export const dynamic = "force-dynamic";

const MODE_LABEL = { estimate: "비용 추정", preview: "미리보기", record: "기록" } as const;

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
    const id = Number((await params).id);
    const run = Number.isInteger(id) ? await getRun(id) : null;
    if (!run) notFound();
    const repo = await getRepo(run.repo_id);
    const result = run.result;
    const pending = run.status === "queued" || run.status === "running";

    return (
        <section className="panel">
            {pending && <AutoRefresh />}
            <div className="panel-head">
                <h1>
                    {MODE_LABEL[run.mode]} · {repo?.display_name}
                </h1>
                {repo && (
                    <Link className="btn" href={`/repos/${repo.id}`}>
                        저장소로
                    </Link>
                )}
            </div>
            <p className="muted">
                요청 {formatKst(run.created_at)} · 상태 {RUN_STATUS_LABEL[run.status]}
                {run.base_sha && (
                    <>
                        {" "}
                        · 시작 커밋 <span className="mono">{run.base_sha.slice(0, 7)}</span>
                    </>
                )}
            </p>

            {pending && (
                <p className="notice">워커가 처리하는 중입니다. 워커가 꺼져 있으면 `npm run worker`로 켜 주세요.</p>
            )}
            {run.status === "failed" && <p className="notice error">{run.error}</p>}

            {result?.status === "skipped" && result.kind === "access_lost" && (
                <p className="notice error">
                    GitHub App이 이 저장소에 접근할 수 없어 건너뛰었습니다. 저장소 화면에서 권한을 추가한 뒤 다시 확인해
                    주세요.
                </p>
            )}

            {result?.status === "skipped" && result.kind !== "access_lost" && (
                <p>
                    새로 쓸 내용이 없습니다 ({result.kind}
                    {result.removed ? `, 사라진 커밋 ${result.removed}개 표시` : ""}).
                </p>
            )}

            {result?.status === "estimated" && (
                <table>
                    <thead>
                        <tr>
                            <th>단계</th>
                            <th>모델</th>
                            <th>입력</th>
                            <th>출력 (추정)</th>
                            <th>비용</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(["notes", "log"] as const).map((step) => (
                            <tr key={step}>
                                <td>{step === "notes" ? "커밋 메모" : "로그 작성"}</td>
                                <td className="mono">{result.estimate[step].model}</td>
                                <td>
                                    {result.estimate[step].input.toLocaleString()}
                                    {!result.estimate[step].exact && <span className="muted"> (근사)</span>}
                                </td>
                                <td>{result.estimate[step].output.toLocaleString()}</td>
                                <td>{formatUsd(result.estimate[step].costUsd)}</td>
                            </tr>
                        ))}
                        <tr>
                            <td colSpan={4}>
                                합계 · 커밋 {result.commits}개 · 1순위 연결 {result.estimate.connection}
                            </td>
                            <td>{formatUsd(result.estimate.totalUsd)}</td>
                        </tr>
                    </tbody>
                </table>
            )}

            {result?.status === "previewed" && (
                <>
                    <h2>{result.title}</h2>
                    <div className="row">
                        {result.tags.map((tag) => (
                            <span key={tag} className="badge">
                                {tag}
                            </span>
                        ))}
                        <span className="muted">
                            {formatUsd(result.costUsd)} · {result.via} · 저장되지 않은 미리보기
                        </span>
                    </div>
                    <div className="log-body">
                        <Markdown>{`${result.body}\n\n### 커밋\n${result.commitList}`}</Markdown>
                    </div>
                </>
            )}

            {result?.status === "recorded" && (
                <p>
                    <Link href={`/logs/${result.logId}`}>{result.title}</Link> 로그를 기록했습니다 (
                    {formatUsd(result.costUsd)} · {result.via}).
                </p>
            )}
        </section>
    );
}
