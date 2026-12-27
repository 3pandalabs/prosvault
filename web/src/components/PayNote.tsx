// Shown once a pro is hired or a booking is confirmed. ProsVault does not collect
// or show payment details, so this is words only: no handles, links or amounts.
export function PayNote({ className = "" }: { className?: string }) {
  return (
    <div className={`rounded-lg bg-bg-subtle p-3 text-sm ${className}`}>
      <p className="font-medium">
        Agree on how to pay with your pro and pay them directly. ProsVault is not involved in the payment.
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-fg-muted">
        <li>Pay after the work is done.</li>
        <li>Avoid large upfront deposits.</li>
        <li>Transfers like Zelle or UPI usually cannot be reversed.</li>
      </ul>
    </div>
  );
}
