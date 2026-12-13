import { getDb } from "@/server/lib/db";

import { planView, repoView } from "../api/api.views";
import { enqueueEvent } from "../deliveries/deliveries.service";
import { insertPlanLog } from "../logs/logs.store";
import { getRepo, type Repo } from "../repos/repos.service";
import { diffLines } from "./plans.diff";

export type PlanSaveResult = { status: "saved" | "unchanged" | "conflict"; repo: Repo } | { status: "missing" };

export type PlanOrigin = { integrationId: number; integrationName: string; note: string | null };

export async function savePlan(
    repoId: number,
    planText: string | null,
    baseRevision: number,
    origin: PlanOrigin | null = null,
): Promise<PlanSaveResult> {
    const connection = await getDb().getConnection();
    let logId: number;
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query("SELECT * FROM repos WHERE id = ? FOR UPDATE", [repoId]);
        const current = (rows as Repo[])[0];
        const same = current && (current.plan_text ?? null) === planText;
        if (!current || current.plan_revision !== baseRevision || same) {
            await connection.rollback();
            if (!current) return { status: "missing" };
            return { status: current.plan_revision !== baseRevision ? "conflict" : "unchanged", repo: current };
        }

        const now = new Date();
        await connection.execute(
            `UPDATE repos SET plan_text = ?, plan_revision = plan_revision + 1, plan_updated_at = ?, updated_at = ?
             WHERE id = ?`,
            [planText, now, now, repoId],
        );
        const source = origin ? `${origin.integrationName} · ${origin.note ?? "API 수정"}` : "웹에서 직접 수정";
        const changes = diffLines(current.plan_text ?? "", planText ?? "");
        logId = await insertPlanLog(connection, {
            repoId,
            title: `계획서 수정 · ${source}`,
            body: ["### 바뀐 줄", "~~~~", ...changes, "~~~~"].join("\n"),
            createdAt: now,
        });
        await connection.commit();
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }

    const repo = await getRepo(repoId);
    if (!repo) return { status: "missing" };
    await enqueueEvent(
        "plan.updated",
        { repo: repoView(repo), plan: planView(repo) },
        { logId, excludeIntegrationId: origin?.integrationId ?? null },
    ).catch((err) => console.error("plan.updated 전달 예약 실패:", err instanceof Error ? err.message : err));
    return { status: "saved", repo };
}
