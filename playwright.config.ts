import { defineConfig } from "@playwright/test";

/** Runs against the built site: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 2,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4322", launchOptions: { args: ["--enable-unsafe-swiftshader"] } },
  webServer: { command: "node tests/server.ts", url: "http://127.0.0.1:4322", reuseExistingServer: !process.env.CI },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "tablet", use: { viewport: { width: 768, height: 1024 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
});
