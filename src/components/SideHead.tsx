"use client";

import { useState } from "react";

import { addRepoAction, listAddableAction } from "@/app/actions";

type Addable = Awaited<ReturnType<typeof listAddableAction>>;

type State =
    { step: "closed" } | { step: "loading" } | { step: "ready"; repos: Addable } | { step: "error"; message: string };

function PlusIcon() {
    return (
        <svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
        >
            <path d="M12 5v14M5 12h14" />
        </svg>
    );
}

export function SideHead({
    scheduleText,
    canAdd,
    installUrl,
}: {
    scheduleText: string;
    canAdd: boolean;
    installUrl: string | null;
}) {
    const [state, setState] = useState<State>({ step: "closed" });
    const open = state.step !== "closed";

    const load = async () => {
        setState({ step: "loading" });
        try {
            setState({ step: "ready", repos: await listAddableAction() });
        } catch (err) {
            setState({ step: "error", message: err instanceof Error ? err.message : "목록을 불러오지 못했습니다" });
        }
    };

    const toggle = () => {
        if (open) setState({ step: "closed" });
        else void load();
    };

    const reloadOnReturn = () => {
        window.addEventListener("focus", () => void load(), { once: true });
    };

    const grantButton = installUrl && (
        <a
            className="icon-btn"
            href={installUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub에서 저장소 권한 추가"
            title="GitHub에서 저장소 권한 추가 (새 탭, 돌아오면 목록 새로고침)"
            onClick={reloadOnReturn}
        >
            <PlusIcon />
        </a>
    );

    return (
        <div className="side-head">
            <div className="side-title">
                <div>
                    <h2>추적 중인 저장소</h2>
                    <span className="muted">{scheduleText}</span>
                </div>
                <button
                    type="button"
                    className="icon-btn"
                    aria-label="저장소 추가"
                    title={canAdd ? "저장소 추가" : "GitHub 로그인 필요"}
                    aria-expanded={open}
                    aria-controls="add-repo-panel"
                    disabled={!canAdd}
                    onClick={toggle}
                >
                    <PlusIcon />
                </button>
            </div>
            {open && (
                <div id="add-repo-panel" className="side-add-panel">
                    {state.step === "loading" && <p className="muted">불러오는 중…</p>}
                    {state.step === "error" && <p className="notice error">{state.message}</p>}
                    {state.step === "ready" &&
                        (state.repos.length === 0 ? (
                            <div className="side-add-row">
                                <p className="muted">
                                    추가할 저장소가 없습니다. 오른쪽 +로 GitHub App에 저장소 권한을 추가하세요.
                                </p>
                                {grantButton}
                            </div>
                        ) : (
                            <form action={addRepoAction} className="side-add">
                                <div className="side-add-row">
                                    <select name="githubRepoId" required aria-label="추가할 저장소">
                                        {state.repos.map((repo) => (
                                            <option key={repo.id} value={repo.id}>
                                                {repo.label}
                                                {repo.private ? " (비공개)" : ""}
                                            </option>
                                        ))}
                                    </select>
                                    {grantButton}
                                </div>
                                <button className="btn btn-primary" type="submit">
                                    추적 시작
                                </button>
                            </form>
                        ))}
                </div>
            )}
        </div>
    );
}
