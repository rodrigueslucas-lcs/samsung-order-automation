import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import MailinatorPage from '../../pages/MailinatorPage';
import { checkReceipt, receiptSubject } from './dstReceiptMatch.cjs';

// The caller verifies a newly generated, empty QA inbox before placing the order.
// Never attach a mailbox screenshot or include inbox contents in error messages.
export async function verifyOrderEmail(mail, order) {
  const start = Date.now();
  let inspected = 0;
  let maxMessages = 0;
  let maxSenderMatches = 0;
  let senderVerified = false;
  let orderMatched = false;
  let reconnected = false;
  try {
    await mail.page.bringToFront();
    while (Date.now() - start < 300000) {
      await mail.verifyIdentity();
      const allRows = mail.page.locator('tr');
      maxMessages = Math.max(maxMessages, (await allRows.count()) - 1);
      // MX displays a storefront name in the list. The opened sender must
      // still match the verified Samsung sender before a receipt can pass.
      const senderLabel = order.startsWith('MX') ? /Samsung[^\r\n]{0,36}Store|Customer Services Team|customerservice@shopmail\.samsung\.com/i
        : /Customer Services Team|customerservice@shopmail\.samsung\.com/i;
      const senders = allRows.filter({ hasText:senderLabel });
      maxSenderMatches = Math.max(maxSenderMatches, await senders.count());
      const rows = senders.filter({ hasText:receiptSubject });
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        await mail.verifyIdentity();
        const row = rows.nth(i);
        const subject = await row.innerText();
        await row.click();
        await mail.page.getByText('Public Message', {exact:true}).waitFor({timeout:30000});
        if (new URL(mail.page.url()).origin !== 'https://www.mailinator.com') throw Error('Unexpected mail origin');
        // The body iframe starts as about:blank even after the message heading appears.
        const body = mail.page.frameLocator('iframe[name="html_msg_body"]').locator('body');
        await body.getByText(/pedido|pago|orden|compra|order|samsung/i).first()
          .waitFor({ state:'visible', timeout:30000 });
        const message = await mail.readOpenMessage();
        inspected++;
        senderVerified ||= /Customer Services Team|customerservice@shopmail\.samsung\.com/i.test(message.sender);
        orderMatched ||= message.bodyText.includes(order);
        if (checkReceipt(order, message.sender, subject, message.bodyText)) {
          return { senderMatched:true, confirmationSubject:true, orderInMessage:true, elapsedMs:Date.now() - start };
        }
        await mail.refreshInbox();
      }
      // Keep the websocket subscription alive. Reopen only once for a silent inbox.
      if (maxMessages === 0 && !reconnected && Date.now() - start >= 90000) {
        reconnected = true;
        await mail.openInbox();
      }
      await mail.page.waitForTimeout(5000);
    }
  } catch {
    throw Error('Receipt mailbox unavailable after confirmation. Do not submit again.');
  }
  throw Error('No matching order email within 300 seconds. ' +
    JSON.stringify({maxMessages, maxSenderMatches, inspected, senderVerified, orderMatched}) + ' Do not submit again.');
}

export async function prepareReceiptInbox(page, market) {
  const id = { PE:'SAM-25100', CO:'SAM-24917', CL:'SAM-24827', MX:'SAM-25008' }[market];
  if (!id || process.env.DST_DIRECT_ORDER_ID !== id || process.env.TEST_MARKET !== market ||
      process.env.DST_ENVIRONMENT !== 'S2' || process.env.VALIDATE_ORDER_EMAIL !== '1' ||
      process.env.ALLOW_ORDER_SUBMIT !== '1' || process.env.ALLOW_PAYMENT_SUBMIT !== '1') {
    throw Error('BLOCKED: direct S2 order email run required');
  }
  const inbox = market.toLowerCase() + '-' + randomBytes(10).toString('hex');
  const mail = new MailinatorPage(await page.context().newPage(), inbox);
  mail.verifyIdentity = async () => {
    if (new URL(mail.page.url()).origin !== 'https://www.mailinator.com' ||
        await mail.inboxField.inputValue() !== inbox) throw Error('QA recipient mismatch');
  };
  try {
    await mail.openInbox();
    await mail.refreshInbox();
    await mail.verifyIdentity();
    const empty = await mail.page.getByRole('row').evaluateAll(rows =>
      rows.length === 1 && /^From\s+Subject\s+Received$/i.test(rows[0].innerText.trim()));
    if (!empty || await mail.page.locator('tbody tr[data-id]').count()) throw Error('Recipient not empty');
  } catch {
    throw Error('BLOCKED: empty isolated QA mailbox not verified before checkout');
  }
  await page.bringToFront();
  return {
    email:inbox + '@mailinator.com',
    async verify(order, info) {
      if (!info.title.startsWith(id + ' ') || !order.startsWith(market) ||
          !/^[A-Z]{2}\d{6}-\d{8}$/.test(order)) throw Error('Unexpected order identity');
      // A delivery delay must be investigable without another purchase. Only a
      // synthetic recipient and its order go to the ignored local runtime.
      const dir = path.resolve('playwright/.auth/dst-mail');
      fs.mkdirSync(dir, {recursive:true, mode:0o700});
      fs.writeFileSync(path.join(dir, id + '-' + order + '.json'),
        JSON.stringify({id, market, order, inbox}), {flag:'wx', mode:0o600});
      const proof = await verifyOrderEmail(mail, order);
      await info.attach('Order email correlation', {body:JSON.stringify({order, ...proof}), contentType:'application/json'});
      return proof;
    },
  };
}
