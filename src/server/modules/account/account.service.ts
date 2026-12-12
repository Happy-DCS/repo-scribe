import { randomUUID } from "node:crypto";

import { decrypt, encrypt } from "@/server/lib/crypto";
import { execute, queryRows } from "@/server/lib/db";
import { fetchUser, requestAccessToken, requestDeviceCode, type DeviceCode } from "@/server/lib/github";

const ACCOUNT_ID = 1;

type DeviceSession = { device: DeviceCode; expiresAt: number; nextPollAt: number; interval: number };

const globalForDevice = globalThis as unknown as { deviceSessions?: Map<string, DeviceSession> };
const sessions = (globalForDevice.deviceSessions ??= new Map());

export type Account = { login: string; token: string };

export async function getAccount(): Promise<Account | null> {
    const rows = await queryRows<{ github_login: string; access_token_encrypted: string }>(
        "SELECT github_login, access_token_encrypted FROM github_account WHERE id = ?",
        [ACCOUNT_ID],
    );
    const row = rows[0];
    return row ? { login: row.github_login, token: decrypt(row.access_token_encrypted) } : null;
}

export async function requireAccount(): Promise<Account> {
    const account = await getAccount();
    if (!account) throw new Error("GitHub 계정이 연결되지 않았습니다");
    return account;
}

async function saveAccount(token: string) {
    const user = await fetchUser(token);
    const now = new Date();
    await execute(
        `INSERT INTO github_account (id, github_user_id, github_login, access_token_encrypted, linked_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?) AS new
         ON DUPLICATE KEY UPDATE github_user_id = new.github_user_id, github_login = new.github_login,
             access_token_encrypted = new.access_token_encrypted, updated_at = new.updated_at`,
        [ACCOUNT_ID, user.id, user.login, encrypt(token), now, now],
    );
    return user.login;
}

export async function disconnectAccount() {
    await execute("DELETE FROM github_account WHERE id = ?", [ACCOUNT_ID]);
}

export async function startDeviceLogin() {
    const device = await requestDeviceCode();
    const id = randomUUID();
    const now = Date.now();
    sessions.set(id, {
        device,
        expiresAt: now + device.expires_in * 1000,
        nextPollAt: now + device.interval * 1000,
        interval: device.interval,
    });
    return {
        id,
        userCode: device.user_code,
        verificationUri: device.verification_uri,
        expiresAt: now + device.expires_in * 1000,
        interval: device.interval,
    };
}

export type DevicePoll =
    { status: "pending" } | { status: "done"; login: string } | { status: "failed"; reason: string };

export async function pollDeviceLogin(id: string): Promise<DevicePoll> {
    const session = sessions.get(id);
    if (!session) return { status: "failed", reason: "session_not_found" };
    const now = Date.now();
    if (now > session.expiresAt) {
        sessions.delete(id);
        return { status: "failed", reason: "expired_token" };
    }
    if (now < session.nextPollAt) return { status: "pending" };

    const result = await requestAccessToken(session.device.device_code);
    if (result.access_token) {
        sessions.delete(id);
        return { status: "done", login: await saveAccount(result.access_token) };
    }
    if (result.error === "slow_down") session.interval = result.interval ?? session.interval + 5;
    if (result.error === "authorization_pending" || result.error === "slow_down") {
        session.nextPollAt = now + session.interval * 1000;
        return { status: "pending" };
    }
    sessions.delete(id);
    return { status: "failed", reason: result.error ?? "unknown" };
}
