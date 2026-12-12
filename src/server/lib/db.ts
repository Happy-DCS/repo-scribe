import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from "mysql2/promise";

import { env } from "./env";

const globalForDb = globalThis as unknown as { scribePool?: Pool };

export function getDb(): Pool {
    globalForDb.scribePool ??= mysql.createPool({ uri: env.databaseUrl, connectionLimit: 5, timezone: "Z" });
    return globalForDb.scribePool;
}

export async function queryRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const [rows] = await getDb().query<RowDataPacket[]>(sql, params);
    return rows as T[];
}

export async function execute(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
    const [result] = await getDb().execute<ResultSetHeader>(sql, params as never[]);
    return result;
}
