"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { AddRepoItem } from "./AddRepoItem";

export type RepoNavItem = { id: number; name: string; fullName: string; enabled: boolean };

export function RepoNav({ repos, canAdd }: { repos: RepoNavItem[]; canAdd: boolean }) {
    const pathname = usePathname();

    return (
        <nav className="side-nav" aria-label="추적 중인 저장소">
            {repos.map((repo) => {
                const href = `/repos/${repo.id}`;
                const active = pathname === href;
                return (
                    <Link key={repo.id} href={href} className="side-item" aria-current={active ? "page" : undefined}>
                        <span className="side-name">
                            {repo.name}
                            {!repo.enabled && <span className="badge">꺼짐</span>}
                        </span>
                        <span className="side-sub mono">{repo.fullName}</span>
                    </Link>
                );
            })}
            <AddRepoItem canAdd={canAdd} />
        </nav>
    );
}
