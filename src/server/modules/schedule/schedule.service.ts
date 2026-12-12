import { execute, queryRows } from "@/server/lib/db";

export type Schedule = { enabled: boolean; time: string };

export const DEFAULT_SCHEDULE: Schedule = { enabled: true, time: "23:30" };

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value: string): boolean {
    return TIME.test(value);
}

export async function getSchedule(): Promise<Schedule> {
    const rows = await queryRows<{ name: string; value: string }>(
        "SELECT name, value FROM preferences WHERE name IN ('schedule_enabled', 'schedule_time')",
    );
    const values = new Map(rows.map((row) => [row.name, row.value]));
    const time = values.get("schedule_time");
    return {
        enabled: values.has("schedule_enabled") ? values.get("schedule_enabled") === "on" : DEFAULT_SCHEDULE.enabled,
        time: time && isValidTime(time) ? time : DEFAULT_SCHEDULE.time,
    };
}

export async function saveSchedule(schedule: Schedule) {
    const now = new Date();
    for (const [name, value] of [
        ["schedule_enabled", schedule.enabled ? "on" : "off"],
        ["schedule_time", schedule.time],
    ]) {
        await execute(
            `INSERT INTO preferences (name, value, updated_at) VALUES (?, ?, ?) AS new
             ON DUPLICATE KEY UPDATE value = new.value, updated_at = new.updated_at`,
            [name, value, now],
        );
    }
}

export function scheduleText(schedule: Schedule): string {
    return schedule.enabled ? `매일 ${schedule.time} 확인` : "자동 확인 꺼짐";
}
