"use client";

// Typed client for api/ROUTES.md. The whole web app is client-rendered and
// talks to the API straight from the browser: no server-side fetch means no
// orange-to-orange problem, and the API's bearer check stays the only boundary.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export type Country = "IN" | "US";

export type User = {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  phone: string;
  country: Country;
  isPlatformAdmin: boolean;
  createdAt: string;
};
export type AuthResponse = { accessToken: string; refreshToken: string; user: User };
/** `paymentsEnabled` false/missing = free mode: hide wallet and lead-credit features. */
export type Me = { user: User; pro: { id: string; status: string } | null; paymentsEnabled?: boolean };

export type Category = { id: string; slug: string; name: string; groupKey: "home" | "professional"; sortOrder: number };
export type CategoryRef = { id: string; slug: string; name: string };

export type Pro = {
  id: string;
  businessName: string;
  bio: string;
  country: Country;
  city: string;
  serviceAreas: string[];
  status: "active" | "paused";
  verified: boolean;
  rating: { avg: number; count: number };
  jobsCompleted: number;
  tier: "top" | null;
  responseTime: { fast: number; responded: number };
  photoKeys: string[];
  categories: CategoryRef[];
};
export type ProOwn = Pro & {
  verification: "unverified" | "pending" | "verified" | "rejected";
  walletBalanceMinor: number;
  serviceRadiusKm: number | null;
  baseLat: number | null;
  baseLng: number | null;
};
export type Review = { id: string; stars: number; comment: string | null; proReply: string | null; createdAt: string };
export type AutoQuoteRule = {
  enabled: boolean;
  priceMinMinor: number;
  priceMaxMinor: number | null;
  message: string;
  categoryIds: string[];
  updatedAt: string;
};

// B3 scheduling + no-custody booking
export type BookingSettings = {
  enabled: boolean;
  slotMinutes: number;
  priceMinor: number | null;
  leadTimeHours: number;
  horizonDays: number;
  note: string;
};
export type AvailabilityWindow = { weekday: number; startMinute: number; endMinute: number };
export type PublicAvailability =
  | { enabled: false }
  | { enabled: true; tz: string; slotMinutes: number; priceMinor: number | null; note: string; country: Country; slots: string[] };
export type BookingStatus = "requested" | "confirmed" | "declined" | "cancelled" | "completed";
export type Booking = {
  id: string;
  proId: string;
  categoryId: string;
  country: Country;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  priceMinor: number | null;
  note: string;
  createdAt: string;
};
export type CustomerBooking = Booking & {
  categoryName: string;
  businessName: string;
};
export type ProBooking = Booking & { categoryName: string; customerName: string; contact: { name: string; phone: string } };

// E2 AI intake
export type IntakeResult = {
  suggestions: { categoryId: string; slug: string; name: string; score: number }[];
  title: string;
  description: string;
};

export type Timing = "urgent" | "within_week" | "flexible";
export type RequestStatus = "open" | "matched" | "closed" | "expired";
export type ServiceRequest = {
  id: string;
  categoryId: string;
  country: Country;
  title: string;
  description: string;
  city: string;
  area: string | null;
  budgetMinMinor: number | null;
  budgetMaxMinor: number | null;
  timing: Timing;
  photoKeys: string[];
  status: RequestStatus;
  hiredProId: string | null;
  hiredQuoteId: string | null;
  expiresAt: string;
  createdAt: string;
  quoteCount?: number;
  leadCount?: number;
  hasReview?: boolean;
};
export type LineItem = { label: string; amountMinor: number };
export type QuoteOnRequest = {
  id: string;
  proId: string;
  businessName: string;
  proVerified: boolean;
  rating: { avg: number; count: number };
  priceMinMinor: number;
  priceMaxMinor: number | null;
  lineItems: LineItem[] | null;
  message: string;
  status: "sent" | "accepted" | "declined" | "withdrawn";
  createdAt: string;
};

export type LeadStatus = "available" | "unlocked" | "passed" | "expired";
export type Lead = {
  id: string;
  status: LeadStatus;
  createdAt: string;
  chargeMinor: number;
  priceToUnlockMinor: number;
  othersOnLead: number;
  priceMinor: number;
  chargedAt: string | null;
  request: {
    id: string;
    title: string;
    description: string;
    category: { slug: string; name: string };
    country: Country;
    city: string;
    area: string | null;
    timing: Timing;
    budgetMinMinor: number | null;
    budgetMaxMinor: number | null;
    status: RequestStatus;
    createdAt: string;
    contact: { name: string; phone: string } | null;
  };
};
export type MyLeads = { leads: Lead[]; paymentsEnabled: boolean; walletBalanceMinor: number };

