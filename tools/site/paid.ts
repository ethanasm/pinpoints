// What differs when the site is built to be paid for. Until the switch it is off, and the build is the
// free site exactly as before. PINPOINTS_PAID=1 turns it on.

export const PAID = process.env.PINPOINTS_PAID === "1";

/** Timetables that state no license, so nobody said they may be part of something people pay for. */
export const WITHOUT_LICENSE = ["brightline", "gr", "it", "italo"];

const APP = "RWT3WVHZ4F.me.ethanasm.pinpoints";

/** Files that only the Worker's site has, by where they go. */
export const paidFiles = (): Map<string, string> => new Map([
  // iOS gives the end of a sign-in here to this app and no other.
  [".well-known/apple-app-site-association", JSON.stringify({ webcredentials: { apps: [APP] } })],
  // Cloudflare reads this and doesn't serve it. The Worker sets its own headers on the map's page.
  // There is no script-src: Cloudflare's bot check adds a script to each page.
  ["_headers", `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'

/.well-known/apple-app-site-association
  Content-Type: application/json
`],
]);
