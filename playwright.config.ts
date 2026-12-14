import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const channelValue = process.env.ACCOUNTIO_PLAYWRIGHT_CHANNEL;
const browserChannel = channelValue === "chrome" || channelValue === "msedge" ? channelValue : undefined;
const nextCommand = process.platform === "win32" ? "node_modules\\.bin\\next.cmd" : "node_modules/.bin/next";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], ...(browserChannel ? { channel: browserChannel } : {}) } }],
  webServer: {
    command: `${nextCommand} dev --port 3100 --hostname 127.0.0.1`,
    url: `${baseURL}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: "development",
      ACCOUNTIO_BACKEND_MODE: "demo",
      ENABLE_MOCK_DATA: "true",
      ENABLE_DEMO_ACCOUNTS: "true",
      ACCOUNTIO_DEMO_DATA_TEST: "true",
      ACCOUNTIO_DEMO_TEST_STORE_KEY: "playwright",
      DEV_DEMO_PASSWORD: "AccountioDev#2026!",
      NEXT_PUBLIC_APP_URL: baseURL,
    },
  },
});
