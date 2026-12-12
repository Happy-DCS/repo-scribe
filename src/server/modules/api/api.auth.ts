import { verifyToken, type Scope, type VerifiedIntegration } from "../integrations/integrations.service";

export type ApiError = { code: string; message: string };

export function json(data: unknown, init?: ResponseInit) {
    return Response.json({ data }, init);
}

export function apiError(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    return Response.json({ error: { code, message, ...extra } }, { status });
}

export function notFound(message: string) {
    return apiError(404, "not_found", message);
}

function bearer(request: Request): string | null {
    const header = request.headers.get("authorization") ?? "";
    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
    return match ? match[1] : null;
}

export async function withAuth(
    request: Request,
    scope: Scope | null,
    handler: (integration: VerifiedIntegration) => Promise<Response>,
): Promise<Response> {
    const integration = await verifyToken(bearer(request));
    if (!integration) {
        return apiError(401, "unauthorized", "유효한 연동 토큰이 필요합니다 (Authorization: Bearer rsk_…)");
    }
    if (scope && !integration.scopes.includes(scope)) {
        return apiError(403, "forbidden", `이 토큰에는 ${scope} 권한이 없습니다`, { required: scope });
    }
    try {
        return await handler(integration);
    } catch (err) {
        console.error("[api] 처리 실패:", err instanceof Error ? err.message : err);
        return apiError(500, "internal", "요청을 처리하지 못했습니다");
    }
}

export function positiveInt(value: string | null | undefined): number | null {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
}
