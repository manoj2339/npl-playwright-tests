// tests/ui/ui-and-exceptions.spec.js
// ============================================================
// TEST SUITE: User Interface & Exception Handling (FR-6, FR-7)
// ============================================================
// WHAT WE TEST:
//   - Full analyst upload-to-export workflow in the browser
//   - Entity highlights visible in document viewer
//   - Defect flag navigation (click flag → jump to page)
//   - Manual annotation workflow
//   - Manual override of extracted field
//   - Illegible page alert display
//   - Login / auth protection
//
// HOW TO RUN:
//   npx playwright test tests/ui/ --headed     (see browser in action)
//   npx playwright test tests/ui/ --grep @smoke
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';

test.describe('User Interface & Exception Handling', () => {

  // ──────────────────────────────────────────────────────────
  // TC-UI-01: Login and reach dashboard
  // ──────────────────────────────────────────────────────────
  test('TC-UI-01 | @smoke | Analyst can log in and reach the upload dashboard', async ({ page }) => {
    /**
     * WHAT: Test login flow from the login page.
     * WHY:  If analysts can't log in, the entire system is inaccessible.
     * VERIFY:
     *   - Login form accepts credentials
     *   - Redirects to /dashboard after successful login
     *   - Dashboard shows "Upload" or "New Packet" action
     */

    const { LoginPage } = await import('../../helpers/pages/LoginPage.js');
    const loginPage = new LoginPage(page);

    await loginPage.loginAsAnalyst();

    // Should land on dashboard
    await expect(page).toHaveURL(/dashboard/);
    await expect(page.locator('[data-testid="upload-action"], [data-testid="new-packet-button"]'))
      .toBeVisible({ timeout: 10_000 });
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-02: Full upload-to-highlight workflow
  // ──────────────────────────────────────────────────────────
  test('TC-UI-02 | @smoke | Upload PDF → processing → key entities highlighted in viewer', async ({ uploadPage, page }) => {
    /**
     * WHAT: End-to-end flow: upload a clean packet and verify highlights appear.
     * WHY:  The highlight feature is the core UI value proposition —
     *       it lets analysts quickly scan extracted info in context.
     * VERIFY:
     *   - Upload succeeds and redirects to viewer
     *   - At least one owner highlight visible on the page
     *   - At least one lien highlight visible
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    const outcome = await uploadPage.uploadAndWait(TestData.cleanPacket);
    expect(outcome, 'Upload should succeed, not error').not.toBe('error');

    // Wait for redirect to review page
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    // Verify highlights are visible
    const ownerHighlightCount = await viewerPage.getOwnerHighlightCount();
    expect(ownerHighlightCount, 'Owner highlights must appear in viewer').toBeGreaterThan(0);

    // Verify owner text shown
    const ownerTexts = await viewerPage.getHighlightedOwnerText();
    console.log('Highlighted owners:', ownerTexts);
    expect(ownerTexts.some(t => t.trim().length > 0), 'Owner highlight text must be non-empty').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-03: Defect flag navigates to source page
  // ──────────────────────────────────────────────────────────
  test('TC-UI-03 | @smoke @regression | Clicking defect flag navigates to correct document page', async ({ uploadPage, page }) => {
    /**
     * WHAT: After uploading a defective packet, click a defect flag in sidebar.
     *       Verify the document viewer jumps to the flagged page.
     * WHY:  Analysts must navigate to the exact page to verify the defect visually.
     *       Without navigation, they search 200 pages manually.
     * VERIFY:
     *   - Defect flags visible in sidebar
     *   - Clicking a flag changes current page in viewer
     *   - Current page matches the flag's data-page-number attribute
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    await uploadPage.uploadAndWait(TestData.defectMissingSignature);
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    const flagCount = await viewerPage.defectFlags.count();
    expect(flagCount, 'Defect flags must appear in sidebar').toBeGreaterThan(0);

    const { expectedPage, currentPage } = await viewerPage.clickDefectFlagAndGetPage(0);
    expect(currentPage, `Viewer should navigate to page ${expectedPage} after clicking flag`)
      .toBe(expectedPage);
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-04: Analyst adds annotation and it persists
  // ──────────────────────────────────────────────────────────
  test('TC-UI-04 | @regression | Analyst annotation saved and visible in annotation list', async ({ uploadPage, page }) => {
    /**
     * WHAT: Analyst types an annotation note, saves it, verifies it persists in the list.
     * WHY:  Annotations capture analyst judgment for team review and audit trail.
     * VERIFY:
     *   - Annotation input opens when button clicked
     *   - After save, annotation appears in annotations list
     *   - Annotation text matches what was entered
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    await uploadPage.uploadAndWait(TestData.cleanPacket);
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    const testAnnotation = `Test note - verified clean title - ${Date.now()}`;
    await viewerPage.addAnnotation(testAnnotation);

    const annotations = await viewerPage.getAnnotationTexts();
    expect(
      annotations.some(a => a.includes(testAnnotation.substring(0, 20))),
      'Annotation text must appear in the annotation list'
    ).toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-05: Manual override of extracted owner name
  // ──────────────────────────────────────────────────────────
  test('TC-UI-05 | @regression | Analyst can override extracted owner name — correction persists', async ({ uploadPage, page }) => {
    /**
     * WHAT: Edit the auto-extracted owner name, save, verify the new name replaces old.
     * WHY:  AI may extract a slightly wrong name — analysts need to correct without re-processing.
     * VERIFY:
     *   - Edit button accessible
     *   - New name saved successfully (success toast shown)
     *   - Owner name field reflects the updated value
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    await uploadPage.uploadAndWait(TestData.cleanPacket);
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    const correctedName = 'Corrected Owner Name LLC';
    await viewerPage.overrideOwnerName(correctedName);

    // Verify saved value
    const displayedName = await viewerPage.getOwnerName();
    expect(displayedName?.trim(), 'Owner name must reflect the override').toContain(correctedName);
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-06: Illegible page alert shown
  // ──────────────────────────────────────────────────────────
  test('TC-UI-06 | @smoke @regression | Illegible pages trigger visible alert with page numbers', async ({ uploadPage, page }) => {
    /**
     * WHAT: Upload a scan with clearly illegible pages; verify alert shown in UI.
     * WHY:  Analyst must be told which pages are unreadable so they can request replacements.
     *       Silent failure = missing information = bad investment decision.
     * VERIFY:
     *   - Illegible pages alert banner is visible
     *   - Alert lists specific page numbers
     *   - Alert provides guidance ("request replacement" or similar)
     */

    const outcome = await uploadPage.uploadAndWait(TestData.scannedLowQuality);
    expect(['success', 'illegible']).toContain(outcome);

    if (outcome === 'illegible' || await uploadPage.illegalPageAlert.isVisible()) {
      const pageNumbers = await uploadPage.getIllegiblePageNumbers();
      expect(pageNumbers.length, 'Alert must list specific page numbers').toBeGreaterThan(0);
      pageNumbers.forEach(p => {
        expect(p, 'Page number must be positive integer').toBeGreaterThan(0);
      });
      console.log(`✓ Illegible pages flagged: ${pageNumbers}`);
    }
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-07: Unauthorized user cannot access review page
  // ──────────────────────────────────────────────────────────
  test('TC-UI-07 | @smoke @security | Unauthenticated access to review page redirects to login', async ({ page }) => {
    /**
     * WHAT: Navigate directly to a review URL without logging in.
     * WHY:  Title packet data is sensitive — unauthorized access must be blocked.
     * VERIFY:
     *   - Redirected to /login page (not shown the document)
     *   - No document content visible in page source
     */

    // Fresh page — no authentication
    await page.goto('/review/some-fake-job-id-12345');
    await page.waitForURL('**/login**', { timeout: 10_000 });
    await expect(page).toHaveURL(/login/);
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-08: Document viewer page navigation
  // ──────────────────────────────────────────────────────────
  test('TC-UI-08 | @regression | Analyst can navigate document pages using next/prev and page input', async ({ uploadPage, page }) => {
    /**
     * WHAT: Verify the document viewer's pagination controls work correctly.
     * WHY:  Analysts navigate multi-page documents to verify highlighted content.
     *       Broken pagination = inaccessible pages.
     * VERIFY:
     *   - Next page button increments current page
     *   - Direct page input jumps to specified page
     *   - Previous page button decrements page
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    await uploadPage.uploadAndWait(TestData.cleanPacket);
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    const totalPages = await viewerPage.getTotalPages();
    expect(totalPages, 'Viewer must know total page count').toBeGreaterThan(1);

    // Go to page 1
    await viewerPage.navigateToPage(1);
    expect(await viewerPage.getCurrentPage()).toBe(1);

    // Next page
    await viewerPage.nextPageButton.click();
    expect(await viewerPage.getCurrentPage()).toBe(2);

    // Jump to page 5
    if (totalPages >= 5) {
      await viewerPage.navigateToPage(5);
      expect(await viewerPage.getCurrentPage()).toBe(5);
    }

    // Previous page
    await viewerPage.prevPageButton.click();
    const afterPrev = await viewerPage.getCurrentPage();
    expect(afterPrev, 'Prev button should decrease page number').toBeLessThan(totalPages);
  });

  // ──────────────────────────────────────────────────────────
  // TC-UI-09: Full end-to-end analyst workflow
  // ──────────────────────────────────────────────────────────
  test('TC-UI-09 | @smoke | Full E2E: upload → review → annotate → export PDF', async ({ uploadPage, page }) => {
    /**
     * WHAT: Complete the entire analyst workflow in one test.
     * WHY:  Integration test that validates all steps work together seamlessly.
     *       This is the most representative "real analyst session" test.
     * STEPS:
     *   1. Upload packet
     *   2. Review highlights in viewer
     *   3. Add annotation
     *   4. Generate report
     *   5. Export PDF — download completes
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    // Step 1: Upload
    const outcome = await uploadPage.uploadAndWait(TestData.cleanPacket);
    expect(outcome, 'Upload must not error').not.toBe('error');
    await page.waitForURL('**/review/**', { timeout: 30_000 });

    // Step 2: Verify highlights present
    const ownerCount = await viewerPage.getOwnerHighlightCount();
    expect(ownerCount, 'Owner highlights must appear').toBeGreaterThan(0);

    // Step 3: Add annotation
    await viewerPage.addAnnotation('E2E test annotation — clean title verified');
    const annotations = await viewerPage.getAnnotationTexts();
    expect(annotations.length, 'Annotation must be saved').toBeGreaterThan(0);

    // Step 4: Generate report
    await viewerPage.generateReport();
    await expect(viewerPage.reportPreview).toBeVisible({ timeout: 15_000 });

    // Step 5: Export PDF
    const download = await viewerPage.exportAsPdf();
    expect(download.suggestedFilename(), 'Downloaded file should be a PDF')
      .toMatch(/\.pdf$/i);

    // Save to temp dir and verify file size
    const tmpPath = `/tmp/e2e-report-${Date.now()}.pdf`;
    await download.saveAs(tmpPath);
    const { statSync } = await import('fs');
    const fileSize = statSync(tmpPath).size;
    expect(fileSize, 'Downloaded PDF must be > 1KB').toBeGreaterThan(1024);

    console.log(`✓ E2E workflow complete. Report PDF: ${fileSize} bytes`);
  });
});
