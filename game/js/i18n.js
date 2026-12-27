// Språkval. Svenska står i koden, engelska slås upp i lang/en.js.
import { EN } from './lang/en.js';

const KEY = 'sinmayor:lang';
function stored() {
  try { return globalThis.SINMAYOR_LANG || localStorage.getItem(KEY); } catch { return null; }
}
export const lang = stored() === 'en' ? 'en' : 'sv';
export const locale = lang === 'en' ? 'en-US' : 'sv-SE';

// Bytet gäller efter att sidan laddats om
export const setLang = (value) => localStorage.setItem(KEY, value);

// tr('text') eller tr`text ${värde}`. Saknas en översättning visas svenskan.
export function tr(text, ...values) {
  const key = typeof text === 'string' ? text : text.join('{}');
  const out = lang === 'en' && Object.hasOwn(EN, key) ? EN[key] : key;
  if (typeof text === 'string') return out;
  let next = 0;
  return out.replace(/\{(\d*)\}/g, (m, n) => String(values[n === '' ? next++ : Number(n)]));
}

// Fasta texter i index.html
export function translatePage(root = document.body) {
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (text) node.textContent = node.textContent.replace(text, tr(text));
  }
  for (const el of root.querySelectorAll('[title]')) el.title = tr(el.title);
  for (const el of root.querySelectorAll('noscript')) el.textContent = tr(el.textContent.trim());
}

// Meddelandet från launchern kommer på svenska
export function launcherText(text) {
  const updated = text.match(/^Uppdaterat till senaste versionen \((.*)\)\.$/);
  return updated ? tr`Uppdaterat till senaste versionen (${updated[1]}).` : tr(text);
}
