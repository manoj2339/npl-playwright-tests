// helpers/pages/LoginPage.js
// ============================================================
// PAGE OBJECT MODEL — Login Page
// ============================================================

export class LoginPage {
  constructor(page) {
    this.page = page;
    this.emailInput    = page.locator('[data-testid="email-input"]');
    this.passwordInput = page.locator('[data-testid="password-input"]');
    this.loginButton   = page.locator('[data-testid="login-button"]');
    this.errorBanner   = page.locator('[data-testid="login-error"]');
    this.logoutButton  = page.locator('[data-testid="logout-button"]');
  }

  async navigate() {
    await this.page.goto('/login');
    await this.page.waitForLoadState('networkidle');
  }

  async login(email, password) {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
    await this.page.waitForURL('**/dashboard', { timeout: 10_000 });
  }

  async loginAsAnalyst() {
    await this.navigate();
    await this.login(
      process.env.TEST_ANALYST_EMAIL || 'analyst@testenv.npl.com',
      process.env.TEST_ANALYST_PASSWORD || 'TestPass123!'
    );
  }

  async getErrorMessage() {
    return this.errorBanner.textContent();
  }
}
