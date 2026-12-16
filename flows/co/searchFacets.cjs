// An unrelated, suspended tab can stall Playwright's browser-wide CDP attach.
// Own one blank tab in the existing PreQA profile. Never touch other targets.
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

async function withSearchTab(run) {
  const endpoint = new URL(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223');
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(endpoint.hostname) ||
      endpoint.pathname !== '/' || endpoint.username || endpoint.password || !endpoint.port) {
    throw Error('Expected a local PreQA Chrome endpoint');
  }
  const request = (path, method = 'GET') => fetch(endpoint.origin + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const response = await request('/json/new?about:blank', 'PUT');
  if (!response.ok) throw Error('Could not open PreQA search tab');
  const target = await response.json();
  if (!/^[a-f0-9]+$/i.test(target.id) || target.type !== 'page' || target.url !== 'about:blank')
    throw Error('Unexpected PreQA tab identity');
  let socket;
  try {
    socket = new WebSocket('ws://' + endpoint.host + '/devtools/page/' + target.id);
    await once(socket, 'open', { signal: AbortSignal.timeout(15000) });
    let serial = 0;
    async function send(method, params = {}) {
      const id = ++serial;
      const signal = AbortSignal.timeout(15000);
      socket.send(JSON.stringify({ id, method, params }));
      while (true) {
        const [event] = await once(socket, 'message', { signal });
        const reply = JSON.parse(event.data);
        if (reply.id !== id) continue;
        if (reply.error) throw Error('PreQA command failed at ' + method);
        return reply.result;
      }
    }
    async function read(fn) {
      const reply = await send('Runtime.evaluate', { expression: '(' + fn.toString() + ')()', returnByValue: true });
      if (reply.exceptionDetails) throw Error('Could not inspect PreQA ' + fn.name);
      return reply.result.value;
    }
    async function click(point) {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
        await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
    async function screenshot() {
      const result = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(result.data, 'base64');
    }
    return await run({ send, read, click, screenshot });
  } finally {
    try { socket?.close(); } finally {
      const closed = await request('/json/close/' + target.id);
      if (!closed.ok && closed.status !== 404) throw Error('Could not close the PreQA search tab');
    }
  }
}

async function until(read, check, description) {
  const end = Date.now() + 60000;
  do {
    const value = await read(check);
    if (value) return value;
    await delay(350);
  } while (Date.now() < end);
  throw Error('PreQA CO did not show ' + description);
}

async function search({ send, read, click }) {
  await send('Page.navigate', { url: 'https://p6-pre-qa2.samsung.com/co/' });
  const magnifier = await until(read, function magnifier() {
    if (location.origin !== 'https://p6-pre-qa2.samsung.com' || location.pathname !== '/co/' ||
        document.readyState !== 'complete') return;
    const el = [...document.querySelectorAll('button.gnb__search-btn-js')].find(e => e.offsetWidth);
    if (!el) return;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, 'the home page magnifier');
  await click(magnifier);
  await until(read, () => document.activeElement?.id === 'gnb-search-keyword', 'the focused search box');
  await send('Input.insertText', { text: 'refrigerador' });
  const submit = await until(read, function submit() {
    const el = document.querySelector('button.srd19-gnb-search__btn-search');
    if (!el?.offsetWidth || document.querySelector('#gnb-search-keyword')?.value !== 'refrigerador') return;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, 'the refrigerator query');
  await click(submit);
}

function listing() {
  if (location.origin !== 'https://p6-pre-qa2.samsung.com' || location.pathname !== '/co/aisearch/' ||
      new URLSearchParams(location.search).get('searchvalue') !== 'refrigerador') return;
  const total = document.querySelector('.aisearch-top__filter--pc .aisearch-top__result');
  const labels = [...document.querySelectorAll('label[for^="Capacidad"]')].filter(el =>
    el.offsetWidth && /^\d+\s*L$/i.test(el.innerText.trim()));
  const cards = [...document.querySelectorAll('.aisearch__item .aisearch-product')].filter(e => e.offsetWidth);
  if (!total?.offsetWidth || !labels.length || !cards.length) return;
  const label = labels.find(el => el.control?.checked) || labels[0];
  const rect = label.getBoundingClientRect();
  return {
    count: Number(total.innerText.match(/\d+/)?.[0]),
    capacity: label.innerText.trim(),
    checked: label.control?.checked,
    left: rect.right <= cards[0].getBoundingClientRect().left,
    capacities: cards.map(card => card.querySelector('.aisearch-product__capacity-wrap .is-checked .option-selector-v3__size-text')?.innerText.trim()),
  };
}

async function filter({ read, click }) {
  const point = await until(read, function capacity() {
    const el = [...document.querySelectorAll('label[for^="Capacidad"]')].find(e =>
      e.offsetWidth && /^\d+\s*L$/i.test(e.innerText.trim()));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const x = r.x + 12, y = r.y + r.height / 2;
    if (el.contains(document.elementFromPoint(x, y))) return { x, y };
  }, 'a clickable capacity');
  await click(point);
}

module.exports = { withSearchTab, search, listing, filter };
