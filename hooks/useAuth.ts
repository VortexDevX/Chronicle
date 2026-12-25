import { useCallback, useEffect, useRef, useState } from "react";
import { useMediaStore } from "@/store/mediaStore";
import { setCachedProfileAvatar } from "@/lib/client/profileAvatar";

export type InitialSession = {
  username: string;
  avatarUrl: string | null;
};

export function useAuth(initialSession?: InitialSession) {
  const authStatus = useMediaStore((state) => state.authStatus);
  const username = useMediaStore((state) => state.username);
  const setAuth = useMediaStore((state) => state.setAuth);
  const setAvatarUrl = useMediaStore((state) => state.setAvatarUrl);
  const hasVerifiedRef = useRef(false);
  const [sessionError, setSessionError] = useState("");
  const [retryTick, setRetryTick] = useState(0);

  const initialUsername = initialSession?.username;
  const initialAvatarUrl = initialSession?.avatarUrl;
  const hasInitialSession = initialUsername !== undefined;

  useEffect(() => {
    const store = useMediaStore.getState();
    if (hasInitialSession && store.authStatus === "loading") {
      try {
        localStorage.setItem("chronicle_has_session", "true");
      } catch {}
      setAuth("authenticated", initialUsername);
      if (typeof initialAvatarUrl === "string") {
        setCachedProfileAvatar(initialAvatarUrl);
        setAvatarUrl(initialAvatarUrl);
      }
    }
  }, [hasInitialSession, initialUsername, initialAvatarUrl, setAuth, setAvatarUrl]);

  const retrySession = useCallback(() => {
    hasVerifiedRef.current = false;
    setSessionError("");
    setRetryTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    if (hasVerifiedRef.current) return;
    const currentStatus = useMediaStore.getState().authStatus;
    if (!hasInitialSession && currentStatus !== "loading") return;
    if (hasInitialSession && currentStatus === "unauthenticated") return;
    hasVerifiedRef.current = true;

    let isMounted = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    const maxRetries = 3;

    const checkSession = async () => {
      try {
        const res = await fetch("/api/auth", { cache: "no-store" });
        if (!isMounted) return;

        if (res.status === 401) {
          try {
            localStorage.removeItem("chronicle_has_session");
          } catch {}
          setSessionError("");
          setAuth("unauthenticated");
          return;
        }

        if (!res.ok) {
          throw new Error(`Server returned ${res.status}`);
        }

        const json = await res.json();
        if (!isMounted) return;

        const payload = json.data || json;
        if (payload.loggedIn) {
          try {
            localStorage.setItem("chronicle_has_session", "true");
          } catch {}
          setSessionError("");
          setAuth("authenticated", payload.username);
          if (typeof payload.avatar_url === "string") {
            setCachedProfileAvatar(payload.avatar_url);
            setAvatarUrl(payload.avatar_url);
          }
        } else {
          try {
            localStorage.removeItem("chronicle_has_session");
          } catch {}
          setSessionError("");
          setAuth("unauthenticated");
        }
      } catch {
        if (!isMounted) return;

        let hadSession = hasInitialSession;
        try {
          hadSession = hadSession || localStorage.getItem("chronicle_has_session") === "true";
        } catch {}

        if (retryCount < maxRetries) {
          retryCount++;
          retryTimer = setTimeout(checkSession, retryCount * 1000);
        } else if (hadSession) {
          if (!hasInitialSession) {
            setSessionError("Could not reach Chronicle. Check your connection and try again.");
          }
        } else {
          setAuth("unauthenticated");
        }
      }
    };

    checkSession();

    const handleRecheck = () => {
      if (document.visibilityState === "visible" || navigator.onLine) {
        checkSession();
      }
    };

    window.addEventListener("online", handleRecheck);
    document.addEventListener("visibilitychange", handleRecheck);

    return () => {
      isMounted = false;
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener("online", handleRecheck);
      document.removeEventListener("visibilitychange", handleRecheck);
    };
  }, [hasInitialSession, setAuth, setAvatarUrl, retryTick]);

  return {
    authStatus: authStatus === "loading" && hasInitialSession ? "authenticated" : authStatus,
    username: username || initialUsername || "",
    sessionError,
    retrySession,
  };
}
