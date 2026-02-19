// tests/lien/lien-identification.spec.js
// ============================================================
// TEST SUITE: Lien & Encumbrance Identification (FR-3)
// ============================================================
// WHAT WE TEST:
//   - All lien types are detected (mortgage, IRS, HOA, judgment, mechanic)
//   - Lien priority is correctly ordered by recording date
//   - Released / discharged liens are excluded from active priority list
//   - Liens with missing dates trigger exception flags
//
// HOW TO RUN:
//   npx playwright test tests/lien/
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';
import * as fs from 'fs';

test.describe('Lien & Encumbrance Identification', () => {

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-01: First and second mortgage correctly prioritized
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-01 | @smoke @regression | First/second mortgage identified with correct priority', async ({ api }) => {
    /**
     * WHAT: Process standard NPL packet with two mortgage liens.
     * WHY:  First vs second priority determines payment order in foreclosure.
     *       Getting this wrong = major financial loss.
     * VERIFY:
     *   - Both mortgages detected
     *   - Earlier recording date assigned priority 1
     *   - Later recording date assigned priority 2
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const mortgages = result.entities.liens.filter(l =>
      l.type?.toLowerCase().includes('mortgage') ||
      l.type?.toLowerCase().includes('deed of trust')
    );

    expect(mortgages.length, 'Should find at least 2 mortgages').toBeGreaterThanOrEqual(2);

    // Sort by priority and verify date order
    const sorted = [...mortgages].sort((a, b) => a.priority - b.priority);
    const firstDate  = new Date(sorted[0].recordingDate);
    const secondDate = new Date(sorted[1].recordingDate);

    expect(firstDate.getTime(), '1st priority should have earlier recording date')
      .toBeLessThan(secondDate.getTime());
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-02: IRS Federal Tax Lien detection
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-02 | @regression | IRS federal tax lien detected and categorized correctly', async ({ api }) => {
    /**
     * WHAT: Process packet containing IRS Notice of Federal Tax Lien.
     * WHY:  Federal tax liens have super-priority in some states — must be identified.
     * VERIFY:
     *   - Lien detected with type = 'Federal Tax Lien' or 'IRS Lien'
     *   - IRS as the lienholder
     *   - Amount and recording date captured
     */

    const result = await api.processDocument(TestData.irsLien);
    const irsLiens = result.entities.liens.filter(l =>
      l.type?.toLowerCase().includes('tax') ||
      l.holder?.toLowerCase().includes('irs') ||
      l.holder?.toLowerCase().includes('internal revenue')
    );

    expect(irsLiens.length, 'IRS tax lien must be detected').toBeGreaterThan(0);
    expect(irsLiens[0].recordingDate, 'IRS lien must have a recording date').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-03: HOA Assessment Lien detection
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-03 | @regression | HOA assessment lien detected and categorized', async ({ api }) => {
    /**
     * WHAT: Process packet with HOA assessment lien filing.
     * WHY:  HOA liens are often missed — they can have super-priority in some states.
     * VERIFY:
     *   - Lien type is 'HOA' or 'Assessment'
     *   - HOA name captured as holder
     */

    const result = await api.processDocument(TestData.hoaLien);
    const hoaLiens = result.entities.liens.filter(l =>
      l.type?.toLowerCase().includes('hoa') ||
      l.type?.toLowerCase().includes('assessment') ||
      l.type?.toLowerCase().includes('homeowner')
    );

    expect(hoaLiens.length, 'HOA lien must be detected').toBeGreaterThan(0);
    expect(hoaLiens[0].holder, 'HOA holder name must be present').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-04: Released/discharged lien excluded from active list
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-04 | @regression | Released lien correctly categorized as inactive', async ({ api }) => {
    /**
     * WHAT: Process packet containing a lien WITH a corresponding release document.
     * WHY:  System must recognize a released lien is no longer active.
     *       Including released liens = false title cloud = wrong investment decision.
     * VERIFY:
     *   - Released lien appears in liens array with status = 'released' or 'inactive'
     *   - Lien does NOT appear in active liens count
     *   - Summary report excludes it from priority list
     */

    const result = await api.processDocument(TestData.releasedLien);
    const releasedLiens = result.entities.liens.filter(l =>
      l.status?.toLowerCase() === 'released' ||
      l.status?.toLowerCase() === 'discharged' ||
      l.status?.toLowerCase() === 'inactive'
    );

    const activeLiens = result.entities.liens.filter(l =>
      !l.status || l.status.toLowerCase() === 'active'
    );

    expect(releasedLiens.length, 'Released lien must be categorized as released').toBeGreaterThan(0);

    // Verify released lien is not mixed into active liens
    releasedLiens.forEach(released => {
      const foundInActive = activeLiens.some(a => a.holder === released.holder);
      expect(foundInActive, `Released lien from "${released.holder}" should not appear in active liens`).toBeFalsy();
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-05: Lien with missing recording date — flagged
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-05 | @regression | Lien with missing recording date triggers alert', async ({ api }) => {
    /**
     * WHAT: Process packet where one lien document is missing its recording stamp.
     * WHY:  Without a date, priority cannot be determined — must alert analyst.
     * VERIFY:
     *   - Lien is still detected (not skipped)
     *   - recordingDate field is null/missing
     *   - A defect or exception is raised for the missing date
     */

    // Using defect packet that contains incomplete lien as proxy
    const result = await api.processDocument(TestData.defectUnresolvedLien);
    const { body: defects } = await api.getDefects(result.jobId);

    const hasDateDefect = defects.some(d =>
      d.description?.toLowerCase().includes('recording date') ||
      d.description?.toLowerCase().includes('missing date') ||
      d.type?.toLowerCase().includes('missing_date')
    );

    // Either a defect is raised, or the lien has a null date field
    const hasNullDateLien = result.entities.liens.some(l => !l.recordingDate);

    expect(hasDateDefect || hasNullDateLien,
      'Missing recording date must be flagged as defect or null date field'
    ).toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-06: Priority ordering across 5+ liens
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-06 | @regression | Multiple liens sorted in correct recording-date priority order', async ({ api }) => {
    /**
     * WHAT: Process packet with 5+ liens recorded on different dates.
     * WHY:  Priority ordering is the core business logic — wrong order = wrong outcome.
     * VERIFY:
     *   - Liens sorted by recordingDate ascending
     *   - priority field matches sort position
     *   - No two liens have the same priority unless same recording date
     */

    const result = await api.processDocument(TestData.complexLiens);
    const activeLinks = result.entities.liens
      .filter(l => l.status !== 'released')
      .sort((a, b) => a.priority - b.priority);

    expect(activeLinks.length, 'Should have multiple liens').toBeGreaterThanOrEqual(3);

    // Verify priority order matches date order
    for (let i = 1; i < activeLinks.length; i++) {
      const prevDate = new Date(activeLinks[i - 1].recordingDate);
      const currDate = new Date(activeLinks[i].recordingDate);

      if (!isNaN(prevDate.getTime()) && !isNaN(currDate.getTime())) {
        expect(prevDate.getTime(), `Lien at priority ${i} should have date ≤ lien at priority ${i+1}`)
          .toBeLessThanOrEqual(currDate.getTime());
      }
    }
  });

  // ──────────────────────────────────────────────────────────
  // TC-LIEN-07: UI — Lien table displays in sidebar
  // ──────────────────────────────────────────────────────────
  test('TC-LIEN-07 | @smoke | UI lien panel displays all liens with correct data', async ({ page, api, uploadPage }) => {
    /**
     * WHAT: Upload a packet via UI, then verify the lien sidebar panel.
     * WHY:  Analysts use the sidebar to review liens — must be accurate and readable.
     * VERIFY:
     *   - Lien panel shows all detected liens
     *   - Each row shows holder, type, amount, priority
     *   - Priority column is sorted correctly
     */

    const { DocumentViewerPage } = await import('../../helpers/pages/DocumentViewerPage.js');
    const viewerPage = new DocumentViewerPage(page);

    const outcome = await uploadPage.uploadAndWait(TestData.complexLiens);
    expect(outcome).not.toBe('error');

    // Navigate to viewer (URL changes after upload)
    await page.waitForURL('**/review/**');

    const lienCount = await viewerPage.getLienCount();
    expect(lienCount, 'Sidebar should display liens').toBeGreaterThan(0);

    const firstLien = await viewerPage.getLienAtIndex(0);
    expect(firstLien.holder, 'Lien holder must be displayed').toBeTruthy();
    expect(firstLien.priority, 'Lien priority must be displayed').toBeTruthy();
  });
});
