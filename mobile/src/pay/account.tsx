// The subscription and the account behind it.
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";
import { included, runs, standing, TWICE } from "../../../web/src/account/words.ts";
import { C, T } from "../theme.ts";
import { Button, Round } from "../ui.tsx";
import { Head, Legal, Out, Page, Title } from "./parts.tsx";
import { appleOpen, bundledUntil, subscriptionsOf } from "./pass.ts";
import { usePay } from "./store.ts";
import { EUROPE } from "./switch.ts";
import { Ways } from "./ways.tsx";

/** Apple's own page for changing or cancelling. iOS opens it in the App Store. */
export const APPLE_SUBSCRIPTIONS = "https://apps.apple.com/account/subscriptions";
const APPLE_PURCHASES = "https://reportaproblem.apple.com/";
const NAME = { google: "Google", apple: "Apple" };

/** Who is signed in, and the ways out. */
export function SignedIn() {
  const { memory, pay } = usePay();
  const apple = appleOpen(memory, Date.now() / 1000);
  const signOut = () => Alert.alert("Sign out?", apple
    ? "Pinpoints will ask you to subscribe or sign in again on this iPhone. Your subscription stays with your account, so sign back in to use it. If you press “Restore purchases” while signed out instead, it moves off your account and the website stops working."
    : "Pinpoints will ask you to subscribe or sign in again on this iPhone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", onPress: () => void pay.signOut() },
  ]);
  const remove = () => Alert.alert("Delete your account?", "This can't be undone. A subscription bought on our website ends at once, and deleting doesn't give your money back. One bought with Apple goes on until you cancel it with Apple, so do that first.\n\nWe keep a code made from your sign-in, which doesn't show who you are, so that the free trial is used once.", [
    { text: "Keep my account", style: "cancel" },
    { text: "Cancel with Apple first", onPress: () => void Linking.openURL(APPLE_SUBSCRIPTIONS) },
    { text: "Delete my account", style: "destructive", onPress: () => void pay.remove() },
  ]);
  return (
    <>
      <Head>Your account</Head>
      {memory.account?.identities.map((i) => <Text key={i.provider} style={T.text}><Text style={T.bold}>{NAME[i.provider]}</Text>  {i.email ?? "Email not shared"}</Text>)}
      <View style={s.acts}><Button quiet onPress={signOut}>Sign out</Button><Button quiet onPress={remove}>Delete my account</Button></View>
    </>
  );
}

export default function Account() {
  const router = useRouter();
  const { memory, pay } = usePay();
  const subscriptions = subscriptionsOf(memory);
  const time = Date.now() / 1000;
  const bundled = bundledUntil(memory, time);
  // Left over from an earlier visit.
  useEffect(pay.hush, []);
  return (
    <Page top={<View style={s.bar}><Round icon="xmark" label="Close" onPress={() => router.back()} /></View>}>
      <Title>Subscription</Title>
      {memory.account?.free && <Text style={T.text}>This account doesn't need one.</Text>}
      {bundled !== null && (
        <View style={s.note}>
          <Text style={T.text}><Text style={T.bold}>Included with Vacation Price Tracker.</Text> {included(bundled)}</Text>
          {/* No link: that website sells, and Apple wants none to one that does. */}
          <Text style={T.text}>Change or cancel it in Vacation Price Tracker.</Text>
          {subscriptions.some((one) => one.willRenew && !one.paymentProblem && runs(one, time)) && <Text style={T.text}>{TWICE}</Text>}
        </View>
      )}
      {subscriptions.map((one) => (
        <View key={one.store} style={s.note}>
          <Text style={T.text}>{standing(one, Date.now() / 1000, "the website")}</Text>
          {one.store === "app_store"
            ? <>
              <Button quiet link onPress={() => void Linking.openURL(APPLE_SUBSCRIPTIONS)}>{one.paymentProblem ? "Fix the payment with Apple" : "Manage subscription"}</Button>
              <Text style={T.sub}>{EUROPE ? "To ask for a refund, or to withdraw from the contract in the EU or UK, go to" : "To ask for a refund, go to"}{" "}<Out to={APPLE_PURCHASES}>your purchases with Apple</Out>.</Text>
            </>
            : <Text style={T.text}>You subscribed on the web, so change or cancel it there.</Text>}
        </View>
      ))}
      {subscriptions.filter((one) => runs(one, Date.now() / 1000)).length > 1 && <Text style={T.text}>You have two subscriptions. Either one opens Pinpoints everywhere, so you can cancel the other.</Text>}
      <Button quiet onPress={() => void pay.restore()}>Restore purchases</Button>
      {memory.account ? <SignedIn /> : <><Head>Use it on the website too</Head>{!!memory.customer && <Text style={T.text}>You've been signed out, because it's been a while or because it was done somewhere else.</Text>}<Text style={T.text}>Sign in, and this subscription also works on the website and on your other devices.</Text><Ways /></>}
      <Legal />
    </Page>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", justifyContent: "flex-end" },
  note: { gap: 12, padding: 16, borderRadius: 16, backgroundColor: C.hover },
  acts: { gap: 10 },
});
