/** Base64 as it can stand in an address. */
export const urlSafe = (base64: string) => base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** What Google's sign-in ended with, from the address it came back to. */
export function signedIn(address: string, expected: string): { code: string } | { error: "cancelled" | "expired" | "failed" | "not-open" } {
  const [page, query = ""] = address.split("#")[0]!.split("?");
  if (page !== expected) return { error: "failed" };
  const answer = new Map(query.split("&").map((part) => {
    const [name = "", value = ""] = part.split("=");
    return [name, decodeURIComponent(value.replaceAll("+", " "))];
  }));
  const code = answer.get("code");
  if (code) return { code };
  const error = answer.get("error");
  return { error: error === "cancelled" || error === "expired" || error === "not-open" ? error : "failed" };
}
