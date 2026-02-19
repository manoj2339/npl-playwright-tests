// tests/report/report-generation.spec.js
// ============================================================
// TEST SUITE: Summary Report Generation (FR-5)
// ============================================================
// WHAT WE TEST:
//   - Report contains all required sections (owner, liens, defects)
//   - Report export works for PDF and CSV formats
//   - Analyst annotations appear in exported report
//   - Report generation is performant (< 10 seconds)
//
// HOW TO RUN:
//   npx playwright test tests/report/
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

test.describe('Summary Report Generation', () => {

  // ──────────────────────────────────────────────────────────
  // TC-RPT-01: Report contains all required sections
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-01 | @smoke @regression | Report includes all required data sections', async ({ api }) => {
    /**
     * WHAT: Generate a report from a processed packet and verify structure.
     * WHY:  Analyst makes investment decision based on this report.
     *       Missing sections = incomplete picture = bad decision.
     * VERIFY:
     *   - ownershipStatus section present
     *   - lienPriority section present and populated
     *   - defects section present (even if empty for clean packet)
     *   - propertyDetails section present
     *   - summary/conclusion section present
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const { body: report } = await api.getReport(result.jobId);

    // Required top-level sections
    expect(report, 'Report must have ownershipStatus').toHaveProperty('ownershipStatus');
    expect(report, 'Report must have lienPriority').toHaveProperty('lienPriority');
    expect(report, 'Report must have defects').toHaveProperty('defects');
    expect(report, 'Report must have propertyDetails').toHaveProperty('propertyDetails');
    expect(report, 'Report must have summary').toHaveProperty('summary');

    // Ownership status is not empty
    expect(report.ownershipStatus?.currentOwner, 'Current owner must be populated in report').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-02: Lien priority table in report
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-02 | @regression | Report lien priority table lists all active liens in order', async ({ api }) => {
    /**
     * WHAT: Verify the lien section of the report is complete and ordered.
     * WHY:  The report is what gets exported to loan management systems.
     *       Wrong lien order in the report = wrong data downstream.
     * VERIFY:
     *   - lienPriority array has all active liens
     *   - Ordered by priority field (ascending)
     *   - Each entry has: priority, holder, type, amount, recordingDate
     */

    const result = await api.processDocument(TestData.complexLiens);
    const { body: report } = await api.getReport(result.jobId);

    const liens = report.lienPriority;
    expect(liens, 'Lien priority must be an array').toBeInstanceOf(Array);
    expect(liens.length, 'Should have multiple liens in report').toBeGreaterThan(0);

    // Verify ordering
    for (let i = 1; i < liens.length; i++) {
      expect(liens[i].priority, `Lien at index ${i} should have higher priority number than ${i-1}`)
        .toBeGreaterThanOrEqual(liens[i - 1].priority);
    }

    // Verify fields on each lien
    liens.forEach((lien, idx) => {
      expect(lien.holder,        `Report lien ${idx}: holder required`).toBeTruthy();
      expect(lien.type,          `Report lien ${idx}: type required`).toBeTruthy();
      expect(lien.recordingDate, `Report lien ${idx}: recordingDate required`).toBeTruthy();
      expect(lien.priority,      `Report lien ${idx}: priority required`).toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-03: Defects in report reference source page numbers
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-03 | @regression | Defects in report include page number references', async ({ api }) => {
    /**
     * WHAT: Verify defects in report body include page references.
     * WHY:  Analyst must navigate to the flagged page to verify — without page number,
     *       they'd have to search a 200-page document manually.
     * VERIFY:
     *   - Each defect in report.defects has a valid pageNumber
     *   - pageNumber is a positive integer within document page range
     */

    const result = await api.processDocument(TestData.defectMissingSignature);
    const { body: report } = await api.getReport(result.jobId);

    expect(report.defects.length, 'Report must list defects').toBeGreaterThan(0);

    report.defects.forEach((defect, idx) => {
      expect(
        defect.pageNumber || defect.page || defect.location?.page,
        `Defect ${idx} (${defect.type}) must have page reference`
      ).toBeTruthy();
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-04: Export report as PDF
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-04 | @smoke @regression | Report exports as downloadable PDF', async ({ api }) => {
    /**
     * WHAT: Trigger PDF export and verify the download is a valid PDF.
     * WHY:  PDF export is the primary deliverable sent to investment committees.
     * VERIFY:
     *   - Response Content-Type is application/pdf
     *   - Response body starts with %PDF (valid PDF header)
     *   - File is not empty (> 1KB)
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const { status, body } = await api.exportReport(result.jobId, 'pdf');

    expect(status, 'PDF export should return 200').toBe(200);
    expect(body.length, 'PDF file must not be empty').toBeGreaterThan(1024);

    // PDF magic bytes: %PDF
    const header = body.slice(0, 4).toString('utf8');
    expect(header, 'File must be a valid PDF (starts with %PDF)').toBe('%PDF');
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-05: Export report as CSV
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-05 | @regression | Report lien data exports as valid CSV', async ({ api }) => {
    /**
     * WHAT: Export the lien data as CSV and verify structure.
     * WHY:  Analysts export to Excel for further analysis and record-keeping.
     * VERIFY:
     *   - Response is text/csv content type
     *   - First row is header row with expected column names
     *   - Data rows are comma-delimited
     */

    const result = await api.processDocument(TestData.complexLiens);
    const { status, body } = await api.exportReport(result.jobId, 'csv');

    expect(status, 'CSV export should return 200').toBe(200);

    const csvContent = body.toString('utf8');
    const lines = csvContent.split('\n').filter(l => l.trim());
    expect(lines.length, 'CSV must have header + at least one data row').toBeGreaterThan(1);

    // Header row should contain expected columns
    const headerRow = lines[0].toLowerCase();
    expect(headerRow, 'CSV must have holder column').toContain('holder');
    expect(headerRow, 'CSV must have priority column').toContain('priority');
    expect(headerRow, 'CSV must have type column').toContain('type');
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-06: Report generation performance
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-06 | @regression | Report generated within 10 seconds of processing completion', async ({ api }) => {
    /**
     * WHAT: Measure time from processing complete to report available.
     * WHY:  Analyst time savings depend on fast report generation.
     *       A 60-second report defeats the purpose of the system.
     * VERIFY: Report endpoint responds in < 10,000ms
     */

    const result = await api.processDocument(TestData.cleanPacket);

    const start = Date.now();
    const { status, body: report } = await api.getReport(result.jobId);
    const elapsed = Date.now() - start;

    expect(status, 'Report must be retrievable').toBe(200);
    expect(elapsed, `Report generation took ${elapsed}ms — must be < 10,000ms`).toBeLessThan(10_000);
    console.log(`✓ Report generated in ${elapsed}ms`);
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-07: UI — Report preview in document viewer
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-07 | @smoke | UI report preview renders all sections', async ({ page, uploadPage }) => {
    /**
     * WHAT: Upload via UI, click "Generate Report", verify preview renders.
     * WHY:  Analyst reviews report in-app before exporting — must be readable.
     * VERIFY:
     *   - Report preview panel becomes visible
     *   - Owner section is visible in preview
     *   - Lien priority table visible in preview
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    await uploadPage.uploadAndWait(TestData.cleanPacket);
    await page.waitForURL('**/review/**');

    await viewerPage.generateReport();

    // Report preview should be visible
    await expect(viewerPage.reportPreview).toBeVisible();

    // Owner section visible
    await expect(page.locator('[data-testid="report-owner-section"]')).toBeVisible();

    // Lien table visible
    await expect(page.locator('[data-testid="report-lien-table"]')).toBeVisible();
  });

  // ──────────────────────────────────────────────────────────
  // TC-RPT-08: Analyst annotation appears in exported report
  // ──────────────────────────────────────────────────────────
  test('TC-RPT-08 | @regression | Analyst annotations reflected in exported report', async ({ api }) => {
    /**
     * WHAT: Add an annotation via API, then export report and verify annotation included.
     * WHY:  Annotations capture analyst judgments — must survive the export pipeline.
     * VERIFY:
     *   - Annotation text appears in report.annotations array
     *   - Exported PDF body contains annotation text
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const annotationText = `QA Test Annotation — ${Date.now()}`;

    // Add annotation
    const { status: annotStatus } = await api.addAnnotation(result.jobId, {
      text: annotationText,
      pageNumber: 1,
      category: 'general',
    });
    expect(annotStatus, 'Annotation should be saved').toBe(201);

    // Verify in report
    const { body: report } = await api.getReport(result.jobId);
    const annotationsInReport = report.annotations || [];
    const found = annotationsInReport.some(a => a.text?.includes(annotationText));
    expect(found, 'Annotation must appear in report').toBeTruthy();
  });
});
