import { normalizePlan, PLAN_MAX } from "@/lib/plan";
import { apiError, json, notFound, positiveInt, withAuth } from "@/server/modules/api/api.auth";
import { planView } from "@/server/modules/api/api.views";
import { savePlan } from "@/server/modules/plans/plans.service";
import { getRepo } from "@/server/modules/repos/repos.service";

const NOTE_MAX = 40;

type PlanBody = { planText?: unknown; baseRevision?: unknown; note?: unknown };

export async function GET(request: Request, ctx: RouteContext<"/api/v1/repos/[id]/plan">) {
    return withAuth(request, "plans:read", async () => {
        const id = positiveInt((await ctx.params).id);
        const repo = id ? await getRepo(id) : null;
        return repo ? json(planView(repo)) : notFound("저장소를 찾을 수 없습니다");
    });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/v1/repos/[id]/plan">) {
    return withAuth(request, "plans:write", async (integration) => {
        const id = positiveInt((await ctx.params).id);
        if (!id) return notFound("저장소를 찾을 수 없습니다");

        const body = (await request.json().catch(() => null)) as PlanBody | null;
        if (!body || typeof body.planText !== "string" || !Number.isInteger(body.baseRevision)) {
            return apiError(400, "bad_request", "planText(문자열)와 baseRevision(정수)이 필요합니다");
        }
        const planText = normalizePlan(body.planText);
        if (!planText) return apiError(400, "bad_request", "planText가 비어 있습니다");
        if (planText.length > PLAN_MAX) {
            return apiError(400, "bad_request", `계획은 최대 ${PLAN_MAX}자입니다 (${planText.length}자)`);
        }

        const note = typeof body.note === "string" ? body.note.trim().slice(0, NOTE_MAX) : "";
        const result = await savePlan(id, planText, body.baseRevision as number, {
            integrationId: integration.id,
            integrationName: integration.name,
            note: note || null,
        });
        if (result.status === "missing") return notFound("저장소를 찾을 수 없습니다");
        if (result.status === "conflict") {
            return apiError(409, "conflict", "그사이 계획이 바뀌었습니다", { plan: planView(result.repo) });
        }
        return json(planView(result.repo));
    });
}
