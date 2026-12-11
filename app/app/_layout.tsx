import * as Notifications from "expo-notifications";
import { Stack, useRouter, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "../src/hooks/useAuth";
import { routeForNotification } from "../src/lib/push";
import { colors } from "../src/lib/theme";

function RootNavigation() {
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const inAuth = segments[0] === "(auth)";
    if (!user && !inAuth) {
      router.replace("/(auth)/sign-in");
    } else if (user && inAuth) {
      router.replace("/(tabs)");
    }
  }, [user, isLoading, segments, router]);

  // Deep-link on a notification tap (and on cold start from one). Only routes
  // once a user is signed in; otherwise the auth guard above takes over.
  useEffect(() => {
    if (!user) return;
    const handle = (resp: Notifications.NotificationResponse | null) => {
      if (!resp) return;
      const route = routeForNotification(resp.notification.request.content.data);
      if (route) router.push(route as Href);
    };
    void Notifications.getLastNotificationResponseAsync().then(handle);
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [user, router]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.fg,
        headerTitleStyle: { fontWeight: "700" },
        headerStyle: { backgroundColor: colors.card },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="browse/index" options={{ title: "Find a pro" }} />
      <Stack.Screen name="browse/[id]" options={{ title: "Pro profile" }} />
      <Stack.Screen name="job/new" options={{ title: "Post a job" }} />
      <Stack.Screen name="job/[id]" options={{ title: "Job" }} />
      <Stack.Screen name="lead/[id]" options={{ title: "Lead" }} />
      <Stack.Screen name="pro/onboard" options={{ title: "Become a pro" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigation />
        <StatusBar style="dark" />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
