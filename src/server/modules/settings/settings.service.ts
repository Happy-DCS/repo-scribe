import { decrypt, encrypt } from "@/server/lib/crypto";
import { execute, queryRows } from "@/server/lib/db";

const SETTINGS_ID = 1;

export const CLAUDE_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export const PROVIDERS = ["claude", "openai", "local"] as const;

export type Provider = (typeof PROVIDERS)[number];

type SettingsRow = {
    claude_enabled: number;
    claude_priority: number;
    anthropic_api_key_encrypted: string | null;
    claude_model_log: string;
    claude_model_notes: string;
    openai_enabled: number;
    openai_priority: number;
    openai_api_key_encrypted: string | null;
    openai_model_log: string | null;
    openai_model_notes: string | null;
    local_enabled: number;
    local_priority: number;
    local_base_url: string | null;
    local_api_key_encrypted: string | null;
    local_model_log: string | null;
    local_model_notes: string | null;
    updated_at: Date;
};

type ProviderBase = {
    enabled: boolean;
    priority: number;
    keyHint: string | null;
    modelLog: string;
    modelNotes: string;
};

export type SettingsView = {
    claude: ProviderBase & { keyFromEnv: boolean };
    openai: ProviderBase;
    local: ProviderBase & { baseUrl: string };
    updatedAt: Date | null;
};

type ProviderInput = {
    enabled: boolean;
    priority: number;
    apiKey: string | null;
    clearKey: boolean;
    modelLog: string | null;
    modelNotes: string | null;
};

export type SettingsInput = {
    claude: ProviderInput & { modelLog: string; modelNotes: string };
    openai: ProviderInput;
    local: ProviderInput & { baseUrl: string | null };
};

async function loadRow(): Promise<SettingsRow | null> {
    const rows = await queryRows<SettingsRow>("SELECT * FROM app_settings WHERE id = ?", [SETTINGS_ID]);
    return rows[0] ?? null;
}

function keyHint(encrypted: string | null): string | null {
    if (!encrypted) return null;
    try {
        return `…${decrypt(encrypted).slice(-4)}`;
    } catch {
        return "복호화 실패 (다시 입력 필요)";
    }
}

function nextKey(input: ProviderInput, current: string | null): string | null {
    if (input.clearKey) return null;
    return input.apiKey ? encrypt(input.apiKey) : current;
}

export async function getSettingsView(): Promise<SettingsView> {
    const row = await loadRow();
    return {
        claude: {
            enabled: row ? Boolean(row.claude_enabled) : true,
            priority: row?.claude_priority ?? 1,
            keyHint: keyHint(row?.anthropic_api_key_encrypted ?? null),
            keyFromEnv: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
            modelLog: row?.claude_model_log ?? process.env.MODEL_LOG?.trim() ?? "claude-sonnet-5-5",
            modelNotes: row?.claude_model_notes ?? process.env.MODEL_NOTES?.trim() ?? "claude-haiku-5-5",
        },
        openai: {
            enabled: row ? Boolean(row.openai_enabled) : false,
            priority: row?.openai_priority ?? 2,
            keyHint: keyHint(row?.openai_api_key_encrypted ?? null),
            modelLog: row?.openai_model_log ?? "",
            modelNotes: row?.openai_model_notes ?? "",
        },
        local: {
            enabled: row ? Boolean(row.local_enabled) : false,
            priority: row?.local_priority ?? 3,
            baseUrl: row?.local_base_url ?? "",
            keyHint: keyHint(row?.local_api_key_encrypted ?? null),
            modelLog: row?.local_model_log ?? "",
            modelNotes: row?.local_model_notes ?? "",
        },
        updatedAt: row?.updated_at ?? null,
    };
}

export async function saveSettings(input: SettingsInput) {
    const row = await loadRow();
    const { claude, openai, local } = input;
    await execute(
        `INSERT INTO app_settings (id, claude_enabled, claude_priority, anthropic_api_key_encrypted, claude_model_log,
                                   claude_model_notes, openai_enabled, openai_priority, openai_api_key_encrypted,
                                   openai_model_log, openai_model_notes, local_enabled, local_priority, local_base_url,
                                   local_api_key_encrypted, local_model_log, local_model_notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS new
         ON DUPLICATE KEY UPDATE claude_enabled = new.claude_enabled, claude_priority = new.claude_priority,
             anthropic_api_key_encrypted = new.anthropic_api_key_encrypted, claude_model_log = new.claude_model_log,
             claude_model_notes = new.claude_model_notes, openai_enabled = new.openai_enabled,
             openai_priority = new.openai_priority, openai_api_key_encrypted = new.openai_api_key_encrypted,
             openai_model_log = new.openai_model_log, openai_model_notes = new.openai_model_notes,
             local_enabled = new.local_enabled, local_priority = new.local_priority, local_base_url = new.local_base_url,
             local_api_key_encrypted = new.local_api_key_encrypted, local_model_log = new.local_model_log,
             local_model_notes = new.local_model_notes, updated_at = new.updated_at`,
        [
            SETTINGS_ID,
            claude.enabled ? 1 : 0,
            claude.priority,
            nextKey(claude, row?.anthropic_api_key_encrypted ?? null),
            claude.modelLog,
            claude.modelNotes,
            openai.enabled ? 1 : 0,
            openai.priority,
            nextKey(openai, row?.openai_api_key_encrypted ?? null),
            openai.modelLog,
            openai.modelNotes,
            local.enabled ? 1 : 0,
            local.priority,
            local.baseUrl,
            nextKey(local, row?.local_api_key_encrypted ?? null),
            local.modelLog,
            local.modelNotes,
            new Date(),
        ],
    );
}
