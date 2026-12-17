import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import MailinatorPage from '../pages/MailinatorPage';
import { verifyOrderEmail } from '../flows/smb/dstOrderEmail';
import source from '../utils/dstReceiptSource.cjs';

test('Read the confirmation for one previously placed staging order', async ({ page }) => {
  const { RECEIPT_ID:id, RECEIPT_RUN:run } = process.env;
  const market = source.scope(id, run);
  const directory = path.resolve('test-results/dst', market.toLowerCase(), 'base_store/p2', run);
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const evidence = path.join(directory, 'evidence');
  const order = source.priorOrder(id, run, read(path.join(evidence, 'qst-evidence.json')).tests);
  const results = read(path.join(directory, 'results.json'));
  if (results.stats.unexpected !== 1 || results.stats.skipped || results.stats.expected ||
      !JSON.stringify(results.suites).includes(id)) throw Error('Original single execution required');
  let inbox;
  try {
    const entry = read(path.resolve('playwright/.auth/dst-mail', id + '-' + order + '.json'));
    inbox = source.recipient(id, run, order, entry);
  } catch { throw Error('Missing or invalid receipt mapping. Do not resubmit.'); }
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    return /(^|\.)samsung\.com$/i.test(url.hostname) ? route.abort() : route.continue();
  });
  const mail = new MailinatorPage(page, inbox);
  mail.verifyIdentity = async () => {
    if (new URL(page.url()).origin !== 'https://www.mailinator.com' ||
        await mail.inboxField.inputValue() !== inbox) throw Error('Mailbox changed');
  };
  try { await mail.openInbox(); } catch { throw Error('Mailbox unavailable'); }
  const proof = await verifyOrderEmail(mail, order);
  expect(proof).toMatchObject({senderMatched:true, confirmationSubject:true, orderInMessage:true});
  const record = {id, market, order, run, at:new Date().toISOString(), ...proof};
  const artifact = path.join(evidence, 'receipt-reconciled-' + Date.now() + '.json');
  fs.writeFileSync(artifact, JSON.stringify(record), {flag:'wx'});
  console.log(id, order, 'receipt matched', artifact);
});
