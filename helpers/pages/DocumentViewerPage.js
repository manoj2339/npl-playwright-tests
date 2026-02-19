// helpers/pages/DocumentViewerPage.js
// ============================================================
// PAGE OBJECT MODEL — Document Viewer (after processing)
// ============================================================

export class DocumentViewerPage {
  constructor(page) {
    this.page = page;

    // ── Document viewer selectors ──────────────────────────
    this.viewerContainer      = page.locator('[data-testid="document-viewer"]');
    this.currentPageNumber    = page.locator('[data-testid="current-page"]');
    this.totalPages           = page.locator('[data-testid="total-pages"]');
    this.nextPageButton       = page.locator('[data-testid="next-page"]');
    this.prevPageButton       = page.locator('[data-testid="prev-page"]');
    this.pageInput            = page.locator('[data-testid="page-number-input"]');

    // ── Highlights ─────────────────────────────────────────
    this.ownerHighlights      = page.locator('[data-highlight-type="owner"]');
    this.lienHighlights       = page.locator('[data-highlight-type="lien"]');
    this.dateHighlights       = page.locator('[data-highlight-type="date"]');
    this.defectHighlights     = page.locator('[data-highlight-type="defect"]');

    // ── Sidebar panels ─────────────────────────────────────
    this.entitiesPanel        = page.locator('[data-testid="entities-panel"]');
    this.defectsPanel         = page.locator('[data-testid="defects-panel"]');
    this.liensPanel           = page.locator('[data-testid="liens-panel"]');

    // Lien rows in the sidebar
    this.lienRows             = page.locator('[data-testid="lien-row"]');
    this.defectFlags          = page.locator('[data-testid="defect-flag"]');

    // ── Entity fields ──────────────────────────────────────
    this.ownerNameField       = page.locator('[data-testid="owner-name"]');
    this.propertyAddressField = page.locator('[data-testid="property-address"]');
    this.legalDescField       = page.locator('[data-testid="legal-description"]');

    // ── Annotation ─────────────────────────────────────────
    this.annotationButton     = page.locator('[data-testid="add-annotation"]');
    this.annotationInput      = page.locator('[data-testid="annotation-input"]');
    this.saveAnnotationButton = page.locator('[data-testid="save-annotation"]');
    this.annotationList       = page.locator('[data-testid="annotation-item"]');

    // ── Override / edit ────────────────────────────────────
    this.editOwnerButton      = page.locator('[data-testid="edit-owner"]');
    this.ownerEditInput       = page.locator('[data-testid="owner-edit-input"]');
    this.saveOwnerButton      = page.locator('[data-testid="save-owner"]');

    // ── Report ─────────────────────────────────────────────
    this.generateReportButton = page.locator('[data-testid="generate-report"]');
    this.reportPreview        = page.locator('[data-testid="report-preview"]');
    this.exportPdfButton      = page.locator('[data-testid="export-pdf"]');
    this.exportCsvButton      = page.locator('[data-testid="export-csv"]');
  }

  // ── Navigation ─────────────────────────────────────────────

  async navigateToPage(pageNumber) {
    await this.pageInput.fill(String(pageNumber));
    await this.pageInput.press('Enter');
    await this.page.waitForTimeout(500); // allow render
  }

  async getCurrentPage() {
    return parseInt(await this.currentPageNumber.textContent());
  }

  async getTotalPages() {
    return parseInt(await this.totalPages.textContent());
  }

  // ── Highlights ─────────────────────────────────────────────

  async getOwnerHighlightCount() {
    return this.ownerHighlights.count();
  }

  async getLienHighlightCount() {
    return this.lienHighlights.count();
  }

  async getDefectHighlightCount() {
    return this.defectHighlights.count();
  }

  async getHighlightedOwnerText() {
    return this.ownerHighlights.allTextContents();
  }

  // ── Defect interaction ─────────────────────────────────────

  /**
   * Click a defect flag in the sidebar and verify the viewer
   * navigates to the correct source page.
   */
  async clickDefectFlagAndGetPage(flagIndex = 0) {
    const flag = this.defectFlags.nth(flagIndex);
    const expectedPage = await flag.getAttribute('data-page-number');
    await flag.click();
    await this.page.waitForTimeout(800);
    const currentPage = await this.getCurrentPage();
    return { expectedPage: parseInt(expectedPage), currentPage };
  }

  async getDefectFlagTexts() {
    return this.defectFlags.allTextContents();
  }

  // ── Lien sidebar ───────────────────────────────────────────

  async getLienCount() {
    return this.lienRows.count();
  }

  async getLienAtIndex(index) {
    const row = this.lienRows.nth(index);
    return {
      holder:   await row.locator('[data-field="holder"]').textContent(),
      type:     await row.locator('[data-field="type"]').textContent(),
      amount:   await row.locator('[data-field="amount"]').textContent(),
      date:     await row.locator('[data-field="recording-date"]').textContent(),
      priority: await row.locator('[data-field="priority"]').textContent(),
    };
  }

  async getAllLiens() {
    const count = await this.getLienCount();
    const liens = [];
    for (let i = 0; i < count; i++) liens.push(await this.getLienAtIndex(i));
    return liens;
  }

  // ── Entity fields ──────────────────────────────────────────

  async getOwnerName() {
    return this.ownerNameField.textContent();
  }

  async getLegalDescription() {
    return this.legalDescField.textContent();
  }

  // ── Annotation ─────────────────────────────────────────────

  async addAnnotation(text) {
    await this.annotationButton.click();
    await this.annotationInput.fill(text);
    await this.saveAnnotationButton.click();
    await this.page.waitForSelector('[data-testid="annotation-item"]');
  }

  async getAnnotationTexts() {
    return this.annotationList.allTextContents();
  }

  // ── Manual override ────────────────────────────────────────

  async overrideOwnerName(newName) {
    await this.editOwnerButton.click();
    await this.ownerEditInput.clear();
    await this.ownerEditInput.fill(newName);
    await this.saveOwnerButton.click();
    await this.page.waitForSelector('[data-testid="save-success-toast"]');
  }

  // ── Report ─────────────────────────────────────────────────

  async generateReport() {
    await this.generateReportButton.click();
    await this.reportPreview.waitFor({ state: 'visible', timeout: 15_000 });
  }

  async exportAsPdf() {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.exportPdfButton.click(),
    ]);
    return download;
  }

  async exportAsCsv() {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.exportCsvButton.click(),
    ]);
    return download;
  }
}
