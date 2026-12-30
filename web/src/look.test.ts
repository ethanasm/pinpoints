import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { BRAND, DARK, LIGHT, MARKS, MOTION, TYPE } from "../../shared/look.ts";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const css = read("./style.css");
/** The variables one rule sets. */
function vars(rule: string): Record<string, string> {
  const start = css.indexOf(`${rule} {`);
  expect(start, rule).toBeGreaterThan(-1);
  return Object.fromEntries([...css.slice(start, css.indexOf("}", start)).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!]));
}

test("the site's colours are the shared ones, by day and by night", () => {
  expect(vars(":root")).toMatchObject({ ...LIGHT, ...BRAND });
  expect(vars(':root[data-theme="dark"]')).toMatchObject(DARK);
});

test("so are its type, its curve and the pins", () => {
  expect(vars(":root")["slide"]).toBe(`cubic-bezier(${MOTION.curve.join(", ")})`);
  expect(css).toContain(`.title h1 { font-size: ${TYPE.title}px; }`);
  expect(css).toContain(`.phone .title h1 { font-size: ${TYPE.titlePhone}px; }`);
  const pins = read("./hotels.css");
  const { pin, cluster } = MARKS;
  expect(pins).toMatch(new RegExp(`\\.pin \\.dot \\{[^}]*width: ${pin.size + 2 * pin.rim}px;[^}]*border: ${pin.rim}px solid #fff`));
  expect(pins).toMatch(new RegExp(`\\.pin\\.on:not\\(\\.many\\) \\.dot \\{ width: ${pin.open + 2 * pin.rim}px`));
  expect(pins).toMatch(new RegExp(`\\.pin\\.many \\.dot \\{ min-width: ${cluster.size}px; height: ${cluster.size}px; border: ${cluster.ring}px solid`));
  expect(pins).toContain(`min-width: ${cluster.wide}px`);
});
