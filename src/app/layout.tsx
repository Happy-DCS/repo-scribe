import type { Metadata } from "next";
import Link from "next/link";

import "./globals.css";

export const metadata: Metadata = {
    title: "repo-scribe",
    description: "저장소 커밋을 읽고 하루 단위 개발로그를 남기는 로컬 서비스",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
    return (
        <html lang="ko">
            <body>
                <div className="shell">
                    <header className="topbar">
                        <Link href="/" className="brand">
                            repo-scribe
                        </Link>
                    </header>
                    {children}
                </div>
            </body>
        </html>
    );
}
