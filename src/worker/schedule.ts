const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export type DailyTime = { hour: number; minute: number };

export function parseTime(text: string): DailyTime {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
    const hour = Number(match?.[1]);
    const minute = Number(match?.[2]);
    if (!match || hour > 23 || minute > 59) throw new Error(`LOG_TIME 형식이 잘못됐습니다 (HH:MM): ${text}`);
    return { hour, minute };
}

function slotOn(now: Date, time: DailyTime, dayOffset: number): Date {
    const kst = new Date(now.getTime() + KST_OFFSET_MS);
    const utc = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + dayOffset, time.hour, time.minute);
    return new Date(utc - KST_OFFSET_MS);
}

export function lastSlot(now: Date, time: DailyTime): Date {
    const today = slotOn(now, time, 0);
    return today <= now ? today : slotOn(now, time, -1);
}

export function nextSlot(now: Date, time: DailyTime): Date {
    const today = slotOn(now, time, 0);
    return today > now ? today : slotOn(now, time, 1);
}
