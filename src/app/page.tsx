import Link from "next/link";

import { formatKst, formatUsd } from "@/lib/format";
import { listRecentLogs } from "@/server/modules/logs/logs.store";

export const dynamic = "force-dynamic";

export default async function Home() {
    const logs = await listRecentLogs();

    return (
        <section className="panel">
            <div className="panel-head">
                <h1>최근 로그</h1>
                <span className="muted">모든 저장소</span>
            </div>
            {logs.length === 0 ? (
                <p className="muted">
                    아직 기록된 로그가 없습니다. 왼쪽에서 저장소를 추가하고, 저장소 화면에서 [지금 기록]을 누르거나 매일
                    확인을 기다리면 됩니다.
                </p>
            ) : (
                <table>
                    <thead>
                        <tr>
                            <th>로그</th>
                            <th>저장소</th>
                            <th>기록</th>
                            <th>비용</th>
                        </tr>
                    </thead>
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
                                    </div>
                                </td>
                                <td>
                                    <Link href={`/repos/${log.repo_id}`}>{log.display_name}</Link>
                                </td>
                                <td className="muted">{formatKst(log.created_at)}</td>
                                <td className="muted">{log.kind === "dev" ? formatUsd(log.cost_usd) : "-"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </section>
    );
}
