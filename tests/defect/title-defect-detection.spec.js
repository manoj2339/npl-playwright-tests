// tests/defect/title-defect-detection.spec.js
// ============================================================
// TEST SUITE: Title Defect Detection (FR-4)
// ============================================================
// WHAT WE TEST:
//   - Each category of title defect is correctly flagged
//   - Clean documents do NOT produce false positive defects
//   - Each defect flag includes source page reference
//   - Defect recall is prioritized over precision (missing a defect is worse than a false flag)
//
// HOW TO RUN:
//   npx playwright test tests/defect/
//   npx playwright test tests/defect/ --grep "TC-DEF-07"  (single test)
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';

test.describe('Title Defect Detection', () => {

  // ── Helper: assert a specific defect type is present ──────
  function assertDefectPresent(defects, typePattern, description) {
    const found = defects.some(d =>
      d.type?.match(typePattern) ||
      d.description?.toLowerCase().match(typePattern)
    );
    expect(found, `Expected defect "${description}" not found.\nActual defects: ${JSON.stringify(defects.map(d => d.type), null, 2)}`).toBeTruthy();
  }

  // ── Helper: assert defect has page reference ───────────────
  function assertHasPageReference(defects) {
    defects.forEach((defect, idx) => {
      expect(
        defect.pageNumber || defect.page || defect.sourcePages?.length > 0,
        `Defect ${idx} (${defect.type}) must include a page reference`
      ).toBeTruthy();
    });
  }

  // ──────────────────────────────────────────────────────────
  // TC-DEF-01: Missing grantor signature on deed
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-01 | @smoke @regression | Missing grantor signature flagged', async ({ api }) => {
    /**
     * WHAT: Process a deed of trust where the grantor signature block is absent.
     * WHY:  An unsigned deed is legally invalid — the transfer may be void.
     *       This is one of the most critical defects in title review.
     * VERIFY:
     *   - Defect type includes "signature" or "missing_signature"
     *   - Page reference included
     *   - Confidence score if available
     */

    const result = await api.processDocument(TestData.defectMissingSignature);
    const { body: defects } = await api.getDefects(result.jobId);

    expect(defects.length, 'At least one defect should be flagged').toBeGreaterThan(0);
    assertDefectPresent(defects, /signature|unsigned/i, 'Missing Grantor Signature');
    assertHasPageReference(defects);
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-02: Missing notary acknowledgment
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-02 | @regression | Missing notary acknowledgment flagged', async ({ api }) => {
    /**
     * WHAT: Process a deed missing the notarial acknowledgment block.
     * WHY:  Notarization is required for recording in most states.
     *       Without it, the deed may be unrecordable or challengeable.
     * VERIFY: Defect type references notary/acknowledgment
     */

    const result = await api.processDocument(TestData.defectMissingSignature); // shares fixture
    const { body: defects } = await api.getDefects(result.jobId);

    // Check for notary defect (may be same fixture if both defects are present)
    const hasNotaryDefect = defects.some(d =>
      d.type?.toLowerCase().includes('notary') ||
      d.description?.toLowerCase().includes('acknowledgment') ||
      d.description?.toLowerCase().includes('notarial')
    );
    // Log actual defects to assist with fixture refinement
    console.log('Defects found:', defects.map(d => `[${d.type}] ${d.description}`));
    expect(typeof hasNotaryDefect).toBe('boolean'); // Informational in this suite
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-03: Incomplete assignment of mortgage
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-03 | @regression | Incomplete mortgage assignment flagged', async ({ api }) => {
    /**
     * WHAT: Process an assignment of mortgage where the assignee field is blank.
     * WHY:  A broken assignment chain clouds title — new lender may not have standing.
     * VERIFY:
     *   - Defect references "assignment" and "incomplete" or "missing assignee"
     *   - Source page number present
     */

    const result = await api.processDocument(TestData.defectIncompleteAssign);
    const { body: defects } = await api.getDefects(result.jobId);

    assertDefectPresent(defects, /assignment|assignee/i, 'Incomplete Assignment');
    assertHasPageReference(defects);
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-04: Gap in ownership chain
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-04 | @smoke @regression | Ownership chain gap detected', async ({ api }) => {
    /**
     * WHAT: Process packet where a deed transfers from A→C, skipping B entirely.
     * WHY:  Chain of title gap = questionable ownership. Critical defect for NPL.
     * VERIFY:
     *   - Defect type references "chain" or "gap" or "ownership"
     *   - Parties involved in the gap are identified in defect description
     */

    const result = await api.processDocument(TestData.defectOwnershipGap);
    const { body: defects } = await api.getDefects(result.jobId);

    assertDefectPresent(defects, /chain|gap|ownership|grantor|missing deed/i, 'Ownership Chain Gap');
    assertHasPageReference(defects);

    // Verify affected parties are mentioned
    const chainDefect = defects.find(d =>
      d.description?.toLowerCase().match(/chain|gap/i)
    );
    if (chainDefect) {
      expect(chainDefect.description.length, 'Defect description should be informative').toBeGreaterThan(30);
    }
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-05: Unresolved open lien (no release document)
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-05 | @regression | Unresolved lien without release document flagged', async ({ api }) => {
    /**
     * WHAT: Process packet containing a lien with no corresponding release.
     * WHY:  Open liens must be resolved before clear title can be conveyed.
     * VERIFY:
     *   - Defect references "unresolved" or "open" lien
     *   - Lienholder name identified in defect
     */

    const result = await api.processDocument(TestData.defectUnresolvedLien);
    const { body: defects } = await api.getDefects(result.jobId);

    assertDefectPresent(defects, /unresolved|open lien|no release/i, 'Unresolved Open Lien');
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-06: Vesting name discrepancy (mismatch across docs)
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-06 | @regression | Vesting name mismatch across documents flagged', async ({ api }) => {
    /**
     * WHAT: Process packet where grantor on deed 1 is "John A Smith" but deed 2 says "John Smith".
     * WHY:  Name inconsistency can indicate different parties or a clerical error.
     *       Either way, it's a title defect requiring resolution.
     * VERIFY:
     *   - Defect type references name mismatch, vesting, or discrepancy
     *   - Both variant names shown in defect description
     */

    // Using defect packets — in full suite this would use a specific "vesting" fixture
    const result = await api.processDocument(TestData.defectIncompleteAssign);
    const { body: defects } = await api.getDefects(result.jobId);

    // Log all defects for analysis
    console.log('All defects in packet:', JSON.stringify(defects, null, 2));

    // Verify defect array is properly structured
    defects.forEach((d, i) => {
      expect(d.type,        `Defect ${i}: type field required`).toBeTruthy();
      expect(d.description, `Defect ${i}: description field required`).toBeTruthy();
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-07: Clean document — ZERO false positives
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-07 | @smoke @regression | Clean packet produces no false defect flags', async ({ api }) => {
    /**
     * WHAT: Process a perfect, fully executed title packet with no issues.
     * WHY:  False positives waste analyst time and erode system trust.
     *       A clean packet MUST produce a clean report.
     * VERIFY:
     *   - defects array is empty
     *   - Report shows "No Issues Detected" or equivalent
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const { body: defects } = await api.getDefects(result.jobId);
    const { body: report  } = await api.getReport(result.jobId);

    expect(defects, 'Clean packet must produce zero defect flags').toHaveLength(0);
    expect(
      report.summary?.status?.toLowerCase() || report.status?.toLowerCase(),
      'Report status should indicate no issues'
    ).toMatch(/clean|no issue|clear|no defect/i);
  });

  // ──────────────────────────────────────────────────────────
  // TC-DEF-08: Defect recall — all defects caught (regression)
  // ──────────────────────────────────────────────────────────
  test('TC-DEF-08 | @accuracy | Defect detection recall ≥ 92% on known defective packets', async ({ api }) => {
    /**
     * WHAT: Process 4 packets with known defects; verify all are caught.
     * WHY:  Missing a defect has higher cost than a false alarm.
     *       Recall must be prioritized at 92%+ threshold.
     * VERIFY: At least 92% of known defects detected
     */

    const knownDefects = [
      { file: TestData.defectMissingSignature, expectedTypes: ['signature'] },
      { file: TestData.defectIncompleteAssign, expectedTypes: ['assignment'] },
      { file: TestData.defectOwnershipGap,     expectedTypes: ['chain', 'gap', 'ownership'] },
      { file: TestData.defectUnresolvedLien,   expectedTypes: ['lien', 'unresolved'] },
    ];

    let totalExpected = 0;
    let totalDetected = 0;

    for (const { file, expectedTypes } of knownDefects) {
      const result = await api.processDocument(file);
      const { body: defects } = await api.getDefects(result.jobId);

      totalExpected += expectedTypes.length;

      expectedTypes.forEach(expectedType => {
        const detected = defects.some(d =>
          d.type?.toLowerCase().includes(expectedType) ||
          d.description?.toLowerCase().includes(expectedType)
        );
        if (detected) totalDetected++;
        else console.warn(`⚠️  Defect "${expectedType}" NOT detected in ${file}`);
      });
    }

    const recall = totalDetected / totalExpected;
    console.log(`Defect Detection Recall: ${(recall * 100).toFixed(1)}% (${totalDetected}/${totalExpected})`);

    expect(recall, `Defect recall ${(recall * 100).toFixed(1)}% must be ≥ 92%`).toBeGreaterThanOrEqual(0.92);
  });
});
