import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button, Card, Chip, ErrorText, Field, H2, Label, Loading, P, Screen } from "../../src/components/ui";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { createPro, getCategories } from "../../src/lib/api";
import type { Category, UsRail } from "../../src/lib/types";
import { isValidVpa, railHandlePlaceholder, US_RAILS, US_RAIL_NAME } from "../../src/lib/validation";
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
  const [payUpiVpa, setPayUpiVpa] = useState("");
  const [payRail, setPayRail] = useState<UsRail>("venmo");
  const [payHandle, setPayHandle] = useState("");

  // Already a pro — nothing to onboard.
  if (pro) {
    return (
      <Screen>
        <Card>
          <H2>You're already a pro</H2>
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

  const vpaError = country === "IN" && payUpiVpa.trim() && !isValidVpa(payUpiVpa) ? "Looks like name@bank" : null;
  const canSubmit = businessName.trim().length >= 2 && city.trim().length >= 2 && picked.size > 0 && !vpaError;

  async function submit() {
    const payout =
      country === "IN"
        ? payUpiVpa.trim()
          ? { payUpiVpa: payUpiVpa.trim() }
          : {}
        : payHandle.trim()
          ? { payRail, payHandle: payHandle.trim() }
          : {};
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
        ...payout,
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
      <P muted>We'll match you with local jobs. Leads are free right now.</P>

      <Field label="Business / your name" value={businessName} onChangeText={setBusinessName} maxLength={120} />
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
        <P muted>Customers pay you directly — ProsVault never holds this money. You can add this later too.</P>
        {country === "IN" ? (
          <Field label="UPI ID (VPA)" value={payUpiVpa} onChangeText={(t) => setPayUpiVpa(t.replace(/\s/g, ""))} autoCapitalize="none" placeholder="name@bank" error={vpaError} />
        ) : (
          <>
            <Label>Payment app</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {US_RAILS.map((rl) => (
                <Chip key={rl} label={US_RAIL_NAME[rl]} selected={payRail === rl} onPress={() => setPayRail(rl)} />
              ))}
            </View>
            <Field label="Handle" value={payHandle} onChangeText={(t) => setPayHandle(t.trim())} autoCapitalize="none" placeholder={railHandlePlaceholder(payRail)} />
          </>
        )}
      </Card>

      <P muted style={{ fontSize: 12 }}>
        TODO (later): upload a government ID in-app to earn a Verified badge (KYC). Portfolio photos too.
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
