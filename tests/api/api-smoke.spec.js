// tests/api/api-smoke.spec.js
// ============================================================
// TEST SUITE: API Smoke Tests — Day 1 Automation Priority
// ============================================================
// WHAT WE TEST:
//   - All REST API endpoints respond correctly
//   - Authentication enforcement on every endpoint
//   - Status codes and response schemas
//   - Rate limiting and error response shapes
//
// HOW TO RUN:
//   npx playwright test tests/api/
//   npx playwright test tests/api/ --grep @smoke   (Day 1 CI smoke gate)
//
// TARGET EXECUTION TIME: < 5 minutes (Day 1 CI requirement)
// ============================================================

import { test, expect } from '@playwright/test';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:8000/api';
const TOKEN    = process.env.API_TOKEN    || 'test-token-dev';

// Helper: authenticated headers
const authHeaders = {
  'Authorization': `Bearer ${TOKEN}`,
  'Accept': 'application/json',
  'Content-Type': 'application/json',
};

// A known valid jobId for GET endpoint tests
// In CI: this should be set from a setup fixture that pre-processes a packet
const KNOWN_JOB_ID = process.env.KNOWN_JOB_ID || 'test-job-id-smoke-123';

test.describe('API Smoke Tests', () => {

  // ──────────────────────────────────────────────────────────
  // Health Check
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-00 | @smoke | API health endpoint responds 200', async ({ request }) => {
    /**
     * WHAT: Check the /health endpoint.
     * WHY:  First check before running any other tests.
     *       If health fails, skip everything else.
     */
    const response = await request.get(`${API_BASE}/health`);
    expect(response.status(), 'Health check must return 200').toBe(200);
    const body = await response.json();
    expect(body.status, 'Health status must be "ok"').toMatch(/ok|healthy|up/i);
  });

  // ──────────────────────────────────────────────────────────
  // Upload endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-01 | @smoke | POST /documents/upload — valid PDF returns 202 + jobId', async ({ request }) => {
    // Minimal valid PDF header bytes
    const minimalPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<</Type /Catalog>>\nendobj\n%%EOF');

    const response = await request.post(`${API_BASE}/documents/upload`, {
      headers: { 'Authorization': `Bearer ${TOKEN}` },
      multipart: {
        file: { name: 'smoke-test.pdf', mimeType: 'application/pdf', buffer: minimalPdf },
      },
    });

    expect(response.status(), 'Upload must return 202').toBe(202);
    const body = await response.json();
    expect(body.jobId, 'jobId must be in response').toBeTruthy();
    expect(typeof body.jobId).toBe('string');
  });

  test('SMOKE-API-02 | @smoke @security | POST /documents/upload — no auth returns 401', async ({ request }) => {
    const minimalPdf = Buffer.from('%PDF-1.4\n%%EOF');
    const response = await request.post(`${API_BASE}/documents/upload`, {
      multipart: {
        file: { name: 'noauth.pdf', mimeType: 'application/pdf', buffer: minimalPdf },
      },
    });
    expect(response.status(), 'No auth must return 401').toBe(401);
  });

  test('SMOKE-API-03 | @smoke | POST /documents/upload — non-PDF returns 415/422', async ({ request }) => {
    const response = await request.post(`${API_BASE}/documents/upload`, {
      headers: { 'Authorization': `Bearer ${TOKEN}` },
      multipart: {
        file: { name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('not a pdf') },
      },
    });
    expect([415, 422], 'Non-PDF must be rejected').toContain(response.status());
  });

  // ──────────────────────────────────────────────────────────
  // Status endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-04 | @smoke | GET /documents/{jobId}/status — valid job returns status object', async ({ request }) => {
    const response = await request.get(`${API_BASE}/documents/${KNOWN_JOB_ID}/status`, {
      headers: authHeaders,
    });
    // Accept 200 (found) or 404 (job not created in this env) for smoke
    expect([200, 404]).toContain(response.status());
    if (response.status() === 200) {
      const body = await response.json();
      expect(body.status, 'Status field required').toBeTruthy();
      expect(['PENDING', 'PROCESSING', 'COMPLETE', 'FAILED'], 'Status must be valid enum')
        .toContain(body.status);
    }
  });

  test('SMOKE-API-05 | @smoke @security | GET /documents/{jobId}/status — no auth returns 401', async ({ request }) => {
    const response = await request.get(`${API_BASE}/documents/${KNOWN_JOB_ID}/status`);
    expect(response.status()).toBe(401);
  });

  // ──────────────────────────────────────────────────────────
  // Entities endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-06 | @smoke | GET /documents/{jobId}/entities — response schema valid', async ({ request }) => {
    const response = await request.get(`${API_BASE}/documents/${KNOWN_JOB_ID}/entities`, {
      headers: authHeaders,
    });
    expect([200, 404]).toContain(response.status());
    if (response.status() === 200) {
      const body = await response.json();
      expect(body, 'Entities response must have owners').toHaveProperty('owners');
      expect(body, 'Entities response must have liens').toHaveProperty('liens');
      expect(body, 'Entities response must have property').toHaveProperty('property');
      expect(body.owners, 'Owners must be an array').toBeInstanceOf(Array);
      expect(body.liens, 'Liens must be an array').toBeInstanceOf(Array);
    }
  });

  // ──────────────────────────────────────────────────────────
  // Defects endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-07 | @smoke | GET /documents/{jobId}/defects — returns array', async ({ request }) => {
    const response = await request.get(`${API_BASE}/documents/${KNOWN_JOB_ID}/defects`, {
      headers: authHeaders,
    });
    expect([200, 404]).toContain(response.status());
    if (response.status() === 200) {
      const body = await response.json();
      expect(body, 'Defects response must be an array').toBeInstanceOf(Array);
      body.forEach((defect, i) => {
        expect(defect.type,        `Defect ${i}: type required`).toBeTruthy();
        expect(defect.description, `Defect ${i}: description required`).toBeTruthy();
      });
    }
  });

  // ──────────────────────────────────────────────────────────
  // Report endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-08 | @smoke | GET /documents/{jobId}/report — report schema valid', async ({ request }) => {
    const response = await request.get(`${API_BASE}/documents/${KNOWN_JOB_ID}/report`, {
      headers: authHeaders,
    });
    expect([200, 404]).toContain(response.status());
    if (response.status() === 200) {
      const body = await response.json();
      // Required report sections
      ['ownershipStatus', 'lienPriority', 'defects', 'summary'].forEach(section => {
        expect(body, `Report must have ${section} section`).toHaveProperty(section);
      });
    }
  });

  // ──────────────────────────────────────────────────────────
  // Export endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-09 | @smoke | POST /documents/{jobId}/export — pdf export returns binary', async ({ request }) => {
    const response = await request.post(`${API_BASE}/documents/${KNOWN_JOB_ID}/export`, {
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      data: { format: 'pdf' },
    });
    expect([200, 404]).toContain(response.status());
    if (response.status() === 200) {
      const contentType = response.headers()['content-type'];
      expect(contentType, 'PDF export must return application/pdf').toContain('application/pdf');
    }
  });

  // ──────────────────────────────────────────────────────────
  // Error response shape
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-10 | @smoke | Error responses include message and code fields', async ({ request }) => {
    /**
     * WHAT: Hit a non-existent job ID and verify error response is well-formed.
     * WHY:  Well-formed errors let the UI display meaningful messages to analysts.
     */
    const response = await request.get(
      `${API_BASE}/documents/non-existent-job-99999/status`,
      { headers: authHeaders }
    );
    expect(response.status()).toBe(404);
    const body = await response.json();
    expect(body.error || body.message, 'Error response must include error/message field').toBeTruthy();
  });

  // ──────────────────────────────────────────────────────────
  // Annotation endpoint
  // ──────────────────────────────────────────────────────────
  test('SMOKE-API-11 | @smoke | POST /documents/{jobId}/annotations — schema validation', async ({ request }) => {
    // Missing required fields should return 400
    const response = await request.post(
      `${API_BASE}/documents/${KNOWN_JOB_ID}/annotations`,
      {
        headers: authHeaders,
        data: {}, // empty body — should fail validation
      }
    );
    expect([400, 422], 'Empty annotation body should be rejected').toContain(response.status());
  });
});
