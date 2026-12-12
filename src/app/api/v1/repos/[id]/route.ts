import { json, notFound, positiveInt, withAuth } from "@/server/modules/api/api.auth";
import { repoView } from "@/server/modules/api/api.views";
import { getRepo } from "@/server/modules/repos/repos.service";

export async function GET(request: Request, ctx: RouteContext<"/api/v1/repos/[id]">) {
    return withAuth(request, "repos:read", async () => {
        const id = positiveInt((await ctx.params).id);
        const repo = id ? await getRepo(id) : null;
        return repo ? json(repoView(repo)) : notFound("저장소를 찾을 수 없습니다");
    });
}
