"use client";

import { useState } from "react";

import { addRepoAction, listAddableAction } from "@/app/actions";

type Addable = Awaited<ReturnType<typeof listAddableAction>>;

type State =
    { step: "closed" } | { step: "loading" } | { step: "ready"; repos: Addable } | { step: "error"; message: string };

export function AddRepoItem({ canAdd }: { canAdd: boolean }) {
    const [state, setState] = useState<State>({ step: "closed" });

    const open = async () => {
        if (state.step !== "closed") {
            setState({ step: "closed" });
            return;
        }
        setState({ step: "loading" });
        try {
            setState({ step: "ready", repos: await listAddableAction() });
        } catch (err) {
            setState({ step: "error", message: err instanceof Error ? err.message : "목록을 불러오지 못했습니다" });
        }
    };

    if (!canAdd) {
        return (
            <div
                className="side-item side-add-item"
                aria-disabled="true"
                title="GitHub에 로그인하면 추가할 수 있습니다"
            >
                <span className="side-name">
                    <span className="side-plus">+</span> 저장소 추가
                </span>
                <span className="side-sub">GitHub 로그인 필요</span>
            </div>
        );
    }

    return (
        <>
            <button
                type="button"
                className="side-item side-add-item"
                aria-expanded={state.step !== "closed"}
                onClick={open}
            >
                <span className="side-name">
                    <span className="side-plus">{state.step === "closed" ? "+" : "−"}</span> 저장소 추가
                </span>
            </button>
            {state.step === "loading" && <p className="muted side-add-panel">불러오는 중…</p>}
            {state.step === "error" && <p className="notice error side-add-panel">{state.message}</p>}
            {state.step === "ready" &&
                (state.repos.length === 0 ? (
                    <p className="muted side-add-panel">
                        추가할 저장소가 없습니다. GitHub App을 설치한 저장소만 보입니다.
                    </p>
                ) : (
                    <form action={addRepoAction} className="side-add-panel side-add">
                        <select name="githubRepoId" required aria-label="추가할 저장소">
                            {state.repos.map((repo) => (
                                <option key={repo.id} value={repo.id}>
                                    {repo.fullName}
                                    {repo.private ? " (비공개)" : ""}
                                </option>
                            ))}
                        </select>
                        <button className="btn btn-primary" type="submit">
                            추적 시작
                        </button>
                    </form>
                ))}
        </>
    );
}
