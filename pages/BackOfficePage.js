import { test } from "@playwright/test";
import BasePage from "./BasePage";

export const BACKOFFICE_AUTHORITIES = {
  admin: "Customer Support Administrator Role",
  agent: "Customer Support Agent Role",
};

const BACKOFFICE_URLS = {
  s1: "https://backoffice.cnmzsgcaar-samsunge12-s1-public.model-t.cc.commerce.ondemand.com/backoffice/",
  s2: "https://backoffice.cnmzsgcaar-samsunge12-s2-public.model-t.cc.commerce.ondemand.com/backoffice/",
  s3: "https://backoffice.cnmzsgcaar-samsunge12-s3-public.model-t.cc.commerce.ondemand.com/backoffice/",
};

export function getBackOfficeUrl(explicitUrl) {
  const mxEnvironment = process.env.MX_QST_ENVIRONMENT?.toLowerCase();
  const configuredEnvironment = process.env.BACKOFFICE_ENV?.toLowerCase();
  if (mxEnvironment && configuredEnvironment && mxEnvironment !== configuredEnvironment) {
    throw new Error(
      `BackOffice environment mismatch: MX_QST_ENVIRONMENT=${mxEnvironment.toUpperCase()} but BACKOFFICE_ENV=${configuredEnvironment}.`
    );
  }
  const environment = configuredEnvironment || mxEnvironment || "s1";
  const url = BACKOFFICE_URLS[environment];
  if (!url) {
    throw new Error(
      `Unsupported BACKOFFICE_ENV: ${environment}. Use s1, s2, s3, or BACKOFFICE_URL.`
    );
  }
  const resolvedUrl = explicitUrl || process.env.BACKOFFICE_URL || url;
  const hostname = new URL(resolvedUrl).hostname;
  if (!hostname.includes(`-${environment}-public.`)) {
    throw new Error(
      `BackOffice URL/environment mismatch: ${environment} resolved host ${hostname}.`
    );
  }
  return resolvedUrl;
}

export default class BackOfficePage extends BasePage {
  constructor(page, options = {}) {
    super(page);

    this.url = getBackOfficeUrl(options.url);
  }

  adminPerspective() {
    return this.page.getByText("Administration Cockpit", { exact: true })
      .or(this.page.getByRole("tabpanel", { name: "admin.area", exact: true })
        .getByRole("row", { name: /^Order(?: selected)?$/ }))
      .filter({ visible: true }).first();
  }

  async waitForZkReady({ timeout = 30000 } = {}) {
    // Background AU polling can keep zk.processing true after the UI is ready.
    // The real processing overlay must disappear; callers still prove their
    // specific row, editor or search-mode result before proceeding.
    await this.page.locator("#zk_proc").waitFor({ state: "hidden", timeout });
  }

  async waitForZkUpdate(action, { timeout = 30000, eventTargetId = null } = {}) {
    await this.waitForZkReady({ timeout });
    const requests = new Set();
    const origin = new URL(this.url).origin;
    const track = request => {
      const url = new URL(request.url());
      if (request.method() === "POST" && url.origin === origin && /\/zkau(?:\/|$)/.test(url.pathname)) {
        if (eventTargetId) {
          const data = new URLSearchParams(request.postData() || "");
          const matched = [...data.keys()].some(key => /^cmd_\d+$/.test(key) &&
            data.get(key) === "onClick" && data.get(key.replace("cmd_", "uuid_")) === eventTargetId);
          if (!matched) return;
        }
        requests.add(request);
      }
    };
    this.page.on("request", track);
    try {
      const responsePromise = this.page.waitForResponse(response => requests.has(response.request()), { timeout });
      const [response] = await Promise.all([responsePromise, action()]);
      if (!response.ok()) throw new Error(`BackOffice ZK update returned HTTP ${response.status()}.`);
      if (await response.finished()) throw new Error("BackOffice ZK update response did not finish successfully.");
      await this.waitForZkReady({ timeout });
    } finally {
      this.page.off("request", track);
    }
  }

