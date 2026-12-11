// UPI intent links (no gateway): a customer pays a pro directly for the agreed
// job. Format:
//   upi://pay?pa=<vpa>&pn=<urlencoded name>&am=<rupees, 2 decimals>&cu=INR
//            &tn=<urlencoded "PV-<first 8 of id> <purpose>">

export const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export type UpiPurpose = "job payment" | "advance" | "balance";

/** Integer paise -> "350.00". Integer arithmetic only: no float rounding. */
export function paiseToRupees(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new Error(`invalid paise amount: ${paise}`);
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

/** "PV-<first 8 chars of the id> <purpose>" */
export function upiNote(id: string, purpose: UpiPurpose): string {
  return `PV-${id.slice(0, 8)} ${purpose}`;
}

export function buildUpiIntent(opts: {
  vpa: string;
  name: string;
  amountPaise: number;
  id: string;
  purpose: UpiPurpose;
}): string {
  if (!UPI_VPA_RE.test(opts.vpa)) throw new Error("invalid UPI VPA");
  return (
    `upi://pay?pa=${opts.vpa}` +
    `&pn=${encodeURIComponent(opts.name)}` +
    `&am=${paiseToRupees(opts.amountPaise)}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(upiNote(opts.id, opts.purpose))}`
  );
}
