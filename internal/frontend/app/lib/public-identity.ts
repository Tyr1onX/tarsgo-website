import { useEffect, useState } from "react";
import {
  getCachedCurrentUser,
  getOptionalCurrentUser,
  subscribeAuthStateChange,
  subscribeAccountSessionChange,
  type AuthUser,
} from "~/lib/auth-client";

export function usePublicIdentity() {
  const [user, setUser] = useState<AuthUser | null | undefined>(
    () => getCachedCurrentUser() ?? undefined,
  );
  const [authError, setAuthError] = useState("");
  useEffect(() => {
    let active = true;
    let version = 0;
    async function load(force = false) {
      const current = ++version;
      try {
        const next = await getOptionalCurrentUser({ force });
        if (active && current === version) {
          setUser(next);
          setAuthError("");
        }
      } catch {
        if (active && current === version)
          setAuthError("登录状态读取失败，请刷新重试");
      }
    }
    const offAuth = subscribeAuthStateChange((next) => {
      version++;
      setUser(next);
    });
    const offAccount = subscribeAccountSessionChange(() => {
      setUser(undefined);
      void load(true);
    });
    void load();
    return () => {
      active = false;
      version++;
      offAuth();
      offAccount();
    };
  }, []);
  return { user, authError };
}
