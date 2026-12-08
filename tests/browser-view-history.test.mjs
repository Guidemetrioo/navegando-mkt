import test from 'node:test';
import assert from 'node:assert/strict';
import { connectViewHistory } from '../src/lib/browser-view-history.ts';
function browserPort(url = 'https://example.test/?origem=teste', state = { __NA: true }) {
  const entries = [{ state, url }]; let position = 0; const listeners = new Set();
  const browser = {
    location: { href: url },
    history: {
      get state() { return entries[position].state; },
      replaceState(state, _, url) { entries[position] = { state, url: String(url) }; browser.location.href = String(url); },
      pushState(state, _, url) { entries.splice(position + 1); entries.push({ state, url: String(url) }); position++; browser.location.href = String(url); },
      back() { if (position) { position--; browser.location.href = entries[position].url; listeners.forEach(fn => fn()); } },
      forward() { if (position + 1 < entries.length) { position++; browser.location.href = entries[position].url; listeners.forEach(fn => fn()); } },
    },
    addEventListener(_, fn) { listeners.add(fn); }, removeEventListener(_, fn) { listeners.delete(fn); },
  };
  return { browser, entries, listeners };
}
test('back and forward restore categories without creating navigation loops', () => {
  const { browser, entries } = browserPort(); let views;
  const connection = connectViewHistory(browser, 'user', () => true, next => { views = next; });
  connection.sync(['home', 'mes']); connection.sync(['home', 'mes', 'briefing']);
  connection.back(); assert.deepEqual(views, ['home', 'mes']);
  connection.sync(views); assert.equal(entries.length, 3);
  browser.history.forward(); assert.deepEqual(views, ['home', 'mes', 'briefing']);
  assert.equal(browser.history.state.__NA, true);
  assert.equal(new URL(browser.location.href).searchParams.get('origem'), 'teste');
});
test('new navigation after back drops forward branch and repeated clicks do not add entries', () => {
  const { browser, entries } = browserPort();
  const connection = connectViewHistory(browser, 'user', () => true, () => {});
  connection.sync(['home', 'mes']); connection.sync(['home', 'mes', 'ponto']);
  connection.back(); connection.sync(['home', 'mes', 'briefing']); connection.sync(['home', 'mes', 'briefing']);
  assert.equal(entries.length, 3); assert.equal(new URL(browser.location.href).searchParams.get('tela'), 'briefing');
});
test('unknown and forbidden URL categories fall back to home', () => {
  for (const view of ['not-a-module', 'financeiro']) {
    const { browser } = browserPort('https://example.test/?tela=' + view); let views;
    connectViewHistory(browser, 'model', view => view !== 'financeiro', next => { views = next; });
    assert.deepEqual(views, ['home']);
  }
});
test('reload restores allowed category and cleanup removes popstate listener', () => {
  const { browser, listeners } = browserPort('https://example.test/?tela=briefing'); let views;
  const connection = connectViewHistory(browser, 'user', () => true, next => { views = next; });
  assert.deepEqual(views, ['briefing']); connection.dispose(); assert.equal(listeners.size, 0);
});
test('history from another employee cannot restore their screen stack', () => {
  const { browser } = browserPort('https://example.test/', { navegandoNavigation: { owner: 'other', views: ['home', 'financeiro'] } }); let views;
  connectViewHistory(browser, 'user', () => true, next => { views = next; }); assert.deepEqual(views, ['home']);
});
