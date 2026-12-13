import { json, notFound, positiveInt, withAuth } from "@/server/modules/api/api.auth";
import { commitView, logView } from "@/server/modules/api/api.views";
import { getLog } from "@/server/modules/logs/logs.store";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/logs/[id]">) {
    return withAuth(request, "logs:read", async () => {
        const id = positiveInt((await ctx.params).id);
        const found = id ? await getLog(id) : null;
        if (!found || found.log.kind !== "dev") return notFound("로그를 찾을 수 없습니다");
        return json({ ...logView(found.log), commits: found.commits.map(commitView) });
    });
}
