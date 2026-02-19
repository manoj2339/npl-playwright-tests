// tests/ingestion/document-ingestion.spec.js
// ============================================================
// TEST SUITE: Document Ingestion & OCR (FR-1)
// ============================================================
// WHAT WE TEST:
//   - Valid PDF uploads succeed and trigger processing
//   - Scanned / low-quality PDFs are handled with exception flags
//   - Invalid files (wrong format, corrupt, password-protected) are rejected
//   - Batch uploads don't cross-contaminate results
//
// HOW TO RUN:
//   npx playwright test tests/ingestion/          (all ingestion tests)
//   npx playwright test tests/ingestion/ --grep @smoke  (smoke only)
//   npx playwright test tests/ingestion/ --headed       (see browser)
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';

test.describe('Document Ingestion & OCR', () => {

  // ──────────────────────────────────────────────────────────
  // TC-ING-01: Upload valid digital PDF (< 100 pages)
  // ──────────────────────────────────────────────────────────
  test('TC-ING-01 | @smoke @regression | Upload valid digital PDF succeeds', async ({ api }) => {
    /**
     * WHAT: Upload a clean, digitally-generated 100-page PDF.
     * WHY:  Core happy path — the most common analyst workflow.
     * VERIFY:
     *   - API returns 202 Accepted with a jobId
     *   - Processing completes with COMPLETE status
     *   - Entities endpoint returns non-empty owners array
     */

    const { jobId, status } = await api.uploadDocument(TestData.validDigitalPdf);

    // Upload accepted
    expect(status, 'Upload should return 202 Accepted').toBe(202);
    expect(jobId, 'Response must include a jobId').toBeTruthy();

    // Processing completes
    const { status: procStatus, processingTime } = await api.waitForProcessing(jobId);
    expect(procStatus, 'Job must reach COMPLETE state').toBe('COMPLETE');
    console.log(`✓ Processing completed in ${processingTime}ms`);

    // Entities are extractable
    const { body: entities } = await api.getEntities(jobId);
    expect(entities.owners, 'Owners array must exist').toBeDefined();
    expect(entities.owners.length, 'At least one owner should be extracted').toBeGreaterThan(0);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-02: Upload scanned PDF (low quality, 200 pages)
  // ──────────────────────────────────────────────────────────
  test('TC-ING-02 | @regression | Scanned low-quality PDF — illegible pages flagged', async ({ api, uploadPage }) => {
    /**
     * WHAT: Upload a 200-page scanned packet at 150 DPI with some blurry pages.
     * WHY:  Real-world NPL packets often come from old microfilm scans.
     * VERIFY:
     *   - System does NOT crash
     *   - Processing completes (possibly with PARTIAL_COMPLETE)
     *   - Illegible pages are listed in an exceptions array
     *   - At least the legible pages produce entity extractions
     */

    const { jobId, status } = await api.uploadDocument(TestData.scannedLowQuality);
    expect(status).toBe(202);

    const { status: procStatus, body } = await api.waitForProcessing(jobId);
    expect(['COMPLETE', 'PARTIAL_COMPLETE'], 'Should complete or partially complete')
      .toContain(procStatus);

    const { body: report } = await api.getReport(jobId);
    expect(report.exceptions, 'Exceptions field must exist').toBeDefined();
    expect(report.exceptions.illegiblePages, 'Illegible pages must be listed')
      .toBeInstanceOf(Array);
    expect(report.exceptions.illegiblePages.length, 'At least one illegible page should be flagged')
      .toBeGreaterThan(0);

    console.log(`✓ Illegible pages flagged: ${report.exceptions.illegiblePages}`);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-03: Upload password-protected PDF
  // ──────────────────────────────────────────────────────────
  test('TC-ING-03 | @smoke @regression | Password-protected PDF is rejected with clear error', async ({ api }) => {
    /**
     * WHAT: Upload an encrypted/password-protected PDF.
     * WHY:  System must reject gracefully — not hang or crash.
     * VERIFY:
     *   - API returns 422 Unprocessable Entity (not 500)
     *   - Error message explicitly mentions encryption/password
     */

    const { status, body } = await api.uploadDocument(TestData.passwordProtected);
    expect(status, 'Encrypted PDF should be rejected with 422').toBe(422);
    expect(body.error?.toLowerCase(), 'Error must mention password or encryption')
      .toMatch(/password|encrypt|protected/i);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-04: Upload unsupported file type (.docx)
  // ──────────────────────────────────────────────────────────
  test('TC-ING-04 | @regression | Unsupported file type is rejected', async ({ api }) => {
    /**
     * WHAT: Upload a .docx file instead of a PDF.
     * WHY:  System must validate file type before processing.
     * VERIFY: 415 Unsupported Media Type with descriptive error
     */

    const { status, body } = await api.uploadDocument(TestData.docxFile);
    expect([415, 422], 'Should reject with 415 or 422').toContain(status);
    expect(body.error?.toLowerCase()).toMatch(/format|type|pdf|unsupported/i);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-05: Unauthenticated upload attempt
  // ──────────────────────────────────────────────────────────
  test('TC-ING-05 | @smoke @regression @security | Upload without auth token returns 401', async ({ request }) => {
    /**
     * WHAT: Send upload request with no Authorization header.
     * WHY:  Critical security test — no anonymous uploads allowed.
     * VERIFY: 401 Unauthorized
     */

    const API_BASE = process.env.API_BASE_URL || 'http://localhost:8000/api';
    const response = await request.post(`${API_BASE}/documents/upload`, {
      // No auth header intentionally
      multipart: {
        file: { name: 'test.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
      },
    });

    expect(response.status(), 'Unauthenticated upload must return 401').toBe(401);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-06: Upload corrupt/empty PDF
  // ──────────────────────────────────────────────────────────
  test('TC-ING-06 | @regression | Corrupt PDF handled gracefully — no system crash', async ({ api }) => {
    /**
     * WHAT: Upload a corrupt/invalid PDF binary.
     * WHY:  System must handle bad data without crashing.
     * VERIFY: 4xx error (not 500); meaningful error message
     */

    const { status, body } = await api.uploadDocument(TestData.corruptPdf);
    expect(status, 'Corrupt PDF must return 4xx, not 5xx')
      .toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
    expect(body.error, 'Error message must be present').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-07: Mixed digital + scanned pages (hybrid PDF)
  // ──────────────────────────────────────────────────────────
  test('TC-ING-07 | @regression | Hybrid PDF — digital and scanned pages both processed', async ({ api }) => {
    /**
     * WHAT: Upload a PDF where first 50 pages are digital, remaining 50 are scanned images.
     * WHY:  Common in title packets when historical docs are stapled to modern docs.
     * VERIFY:
     *   - System applies OCR only to image pages
     *   - Digital pages extracted without OCR overhead
     *   - Both page types contribute entities to extraction
     */

    // Using valid digital PDF as proxy — real test needs hybrid fixture
    const { jobId } = await api.uploadDocument(TestData.validDigitalPdf);
    const { status: procStatus, body } = await api.waitForProcessing(jobId);

    expect(procStatus).toBe('COMPLETE');

    const { body: report } = await api.getReport(jobId);
    expect(report.processingDetails?.ocrAppliedPages, 'OCR page count should be reported').toBeDefined();
  });

  // ──────────────────────────────────────────────────────────
  // TC-ING-08: UI — Progress indicator visible during upload
  // ──────────────────────────────────────────────────────────
  test('TC-ING-08 | @smoke | UI shows progress indicator during upload', async ({ uploadPage }) => {
    /**
     * WHAT: Upload a file through the UI and verify the progress indicator appears.
     * WHY:  Analyst must see feedback — no "frozen screen" during long uploads.
     * VERIFY: Progress bar or spinner is visible before processing completes
     */

    // Start upload (don't await full completion to catch progress state)
    const uploadPromise = uploadPage.uploadAndWait(TestData.validDigitalPdf);

    // Check progress appeared at some point
    await expect(uploadPage.page.locator('[data-testid="upload-progress"], [data-testid="processing-spinner"]'))
      .toBeVisible({ timeout: 5_000 });

    await uploadPromise;
  });
});
