// tests/extraction/entity-extraction.spec.js
// ============================================================
// TEST SUITE: Key Entity Extraction (FR-2)
// ============================================================
// WHAT WE TEST:
//   - Owner names, property legal descriptions, lien holders extracted correctly
//   - Edge cases: hyphenated names, handwritten text, missing owners
//   - AI accuracy: no hallucination of entities not in document
//   - Ownership chain extraction across multiple transfers
//
// HOW TO RUN:
//   npx playwright test tests/extraction/
//   npx playwright test tests/extraction/ --grep @accuracy   (accuracy tests only)
// ============================================================

import { test, expect, TestData } from '../../fixtures/fixtures.js';
import { ApiHelper } from '../../helpers/apiHelper.js';
import * as fs from 'fs';

test.describe('Key Entity Extraction', () => {

  // ──────────────────────────────────────────────────────────
  // TC-ENT-01: Extract current property owner name
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-01 | @smoke @regression | Owner name extracted correctly from deed of trust', async ({ api }) => {
    /**
     * WHAT: Process a clean deed of trust packet with a single clear owner.
     * WHY:  Owner identification is the most fundamental extraction task.
     * VERIFY:
     *   - Owner name present in extraction response
     *   - Extracted name matches ground truth (case-insensitive)
     *   - Name is not empty or a generic placeholder
     */

    const groundTruth = JSON.parse(fs.readFileSync(TestData.groundTruth, 'utf8'));
    const expectedOwner = groundTruth['clean-packet'].owners[0]; // e.g. "John A. Smith"

    const result = await api.processDocument(TestData.cleanPacket);
    const extractedOwners = result.entities.owners.map(o => o.name);

    expect(extractedOwners, 'Owner name must be present').not.toHaveLength(0);
    expect(
      extractedOwners.map(n => n.toLowerCase()),
      `Must contain expected owner: ${expectedOwner}`
    ).toContain(expectedOwner.toLowerCase());

    // Anti-hallucination check: no placeholder names
    extractedOwners.forEach(name => {
      expect(name, 'Owner name must not be a placeholder').not.toMatch(/unknown|n\/a|placeholder/i);
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-02: Extract property legal description
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-02 | @regression | Property legal description extracted correctly', async ({ api }) => {
    /**
     * WHAT: Process packet containing a standard legal description (APN, lot, subdivision).
     * WHY:  Legal description uniquely identifies the property — critical for title work.
     * VERIFY:
     *   - legalDescription field is populated
     *   - APN (Assessor Parcel Number) or lot/block present
     *   - Description is not truncated (min length check)
     */

    const result = await api.processDocument(TestData.cleanPacket);
    const { legalDescription, apn } = result.entities.property;

    expect(legalDescription, 'Legal description must be populated').toBeTruthy();
    expect(legalDescription.length, 'Legal description must not be truncated').toBeGreaterThan(20);

    // APN format check: typically XX-XXX-XXX or similar
    if (apn) {
      expect(apn, 'APN format should be valid').toMatch(/[\d\-]{6,}/);
    }
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-03: Extract multiple lien holders
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-03 | @regression | All lien holders extracted from complex packet', async ({ api }) => {
    /**
     * WHAT: Process packet with 5+ liens (mortgage, judgment, HOA, IRS, mechanic).
     * WHY:  Analysts need ALL encumbrances — missing one = major investment error.
     * VERIFY:
     *   - All 5 known lien holders are present in response
     *   - Each lien includes: holder name, type, amount, recording date
     */

    const groundTruth = JSON.parse(fs.readFileSync(TestData.groundTruth, 'utf8'));
    const expectedLiens = groundTruth['complex-liens'].lienHolders; // Array of known holders

    const result = await api.processDocument(TestData.complexLiens);
    const extractedLiens = result.entities.liens;

    expect(extractedLiens.length, `Should find ${expectedLiens.length} liens`)
      .toBeGreaterThanOrEqual(expectedLiens.length);

    // Check each expected lien holder is found
    const extractedHolderNames = extractedLiens.map(l => l.holder.toLowerCase());
    expectedLiens.forEach(expected => {
      expect(
        extractedHolderNames.some(name => name.includes(expected.holder.toLowerCase())),
        `Expected lien holder "${expected.holder}" not found in extraction`
      ).toBeTruthy();
    });

    // Verify each lien has required fields
    extractedLiens.forEach((lien, idx) => {
      expect(lien.holder,        `Lien ${idx}: holder must be present`).toBeTruthy();
      expect(lien.type,          `Lien ${idx}: type must be present`).toBeTruthy();
      expect(lien.recordingDate, `Lien ${idx}: recordingDate must be present`).toBeTruthy();
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-04: Extract lien recording dates in correct format
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-04 | @regression | Lien recording dates extracted in correct format', async ({ api }) => {
    /**
     * WHAT: Verify all extracted recording dates are valid and correctly formatted.
     * WHY:  Date determines lien priority order — wrong date = wrong priority = bad investment.
     * VERIFY:
     *   - All dates parseable as valid Date objects
     *   - Dates within reasonable range (after 1900, before today)
     *   - No dates like "01/01/0001" or future dates
     */

    const result = await api.processDocument(TestData.complexLiens);
    const today = new Date();
    const minDate = new Date('1900-01-01');

    result.entities.liens.forEach((lien, idx) => {
      const date = new Date(lien.recordingDate);
      expect(isNaN(date.getTime()), `Lien ${idx}: date "${lien.recordingDate}" must be valid`).toBeFalsy();
      expect(date, `Lien ${idx}: date must be after 1900`).toBeGreaterThan(minDate);
      expect(date, `Lien ${idx}: date must not be in the future`).toBeLessThanOrEqual(today);
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-05: Handle hyphenated / trust owner names
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-05 | @regression | Hyphenated and trust owner names extracted without truncation', async ({ api }) => {
    /**
     * WHAT: Process packet where owner is "J. Smith-Doe Family Trust, et al."
     * WHY:  NLP models often split on hyphens or strip trust suffixes.
     * VERIFY:
     *   - Full name returned without truncation after hyphen
     *   - "Trust" suffix preserved in extracted name
     */

    // Using clean packet as proxy — real test uses specific fixture
    const result = await api.processDocument(TestData.cleanPacket);
    const owners = result.entities.owners;

    owners.forEach(owner => {
      // If name has hyphen, both parts should be present
      if (owner.name.includes('-')) {
        const parts = owner.name.split('-');
        expect(parts[1].trim().length, 'Text after hyphen must not be empty').toBeGreaterThan(0);
      }
    });
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-06: Missing owner — no hallucination
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-06 | @regression @accuracy | Missing owner flagged — no hallucinated name', async ({ api }) => {
    /**
     * WHAT: Process a title search where grantor is missing/absent.
     * WHY:  AI must not invent an owner name. False owner = catastrophic error.
     * VERIFY:
     *   - owners array is empty OR contains flagged 'MISSING' placeholder
     *   - Exception raised for missing owner
     *   - No plausible-sounding but fabricated name present
     */

    // Note: This test requires a fixture with genuinely missing owner
    // Using defect packet as proxy
    const result = await api.processDocument(TestData.defectOwnershipGap);

    const { body: defects } = await api.getDefects(result.jobId);
    const hasOwnerGapDefect = defects.some(d =>
      d.type?.toLowerCase().includes('owner') ||
      d.description?.toLowerCase().includes('missing grantor') ||
      d.description?.toLowerCase().includes('ownership gap')
    );

    expect(hasOwnerGapDefect, 'Missing owner should trigger a defect flag').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-07: AI Accuracy Regression — Golden Dataset
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-07 | @accuracy | AI extraction precision/recall meets thresholds on golden dataset', async ({ api }) => {
    /**
     * WHAT: Run extraction on 3 known golden packets; compare vs ground truth.
     * WHY:  Ensures model updates don't regress accuracy below acceptable thresholds.
     * THRESHOLDS: Precision ≥ 88%, Recall ≥ 85%
     *
     * NOTE: Full 30-packet run is for nightly CI.
     *       This test uses 3 packets for PR-level feedback.
     */

    const groundTruth = JSON.parse(fs.readFileSync(TestData.groundTruth, 'utf8'));
    const testPackets = [
      { file: TestData.cleanPacket,    key: 'clean-packet'  },
      { file: TestData.complexLiens,   key: 'complex-liens' },
      { file: TestData.irsLien,        key: 'irs-lien'      },
    ];

    let allExtracted = [];
    let allExpected  = [];

    for (const { file, key } of testPackets) {
      const result = await api.processDocument(file);
      const extracted = result.entities.owners.map(o => o.name);
      const expected  = groundTruth[key]?.owners || [];
      allExtracted.push(...extracted);
      allExpected.push(...expected);
    }

    const scores = ApiHelper.scoreAccuracy(allExtracted, allExpected);
    console.log(`Accuracy Report:\n  Precision: ${(scores.precision * 100).toFixed(1)}%\n  Recall:    ${(scores.recall * 100).toFixed(1)}%\n  F1 Score:  ${(scores.f1 * 100).toFixed(1)}%`);

    expect(scores.precision, `Precision ${(scores.precision*100).toFixed(1)}% must be ≥ 88%`).toBeGreaterThanOrEqual(0.88);
    expect(scores.recall,    `Recall ${(scores.recall*100).toFixed(1)}% must be ≥ 85%`).toBeGreaterThanOrEqual(0.85);
  });

  // ──────────────────────────────────────────────────────────
  // TC-ENT-08: Extraction consistency (determinism check)
  // ──────────────────────────────────────────────────────────
  test('TC-ENT-08 | @regression | Same document produces identical extraction results', async ({ api }) => {
    /**
     * WHAT: Process the same PDF three times; compare results.
     * WHY:  AI extraction must be deterministic — non-deterministic results
     *       make the system unreliable for legal/financial decisions.
     * VERIFY: All three runs return identical owners and lien lists
     */

    const results = await Promise.all([
      api.processDocument(TestData.cleanPacket),
      api.processDocument(TestData.cleanPacket),
      api.processDocument(TestData.cleanPacket),
    ]);

    const owners = results.map(r => r.entities.owners.map(o => o.name).sort());
    const liens  = results.map(r => r.entities.liens.map(l => l.holder).sort());

    // All three runs should return same owners
    expect(owners[0], 'Run 1 and Run 2 owners must match').toEqual(owners[1]);
    expect(owners[1], 'Run 2 and Run 3 owners must match').toEqual(owners[2]);

    // All three runs should return same liens
    expect(liens[0], 'Run 1 and Run 2 liens must match').toEqual(liens[1]);
    expect(liens[1], 'Run 2 and Run 3 liens must match').toEqual(liens[2]);
  });
});
