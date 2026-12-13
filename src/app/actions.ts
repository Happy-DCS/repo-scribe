"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { LOG_BODY_MAX, LOG_TITLE_MAX } from "@/lib/log";
import { normalizePlan, PLAN_MAX } from "@/lib/plan";
import {
    disconnectAccount,
    pollDeviceLogin,
    requireAccount,
    startDeviceLogin,
} from "@/server/modules/account/account.service";
import type { RunMode } from "@/server/modules/logs/logs.runner";
import { editLog } from "@/server/modules/logs/logs.edit";
import { listInstalledRepos } from "@/server/lib/github";
import {
    createIntegration,
    deleteIntegration,
    reissueToken,
    updateIntegration,
} from "@/server/modules/integrations/integrations.service";
import { AccessLostError, readHead } from "@/server/modules/logs/logs.inspect";
import {
    addRepo,
    getRepo,
    listAddableRepos,
    listRepos,
    removeRepo,
    setAccess,
    updateRepo,
} from "@/server/modules/repos/repos.service";
import { savePlan } from "@/server/modules/plans/plans.service";
import { enqueueRun } from "@/server/modules/runs/runs.service";
import { retryDelivery, sendPing } from "@/server/modules/deliveries/deliveries.service";
import { isValidTime, saveSchedule } from "@/server/modules/schedule/schedule.service";
import {
    addConnection,
    CLAUDE_MODELS,
    deleteConnection,
    KIND_LABEL,
    KINDS,
    listConnections,
    saveConnections,
    type ConnectionInput,
    type Kind,
} from "@/server/modules/settings/settings.service";

const MODES: RunMode[] = ["estimate", "preview", "record"];
const SHA = /^[0-9a-f]{7,40}$/i;

export async function startLogin() {
    return startDeviceLogin();
}

export async function pollLogin(id: string) {
    const result = await pollDeviceLogin(id);
    if (result.status === "done") revalidatePath("/", "layout");
    return result;
}

export async function disconnect() {
    await disconnectAccount();
    revalidatePath("/", "layout");
}

export async function listAddableAction() {
    const repos = await listAddableRepos();
    const nameCount = new Map<string, number>();
    for (const repo of repos) nameCount.set(repo.name, (nameCount.get(repo.name) ?? 0) + 1);
    return repos.map(({ id, name, fullName, private: isPrivate }) => ({
        id,
        label: (nameCount.get(name) ?? 0) > 1 ? fullName : name,
        private: isPrivate,
    }));
}

export async function addRepoAction(formData: FormData) {
    const githubRepoId = Number(formData.get("githubRepoId"));
    if (!Number.isInteger(githubRepoId)) return;
    const id = await addRepo(githubRepoId);
    revalidatePath("/", "layout");
    redirect(`/repos/${id}`);
}

export async function updateRepoAction(id: number, formData: FormData) {
    const displayName = String(formData.get("displayName") ?? "")
        .trim()
        .slice(0, 100);
    const planText = normalizePlan(String(formData.get("planText") ?? ""));
    await updateRepo(id, {
        displayName: displayName || "이름 없음",
        enabled: formData.get("enabled") === "on",
    });
    const error =
        planText.length > PLAN_MAX
            ? `계획은 최대 ${PLAN_MAX}자입니다.`
            : (await savePlan(id, planText || null, Number(formData.get("planRevision")))).status === "conflict"
              ? "그사이 계획이 바뀌어 계획은 저장하지 않았습니다. 최신 내용을 확인하고 다시 적어 주세요."
              : null;
    revalidatePath(`/repos/${id}`);
    revalidatePath("/", "layout");
    redirect(error ? `/repos/${id}?error=${encodeURIComponent(error)}` : `/repos/${id}`);
}

export async function removeRepoAction(id: number) {
    await removeRepo(id);
    revalidatePath("/", "layout");
    redirect("/");
}

export async function enqueueRunAction(id: number, formData: FormData) {
    const mode = String(formData.get("mode")) as RunMode;
    if (!MODES.includes(mode)) return;
    const base = String(formData.get("baseSha") ?? "").trim();
    const runId = await enqueueRun(id, mode, "manual", SHA.test(base) ? base : null);
    redirect(`/runs/${runId}`);
}

export async function updateLogAction(id: number, formData: FormData) {
    const title = String(formData.get("title") ?? "")
        .trim()
        .slice(0, LOG_TITLE_MAX);
    const body = String(formData.get("body") ?? "")
        .replace(/\r\n?/g, "\n")
        .trim()
        .slice(0, LOG_BODY_MAX);
    const tags: string[] = formData.getAll("tags").map(String);
    if (title && body) await editLog(id, { title, body, tags });
    revalidatePath("/", "layout");
    redirect(`/logs/${id}`);
}

function text(formData: FormData, name: string): string {
    return String(formData.get(name) ?? "").trim();
}

function settingsError(message: string): never {
    redirect(`/settings?error=${encodeURIComponent(message)}`);
}

const KEY_PREFIX: Partial<Record<Kind, string>> = { claude: "sk-ant-", openai: "sk-" };

