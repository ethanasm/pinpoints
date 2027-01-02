import { defineConfig } from "vitest/config";

export default defineConfig({
  // The tests are of the site people have, without the new look (tools/site/next.ts).
  define: { __NEXT__: "false", __SAVED__: "false", __TRACK__: "false" },
  test: {
    include: ["{shared,tools,worker,web/src,mobile/src}/**/*.test.ts", "web/*.test.ts"],
    // Written in Flow, which can't be read here. The tests that meet it put their own in its place.
    server: { deps: { external: [/\/node_modules\/react-native\//] } },
  },
});
