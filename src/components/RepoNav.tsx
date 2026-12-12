"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type RepoNavItem = { id: number; name: string; fullName: string; enabled: boolean; accessLost: boolean };

export function RepoNav({ repos, canAdd }: { repos: RepoNavItem[]; canAdd: boolean }) {
    const pathname = usePathname();

    return (
        <nav className="side-nav" aria-label="추적 중인 저장소">
            {repos.length === 0 && (
                <p className="muted side-empty">
                    {canAdd
                        ? "아직 추적 중인 저장소가 없습니다. 오른쪽 위 + 버튼으로 추가하세요."
                        : "GitHub에 로그인한 뒤 오른쪽 위 + 버튼으로 저장소를 추가하세요."}
                </p>
            )}
            {repos.map((repo) => {
                const href = `/repos/${repo.id}`;
                const active = pathname === href;
                return (
                    <Link key={repo.id} href={href} className="side-item" aria-current={active ? "page" : undefined}>
                        <span className="side-name">
                            {repo.name}
                            {repo.accessLost ? (
                                <span className="badge badge-bad">권한 없음</span>
                            ) : (
                                !repo.enabled && <span className="badge">꺼짐</span>
                            )}
                        </span>
                        <span className="side-sub mono">{repo.fullName}</span>
                    </Link>
                );
            })}
        </nav>
    );
}
