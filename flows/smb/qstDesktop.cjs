const { test, expect } = require('@playwright/test');

// Run inside the real storefront document. Never return customer text,
// input values, asset URLs, cross-origin frame contents or credentials.
function inspectLayout(waitFor = null) {
  const visible = node => {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < innerWidth &&
      node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
  };
  // CO S2 injects one 1x1 tracking beacon into body at Contact and a second
  // at Delivery. Keep their loading state separate from storefront images.
  const telemetryPixels = [];
  const images = [...document.images].filter(visible).filter(img => {
    if (window.location?.origin !== 'https://stg2.shop.samsung.com' || window.location.pathname !== '/co/checkout/one' ||
        img.parentElement !== document.body || img.alt || img.title || img.className ||
        !(img.currentSrc || img.src).startsWith('https://tracking.linksegurohike.com/')) return true;
    const rect = img.getBoundingClientRect();
    if (rect.width !== 1 || rect.height !== 1) return true;
    telemetryPixels.push({ complete: img.complete, loaded: Boolean(img.naturalWidth && img.naturalHeight) });
    return false;
  });
  const broken = images.filter(img => !img.complete || !img.naturalWidth || !img.naturalHeight);
  const imageDistortions = [];
  images.forEach((img, index) => {
    const style = getComputedStyle(img);
    if (style.objectFit !== 'fill' || !img.naturalWidth || !img.naturalHeight) return;
    const w = img.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const h = img.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    // Allow one CSS pixel of rounding in either rendered dimension.
    if (Math.abs(w * img.naturalHeight - h * img.naturalWidth) > img.naturalHeight + img.naturalWidth) {
      imageDistortions.push({ index, naturalWidth:img.naturalWidth, naturalHeight:img.naturalHeight, width:w, height:h });
    }
  });
  const text = document.body.innerText;
  const footer = [...document.querySelectorAll('footer, [role=contentinfo]')].filter(visible);
  const copyright = footer.some(node => {
    const match = node.innerText.replace(/\s+/g,' ').match(
      /(?:copyright|©)\s*(?:©\s*)?(?:(\d{4})\s*[-–]\s*)?(\d{4})\s+Samsung\b/i
    );
    if (!match) return false;
    const first = Number(match[1] || match[2]);
    const last = Number(match[2]);
    return first >= 1900 && first <= last && last <= new Date().getFullYear();
  });
  const overflow = document.documentElement.scrollWidth > innerWidth + 1;
  const residue = /\{\{[^{}]{1,120}\}\}|\b(?:undefined|NaN|Lorem ipsum)\b|(?:checkout|cart)\.multi\.[\w.]+/.test(text);
  const clipped = [...document.querySelectorAll('h1,h2,h3,button,label')].filter(visible).filter(el => {
    const style = getComputedStyle(el);
    if (!el.innerText.trim() || !['hidden','clip'].includes(style.overflowX) ||
        style.textOverflow === 'ellipsis' || el.scrollWidth <= el.clientWidth + 1) return false;
    // Non-text child boxes, e.g. a button ripple or an offscreen accessibility
    // label, contribute to scrollWidth even when all visible glyphs fit.
    const bounds = el.getBoundingClientRect();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      if (!textNode.nodeValue.trim() || !visible(textNode.parentElement)) continue;
      const owner = getComputedStyle(textNode.parentElement);
      if (owner.clip !== 'auto' || owner.clipPath !== 'none' || owner.textOverflow === 'ellipsis') continue;
      range.selectNodeContents(textNode);
      if ([...range.getClientRects()].some(r => r.width && r.height &&
          (r.left < bounds.left - 1 || r.right > bounds.right + 1))) return true;
    }
    return false;
  });
  if (waitFor && (images.some(img => !img.complete) || (waitFor.images && !images.length) ||
      (waitFor.copyright && !copyright))) return false;
  // A completed <img> can still have zero intrinsic dimensions. Only record
  // response status when exposed by the browser, never the resource name.
  const imageFailures = broken.map(img => {
    const source = img.currentSrc || (img.getAttribute('src')?.trim() ? img.src : '');
    const timing = source && img.complete
      ? performance.getEntriesByName(source, 'resource').filter(item => item.initiatorType === 'img').at(-1)
      : null;
    const status = timing?.responseStatus || null;
    const reason = !img.complete ? 'pending' : !source ? 'missing-source'
      : status >= 400 ? 'http-error' : 'unusable-image';
    return { index: images.indexOf(img), reason, status };
  });
  // Collect candidates at the document's right edge only once per failing
  // snapshot. Off-canvas slides can extend far beyond the real scroll area.
  // Use structural positions only, never DOM attributes or rendered text.
  const overflowBoxes = [];
  if (overflow && !waitFor) {
    const edge = document.documentElement.scrollWidth;
    for (const el of document.querySelectorAll('body *')) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || Math.abs(rect.right + window.scrollX - edge) > 1 ||
          !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) continue;
      const path = [];
      for (let node = el; node && node !== document.body; node = node.parentElement) {
        path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node) + 1);
      }
      overflowBoxes.push({ tag:el.tagName, path, left:Math.round(rect.left + window.scrollX),
        top:Math.round(rect.top + window.scrollY), width:Math.round(rect.width), height:Math.round(rect.height) });
      if (overflowBoxes.length === 8) break;
    }
  }
  const boxes = [...document.querySelectorAll('h1,h2,h3,h4,p,img,button,label,input,a,li,dt,dd,td,th,span,video')]
    .filter(visible).map(el => el.getBoundingClientRect()).sort((a,b) => a.top - b.top);
  let previous = boxes[0]?.bottom || 0;
  let largestGap = 0;
  for (const box of boxes) {
    largestGap = Math.max(largestGap,box.top - previous);
    previous = Math.max(previous,box.bottom);
  }
  return { width:innerWidth, height:innerHeight, images:images.length, broken:broken.map(img=>images.indexOf(img)), imageFailures, telemetryPixels,
    stretched:imageDistortions.map(item=>item.index), imageDistortions, footer:footer.length, copyright, overflow, overflowBoxes, residue,
    clipped:clipped.length, clippedBoxes:clipped.map(el=>[el.tagName,el.clientWidth,el.scrollWidth,el.clientHeight]),
    scrollWidth:document.documentElement.scrollWidth, overflowX:getComputedStyle(document.documentElement).overflowX,
    rootWidth:document.documentElement.clientWidth, visualViewportWidth:window.visualViewport?.width,
    touch:navigator.maxTouchPoints > 0, largestGap:Math.round(largestGap), visibleElements:boxes.length };
}

