import { processDueDeliveries } from "@/server/modules/deliveries/deliveries.service";
import { runRepo } from "@/server/modules/logs/logs.runner";
import { getRepo, listRepos, markChecked } from "@/server/modules/repos/repos.service";
import {
    claimNextRun,
    enqueueRun,
    failRun,
    finishRun,
    hasScheduledRunSince,
    resetStaleRuns,
} from "@/server/modules/runs/runs.service";
import { getSchedule } from "@/server/modules/schedule/schedule.service";

import { lastSlot, nextSlot, parseTime } from "./schedule";

const POLL_MS = 3000;
const SCHEDULE_TICK_MS = 60 * 1000;
const DB_RETRY_MS = 5000;

let stopping = false;

let announced = "";

async function scheduleDue() {
    const schedule = await getSchedule();
    const state = schedule.enabled ? schedule.time : "off";
    if (!schedule.enabled) {
        if (announced !== state) console.log("매일 확인이 꺼져 있습니다 (설정에서 켤 수 있음)");
        announced = state;
        return;
    }
    const time = parseTime(schedule.time);
    const now = new Date();
    const slot = lastSlot(now, time);
    if (announced !== state)
        console.log(`매일 ${schedule.time} 확인 · 다음 확인: ${nextSlot(now, time).toISOString()}`);
    announced = state;

    for (const repo of await listRepos()) {
        if (!repo.enabled || repo.access_status === "lost") continue;
        if (repo.last_checked_at && repo.last_checked_at >= slot) continue;
        if (await hasScheduledRunSince(repo.id, slot)) continue;
        await enqueueRun(repo.id, "record", "schedule");
    }
}

async function processRun() {
    const run = await claimNextRun();
    if (!run) return false;

    const repo = await getRepo(run.repo_id);
    if (!repo) {
        await failRun(run.id, "저장소를 찾을 수 없습니다");
        return true;
    }
    try {
        const result = await runRepo(repo, run.mode, run.base_sha);
        await finishRun(run.id, result);
        if (run.mode === "record" && !run.base_sha) await markChecked(repo.id);
        console.log(
            `[run #${run.id}] ${repo.full_name} ${run.mode}: ${result.status} (${"kind" in result ? result.kind : ""})`,
        );
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await failRun(run.id, message);
        console.error(`[run #${run.id}] ${repo.full_name} 실패:`, message);
    }
    return true;
}

async function loop() {
    while (!stopping) {
        const ran = await processRun().catch((err: Error) => {
            console.error("작업 처리 오류:", err.message);
            return false;
        });
        const sent = await processDueDeliveries().catch((err: Error) => {
            console.error("전달 처리 오류:", err.message);
            return 0;
        });
        const worked = ran || sent > 0;
        if (!worked) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
}

function startSchedule() {
    const tick = () => scheduleDue().catch((err: Error) => console.error("매일 확인 예약 실패:", err.message));
    void tick();
    setInterval(tick, SCHEDULE_TICK_MS);
}

async function waitForDb() {
    let waiting = false;
    while (!stopping) {
        try {
            await resetStaleRuns();
            if (waiting) console.log("DB에 연결했습니다");
            return;
        } catch (err) {
            if (!waiting) {
                console.log(
                    `DB 연결 대기 중… (${(err as Error).message}). ${DB_RETRY_MS / 1000}초마다 다시 시도합니다`,
                );
                waiting = true;
            }
            await new Promise((resolve) => setTimeout(resolve, DB_RETRY_MS));
        }
    }
}

async function main() {
    await waitForDb();
    startSchedule();
    console.log("repo-scribe 워커 시작");
    await loop();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
        stopping = true;
        process.exit(0);
    });
}

main().catch((err: Error) => {
    console.error("워커 시작 실패:", err.message);
    process.exit(1);
});
