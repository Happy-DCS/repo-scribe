"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { disconnectAccount, pollDeviceLogin, startDeviceLogin } from "@/server/modules/account/account.service";
import type { RunMode } from "@/server/modules/logs/logs.runner";
import { deleteLog } from "@/server/modules/logs/logs.store";
import { addRepo, listAddableRepos, removeRepo, updateRepo } from "@/server/modules/repos/repos.service";
import { enqueueRun } from "@/server/modules/runs/runs.service";
import { CLAUDE_MODELS, PROVIDERS, saveSettings, type Provider } from "@/server/modules/settings/settings.service";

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
    return repos.map(({ id, fullName, private: isPrivate }) => ({ id, fullName, private: isPrivate }));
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
    const planText = String(formData.get("planText") ?? "").trim();
    await updateRepo(id, {
        displayName: displayName || "이름 없음",
        planText: planText || null,
        enabled: formData.get("enabled") === "on",
    });
    revalidatePath(`/repos/${id}`);
    revalidatePath("/", "layout");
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

export async function deleteLogAction(id: number, repoId: number) {
    await deleteLog(id);
    redirect(`/repos/${repoId}`);
}

function text(formData: FormData, name: string): string {
    return String(formData.get(name) ?? "").trim();
}

function settingsError(message: string): never {
    redirect(`/settings?error=${encodeURIComponent(message)}`);
}

function priority(formData: FormData, name: string): number {
    const value = Number(formData.get(name));
    return Number.isInteger(value) && value >= 1 && value <= PROVIDERS.length ? value : PROVIDERS.length;
}

function apiKey(formData: FormData, name: string, prefix: string, label: string): string | null {
    const value = text(formData, name);
    if (value && (/\s/.test(value) || !value.startsWith(prefix))) {
        settingsError(`${label} API 키는 ${prefix}로 시작하는 값이어야 합니다.`);
    }
    return value || null;
}

export async function saveSettingsAction(formData: FormData) {
    const enabled = Object.fromEntries(PROVIDERS.map((id) => [id, formData.get(`${id}Enabled`) === "on"])) as Record<
        Provider,
        boolean
    >;
    const priorities = Object.fromEntries(PROVIDERS.map((id) => [id, priority(formData, `${id}Priority`)])) as Record<
        Provider,
        number
    >;
    const active = PROVIDERS.filter((id) => enabled[id]);
    if (active.length === 0) settingsError("모델을 하나 이상 사용으로 선택해 주세요.");
    if (new Set(active.map((id) => priorities[id])).size !== active.length) {
        settingsError("사용하는 모델끼리 우선순위가 겹치지 않게 정해 주세요.");
    }

    const claudeModelLog = text(formData, "claudeModelLog");
    const claudeModelNotes = text(formData, "claudeModelNotes");
    const models: readonly string[] = CLAUDE_MODELS;
    if (!models.includes(claudeModelLog) || !models.includes(claudeModelNotes)) {
        settingsError("Claude 모델을 목록에서 골라 주세요.");
    }
    const anthropicApiKey = apiKey(formData, "anthropicApiKey", "sk-ant-", "Claude");

    const openaiApiKey = apiKey(formData, "openaiApiKey", "sk-", "OpenAI");
    const openaiModelLog = text(formData, "openaiModelLog");
    const openaiModelNotes = text(formData, "openaiModelNotes");
    if (enabled.openai && !openaiModelLog) settingsError("OpenAI를 쓰려면 로그 작성 모델 이름이 필요합니다.");

    const localBaseUrl = text(formData, "localBaseUrl");
    if (localBaseUrl) {
        let url: URL;
        try {
            url = new URL(localBaseUrl);
        } catch {
            settingsError("로컬 서버 주소가 올바른 URL이 아닙니다.");
        }
        if (url.protocol !== "http:" && url.protocol !== "https:") {
            settingsError("로컬 서버 주소는 http(s)여야 합니다.");
        }
    }
    const localModelLog = text(formData, "localModelLog");
    const localModelNotes = text(formData, "localModelNotes");
    if (enabled.local && (!localBaseUrl || !localModelLog)) {
        settingsError("로컬 모델을 쓰려면 서버 주소와 로그 작성 모델 이름이 필요합니다.");
    }

    await saveSettings({
        claude: {
            enabled: enabled.claude,
            priority: priorities.claude,
            apiKey: anthropicApiKey,
            clearKey: formData.get("clearAnthropicKey") === "on",
            modelLog: claudeModelLog,
            modelNotes: claudeModelNotes,
        },
        openai: {
            enabled: enabled.openai,
            priority: priorities.openai,
            apiKey: openaiApiKey,
            clearKey: formData.get("clearOpenaiKey") === "on",
            modelLog: openaiModelLog.slice(0, 100) || null,
            modelNotes: (openaiModelNotes || openaiModelLog).slice(0, 100) || null,
        },
        local: {
            enabled: enabled.local,
            priority: priorities.local,
            baseUrl: localBaseUrl.replace(/\/+$/, "") || null,
            apiKey: text(formData, "localApiKey") || null,
            clearKey: formData.get("clearLocalKey") === "on",
            modelLog: localModelLog.slice(0, 100) || null,
            modelNotes: (localModelNotes || localModelLog).slice(0, 100) || null,
        },
    });
    revalidatePath("/settings");
    redirect("/settings?saved=1");
}
