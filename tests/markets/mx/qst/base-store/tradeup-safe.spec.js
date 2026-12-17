import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import { mxTradeUpConfig, verifyMxTradeUp } from "../../../../../flows/mx/tradeUp";
import { test } from "./mxQst.fixture";

test.describe.configure({ timeout: 420000 });
test.use({
  storageState: { cookies: [], origins: [] },
  mxConfig: async ({}, use) => use(mxTradeUpConfig()),
});

test("SAM-24982 @qst @mx @base-store @safe - Add TV Trade-up and verify its delete control", async ({ page, mxConfig }, testInfo) => {
  evidenceContext.recordBusinessEvidence(testInfo, qstEvidenceMetadata.getMxQstEvidenceMetadata("SAM-24982"));
  const proof = await verifyMxTradeUp(page, mxConfig, testInfo);
  evidenceContext.recordBusinessEvidence(testInfo, { identity: "guest", ...proof });
});
