"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { pollLogin, startLogin } from "@/app/actions";

type Login = Awaited<ReturnType<typeof startLogin>>;

const FAILURE_TEXT: Record<string, string> = {
    expired_token: "코드가 만료됐습니다. 다시 시작해 주세요.",
    access_denied: "GitHub에서 연결을 거부했습니다.",
    session_not_found: "로그인 세션이 사라졌습니다. 다시 시작해 주세요.",
};

export function DeviceLogin() {
    const router = useRouter();
    const [login, setLogin] = useState<Login | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [starting, setStarting] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!login) return;
        const poll = async () => {
            const result = await pollLogin(login.id).catch(() => ({ status: "pending" as const }));
            if (result.status === "done") {
                setLogin(null);
                router.refresh();
                return;
            }
            if (result.status === "failed") {
                setLogin(null);
                setError(FAILURE_TEXT[result.reason] ?? `연결에 실패했습니다 (${result.reason})`);
                return;
            }
            timer.current = setTimeout(poll, login.interval * 1000);
        };
        timer.current = setTimeout(poll, login.interval * 1000);
        return () => {
            if (timer.current) clearTimeout(timer.current);
        };
    }, [login, router]);

    const begin = async () => {
        setStarting(true);
        setError(null);
        try {
            setLogin(await startLogin());
        } catch (err) {
            setError(err instanceof Error ? err.message : "로그인을 시작하지 못했습니다");
        } finally {
            setStarting(false);
        }
    };

    if (!login) {
        return (
            <div className="row">
                <button className="btn btn-primary" onClick={begin} disabled={starting}>
                    {starting ? "준비 중…" : "GitHub로 로그인"}
                </button>
                {error && <span className="muted">{error}</span>}
            </div>
        );
    }

    return (
        <div className="panel">
            <p>
                아래 코드를{" "}
                <a href={login.verificationUri} target="_blank" rel="noreferrer">
                    {login.verificationUri}
                </a>
                에 입력하세요. 입력하면 이 화면이 자동으로 바뀝니다.
            </p>
            <div className="code-box">{login.userCode}</div>
            <p className="muted">코드는 {new Date(login.expiresAt).toLocaleTimeString("ko-KR")}까지 유효합니다.</p>
        </div>
    );
}
