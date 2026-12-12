"use client";

import { useRef, useState, useTransition, type KeyboardEvent, type PointerEvent } from "react";

import { addConnectionAction, deleteConnectionAction } from "@/app/actions";
import type { ConnectionView, Kind } from "@/server/modules/settings/settings.service";

const KIND_LABEL: Record<Kind, string> = { claude: "Claude", openai: "OpenAI", local: "로컬 모델" };

const KIND_HELP: Record<Kind, string> = {
    claude: "Console에서 발급한 API 키로 호출합니다. 사용량만큼 비용이 듭니다.",
    openai: "OpenAI 플랫폼에서 발급한 API 키로 호출합니다. 사용량만큼 비용이 듭니다.",
    local: "이 PC에서 돌리는 OpenAI 호환 서버(Ollama, LM Studio 등)를 씁니다. 비용이 들지 않습니다.",
};

function Icon({ path }: { path: string }) {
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
            <path d={path} />
        </svg>
    );
}

function GripIcon() {
    return (
        <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {[6, 12, 18].flatMap((y) => [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
        </svg>
    );
}

function move<T>(list: T[], from: number, to: number): T[] {
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}

function KeyField({ connection }: { connection: ConnectionView }) {
    const placeholder =
        connection.kind === "claude" ? "sk-ant-…" : connection.kind === "openai" ? "sk-…" : "필요한 서버만 입력";
    return (
        <>
            <label className="field">
                {connection.kind === "local" ? "API 키 (선택)" : "API 키"}
                <input
                    type="password"
                    name={`c${connection.id}_apiKey`}
                    autoComplete="off"
                    placeholder={connection.keyHint ? `저장됨 (${connection.keyHint}) · 바꿀 때만 입력` : placeholder}
                />
            </label>
            {connection.keyHint && (
                <label className="row">
                    <input type="checkbox" name={`c${connection.id}_clearKey`} />
                    저장된 키 지우기
                </label>
            )}
        </>
    );
}

function ModelFields({ connection, claudeModels }: { connection: ConnectionView; claudeModels: readonly string[] }) {
    const name = (field: string) => `c${connection.id}_${field}`;
    if (connection.kind === "claude") {
        return (
            <div className="field-row">
                {(["modelLog", "modelNotes"] as const).map((field) => (
                    <label key={field} className="field">
                        {field === "modelLog" ? "로그 작성 모델" : "커밋 메모 모델"}
                        <select name={name(field)} defaultValue={connection[field]}>
                            {claudeModels.map((model) => (
                                <option key={model} value={model}>
                                    {model}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}
            </div>
        );
    }
    return (
        <div className="field-row">
            <label className="field">
                로그 작성 모델
                <input
                    type="text"
                    name={name("modelLog")}
                    defaultValue={connection.modelLog}
                    placeholder={connection.kind === "openai" ? "예: gpt-5" : "예: qwen3:32b"}
                />
            </label>
            <label className="field">
                커밋 메모 모델
                <input
                    type="text"
                    name={name("modelNotes")}
                    defaultValue={connection.modelNotes}
                    placeholder="비우면 로그 작성 모델과 같게"
                />
            </label>
        </div>
    );
}

export function AddConnectionButton() {
    const [open, setOpen] = useState(false);
    const [pending, startTransition] = useTransition();

    return (
        <div className="add-connection">
            <button
                type="button"
                className="icon-btn"
                aria-label="연결 추가"
                title="연결 추가"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                disabled={pending}
            >
                <Icon path="M12 5v14M5 12h14" />
            </button>
            {open && (
                <div className="menu" role="menu">
                    {(Object.keys(KIND_LABEL) as Kind[]).map((kind) => (
                        <button
                            key={kind}
                            type="button"
                            role="menuitem"
                            className="menu-item"
                            disabled={pending}
                            onClick={() => startTransition(() => addConnectionAction(kind))}
                        >
                            <strong>{KIND_LABEL[kind]}</strong>
                            <span className="muted">{KIND_HELP[kind]}</span>
                        </button>
                    ))}
                    <p className="muted menu-note">저장하지 않은 변경은 추가할 때 사라집니다.</p>
                </div>
            )}
        </div>
    );
}

export function ConnectionList({
    connections,
    openId,
    claudeModels,
}: {
    connections: ConnectionView[];
    openId: number | null;
    claudeModels: readonly string[];
}) {
    const [order, setOrder] = useState(connections);
    const [dragging, setDragging] = useState<number | null>(null);
    const [pending, startTransition] = useTransition();
    const rows = useRef(new Map<number, HTMLDivElement>());

    if (order.length === 0) {
        return <p className="muted empty-connections">연결이 없습니다. 오른쪽 위 + 버튼으로 추가하세요.</p>;
    }

    const targetIndex = (clientY: number, id: number) =>
        order.filter((item) => {
            if (item.id === id) return false;
            const rect = rows.current.get(item.id)?.querySelector(".provider-row")?.getBoundingClientRect();
            return rect ? rect.top + rect.height / 2 < clientY : false;
        }).length;

    const onPointerDown = (event: PointerEvent<HTMLButtonElement>, id: number) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(id);
    };

    const onPointerMove = (event: PointerEvent<HTMLButtonElement>, id: number) => {
        if (dragging !== id) return;
        const from = order.findIndex((item) => item.id === id);
        const to = targetIndex(event.clientY, id);
        if (from !== to) setOrder(move(order, from, to));
    };

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : null;
        if (to === null || to < 0 || to >= order.length) return;
        event.preventDefault();
        const id = order[index].id;
        setOrder(move(order, index, to));
        requestAnimationFrame(() => rows.current.get(id)?.querySelector<HTMLButtonElement>(".drag-handle")?.focus());
    };

    const remove = (connection: ConnectionView) => {
        if (!window.confirm(`'${connection.name}' 연결을 삭제할까요? 저장하지 않은 변경도 사라집니다.`)) return;
        startTransition(() => deleteConnectionAction(connection.id));
    };

    return (
        <div className="provider-list" role="list" aria-label="연결 우선순위">
            {order.map((connection, index) => (
                <div
                    key={connection.id}
                    role="listitem"
                    className="connection"
                    data-dragging={dragging === connection.id || undefined}
                    ref={(node) => {
                        if (node) rows.current.set(connection.id, node);
                        else rows.current.delete(connection.id);
                    }}
                >
                    <input type="hidden" name="order" value={connection.id} />
                    <div className="provider-row">
                        <button
                            type="button"
                            className="drag-handle"
                            aria-label={`${connection.name} 순서 옮기기 (현재 ${index + 1}순위, 위아래 화살표로 이동)`}
                            onPointerDown={(event) => onPointerDown(event, connection.id)}
                            onPointerMove={(event) => onPointerMove(event, connection.id)}
                            onPointerUp={() => setDragging(null)}
                            onPointerCancel={() => setDragging(null)}
                            onKeyDown={(event) => onKeyDown(event, index)}
                        >
                            <GripIcon />
                        </button>
                        <span className="rank" aria-hidden="true">
                            {index + 1}
                        </span>
                        <label className="choice">
                            <input
                                type="checkbox"
                                name={`c${connection.id}_enabled`}
                                defaultChecked={connection.enabled}
                                aria-label={`${connection.name} 사용`}
                            />
                            <span>
                                <strong>{connection.name}</strong>
                                <span className="muted">
                                    {KIND_LABEL[connection.kind]}
                                    {connection.modelLog ? ` · ${connection.modelLog}` : " · 모델 미설정"}
                                </span>
                            </span>
                        </label>
                        <button
                            type="button"
                            className="icon-btn icon-danger"
                            aria-label={`${connection.name} 삭제`}
                            title="삭제"
                            disabled={pending}
                            onClick={() => remove(connection)}
                        >
                            <Icon path="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                        </button>
                    </div>
                    <details className="connection-detail" open={connection.id === openId || undefined}>
                        <summary>설정</summary>
                        <div className="connection-fields">
                            <label className="field">
                                이름
                                <input
                                    type="text"
                                    name={`c${connection.id}_name`}
                                    defaultValue={connection.name}
                                    maxLength={60}
                                />
                            </label>
                            {connection.kind === "local" && (
                                <label className="field">
                                    서버 주소
                                    <input
                                        type="url"
                                        name={`c${connection.id}_baseUrl`}
                                        defaultValue={connection.baseUrl}
                                        placeholder="http://localhost:11434/v1"
                                    />
                                </label>
                            )}
                            <KeyField connection={connection} />
                            <ModelFields connection={connection} claudeModels={claudeModels} />
                            <p className="muted">{KIND_HELP[connection.kind]}</p>
                        </div>
                    </details>
                </div>
            ))}
        </div>
    );
}