export type Quote = {
  id: string;
  requestId: string;
  proId: string;
  priceMinMinor: number;
  priceMaxMinor: number | null;
  lineItems: LineItem[] | null;
  message: string;
  status: "sent" | "accepted" | "declined" | "withdrawn";
  createdAt: string;
  requestTitle?: string;
  requestStatus?: RequestStatus;
};

export type WalletView = {
  balanceMinor: number;
  currency: string;
  paymentsEnabled: boolean;
  minTopupMinor: number;
  entries: { id: number; kind: string; amountMinor: number; balanceAfterMinor: number; note: string | null; createdAt: string }[];
};

export type UploadPurpose = "portfolio" | "job" | "kyc";
export type Presign = { key: string; uploadUrl: string };

export type ChatMessage = { id: string; seq: number; fromMe: boolean; body: string; createdAt: string };
export type ConversationSummary = {
  id: string;
  requestId: string;
  proId: string;
  role: "customer" | "pro";
  lastMessageAt: string | null;
  createdAt: string;
  myLastReadSeq: number;
  requestTitle?: string;
  requestStatus?: RequestStatus;
  counterpartyName?: string;
  unreadCount?: number;
  lastMessage?: { body: string; seq: number; fromMe: boolean } | null;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly body?: Record<string, unknown> | null,
  ) {
    super(message);
  }
}

// --- token store (localStorage) -------------------------------------------
const ACCESS = "pv_access";
const REFRESH = "pv_refresh";
const browser = () => typeof window !== "undefined";

export const tokens = {
  get access() {
    return browser() ? localStorage.getItem(ACCESS) : null;
  },
  get refresh() {
    return browser() ? localStorage.getItem(REFRESH) : null;
  },
  set(access: string, refresh: string) {
    if (!browser()) return;
    localStorage.setItem(ACCESS, access);
    localStorage.setItem(REFRESH, refresh);
    window.dispatchEvent(new Event("pv-auth"));
  },
  clear() {
    if (!browser()) return;
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
    window.dispatchEvent(new Event("pv-auth"));
  },
};

async function refreshTokens(): Promise<boolean> {
  const rt = tokens.refresh;
  if (!rt) return false;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: rt }),
  });
  if (!res.ok) {
    tokens.clear();
    return false;
  }
  const data = (await res.json()) as AuthResponse;
  tokens.set(data.accessToken, data.refreshToken);
  return true;
}

type Opts = { method?: string; body?: unknown; auth?: boolean; retry?: boolean };

