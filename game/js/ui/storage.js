// Sparfiler: via launcherns server (riktiga filer), annars webbläsarens lagring.
import { tr } from '../i18n.js';
let info = null;

export async function serverInfo() {
  if (info) return info;
  try {
    const r = await fetch('/api/info', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    info = await r.json();
  } catch {
    info = { server: false };
  }
  return info;
}

async function api(path, options = {}) {
  const i = await serverInfo();
  const r = await fetch(path, { cache: 'no-store', ...options, headers: { 'X-SinMayor-Token': i.token, ...(options.headers || {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || tr`Serverfel ${r.status}`);
  return body;
}

const KEY = 'sinmayor:save:';

export async function listSaves() {
  if ((await serverInfo()).server) return (await api('/api/saves')).saves;
  return Object.keys(localStorage).filter((k) => k.startsWith(KEY)).map((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    return { slot: k.slice(KEY.length), meta: d.meta };
  }).sort((a, b) => (b.meta?.saved || 0) - (a.meta?.saved || 0));
}

export async function saveGame(slot, meta, state) {
  const data = JSON.stringify({ meta: { ...meta, saved: Date.now() }, state });
  if ((await serverInfo()).server) await api(`/api/saves/${encodeURIComponent(slot)}`, { method: 'PUT', body: data });
  else localStorage.setItem(KEY + slot, data);
}

export async function loadGame(slot) {
  if ((await serverInfo()).server) return (await api(`/api/saves/${encodeURIComponent(slot)}`)).state;
  return JSON.parse(localStorage.getItem(KEY + slot)).state;
}

export async function deleteSave(slot) {
  if ((await serverInfo()).server) await api(`/api/saves/${encodeURIComponent(slot)}`, { method: 'DELETE' });
  else localStorage.removeItem(KEY + slot);
}

export async function toggleFullscreen() {
  if ((await serverInfo()).window) await api('/api/fullscreen', { method: 'POST' });
}

export async function quitLauncher() {
  await api('/api/quit', { method: 'POST' });
}