  async openLoginSurface() {
    const usernameInput = this.page.getByPlaceholder("Enter user name", { exact: true });
    const passwordInput = this.page.getByPlaceholder("Enter password", { exact: true });
    const directPerspective = this.adminPerspective();
    const maintenance = this.page.getByText(/service is down for maintenance/i);
    const forbidden = this.page.getByRole("heading", {
      name: /403: The server did not authorize the request/i,
    });

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (attempt === 1) {
        await this.page.goto(this.url, { waitUntil: "domcontentloaded", timeout: 60000 });
      } else {
        console.log(`[backoffice] login shell still not ready; controlled reload ${attempt - 1}/2`);
        await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      }

      if (await maintenance.isVisible().catch(() => false)) {
        throw new Error(`BackOffice is down for maintenance (HTTP 503 page): ${this.url}`);
      }
      if (await forbidden.isVisible().catch(() => false)) {
        throw new Error(`BackOffice denied access before login (HTTP 403): ${this.url}`);
      }

      const surface = await Promise.any([
        usernameInput.waitFor({ state: "visible", timeout: 15000 }).then(() => "login"),
        directPerspective.waitFor({ state: "visible", timeout: 15000 }).then(() => "direct-admin"),
        maintenance.waitFor({ state: "visible", timeout: 15000 }).then(() => "maintenance"),
        forbidden.waitFor({ state: "visible", timeout: 15000 }).then(() => "forbidden"),
      ]).catch(() => "processing");

      if (surface === "maintenance") {
        throw new Error(`BackOffice is down for maintenance (HTTP 503 page): ${this.url}`);
      }
      if (surface === "forbidden") {
        throw new Error(`BackOffice denied access before login (HTTP 403): ${this.url}`);
      }
      if (surface === "login" || surface === "direct-admin") {
        return { surface, usernameInput, passwordInput, directPerspective };
      }

      if (attempt < 3) {
        await this.page.waitForTimeout(3000);
        continue;
      }
    }

