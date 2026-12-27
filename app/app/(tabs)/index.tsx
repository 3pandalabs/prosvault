import { useRouter } from "expo-router";
import { View } from "react-native";
import { Badge, Button, Card, Empty, ErrorText, H2, Loading, P, Screen } from "../../src/components/ui";
import { VerifyEmailBanner } from "../../src/components/VerifyEmailBanner";
import { useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { myRequests } from "../../src/lib/api";
import { budgetLabel, formatWhen, TIMING_LABEL } from "../../src/lib/format";
import { FREE_LINE, REQUEST_STATUS } from "../../src/lib/labels";

export default function FindAPro() {
  const router = useRouter();
  const { user } = useAuth();
  const jobs = useLoader(myRequests, [user?.id]);

  return (
    <Screen refreshing={jobs.loading} onRefresh={() => void jobs.reload()}>
      <VerifyEmailBanner />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button title="Post a job" icon="add" style={{ flex: 1 }} onPress={() => router.push("/job/new")} />
        <Button title="Browse pros" icon="people-outline" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/browse")} />
      </View>

      <P muted>{FREE_LINE}</P>

      <H2>My jobs</H2>
      {jobs.loading && !jobs.data ? <Loading /> : null}
      <ErrorText>{jobs.error}</ErrorText>
      {jobs.data && jobs.data.requests.length === 0 ? (
        <Empty icon="clipboard-outline" title="No jobs yet" body="Post a job and local pros will send you quotes." />
      ) : null}
      {jobs.data?.requests.map((r) => {
        const st = REQUEST_STATUS[r.status];
        const budget = budgetLabel(r.budgetMinMinor, r.budgetMaxMinor, r.country);
        return (
          <Card key={r.id} onPress={() => router.push(`/job/${r.id}`)}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <H2>{r.title}</H2>
              <Badge label={st.label} tone={st.tone} />
            </View>
            <P muted>
              {r.city}
              {r.area ? ` · ${r.area}` : ""} · {TIMING_LABEL[r.timing]}
              {budget ? ` · ${budget}` : ""}
            </P>
            <P muted>
              {(r.quoteCount ?? 0) === 0 ? "No quotes yet" : `${r.quoteCount} quote${r.quoteCount === 1 ? "" : "s"}`} · posted {formatWhen(r.createdAt)}
            </P>
          </Card>
        );
      })}
    </Screen>
  );
}
