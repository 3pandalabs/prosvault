import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button, ErrorText, Field, H1, Label, P, Screen } from "../../src/components/ui";
import { useAuth } from "../../src/hooks/useAuth";
import { colors } from "../../src/lib/theme";
import type { Country } from "../../src/lib/types";
import { DIAL, isValidEmail, normalisePhone } from "../../src/lib/validation";

export default function SignUp() {
  const { signUp } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState<Country>("IN");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneE164 = normalisePhone(phone, country);
  const phoneError = phone && !phoneE164 ? "Enter a valid number for the selected country" : null;
  const emailError = email && !isValidEmail(email) ? "Enter a valid email" : null;
  const pwError = password && password.length < 10 ? "At least 10 characters" : null;
  const canSubmit =
    displayName.trim().length >= 2 && isValidEmail(email) && password.length >= 10 && !!phoneE164;

  async function submit() {
    if (!phoneE164) return;
    setBusy(true);
    setError(null);
    const res = await signUp({
      displayName: displayName.trim(),
      email: email.trim(),
      password,
      country,
      phone: phoneE164,
    });
    setBusy(false);
    if (res.error) setError(res.error);
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ marginTop: 16, marginBottom: 8, gap: 4 }}>
        <H1>Create your account</H1>
        <P muted>Post jobs or offer your services — one account does both.</P>
      </View>
      <Field label="Your name" value={displayName} onChangeText={setDisplayName} maxLength={120} />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        error={emailError}
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        hint="At least 10 characters."
        error={pwError}
      />
      <Label>Country</Label>
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
        {(["IN", "US"] as const).map((c) => (
          <Pressable
            key={c}
            onPress={() => setCountry(c)}
            accessibilityRole="radio"
            accessibilityState={{ selected: country === c }}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: 999,
              borderWidth: 1,
              alignItems: "center",
              borderColor: country === c ? colors.accent : colors.border,
              backgroundColor: country === c ? colors.accentSoft : "transparent",
            }}
          >
            <Text style={{ color: country === c ? colors.accentStrong : colors.fg, fontWeight: "700" }}>
              {c === "IN" ? "🇮🇳 India" : "🇺🇸 USA"}
            </Text>
          </Pressable>
        ))}
      </View>
      <Label>Mobile number</Label>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.bgSubtle,
          }}
        >
          <Text style={{ color: colors.fgMuted, fontSize: 15, fontWeight: "600" }}>{DIAL[country].code}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label=""
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder={DIAL[country].placeholder}
            error={phoneError}
          />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title="Create account" onPress={submit} busy={busy} disabled={!canSubmit} />
      <Text style={{ textAlign: "center", color: colors.fgMuted }}>
        Already have an account?{" "}
        <Link href="/(auth)/sign-in" style={{ color: colors.accent, fontWeight: "700" }}>
          Sign in
        </Link>
      </Text>
    </Screen>
  );
}
