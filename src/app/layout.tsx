import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { GithubStatus } from "@/components/GithubStatus";
import { NavToggle } from "@/components/NavToggle";
import { Sidebar } from "@/components/Sidebar";
import { ThemeToggle, type Theme } from "@/components/ThemeToggle";
import { getAccount } from "@/server/modules/account/account.service";
import { listRepos } from "@/server/modules/repos/repos.service";

import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: "repo-scribe",
    description: "저장소 커밋을 읽고 하루 단위 개발로그를 남기는 로컬 서비스",
};

function readTheme(value: string | undefined): Theme | null {
    return value === "light" || value === "dark" ? value : null;
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
    const [cookieStore, account, repos] = await Promise.all([cookies(), getAccount(), listRepos()]);
    const theme = readTheme(cookieStore.get("theme")?.value);

    return (
        <html lang="ko" data-theme={theme ?? undefined}>
            <body>
                <header className="gnb">
                    <div className="gnb-left">
                        <NavToggle />
                        <Link href="/" className="brand">
                            repo-scribe
                        </Link>
                    </div>
                    <div className="gnb-right">
                        <GithubStatus account={account} />
                        <ThemeToggle initial={theme} />
                    </div>
                </header>
                <div className="frame">
                    <Sidebar account={account} repos={repos} />
                    <main className="main">{children}</main>
                </div>
            </body>
        </html>
    );
}
