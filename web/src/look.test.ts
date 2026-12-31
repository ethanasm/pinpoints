import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { BRAND, DARK, LIGHT, MARKS, MOTION, NIGHT, TYPE, type Colors } from "../../shared/look.ts";

const css = (file: string) => readFileSync(join(import.meta.dirname, file), "utf8");
/** The variables a rule sets, by name. */
function vars(text: string, rule: string): Record<string, string> {
  const start = text.indexOf(`${rule} {`);
  expect(start, rule).toBeGreaterThan(-1);
  return Object.fromEntries([...text.slice(start, text.indexOf("}", start)).matchAll(/--([\w-]+): (.+);/g)].map((m) => [m[1]!, m[2]!]));
}
const style = css("style.css");
const night = vars(style, ':root[data-theme="dark"]');

test("the styles have the shared colors", () => {
  expect(vars(style, ":root")).toMatchObject({ ...LIGHT, ...BRAND });
  expect(night).toMatchObject(DARK);
  // The plain pages have no script to say which it is, so they have the dark ones again.
  const page = css("page.css");
  expect(vars(page.slice(page.indexOf("prefers-color-scheme: dark")), ":root")).toEqual(night);
});

test("so are its type, its curve and the pins", () => {
  expect(vars(style, ":root")["slide"]).toBe(`cubic-bezier(${MOTION.curve.join(", ")})`);
  expect(style).toContain(`.title h1 { font-size: ${TYPE.title}px; }`);
  expect(style).toContain(`.phone .title h1 { font-size: ${TYPE.titlePhone}px; }`);
  const pins = css("hotels.css");
  const { pin, cluster } = MARKS;
  expect(pins).toMatch(new RegExp(`\\.pin \\.dot \\{[^}]*width: ${pin.size + 2 * pin.rim}px;[^}]*border: ${pin.rim}px solid #fff`));
  expect(pins).toMatch(new RegExp(`\\.pin\\.on:not\\(\\.many\\) \\.dot \\{ width: ${pin.open + 2 * pin.rim}px`));
  expect(pins).toMatch(new RegExp(`\\.pin\\.many \\.dot \\{ min-width: ${cluster.size}px; height: ${cluster.size}px; border: ${cluster.ring}px solid`));
  expect(pins).toContain(`min-width: ${cluster.wide}px`);
});

/** How far apart two colors are to the eye, by WCAG 2: text needs 4.5. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * blue!;
  };
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

test("text can be read on everything it is written on", () => {
  for (const [name, c] of Object.entries({ light: LIGHT, dark: DARK } satisfies Record<string, Colors>)) {
    for (const text of ["ink", "soft", "deep"] as const) for (const ground of ["panel", "tint", "hover"] as const) expect(contrast(c[text], c[ground]), `${name}: ${text} on ${ground}`).toBeGreaterThan(4.5);
    expect(contrast(c.on, c.deep), name).toBeGreaterThan(4.5);
    // The edge of something to press needs 3.
    expect(contrast(c.edge, c.panel), name).toBeGreaterThan(3);
  }
  for (const text of [NIGHT.ink, NIGHT.soft, NIGHT.faint]) for (const ground of [NIGHT.ground, NIGHT.bar]) expect(contrast(text, ground), `night: ${text}`).toBeGreaterThan(4.5);
});
