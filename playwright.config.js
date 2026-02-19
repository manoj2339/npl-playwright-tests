// playwright.config.js
// ============================================================
// PLAYWRIGHT CONFIGURATION — NPL Title Packet Review System
// ============================================================
// HOW TO USE:
//   - Set environment in .env file or CI env vars
//   - baseURL points to your QA deployment
//   - Adjust workers/timeout per environment capacity
// ============================================================

import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
dotenv.config();

export default defineConfig({
  // Root directory for test files
  testDir: './tests',

  // Run all tests in parallel (set to false if tests share state)
  fullyParallel: true,

  // Fail the build on CI if test.only is left in source
  forbidOnly: !!process.env.CI,

  // Retry failed tests: 2 times on CI, 0 locally
  retries: process.env.CI ? 2 : 0,

  // Use 4 parallel workers on CI, 2 locally
  workers: process.env.CI ? 4 : 2,

  // Global timeout per test (ms) — 200-page OCR can take ~120s
  timeout: 180_000,

  // Expect assertion timeout
  expect: { timeout: 15_000 },

  // Reporter: HTML + JSON for CI, list for local
  reporter: process.env.CI
    ? [['html', { outputFolder: 'playwright-report' }], ['json', { outputFile: 'results.json' }]]
    : [['list'], ['html', { open: 'on-failure' }]],

  // Shared settings for all projects
  use: {
    // Base URL of the QA deployment — override via .env
    baseURL: process.env.BASE_URL || 'http://localhost:3000',

    // API base URL (may differ from UI)
    extraHTTPHeaders: {
      'Accept': 'application/json',
      'Authorization': `Bearer ${process.env.API_TOKEN || 'test-token-dev'}`,
    },

    // Capture screenshot on failure
    screenshot: 'only-on-failure',

    // Capture video on first retry
    video: 'on-first-retry',

    // Capture trace on first retry for debugging
    trace: 'on-first-retry',

    // Navigation timeout
    navigationTimeout: 30_000,

    // Action timeout (clicks, fills)
    actionTimeout: 10_000,
  },

  // Test projects (browsers)
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Enable for cross-browser in full regression
    // { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    // { name: 'webkit', use: { ...devices['Desktop Safari'] } },

    // Mobile viewport smoke
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 5'] },
      grep: /@smoke/,
    },
  ],

  // Output directory for test artifacts (screenshots, videos, traces)
  outputDir: 'test-results/',
});
