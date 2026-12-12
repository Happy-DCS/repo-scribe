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
    if (value === null || value === undefined) return "추정 불가";
    return `$${Number(value).toFixed(4)}`;
}

export function shortSha(sha: string | null | undefined): string {
    return sha ? sha.slice(0, 7) : "-";
}
