import { LOG_TAGS } from "@/lib/log";

import { commitView, logView, repoView } from "../api/api.views";
import { enqueueEvent } from "../deliveries/deliveries.service";
import { getRepo } from "../repos/repos.service";
import { getLog, updateLogContent } from "./logs.store";

export async function editLog(id: number, changes: { title: string; body: string; tags: string[] }) {
    const found = await getLog(id);
    if (!found || found.log.kind !== "dev") return;

    const tags = LOG_TAGS.filter((tag) => changes.tags.includes(tag));
    const before = LOG_TAGS.filter((tag) => found.log.tags.includes(tag));
    const same = changes.title === found.log.title && changes.body === found.log.body && tags.join() === before.join();
    if (same) return;

    await updateLogContent(id, { title: changes.title, body: changes.body, tags });
    const fresh = await getLog(id);
    const repo = await getRepo(found.log.repo_id);
    if (!fresh || !repo) return;
    await enqueueEvent(
        "log.updated",
        { repo: repoView(repo), log: { ...logView(fresh.log), commits: fresh.commits.map(commitView) } },
        { logId: id },
    ).catch((err) => console.error("log.updated 전달 예약 실패:", err instanceof Error ? err.message : err));
}
