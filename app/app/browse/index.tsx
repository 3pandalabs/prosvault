import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Badge, Card, Chip, ChipRow, Empty, ErrorText, Field, H2, Loading, P, Screen, Stars } from "../../src/components/ui";
import { useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { browsePros, getCategories } from "../../src/lib/api";
import type { Country } from "../../src/lib/types";

export default function BrowsePros() {
  const router = useRouter();
  const { user } = useAuth();
  const [country, setCountry] = useState<Country>(user?.country ?? "IN");
  const [category, setCategory] = useState<string>("");
  const [city, setCity] = useState("");

  const cats = useLoader(getCategories, []);
  const pros = useLoader(
    () => browsePros({ country, category: category || undefined, city: city.trim() || undefined, limit: 50 }),
    [country, category, city.trim()],
  );

  return (
    <Screen refreshing={pros.loading} onRefresh={() => void pros.reload()}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["IN", "US"] as const).map((c) => (
          <Chip key={c} label={c === "IN" ? "🇮🇳 India" : "🇺🇸 USA"} selected={country === c} onPress={() => setCountry(c)} />
        ))}
      </View>
      <Field label="City" value={city} onChangeText={setCity} placeholder="e.g. Pune, Austin" />
      <ChipRow>
        <Chip label="All services" selected={category === ""} onPress={() => setCategory("")} />
        {cats.data?.categories.map((c) => (
          <Chip key={c.id} label={c.name} selected={category === c.slug} onPress={() => setCategory(c.slug)} />
        ))}
      </ChipRow>

      {pros.loading && !pros.data ? <Loading /> : null}
      <ErrorText>{pros.error}</ErrorText>
      {pros.data && pros.data.pros.length === 0 ? (
        <Empty icon="people-outline" title="No pros found" body="Try another city or service." />
      ) : null}
      {pros.data?.pros.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/browse/${p.id}`)}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <H2>{p.businessName}</H2>
            {p.verified ? <Badge label="ID verified" tone="good" /> : null}
          </View>
          <Stars avg={p.rating.avg} count={p.rating.count} />
          <P muted>
            {p.city}
            {p.serviceAreas.length ? ` · ${p.serviceAreas.slice(0, 3).join(", ")}` : ""}
          </P>
          {p.categories.length ? <P muted>{p.categories.map((c) => c.name).join(" · ")}</P> : null}
        </Card>
      ))}
    </Screen>
  );
}
