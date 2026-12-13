export const PLAN_MAX = 3800;

export function normalizePlan(value: string): string {
    return value.replace(/\r\n?/g, "\n").trim();
}
