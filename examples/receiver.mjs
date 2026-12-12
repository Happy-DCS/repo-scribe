import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 3901);
const SECRET = process.env.SCRIBE_TOKEN;
const MAX_SKEW_SECONDS = 5 * 60;
const seen = new Set();

if (!SECRET) {
    console.error("SCRIBE_TOKEN 환경 변수에 연동 토큰(rsk_…)을 넣어 실행하세요.");
    process.exit(1);
}

function verify(headers, body) {
    const timestamp = headers["x-scribe-timestamp"];
    const signature = headers["x-scribe-signature"] ?? "";
    if (!timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return "시각이 맞지 않음";
    const expected = `sha256=${createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex")}`;
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return "서명이 맞지 않음";
    return null;
}

createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
        const problem = verify(req.headers, body);
        if (problem) {
            console.log(`거부: ${problem}`);
            res.writeHead(401).end(problem);
            return;
        }
        const delivery = req.headers["x-scribe-delivery"];
        if (seen.has(delivery)) {
            console.log(`중복 전달 무시: ${delivery}`);
            res.writeHead(200).end("duplicate");
            return;
        }
        seen.add(delivery);
        const payload = JSON.parse(body);
        const log = payload.data?.log;
        console.log(`받음: ${payload.event} (${delivery})${log ? ` — ${log.title}` : ""}`);
        res.writeHead(200).end("ok");
    });
}).listen(PORT, "127.0.0.1", async () => {
    const url = `http://127.0.0.1:${PORT}/`;
    console.log(`수신 대기: ${url}`);
    if (!process.env.SCRIBE_API) return;
    const response = await fetch(`${process.env.SCRIBE_API}/api/v1/me/webhook`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url, events: ["log.created"] }),
    });
    console.log(`받을 주소 등록: ${response.status}`, (await response.json()).error?.message ?? "");
});
