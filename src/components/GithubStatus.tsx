import { disconnect } from "@/app/actions";
import type { Account } from "@/server/modules/account/account.service";

import { DeviceLogin } from "./DeviceLogin";
import { SettingsLink } from "./SettingsLink";

function LogoutIcon() {
    return (
        <svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <path d="m16 17 5-5-5-5" />
            <path d="M21 12H9" />
        </svg>
    );
}

export function GithubStatus({ account }: { account: Account | null }) {
    if (!account) return <DeviceLogin />;

    return (
        <div className="gh-status">
            <div className="gh-line">
                <span className="gh-dot" aria-hidden="true" />
                <span>GitHub</span>
                <strong>@{account.login}</strong>
                <form action={disconnect} className="gh-line-action">
                    <button className="icon-btn" type="submit" aria-label="GitHub 연결 해제" title="GitHub 연결 해제">
                        <LogoutIcon />
                    </button>
                </form>
            </div>
            <SettingsLink />
        </div>
    );
}
