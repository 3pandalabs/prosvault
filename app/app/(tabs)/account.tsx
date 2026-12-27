import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { Badge, Button, Card, ErrorText, Field, H2, KV, P, Screen } from "../../src/components/ui";
import { VerifyEmailBanner } from "../../src/components/VerifyEmailBanner";
import { useAction } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { updateMe } from "../../src/lib/api";
import { colors } from "../../src/lib/theme";
import { normalisePhone, splitPhone } from "../../src/lib/validation";

export default function Account() {
  const router = useRouter();
  const { user, pro, signOut, setUser } = useAuth();
  const save = useAction();

  const [name, setName] = useState(user?.displayName ?? "");
  const [phoneNat, setPhoneNat] = useState(user ? splitPhone(user.phone).national : "");
  const [saved, setSaved] = useState(false);

  if (!user) return null;

  const phoneE164 = normalisePhone(phoneNat, user.country);
  const phoneError = phoneNat && !phoneE164 ? "Enter a valid number for your country" : null;
  const dirty = name.trim() !== user.displayName || (phoneE164 ?? phoneNat) !== user.phone;

  async function onSave() {
    if (!user) return;
    setSaved(false);
    const ok = await save.run(async () => {
      const res = await updateMe({ displayName: name.trim(), phone: phoneE164 ?? undefined });
      setUser(res.user);
    });
    if (ok) setSaved(true);
  }

  return (
    <Screen>
      <VerifyEmailBanner />

      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <H2>{user.displayName}</H2>
          <Badge label={user.country === "IN" ? "India" : "USA"} tone="accent" />
        </View>
        <P muted>{user.email}</P>
        <KV k="Phone" v={user.phone} />
      </Card>

      {/* Keyed on the saved values so a server refresh resets the form. */}
      <Card key={`${user.displayName}|${user.phone}`}>
        <H2>Your details</H2>
        <Field label="Name" value={name} onChangeText={setName} />
        <Field label="Mobile number" value={phoneNat} onChangeText={setPhoneNat} keyboardType="phone-pad" error={phoneError} />
        <ErrorText>{save.error}</ErrorText>
        {saved && !dirty ? <P style={{ color: colors.accent }}>Saved ✓</P> : null}
        <Button title="Save" onPress={onSave} busy={save.busy} disabled={!dirty || !!phoneError || name.trim().length < 2} />
      </Card>

      <Card>
        <H2>Your pro profile</H2>
        {pro ? (
          <>
            <P muted>You have a pro profile. Manage leads and quotes from the Work tab.</P>
            <Button title="Go to Work" icon="hammer" variant="secondary" onPress={() => router.push("/(tabs)/work")} />
          </>
        ) : (
          <>
            <P muted>Offer your services and get matched with local jobs. Individuals are welcome, no company needed.</P>
            <Button title="Become a pro" icon="hammer" variant="secondary" onPress={() => router.push("/pro/onboard")} />
          </>
        )}
      </Card>

      <Button title="Sign out" variant="danger" icon="log-out-outline" onPress={() => void signOut()} />
      <Text style={{ textAlign: "center", color: colors.fgMuted, fontSize: 12 }}>ProsVault | by 3PandaLabs</Text>
    </Screen>
  );
}
