import { formatKst } from "@/lib/format";
import { ProviderList } from "@/components/ProviderList";
import { CLAUDE_MODELS, getSettingsView } from "@/server/modules/settings/settings.service";

import { saveSettingsAction } from "../actions";

export const dynamic = "force-dynamic";

function ModelSelect({ name, value }: { name: string; value: string }) {
    return (
        <select name={name} defaultValue={value}>
            {CLAUDE_MODELS.map((model) => (
                <option key={model} value={model}>
                    {model}
                </option>
            ))}
        </select>
    );
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
    const params = await searchParams;
    const settings = await getSettingsView();
    const saved = params.saved === "1";
    const error = typeof params.error === "string" ? params.error : null;

    return (
        <section className="panel">
            <div className="panel-head">
                <h2>설정</h2>
                <span className="muted">마지막 저장 {formatKst(settings.updatedAt)}</span>
            </div>
            {saved && <p className="notice">저장했습니다.</p>}
            {error && <p className="notice error">{error}</p>}

            <form action={saveSettingsAction} className="settings-form">
                <fieldset className="settings-group">
                    <legend>사용할 모델</legend>
                    <p className="muted settings-help">
                        여러 개를 함께 켤 수 있습니다. 상단을 최우선으로 쓰고, 연결되지 않거나 실패하면 다음 순위로
                        넘어갑니다.
                    </p>
                    <ProviderList
                        items={[
                            {
                                id: "claude",
                                title: "Claude (Anthropic API)",
                                description: "Console에서 발급한 API 키로 호출합니다. 사용량만큼 비용이 듭니다.",
                                enabled: settings.claude.enabled,
                                priority: settings.claude.priority,
                            },
                            {
                                id: "openai",
                                title: "OpenAI",
                                description: "OpenAI 플랫폼에서 발급한 API 키로 호출합니다. 사용량만큼 비용이 듭니다.",
                                enabled: settings.openai.enabled,
                                priority: settings.openai.priority,
                            },
                            {
                                id: "local",
                                title: "로컬 모델",
                                description:
                                    "이 PC에서 돌리는 OpenAI 호환 서버(Ollama, LM Studio 등)를 씁니다. 비용이 들지 않습니다.",
                                enabled: settings.local.enabled,
                                priority: settings.local.priority,
                            },
                        ].sort((x, y) => x.priority - y.priority)}
                    />
                </fieldset>

                <fieldset className="settings-group settings-claude">
                    <legend>Claude</legend>
                    <label className="field">
                        API 키
                        <input
                            type="password"
                            name="anthropicApiKey"
                            autoComplete="off"
                            placeholder={
                                settings.claude.keyHint
                                    ? `저장됨 (${settings.claude.keyHint}) · 바꿀 때만 입력`
                                    : "sk-ant-…"
                            }
                        />
                        <span className="muted">
                            {settings.claude.keyHint
                                ? "비워 두면 저장된 키를 그대로 씁니다."
                                : settings.claude.keyFromEnv
                                  ? "저장된 키가 없어 .env.local의 ANTHROPIC_API_KEY를 씁니다."
                                  : "저장된 키가 없습니다."}
                        </span>
                    </label>
                    {settings.claude.keyHint && (
                        <label className="row">
                            <input type="checkbox" name="clearAnthropicKey" />
                            저장된 키 지우기
                        </label>
                    )}
                    <div className="field-row">
                        <label className="field">
                            로그 작성 모델
                            <ModelSelect name="claudeModelLog" value={settings.claude.modelLog} />
                        </label>
                        <label className="field">
                            커밋 메모 모델
                            <ModelSelect name="claudeModelNotes" value={settings.claude.modelNotes} />
                        </label>
                    </div>
                </fieldset>

                <fieldset className="settings-group settings-openai">
                    <legend>OpenAI</legend>
                    <label className="field">
                        API 키
                        <input
                            type="password"
                            name="openaiApiKey"
                            autoComplete="off"
                            placeholder={
                                settings.openai.keyHint
                                    ? `저장됨 (${settings.openai.keyHint}) · 바꿀 때만 입력`
                                    : "sk-…"
                            }
                        />
                        <span className="muted">
                            {settings.openai.keyHint ? "비워 두면 저장된 키를 그대로 씁니다." : "저장된 키가 없습니다."}
                        </span>
                    </label>
                    {settings.openai.keyHint && (
                        <label className="row">
                            <input type="checkbox" name="clearOpenaiKey" />
                            저장된 키 지우기
                        </label>
                    )}
                    <div className="field-row">
                        <label className="field">
                            로그 작성 모델
                            <input
                                type="text"
                                name="openaiModelLog"
                                defaultValue={settings.openai.modelLog}
                                placeholder="예: gpt-5"
                            />
                        </label>
                        <label className="field">
                            커밋 메모 모델
                            <input
                                type="text"
                                name="openaiModelNotes"
                                defaultValue={settings.openai.modelNotes}
                                placeholder="비우면 로그 작성 모델과 같게"
                            />
                        </label>
                    </div>
                </fieldset>

                <fieldset className="settings-group settings-local">
                    <legend>로컬 모델</legend>
                    <label className="field">
                        서버 주소
                        <input
                            type="url"
                            name="localBaseUrl"
                            defaultValue={settings.local.baseUrl}
                            placeholder="http://localhost:11434/v1"
                        />
                        <span className="muted">OpenAI 호환 API의 기본 주소입니다. Ollama는 /v1까지 적습니다.</span>
                    </label>
                    <div className="field-row">
                        <label className="field">
                            로그 작성 모델
                            <input
                                type="text"
                                name="localModelLog"
                                defaultValue={settings.local.modelLog}
                                placeholder="qwen3:32b"
                            />
                        </label>
                        <label className="field">
                            커밋 메모 모델
                            <input
                                type="text"
                                name="localModelNotes"
                                defaultValue={settings.local.modelNotes}
                                placeholder="비우면 로그 작성 모델과 같게"
                            />
                        </label>
                    </div>
                    <label className="field">
                        API 키 (선택)
                        <input
                            type="password"
                            name="localApiKey"
                            autoComplete="off"
                            placeholder={
                                settings.local.keyHint ? `저장됨 (${settings.local.keyHint})` : "필요한 서버만 입력"
                            }
                        />
                    </label>
                    {settings.local.keyHint && (
                        <label className="row">
                            <input type="checkbox" name="clearLocalKey" />
                            저장된 키 지우기
                        </label>
                    )}
                </fieldset>

                <div className="row">
                    <button className="btn btn-primary" type="submit">
                        저장
                    </button>
                    <span className="muted">키는 암호화해서 이 PC의 DB에만 저장합니다.</span>
                </div>
            </form>
        </section>
    );
}
