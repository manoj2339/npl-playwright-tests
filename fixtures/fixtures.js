// fixtures/fixtures.js
// ============================================================
// PLAYWRIGHT FIXTURES — Shared setup for all test suites
// ============================================================
// HOW TO USE:
//   import { test, expect } from '../fixtures/fixtures.js';
//   test('my test', async ({ uploadPage, viewerPage, api }) => { ... });
//
// WHY FIXTURES?
//   - Each test gets a clean browser page + pre-logged-in state
//   - API helper is instantiated automatically
//   - Avoids copy-pasting setup code in every test file
// ============================================================

import { test as base, expect } from '@playwright/test';
import { UploadPage }          from './helpers/pages/UploadPage.js';
import { DocumentViewerPage }  from './helpers/pages/DocumentViewerPage.js';
import { LoginPage }           from './helpers/pages/LoginPage.js';
import { ApiHelper }           from './helpers/apiHelper.js';
import * as path from 'path';

// ── Test Data Paths (relative to project root) ───────────────
export const TestData = {
  validDigitalPdf:       path.resolve('./test-data/valid-digital-100pg.pdf'),
  scannedLowQuality:     path.resolve('./test-data/scanned-low-quality-200pg.pdf'),
  corruptPdf:            path.resolve('./test-data/corrupt.pdf'),
  passwordProtected:     path.resolve('./test-data/password-protected.pdf'),
  docxFile:              path.resolve('./test-data/not-a-pdf.docx'),
  cleanPacket:           path.resolve('./test-data/clean-no-defects.pdf'),
  defectMissingSignature:path.resolve('./test-data/defect-missing-signature.pdf'),
  defectIncompleteAssign:path.resolve('./test-data/defect-incomplete-assignment.pdf'),
  defectOwnershipGap:    path.resolve('./test-data/defect-ownership-gap.pdf'),
  defectUnresolvedLien:  path.resolve('./test-data/defect-unresolved-lien.pdf'),
  complexLiens:          path.resolve('./test-data/complex-liens-5plus.pdf'),
  irsLien:               path.resolve('./test-data/irs-federal-tax-lien.pdf'),
  hoaLien:               path.resolve('./test-data/hoa-assessment-lien.pdf'),
  releasedLien:          path.resolve('./test-data/released-lien.pdf'),
  multipleOwners:        path.resolve('./test-data/multiple-ownership-transfers.pdf'),
  handwrittenSections:   path.resolve('./test-data/handwritten-vintage-deed.pdf'),
  groundTruth:           path.resolve('./test-data/ground-truth.json'),
};

// ── Extend base test with custom fixtures ────────────────────
export const test = base.extend({

  // Auto-login before each test that uses these fixtures
  authenticatedPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await loginPage.loginAsAnalyst();
    await use(page);
  },

  uploadPage: async ({ authenticatedPage }, use) => {
    const uploadPage = new UploadPage(authenticatedPage);
    await uploadPage.navigate();
    await use(uploadPage);
  },

  viewerPage: async ({ authenticatedPage }, use) => {
    await use(new DocumentViewerPage(authenticatedPage));
  },

  api: async ({ request }, use) => {
    await use(new ApiHelper(request));
  },

  groundTruth: async ({}, use) => {
    const { readFileSync } = await import('fs');
    const data = JSON.parse(readFileSync(TestData.groundTruth, 'utf8'));
    await use(data);
  },
});

export { expect };
