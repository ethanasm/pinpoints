// What someone without a subscription sees, and what they see right after getting one.
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { Plan } from "../../../web/src/account/words.ts";
import { day, standing } from "../../../web/src/account/words.ts";
import { Icon } from "../icons.tsx";
import { RADIUS } from "../../../shared/look.ts";
import { BIG, C, GROW, T } from "../theme.ts";
import { Button } from "../ui.tsx";
import { APPLE_SUBSCRIPTIONS, SignedIn } from "./account.tsx";
import { Head, Legal, Page, Title } from "./parts.tsx";
import { retrying, subscriptionsOf } from "./pass.ts";
import { usePay } from "./store.ts";
import { Ways } from "./ways.tsx";
import { buttonText, NAMES, type Offer, priceOf, started, terms, THANKS } from "./words.ts";

const GETS = [
  ["bed.double", "Hotels from major loyalty programs, near you or in any place you search"],
  ["airplane", "Which airlines fly nonstop, and where"],
  ["tram", "Where long-distance trains go"],
  ["wifi.slash", "Search all of it on your phone, even with no connection"],
] as const;

function Plans({ offers }: { offers: Offer[] }) {
  const { pay } = usePay();
  const big = useWindowDimensions().fontScale > BIG;
  const [plan, setPlan] = useState<Plan>(offers[0]!.plan);
  const offer = offers.find((o) => o.plan === plan) ?? offers[0]!;
  return (
    <>
      <View accessibilityRole="radiogroup" style={s.plans}>
        {offers.map((o) => {
          const on = o === offer;
          return (
            <Pressable key={o.plan} testID={o.plan} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${NAMES[o.plan]}, ${priceOf(o)}`} onPress={() => setPlan(o.plan)} style={[s.plan, on && s.on]}>
              <Icon name={on ? "checkmark.circle.fill" : "circle"} color={on ? C.deep : C.edge} />
              <View style={[s.words, !big && s.line]}><Text style={T.bold}>{NAMES[o.plan]}</Text><Text style={T.text}>{priceOf(o)}</Text></View>
            </Pressable>
          );
        })}
      </View>
      {terms(offer).map((line) => <Text key={line} style={T.text}>{line}</Text>)}
      <Button onPress={() => void pay.buy(offer.plan)}>{buttonText(offer)}</Button>
      <Text style={T.sub}>Apple takes the payment through your Apple Account, and asks you to confirm first.</Text>
    </>
  );
}

export function Paywall() {
  const { offers, memory, pay } = usePay();
  const { account } = memory;
  useEffect(() => { void pay.loadOffers(); }, []);
  const ended = subscriptionsOf(memory);
  // Fixing the subscription they have, never a second one beside it.
  const failed = retrying(memory, Date.now() / 1000);
  const waiting = failed.length ? undefined : memory.ordered;
  const sells = !failed.length && !waiting;
  const trial = Array.isArray(offers) ? offers[0]!.trialDays : null;
  return (
    <Page>
      <Title>{failed.length ? "Your payment didn't go through" : waiting ? "Your purchase isn't confirmed yet" : trial ? `Try Pinpoints free for ${trial} days` : "Hotels, flights and trains on one map"}</Title>
      {ended.map((e) => <Text key={e.store} style={T.text}>{standing(e, Date.now() / 1000, "the website")}</Text>)}
      {!!failed.length && (
        <>
          {failed.some((f) => f.store === "app_store") && <Button link onPress={() => void Linking.openURL(APPLE_SUBSCRIPTIONS)}>Fix the payment with Apple</Button>}
          {failed.some((f) => f.store === "stripe") && <Text style={T.text}>{`You subscribed on the web, so fix the payment there.${account ? "" : " Then sign in again below."}`}</Text>}
          <Button quiet onPress={() => void pay.check()}>Check again</Button>
        </>
      )}
      {waiting && (
        <>
          <Text style={T.text}>{`You chose the ${NAMES[waiting.plan].toLowerCase()} plan on ${day(waiting.at)}. If someone has to approve it, or your bank does, that can take a while. You don't need to buy it again. Pinpoints opens once it's confirmed.`}</Text>
          <Button onPress={() => void pay.check()}>Check purchase</Button>
          <Button quiet onPress={() => void pay.startOver()}>It wasn't approved. Show the plans</Button>
        </>
      )}
      {sells && <View style={s.gets}>{GETS.map(([icon, text]) => <View key={icon} style={s.get}><Icon name={icon} /><Text style={[T.text, { flex: 1 }]}>{text}</Text></View>)}</View>}
      {sells && offers === "loading" && <ActivityIndicator color={C.deep} style={{ height: 160 }} />}
      {sells && offers === "failed" && <><Text style={T.text}>We couldn't get the plans from the App Store. Check your connection and try again.</Text><Button quiet onPress={() => void pay.loadOffers()}>Try again</Button></>}
      {sells && Array.isArray(offers) && <Plans offers={offers} />}
      <Button quiet onPress={() => void pay.restore()}>Restore purchases</Button>
      {account ? <SignedIn /> : <><Head>Already subscribed? Sign in</Head><Text style={T.text}>A subscription from our website works here too.</Text><Ways /></>}
      <Legal />
    </Page>
  );
}

/** What was just bought, in a line. */
const Started = () => {
  const [one] = usePay().memory.apple?.subscriptions ?? [];
  return one ? <Text style={T.text}>{started(one)}</Text> : null;
};

/** For someone who subscribed while signed in. */
export function Thanks() {
  const { pay } = usePay();
  return (
    <Modal transparent animationType="fade" onRequestClose={pay.later}>
      <View style={s.shade}>
        <View style={[s.dialog, T.shadow]} accessibilityViewIsModal>
          {/* With large text it can be longer than the screen. */}
          <ScrollView contentContainerStyle={s.inside} alwaysBounceVertical={false}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={GROW} style={[T.head, s.thanks]}>{THANKS}</Text>
            <Started />
            <Text style={T.text}>One subscription covers the website and the iPhone app. You can see or cancel it any time under About, Subscription and account.</Text>
            <Button onPress={pay.later}>Done</Button>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** The same thanks for someone without an account. Apple doesn't let an app insist on one, so it is offered. */
export function Welcome() {
  const { pay } = usePay();
  return (
    <Page>
      <Title>{THANKS}</Title>
      <Started />
      <Text style={T.text}>Sign in to use Pinpoints on the website and on your other devices too, with this same subscription. You can also do it later under About, Subscription and account, where you can see or cancel the subscription too.</Text>
      <Ways />
      <Button quiet onPress={pay.later}>Not now</Button>
      <Legal />
    </Page>
  );
}

const s = StyleSheet.create({
  shade: { flex: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 64, backgroundColor: C.shade },
  inside: { gap: 14, padding: 24 },
  dialog: { maxHeight: "100%", borderRadius: RADIUS.panel, backgroundColor: C.panel },
  thanks: { fontSize: 25, lineHeight: 30 },
  gets: { gap: 10 },
  get: { flexDirection: "row", gap: 12 },
  plans: { gap: 10 },
  words: { flex: 1 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  plan: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 1.5, borderColor: C.edge },
  on: { borderColor: C.deep, backgroundColor: C.tint },
});
