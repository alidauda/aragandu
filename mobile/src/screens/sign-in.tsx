import { Image } from "expo-image";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { Notice } from "@/components/notice";
import { Text } from "@/components/text";
import { signIn, useFarm } from "@/farm/store";
import { color, font, panel, space } from "@/theme";

/** The same email and password as the website. */
export function SignIn() {
  const S = useFarm();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(S.user?.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const waiting = S.outbox.length;

  const go = async () => {
    if (busy) return;
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setBusy(true);
    setError("");
    const r = await signIn(email.trim(), password);
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.bg }} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingTop: insets.top + 48, paddingBottom: insets.bottom + space.xl }}>
        <View style={{ width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: space.lg, gap: space.xl }}>
          <View style={{ paddingHorizontal: space.sm, gap: space.md }}>
            {/* The badge, pressed on like a sticker. */}
            <View style={{ width: 68, height: 68, borderRadius: 18, borderWidth: 3, borderColor: "#ffffff", backgroundColor: "#ffffff", transform: [{ rotate: "-6deg" }], boxShadow: "0 2px 6px rgba(17,24,20,0.18)", overflow: "hidden" }}>
              <Image source={require("@/assets/images/icon.png")} style={{ width: "100%", height: "100%", borderRadius: 15 }} contentFit="cover" accessibilityLabel="Argandu Farms" />
            </View>
            <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: "600", letterSpacing: -0.6, color: color.ink, marginTop: space.sm }}>
              Argandu Farms
            </Text>
            <Text style={{ fontSize: font.body + 1, lineHeight: 24, color: color.body }}>The farm's records, in your pocket. Works in the pen, at the pond and at the gate, even without signal.</Text>
          </View>

          {S.expired ? <Notice tone="warn">Your sign-in ran out. Sign in again to carry on.</Notice> : null}
          {waiting ? <Notice tone="plain">{`${waiting} ${waiting === 1 ? "entry is" : "entries are"} kept on this phone and will be sent once their owner signs in.`}</Notice> : null}

          <View style={{ ...panel, padding: 20, gap: space.lg }}>
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: font.title, fontWeight: "600", color: color.ink }}>Sign in</Text>
              <Text style={{ fontSize: font.small, lineHeight: 18, color: color.muted }}>Use the email and password you use on the farm's website.</Text>
            </View>
            <Field label="Email" kind="email" value={email} onChange={setEmail} />
            <Field label="Password" kind="password" value={password} onChange={setPassword} />
            {error ? <Notice tone="bad">{error}</Notice> : null}
            <Button label="Sign in" onPress={() => void go()} busy={busy} />
            <Text style={{ fontSize: font.small, color: color.muted, textAlign: "center", lineHeight: 19 }}>Forgot your password? Reset it on the website, or ask an admin.</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
