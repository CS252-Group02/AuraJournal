// Start AuraJournal with npm start first. This makes live Groq calls with fictional text.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { launchBrowser } from '../tests/helpers/browser.js';

const web = 'http://localhost:5173';
const api = 'http://localhost:8000';
const binary = process.env.BROWSER_BIN || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(existsSync);

if (!binary) throw new Error('Set BROWSER_BIN to a Chromium executable.');

const browser = await launchBrowser(binary);
const evaluate = browser.evaluate;
let registered = false;

function request(path, method = 'GET', body) {
  return evaluate(`window.reflectionSmokeRequest(${JSON.stringify(path)}, ${JSON.stringify(method)}, ${JSON.stringify(body)})`);
}

async function send(message, locale, label) {
  await browser.waitFor("document.querySelector('textarea#chat-draft:not(:disabled)')");
  const before = await evaluate('window.reflectionSmokeTurns.length');
  await evaluate(`(() => {
    const language = document.querySelector('.chat-composer select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(language, ${JSON.stringify(locale)});
    language.dispatchEvent(new Event('change', { bubbles: true }));
    const draft = document.querySelector('#chat-draft');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(draft, ${JSON.stringify(message)});
    draft.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await browser.waitFor("document.querySelector('.chat-composer button[type=submit]:not(:disabled)')");
  await evaluate("document.querySelector('.chat-composer button[type=submit]').click()");
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline && await evaluate('window.reflectionSmokeTurns.length') === before) await delay(200);
  const response = await evaluate(`window.reflectionSmokeTurns[${before}]`);
  assert.ok(response, `${label} did not return before the smoke timeout`);
  console.log(`${label} HTTP ${response.status} ${response.body?.code || response.body?.outcome || ''}`);
  assert.equal(response.status, 200, `${label}: ${response.body?.code || response.body?.detail || 'No response detail'}`);
  assert.equal(response.locale, locale);
  assert.equal(response.body.outcome, 'reflection');
  await browser.waitFor(`document.querySelector('#chat-draft')?.value === '' && document.querySelector('.chat-messages')?.innerText.includes(${JSON.stringify(response.body.reply)})`);
  return response.body;
}

try {
  await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const origin = ${JSON.stringify(api)};
    const fetchOriginal = window.fetch;
    window.reflectionSmokeTurns = [];
    window.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname.startsWith('/api/') && url.origin !== origin) throw Error('The smoke test uses only the local API.');
      const response = await fetchOriginal(input, options);
      if (url.origin === origin && url.pathname.endsWith('/turns')) {
        const body = await response.clone().json().catch(() => null);
        window.reflectionSmokeTurns.push({ status: response.status, body, locale: JSON.parse(options.body).locale });
      }
      return response;
    };
    window.reflectionSmokeRequest = async (path, method, body) => {
      const response = await window.fetch(origin + path, { method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-AuraJournal-CSRF': '1' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json().catch(() => null) };
    };
  })()` });
  await browser.call('Page.navigate', { url: `${web}/login` });
  await browser.waitFor("location.pathname === '/login' && document.querySelector('#email')");
  const signup = await request('/api/auth/register', 'POST', {
    email: `reflection-smoke-${randomUUID()}@example.com`, password: `Fictional-smoke-${randomUUID()}`,
  });
  assert.equal(signup.status, 201, 'Could not register the disposable account');
  registered = true;
  const entry = await request('/api/entries', 'POST', {
    journal_date: '2024-02-29',
    content: 'I rehearsed with Linh in an empty room. I paused between slides and replaced a list with one diagram.',
  });
  assert.equal(entry.status, 201);
  await browser.call('Page.navigate', { url: `${web}/reflection-chat` });
  await browser.waitFor("document.querySelector('.chat-empty button')");
  await evaluate("document.querySelector('.chat-empty button').click()");
  const english = await send('I took a walk after a meeting. Help me reflect on what I noticed.', 'en', 'English');
  await evaluate("document.querySelector('.chat-journal-access input').click()");
  await browser.waitFor("document.querySelector('.chat-journal-access input:checked:not(:disabled)')");
  const vietnamese = await send('Giúp mình nhìn lại cách tập thuyết trình với Linh ngày 2024-02-29.', 'vi', 'Vietnamese');
  assert.ok(vietnamese.sources.some(source => source.entry_id === entry.body.id), 'Expected a citation to the fictional journal');
  const mixed = await send('What did I do differently lúc tập với Linh? Mình muốn nhìn lại trải nghiệm đó.', 'vi', 'Mixed-language follow-up');

  const chatId = await evaluate("location.pathname.split('/').at(-1)");
  await browser.call('Page.reload');
  await browser.waitFor(`document.querySelector('.chat-messages')?.innerText.includes(${JSON.stringify(mixed.reply)})`);
  const saved = await request(`/api/reflection-chats/${chatId}`);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.turns.map(turn => turn.turn_id), [english, vietnamese, mixed].map(turn => turn.turn_id));
  console.log('All three turns appeared in the browser and persisted after reload.');
} finally {
  try {
    if (registered) {
      const cleanup = await request('/api/auth/me', 'DELETE', { confirmation: 'DELETE' });
      assert.equal(cleanup.status, 204, 'Disposable account cleanup failed');
    }
  } finally {
    await browser.close();
  }
}
