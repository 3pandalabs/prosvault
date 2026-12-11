import * as SecureStore from "expo-secure-store";
import type {
  AuthResponse,
  Category,
  CreateProInput,
  Lead,
  LeadContact,
  LeadStatus,
  Me,
  MyLeads,
  Presign,
  Pro,
  ProOwn,
  PostRequestInput,
  Quote,
  QuoteOnRequest,
  Review,
  SendQuoteInput,
  ServiceRequest,
  SignupInput,
  UploadPurpose,
} from "./types";

const API_URL = process.env.EXPO_PUBLIC_API_URL;

if (!API_URL) {
  throw new Error("Missing EXPO_PUBLIC_API_URL — check app/.env");
}

const ACCESS_TOKEN_KEY = "prosvault_access_token";
const REFRESH_TOKEN_KEY = "prosvault_refresh_token";

// Tokens live in SecureStore (not AsyncStorage): a leaked refresh token lets
// someone post jobs, unlock leads and quote as you.
let accessToken: string | null = null;
let refreshToken: string | null = null;
let hydrated = false;

async function hydrate() {
  if (hydrated) return;
  [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  hydrated = true;
}

async function persistTokens(tokens: { accessToken: string; refreshToken: string }) {
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
  hydrated = true;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

async function clearTokens() {
  accessToken = null;
  refreshToken = null;
  hydrated = true;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

/** Fired when a refresh fails so the auth context can drop to the sign-in screen. */
let onSessionExpired: (() => void) | null = null;
export function setSessionExpiredHandler(fn: (() => void) | null) {
  onSessionExpired = fn;
}

export class ApiError extends Error {
  status: number;
  /** `error` string from the `{error, code?}` body. */
  error: string;
  /** Optional machine code, e.g. CONFLICT, VALIDATION. */
  code: string | null;
  constructor(status: number, error: string, code: string | null) {
    super(error);
    this.status = status;
    this.error = error;
    this.code = code;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** false for auth endpoints that neither send nor expect a bearer token. */
  auth?: boolean;
};

const TIMEOUT_MS = 20_000;

async function rawRequest(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/** Refresh tokens rotate, so concurrent 401s must share one refresh call. */
function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      await hydrate();
      if (!refreshToken) return false;
      let res: Response;
      try {
        res = await rawRequest("/auth/refresh", { method: "POST", body: { refreshToken }, auth: false });
      } catch {
        return false; // offline: keep tokens, let the caller surface the error
      }
      if (!res.ok) {
        if (res.status === 401 || res.status === 400) {
          await clearTokens();
          onSessionExpired?.();
        }
        return false;
      }
      await persistTokens((await res.json()) as AuthResponse);
      return true;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** Every 401 on an authenticated request gets exactly one refresh-and-retry. */
async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  await hydrate();
  let res: Response;
  try {
    res = await rawRequest(path, opts);
  } catch {
    throw new ApiError(0, "network_error", null);
  }

  if (res.status === 401 && opts.auth !== false) {
    if (await refreshAccessToken()) res = await rawRequest(path, opts);
  }

  if (!res.ok) {
    let error = "request_failed";
    let code: string | null = null;
    try {
      const data = (await res.json()) as { error?: string; code?: string };
      if (data?.error) error = data.error;
      if (data?.code) code = data.code;
    } catch {
      // body wasn't JSON — keep the generic error
    }
    throw new ApiError(res.status, error, code);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ?? {} });
const patch = <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body });

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

const enc = encodeURIComponent;

// ---------------- Auth ----------------

export async function signup(input: SignupInput) {
  const data = await request<AuthResponse>("/auth/signup", { method: "POST", body: input, auth: false });
  await persistTokens(data);
  return data.user;
}

export async function login(email: string, password: string) {
  const data = await request<AuthResponse>("/auth/login", {
    method: "POST",
    body: { email: email.trim(), password },
    auth: false,
  });
  await persistTokens(data);
  return data.user;
}

export async function logout() {
  await hydrate();
  if (refreshToken) {
    try {
      await request("/auth/logout", { method: "POST", body: { refreshToken } });
    } catch {
      // best-effort server-side revoke; local tokens cleared regardless
    }
  }
  await clearTokens();
}

export async function hasSession(): Promise<boolean> {
  await hydrate();
  return !!(accessToken || refreshToken);
}

export const requestPasswordReset = (email: string) =>
  request<void>("/auth/password-reset/request", { method: "POST", body: { email: email.trim() }, auth: false });

/** Emails a fresh verification link. 204; the API rate-limits resends. */
export const resendVerificationEmail = () => post<void>("/auth/verify-email/resend");

// ---------------- Me ----------------

export const getMe = () => get<Me>("/me");
export const updateMe = (body: { displayName?: string; phone?: string; timezone?: string }) =>
  patch<{ user: Me["user"] }>("/me", body);

// Push tokens (Expo). Registered on authenticated start, removed on sign-out.
export const registerPushToken = (token: string, platform: "ios" | "android") =>
  request<void>("/me/push-tokens", { method: "POST", body: { token, platform } });
export const unregisterPushToken = (token: string) =>
  request<void>("/me/push-tokens", { method: "DELETE", body: { token } });

// ---------------- Categories ----------------

export const getCategories = () => get<{ categories: Category[] }>("/categories");

// ---------------- Pros ----------------

export const createPro = (body: CreateProInput) => post<{ pro: ProOwn }>("/pros", body);
export const myPro = () => get<{ pro: ProOwn }>("/pros/me");
export const updatePro = (body: Partial<CreateProInput> & { status?: "active" | "paused" }) =>
  patch<{ pro: ProOwn }>("/pros/me", body);
export const submitKyc = (idProofKey: string) => post<{ pro: ProOwn }>("/pros/me/kyc", { idProofKey });
export const browsePros = (p: {
  country?: string;
  category?: string;
  city?: string;
  q?: string;
  verifiedOnly?: boolean;
  limit?: number;
  offset?: number;
}) => request<{ pros: Pro[] }>(`/pros${qs(p)}`, { auth: false });
export const getPro = (id: string) => request<{ pro: Pro; reviews: Review[] }>(`/pros/${enc(id)}`, { auth: false });

// ---------------- Requests / jobs (customer side) ----------------

export const postRequest = (body: PostRequestInput) =>
  post<{ request: ServiceRequest; matchedPros: number }>("/requests", body);
export const myRequests = () => get<{ requests: ServiceRequest[] }>("/requests/mine");
export const getRequest = (id: string) =>
  get<{ request: ServiceRequest; quotes: QuoteOnRequest[] }>(`/requests/${enc(id)}`);
export const closeRequest = (id: string) => post<{ request: ServiceRequest }>(`/requests/${enc(id)}/close`);

// ---------------- Leads (pro side) ----------------

export const myLeads = (status?: LeadStatus) => get<MyLeads>(`/leads/mine${qs({ status })}`);
export const unlockLead = (id: string) =>
  post<{ lead: Lead; contact: LeadContact; request: { id: string; title: string } }>(`/leads/${enc(id)}/unlock`);
export const passLead = (id: string) => post<{ lead: Lead }>(`/leads/${enc(id)}/pass`);

// ---------------- Quotes ----------------

export const sendQuote = (requestId: string, body: SendQuoteInput) =>
  post<{ quote: Quote }>(`/requests/${enc(requestId)}/quote`, body);
export const myQuotes = () => get<{ quotes: Quote[] }>("/quotes/mine");
export const withdrawQuote = (id: string) => post<{ quote: Quote }>(`/quotes/${enc(id)}/withdraw`);
export const acceptQuote = (id: string) => post<{ quote: Quote }>(`/quotes/${enc(id)}/accept`);
export const declineQuote = (id: string) => post<{ quote: Quote }>(`/quotes/${enc(id)}/decline`);

// ---------------- Reviews ----------------

export const leaveReview = (requestId: string, body: { stars: number; comment?: string }) =>
  post<{ review: Review }>(`/requests/${enc(requestId)}/review`, body);

// ---------------- Uploads (R2, no-custody) ----------------
// TODO: wire portfolio/job/kyc image uploads in the app (presign → PUT bytes).
export const presign = (body: { purpose: UploadPurpose; contentType: string; ext?: string }) =>
  post<Presign>("/uploads/presign", body);
export const mediaUrl = (key: string) => get<{ url: string }>(`/uploads/url${qs({ key })}`);

// ---------------- Error copy ----------------

const MESSAGE_COPY: Record<string, string> = {
  registration_failed: "Couldn't create an account with this email. If you've signed up before, sign in instead.",
  invalid_credentials: "Email or password is incorrect.",
  email_unverified: "Confirm your email first — open the link we emailed you, then tap refresh.",
  pro_profile_exists: "You already have a pro profile.",
  insufficient_credits: "Not enough wallet credits to unlock this lead.",
  payments_disabled: "Payments aren't enabled yet — leads are free for now.",
  unlock_lead_first: "Unlock this lead before sending a quote.",
  already_quoted: "You've already quoted on this job.",
  request_not_open: "This job is no longer taking quotes.",
  lead_not_available: "This lead isn't available any more.",
  already_verified: "Your account is already verified.",
  rate_limited: "Too many attempts. Wait a minute and try again.",
  network_error: "Couldn't reach ProsVault. Check your connection and try again.",
};

export function friendlyError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.error in MESSAGE_COPY) return MESSAGE_COPY[err.error];
    if (err.status === 429) return MESSAGE_COPY.rate_limited;
    if (err.status === 0) return MESSAGE_COPY.network_error;
    if (err.status === 404) return "Not found, or you don't have access to it.";
    if (err.status === 403) return "You're not allowed to do that.";
    if (err.status === 503) return "ProsVault is briefly unavailable. Please try again in a minute.";
    if (err.status >= 500) return "Server error. Please try again in a moment.";
    if (err.error && err.error !== "request_failed") return err.error.replace(/_/g, " ");
    return "Something went wrong.";
  }
  return MESSAGE_COPY.network_error;
}
