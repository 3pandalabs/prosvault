import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button, Card, Chip, ChipRow, ErrorText, Field, H2, Label, P, Screen } from "../../src/components/ui";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { useAuth } from "../../src/hooks/useAuth";
import { getCategories, postRequest } from "../../src/lib/api";
import { amountToMinor, currencySymbol, TIMING_LABEL } from "../../src/lib/format";
import type { Timing } from "../../src/lib/types";
import { normalisePhone, splitPhone } from "../../src/lib/validation";

const TIMINGS: Timing[] = ["urgent", "within_week", "flexible"];

export default function NewJob() {
  const router = useRouter();
  const { user } = useAuth();
  const country = user?.country ?? "IN";
  const cats = useLoader(getCategories, []);
  const submit = useAction();

  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [timing, setTiming] = useState<Timing>("within_week");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [contactName, setContactName] = useState(user?.displayName ?? "");
  const [contactPhone, setContactPhone] = useState(user ? splitPhone(user.phone).national : "");

  const sym = currencySymbol(country);
  const phoneE164 = normalisePhone(contactPhone, country);
  const phoneError = contactPhone && !phoneE164 ? "Enter a valid number for your country" : null;
  const canSubmit =
    !!categoryId && title.trim().length >= 3 && city.trim().length >= 2 && contactName.trim().length >= 2 && !!phoneE164;

  async function onSubmit() {
    if (!phoneE164) return;
    const ok = await submit.run(async () => {
      const res = await postRequest({
        categoryId,
        title: title.trim(),
        description: description.trim() || undefined,
        city: city.trim(),
        area: area.trim() || undefined,
        timing,
        budgetMinMinor: amountToMinor(budgetMin) ?? undefined,
        budgetMaxMinor: amountToMinor(budgetMax) ?? undefined,
        photoKeys: [], // TODO: job photo uploads
        contactName: contactName.trim(),
        contactPhone: phoneE164,
      });
      Alert.alert(
        "Job posted",
        res.matchedPros > 0
          ? `We matched ${res.matchedPros} pro${res.matchedPros === 1 ? "" : "s"}. You'll get quotes soon.`
          : "No pros matched yet — we'll notify matching pros as they join.",
      );
      router.replace(`/job/${res.request.id}`);
    });
    if (!ok) return;
  }

  return (
    <Screen>
      {!user?.emailVerified ? (
        <Card>
          <P muted>Confirm your email before posting a job — open the link we sent you, then come back.</P>
        </Card>
      ) : null}

      <H2>What do you need done?</H2>
      <Label>Service</Label>
      <ChipRow>
        {cats.data?.categories.map((c) => (
          <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
        ))}
      </ChipRow>
      <View style={{ height: 8 }} />

      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Fix leaking kitchen tap" maxLength={120} />
      <Field
        label="Describe the job"
        value={description}
        onChangeText={setDescription}
        placeholder="Details that help pros quote accurately"
        multiline
        maxLength={2000}
      />
      <Field label="City" value={city} onChangeText={setCity} />
      <Field
        label={country === "US" ? "ZIP / area (optional)" : "Area / PIN (optional)"}
        value={area}
        onChangeText={setArea}
      />

      <Label>When</Label>
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {TIMINGS.map((t) => (
          <Chip key={t} label={TIMING_LABEL[t]} selected={timing === t} onPress={() => setTiming(t)} />
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label={`Budget min (${sym})`} value={budgetMin} onChangeText={setBudgetMin} keyboardType="numeric" placeholder="optional" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label={`Budget max (${sym})`} value={budgetMax} onChangeText={setBudgetMax} keyboardType="numeric" placeholder="optional" />
        </View>
      </View>

      <H2>Your contact</H2>
      <P muted>Only pros you unlock can see this. You pick who to hire.</P>
      <Field label="Name" value={contactName} onChangeText={setContactName} />
      <Field label="Phone" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" error={phoneError} />

      <ErrorText>{submit.error}</ErrorText>
      <Button title="Post job" onPress={onSubmit} busy={submit.busy} disabled={!canSubmit} />
    </Screen>
  );
}
