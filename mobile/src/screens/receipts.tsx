import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { canAct } from "@farm/access";
import { saleAreaOf } from "@farm/erp/broilers";
import { balance, fmtD, fmtN, fmtQty } from "@farm/erp/derive";
import type { ErpData, Invoice } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Field } from "@/components/field";
import { List, PageTitle, Row, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Sticker } from "@/components/sticker";
import { Text } from "@/components/text";
import { num } from "@/farm/day";
import { sendProof } from "@/farm/store";
import { color, font, panel, radius, space } from "@/theme";

/** How many sales the list shows at once; typing a name narrows it. */
const SHOWN = 8;
/** The website's limit on a receipt's size. */
const MAX_BYTES = 5 * 1024 * 1024;

/** "Grace Stores" → "GS": a buyer's mark. */
const initials = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Avatar({ name }: { name: string }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: font.small, fontWeight: "600", color: color.brand }}>{initials(name) || "?"}</Text>
    </View>
  );
}

/** A small outlined button beside the photo. */
function Small({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: space.md, borderRadius: 10, borderWidth: 1, borderColor: color.lineStrong, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? color.sunken : color.card })}>
      <Text style={{ fontSize: font.label, fontWeight: "500", color: color.ink }}>{label}</Text>
    </Pressable>
  );
}

const Title = ({ sub }: { sub?: ReactNode }) => <PageTitle eyebrow="Money · receipt" title="Add a receipt" sub={sub} />;

type Photo = { uri: string; name: string; type: string; file?: File };

