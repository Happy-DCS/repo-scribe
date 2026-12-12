"use client";

import { useState, useTransition } from "react";

import { addRepoAction, listAddableAction, syncAccessAction } from "@/app/actions";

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

function RefreshIcon() {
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
            <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
            <path d="M21 3v5h-5" />
        </svg>
    );
}

function AccessRefresh() {
    const [pending, startTransition] = useTransition();
    const [message, setMessage] = useState<string | null>(null);

    const refresh = () =>
        startTransition(async () => {
            try {
                const result = await syncAccessAction();
                setMessage(result.lost > 0 ? `권한 없음 ${result.lost}개` : "모두 정상");
            } catch {
                setMessage("확인 실패");
            }
        });

    const label = pending ? "권한 확인 중…" : message ? `GitHub 권한 다시 확인 (${message})` : "GitHub 권한 다시 확인";

    return (
        <button
            type="button"
            className="icon-btn"
            aria-label={label}
            title={label}
            onClick={refresh}
            disabled={pending}
            data-spinning={pending || undefined}
        >
            <RefreshIcon />
        </button>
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
    const infoText = canAdd ? `${scheduleText} · 권한 변경 시 새로고침` : scheduleText;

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
                </div>
                <div className="side-actions">
                    {canAdd && <AccessRefresh />}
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
            </div>
            <p className="side-info muted" title={infoText}>
                {infoText}
            </p>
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
