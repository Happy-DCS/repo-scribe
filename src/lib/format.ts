const KST = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

export function formatKst(date: Date | string | null | undefined): string {
    if (!date) return "-";
    return KST.format(new Date(date));
}

export function formatUsd(value: number | string | null | undefined): string {
    const amount = Number(value ?? 0);
    return `$${amount.toFixed(4)}`;
}

export function shortSha(sha: string | null | undefined): string {
    return sha ? sha.slice(0, 7) : "-";
}
