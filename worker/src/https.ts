/** This machine's own names. billing/config.ts suggests ones like anna.localhost. */
const LOCAL = /^(.+\.)?localhost$|^127\.0\.0\.1$|^\[::1\]$/;

/**
 * Where to send someone who came by http, or null. Google refuses a sign-in that starts there, and its cookies
 * would be lost. GitHub Pages did this by itself. Only this machine's own addresses stay as they are, for `wrangler dev`.
 */
export function secured(address: string): string | null {
  const url = new URL(address);
  if (url.protocol !== "http:" || LOCAL.test(url.hostname)) return null;
  url.protocol = "https:";
  return url.href;
}
