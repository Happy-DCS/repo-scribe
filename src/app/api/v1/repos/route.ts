import { json, withAuth } from "@/server/modules/api/api.auth";
import { repoView } from "@/server/modules/api/api.views";
import { listRepos } from "@/server/modules/repos/repos.service";

export async function GET(request: Request) {
    return withAuth(request, "repos:read", async () => json((await listRepos()).map(repoView)));
}
