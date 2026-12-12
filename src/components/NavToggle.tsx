"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

function MenuIcon({ open }: { open: boolean }) {
    return (
        <svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
        >
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
        </svg>
    );
}

export function NavToggle() {
    const pathname = usePathname();
    const [openedAt, setOpenedAt] = useState<string | null>(null);
    const open = openedAt === pathname;

    useEffect(() => {
        document.body.dataset.nav = open ? "open" : "closed";
        if (!open) return;

        const close = () => setOpenedAt(null);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") close();
        };
        const onClick = (event: MouseEvent) => {
            const target = event.target as Element;
            if (target.closest(".sidebar a") || (!target.closest(".sidebar") && !target.closest(".nav-toggle")))
                close();
        };
        document.addEventListener("keydown", onKey);
        document.addEventListener("click", onClick);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("click", onClick);
        };
    }, [open]);

    return (
        <button
            type="button"
            className="nav-toggle"
            aria-label={open ? "저장소 목록 닫기" : "저장소 목록 열기"}
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpenedAt(open ? null : pathname)}
        >
            <MenuIcon open={open} />
        </button>
    );
}