function problems(stage, data, { mobile = false, nativeViewport } = {}) {
  const issues = [];
  const expected = mobile ? { width:390, height:844 } : nativeViewport ?? { width:1440, height:900 };
  if (data.width !== expected.width || data.height !== expected.height || data.overflow ||
      (!mobile && (data.width < 1024 || data.height < 600))) issues.push('viewport');
  if (mobile && !data.touch) issues.push('touch');
  if (data.broken.length) issues.push('broken images');
  if (data.stretched.length) issues.push('distorted images');
  if (data.residue || data.clipped) issues.push('unexpected or clipped text');
  if (data.largestGap > data.height) issues.push('empty viewport between sections');
  if (!mobile && !data.copyright) issues.push('copyright');
  if (!data.images && ['home','pdp','cart'].includes(stage)) issues.push('missing images');
  return issues;
}

function desktopJourney(page, info, config, { mobile = false } = {}) {
  const device = mobile ? 'mobile' : 'desktop';
  const checks = [];
  let nativeViewport;
  const observe = stage => test.step('Verify ' + device + ' layout and images on ' + stage, async () => {
    const current = new URL(page.url());
    if (current.origin !== config.baseUrl.origin || !current.pathname.startsWith(config.baseUrl.pathname)) throw Error('DESKTOP_STOREFRONT_SCOPE');
    // A headed window has browser chrome and an OS taskbar. Measure its
    // content area once and require all seven pages to retain that size.
    if (!mobile && page.viewportSize() === null && !nativeViewport) {
      nativeViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    }
    await page.evaluate(async () => {
      // Trigger native lazy loading without altering the DOM or image sources.
      const scroll = async y => {
        window.scrollTo({top:y,behavior:'instant'});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      };
      const top = window.scrollY;
      const height = document.documentElement.scrollHeight;
      for (let y=0;y<height;y+=Math.max(1,Math.floor(innerHeight * .8))) await scroll(y);
      await scroll(top);
      await document.fonts.ready;
    });
    // Poll the very same checks used by the assertion. An offscreen carousel
    // slide must not control readiness, nor can a pending visible asset pass.
    const ready = await page.waitForFunction(inspectLayout, {
      images: ['home','pdp','cart'].includes(stage), copyright: !mobile,
    }, { timeout: 20000, polling: 500 }).then(async handle => {
      await handle.dispose();
      return true;
    },error => {
      if(error.name !== 'TimeoutError') throw error;
      return false;
    });
    const data = await page.evaluate(inspectLayout);
    const result = { stage, ready, ...data, nativeViewport, issues:problems(stage,data,{ mobile, nativeViewport }) };
    checks.push(result);
    await info.attach(device + '-' + stage, {body:JSON.stringify(result),contentType:'application/json'});
    const mask = [page.locator('input:visible,textarea:visible,[contenteditable=true]:visible,iframe:visible,[data-sensitive]'),
      page.getByText(/[^\s@]+@[^\s@]+\.[^\s@]+/)];
    await info.attach(device + '-' + stage + '-screen', {body:await page.screenshot({fullPage:true,mask,animations:'disabled'}),contentType:'image/png'});
  });
  function verify() {
    expect(checks.map(c => c.stage)).toEqual(['home','pdp','cart','guest','contact','delivery','payment']);
    expect(checks.filter(c => c.issues.length).map(c => [c.stage,c.issues]),device + ' visual findings by page').toEqual([]);
  }
  return { observe, verify };
}
module.exports = { desktopJourney, inspectLayout, problems };
