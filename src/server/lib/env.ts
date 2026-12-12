function required(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name}이 설정되지 않았습니다 (.env.example 참고)`);
    return value;
}

export const env = {
    get databaseUrl() {
        return required("DATABASE_URL");
    },
    get githubClientId() {
        return required("GITHUB_CLIENT_ID");
    },
    get tokenEncryptionKey() {
        const key = required("TOKEN_ENCRYPTION_KEY");
        if (!/^[0-9a-f]{64}$/i.test(key)) throw new Error("TOKEN_ENCRYPTION_KEY는 64자리 hex여야 합니다");
        return key;
    },
    get githubInstallUrl(): string | null {
        const slug = process.env.GITHUB_APP_SLUG?.trim();
        return slug ? `https://github.com/apps/${slug}/installations/new` : null;
    },
    modelLog: process.env.MODEL_LOG?.trim() || "claude-sonnet-5-5",
    modelNotes: process.env.MODEL_NOTES?.trim() || "claude-haiku-5-5",
    logTime: process.env.LOG_TIME?.trim() || "23:30",
    logSchedule: (process.env.LOG_SCHEDULE?.trim() || "on") !== "off",
};
