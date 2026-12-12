import Link from "next/link";

import { DeviceLogin } from "@/components/DeviceLogin";
import { formatKst, shortSha } from "@/lib/format";
import { env } from "@/server/lib/env";
import { getAccount } from "@/server/modules/account/account.service";
import { listAddableRepos, listRepos } from "@/server/modules/repos/repos.service";

import { addRepoAction, disconnect } from "./actions";

export const dynamic = "force-dynamic";

async function AddRepo() {
    let addable: Awaited<ReturnType<typeof listAddableRepos>> = [];
    try {
        addable = await listAddableRepos();
    } catch (err) {
        return <p className="notice error">저장소 목록을 불러오지 못했습니다: {(err as Error).message}</p>;
    }
    if (addable.length === 0) {
        return <p className="muted">추가할 수 있는 저장소가 없습니다. GitHub App을 설치한 저장소만 보입니다.</p>;
    }
    return (
        <form action={addRepoAction} className="row">
            <select name="githubRepoId" required>
                {addable.map((repo) => (
                    <option key={repo.id} value={repo.id}>
                        {repo.fullName}
                        {repo.private ? " (비공개)" : ""}
                    </option>
                ))}
            </select>
            <button className="btn btn-primary" type="submit">
                추적 시작
            </button>
        </form>
    );
}

export default async function Home() {
    const [account, repos] = await Promise.all([getAccount(), listRepos()]);

    return (
        <>
            <section className="panel">
                <div className="panel-head">
                    <h2>GitHub</h2>
                    {account && (
                        <form action={disconnect}>
                            <button className="btn btn-danger" type="submit">
                                연결 해제
                            </button>
                        </form>
                    )}
                </div>
                {account ? <p>@{account.login} 계정으로 연결되어 있습니다.</p> : <DeviceLogin />}
            </section>

            <section className="panel">
                <div className="panel-head">
                    <h2>추적 중인 저장소</h2>
                    <span className="muted">
                        매일 {env.logSchedule ? `${env.logTime} (KST)에 확인` : "자동 확인 꺼짐"}
                    </span>
                </div>
                {repos.length === 0 ? (
                    <p className="muted">아직 추적 중인 저장소가 없습니다.</p>
                ) : (
                    <table>
                        <thead>
                            <tr>
                                <th>저장소</th>
                                <th>마지막 기록 커밋</th>
                                <th>마지막 확인</th>
                                <th>상태</th>
                            </tr>
                        </thead>
                        <tbody>
                            {repos.map((repo) => (
                                <tr key={repo.id}>
                                    <td>
                                        <Link href={`/repos/${repo.id}`}>{repo.display_name}</Link>
                                        <div className="muted mono">{repo.full_name}</div>
                                    </td>
                                    <td className="mono">{shortSha(repo.last_logged_sha)}</td>
                                    <td>{formatKst(repo.last_checked_at)}</td>
                                    <td>
                                        <span className={`badge ${repo.enabled ? "badge-good" : ""}`}>
                                            {repo.enabled ? "자동 확인" : "꺼짐"}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {account && <AddRepo />}
            </section>
        </>
    );
}