    throw new Error(
      `BackOffice login shell remained stuck before credentials after 3 controlled loads; current URL: ${this.page.url()}`
    );
  }

  async waitForLoginOutcome(proceedButton, directPerspective) {
    // A redirect through custom-login can outlive one of the other locators.
    return Promise.any([
      proceedButton.waitFor({ state: "visible", timeout: 60000 }).then(() => "authority"),
      directPerspective.waitFor({ state: "visible", timeout: 60000 }).then(() => "direct-admin"),
      this.page.waitForURL(/login\.zul\?login_error=1/, { timeout: 60000 }).then(() => "rejected"),
    ]);
  }

  async login({ username, password, authority }) {
    return test.step(`BackOffice · Authenticate as ${authority}`, async () => {
      if (!username || !password) {
        throw new Error("BACKOFFICE_USERNAME and BACKOFFICE_PASSWORD are required at runtime.");
      }
      const authorityLabel = BACKOFFICE_AUTHORITIES[authority];
      if (!authorityLabel) throw new Error(`Unsupported BackOffice authority: ${authority}`);

      const { surface, usernameInput, passwordInput, directPerspective } = await this.openLoginSurface();

      if (surface === "direct-admin") {
        if (authority !== "admin") {
          throw new Error(
            "BackOffice opened directly in Administration Cockpit; an agent authority is unavailable."
          );
        }
        await this.expectPerspective(authority);
        const expectedHost = new URL(this.url).hostname;
        if (new URL(this.page.url()).hostname !== expectedHost) {
          throw new Error(
            `BackOffice redirected to the wrong environment: expected ${expectedHost}, got ${new URL(this.page.url()).hostname}.`
          );
        }
        return;
      }

      // ZK can take focus during startup and drop the first keystrokes.
      // Replace each value atomically and commit it through the native blur.
      const s2Admin = authority === "admin" && new URL(this.url).hostname.includes("-s2-public.");
      // On S2 the overlay can be absent before the deferred ZK blur updates
      // start. Use the settling intervals verified on the admin form, then
      // check the overlay again. Never restore a field or repeat a submission.
      const settle = async ms => {
        if (!s2Admin) return;
        await this.page.waitForTimeout(ms);
        await this.waitForZkReady({ timeout: 10000 });
      };
      await this.waitForZkReady({ timeout: 15000 });
      await settle(3000);
      for (const [field, value] of [[usernameInput, username], [passwordInput, password]]) {
        await field.focus();
        try {
          await field.fill(value);
        } catch {
          throw new Error("BackOffice field could not be filled. Credentials were not submitted.");
        }
        await field.press("Tab");
        await settle(1200);
        await this.waitForZkReady({ timeout: 10000 });
      }
      await settle(4000);
      // Never put the expected or actual credentials in an assertion/report.
      if (await usernameInput.inputValue() !== username || await passwordInput.inputValue() !== password) {
        throw new Error("BackOffice login fields changed before Sign In. Credentials were not submitted.");
      }
      const [loginResponse] = await Promise.all([
        this.page.waitForResponse(response => {
          const target = new URL(response.url());
          return response.request().method() === "POST" &&
            target.origin === new URL(this.url).origin &&
            target.pathname === "/backoffice/j_spring_security_check";
        }, { timeout: 60000 }),
        this.page.getByRole("button", { name: "Sign In", exact: true }).click(),
      ]);
      // The custom login returns HTTP 200 with a rejection Location header.
      // Its immediate redirect can disappear before waitForURL observes it.
      const location = await loginResponse.headerValue("location");
      const errorCode = await loginResponse.headerValue("x-bo-login-error-code");
      const rejected = location && new URL(location, this.url).searchParams.has("login_error");
      if (rejected || errorCode !== null) {
        const signal = [rejected && "Location login_error", errorCode !== null && "x-bo-login-error-code"].filter(Boolean).join(" + ");
        await test.step(`BackOffice · Sign In rejected (${signal})`, async () => {
          throw new Error("BackOffice rejected this login attempt; the native authentication response reported login_error. No automatic credential retry.");
        });
      }

      const proceedButton = this.page.getByRole("button", { name: "PROCEED", exact: true });
      const origin = new URL(this.url).origin;
      const failed = { sameOrigin: 0, otherOrigin: 0 };
      const countFailure = request => {
        if (new URL(request.url()).origin === origin) failed.sameOrigin++;
        else failed.otherOrigin++;
      };
      const waitForLoginOutcome = () => this.waitForLoginOutcome(proceedButton, directPerspective);
      this.page.on("requestfailed", countFailure);
      const loginOutcome = await waitForLoginOutcome().catch(async () => {
        // ZK can retain its Processing shell after the login redirect. Reload
        // that document once; never resubmit credentials or accept the spinner.
        if (await this.page.getByText(/^Processing\.\.\.$/).isVisible().catch(() => false)) {
          await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
          const recovered = await waitForLoginOutcome().catch(() => null);
          if (recovered) return recovered;
        }
        // Do not include URLs, headers, field values or page text. The login
        // redirect can contain private parameters even on a failed login.
        const visible = locator => locator.isVisible().catch(() => null);
        const current = new URL(this.page.url());
        const state = {
          status: loginResponse.status(),
          customLogin: current.origin === origin && current.pathname === "/backoffice/custom-login.zul",
          usernameVisible: await visible(usernameInput),
          passwordVisible: await visible(passwordInput),
          processing: await visible(this.page.locator("#zk_proc")),
          proceedVisible: await visible(proceedButton),
          adminVisible: await visible(directPerspective),
          failedRequestsAfterSignIn: failed,
        };
        throw new Error(`BackOffice login did not reach an authenticated perspective or authority selector. ${JSON.stringify(state)}`);
      }).finally(() => this.page.off("requestfailed", countFailure));
      if (loginOutcome === "rejected") {
        throw new Error(
          `BackOffice rejected the runtime credentials (login_error=1): ${this.url}`
        );
      }
      if (loginOutcome === "authority") {
        const authorityText = this.page.getByText(authorityLabel, { exact: true });
        await authorityText.waitFor({ state: "visible", timeout: 30000 });
        await authorityText.click();
        await proceedButton.click();
      } else if (authority !== "admin") {
        throw new Error(
          "BackOffice logged in directly to Administration Cockpit; an agent authority is unavailable."
        );
      }

      await this.expectPerspective(authority);
      const expectedHost = new URL(this.url).hostname;
      if (new URL(this.page.url()).hostname !== expectedHost) {
        throw new Error(
          `BackOffice redirected to the wrong environment: expected ${expectedHost}, got ${new URL(this.page.url()).hostname}.`
        );
      }
    });
  }

  async expectPerspective(authority) {
    const perspective = authority === "admin" ? this.adminPerspective()
      : this.page.getByText("Customer Support", { exact: true }).first();
    await perspective.waitFor({ state: "visible", timeout: 30000 });
    await this.waitForZkReady({ timeout: 60000 });
  }

  async ensureTreeBranchExpanded(name) {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const row = this.page.getByRole("row", {
      name: new RegExp(`^${escapedName}(?: selected)?$`),
    });
    await this.waitForZkReady({ timeout: 60000 });
    await row.waitFor({ state: "visible", timeout: 30000 });
    // ZK can leave aria-expanded stale after updating the actual tree widgets.
    const collapse = row.getByTitle("Collapse", { exact: true });
    if (await collapse.isVisible()) return;
    const expand = row.getByTitle("Expand", { exact: true });
    await expand.waitFor({ state: "visible", timeout: 30000 });
    // Reopening Orders must not toggle its already-expanded parent closed.
    await this.waitForZkUpdate(() => expand.click({ timeout: 90000 }), { timeout: 90000 });
    await collapse.waitFor({ state: "visible", timeout: 30000 });
  }

  async openTreeRow(name) {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const row = this.page.getByRole("row", {
      name: new RegExp(`^${escapedName}(?: selected)?$`),
    });
    await this.waitForZkReady({ timeout: 60000 });
    await row.waitFor({ state: "visible", timeout: 30000 });
    // ZK may show a new processing mask after the initial readiness check.
    // Let the native click wait for it, then await this navigation's AU.
    await this.waitForZkUpdate(() => row.click({ timeout: 90000 }), { timeout: 90000 });
  }
}
