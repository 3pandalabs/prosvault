import { useRouter } from "expo-router";
import { View } from "react-native";
import { Badge, Button, Card, Empty, ErrorText, H2, KV, Loading, P, Screen } from "../../src/components/ui";
import { useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { myLeads, myQuotes } from "../../src/lib/api";
import { budgetLabel, formatMinor, formatWhen, TIMING_LABEL } from "../../src/lib/format";
import { LEAD_STATUS, QUOTE_STATUS } from "../../src/lib/labels";
import { colors } from "../../src/lib/theme";

export default function Work() {
  const router = useRouter();
  const { user, pro } = useAuth();

  // Only a pro has leads/quotes. The /me stub tells us whether a profile exists.
  if (!pro) {
    return (
      <Screen>
        <Card>
          <H2>Grow your business on ProsVault</H2>
          <P muted>
            Create a pro profile and we'll match you with local jobs. See a lead, unlock the customer's contact (free
            right now), and send a quote. Customers pay you directly — ProsVault never holds that money.
          </P>
          <Button title="Become a pro" icon="hammer" onPress={() => router.push("/pro/onboard")} />
        </Card>
      </Screen>
    );
  }

  return <ProWork />;
}

function ProWork() {
  const router = useRouter();
  const { user } = useAuth();
  const country = user?.country ?? "IN";
  const leads = useLoader(() => myLeads(), [user?.id]);
  const quotes = useLoader(myQuotes, [user?.id]);

  const refreshing = leads.loading || quotes.loading;
  const reload = () => {
    void leads.reload();
    void quotes.reload();
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {leads.data ? (
        <Card>
          <KV
            k="Lead credits"
            v={leads.data.paymentsEnabled ? formatMinor(leads.data.walletBalanceMinor, country) : "Free while in beta"}
          />
        </Card>
      ) : null}

      <H2>Leads</H2>
      {leads.loading && !leads.data ? <Loading /> : null}
      <ErrorText>{leads.error}</ErrorText>
      {leads.data && leads.data.leads.length === 0 ? (
        <Empty icon="briefcase-outline" title="No leads yet" body="New jobs matching your categories and city will show up here." />
      ) : null}
      {leads.data?.leads.map((l) => {
        const st = LEAD_STATUS[l.status];
        const budget = budgetLabel(l.request.budgetMinMinor, l.request.budgetMaxMinor, l.request.country);
        return (
          <Card key={l.id} onPress={() => router.push(`/lead/${l.id}`)}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <H2>{l.request.title}</H2>
              <Badge label={st.label} tone={st.tone} />
            </View>
            <P muted>
              {l.request.category.name} · {l.request.city}
              {l.request.area ? ` · ${l.request.area}` : ""} · {TIMING_LABEL[l.request.timing]}
            </P>
            {budget ? <P muted>Budget {budget}</P> : null}
            <P muted>Received {formatWhen(l.createdAt)}</P>
          </Card>
        );
      })}

      <H2>My quotes</H2>
      {quotes.loading && !quotes.data ? <Loading /> : null}
      <ErrorText>{quotes.error}</ErrorText>
      {quotes.data && quotes.data.quotes.length === 0 ? (
        <Empty icon="pricetag-outline" title="No quotes yet" body="Unlock a lead and send your price to appear here." />
      ) : null}
      {quotes.data?.quotes.map((q) => {
        const st = QUOTE_STATUS[q.status];
        return (
          <Card key={q.id} onPress={() => router.push(`/job/${q.requestId}`)}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <H2>{q.requestTitle ?? "Job"}</H2>
              <Badge label={st.label} tone={st.tone} />
            </View>
            <P style={{ color: colors.fg, fontWeight: "700" }}>
              {formatMinor(q.priceMinMinor, country)}
              {q.priceMaxMinor != null ? ` – ${formatMinor(q.priceMaxMinor, country)}` : ""}
            </P>
            {q.message ? <P muted>{q.message}</P> : null}
            <P muted>Sent {formatWhen(q.createdAt)}</P>
          </Card>
        );
      })}
    </Screen>
  );
}
