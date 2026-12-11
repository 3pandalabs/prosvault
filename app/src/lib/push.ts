// Expo push registration for the mobile app. Defensive throughout: push is a
// nice-to-have, never load-bearing, so nothing here is allowed to crash the app
// — on web, a simulator, or a permission denial it quietly no-ops.
//
// Flow: on authenticated start we ask for permission, fetch the Expo push token
// and POST it to /me/push-tokens; on sign-out we DELETE it. Tapping a push
// deep-links via routeForNotification() using the `data` payload the API sends.

import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { registerPushToken, unregisterPushToken } from "./api";

// Show an alert + play a sound when a push arrives in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function projectId(): string | undefined {
  // EAS injects this; fall back to app.json's extra.eas.projectId.
  return (
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId
  );
}

/**
 * Request permission, get the Expo push token and register it with the API.
 * Returns the token on success, or null (web/simulator/denied/offline/error) —
 * never throws.
 */
export async function registerForPush(): Promise<string | null> {
  try {
    // Web and simulators/emulators can't issue a real device token.
    if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
    if (!Device.isDevice) return null;

    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted && existing.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return null;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Default",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const pid = projectId();
    const { data: token } = await Notifications.getExpoPushTokenAsync(pid ? { projectId: pid } : undefined);
    if (!token) return null;
    await registerPushToken(token, Platform.OS);
    return token;
  } catch {
    return null;
  }
}

/** Unregister a previously-registered token (on sign-out). Best-effort. */
export async function unregisterForPush(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await unregisterPushToken(token);
  } catch {
    // ignore — the server also prunes tokens Expo reports as unregistered
  }
}

type PushData = { kind?: string; requestId?: string; conversationId?: string };

/**
 * Map a notification's `data` payload to an in-app route for tap handling.
 * The app has no dedicated conversations screen yet, so message taps land on
 * the home tab. TODO: add a messages/chat screen and deep-link there using
 * `conversationId`.
 */
export function routeForNotification(data: unknown): string | null {
  const d = (data ?? {}) as PushData;
  switch (d.kind) {
    case "lead":
    case "accepted":
      return "/(tabs)/work"; // pro side: leads + quotes
    case "quote":
      return d.requestId ? `/job/${d.requestId}` : "/(tabs)"; // customer's job detail
    case "message":
      // TODO: no chat screen in the app yet — route to home until one exists.
      return "/(tabs)";
    default:
      return null;
  }
}
