import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostname(host: string | null): string | null {
    if (!host) return null;
    const match = /^(\[[^\]]+\]|[^:]+)(?::\d+)?$/.exec(host.trim().toLowerCase());
    return match ? match[1] : null;
}

export function proxy(request: NextRequest) {
    const name = hostname(request.headers.get("host"));
    if (!name || !LOCAL_HOSTS.has(name)) {
        return new NextResponse("이 서비스는 localhost로만 접속할 수 있습니다.", {
            status: 421,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
    }
    return NextResponse.next();
}