/** A buyer's payment receipt, photographed and attached to their unpaid sale for an admin to check. */
export function Receipts({ S }: { S: ErpData }) {
  const g = S.viewer.grants;
  const admin = canAct(g, "eggsales", "admin") || canAct(g, "money", "admin");
  const [find, setFind] = useState("");
  const [sale, setSale] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  // Unpaid sales of what this person sells, newest first.
  const unpaid = S.invoices
    .filter((v) => v.status === "pending" && balance(v) > 0 && (admin || canAct(g, saleAreaOf(v.product), "staff")))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const matches = unpaid.filter((v) => v.name.toLowerCase().includes(find.trim().toLowerCase()));
  const sentFor = (id: number) => S.proofs.filter((p) => p.invoiceId === id && p.status !== "rejected").length;

  const choose = (v: Invoice) => {
    setSale(v);
    setAmount(String(balance(v)));
    setReference("");
    setPhoto(null);
    setMessage(null);
  };

  const pick = async (from: "camera" | "library") => {
    setMessage(null);
    if (from === "camera") {
      const allowed = await ImagePicker.requestCameraPermissionsAsync();
      if (!allowed.granted) return setMessage({ tone: "bad", text: "Allow the camera for Argandu Farms in the phone's settings, or choose a photo instead." });
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.6 };
    const r = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if ((a.fileSize ?? 0) > MAX_BYTES) return setMessage({ tone: "bad", text: "That photo is over 5 MB — take a smaller one." });
    setPhoto({ uri: a.uri, name: a.fileName ?? "receipt.jpg", type: a.mimeType ?? "image/jpeg", file: a.file });
  };

  const upload = async () => {
    if (busy || !sale) return;
    const paid = num(amount);
    if (!(paid > 0) || !Number.isFinite(paid)) return setMessage({ tone: "bad", text: "Enter the amount paid." });
    if (!photo) return setMessage({ tone: "bad", text: "Take or choose a photo of the receipt." });
    const form = new FormData();
    // The browser build has the file itself; a phone attaches it by where it's kept.
    form.append("file", photo.file ?? ({ uri: photo.uri, name: photo.name, type: photo.type } as unknown as Blob));
    form.append("kind", "invoice");
    form.append("id", String(sale.id));
    form.append("amount", String(Math.round(paid)));
    form.append("reference", reference.trim());
    setBusy(true);
    setMessage(null);
    const r = await sendProof(form);
    setBusy(false);
    if (!r.ok) return setMessage({ tone: "bad", text: r.error });
    setMessage({ tone: "good", text: `Receipt for ${sale.name} uploaded ✓ An admin will check it.` });
    setSale(null);
    setPhoto(null);
  };

  if (sale) {
    const owed = balance(sale);
    const paid = num(amount);
    return (
      <>
        <Title />
        <View style={{ ...panel, padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            <Avatar name={sale.name} />
            <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
              <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>{sale.name}</Text>
              <Text style={{ fontSize: font.small, color: color.muted }}>{`${fmtQty(sale.qty)} × ${sale.product} · ${fmtD(sale.date)}`}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 2 }}>
              <Text style={{ fontSize: 12, color: color.muted }}>Still owed</Text>
              <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] }}>{fmtN(owed)}</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setSale(null)} hitSlop={8} style={{ alignSelf: "flex-start" }}>
            <Text style={{ fontSize: font.small, fontWeight: "500", color: color.brand }}>Choose another sale</Text>
          </Pressable>
        </View>
        <Card>
          <View style={{ gap: 6 }}>
            <Field label="Amount paid ₦" value={amount} onChange={setAmount} />
            {paid > 0 ? (
              <Text style={{ fontSize: font.small - 1, color: paid >= owed ? color.good : color.muted }}>{paid >= owed ? "Pays the sale in full" : `Leaves ${fmtN(owed - paid)} owing`}</Text>
            ) : null}
          </View>
          <Field label="Reference (optional)" kind="text" value={reference} onChange={setReference} placeholder="Transfer reference or teller number" />
        </Card>
        <View style={{ ...panel, padding: space.lg, flexDirection: "row", gap: space.lg }}>
          <View style={{ width: 96, height: 124, borderRadius: radius.sm, backgroundColor: color.sunken, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
            {photo ? <Image source={{ uri: photo.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" accessibilityLabel="The receipt photo" /> : <Sticker name="receipt" size={44} />}
          </View>
          <View style={{ flex: 1, gap: space.sm, justifyContent: "space-between" }}>
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>Receipt photo</Text>
              <Text style={{ fontSize: font.small, color: photo ? color.good : color.muted }}>{photo ? "Photo ready" : "No photo yet"}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
              <Small label={photo ? "Retake" : "Take a photo"} onPress={() => void pick("camera")} />
              <Small label={photo ? "From photos" : "Choose a photo"} onPress={() => void pick("library")} />
            </View>
          </View>
        </View>
        {paid > 0 ? (
          <Totals
            left={
              <Text style={{ fontSize: font.small, color: color.body }}>
                {`${sale.name} pays `}
                <Text style={{ fontSize: font.small, fontWeight: "700", color: color.ink }}>{fmtN(paid)}</Text>
              </Text>
            }
            right={paid >= owed ? "Clears the balance" : `${fmtN(owed - paid)} left`}
          />
        ) : null}
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <Button label="Upload receipt" onPress={() => void upload()} busy={busy} />
      </>
    );
  }

  return (
    <>
      <Title sub="Choose the sale the buyer has paid for." />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      {unpaid.length === 0 ? (
        <Card>
          <Text style={{ fontSize: font.body, color: color.body, lineHeight: 22 }}>No unpaid sales.</Text>
        </Card>
      ) : (
        <>
          {unpaid.length > SHOWN ? <Field label="Find a buyer" kind="text" value={find} onChange={setFind} placeholder="Type a name" /> : null}
          {matches.length === 0 ? (
            <Card>
              <Text style={{ fontSize: font.label, color: color.muted }}>No unpaid sale by that name.</Text>
            </Card>
          ) : (
            <List>
              {matches.slice(0, SHOWN).map((v) => (
                <Row
                  key={v.id}
                  lead={<Avatar name={v.name} />}
                  title={v.name}
                  sub={`${fmtD(v.date)} · ${fmtQty(v.qty)} × ${v.product}${sentFor(v.id) ? ` · ${sentFor(v.id)} receipt${sentFor(v.id) === 1 ? "" : "s"} sent` : ""}`}
                  trail={<Text style={{ fontSize: font.label, fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] }}>{fmtN(balance(v))}</Text>}
                  onPress={() => choose(v)}
                  chevron
                />
              ))}
            </List>
          )}
          {matches.length > SHOWN ? <Text style={{ fontSize: font.small, color: color.muted, paddingHorizontal: space.xs }}>{`${matches.length - SHOWN} more — type a name to find them.`}</Text> : null}
        </>
      )}
    </>
  );
}
