import { disconnect } from "@/app/actions";
import type { Account } from "@/server/modules/account/account.service";

import { DeviceLogin } from "./DeviceLogin";

export function GithubStatus({ account }: { account: Account | null }) {
    if (!account) return <DeviceLogin />;

    return (
        <div className="gnb-github">
            <span className="gnb-dot" aria-hidden="true" />
            <span>
                GitHub <strong>@{account.login}</strong>
            </span>
            <form action={disconnect}>
                <button className="btn btn-small" type="submit">
                    연결 해제
                </button>
            </form>
        </div>
    );
}
