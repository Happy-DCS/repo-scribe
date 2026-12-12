"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { disconnectAccount, pollDeviceLogin, startDeviceLogin } from "@/server/modules/account/account.service";
import type { RunMode } from "@/server/modules/logs/logs.runner";
import { deleteLog } from "@/server/modules/logs/logs.store";
import { addRepo, listAddableRepos, removeRepo, updateRepo } from "@/server/modules/repos/repos.service";
import { enqueueRun } from "@/server/modules/runs/runs.service";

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
