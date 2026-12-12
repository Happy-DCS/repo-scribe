import { env } from "@/server/lib/env";
import type { Account } from "@/server/modules/account/account.service";
import type { Repo } from "@/server/modules/repos/repos.service";

import { GithubStatus } from "./GithubStatus";
import { RepoNav } from "./RepoNav";
import { SideHead } from "./SideHead";

export function Sidebar({ account, repos }: { account: Account | null; repos: Repo[] }) {
    return (
        <aside className="sidebar" id="sidebar">
            <SideHead
                canAdd={Boolean(account)}
                installUrl={env.githubInstallUrl}
                scheduleText={env.logSchedule ? `매일 ${env.logTime} 확인` : "자동 확인 꺼짐"}
            />
            <RepoNav
                canAdd={Boolean(account)}
                repos={repos.map((repo) => ({
                    id: repo.id,
                    name: repo.display_name,
                    fullName: repo.full_name,
                    enabled: Boolean(repo.enabled),
                    accessLost: repo.access_status === "lost",
                }))}
            />
            <GithubStatus account={account} />
        </aside>
    );
}
