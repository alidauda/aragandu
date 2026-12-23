import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { useFonts } from "expo-font";
import * as Network from "expo-network";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";

import { SyncPill } from "@/components/sync-pill";
import { noSignal, start, sync, tick, useFarm } from "@/farm/store";
import { color, family } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { ready, token } = useFarm();
  // If the typeface can't load, the phone's own is used: the app still opens.
  const [fonts, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const shown = ready && (fonts || !!fontError);

  useEffect(() => {
    void start();
  }, []);
  useEffect(() => {
    if (shown) SplashScreen.hide();
  }, [shown]);
  // Catch up when the app comes to the front, when signal returns, and each minute while it's open.
  useEffect(() => {
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") void sync();
    });
    const net = Network.addNetworkStateListener((s) => {
      if (s.isConnected && s.isInternetReachable !== false) tick();
      else noSignal();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") tick();
    }, 60_000);
    return () => {
      app.remove();
      net.remove();
      clearInterval(timer);
    };
  }, []);

  // The sign-in page must not flash before the phone has said who's signed in.
  if (!shown) return null;
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          // A light bar with just the way back and the sync state: each screen shows its own big title.
          headerStyle: { backgroundColor: color.bg },
          headerTintColor: color.brand,
          headerTitle: "",
          headerTitleStyle: { fontFamily: family["600"], fontSize: 17, color: color.ink },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          headerRight: () => <SyncPill />,
          contentStyle: { backgroundColor: color.bg },
        }}>
        <Stack.Protected guard={!!token}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="layers-daily" options={{ title: "Layers daily entry" }} />
          <Stack.Screen name="sort-eggs" options={{ title: "Sort eggs" }} />
          <Stack.Screen name="sell-eggs" options={{ title: "Record an egg sale" }} />
          <Stack.Screen name="receipts" options={{ title: "Add a receipt" }} />
          <Stack.Screen name="birds-daily/[unit]" options={{ title: "Daily entry" }} />
          <Stack.Screen name="fish-daily" options={{ title: "Fish daily entry" }} />
          <Stack.Screen name="outbox" options={{ title: "Waiting to send" }} />
          <Stack.Screen name="money" options={{ title: "Money" }} />
          <Stack.Screen name="owed" options={{ title: "Owed to the farm" }} />
          <Stack.Screen name="division/[part]" options={{ title: "Division" }} />
        </Stack.Protected>
        <Stack.Protected guard={!token}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
