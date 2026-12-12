"use client";

import { useState, useSyncExternalStore } from "react";

import { MoonIcon, SunIcon } from "./ThemeIcons";

export type Theme = "light" | "dark";

const COOKIE = "theme";
const ONE_YEAR = 60 * 60 * 24 * 365;
const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
    const query = window.matchMedia(DARK_QUERY);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
}

function systemTheme(): Theme {
    return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

export function ThemeToggle({ initial }: { initial: Theme | null }) {
    const [chosen, setChosen] = useState<Theme | null>(initial);
    const system = useSyncExternalStore(subscribe, systemTheme, () => null);
    const theme = chosen ?? system;
    const dark = theme === "dark";

    const toggle = () => {
        const next: Theme = dark ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        document.cookie = `${COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
        setChosen(next);
    };

    return (
        <button
            type="button"
            role="switch"
            aria-checked={dark}
            aria-label="다크 모드"
            className="theme-switch"
            onClick={toggle}
            disabled={!theme}
        >
            <span className="theme-icon">{dark ? <MoonIcon /> : <SunIcon />}</span>
            <span className="theme-track" aria-hidden="true">
                <span className="theme-thumb" />
            </span>
        </button>
    );
}
