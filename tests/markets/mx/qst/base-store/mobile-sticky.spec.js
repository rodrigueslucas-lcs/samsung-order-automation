import { checkMxGuestSticky } from "../../../../../flows/mx/guestSticky";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import { test } from "./mxQst.fixture";
import { prepareMxQstCart } from "./mxQstFlows";
import auth from "../../../../../utils/mxAuthState";
import { checkMobileCheckout } from "../../../../../flows/smb/qstMobileCheckout";

const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;

test.describe.configure({ timeout: 420000 });

test("SAM-25016 @qst @mx @base-store @safe @mobile - Mobile Sticky checkout", async ({ browser, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-25016"));

  const identity = process.env.MX_QST_STICKY_IDENTITY ?? (mxConfig.environment === 'S2' ? 'guest' : 'registered');
  if (identity === 'guest') return checkMxGuestSticky(browser, mxConfig, testInfo);
  if (identity !== 'registered') throw Error('MX_STICKY_IDENTITY_INVALID');
  await checkMobileCheckout(browser, testInfo, 'MX', auth, page => prepareMxQstCart(page, mxConfig));
});
