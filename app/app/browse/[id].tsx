import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Badge, Card, Empty, ErrorText, H1, H2, KV, Loading, P, Screen, Stars } from "../../src/components/ui";
import { useLoader } from "../../src/hooks/useAsync";
import { getPro } from "../../src/lib/api";
import { formatWhen } from "../../src/lib/format";

export default function ProProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLoader(() => getPro(id), [id]);

  if (data.loading && !data.data) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!data.data) {
    return (
      <Screen>
        <ErrorText>{data.error ?? "Pro not found."}</ErrorText>
      </Screen>
    );
  }

  const { pro, reviews } = data.data;

  return (
    <Screen refreshing={data.loading} onRefresh={() => void data.reload()}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <H1>{pro.businessName}</H1>
        {pro.verified ? <Badge label="ID verified" tone="good" /> : null}
      </View>
      <Stars avg={pro.rating.avg} count={pro.rating.count} />
      {pro.verified ? <P muted>ID verified means we checked this pro&apos;s ID. It is not a background check.</P> : null}

      <Card>
        {pro.bio ? <P>{pro.bio}</P> : <P muted>No bio yet.</P>}
        <KV k="City" v={pro.city} />
        {pro.serviceAreas.length ? <KV k="Areas served" v={pro.serviceAreas.join(", ")} /> : null}
        <KV k="Jobs completed" v={pro.jobsCompleted} />
        {pro.categories.length ? <KV k="Services" v={pro.categories.map((c) => c.name).join(", ")} /> : null}
      </Card>

      <H2>Reviews</H2>
      {reviews.length === 0 ? <Empty icon="star-outline" title="No reviews yet" /> : null}
      {reviews.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Stars avg={r.stars} hideCount />
            <P muted>{formatWhen(r.createdAt)}</P>
          </View>
          {r.comment ? <P>{r.comment}</P> : null}
          {r.proReply ? (
            <View style={{ marginTop: 4, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: "#d4d4d8" }}>
              <P muted>Reply: {r.proReply}</P>
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
