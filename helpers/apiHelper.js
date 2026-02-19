// helpers/apiHelper.js
// ============================================================
// API HELPER — Wraps all REST API calls used across test suites
// ============================================================
// HOW TO USE:
//   import { ApiHelper } from '../helpers/apiHelper.js';
//   const api = new ApiHelper(request);  // pass Playwright APIRequestContext
//   const { jobId } = await api.uploadDocument('./test-data/packet.pdf');
//   await api.waitForProcessing(jobId);
// ============================================================

import { expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:8000/api';
const TOKEN    = process.env.API_TOKEN    || 'test-token-dev';

export class ApiHelper {
  constructor(request) {
    this.request = request;
    this.headers = {
      'Authorization': `Bearer ${TOKEN}`,
      'Accept': 'application/json',
    };
  }

  // ─── DOCUMENT UPLOAD ────────────────────────────────────────
  /**
   * Upload a PDF document and return the job ID.
   * @param {string} filePath - Local path to the PDF
   * @returns {{ jobId: string, status: number }}
   */
  async uploadDocument(filePath) {
    const fileBuffer = fs.readFileSync(filePath);
    const fileName   = path.basename(filePath);

    const response = await this.request.post(`${API_BASE}/documents/upload`, {
      headers: { 'Authorization': `Bearer ${TOKEN}` },
      multipart: {
        file: {
          name: fileName,
          mimeType: 'application/pdf',
          buffer: fileBuffer,
        },
      },
    });

    const body = await response.json();
    return { jobId: body.jobId, status: response.status(), body };
  }

  // ─── POLLING ────────────────────────────────────────────────
  /**
   * Poll job status until COMPLETE or FAILED (max 3 minutes).
   * @param {string} jobId
   * @returns {{ status: string, processingTime: number }}
   */
  async waitForProcessing(jobId, maxWaitMs = 180_000, intervalMs = 3000) {
    const start = Date.now();

    while (Date.now() - start < maxWaitMs) {
      const response = await this.request.get(
        `${API_BASE}/documents/${jobId}/status`,
        { headers: this.headers }
      );
      const body = await response.json();

      if (body.status === 'COMPLETE' || body.status === 'FAILED') {
        return { status: body.status, processingTime: Date.now() - start, body };
      }
      await new Promise(r => setTimeout(r, intervalMs));
    }
    throw new Error(`Job ${jobId} did not complete within ${maxWaitMs}ms`);
  }

  // ─── ENTITIES ───────────────────────────────────────────────
  async getEntities(jobId) {
    const response = await this.request.get(
      `${API_BASE}/documents/${jobId}/entities`,
      { headers: this.headers }
    );
    return { status: response.status(), body: await response.json() };
  }

  // ─── DEFECTS ────────────────────────────────────────────────
  async getDefects(jobId) {
    const response = await this.request.get(
      `${API_BASE}/documents/${jobId}/defects`,
      { headers: this.headers }
    );
    return { status: response.status(), body: await response.json() };
  }

  // ─── REPORT ─────────────────────────────────────────────────
  async getReport(jobId) {
    const response = await this.request.get(
      `${API_BASE}/documents/${jobId}/report`,
      { headers: this.headers }
    );
    return { status: response.status(), body: await response.json() };
  }

  // ─── EXPORT ─────────────────────────────────────────────────
  async exportReport(jobId, format = 'pdf') {
    const response = await this.request.post(
      `${API_BASE}/documents/${jobId}/export`,
      {
        headers: this.headers,
        data: { format },
      }
    );
    return { status: response.status(), body: await response.body() };
  }

  // ─── ANNOTATION ─────────────────────────────────────────────
  async addAnnotation(jobId, annotation) {
    const response = await this.request.post(
      `${API_BASE}/documents/${jobId}/annotations`,
      {
        headers: { ...this.headers, 'Content-Type': 'application/json' },
        data: annotation,
      }
    );
    return { status: response.status(), body: await response.json() };
  }

  // ─── FULL PIPELINE HELPER ───────────────────────────────────
  /**
   * Convenience method: upload → wait → return all extraction results.
   */
  async processDocument(filePath) {
    const { jobId, status: uploadStatus } = await this.uploadDocument(filePath);
    expect(uploadStatus).toBe(202);

    const { status: procStatus } = await this.waitForProcessing(jobId);
    expect(procStatus).toBe('COMPLETE');

    const [entities, defects, report] = await Promise.all([
      this.getEntities(jobId),
      this.getDefects(jobId),
      this.getReport(jobId),
    ]);

    return { jobId, entities: entities.body, defects: defects.body, report: report.body };
  }

  // ─── ACCURACY SCORING ───────────────────────────────────────
  /**
   * Compare extracted entities against ground truth.
   * Returns precision and recall scores.
   * @param {string[]} extracted - Extracted values (e.g. owner names)
   * @param {string[]} groundTruth - Expected true values
   */
  static scoreAccuracy(extracted, groundTruth) {
    const extractedSet = new Set(extracted.map(v => v.toLowerCase().trim()));
    const truthSet     = new Set(groundTruth.map(v => v.toLowerCase().trim()));

    const truePositives = [...extractedSet].filter(v => truthSet.has(v)).length;
    const precision = extractedSet.size > 0 ? truePositives / extractedSet.size : 0;
    const recall    = truthSet.size    > 0 ? truePositives / truthSet.size    : 0;
    const f1        = (precision + recall) > 0
      ? 2 * precision * recall / (precision + recall)
      : 0;

    return { precision, recall, f1, truePositives,
      falsePositives: extractedSet.size - truePositives,
      falseNegatives: truthSet.size    - truePositives };
  }
}
