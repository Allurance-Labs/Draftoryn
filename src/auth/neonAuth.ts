import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const rawBaseUrl =
  process.env.EXPO_PUBLIC_NEON_AUTH_BASE_URL ??
  process.env.NEON_AUTH_BASE_URL ??
  "";

export const NEON_AUTH_BASE_URL: string = rawBaseUrl.replace(/\/+$/, "");
export const isNeonAuthConfigured: boolean = NEON_AUTH_BASE_URL.startsWith("https://") || NEON_AUTH_BASE_URL.startsWith("http://");

const SESSION_TOKEN_KEY = "draftoryn.neon_auth.session_token";
const JWT_TOKEN_KEY = "draftoryn.neon_auth.jwt";
const USER_KEY = "draftoryn.neon_auth.user";

export interface AuthUserProfile {
  id: string;
  email: string | null;
  name: string | null;
  image?: string | null;
}

export interface AppUser {
  userId: string | null;
  email: string | null;
  name: string | null;
  isLoaded: boolean;
  isSignedIn: boolean;
  getToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
}

interface StoredSession {
  sessionToken: string;
  user: AuthUserProfile;
  jwt?: string;
}

async function readStorage(key: string): Promise<string | null> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writeStorage(key: string, value: string | null): Promise<void> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
    return;
  }
  try {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

async function authFetch(path: string, init: RequestInit = {}, sessionToken?: string | null): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
  }
  return fetch(`${NEON_AUTH_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: Platform.OS === "web" ? "include" : "omit",
  });
}

function parseJwtExp(jwt: string): number | null {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3) return null;
    const payloadPart = parts[1];
    if (!payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? atob(base64) : "";
    if (!json) return null;
    const payload = JSON.parse(json) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

function isJwtFresh(jwt: string | null | undefined): jwt is string {
  if (!jwt) return false;
  const exp = parseJwtExp(jwt);
  if (!exp) return true;
  return exp * 1000 > Date.now() + 30_000;
}

interface NeonAuthContextValue {
  user: AuthUserProfile | null;
  sessionToken: string | null;
  isLoaded: boolean;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

const NeonAuthContext = createContext<NeonAuthContextValue | null>(null);

export function NeonAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [cachedJwt, setCachedJwt] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const persistSession = useCallback(async (session: StoredSession | null) => {
    if (!session) {
      setUser(null);
      setSessionToken(null);
      setCachedJwt(null);
      await Promise.all([
        writeStorage(SESSION_TOKEN_KEY, null),
        writeStorage(JWT_TOKEN_KEY, null),
        writeStorage(USER_KEY, null),
      ]);
      return;
    }
    setUser(session.user);
    setSessionToken(session.sessionToken);
    if (session.jwt) setCachedJwt(session.jwt);
    await Promise.all([
      writeStorage(SESSION_TOKEN_KEY, session.sessionToken),
      writeStorage(USER_KEY, JSON.stringify(session.user)),
      session.jwt ? writeStorage(JWT_TOKEN_KEY, session.jwt) : Promise.resolve(),
    ]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [storedToken, storedUser, storedJwt] = await Promise.all([
          readStorage(SESSION_TOKEN_KEY),
          readStorage(USER_KEY),
          readStorage(JWT_TOKEN_KEY),
        ]);
        if (!cancelled && storedUser && storedToken) {
          try {
            setUser(JSON.parse(storedUser) as AuthUserProfile);
            setSessionToken(storedToken);
            if (isJwtFresh(storedJwt)) setCachedJwt(storedJwt);
          } catch {
            // ignore corrupt cached session
          }
        }

        if (isNeonAuthConfigured) {
          const res = await authFetch("/get-session", { method: "GET" }, storedToken);
          if (res.ok) {
            const data = (await res.json()) as {
              user?: AuthUserProfile;
              session?: { token?: string };
            } | null;
            if (!cancelled && data?.user?.id) {
              const token = data.session?.token ?? storedToken ?? "";
              await persistSession({
                sessionToken: token,
                user: {
                  id: data.user.id,
                  email: data.user.email ?? null,
                  name: data.user.name ?? null,
                  image: data.user.image ?? null,
                },
                jwt: isJwtFresh(storedJwt) ? storedJwt : undefined,
              });
            } else if (!cancelled && !data?.user) {
              await persistSession(null);
            }
          }
        }
      } catch {
        // leave current state
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [persistSession]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      if (!isNeonAuthConfigured) {
        throw new Error("Neon Auth is not configured. Set EXPO_PUBLIC_NEON_AUTH_BASE_URL.");
      }
      const res = await authFetch("/sign-in/email", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        token?: string;
        user?: AuthUserProfile;
        session?: { token?: string };
      };
      if (!res.ok || !data.user?.id) {
        throw new Error(data.message || data.error || "Sign in failed. Check your email and password.");
      }
      const jwt = res.headers.get("set-auth-jwt") ?? undefined;
      const token = data.token ?? data.session?.token ?? "";
      await persistSession({
        sessionToken: token,
        user: {
          id: data.user.id,
          email: data.user.email ?? email.trim(),
          name: data.user.name ?? null,
          image: data.user.image ?? null,
        },
        jwt,
      });
    },
    [persistSession],
  );

  const signUpEmail = useCallback(
    async (name: string, email: string, password: string) => {
      if (!isNeonAuthConfigured) {
        throw new Error("Neon Auth is not configured. Set EXPO_PUBLIC_NEON_AUTH_BASE_URL.");
      }
      const res = await authFetch("/sign-up/email", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        token?: string;
        user?: AuthUserProfile;
        session?: { token?: string };
      };
      if (!res.ok || !data.user?.id) {
        throw new Error(data.message || data.error || "Account creation failed.");
      }
      const jwt = res.headers.get("set-auth-jwt") ?? undefined;
      const token = data.token ?? data.session?.token ?? "";
      await persistSession({
        sessionToken: token,
        user: {
          id: data.user.id,
          email: data.user.email ?? email.trim(),
          name: data.user.name ?? name.trim(),
          image: data.user.image ?? null,
        },
        jwt,
      });
    },
    [persistSession],
  );

  const signOut = useCallback(async () => {
    try {
      if (isNeonAuthConfigured) {
        await authFetch("/sign-out", { method: "POST" }, sessionToken);
      }
    } catch {
      // ignore network errors on sign-out
    } finally {
      await persistSession(null);
    }
  }, [persistSession, sessionToken]);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (isJwtFresh(cachedJwt)) return cachedJwt;
    if (!isNeonAuthConfigured) return null;
    try {
      const res = await authFetch("/token", { method: "GET" }, sessionToken);
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string };
      if (data?.token) {
        setCachedJwt(data.token);
        await writeStorage(JWT_TOKEN_KEY, data.token);
        return data.token;
      }
    } catch {
      return null;
    }
    return null;
  }, [cachedJwt, sessionToken]);

  const value = useMemo<NeonAuthContextValue>(
    () => ({
      user,
      sessionToken,
      isLoaded,
      signInEmail,
      signUpEmail,
      signOut,
      getToken,
    }),
    [user, sessionToken, isLoaded, signInEmail, signUpEmail, signOut, getToken],
  );

  return React.createElement(NeonAuthContext.Provider, { value }, children);
}

export function useNeonAuth(): NeonAuthContextValue {
  const ctx = useContext(NeonAuthContext);
  if (!ctx) {
    throw new Error("useNeonAuth must be used inside NeonAuthProvider");
  }
  return ctx;
}

export function useAppUser(): AppUser {
  const { user, isLoaded, getToken, signOut } = useNeonAuth();
  return useMemo<AppUser>(
    () => ({
      userId: user?.id ?? null,
      email: user?.email ?? null,
      name: user?.name ?? null,
      isLoaded,
      isSignedIn: !!user?.id,
      getToken,
      signOut,
    }),
    [user, isLoaded, getToken, signOut],
  );
}
