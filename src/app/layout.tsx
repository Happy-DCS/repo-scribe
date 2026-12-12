import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { ThemeToggle, type Theme } from "@/components/ThemeToggle";

import "./globals.css";

export const metadata: Metadata = {
    title: "repo-scribe",
    description: "저장소 커밋을 읽고 하루 단위 개발로그를 남기는 로컬 서비스",
};

function readTheme(value: string | undefined): Theme | null {
    return value === "light" || value === "dark" ? value : null;
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
    const theme = readTheme((await cookies()).get("theme")?.value);

    return (
        <html lang="ko" data-theme={theme ?? undefined}>
            <body>
                <div className="shell">
                    <header className="topbar">
                        <Link href="/" className="brand">
                            repo-scribe
                        </Link>
                        <ThemeToggle initial={theme} />
                    </header>
                    {children}
                </div>
            </body>
        </html>
    );
}
