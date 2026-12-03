/**
 * Unit tests for the pure logic in src/lib and the widgets (`pnpm test`).
 * Any `tests/unit/**\/*.test.ts` file is picked up; JSON imports work as in Astro.
 * The browser tests in tests/e2e run under Playwright instead (`pnpm test:e2e`).
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// The `~/` alias from tsconfig.json, which Astro, tsx and Playwright read themselves.
	resolve: { alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) } },
	test: {
		include: ["tests/unit/**/*.test.ts"],
		environment: "node",
	},
});
