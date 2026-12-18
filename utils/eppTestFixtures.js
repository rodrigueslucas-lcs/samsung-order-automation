import { test as base, expect } from "@playwright/test";
import eppConfig from "../config/markets/epp";
import eppSession from "./eppSession.cjs";
import evidenceContext from "../reporting/evidence/evidenceContext";
import serverProof from "./eppServerProof.cjs";
import navigationGuard from './eppNavigationGuard.cjs';

function configuration(testInfo) {
  const owner = testInfo.file.replace(/\\/g, "/").match(/\/markets\/(mx|pe|co|cl)\/(qst\/epp\/|dst\/epp\/receipts\.spec\.js$)/);
  const market = owner?.[1].toUpperCase();
  if (owner?.[2].startsWith('dst/') && process.env.TEST_SUITE !== 'DST') throw new Error('DST EPP runner required.');
  if (!market || (process.env.TEST_MARKET && process.env.TEST_MARKET !== market)) throw new Error("EPP market ownership does not match the selected runtime.");
  return eppConfig.getEppConfig(market);
}

export const test = base.extend({
  page: async ({ context, eppSession }, use, testInfo) => {
    const page = await context.newPage();
    await eppSession.protectPage(page);
    try { await use(page); }
    finally {
      if(process.env.CI==='1'&&process.env.EPP_CI_PRIVATE_EVIDENCE==='1'&&['failed','timedOut','interrupted'].includes(testInfo.status)&&!page.isClosed()){
        try{
          const file=testInfo.outputPath('epp-failure-masked.png');
          await page.screenshot({path:file,timeout:5000,fullPage:false,mask:[page.locator('input,textarea,[contenteditable="true"],iframe'),page.getByText(/[^\s@]+@[^\s@]+\.[^\s@]+/)]});
          await testInfo.attach('EPP masked failure screenshot',{path:file,contentType:'image/png'});
        }catch{/* Evidence capture must not replace the original test failure. */}
      }
    }
  },
  eppLease: [async ({}, use, testInfo) => {
    const lease = eppSession.acquireEppLease(configuration(testInfo));
    try { await use(lease); }
    finally { lease.release(); }
  }, { auto: true }],
  storageState: async ({ eppLease }, use, testInfo) => {
    await use(eppSession.loadEppSession(configuration(testInfo)).storageState);
  },
  eppSession: [async ({ context }, use, testInfo) => {
      const config = configuration(testInfo);
      const market = config.market;
      const session = eppSession.loadEppSession(config);
      const guard = await navigationGuard.installEppNavigationGuard(context,config,{allowClSandbox:config.market==='CL'&&config.environment==='S2'&&process.env.ALLOW_PAYMENT_SUBMIT==='1',allowCoCard:config.market==='CO'&&config.environment==='S2'&&process.env.ALLOW_PAYMENT_SUBMIT==='1',allowPeCard:config.market==='PE'&&config.environment==='S2'&&process.env.ALLOW_PAYMENT_SUBMIT==='1'});
      await eppSession.installEppSessionStorage(context, config, session.sessionStorage);
      const proof = serverProof.watchEppServerProof(context, config);
      const id = testInfo.title.match(/SAM-\d+/)?.[0];
      const suite = /[\\/]dst[\\/]epp[\\/]/.test(testInfo.file) ? 'DST' : 'QST';
      evidenceContext.recordBusinessEvidence(testInfo, { zephyrId: id, officialTitle: testInfo.title.split(' - ').at(-1), feature: testInfo.title.split(' - ').at(-1), market, store: "EPP", suite, environment: config.environment });
    try { await use(guard); }
    finally {
      try {
        const denied=guard.lastBlocked();
        if(denied)await testInfo.attach('EPP navigation guard',{body:JSON.stringify(denied),contentType:'application/json'});
        await proof.settle();
        const page = context.pages().find(candidate => {
          const url = new URL(candidate.url());
          return url.origin === config.rootUrl.origin && url.pathname.startsWith(config.rootUrl.pathname);
        });
        if (proof.accepted() && page) eppSession.persistVerifiedEppSession(config, {
          ...await eppSession.captureEppPageState(context,page,config),
          proof: proof.snapshot(),
        });
      } finally { proof.stop(); await guard.dispose(); }
    }
  }, { auto: true }],
});
export { expect };
