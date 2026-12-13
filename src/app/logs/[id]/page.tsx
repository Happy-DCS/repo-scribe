import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";

import { AutoRefresh } from "@/components/AutoRefresh";
import { formatKst, formatUsd, shortSha } from "@/lib/format";
import { LOG_BODY_MAX, LOG_TAGS, LOG_TITLE_MAX } from "@/lib/log";
import { listLogDeliveries } from "@/server/modules/deliveries/deliveries.service";
import { getLog } from "@/server/modules/logs/logs.store";

import { updateLogAction } from "../../actions";

export const dynamic = "force-dynamic";

const DELIVERY_LABEL = { pending: "대기", delivered: "전달됨", failed: "실패" } as const;
const DELIVERY_CLASS = { pending: "badge-warn", delivered: "badge-good", failed: "badge-bad" } as const;

export default async function LogPage({ params, searchParams }: PageProps<"/logs/[id]">) {
    const id = Number((await params).id);
    const { edit } = await searchParams;
    const found = Number.isInteger(id) ? await getLog(id) : null;
    if (!found) notFound();
    const { log, commits } = found;
    const update = updateLogAction.bind(null, log.id);
    const editing = edit === "1" && log.kind === "dev";
    const deliveries = (await listLogDeliveries([log.id])).get(log.id) ?? [];

    const sending = !editing && deliveries.some((delivery) => delivery.status === "pending");

    return (
        <section className="panel">
            {sending && <AutoRefresh />}
            <div className="panel-head">
                <h1>{log.title}</h1>
                <Link className="btn" href={`/repos/${log.repo_id}`}>
                    저장소로
                </Link>
            </div>
            <div className="row">
                {log.tags.map((tag) => (
                    <span key={tag} className="badge">
                        {tag}
                    </span>
                ))}
                <span className="muted">
                    {formatKst(log.created_at)}
                    {log.updated_at && ` · 수정 ${formatKst(log.updated_at)}`}
                    {log.kind === "dev" && (
                        <>
                            {" "}
                            · {formatUsd(log.cost_usd)} ·{" "}
                            <span className="mono">
                                {shortSha(log.base_sha)}…{shortSha(log.head_sha)}
                            </span>
                        </>
                    )}
                </span>
            </div>
            <div className="row">
                <span className="muted">전달</span>
                {deliveries.length === 0 ? (
                    <span className="muted">보낸 연동 없음</span>
                ) : (
                    deliveries.map((delivery, index) => (
                        <span key={index} className={`badge ${DELIVERY_CLASS[delivery.status]}`}>
                            {delivery.name} · {DELIVERY_LABEL[delivery.status]} {formatKst(delivery.at)}
                        </span>
                    ))
                )}
            </div>
            {editing ? (
                <form action={update} className="panel" style={{ padding: 0, border: "none" }}>
                    <label className="field">
                        제목
                        <input name="title" defaultValue={log.title} maxLength={LOG_TITLE_MAX} required />
                    </label>
                    <label className="field">
                        본문
                        <textarea name="body" defaultValue={log.body} maxLength={LOG_BODY_MAX} required />
                    </label>
                    <div className="row">
                        {LOG_TAGS.map((tag) => (
                            <label key={tag} className="row">
                                <input
                                    type="checkbox"
                                    name="tags"
                                    value={tag}
                                    defaultChecked={log.tags.includes(tag)}
                                />
                                {tag}
                            </label>
                        ))}
                    </div>
                    <div className="row">
                        <button className="btn btn-primary" type="submit">
                            저장하고 다시 보내기
                        </button>
                        <Link className="btn" href={`/logs/${log.id}`}>
                            취소
                        </Link>
                    </div>
                </form>
            ) : (
                <div className="log-body">
                    <Markdown>{log.body}</Markdown>
                </div>
            )}
            {log.kind === "dev" && <h2>커밋</h2>}
            <ul>
                {commits.map((commit) => (
                    <li key={commit.sha}>
                        <code>{shortSha(commit.sha)}</code> {commit.title}
                        {commit.removed_at && (
                            <span className="badge badge-bad"> 사라짐 {formatKst(commit.removed_at)}</span>
                        )}
                    </li>
                ))}
            </ul>
            {log.kind === "dev" && !editing && (
                <div className="row">
                    <Link className="btn" href={`/logs/${log.id}?edit=1`}>
                        이 로그 수정
                    </Link>
                </div>
            )}
        </section>
    );
}
