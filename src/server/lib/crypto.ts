import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { env } from "./env";

const ALGORITHM = "aes-256-gcm";

function key(): Buffer {
    return Buffer.from(env.tokenEncryptionKey, "hex");
}

export function encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, key(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decrypt(payload: string): string {
    const [iv, tag, encrypted] = payload.split(".").map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv(ALGORITHM, key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
