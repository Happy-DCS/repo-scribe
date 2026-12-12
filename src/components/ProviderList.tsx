"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export type ProviderItem = {
    id: string;
    title: string;
    description: string;
    enabled: boolean;
    priority: number;
};

function GripIcon() {
    return (
        <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="9" cy="6" r="1.6" />
            <circle cx="15" cy="6" r="1.6" />
            <circle cx="9" cy="12" r="1.6" />
            <circle cx="15" cy="12" r="1.6" />
            <circle cx="9" cy="18" r="1.6" />
            <circle cx="15" cy="18" r="1.6" />
        </svg>
    );
}

function move<T>(list: T[], from: number, to: number): T[] {
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}

export function ProviderList({ items }: { items: ProviderItem[] }) {
    const [order, setOrder] = useState(items);
    const [dragging, setDragging] = useState<string | null>(null);
    const rows = useRef(new Map<string, HTMLDivElement>());

    const targetIndex = (clientY: number, id: string) =>
        order.filter((item) => {
            if (item.id === id) return false;
            const rect = rows.current.get(item.id)?.getBoundingClientRect();
            return rect ? rect.top + rect.height / 2 < clientY : false;
        }).length;

    const onPointerDown = (event: PointerEvent<HTMLButtonElement>, id: string) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(id);
    };

    const onPointerMove = (event: PointerEvent<HTMLButtonElement>, id: string) => {
        if (dragging !== id) return;
        const from = order.findIndex((item) => item.id === id);
        const to = targetIndex(event.clientY, id);
        if (from !== to) setOrder(move(order, from, to));
    };

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : null;
        if (to === null || to < 0 || to >= order.length) return;
        event.preventDefault();
        setOrder(move(order, index, to));
        requestAnimationFrame(() => {
            rows.current.get(order[index].id)?.querySelector<HTMLButtonElement>(".drag-handle")?.focus();
        });
    };

    return (
        <div className="provider-list" role="list" aria-label="사용할 모델 우선순위">
            {order.map((item, index) => (
                <div
                    key={item.id}
                    role="listitem"
                    className="provider-row"
                    data-dragging={dragging === item.id || undefined}
                    ref={(node) => {
                        if (node) rows.current.set(item.id, node);
                        else rows.current.delete(item.id);
                    }}
                >
                    <button
                        type="button"
                        className="drag-handle"
                        aria-label={`${item.title} 순서 옮기기 (현재 ${index + 1}순위, 위아래 화살표로 이동)`}
                        onPointerDown={(event) => onPointerDown(event, item.id)}
                        onPointerMove={(event) => onPointerMove(event, item.id)}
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
                            name={`${item.id}Enabled`}
                            id={`${item.id}-enabled`}
                            defaultChecked={item.enabled}
                        />
                        <span>
                            <strong>{item.title}</strong>
                            <span className="muted">{item.description}</span>
                        </span>
                    </label>
                    <input type="hidden" name={`${item.id}Priority`} value={index + 1} />
                </div>
            ))}
        </div>
    );
}
