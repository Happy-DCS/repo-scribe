import { AddConnectionButton, ConnectionList } from "@/components/ConnectionList";
import { Integrations } from "@/components/Integrations";
import { listIntegrations, SCOPE_LABEL, SCOPES } from "@/server/modules/integrations/integrations.service";
import { CLAUDE_MODELS, listConnections } from "@/server/modules/settings/settings.service";

import { saveSettingsAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
    const params = await searchParams;
    const [connections, integrations] = await Promise.all([listConnections(), listIntegrations()]);
    const saved = params.saved === "1";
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
                items={integrations.map((integration) => ({
                    id: integration.id,
                    name: integration.name,
                    tokenHint: integration.tokenHint,
                    scopes: integration.scopes,
                    enabled: integration.enabled,
                    lastUsedAt: integration.lastUsedAt?.toISOString() ?? null,
                    tokenIssuedAt: integration.tokenIssuedAt.toISOString(),
                }))}
            />
        </section>
    );
}
