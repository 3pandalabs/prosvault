import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import {
  ApiError,
  friendlyError,
  getMe,
  hasSession,
  login as apiLogin,
  logout as apiLogout,
  setSessionExpiredHandler,
  signup as apiSignup,
} from "../lib/api";
import { registerForPush, unregisterForPush } from "../lib/push";
import type { Me, SignupInput, User } from "../lib/types";

type AuthContextValue = {
  user: User | null;
  /** Pro profile stub from GET /me ({id,status}) or null if not a pro yet. */
  pro: Me["pro"];
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (input: SignupInput) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  /** Re-fetch GET /me (user + pro stub). */
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [pro, setPro] = useState<Me["pro"]>(null);
  const [isLoading, setIsLoading] = useState(true);
  // The Expo push token we registered for the current session, so sign-out can
  // unregister exactly it.
  const pushToken = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await getMe();
      setUser(me.user);
      setPro(me.pro);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setPro(null);
      }
      // offline: keep what we have
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setPro(null);
    });
    (async () => {
      if (await hasSession()) await refresh();
      setIsLoading(false);
    })();
    return () => setSessionExpiredHandler(null);
  }, [refresh]);

  // Once authenticated (fresh sign-in or a restored session), register this
  // device for push. Upsert on the server, so re-running is harmless. Defensive:
  // registerForPush never throws and returns null on web/simulator/denied.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void registerForPush().then((token) => {
      if (active && token) pushToken.current = token;
    });
    return () => {
      active = false;
    };
  }, [userId]);

  // Unverified email: re-fetch /me whenever the app comes back to the foreground,
  // so the "Verify your email" banner clears after the link is opened in a browser.
  const unverified = user ? !user.emailVerified : false;
  useEffect(() => {
    if (!unverified) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => sub.remove();
  }, [unverified, refresh]);

  async function signIn(email: string, password: string) {
    try {
      await apiLogin(email, password);
      await refresh();
      return { error: null };
    } catch (err) {
      return { error: friendlyError(err) };
    }
  }

  async function signUp(input: SignupInput) {
    try {
      await apiSignup(input);
      await refresh();
      return { error: null };
    } catch (err) {
      return { error: friendlyError(err) };
    }
  }

  async function signOut() {
    // Unregister the push token while we're still authenticated, before logout
    // clears the access token.
    await unregisterForPush(pushToken.current);
    pushToken.current = null;
    await apiLogout();
    setUser(null);
    setPro(null);
  }

  return (
    <AuthContext.Provider value={{ user, pro, isLoading, signIn, signUp, signOut, refresh, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
