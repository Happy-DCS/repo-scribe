import { AddConnectionButton, ConnectionList } from "@/components/ConnectionList";
import { Integrations } from "@/components/Integrations";
import { listRecentDeliveries } from "@/server/modules/deliveries/deliveries.service";
import {
    EVENT_LABEL,
    EVENTS,
    listIntegrations,
    SCOPE_LABEL,
    SCOPES,
} from "@/server/modules/integrations/integrations.service";
import { CLAUDE_MODELS, listConnections } from "@/server/modules/settings/settings.service";

import { getSchedule } from "@/server/modules/schedule/schedule.service";

import { saveScheduleAction, saveSettingsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
    const params = await searchParams;
    const [connections, integrations, schedule] = await Promise.all([
        listConnections(),
        listIntegrations(),
        getSchedule(),
    ]);
    const deliveries = new Map(
        await Promise.all(
            integrations.map(
                async (integration) => [integration.id, await listRecentDeliveries(integration.id)] as const,
            ),
        ),
    );
    const saved = params.saved === "1";
    const scheduleSaved = params.saved === "schedule";
    const error = typeof params.error === "string" ? params.error : null;
    const openId = typeof params.open === "string" ? Number(params.open) : null;
    const listKey = connections
        .map((connection) => `${connection.id}:${connection.priority}:${connection.updatedAt.getTime()}`)
        .join(",");

    return (
        <section className="panel">
            <div className="panel-head">
                <h2>설정</h2>
            </div>
            {saved && <p className="notice">저장했습니다.</p>}
            {error && <p className="notice error">{error}</p>}

            {scheduleSaved && <p className="notice">매일 확인 설정을 저장했습니다. 워커가 1분 안에 반영합니다.</p>}
            <form action={saveScheduleAction} className="settings-form">
                <fieldset className="settings-group">
                    <legend>매일 확인</legend>
                    <p className="muted settings-help">
                        정한 시각(한국 시간)에 추적 중인 저장소를 확인해 새 커밋이 있으면 로그를 기록합니다. 그 시각에
                        PC가 꺼져 있었다면 워커가 다시 켜질 때 이어서 확인합니다.
                    </p>
                    <div className="row">
                        <label className="row">
                            <input type="checkbox" name="enabled" defaultChecked={schedule.enabled} />
                            매일 확인 사용
                        </label>
                        <label className="row">
                            시각
                            <input type="time" name="time" defaultValue={schedule.time} required />
                        </label>
                        <button className="btn btn-primary" type="submit">
                            저장
                        </button>
                    </div>
                </fieldset>
            </form>

            <form action={saveSettingsAction} className="settings-form">
                <fieldset className="settings-group">
                    <legend>사용할 모델</legend>
                    <div className="settings-help-row">
                        <p className="muted settings-help">
                            여러 개를 함께 켤 수 있습니다. 상단을 최우선으로 쓰고, 연결되지 않거나 실패하면 다음 순위로
                            넘어갑니다.
                        </p>
                        <AddConnectionButton />
                    </div>
                    <ConnectionList
                        key={listKey}
                        connections={connections}
                        openId={openId}
                        claudeModels={CLAUDE_MODELS}
                    />
                </fieldset>

                <div className="row">
                    <button className="btn btn-primary" type="submit" disabled={connections.length === 0}>
                        저장
                    </button>
                    <span className="muted">키는 암호화해서 이 PC의 DB에만 저장합니다.</span>
                </div>
            </form>

            <Integrations
                scopes={SCOPES.map((scope) => ({ value: scope, label: SCOPE_LABEL[scope] }))}
                events={EVENTS.map((event) => ({ value: event, label: EVENT_LABEL[event] }))}
                items={integrations.map((integration) => ({
                    id: integration.id,
                    name: integration.name,
                    tokenHint: integration.tokenHint,
                    scopes: integration.scopes,
                    enabled: integration.enabled,
                    lastUsedAt: integration.lastUsedAt?.toISOString() ?? null,
                    tokenIssuedAt: integration.tokenIssuedAt.toISOString(),
                    webhookUrl: integration.webhookUrl,
                    events: integration.events,
                    deliveries: (deliveries.get(integration.id) ?? []).map((delivery) => ({
                        id: delivery.id,
                        event: delivery.event,
                        status: delivery.status,
                        attempts: delivery.attempts,
                        nextAttemptAt: delivery.nextAttemptAt?.toISOString() ?? null,
                        lastStatusCode: delivery.lastStatusCode,
                        lastError: delivery.lastError,
                        createdAt: delivery.createdAt.toISOString(),
                    })),
                }))}
            />
        </section>
    );
}
