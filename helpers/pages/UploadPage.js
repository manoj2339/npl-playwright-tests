// helpers/pages/UploadPage.js
// ============================================================
// PAGE OBJECT MODEL — Document Upload Page
// ============================================================
// WHY PAGE OBJECTS?
//   Separates UI interaction logic from test assertions.
//   If the UI changes (e.g. button label or selector),
//   you only update ONE file, not every test.
// ============================================================

export class UploadPage {
  constructor(page) {
    this.page = page;

    // ── Selectors ──────────────────────────────────────────
    // Update these if your actual UI uses different selectors
    this.uploadDropzone   = page.locator('[data-testid="upload-dropzone"]');
    this.fileInput        = page.locator('input[type="file"]');
    this.uploadButton     = page.locator('[data-testid="upload-button"]');
    this.progressBar      = page.locator('[data-testid="upload-progress"]');
    this.processingSpinner= page.locator('[data-testid="processing-spinner"]');
    this.successBanner    = page.locator('[data-testid="upload-success"]');
    this.errorBanner      = page.locator('[data-testid="upload-error"]');
    this.errorMessage     = page.locator('[data-testid="error-message"]');
    this.illegalPageAlert = page.locator('[data-testid="illegible-pages-alert"]');
    this.illegalPageList  = page.locator('[data-testid="illegible-page-numbers"]');
    this.jobIdDisplay     = page.locator('[data-testid="job-id"]');
  }

  // ── Actions ───────────────────────────────────────────────

  async navigate() {
    await this.page.goto('/upload');
    await this.page.waitForLoadState('networkidle');
  }

  /**
   * Upload a file using the file input element.
   * @param {string} filePath - Absolute or relative path to PDF
   */
  async uploadFile(filePath) {
    await this.fileInput.setInputFiles(filePath);
  }

  /**
   * Upload via drag-and-drop simulation on the dropzone.
   */
  async dragAndDropFile(filePath) {
    const dataTransfer = await this.page.evaluateHandle(() => new DataTransfer());
    await this.uploadDropzone.dispatchEvent('drop', { dataTransfer });
    // Alternative: use fileChooser for real drag-drop
    const [fileChooser] = await Promise.all([
      this.page.waitForEvent('filechooser'),
      this.uploadDropzone.click(),
    ]);
    await fileChooser.setFiles(filePath);
  }

  async clickUploadButton() {
    await this.uploadButton.click();
  }

  /**
   * Full upload action: set file + click upload + wait for result.
   * @returns {'success' | 'error' | 'processing'} outcome
   */
  async uploadAndWait(filePath, timeoutMs = 150_000) {
    await this.uploadFile(filePath);
    await this.clickUploadButton();

    // Wait for either success, error, or illegible alert
    await this.page.waitForSelector(
      '[data-testid="upload-success"], [data-testid="upload-error"], [data-testid="illegible-pages-alert"]',
      { timeout: timeoutMs }
    );

    if (await this.successBanner.isVisible()) return 'success';
    if (await this.illegalPageAlert.isVisible()) return 'illegible';
    return 'error';
  }

  // ── Assertions / Getters ──────────────────────────────────

  async getErrorMessage() {
    return this.errorMessage.textContent();
  }

  async getJobId() {
    return this.jobIdDisplay.textContent();
  }

  async getIllegiblePageNumbers() {
    const text = await this.illegalPageList.textContent();
    return text.split(',').map(p => parseInt(p.trim())).filter(Boolean);
  }

  async isProgressBarVisible() {
    return this.progressBar.isVisible();
  }

  async isProcessingSpinnerVisible() {
    return this.processingSpinner.isVisible();
  }
}