export async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.auth !== false && tokens.access) headers.authorization = `Bearer ${tokens.access}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network_error");
  }
  // One transparent refresh+retry on a 401 for an authed call.
  if (res.status === 401 && opts.auth !== false && opts.retry !== false && tokens.refresh) {
    if (await refreshTokens()) return request<T>(path, { ...opts, retry: false });
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as (Record<string, unknown> & { error?: string; code?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "request_failed", data?.code, data);
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.message in MESSAGE_COPY) return MESSAGE_COPY[e.message];
    if (e.status === 429 || e.message === "rate_limited") return "Too many attempts. Wait a minute and try again.";
    if (e.status === 0 || e.message === "network_error") return "Couldn't reach the server. Check your connection.";
    if (e.status === 404) return "Not found.";
    if (e.message && e.message !== "request_failed") return e.message;
    return "Something went wrong.";
  }
  return "Something went wrong.";
}

const MESSAGE_COPY: Record<string, string> = {
  registration_failed: "Couldn't create an account with this email. If you've signed up before, sign in instead.",
  invalid_credentials: "Email or password is incorrect.",
  email_unverified: "Confirm your email first — check your inbox for the link.",
  pro_profile_exists: "You already have a pro profile.",
  insufficient_credits: "Not enough wallet credits to unlock this lead.",
  payments_disabled: "Payments aren't enabled yet — leads are free for now.",
  unlock_lead_first: "Unlock this lead before sending a quote.",
  already_quoted: "You've already quoted on this job.",
  request_not_open: "This job is no longer taking quotes.",
  unsupported_content_type: "That file type isn't supported. Use a JPG, PNG or WebP image.",
  invalid_id_proof_key: "Couldn't attach that file. Please upload your ID again.",
  already_verified: "Your account is already verified.",
  cannot_message_self: "You can't message yourself.",
  user_unavailable: "You can't contact this person.",
  pro_unavailable: "This pro isn't available right now.",
  account_suspended: "This account is suspended. Email 3pandas@3pandalabs.com if you think that's a mistake.",
  cannot_report_self: "You can't report your own content.",
  cannot_block_self: "You can't block yourself.",
  not_entitled: "You don't have access to that file.",
};

export interface ReferralInfo {
  code: string;
  link: string;
  paymentsEnabled?: boolean;
  rewardLeads: { referrer: number; referred: number };
  stats: { invited: number; qualified: number; earnedMinor: number };
  referrals: { id: string; name: string; status: "pending" | "qualified"; earnedMinor: number; qualifiedAt: string | null; createdAt: string }[];
}

// --- typed endpoints -------------------------------------------------------
export const api = {
  // auth
  signup: (b: { email: string; password: string; displayName: string; phone: string; country: Country; turnstileToken?: string; referralCode?: string; acceptedTerms?: true }) =>
    request<AuthResponse>("/auth/signup", { body: b, auth: false }),
  login: (b: { email: string; password: string }) => request<AuthResponse>("/auth/login", { body: b, auth: false }),
  logout: (refreshToken: string) => request<void>("/auth/logout", { body: { refreshToken } }),
  me: () => request<Me>("/me"),
  updateMe: (b: { displayName?: string; phone?: string; timezone?: string }) =>
    request<{ user: User }>("/me", { method: "PATCH", body: b }),
  verifyEmail: (token: string) => request<{ emailVerified: boolean }>("/auth/verify-email", { body: { token }, auth: false }),
  resendVerify: () => request<void>("/auth/verify-email/resend", { method: "POST" }),
  referral: () => request<ReferralInfo>("/me/referral"),
  requestReset: (email: string) => request<void>("/auth/password-reset/request", { body: { email }, auth: false }),
  confirmReset: (token: string, password: string) => request<void>("/auth/password-reset/confirm", { body: { token, password }, auth: false }),

  // categories
  categories: () => request<{ categories: Category[] }>("/categories", { auth: false }),

  // pros
  createPro: (b: Record<string, unknown>) => request<{ pro: ProOwn }>("/pros", { body: b }),
  myPro: () => request<{ pro: ProOwn }>("/pros/me"),
  updatePro: (b: Record<string, unknown>) => request<{ pro: ProOwn }>("/pros/me", { method: "PATCH", body: b }),
  browsePros: (q: Record<string, string | number | boolean | undefined>) =>
    // Sends the token when there is one: the API then leaves out blocked pros.
    request<{ pros: Pro[] }>(`/pros?${qs(q)}`),
  getPro: (id: string) => request<{ pro: Pro; reviews: Review[] }>(`/pros/${id}`, { auth: false }),
  savePro: (id: string) => request<{ saved: boolean }>(`/pros/${id}/save`, { method: "POST" }),
  savedPros: () => request<{ pros: Pro[] }>("/me/saved-pros"),

  // E2 AI intake
  classifyIntake: (text: string, country?: Country) =>
    request<IntakeResult>("/intake/classify", { body: { text, country }, auth: false }),

  // requests
  postRequest: (b: Record<string, unknown>) => request<{ request: ServiceRequest; matchedPros: number }>("/requests", { body: b }),
  myRequests: () => request<{ requests: ServiceRequest[] }>("/requests/mine"),
  getRequest: (id: string) => request<{ request: ServiceRequest; quotes: QuoteOnRequest[] }>(`/requests/${id}`),
  closeRequest: (id: string) => request<{ request: ServiceRequest }>(`/requests/${id}/close`, { method: "POST" }),

  // leads
  myLeads: (status?: LeadStatus) => request<MyLeads>(`/leads/mine${status ? `?status=${status}` : ""}`),
  unlockLead: (id: string) =>
    request<{ lead: { id: string; status: string; chargeMinor: number }; contact: { name: string; phone: string }; request: { id: string; title: string } }>(
      `/leads/${id}/unlock`,
      { method: "POST" },
    ),
  passLead: (id: string) => request<{ lead: { id: string; status: string } }>(`/leads/${id}/pass`, { method: "POST" }),

  // quotes
  sendQuote: (requestId: string, b: { priceMinMinor?: number; priceMaxMinor?: number; message?: string; lineItems?: LineItem[] }) =>
    request<{ quote: Quote }>(`/requests/${requestId}/quote`, { body: b }),
  myQuotes: () => request<{ quotes: Quote[] }>("/quotes/mine"),
  withdrawQuote: (id: string) => request<{ quote: Quote }>(`/quotes/${id}/withdraw`, { method: "POST" }),
  acceptQuote: (id: string) => request<{ quote: Quote }>(`/quotes/${id}/accept`, { method: "POST" }),
  declineQuote: (id: string) => request<{ quote: Quote }>(`/quotes/${id}/decline`, { method: "POST" }),

  // reviews
  leaveReview: (requestId: string, b: { stars: number; comment?: string }) =>
    request<{ review: Review }>(`/requests/${requestId}/review`, { body: b }),
  replyReview: (id: string, reply: string) => request<{ review: Review }>(`/reviews/${id}/reply`, { body: { reply } }),

  // wallet
  wallet: () => request<WalletView>("/wallet"),
  topup: (amountMinor: number) => request<{ intent: unknown }>("/wallet/topup", { body: { amountMinor } }),

  // uploads (R2, no-custody)
  presign: (b: { purpose: UploadPurpose; contentType: string; ext?: string }) => request<Presign>("/uploads/presign", { body: b }),
  mediaUrl: (key: string) => request<{ url: string }>(`/uploads/url?${qs({ key })}`),

  // kyc
  submitKyc: (idProofKey: string) => request<{ pro: ProOwn }>("/pros/me/kyc", { body: { idProofKey } }),
  // B2 auto-quote
  getAutoQuote: () => request<{ rule: AutoQuoteRule | null }>("/pros/me/auto-quote"),
  saveAutoQuote: (b: { enabled: boolean; priceMinMinor: number; priceMaxMinor?: number | null; message?: string; categoryIds?: string[] }) =>
    request<{ rule: AutoQuoteRule }>("/pros/me/auto-quote", { method: "PUT", body: b }),
  deleteAutoQuote: () => request<void>("/pros/me/auto-quote", { method: "DELETE" }),

  // B3 availability + bookings
  getAvailability: () => request<{ settings: BookingSettings | null; windows: AvailabilityWindow[] }>("/pros/me/availability"),
  saveAvailability: (b: BookingSettings & { windows: AvailabilityWindow[] }) =>
    request<{ settings: BookingSettings; windows: AvailabilityWindow[] }>("/pros/me/availability", { method: "PUT", body: b }),
  proAvailability: (id: string) => request<PublicAvailability>(`/pros/${id}/availability`, { auth: false }),
  book: (proId: string, b: { categoryId: string; startAt: string; note?: string; contactName: string; contactPhone: string }) =>
    request<{ booking: Booking }>(`/pros/${proId}/book`, { body: b }),
  myBookings: () => request<{ bookings: CustomerBooking[] }>("/bookings/mine"),
  incomingBookings: () => request<{ bookings: ProBooking[] }>("/bookings/incoming"),
  bookingAction: (id: string, action: "confirm" | "decline" | "complete" | "cancel") =>
    request<{ booking: Booking }>(`/bookings/${id}/${action}`, { method: "POST" }),

  // chat
  startConversation: (requestId: string, proId?: string) =>
    request<{ conversation: ConversationSummary }>(`/requests/${requestId}/conversation`, { body: proId ? { proId } : {} }),
  conversations: () => request<{ conversations: ConversationSummary[] }>("/conversations"),
  conversationMessages: (id: string, after?: number) =>
    request<{ messages: ChatMessage[]; myLastReadSeq: number; blocked?: boolean; blockId?: string | null }>(`/conversations/${id}/messages${after !== undefined ? `?after=${after}` : ""}`),
  sendMessage: (id: string, body: string) => request<{ message: ChatMessage }>(`/conversations/${id}/messages`, { body: { body } }),
  markConversationRead: (id: string, seq: number) => request<{ ok: boolean; lastReadSeq: number }>(`/conversations/${id}/read`, { body: { seq } }),

  // contact
  contact: (b: { name: string; email: string; message: string }) => request<{ ok: boolean }>("/contact", { body: b, auth: false }),
};

function qs(q: Record<string, string | number | boolean | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.toString();
}
