import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Linking, View } from "react-native";
import { Badge, Button, Card, ErrorText, Field, H1, H2, KV, Loading, P, Screen } from "../../src/components/ui";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { myLeads, passLead, sendQuote, unlockLead } from "../../src/lib/api";
import { amountToMinor, budgetLabel, currencySymbol, formatMinor, formatWhen, TIMING_LABEL } from "../../src/lib/format";
import { LEAD_STATUS } from "../../src/lib/labels";
import type { LeadContact } from "../../src/lib/types";

export default function LeadDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const country = user?.country ?? "IN";
  const data = useLoader(() => myLeads(), [id]);
  const act = useAction();
  // Contact revealed by unlock this session (the list only returns it once unlocked).
  const [revealed, setRevealed] = useState<LeadContact | null>(null);
  const [quoted, setQuoted] = useState(false);

  if (data.loading && !data.data) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  const lead = data.data?.leads.find((l) => l.id === id);
  if (!lead) {
    return (
      <Screen>
        <ErrorText>{data.error ?? "Lead not found."}</ErrorText>
      </Screen>
    );
  }

  const r = lead.request;
  const st = LEAD_STATUS[lead.status];
  const budget = budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, r.country);
  const contact = revealed ?? r.contact;
  const unlocked = lead.status === "unlocked" || !!revealed;
  const paymentsEnabled = data.data?.paymentsEnabled ?? false;

  async function unlock() {
    await act.run(async () => {
      const res = await unlockLead(lead!.id);
      setRevealed(res.contact);
      void data.reload();
    });
  }
  function confirmPass() {
    Alert.alert("Pass on this lead?", "It won't show in your active leads.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Pass",
        style: "destructive",
        onPress: async () => {
          await act.run(() => passLead(lead!.id));
          router.back();
        },
      },
    ]);
  }

  return (
    <Screen refreshing={data.loading} onRefresh={() => void data.reload()}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <H1>{r.title}</H1>
        <Badge label={st.label} tone={st.tone} />
      </View>

      <Card>
        {r.description ? <P>{r.description}</P> : null}
        <KV k="Service" v={r.category.name} />
        <KV k="Where" v={`${r.city}${r.area ? ` · ${r.area}` : ""}`} />
        <KV k="When" v={TIMING_LABEL[r.timing]} />
        {budget ? <KV k="Budget" v={budget} /> : null}
        <KV k="Posted" v={formatWhen(r.createdAt)} />
      </Card>

      {!unlocked ? (
        <Card>
          <H2>Unlock to see the customer</H2>
          <P muted>
            {paymentsEnabled
              ? `Unlocking costs ${formatMinor(lead.priceToUnlockMinor, country)} from your lead credits.`
              : "Leads are free right now. Unlock to reveal the customer's name and phone, then send your quote."}
          </P>
          <ErrorText>{act.error}</ErrorText>
          <Button title="Unlock lead" icon="lock-open-outline" busy={act.busy} onPress={unlock} />
          <Button title="Pass" variant="ghost" onPress={confirmPass} />
        </Card>
      ) : (
        <Card>
          <H2>Customer contact</H2>
          {contact ? (
            <>
              <KV k="Name" v={contact.name} />
              <KV k="Phone" v={contact.phone} />
              <Button title="Call" icon="call-outline" variant="secondary" onPress={() => Linking.openURL(`tel:${contact.phone}`)} />
            </>
          ) : (
            <P muted>Pull to refresh to load the contact.</P>
          )}
        </Card>
      )}

      {unlocked && !quoted ? (
        <QuoteForm
          country={country}
          disabled={r.status !== "open"}
          onSent={() => {
            setQuoted(true);
            void data.reload();
          }}
          requestId={r.id}
        />
      ) : null}
      {quoted ? (
        <Card>
          <P style={{ fontWeight: "700" }}>Quote sent ✓</P>
          <P muted>Track it under My quotes on the Work tab.</P>
        </Card>
      ) : null}
    </Screen>
  );
}

function QuoteForm({
  requestId,
  country,
  disabled,
  onSent,
}: {
  requestId: string;
  country: "IN" | "US";
  disabled: boolean;
  onSent: () => void;
}) {
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [message, setMessage] = useState("");
  const act = useAction();
  const sym = currencySymbol(country);
  const minMinor = amountToMinor(priceMin);

  async function submit() {
    if (minMinor == null) return;
    const ok = await act.run(() =>
      sendQuote(requestId, {
        priceMinMinor: minMinor,
        priceMaxMinor: amountToMinor(priceMax) ?? undefined,
        message: message.trim() || undefined,
      }),
    );
    if (ok) onSent();
  }

  if (disabled) {
    return (
      <Card>
        <P muted>This job is no longer taking quotes.</P>
      </Card>
    );
  }

  return (
    <Card>
      <H2>Send a quote</H2>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label={`Price (${sym})`} value={priceMin} onChangeText={setPriceMin} keyboardType="numeric" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={`Up to (${sym}, optional)`} value={priceMax} onChangeText={setPriceMax} keyboardType="numeric" />
        </View>
      </View>
      <Field
        label="Message (optional)"
        value={message}
        onChangeText={setMessage}
        placeholder="What's included, when you can start"
        multiline
        maxLength={2000}
      />
      <ErrorText>{act.error}</ErrorText>
      <Button title="Send quote" onPress={submit} busy={act.busy} disabled={minMinor == null} />
    </Card>
  );
}
