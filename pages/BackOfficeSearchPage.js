import { expect, test } from "@playwright/test";
import BackOfficeOrderPage from "./BackOfficeOrderPage";
import BackOfficeCatalogPage from "./BackOfficeCatalogPage";

export default class BackOfficeSearchPage extends BackOfficeOrderPage {
  async openOrdersForBasicSearch() {
    try {
      await this.openAdminOrders();
    } catch (error) {
      // MX #38: ZK replaced the entire tree with its fatal error view.
      // Only recover this read-only navigation, before any search or edit.
      const origin = new URL(this.url).origin;
      if (!new URL(this.url).hostname.includes("-s2-public.") ||
          new URL(this.page.url()).origin !== origin ||
          !await this.page.getByText("Error code 5: user error, server response.", { exact: true }).isVisible()) {
        throw error;
      }
      const reload = this.page.getByRole("button", { name: "Reload page", exact: true });
      if (!await reload.isVisible()) throw error;
      await test.step("Recover the ZK error 5 view once and verify the admin perspective", async () => {
        await reload.click();
        await this.expectPerspective("admin");
        expect(new URL(this.page.url()).origin).toBe(origin);
        await this.openAdminOrders();
      });
    }
  }

  async openAdvancedSearch() {
    const quickSearch = this.page
      .getByPlaceholder("Type to search", { exact: true })
      .filter({ visible: true })
      .last();
    const orderLabel = this.page
      .getByText("Order Nr.", { exact: true })
      .filter({ visible: true })
      .first();

    // ZK keeps .yw-advancedsearch in the DOM even while Basic Search is active
    // in Jenkins/headless. Treat Advanced Search as active only when the Basic
    // search input is gone and the advanced Order Nr. field label is rendered.
    if (
      !(await quickSearch.isVisible().catch(() => false)) &&
      (await orderLabel.isVisible().catch(() => false))
    ) {
      return;
    }

    const basicSearch = await this.ensureAdminBasicSearch();
    await basicSearch.waitFor({ state: "visible", timeout: 30000 });

    const advancedButton = this.page
      .locator('button.yw-toggle-advanced-search[title="Switch search mode"]:visible')
      .first();
    await advancedButton.waitFor({ state: "visible", timeout: 30000 });
    await this.waitForZkUpdate(() => advancedButton.click());

    await quickSearch.waitFor({ state: "hidden", timeout: 30000 });
    await orderLabel.waitFor({ state: "visible", timeout: 30000 });
  }

  async searchAdminOrderAdvanced(orderCode) {
    return test.step(`BackOffice · Search order ${orderCode} with Advanced Search`, async () => {
      await this.openAdvancedSearch();

      const advancedSearch = this.page.locator(".yw-advancedsearch:visible").first();
      await advancedSearch.waitFor({ state: "visible", timeout: 30000 });

      // Order Nr. has a comparator in cell 2 and the value in cell 3.
      // Searching across rows can silently fill a different criterion.
      const orderField = advancedSearch.getByRole("row", { name: /^Order Nr\.(?:\s|$)/ })
        .getByRole("gridcell").nth(2).getByRole("textbox");
      await this.fillOrderCriterion(orderField, orderCode);

      const searchButton = this.page
        .getByRole("button", { name: "Search", exact: true })
        .filter({ visible: true })
        .last();
      // Advanced order queries can remain Processing beyond 30s. Keep the
      // original request in flight; never click Search again while it runs.
      await this.waitForZkUpdate(() => searchButton.click(), { timeout: 90000 });

      const result = this.page.getByRole("row", {
        name: new RegExp(`Order Nr\\.: ${this.escapeRegExp(orderCode)}(?:,|$)`),
      });
      await expect(result).toBeVisible({ timeout: 30000 });
      return result;
    });
  }

  async fillOrderCriterion(field, orderCode) {
    await this.waitForZkReady();
    await expect(field).toBeEditable({ timeout: 30000 });
    await field.fill(orderCode);
    await field.press("Tab");
    await this.waitForZkReady();
    // A late ZK redraw can clear the criterion on blur. Repair only the
    // value before submitting the one search, never click Search twice.
    if (await field.inputValue() !== orderCode) {
      await field.fill(orderCode);
      await field.press("Tab");
      await this.waitForZkReady();
    }
    await expect(field).toHaveValue(orderCode, { timeout: 5000 });
  }

  async validateProductBasicAndAdvancedSearch(productCode) {
    return test.step(`BackOffice · Validate basic and advanced product search for ${productCode}`, async () => {
      const catalog = new BackOfficeCatalogPage(this.page, { url: this.url });
      await catalog.openAdminProducts();
      await catalog.searchAdminProductBasic(productCode);

      await catalog.openAdminProducts();
      await catalog.searchAdminProductAdvanced(productCode);
    });
  }
}
