import { apiError, json, notFound, positiveInt, withAuth } from "@/server/modules/api/api.auth";
import { logView } from "@/server/modules/api/api.views";
import { listLogsSince } from "@/server/modules/logs/logs.store";
import { getRepo } from "@/server/modules/repos/repos.service";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export async function GET(request: Request, ctx: RouteContext<"/api/v1/repos/[id]/logs">) {
    return withAuth(request, "logs:read", async () => {
        const id = positiveInt((await ctx.params).id);
        const repo = id ? await getRepo(id) : null;
        if (!repo) return notFound("저장소를 찾을 수 없습니다");

        const url = new URL(request.url);
        const sinceText = url.searchParams.get("since");
        const since = sinceText ? new Date(sinceText) : null;
        if (since && Number.isNaN(since.getTime())) {
            return apiError(400, "bad_request", "since는 ISO 형식 시각이어야 합니다 (예: 2026-12-12T00:00:00Z)");
        }
        const limit = Math.min(positiveInt(url.searchParams.get("limit")) ?? DEFAULT_LIMIT, MAX_LIMIT);

        const logs = (await listLogsSince(repo.id, since, limit)).map(logView);
        return json(logs, { headers: { "X-Next-Since": logs.at(-1)?.createdAt ?? sinceText ?? "" } });
    });
}
