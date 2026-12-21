// Close only a definitively rejected Account attempt in its owned auth context.
async function closeRejectedAccountWindow(page,{includeSecurityBlocked=false,profileDir}={}){
 const rejected=value=>{try{const u=new URL(value);return u.origin==='https://account.samsung.com'&&(/^\/iam\/error(?:\/|$)/i.test(u.pathname)||(includeSecurityBlocked&&/^\/iam\/blocked(?:\/|$)/i.test(u.pathname)));}catch{return false;}};
 if(!rejected(page.url()))return false;
 const context=page.context?.(),pages=context?.pages?.()||[page];
 const allowed=p=>{const value=p.url();if(rejected(value)||value==='about:blank')return true;try{const u=new URL(value);return u.protocol==='https:'&&['stg.shop.samsung.com','stg2.shop.samsung.com'].includes(u.hostname)&&u.pathname==='/getcookie.html';}catch{return false;}};
 const safe=pages.every(allowed);
 if(safe&&context?.browser?.()?.newBrowserCDPSession){try{await require('./authBrowserTermination.cjs').closeOwnedAuthBrowser(context.browser(),{profileDir,canClose:()=>rejected(page.url())&&context.pages().every(allowed)});return true;}catch(error){if(error.code==='AUTH_BROWSER_HUMAN_PENDING')return false;throw error;}}
 if(!rejected(page.url()))return false;
 await require('./authBrowserTermination.cjs').boundedAuthCleanup(()=>page.close());return true;
}
// Submit each credential step once. A CAPTCHA/MFA or warm SSO return is a
// handoff, never a reason to submit email/password again or claim authentication.
async function completeAccountLogin(page, { market, hostname, credentials, timeout = 600000,
  now = Date.now, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), log = console.log, resumeOnly = false, resumeEmailPhase = 'NONE', passwordAlreadySubmitted = false, privateTestInput = false }) {
  if (!['mx', 'pe', 'co', 'cl'].includes(market) || !['stg.shop.samsung.com', 'stg2.shop.samsung.com'].includes(hostname)) throw new Error('Account login requires a known staging market.');
  const report = message => log(`[auth:login:${market}] ${message}`);
  const email = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID').filter({ visible: true }).first();
  const password = page.locator('input[type="password"], #iptLgnPlnPD').filter({ visible: true }).first();
  if(!['NONE','READY','CHALLENGE'].includes(resumeEmailPhase))throw new Error('Invalid retained email phase.');
  let emailSubmitted = resumeOnly&&resumeEmailPhase==='CHALLENGE', passwordSubmitted = passwordAlreadySubmitted, human = false, humanReported = false;
  let emailFilled = resumeOnly&&resumeEmailPhase!=='NONE', passwordFilled = false, passwordRestored = false;
  let emailChallengePending = emailSubmitted, emailChallengeContinued = false;
  let emailRestored = false, termsSubmitted = false;
  let resolvedCredentials;
  const configured = () => resolvedCredentials ||= (typeof credentials === 'function' ? credentials() : credentials) || {};
  const accountOrigin = 'https://account.samsung.com';
  function reviewRequired() {
    const error = new Error('Samsung Account field changed. Manual identity review required before continuing.');
    error.exitCode = 79;
    return error;
  }
  const assertOrigin = () => {
    if (new URL(page.url()).origin !== accountOrigin) throw reviewRequired();
  };
  // A live locator retries after DOM replacement. Restrict every retry to
  // the email-only step so it cannot click a new password form's Continuar.
  function emailNext() {
    return page.locator('body').filter({has:email, hasNot:password})
      .getByRole('button', {name:/^(?:Siguiente|Next|Continuar|Sign in)$/i})
      .filter({visible:true}).first();
  }
  async function populate(field, value) {
    assertOrigin();
    // A visible password input can still be read-only during initialization.
    // Wait for actionability within the flow budget, without replaying a fill.
    const remaining = Math.max(1, deadline - now());
    try {
      const timeout = Math.min(field === password ? 10000 : 2000, remaining);
      if (privateTestInput) {
        // Playwright includes fill values in test step titles. With recording
        // disabled, use one origin-checked input event without a fill step.
        await field.focus({ timeout });
        await field.evaluate((input, { text, secret }) => {
          if (location.origin !== 'https://account.samsung.com' || window !== window.top ||
              !location.pathname.startsWith('/iam/') || !(input instanceof HTMLInputElement) ||
              input.disabled || input.readOnly || !input.isConnected ||
              (secret ? input.type !== 'password' : !['text', 'email'].includes(input.type)) ||
              (input.value && input.value !== text)) throw Error('Unexpected account field');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }, { text: value, secret: field === password }, { timeout });
      } else {
        await field.fill(value, { timeout });
      }
    }
    catch (error) {
      // Playwright's fill call log can contain the credential itself.
      const safe = new Error('Samsung Account field could not be populated.');
      if (error.name === 'TimeoutError') safe.name = 'TimeoutError';
      throw safe;
    }
  }
  // Samsung can replace an input while hydrating the form. A successful
  // fill() does not prove the current field still carries that value.
  async function verifyField(field, kind) {
    assertOrigin();
    const expected = configured()[kind];
    if (!expected) throw reviewRequired();
    const read = () => field.inputValue({timeout:1500});
    const matches = value => kind === 'email'
      ? value.trim().toLowerCase() === expected.trim().toLowerCase()
      : value === expected;
    const value = await read();
    if (matches(value)) return;
    if (value || (kind === 'email' ? emailRestored : passwordRestored)) throw reviewRequired();
    if (kind === 'email') emailRestored = true;
    else passwordRestored = true;
    await populate(field, expected);
    if (!matches(await read())) throw reviewRequired();
    report('configured ' + kind + ' restored after form reset');
  }
  const returned = () => {
    if (page.isClosed()) return true;
    try { const url = new URL(page.url()); return url.protocol === 'https:' && url.hostname === hostname && new RegExp(`^/${market}(?:/|$)`).test(url.pathname) && !/(?:^|\/)(?:login|callback|oauth)(?:\/|$)/i.test(url.pathname); }
    catch { return false; }
  };
  const deadline = now() + timeout;
  // An invisible reCAPTCHA badge is present throughout legitimate sign-in.
  // It is not an interactive checkbox or proof that a challenge is pending.
  // Visual challenges remain independently detected, including invisible-v3
  // challenges that are presented after clicking Next or Sign in.
  const checkboxFrames='iframe[title="reCAPTCHA" i]:not(.grecaptcha-badge iframe):not([src*="size=invisible"])';
  const captchaGate=async()=>{
    const visual=await page.locator('iframe[title*="challenge" i], iframe[title*="desaf" i], iframe[src*="bframe"]').filter({visible:true}).count();
    const count=await page.locator(checkboxFrames).filter({visible:true}).count();
    let pending=visual+count;
    if(pending&&!visual) {
      let completed=count>0&&count<=8;
      for(let index=0;index<Math.min(count,8);index++)try{
        const frames=page.frameLocator(checkboxFrames+':visible');
        const frame=index===0?frames.first():frames.nth(index);
        const checked=await frame.getByRole('checkbox',{includeHidden:true}).getAttribute('aria-checked',{timeout:1000});
        if(checked!=='true')completed=false;
      }catch{completed=false;}
      if(completed)pending=0;
    }
    return {pending};
  };
  const humanGate = async () => {
    const mfa = await page.getByText(/Two-step verification|Verification code|c[oó]digo de verificaci[oó]n|Verificaci[oó]n en dos pasos/i).first().isVisible();
    if (mfa) return 'mfa';
    return (await captchaGate()).pending ? 'captcha' : '';
  };
  async function awaitHuman(gate = 'captcha') {
    if (!humanReported) {
      const action = gate === 'mfa' ? 'MFA' : 'CAPTCHA';
      report(`HUMAN_REQUIRED ${action} · CAPTCHA/MFA requires human completion in this window. Login pausado até a verificação manual. Não abra outro refresh.`);
    }
    humanReported=true;
    human=true;
    await pause(250);
  }
  try {
  while (now() < deadline) {
    if (returned()) return;
    // The provider may replace its document with about:blank while returning
    // from verification. Wait within the same deadline; never fill there.
    if (page.url() === 'about:blank') { await pause(250); continue; }
    const url = new URL(page.url());
    if (url.protocol !== 'https:') throw new Error('Samsung Account login requires HTTPS; no credentials were submitted.');
    if (url.origin !== accountOrigin) {
      // OAuth can briefly be on a staging callback, but credentials may only
      // ever be filled on the official Samsung Account host.
      if (url.hostname !== hostname && !url.hostname.endsWith('.ecom-stg.samsung.com')) throw new Error('Samsung Account reached an unexpected host; no credentials were submitted there.');
      await pause(250); continue;
    }
    if (/^\/iam\/blocked(?:\/|$)/i.test(url.pathname)) {
      const error = new Error('SAMSUNG_ACCOUNT_SECURITY_BLOCKED: Samsung Account denied access. Review the official security page; no credential action was repeated.');
      error.code = 'AUTH_SECURITY_BLOCKED';error.exitCode = 78;throw error;
    }
    if (/^\/iam\/error(?:\/|$)/i.test(url.pathname)) {
      const authorizationClosed = await closeRejectedAccountWindow(page).catch(()=>false);
      const error = new Error('AUTHORIZATION_EXPIRED: Samsung Account rejected the current authorization. No credential step will be repeated on this error page; start a fresh authorized refresh.');
      error.code = 'AUTH_PROVIDER_ERROR';
      error.authorizationClosed = authorizationClosed;
      error.exitCode = authorizationClosed && !passwordSubmitted ? 76 : 78;
      throw error;
    }
    const challenge = await humanGate();
    if (challenge === 'mfa') { await awaitHuman(challenge); continue; }
    let formAction='';
    try {
    // A reCAPTCHA can be visible alongside the normal credentials form.
    // Populate the email once, but leave the password and submission until
    // the human completes the challenge. Never populate an MFA form.
    if (!resumeOnly && !passwordSubmitted && await email.isVisible() &&
        ((!emailSubmitted&&!emailFilled)||((emailChallengePending||human)&&!emailRestored&&(formAction='email-read',await email.inputValue({timeout:1500}))===''))) {
      if (!configured().email) throw new Error('Configured Samsung Account email is unavailable.');
      if (emailFilled) emailRestored=true;
      else {
        formAction='email-read';
        const previous = (await email.inputValue({timeout:1500})).trim();
        if (previous && previous.toLowerCase() !== configured().email.trim().toLowerCase()) throw reviewRequired();
      }
      formAction='email-fill';
      await populate(email,configured().email); emailFilled = true;formAction='';
      report('configured email populated');
      // Entering the ID can mount a new CAPTCHA or password step.
      // Re-observe the provider before entering a password or clicking Next.
      if (!challenge) { await pause(100); continue; }
    }
    if (challenge) {
      if(emailSubmitted&&!passwordSubmitted)emailChallengePending=true;
      await awaitHuman(); continue;
    }
    human = false; humanReported=false;
    if (url.pathname === '/iam/sign-in/status/terms') {
      if (privateTestInput) throw reviewRequired();
      // Only the observed mandatory terms/privacy gate; no marketing consent.
      if (!termsSubmitted) {
        for (const id of ['TC', 'PN']) {
          const control = page.locator('#' + id);
          // The policy route commits before Samsung mounts its form.
          await control.waitFor({ state: 'attached', timeout: 10000 });
          if (await control.count() !== 1) { const error = new Error('Samsung policy gate changed; manual review required.'); error.exitCode = 79; throw error; }
          if (!await control.isChecked()) await page.locator('label').filter({ has: control }).click({ timeout: 5000 });
          if (!await control.isChecked()) throw new Error('Samsung required policy selection was not confirmed.');
        }
        termsSubmitted = true;
        report('accepting required updated terms and privacy once; optional consent unchanged');
        await page.getByRole('button', { name: /^(?:Acepto|Accept|I agree)$/i }).click({ timeout: 10000 });
      }
      await pause(250); continue;
    }
    if (!passwordSubmitted && await email.isVisible() && !await password.isVisible() &&
        await page.getByText(/^El ID no es válido\.$/).first().isVisible()) {
      formAction='email-read';const value=(await email.inputValue({timeout:1500})).trim();formAction='';
      const expected=String(configured().email||'').trim();
      // A provider/autofill replacement can invalidate the ID after CAPTCHA.
      // Restore only the configured identity, once, before any password. Never
      // overwrite another valid email or resubmit an ID the provider rejected.
      if (!emailRestored && expected && value.toLowerCase()!==expected.toLowerCase() &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        formAction='email-fill';await populate(email,expected);formAction='';
        emailFilled=true;emailRestored=true;
        report('configured email restored after a rejected non-email replacement');
      } else {
        const rejected=new Error('Samsung Account rejected the visible ID; manual identity review required. No credential was resubmitted.');
        rejected.exitCode=79;throw rejected;
      }
    }
    if (!passwordSubmitted && emailFilled && await email.isVisible()) {
      formAction='email-read';
      await verifyField(email, 'email');
      formAction='';
    }
    if(emailChallengePending&&!emailChallengeContinued&&!passwordSubmitted&&await email.isVisible()&&!await password.isVisible()) {
      // Some provider forms keep the email step after Next triggers CAPTCHA.
      // A positively observed challenge->completed transition permits exactly
      // one continuation; a timeout/network failure never permits this click.
      assertOrigin();
      emailChallengeContinued=true;
      report('continuing the email step once after completed CAPTCHA');
      formAction='email-next';
      await emailNext().click({timeout:10000});
      formAction='';
      await pause(250);continue;
    }
    if (resumeOnly && !passwordSubmitted && !await password.isVisible() && !await email.isVisible()) {
      // Samsung replaces both fields during the legitimate SPA transition.
      // Wait within the existing deadline without repeating any action.
      await pause(250); continue;
    }
    if (resumeOnly && !passwordSubmitted && !await password.isVisible() && resumeEmailPhase==='NONE' && await email.isVisible()) {
      const pending = new Error('The retained Samsung login is not ready for a password-only continuation. No email or CAPTCHA action was repeated.');
      pending.exitCode = 79; throw pending;
    }
    if (!passwordSubmitted && !passwordFilled && await password.isVisible()) {
      if (!configured().password) throw new Error('Configured Samsung Account password is unavailable.');
      await populate(password,configured().password); passwordFilled = true;
      report('configured password populated');
      // Allow a DOM replacement or newly displayed human gate to settle.
      await pause(100); continue;
    }
    // Visibility can change between awaits while Samsung hydrates the form.
    // A newly visible field must return through its fill branch before submit.
    if (!passwordSubmitted && passwordFilled && await password.isVisible()) {
      await verifyField(password, 'password');
      if (emailFilled && await email.isVisible()) await verifyField(email, 'email');
      assertOrigin();
      report('completing the visible password step once');
      passwordSubmitted = true; // An ambiguous click is never submitted again on resume.
      await page.getByRole('button', { name: /^(?:Iniciar sesi[oó]n|Sign in|Continuar)$/i }).filter({ visible: true }).last().click({ timeout: 10000 });
    } else if ((!resumeOnly||resumeEmailPhase==='READY') && !emailSubmitted && !passwordSubmitted && emailFilled && await email.isVisible() && !await password.isVisible()) {
      assertOrigin();
      report('completing the visible email step once');
      emailSubmitted = true;
      formAction='email-next';
      await emailNext().click({timeout:10000});
      formAction='';
    }
    } catch (error) {
      if (returned()) return;
      if (error.exitCode===79) throw error;
      // Samsung can replace the email form during read, fill or Next.
      // Move forward only when the password step positively appeared;
      // this never repeats Next, a password submission or an unknown timeout.
      if(error.name==='TimeoutError'&&formAction.startsWith('email-')&&!passwordSubmitted&&await password.isVisible()) {
        report('email form replaced by password step; continuing without another email submit');
        await pause(250);continue;
      }
      // A provider challenge can appear between observing the form and clicking
      // Next. Preserve the human gate rather than retrying an ambiguous submit.
      if ((await captchaGate().catch(()=>({pending:0}))).pending) {
        if(emailSubmitted&&!passwordSubmitted)emailChallengePending=true;
        await awaitHuman();continue;
      }
      throw error;
    }
    await pause(250);
  }
  const error = new Error(human
    ? 'Samsung Account is awaiting human CAPTCHA/MFA. No credentials were retried and no session was marked READY.'
    : 'Samsung Account did not return before the bounded login wait. Inspect its window; credentials were not retried.');
  error.exitCode = human ? 79 : 1;
  throw error;
  } finally {
    try { log('AUTH_HANDOFF_AUDIT ' + JSON.stringify({ passwordAttempted: passwordSubmitted,emailPhase:passwordSubmitted?'NONE':emailChallengePending&&!emailChallengeContinued?'CHALLENGE':emailFilled&&!emailSubmitted?'READY':'NONE' })); } catch {}
  }
}
async function discardRejectedAccountPages(context) {
  const rejected = context.pages().filter(page => {
    if (page.isClosed()) return false;
    try {
      const url = new URL(page.url());
      return url.protocol === 'https:' && url.hostname === 'account.samsung.com' && /^\/iam\/error(?:\/|$)/i.test(url.pathname);
    } catch { return false; }
  });
  for (const page of rejected) {
    // A new refresh must obtain a new authorization from the storefront.
    // Keep Chrome alive; never discard a live CAPTCHA, MFA or login form.
    if (context.pages().filter(candidate => !candidate.isClosed()).length === 1) await context.newPage();
    await page.close();
  }
  return rejected.length;
}
module.exports = { completeAccountLogin, discardRejectedAccountPages, closeRejectedAccountWindow };
