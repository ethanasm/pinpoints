// Google's and Apple's sign-in. Each ends in a code that only works with a secret made here, so one
// that somebody else sees is no use to them. The other half is worker/src/accounts/routes.ts.
import * as Apple from "expo-apple-authentication";
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes } from "expo-crypto";
import { Platform } from "react-native";
import { openAuthSessionAsync } from "expo-web-browser";
import { signedIn, urlSafe } from "./code.ts";
import type { Login } from "./pay.ts";

/** Google's sign-in comes back to a page of our site, which iOS hands to an app only from 17.4 on. */
export const HAS_GOOGLE = parseFloat(String(Platform.Version)) >= 17.4;

export const makeLogin = (site: string): Login => async (provider) => {
  const verifier = urlSafe(btoa(String.fromCharCode(...getRandomBytes(32))));
  const challenge = urlSafe(await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, { encoding: CryptoEncoding.BASE64 }));
  if (provider === "apple") {
    try {
      const { authorizationCode } = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.EMAIL], nonce: challenge });
      return authorizationCode ? { code: authorizationCode, verifier } : "failed";
    } catch (error) {
      if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return "cancelled";
      throw error;
    }
  }
  const back = `${site}/signed-in`;
  const result = await openAuthSessionAsync(`${site}/api/auth/google?app=${challenge}`, back, { preferUniversalLinks: true });
  if (result.type !== "success") {
    // iOS has one answer for "Cancel" and for not being able to: only its number, 1 for Cancel, tells them apart.
    const { error } = result as { error?: string };
    if (!error || /\D1\D*$/.test(error)) return "cancelled";
    console.warn(error);
    return "failed";
  }
  const answer = signedIn(result.url, back);
  return "code" in answer ? { code: answer.code, verifier } : answer.error;
};
