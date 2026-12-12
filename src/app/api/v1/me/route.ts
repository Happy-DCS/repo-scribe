import { json, withAuth } from "@/server/modules/api/api.auth";

export async function GET(request: Request) {
    return withAuth(request, null, async (integration) =>
        json({ integration: { id: integration.id, name: integration.name, scopes: integration.scopes } }),
    );
}