function checkUrl(value: string, name: string) {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        settingsError(`${name}: 서버 주소가 올바른 URL이 아닙니다.`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:")
        settingsError(`${name}: 서버 주소는 http(s)여야 합니다.`);
}

export async function addConnectionAction(kind: Kind) {
    if (!KINDS.includes(kind)) return;
    const id = await addConnection(kind);
    revalidatePath("/settings");
    redirect(`/settings?open=${id}`);
}

export async function deleteConnectionAction(id: number) {
    await deleteConnection(id);
    revalidatePath("/settings");
    redirect("/settings");
}

export async function saveSettingsAction(formData: FormData) {
    const connections = new Map((await listConnections()).map((connection) => [connection.id, connection]));
    const order = formData
        .getAll("order")
        .map(Number)
        .filter((id) => connections.has(id));
    const models: readonly string[] = CLAUDE_MODELS;

    const inputs: ConnectionInput[] = order.map((id, index) => {
        const kind = connections.get(id)!.kind;
        const field = (name: string) => text(formData, `c${id}_${name}`);
        const name = field("name").slice(0, 60) || KIND_LABEL[kind];
        const enabled = formData.get(`c${id}_enabled`) === "on";
        const apiKey = field("apiKey");
        const prefix = KEY_PREFIX[kind];
        if (apiKey && (/\s/.test(apiKey) || (prefix && !apiKey.startsWith(prefix)))) {
            settingsError(`${name}: API 키는 ${prefix ?? "공백 없는 값"}로 시작해야 합니다.`);
        }
        const baseUrl = field("baseUrl");
        if (baseUrl) checkUrl(baseUrl, name);
        const modelLog = field("modelLog").slice(0, 100);
        const modelNotes = field("modelNotes").slice(0, 100) || modelLog;

        if (kind === "claude" && (!models.includes(modelLog) || !models.includes(modelNotes))) {
            settingsError(`${name}: Claude 모델을 목록에서 골라 주세요.`);
        }
        if (enabled && kind === "local" && !baseUrl) settingsError(`${name}: 서버 주소가 필요합니다.`);
        if (enabled && !modelLog) settingsError(`${name}: 로그 작성 모델 이름이 필요합니다.`);

        return {
            id,
            name,
            enabled,
            priority: index + 1,
            apiKey: apiKey || null,
            clearKey: formData.get(`c${id}_clearKey`) === "on",
            baseUrl: kind === "local" ? baseUrl.replace(/\/+$/, "") || null : null,
            modelLog: modelLog || null,
            modelNotes: modelNotes || null,
        };
    });
    if (inputs.length > 0 && !inputs.some((input) => input.enabled)) {
        settingsError("연결을 하나 이상 사용으로 선택해 주세요.");
    }

    await saveConnections(inputs);
    revalidatePath("/settings");
    redirect("/settings?saved=1");
}

export async function recheckAccessAction(id: number) {
    const repo = await getRepo(id);
    if (!repo) return;
    try {
        const account = await requireAccount();
        await readHead(account.token, { githubRepoId: repo.github_repo_id, fullName: repo.full_name });
        await setAccess(id, "ok");
    } catch (err) {
        if (!(err instanceof AccessLostError)) throw err;
        await setAccess(id, "lost", err.message);
    }
    revalidatePath("/", "layout");
}

export async function syncAccessAction() {
    const account = await requireAccount();
    const installed = new Set((await listInstalledRepos(account.token)).map((repo) => repo.id));
    const repos = await listRepos();
    let lost = 0;
    for (const repo of repos) {
        if (installed.has(Number(repo.github_repo_id))) {
            await setAccess(repo.id, "ok");
        } else {
            await setAccess(repo.id, "lost", new AccessLostError("not_installed").message);
            lost += 1;
        }
    }
    revalidatePath("/", "layout");
    return { total: repos.length, lost };
}

function integrationName(formData: FormData): string {
    return text(formData, "name").slice(0, 60) || "이름 없는 연동";
}

export async function createIntegrationAction(formData: FormData) {
    const issued = await createIntegration(integrationName(formData), formData.getAll("scopes").map(String));
    revalidatePath("/settings");
    return issued;
}

export async function updateIntegrationAction(id: number, formData: FormData): Promise<{ error: string | null }> {
    const webhookUrl = text(formData, "webhookUrl");
    if (webhookUrl) {
        try {
            const url = new URL(webhookUrl);
            if (url.protocol !== "http:" && url.protocol !== "https:")
                return { error: "받을 주소는 http(s)여야 합니다." };
        } catch {
            return { error: "받을 주소가 올바른 URL이 아닙니다." };
        }
    }
    await updateIntegration(id, {
        name: integrationName(formData),
        scopes: formData.getAll("scopes").map(String),
        enabled: formData.get("enabled") === "on",
        webhookUrl: webhookUrl.slice(0, 300) || null,
        events: formData.getAll("events").map(String),
    });
    revalidatePath("/settings");
    return { error: null };
}

export async function pingIntegrationAction(id: number) {
    const result = await sendPing(id);
    revalidatePath("/settings");
    return result;
}

export async function retryDeliveryAction(id: number) {
    await retryDelivery(id);
    revalidatePath("/settings");
}

export async function reissueTokenAction(id: number) {
    const token = await reissueToken(id);
    revalidatePath("/settings");
    return token;
}

export async function deleteIntegrationAction(id: number) {
    await deleteIntegration(id);
    revalidatePath("/settings");
}

export async function saveScheduleAction(formData: FormData) {
    const time = text(formData, "time");
    if (!isValidTime(time)) redirect(`/settings?error=${encodeURIComponent("확인 시각은 HH:MM 형식이어야 합니다.")}`);
    await saveSchedule({ enabled: formData.get("enabled") === "on", time });
    revalidatePath("/", "layout");
    redirect("/settings?saved=schedule");
}
