import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["{shared,tools,worker,web/src,mobile/src}/**/*.test.ts", "web/*.test.ts"] } });
