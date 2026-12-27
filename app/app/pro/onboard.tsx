import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button, Card, ErrorText, Field, H2, Label, Loading, P, Screen } from "../../src/components/ui";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { createPro, getCategories } from "../../src/lib/api";
import { FREE_LINE } from "../../src/lib/labels";
import type { Category } from "../../src/lib/types";
import { colors } from "../../src/lib/theme";

export default function Onboard() {
  const router = useRouter();
  const { user, pro, refresh } = useAuth();
  const country = user?.country ?? "IN";
  const cats = useLoader(getCategories, []);
  const act = useAction();

  const [businessName, setBusinessName] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [serviceAreas, setServiceAreas] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Already a pro — nothing to onboard.
  if (pro) {
    return (
      <Screen>
        <Card>
          <H2>You&apos;re already a pro</H2>
          <P muted>Manage your leads and quotes from the Work tab.</P>
          <Button title="Go to Work" onPress={() => router.replace("/(tabs)/work")} />
        </Card>
      </Screen>
    );
  }

  if (!user?.emailVerified) {
    return (
      <Screen>
        <Card>
          <H2>Confirm your email first</H2>
          <P muted>Open the link we emailed you, then come back to create your pro profile.</P>
        </Card>
      </Screen>
    );
  }

  function toggle(catId: string) {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(catId)) n.delete(catId);
      else n.add(catId);
      return n;
    });
  }

  const canSubmit = businessName.trim().length >= 2 && city.trim().length >= 2 && picked.size > 0;

  async function submit() {
    const ok = await act.run(async () => {
      await createPro({
        businessName: businessName.trim(),
        bio: bio.trim() || undefined,
        city: city.trim(),
        serviceAreas: serviceAreas
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        categoryIds: [...picked],
        photoKeys: [], // TODO: portfolio photo uploads
      });
      await refresh();
      router.replace("/(tabs)/work");
    });
    if (!ok) return;
  }

  const home = cats.data?.categories.filter((c) => c.groupKey === "home") ?? [];
  const professional = cats.data?.categories.filter((c) => c.groupKey === "professional") ?? [];

  return (
    <Screen>
      <H2>Set up your pro profile</H2>
      <P muted>We&apos;ll match you with local jobs. {FREE_LINE}</P>

      <Field
        label="Your name or business name"
        value={businessName}
        onChangeText={setBusinessName}
        maxLength={120}
        hint="Individuals are welcome. You don't need a company."
      />
      <Field label="About you" value={bio} onChangeText={setBio} placeholder="Experience, what you specialise in" multiline maxLength={2000} />
      <Field label="City" value={city} onChangeText={setCity} />
      <Field
        label={country === "US" ? "ZIP codes served (comma-separated)" : "Areas / PIN codes served (comma-separated)"}
        value={serviceAreas}
        onChangeText={setServiceAreas}
        hint="Optional. Jobs in these, or your city, match you."
      />

      <Label>Services you offer</Label>
      {cats.loading && !cats.data ? <Loading /> : null}
      <CategoryGroup title="Home services" list={home} picked={picked} onToggle={toggle} />
      <CategoryGroup title="Professional" list={professional} picked={picked} onToggle={toggle} />

      <Card>
        <H2>How customers pay you</H2>
        <P muted>
          You and the customer agree how they will pay you, and they pay you directly. ProsVault is not involved in the
          payment and does not ask for your payment details.
        </P>
      </Card>

      <P muted style={{ fontSize: 12 }}>
        You can get an ID verified badge on the ProsVault website. That is an ID check, not a background check.
      </P>
      <ErrorText>{act.error}</ErrorText>
      <Button title="Create pro profile" onPress={submit} busy={act.busy} disabled={!canSubmit} />
    </Screen>
  );
}

function CategoryGroup({
  title,
  list,
  picked,
  onToggle,
}: {
  title: string;
  list: Category[];
  picked: Set<string>;
  onToggle: (id: string) => void;
}) {
  if (list.length === 0) return null;
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.fgMuted, textTransform: "uppercase", marginBottom: 6 }}>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {list.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => onToggle(c.id)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: picked.has(c.id) ? colors.accent : colors.border,
              backgroundColor: picked.has(c.id) ? colors.accent : colors.card,
            }}
          >
            <Text style={{ color: picked.has(c.id) ? colors.accentFg : colors.fg, fontWeight: "600", fontSize: 13 }}>{c.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
