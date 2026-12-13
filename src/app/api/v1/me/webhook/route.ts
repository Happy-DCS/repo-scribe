import { apiError, json, withAuth } from "@/server/modules/api/api.auth";
import { sendPing } from "@/server/modules/deliveries/deliveries.service";
import {
    EVENT_SCOPE,
    EVENTS,
    getWebhook,
    setWebhook,
    type EventName,
} from "@/server/modules/integrations/integrations.service";

const URL_MAX = 300;

type WebhookBody = { url?: unknown; events?: unknown; ping?: unknown };

function checkUrl(value: unknown): string | null {
    if (typeof value !== "string" || value.length > URL_MAX) return null;
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
        return null;
    }
}

export async function GET(request: Request) {
    return withAuth(request, null, async (integration) => json(await getWebhook(integration.id)));
}

export async function PUT(request: Request) {
    return withAuth(request, null, async (integration) => {
        const body = (await request.json().catch(() => null)) as WebhookBody | null;
        if (!body || typeof body !== "object") return apiError(400, "bad_request", "JSON 본문이 필요합니다");

        const url = checkUrl(body.url);
        if (!url) return apiError(400, "bad_request", `url은 http(s) 주소여야 합니다 (최대 ${URL_MAX}자)`);

        const requested =
            body.events === undefined
                ? EVENTS.filter((event) => integration.scopes.includes(EVENT_SCOPE[event]))
                : body.events;
        if (!Array.isArray(requested) || requested.some((event) => typeof event !== "string")) {
            return apiError(400, "bad_request", "events는 문자열 배열이어야 합니다");
        }
        const known: readonly string[] = EVENTS;
        const unknown = requested.filter((event) => !known.includes(event));
        if (unknown.length > 0) {
            return apiError(400, "bad_request", `모르는 이벤트입니다: ${unknown.join(", ")}`, { available: EVENTS });
        }
        const events = requested as EventName[];
        const denied = events.filter((event) => !integration.scopes.includes(EVENT_SCOPE[event]));
        if (denied.length > 0) {
            return apiError(403, "forbidden", `권한이 없어 받을 수 없는 이벤트입니다: ${denied.join(", ")}`, {
                required: denied.map((event) => EVENT_SCOPE[event]),
            });
        }

        await setWebhook(integration.id, url, events);
        const ping = body.ping === true ? await sendPing(integration.id) : undefined;
        return json({ url, events, ...(ping ? { ping } : {}) });
    });
}

export async function DELETE(request: Request) {
    return withAuth(request, null, async (integration) => {
        await setWebhook(integration.id, null, []);
        return json({ url: null, events: [] });
    });
}
