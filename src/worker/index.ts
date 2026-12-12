import { env } from "@/server/lib/env";
import { runRepo } from "@/server/modules/logs/logs.runner";
import { getRepo, listRepos, markChecked } from "@/server/modules/repos/repos.service";
import { claimNextRun, enqueueRun, failRun, finishRun, resetStaleRuns } from "@/server/modules/runs/runs.service";

import { lastSlot, nextSlot, parseTime } from "./schedule";

const POLL_MS = 3000;

let stopping = false;

async function scheduleAll(missedBefore: Date | null) {
    for (const repo of await listRepos()) {
        if (!repo.enabled || repo.access_status === "lost") continue;
        if (missedBefore && repo.last_checked_at && repo.last_checked_at >= missedBefore) continue;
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
        const worked = await processRun().catch((err: Error) => {
            console.error("작업 처리 오류:", err.message);
            return false;
        });
        if (!worked) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
}

function startSchedule() {
    if (!env.logSchedule) {
        console.log("매일 확인이 꺼져 있습니다 (LOG_SCHEDULE=off)");
        return;
    }
    const time = parseTime(env.logTime);
    scheduleAll(lastSlot(new Date(), time)).catch((err: Error) => console.error("밀린 확인 예약 실패:", err.message));

    const arm = () => {
        const at = nextSlot(new Date(), time);
        console.log(`다음 확인: ${at.toISOString()}`);
        setTimeout(async () => {
            await scheduleAll(null).catch((err: Error) => console.error("매일 확인 예약 실패:", err.message));
            arm();
        }, at.getTime() - Date.now());
    };
    arm();
}

async function main() {
    await resetStaleRuns();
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
