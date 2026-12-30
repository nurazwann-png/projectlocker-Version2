import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js provides this marker module; in tests it's just empty.
      "server-only": fileURLToPath(new URL("./tests/empty.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Tests never use the real database: each API test mocks @/lib/prisma.
    env: { DATABASE_URL: "postgresql://test:test@localhost/test", AUTH_SECRET: "test-secret-test-secret-test-secret-123", NODE_ENV: "test" },
  },
});
