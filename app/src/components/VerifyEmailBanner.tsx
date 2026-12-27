import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAuth } from "../hooks/useAuth";
import { resendVerificationEmail } from "../lib/api";
import { colors, radius } from "../lib/theme";

/** Shown while the signed-in user's email is unconfirmed. Posting jobs and creating a
 * pro profile both require a verified email (403 email_unverified otherwise). */
export function VerifyEmailBanner() {
  const { user, refresh } = useAuth();
  const [sent, setSent] = useState(false);
  if (!user || user.emailVerified) return null;

  async function resend() {
    try {
      await resendVerificationEmail();
      setSent(true);
    } catch {
      // best-effort; the user can retry
    }
  }

  return (
    <View
      style={{
        backgroundColor: colors.warnSoft,
        borderRadius: radius.md,
        padding: 12,
        gap: 6,
      }}
    >
      <Text style={{ color: colors.warn, fontWeight: "700" }}>Confirm your email</Text>
      <Text style={{ color: colors.fg, fontSize: 13, lineHeight: 18 }}>
        Open the link we emailed you to post jobs or create a pro profile. Then pull to refresh.
      </Text>
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Pressable onPress={resend} disabled={sent}>
          <Text style={{ color: colors.accent, fontWeight: "700" }}>{sent ? "Link sent ✓" : "Resend link"}</Text>
        </Pressable>
        <Pressable onPress={() => void refresh()}>
          <Text style={{ color: colors.accent, fontWeight: "700" }}>I&apos;ve confirmed it</Text>
        </Pressable>
      </View>
    </View>
  );
}
