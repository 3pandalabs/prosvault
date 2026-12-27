import { Card, H2, P } from "./ui";

/** Shown once a pro is hired. ProsVault does not collect or show payment details,
 * so this is words only: no handles, links or amounts. Same text as the web. */
export function PayNote() {
  return (
    <Card>
      <H2>Paying your pro</H2>
      <P>Agree on how to pay with your pro and pay them directly. ProsVault is not involved in the payment.</P>
      <P muted>• Pay after the work is done.</P>
      <P muted>• Avoid large upfront deposits.</P>
      <P muted>• Transfers like Zelle or UPI usually cannot be reversed.</P>
    </Card>
  );
}
