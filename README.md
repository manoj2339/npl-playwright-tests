# NPL Title Packet Review System — Playwright Test Automation Suite
## Comprehensive Execution Guide for QA Engineers

---

## Table of Contents
1. [Project Structure](#project-structure)
2. [Prerequisites](#prerequisites)
3. [Installation & Setup](#installation--setup)
4. [Environment Configuration](#environment-configuration)
5. [How to Execute Tests](#how-to-execute-tests)
6. [Test Suite Overview](#test-suite-overview)
7. [Understanding Test Tags](#understanding-test-tags)
8. [CI/CD Integration](#cicd-integration)
9. [Debugging Failed Tests](#debugging-failed-tests)
10. [Test Data Setup](#test-data-setup)
11. [Interpreting Results](#interpreting-results)
12. [Day 1 Execution Checklist](#day-1-execution-checklist)

---

## Project Structure

```
npl-playwright-tests/
├── playwright.config.js          ← Playwright global config (browsers, timeouts, reporters)
├── package.json                  ← Dependencies and npm scripts
├── .env.example                  ← Environment variable template (copy to .env)
│
├── fixtures/
│   └── fixtures.js               ← Shared test setup: login, page objects, API helper
│
├── helpers/
│   ├── apiHelper.js              ← REST API wrapper (upload, poll, extract, export)
│   └── pages/
│       ├── LoginPage.js          ← Page Object: Login screen
│       ├── UploadPage.js         ← Page Object: Document upload screen
│       └── DocumentViewerPage.js ← Page Object: Review/viewer screen
│
├── tests/
│   ├── api/
│   │   └── api-smoke.spec.js     ← API endpoint smoke tests (Day 1 gate)
│   ├── ingestion/
│   │   └── document-ingestion.spec.js
│   ├── extraction/
│   │   └── entity-extraction.spec.js
│   ├── lien/
│   │   └── lien-identification.spec.js
│   ├── defect/
│   │   └── title-defect-detection.spec.js
│   ├── report/
│   │   └── report-generation.spec.js
│   └── ui/
│       └── ui-and-exceptions.spec.js
│
└── test-data/
    ├── ground-truth.json          ← Expected outputs for AI accuracy tests
    └── *.pdf                      ← Test PDF fixtures (see Test Data Setup)
```

---

## Prerequisites

| Requirement | Version | Notes |
|-------------|---------|-------|
| Node.js | ≥ 18.x | `node --version` to check |
| npm | ≥ 9.x | Comes with Node |
| Application deployed | — | QA environment must be running |
| API accessible | — | `API_BASE_URL` reachable from test runner |
| Test PDFs available | — | See Test Data Setup section |

---

## Installation & Setup

### Step 1: Clone and install

```bash
git clone https://your-repo.com/npl-playwright-tests.git
cd npl-playwright-tests

# Install all dependencies (Playwright + helpers)
npm install

# Install Playwright browsers (one-time setup)
npx playwright install chromium
# For full cross-browser: npx playwright install
```

### Step 2: Configure environment

```bash
# Copy the template
cp .env.example .env

# Open and fill in your values
nano .env   # or use your editor
```

**Minimum required values:**
```
BASE_URL=http://your-qa-env.company.com
API_BASE_URL=http://your-qa-env.company.com/api
API_TOKEN=your-actual-test-jwt-token
TEST_ANALYST_EMAIL=your-test-analyst@company.com
TEST_ANALYST_PASSWORD=your-test-password
```

### Step 3: Verify setup

```bash
# Confirm Playwright can reach the application
npx playwright test tests/api/api-smoke.spec.js --grep "SMOKE-API-00" --headed
```
If you see a green check for the health endpoint, setup is complete.

---

## Environment Configuration

### Where to set environment variables

| Method | When to use |
|--------|-------------|
| `.env` file | Local development |
| CI/CD secrets (GitHub Actions / Azure DevOps) | Pipeline runs |
| Export in terminal | Quick overrides: `export BASE_URL=http://...` |

### Key variables explained

| Variable | Purpose | Example |
|----------|---------|---------|
| `BASE_URL` | UI application URL | `http://qa.npl.company.com` |
| `API_BASE_URL` | REST API base path | `http://qa.npl.company.com/api` |
| `API_TOKEN` | JWT auth token for CI service account | `eyJhbGci...` |
| `TEST_ANALYST_EMAIL` | Login credentials for UI tests | `analyst@testenv.com` |
| `TEST_ANALYST_PASSWORD` | Login password | `TestPass123!` |
| `KNOWN_JOB_ID` | Pre-processed job ID for GET endpoint smoke tests | `job-abc-123` |
| `CI` | Set to `true` in CI pipeline | Enables retries and HTML reporting |

---

## How to Execute Tests

### Run all tests

```bash
npm test
# equivalent to: npx playwright test
```

### Run by tag (most common for CI)

```bash
# Smoke tests only — fast gate (< 5 min target)
npm run test:smoke
# or: npx playwright test --grep @smoke

# Full regression
npm run test:regression
# or: npx playwright test --grep @regression

# API tests only
npm run test:api

# UI tests only
npm run test:ui

# Security-tagged tests
npx playwright test --grep @security

# AI accuracy tests
npx playwright test --grep @accuracy
```

### Run by folder (feature area)

```bash
# All ingestion tests
npm run test:ingestion

# All entity extraction tests
npm run test:extraction

# All lien identification tests
npm run test:lien

# All defect detection tests
npm run test:defect

# All report generation tests
npm run test:report
```

### Run a single test by name

```bash
# Using test title pattern
npx playwright test --grep "TC-DEF-07"

# Using test ID (exact match)
npx playwright test --grep "TC-ING-01"
```

### Run with browser visible (debugging)

```bash
# See the browser in real-time
npx playwright test --headed

# Step through test actions one at a time (pause on each step)
npx playwright test --debug

# Open interactive test explorer UI
npx playwright test --ui
```

### Run on specific browser

```bash
npx playwright test --project=chromium
npx playwright test --project=firefox
npx playwright test --project=webkit
```

### Run with specific number of workers (parallelism)

```bash
# Run sequentially (useful when tests share state)
npx playwright test --workers=1

# Run with 4 parallel workers (CI speed)
npx playwright test --workers=4
```

---

## Test Suite Overview

| Suite | File | Test Count | Tags | Purpose |
|-------|------|-----------|------|---------|
| API Smoke | `tests/api/api-smoke.spec.js` | 11 | @smoke @security | All REST endpoints; Day 1 CI gate |
| Document Ingestion | `tests/ingestion/document-ingestion.spec.js` | 8 | @smoke @regression | Upload, OCR, file validation |
| Entity Extraction | `tests/extraction/entity-extraction.spec.js` | 8 | @smoke @regression @accuracy | Owner, lien, property extraction |
| Lien Identification | `tests/lien/lien-identification.spec.js` | 7 | @smoke @regression | Lien types, priority, release detection |
| Defect Detection | `tests/defect/title-defect-detection.spec.js` | 8 | @smoke @regression @accuracy | All defect categories, recall test |
| Report Generation | `tests/report/report-generation.spec.js` | 8 | @smoke @regression | Report structure, export, performance |
| UI & Exceptions | `tests/ui/ui-and-exceptions.spec.js` | 9 | @smoke @security | Browser workflow, E2E, auth |

---

## Understanding Test Tags

Each test is tagged in its title string. Tags control which tests run in which CI stage:

| Tag | Purpose | When to run |
|-----|---------|-------------|
| `@smoke` | Critical happy path, fast (< 5 min total) | Every PR merge, every deployment |
| `@regression` | Full feature coverage | Nightly, pre-release |
| `@accuracy` | AI precision/recall assertions | Per model version release |
| `@security` | Auth enforcement, data isolation | Nightly, pre-release |
| `@api` | API-only (no browser) | Fast feedback during dev |
| `@ui` | Browser-based tests | After API passes |

**Example — running just smoke and security for a hotfix validation:**
```bash
npx playwright test --grep "@smoke|@security"
```

---

## CI/CD Integration

### GitHub Actions pipeline

```yaml
# .github/workflows/qa-automation.yml
name: QA Automation

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 2 * * *'  # Nightly at 2 AM UTC

jobs:
  smoke:
    name: Smoke Tests (PR Gate)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --grep @smoke --workers=4
        env:
          BASE_URL: ${{ secrets.QA_BASE_URL }}
          API_BASE_URL: ${{ secrets.QA_API_BASE_URL }}
          API_TOKEN: ${{ secrets.QA_API_TOKEN }}
          TEST_ANALYST_EMAIL: ${{ secrets.TEST_ANALYST_EMAIL }}
          TEST_ANALYST_PASSWORD: ${{ secrets.TEST_ANALYST_PASSWORD }}
          CI: true
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: smoke-report
          path: playwright-report/

  regression:
    name: Full Regression (Nightly)
    runs-on: ubuntu-latest
    if: github.event_name == 'schedule'
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npx playwright test --workers=4
        env:
          BASE_URL: ${{ secrets.QA_BASE_URL }}
          API_BASE_URL: ${{ secrets.QA_API_BASE_URL }}
          API_TOKEN: ${{ secrets.QA_API_TOKEN }}
          TEST_ANALYST_EMAIL: ${{ secrets.TEST_ANALYST_EMAIL }}
          TEST_ANALYST_PASSWORD: ${{ secrets.TEST_ANALYST_PASSWORD }}
          CI: true
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: regression-report
          path: playwright-report/
```

### Azure DevOps pipeline

```yaml
# azure-pipelines.yml
trigger:
  branches:
    include: [main]

pool:
  vmImage: 'ubuntu-latest'

steps:
- task: NodeTool@0
  inputs:
    versionSpec: '20.x'

- script: npm ci
  displayName: 'Install dependencies'

- script: npx playwright install --with-deps chromium
  displayName: 'Install browsers'

- script: npx playwright test --grep @smoke --workers=4 --reporter=junit
  displayName: 'Run Smoke Tests'
  env:
    BASE_URL: $(QA_BASE_URL)
    API_BASE_URL: $(QA_API_BASE_URL)
    API_TOKEN: $(QA_API_TOKEN)
    TEST_ANALYST_EMAIL: $(TEST_ANALYST_EMAIL)
    TEST_ANALYST_PASSWORD: $(TEST_ANALYST_PASSWORD)
    CI: true

- task: PublishTestResults@2
  inputs:
    testResultsFormat: 'JUnit'
    testResultsFiles: 'results.xml'
  condition: always()

- task: PublishPipelineArtifact@1
  inputs:
    targetPath: 'playwright-report'
    artifact: 'PlaywrightReport'
  condition: always()
```

---

## Debugging Failed Tests

### Step 1: View the HTML report

```bash
# After a test run, open the interactive report
npx playwright show-report

# Report shows: screenshot at failure, video replay, trace viewer link
```

### Step 2: Open the trace viewer

The trace file (saved in `test-results/`) is the most powerful debugging tool.

```bash
npx playwright show-trace test-results/path-to-trace.zip
```

The trace shows every network request, DOM state, console log, and screenshot at each test step.

### Step 3: Re-run a failed test in headed mode

```bash
# Replace with the failing test's grep pattern
npx playwright test --grep "TC-DEF-03" --headed --debug
```

`--debug` pauses execution at each Playwright action so you can inspect the page.

### Step 4: Check network requests

In headed mode, open DevTools (F12) and watch the Network tab during test execution to see API responses in real time.

### Step 5: Common failure causes and fixes

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| `401 Unauthorized` on all API tests | `API_TOKEN` expired or wrong | Regenerate token in .env |
| `net::ERR_CONNECTION_REFUSED` | QA environment down | Verify `BASE_URL` is reachable |
| `Timeout waiting for selector` | Wrong selector / UI changed | Update selector in Page Object file |
| `Expected 202, received 500` | API bug / service crash | Check application logs |
| Accuracy test fails (low recall) | Model regression | Flag to ML team; do NOT hotfix selectors |
| `Cannot find test-data/*.pdf` | Missing test fixtures | See Test Data Setup section |

---

## Test Data Setup

### Required PDF fixtures

Place these files in the `test-data/` directory before running tests:

| Filename | Description | Source |
|----------|-------------|--------|
| `valid-digital-100pg.pdf` | Clean digital PDF, ~100 pages | QA team / legal |
| `scanned-low-quality-200pg.pdf` | 200-page scanned at 150 DPI | Scan simulator |
| `corrupt.pdf` | Intentionally corrupt binary | `echo "corrupt" > corrupt.pdf` |
| `password-protected.pdf` | Encrypted PDF | Create with LibreOffice or qpdf |
| `not-a-pdf.docx` | Word document (wrong format) | Any .docx file |
| `clean-no-defects.pdf` | Properly executed title packet | Legal team |
| `defect-missing-signature.pdf` | Deed missing grantor signature | Legal team annotation |
| `defect-incomplete-assignment.pdf` | Assignment with blank assignee | Legal team annotation |
| `defect-ownership-gap.pdf` | Chain of title gap | Legal team annotation |
| `defect-unresolved-lien.pdf` | Open lien, no release | Legal team annotation |
| `complex-liens-5plus.pdf` | 5+ liens of different types | Legal team |
| `irs-federal-tax-lien.pdf` | Packet with IRS lien | Legal team |
| `hoa-assessment-lien.pdf` | HOA lien document | Legal team |
| `released-lien.pdf` | Lien + corresponding release | Legal team |

### Ground truth validation

After obtaining test PDFs, update `test-data/ground-truth.json` with:
- Exact owner names as they appear in each packet
- All lien holders, types, amounts, recording dates
- All known defects with page numbers

**This file must be reviewed and signed off by the legal/title SME before accuracy tests are run.**

---

## Interpreting Results

### HTML Report sections

- **Passed (green)**: Assertion met; feature working correctly
- **Failed (red)**: Assertion not met; potential defect — create Jira ticket
- **Skipped (gray)**: Test marked as skip; investigate if unintentional
- **Flaky (yellow)**: Passed after retry — investigate for environment instability

### Key metrics to review after each run

1. **Smoke pass rate**: Must be 100% before deployment proceeds
2. **Accuracy metrics in console logs**: Look for precision/recall output in `@accuracy` tests
3. **Test duration**: Flag any test that took > 3 minutes (may indicate performance regression)
4. **Retry count**: High retries indicate environment instability, not code bugs

### Escalation thresholds

| Situation | Action |
|-----------|--------|
| Any @smoke test fails | Block deployment; create P1 Jira ticket immediately |
| Defect recall < 92% | Escalate to ML team; do not release model update |
| > 3 tests flaky in one run | Investigate environment; do not mark as flaky and ignore |
| Report export returns 500 | P2 ticket; verify cloud storage connectivity |

---

## Day 1 Execution Checklist

Before executing the Day 1 automation suite, verify each item:

- [ ] Node.js ≥ 18 installed on runner
- [ ] `npm install` completed without errors
- [ ] `npx playwright install chromium` completed
- [ ] `.env` file configured with real QA environment values
- [ ] QA environment is deployed and `/health` returns 200
- [ ] Test analyst user account exists and credentials are correct
- [ ] API token is valid and not expired (test: `curl -H "Authorization: Bearer $API_TOKEN" $API_BASE_URL/health`)
- [ ] All test PDF fixtures are present in `test-data/`
- [ ] `ground-truth.json` has been reviewed and approved by SME
- [ ] `KNOWN_JOB_ID` is set to a valid pre-processed job in QA environment (for GET smoke tests)
- [ ] Run: `npx playwright test tests/api/api-smoke.spec.js --grep "SMOKE-API-00"` — verify green

**If all boxes checked, execute full Day 1 smoke suite:**

```bash
npm run test:smoke
```

**Expected outcome: All @smoke tests pass. Total runtime < 5 minutes.**
