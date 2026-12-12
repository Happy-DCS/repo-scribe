"use client";

import { useState, useTransition } from "react";

import {
    createIntegrationAction,
    deleteIntegrationAction,
    reissueTokenAction,
    updateIntegrationAction,
} from "@/app/actions";

export type IntegrationItem = {
    id: number;
    name: string;
    tokenHint: string;
    scopes: string[];
    enabled: boolean;
    lastUsedAt: string | null;
    tokenIssuedAt: string;
};

export type ScopeOption = { value: string; label: string };

function formatTime(value: string | null): string {
    if (!value) return "사용 기록 없음";
    return new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(new Date(value));
}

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

function ScopeChecks({ scopes, selected }: { scopes: ScopeOption[]; selected: string[] }) {
    return (
        <fieldset className="scope-checks">
            <legend>권한</legend>
            {scopes.map((scope) => (
                <label key={scope.value} className="row">
                    <input
                        type="checkbox"
                        name="scopes"
                        value={scope.value}
                        defaultChecked={selected.includes(scope.value)}
                    />
                    {scope.label} <code className="muted">{scope.value}</code>
                </label>
            ))}
        </fieldset>
    );
}

function TokenReveal({ name, token, onClose }: { name: string; token: string; onClose: () => void }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        await navigator.clipboard?.writeText(token).catch(() => {});
        setCopied(true);
    };
    return (
        <div className="token-reveal" role="alert">
            <strong>{name} 토큰</strong>
            <p className="muted">이 토큰은 지금 한 번만 보여 줍니다. 받는 쪽 설정에 붙여 넣은 뒤 닫아 주세요.</p>
            <code className="token-value">{token}</code>
            <div className="row">
                <button type="button" className="btn btn-primary" onClick={copy}>
                    {copied ? "복사했습니다" : "토큰 복사"}
                </button>
                <button type="button" className="btn" onClick={onClose}>
                    닫기
                </button>
            </div>
        </div>
    );
}

export function Integrations({ items, scopes }: { items: IntegrationItem[]; scopes: ScopeOption[] }) {
    const [creating, setCreating] = useState(false);
    const [revealed, setRevealed] = useState<{ name: string; token: string } | null>(null);
    const [pending, startTransition] = useTransition();
    const allScopes = scopes.map((scope) => scope.value);

    const create = (formData: FormData) =>
        startTransition(async () => {
            const issued = await createIntegrationAction(formData);
            setCreating(false);
            setRevealed({ name: String(formData.get("name") || "새 연동"), token: issued.token });
        });

    const reissue = (item: IntegrationItem) => {
        if (!window.confirm(`'${item.name}' 토큰을 재발급할까요? 지금 토큰은 바로 쓸 수 없게 됩니다.`)) return;
        startTransition(async () => setRevealed({ name: item.name, token: await reissueTokenAction(item.id) }));
    };

    const remove = (item: IntegrationItem) => {
        if (!window.confirm(`'${item.name}' 연동을 삭제할까요? 이 토큰으로는 더 이상 접근할 수 없습니다.`)) return;
        startTransition(() => deleteIntegrationAction(item.id));
    };

    return (
        <fieldset className="settings-group">
            <legend>연동</legend>
            <div className="settings-help-row">
                <p className="muted settings-help">
                    여기서 발급한 토큰을 가진 곳만 로그를 받거나 이 서비스에 요청할 수 있습니다.
                </p>
                <button
                    type="button"
                    className="icon-btn"
                    aria-label="연동 추가"
                    title="연동 추가"
                    aria-expanded={creating}
                    onClick={() => setCreating(!creating)}
                    disabled={pending}
                >
                    <PlusIcon />
                </button>
            </div>

            {revealed && <TokenReveal {...revealed} onClose={() => setRevealed(null)} />}

            {creating && (
                <form action={create} className="integration-form">
                    <label className="field">
                        이름
                        <input type="text" name="name" placeholder="예: Phrolova 봇" maxLength={60} required />
                    </label>
                    <ScopeChecks scopes={scopes} selected={allScopes} />
                    <div className="row">
                        <button className="btn btn-primary" type="submit" disabled={pending}>
                            토큰 발급
                        </button>
                        <button className="btn" type="button" onClick={() => setCreating(false)}>
                            취소
                        </button>
                    </div>
                </form>
            )}

            {items.length === 0 && !creating ? (
                <p className="muted empty-connections">발급한 토큰이 없습니다. 오른쪽 위 + 버튼으로 발급하세요.</p>
            ) : (
                <div className="provider-list">
                    {items.map((item) => (
                        <div key={item.id} className="connection">
                            <div className="provider-row integration-row">
                                <span className="choice">
                                    <span>
                                        <strong>
                                            {item.name}
                                            {!item.enabled && <span className="badge"> 꺼짐</span>}
                                        </strong>
                                        <span className="muted">
                                            <code>rsk_…{item.tokenHint}</code> · 발급 {formatTime(item.tokenIssuedAt)} ·
                                            마지막 사용 {formatTime(item.lastUsedAt)}
                                        </span>
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-small"
                                    onClick={() => reissue(item)}
                                    disabled={pending}
                                >
                                    재발급
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-small btn-danger"
                                    onClick={() => remove(item)}
                                    disabled={pending}
                                >
                                    삭제
                                </button>
                            </div>
                            <details className="connection-detail">
                                <summary>설정 · 권한 {item.scopes.length}개</summary>
                                <form
                                    action={(formData) =>
                                        startTransition(() => updateIntegrationAction(item.id, formData))
                                    }
                                    className="connection-fields"
                                >
                                    <label className="field">
                                        이름
                                        <input type="text" name="name" defaultValue={item.name} maxLength={60} />
                                    </label>
                                    <label className="row">
                                        <input type="checkbox" name="enabled" defaultChecked={item.enabled} />
                                        사용 (끄면 이 토큰으로 접근할 수 없음)
                                    </label>
                                    <ScopeChecks scopes={scopes} selected={item.scopes} />
                                    <div className="row">
                                        <button className="btn btn-primary" type="submit" disabled={pending}>
                                            저장
                                        </button>
                                    </div>
                                </form>
                            </details>
                        </div>
                    ))}
                </div>
            )}
        </fieldset>
    );
}
