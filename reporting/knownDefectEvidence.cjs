const { defects, rejectionMessage } = require('../utils/pePaymentDefects.cjs');

function matchesKnownDefectEvidence(defect, result) {
  if (defect.jira === 'RT-806712') {
    if (defect.market !== 'CL' || defect.environment !== 'S2' || defect.store !== 'BASE_STORE' ||
        defect.samId !== 'SAM-24806' || result.blockedReason ||
        !['FAIL','FAILED'].includes(String(result.status).toUpperCase()) ||
        (result.errorCount != null && result.errorCount !== 1) || result.errors?.length > 1) return false;
    // qstDesktop verifies the seven stages first. Require its complete diff, not a keyword in a stack trace.
    const matches = text => {
      if (typeof text !== 'string') return false;
      const message = require('node:util').stripVTControlCharacters(text).replace(/\r/g, '');
      const [heading, assertion, counts, diff] = message.split(/\n\n+/);
      return heading?.replace(/^Error: /, '') === 'desktop visual findings by page' &&
        assertion === 'expect(received).toEqual(expected) // deep equality' &&
        /^- Expected\s+- 1\n\+ Received\s+\+ 8$/.test(counts) &&
        diff?.replace(/[ \t]+/g, ' ') === '- Array []\n+ Array [\n+ Array [\n+ "pdp",\n+ Array [\n+ "copyright",\n+ ],\n+ ],\n+ ]';
    };
    return matches(result.error?.message || result.error || result.statusDetails?.message) &&
      (!result.errors?.length || matches(result.errors[0]?.message || result.errors[0]));
  }
  if (defect.jira === 'RT-746043' && defect.market === 'CO' && defect.store === 'BASE_STORE' && defect.samId === 'SAM-24911') {
    const env = defect.environment;
    if (!['S1','S2'].includes(env) || result.errors?.length > 1 || result.errorCount > 1) return false;
    const status = String(result.status || '').toUpperCase();
    const reason = result.blockedReason || result.statusDetails?.message;
    if (['SKIPPED-BLOCKED','SKIPPED','BLOCKED'].includes(status)) {
      return !result.error && !result.errors?.length && !result.errorCount &&
        reason === `KNOWN DEFECT RT-746043: CO ${env} cart footer loaded, but no Back to Top control rendered after scrolling.`;
    }
    // Historical S1 executions threw this specific missing-control error.
    const message = String(result.error || result.statusDetails?.message || '').split(/\r?\n/, 1)[0].replace(/^Error: /, '');
    return env === 'S1' && ['FAIL','FAILED'].includes(status) &&
      message === 'CO S1 cart footer loaded, but no Back to Top control rendered. Verify manually on /co/cart after scrolling to the bottom.';
  }
  if (defect.jira === 'RT-806107') {
    if (defect.market !== 'CO' || defect.environment !== 'S2' ||
        defect.store !== 'BASE_STORE' || defect.samId !== 'SAM-24914') return false;
    // The explicit local order emits this only after the scoped POST, rejection
    // tuple and visible alert have all been checked. Keep the old hold distinct.
    if (['FAIL','FAILED'].includes(String(result.status).toUpperCase())) {
      const signature = 'RT-806107 CO S2 co-addipay submitOrder 601 payment generic error, no iframe';
      const matches = text => typeof text === 'string' &&
        text.split(/\r?\n/, 1)[0].replace(/^Error: /, '') === signature;
      return !result.blockedReason && !(result.errorCount > 1 || result.errors?.length > 1) &&
        matches(result.error?.message || result.error || result.statusDetails?.message) &&
        (!result.errors?.length || matches(result.errors[0]?.message || result.errors[0]));
    }
    const reason = result.blockedReason || result.statusDetails?.message;
    return ['SKIPPED-BLOCKED', 'BLOCKED', 'SKIPPED'].includes(String(result.status).toUpperCase()) &&
      !result.error && !result.errors?.length && !result.errorCount &&
      reason === 'BLOCKED: CO S2 co-addipay selected. Manual submitOrder 601 payment generic error, no iframe. Submission suspended pending provider revalidation. No automated order.';
  }
  if (defect.market === 'CL' && defect.environment === 'S2' && defect.store === 'BASE_STORE') {
    const first = String(result.error || result.blockedReason || result.statusDetails?.message || '')
      .split(/\r?\n/, 1)[0].replace(/^Error: /, '');
    const single = !(result.errors?.length > 1 || result.errorCount > 1);
    if (defect.jira === 'RT-751761') {
      if (defect.samId === 'SAM-24825') {
        return single && ['FAIL', 'FAILED'].includes(String(result.status).toUpperCase()) &&
          first === 'CL_S2_REWARDS_CARD_REJECTED_AFTER_50_POINTS: Mercado Pago rejected the balance. No confirmed order. Do not resubmit.';
      }
      return single && defect.samId === 'SAM-24823' &&
        first.startsWith('KNOWN DEFECT RT-751761: CL S2 cannot currently complete order creation/confirmation');
    }
    if (defect.jira === 'SAM-25150' && defect.samId === 'SAM-24803') {
      return single && first === 'CL_RECYCLE_CART_MODEL_MISSING_AFTER_APPLICATION';
    }
  }
  if (defects.some(d => d.jira === defect.jira)) {
    if (defect.market !== 'PE' || defect.environment !== 'S2' ||
        defect.store !== 'BASE_STORE') return false;
    const reason = result.error || result.blockedReason || result.statusDetails?.message || '';
    if (typeof reason !== 'string' || result.errors?.length > 1 || result.errorCount > 1) return false;
    const first = reason.split(/\r?\n/, 1)[0].replace(/^Error: /, '');
    return defects.some(d => d.id === defect.samId && d.jira === defect.jira &&
      (first === rejectionMessage(d) || first === rejectionMessage(d, true)));
  }
  if(defect.store==='EPP'&&((defect.jira==='RT-746043'&&defect.samId==='SAM-24952')||(defect.jira==='SAM-25161'&&defect.samId==='SAM-24865'))){
    const text=[result.error,result.message,result.blockedReason,result.statusDetails?.message,...(result.errors||[]).map(e=>e.message),...(result.annotations||[]).map(a=>a.description)].filter(x=>typeof x==='string').join('\n');
    if(/AUTH_OR_ENTITLEMENT|SERVER_IDENTITY|AMBIGUOUS_EPP_ORDER_ATTEMPT|SINGLE_SUBMIT_UNCONFIRMED|MASS_REQUIRED|EPP_TOOLTIP_TRIGGER_NOT_AVAILABLE|TimeoutError/i.test(text))return false;
    if(defect.jira==='RT-746043'&&/CO_EPP_TOOLTIP_MISSING_RT746043 co_epp_agre/.test(text))return true;
    return defect.jira==='RT-746043'
      ? /Back to Top behind the visible tooltip[\s\S]*"tooltipOnTop"\s*:\s*false/.test(text)
      : /CL_EPP_BANK_FORBIDDEN_403/.test(text);
  }
  if(defect.jira==='RT-779284'){
    const text=[result.error,result.message,result.blockedReason,result.statusDetails?.message,...(result.errors||[]).map(item=>item.message),...(result.annotations||[]).map(item=>item.description)].filter(value=>typeof value==='string').join('\n');
    if(/TimeoutError|AUTH_OR_ENTITLEMENT|SESSION_NOT_PROVEN|AMBIGUOUS_EPP_ORDER_ATTEMPT|MISSING_EPP_CONTACT_DATA/i.test(text))return false;
    const actualCashFailure=/pymesmx/i.test(text)&&/Paga en efectivo|mx-mercadoCash/i.test(text)&&/Lo sentimos,?\s*su transacci[oó]n no fue exitosa/i.test(text);
    if(/^(?:FAIL|ERROR|BROKEN|TIMED_OUT)/i.test(result.status||''))return actualCashFailure;
    return /MX_EPP_CASH_TRANSACTION_FAILED\s+pymesmx/.test(text)||actualCashFailure;
  }
  if(defect.jira==='SAM-25146'&&defect.store==='EPP'&&((defect.market==='CL'&&defect.samId==='SAM-24841')||(defect.market==='PE'&&defect.samId==='SAM-25114')||(defect.market==='CO'&&defect.samId==='SAM-24931'))){
    const evidence=[result.error,result.message,result.blockedReason,result.statusDetails?.message,...(result.errors||[]).map(item=>item.message),...(result.annotations||[]).map(item=>item.description)].filter(value=>typeof value==='string').join('\n');
    return /MISSING_EXPECTED_CART_FOOTER/.test(evidence);
  }
  if (defect.jira !== 'RT-738525') return true;
  const text = [result.error, result.message, result.blockedReason,
    result.statusDetails?.message, ...(result.errors || []).map(error => error.message),
    ...(result.annotations || []).filter(item => item.type === 'known-defect').map(item => item.description),
  ].filter(value => typeof value === 'string').join('\n');
  // This RT starts after a valid OTP. Missing mail, browser timeouts and
  // unrelated checkout failures must retain their original FAIL status.
  if (/OTP email was not found|waitForOtpEmail|TimeoutError/i.test(text)) return false;
  return /accepted the OTP but could not find[\s\S]+in the current BaseSite/i.test(text)
    || /accepts OTP but cannot resolve[\s\S]+in the current BaseSite/i.test(text);
}
module.exports = { matchesKnownDefectEvidence };
