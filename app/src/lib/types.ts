// Typed mirror of api/ROUTES.md and web/src/lib/api.ts. Keep in step with the
// API contract: change ROUTES.md first, then the API, then this file.

export type Country = "IN" | "US";
export type UsRail = "venmo" | "zelle" | "cashapp" | "paypal";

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
export type Me = { user: User; pro: { id: string; status: string } | null };

export type GroupKey = "home" | "professional";
export type Category = { id: string; slug: string; name: string; groupKey: GroupKey; sortOrder: number };
export type CategoryRef = { id: string; slug: string; name: string };

export type Rating = { avg: number; count: number };

export type Pro = {
  id: string;
  businessName: string;
  bio: string;
  country: Country;
  city: string;
  serviceAreas: string[];
  status: "active" | "paused";
  verified: boolean;
  rating: Rating;
  jobsCompleted: number;
  photoKeys: string[];
  categories: CategoryRef[];
};

export type Verification = "unverified" | "pending" | "verified" | "rejected";

export type ProOwn = Pro & {
  verification: Verification;
  payUpiVpa: string | null;
  payRail: UsRail | null;
  payHandle: string | null;
  walletBalanceMinor: number;
  serviceRadiusKm: number | null;
  baseLat: number | null;
  baseLng: number | null;
};

export type Review = {
  id: string;
  stars: number;
  comment: string | null;
  proReply: string | null;
  createdAt: string;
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
};

export type QuoteStatus = "sent" | "accepted" | "declined" | "withdrawn";

export type QuoteOnRequest = {
  id: string;
  proId: string;
  businessName: string;
  proVerified: boolean;
  rating: Rating;
  priceMinMinor: number;
  priceMaxMinor: number | null;
  message: string;
  status: QuoteStatus;
  createdAt: string;
};

export type LeadStatus = "available" | "unlocked" | "passed" | "expired";

export type LeadContact = { name: string; phone: string };

export type Lead = {
  id: string;
  status: LeadStatus;
  createdAt: string;
  chargeMinor: number;
  priceToUnlockMinor: number;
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
    contact: LeadContact | null;
  };
};

export type MyLeads = { leads: Lead[]; paymentsEnabled: boolean; walletBalanceMinor: number };

export type Quote = {
  id: string;
  requestId: string;
  proId: string;
  priceMinMinor: number;
  priceMaxMinor: number | null;
  message: string;
  status: QuoteStatus;
  createdAt: string;
  requestTitle?: string;
  requestStatus?: RequestStatus;
};

export type UploadPurpose = "portfolio" | "job" | "kyc";
export type Presign = { key: string; uploadUrl: string };

// --- request/response input shapes ---------------------------------------

export type SignupInput = {
  email: string;
  password: string;
  displayName: string;
  phone: string;
  country: Country;
  turnstileToken?: string;
};

export type CreateProInput = {
  businessName: string;
  bio?: string;
  city: string;
  serviceAreas: string[];
  categoryIds: string[];
  photoKeys?: string[];
  payUpiVpa?: string;
  payRail?: UsRail;
  payHandle?: string;
  baseLat?: number;
  baseLng?: number;
  serviceRadiusKm?: number;
};

export type PostRequestInput = {
  categoryId: string;
  title: string;
  description?: string;
  city: string;
  area?: string;
  budgetMinMinor?: number;
  budgetMaxMinor?: number;
  timing: Timing;
  photoKeys: string[];
  contactName: string;
  contactPhone: string;
  turnstileToken?: string;
};

export type SendQuoteInput = { priceMinMinor: number; priceMaxMinor?: number; message?: string };
