import fs from "fs";
import { defineConfig, devices } from "@playwright/test";

const systemChromePaths = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];
const useSystemChrome = systemChromePaths.some((p) => fs.existsSync(p));

export default defineConfig({
  testDir: "./",
  fullyParallel: false,
  retries: 1,
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    ...(useSystemChrome ? { channel: "chrome" } : {}),
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], ...(useSystemChrome ? { channel: "chrome" } : {}), viewport: { width: 1440, height: 900 } } },
    { name: "laptop", testIgnore: /mizan-journeys\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(useSystemChrome ? { channel: "chrome" } : {}), viewport: { width: 1280, height: 800 } } },
    { name: "tablet", testIgnore: /mizan-journeys\.spec\.ts/, use: { ...devices["Desktop Chrome"], ...(useSystemChrome ? { channel: "chrome" } : {}), viewport: { width: 768, height: 1024 } } },
    { name: "mobile", testIgnore: /mizan-journeys\.spec\.ts/, use: { ...devices["Pixel 7"], ...(useSystemChrome ? { channel: "chrome" } : {}), viewport: { width: 390, height: 844 } } },
  ],
});
