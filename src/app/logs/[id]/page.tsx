import Link from "next/link";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";

import { formatKst, formatUsd, shortSha } from "@/lib/format";
import { getLog } from "@/server/modules/logs/logs.store";

import { deleteLogAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function LogPage({ params }: PageProps<"/logs/[id]">) {
    const id = Number((await params).id);
    const found = Number.isInteger(id) ? await getLog(id) : null;
    if (!found) notFound();
    const { log, commits } = found;
    const remove = deleteLogAction.bind(null, log.id, log.repo_id);

    return (
        <section className="panel">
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
                    {formatKst(log.created_at)} · {formatUsd(log.cost_usd)} ·{" "}
                    <span className="mono">
                        {shortSha(log.base_sha)}…{shortSha(log.head_sha)}
                    </span>
                </span>
            </div>
            <div className="log-body">
                <Markdown>{log.body}</Markdown>
            </div>
            <h2>커밋</h2>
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
            <form action={remove}>
                <button className="btn btn-danger" type="submit">
                    이 로그 삭제
                </button>
            </form>
        </section>
    );
}
