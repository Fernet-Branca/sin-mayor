// Spelloop, inmatning, byggmeny, HUD och startmeny.
import { tr, locale, lang, setLang, translatePage, launcherText } from './i18n.js';
import { BUILDINGS, CATEGORIES } from './data/buildings.js';
import { DIFFICULTIES, CHAPTERS } from './data/content.js';
import { EVENTS } from './data/events.js';
import * as S from './sim/state.js';
import { day, isIllegal } from './sim/sim.js';
import { choose, choiceCost, affordable } from './sim/events.js';
import { stars } from './sim/underworld.js';
import { createRenderer, thumbnail, getAtlas } from './gfx/render.js';
import { campaignOpen } from './sim/campaign.js';
import { PANELS, esc, money, bar, mood, citizenCard } from './ui/panels.js';
import * as store from './ui/storage.js';
import { createAudio } from './audio/audio.js';
import { INCIDENTS, UNITS, unitCount, incidentOptions, handleIncident } from './sim/incidents.js';
import { DECISIONS, TARGETS, decisionChoices, decide } from './sim/heists.js';
import { ATTACKS, defenceChoices, defend, newBoss, moveBoss, walkTo, visit, venue, setHome, interact } from './sim/boss.js';
import { EMOTIONS } from './sim/people.js';
import { STYLES } from './audio/music.js';

const $ = (sel) => document.querySelector(sel);
const audio = createAudio();
let seen = { news: null, event: null, chapter: 0, election: null, over: false };
const view = $('#view');
globalThis.boot?.step(60, 'Ritar pixelkonsten …', 'Drawing the pixel art …');
await globalThis.boot?.paint();
getAtlas();
globalThis.boot?.step(85, 'Startar grafiken …', 'Starting the graphics …');
await globalThis.boot?.paint();
let renderer;
try {
  renderer = createRenderer(view);
} catch (err) {
  throw new Error(tr`Grafiken kunde inte startas: ${err.message}`);
}
// Trasiga inställningar får aldrig stoppa starten
let gfxSettings = {};
try { gfxSettings = JSON.parse(localStorage.getItem('sinmayor:gfx')) || {}; } catch { /* börja om med standardvärden */ }
const ui = { follow: false, plan: null, tool: null, hover: null, hoverError: null, overlay: '', paused: false, speed: 1, panel: null, menu: true, selected: null, selectedCitizen: null, category: 'infra', drag: null, quality: 'high', daytime: 'auto', weather: 'auto' };
let game = S.newGame({ seed: 12345 });
let started = false;
let acc = 0, last = performance.now();
const SECONDS_PER_DAY = 1.2;

// Nyheter börjar med en symbol som avgör vilket ljud som hörs.
const NEWS_SOUNDS = [['🔥', 'alarm'], ['🚔', 'siren'], ['🚨', 'alarm'], ['💥', 'crash'], ['🔫', 'gunshot'], ['💀', 'gunshot'], ['💰', 'cash'], ['🤝', 'cash'], ['✅', 'goal'], ['❌', 'lose'], ['❗', 'alarm'], ['✨', 'goal'], ['🧯', 'goal'], ['🏛️', 'event'], ['🪧', 'lose']];

const markSeen = () => { seen = { news: game.news[0] || null, event: game.event, chapter: game.chapter, election: game.election.result?.day ?? null, campaign: campaignOpen(game) ? game.election.day : null, over: !!game.gameOver }; };

function listen() {
  if (game.news[0] !== seen.news) {
    for (const n of game.news) {
      if (n === seen.news) break;
      const hit = NEWS_SOUNDS.find(([icon]) => n.text.startsWith(icon));
      if (hit) audio.play(hit[1]);
    }
  }
  if (game.event && game.event !== seen.event) audio.play('event');
  if (game.chapter > seen.chapter) audio.play('goal');
  const vote = game.election.result;
  if (vote && vote.day !== seen.election) {
    audio.play(vote.won ? 'win' : 'lose');
    if (!vote.won) openPanel('politics'); // visa direkt vad förlusten innebär
  }
  if (game.gameOver && !seen.over) audio.play('lose');
  // som i Tropico: valrörelsen öppnar kampanjfönstret av sig själv
  else if (!game.gameOver && campaignOpen(game) && seen.campaign !== game.election.day) { audio.play('event'); openPanel('campaign'); }
  markSeen();
}

function muteButton() {
  $('#mute').textContent = audio.settings.muted ? '🔇' : '🔊';
}
function toggleMute() {
  audio.unlock();
  audio.set('muted', !audio.settings.muted);
  if (audio.settings.muted) audio.suspend(); else audio.resume();
  muteButton();
}

function toast(text) {
  if (!text) return;
  const d = document.createElement('div');
  d.textContent = text;
  $('#toasts').append(d);
  setTimeout(() => d.remove(), 3500);
}

// ---------- Byggmeny ----------
const thumbs = new Map();
const thumb = (id) => thumbs.get(id) || thumbs.set(id, thumbnail(id)).get(id);
function buildMenu() {
  $('#cats').innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === ui.category ? 'on' : ''}" title="${c.name}">${c.icon}<span>${c.name}</span></button>`).join('');
  const box = $('#items');
  box.innerHTML = '';
  for (const def of Object.values(BUILDINGS).filter((d) => d.cat === ui.category)) {
    const locked = game.mode !== 'sandbox' && S.maxPop(game) < def.unlock;
    const btn = document.createElement('button');
    btn.className = `item${ui.tool === def.id ? ' on' : ''}${locked ? ' locked' : ''}`;
    btn.dataset.type = def.id;
    btn.append(thumb(def.id));
    btn.insertAdjacentHTML('beforeend', `<b>${def.name}</b><span>${locked ? tr`🔒 ${def.unlock} inv.` : money(S.buildCost(game, def.id))}</span>`);
    box.append(btn);
  }
}

function describe(def) {
  const out = [def.desc, tr`Bygg ${money(S.buildCost(game, def.id))} · drift ${money(def.upkeep)}/mån · ${def.size}×${def.size}`];
  const f = [];
  if (def.homes) f.push(tr`${def.homes} bostäder`);
  if (def.jobs) f.push(tr`${def.jobs} jobb`);
  if (def.cap) f.push(tr`${def.cap} gäster/dag`);
  if (def.power) f.push(tr`+${def.power} ström`);
  if (def.water) f.push(tr`+${def.water} vatten`);
  if (def.launder) f.push(tr`tvättar ${money(def.launder * 3.75)}/mån`);
  if (def.tourism) f.push(tr`${def.tourism} turistdragning`);
  if (def.pollution) f.push(tr('smutsar ner'));
  if (def.crimeAdd) f.push(tr('ökar brott'));
  if (def.thugs) f.push(tr`${def.thugs} torpeder`);
  if (isIllegal(game, def)) f.push(tr('⚠️ olagligt (svarta pengar)'));
  return `<b>${def.name}</b><br>${out.join('<br>')}<br><small>${f.join(' · ')}</small>`;
}

function setTool(t) {
  ui.tool = t;
  ui.selected = null;
  buildMenu();
  $('#tooltip').innerHTML = t && t !== 'bulldoze' ? describe(BUILDINGS[t]) : t ? tr('<b>Bulldozer</b><br>Klicka eller dra för att riva.') : '';
  $('#bulldoze').classList.toggle('on', t === 'bulldoze');
}

// ---------- HUD ----------
let warningHtml = '';
function hud() {
  const s = game, st = s.stats;
  const left = s.election.day - s.day;
  $('#cash').innerHTML = `<b class="${s.cash < 0 ? 'neg' : ''}">${money(s.cash)}</b><small>${s.opposition ? tr('borgmästarens kassa') : st ? tr`${st.profit >= 0 ? '+' : ''}${money(st.profit)}/mån` : tr('kassa')}</small>`;
  $('#dirty').innerHTML = tr`<b>${money(s.dirty)}</b><small>svarta pengar</small>`;
  $('#pop').innerHTML = `<b>👥 ${s.citizens.length}</b><small>${st ? tr`🧳 ${Math.round(st.tourists)} turister` : tr('invånare')}</small>`;
  $('#happy').innerHTML = tr`<b>${st && s.citizens.length ? mood({ happy: st.happiness }) + ' ' + Math.round(st.happiness) : '–'}</b><small>lycka</small>`;
  $('#heat').innerHTML = tr`<b>${'★'.repeat(stars(s))}<i>${'★'.repeat(5 - stars(s))}</i></b><small>hetta</small>`;
  $('#date').innerHTML = tr`<b>${S.dateText(s.day)}</b><small>${s.opposition ? tr('🪧 opposition · ') : ''}val om ${left} d</small>`;
  const warn = [];
  if (s.motion) warn.push(tr('🗳️ Omröstning väntar (Politik)'));
  if (campaignOpen(s)) warn.push(tr('<button data-panel="campaign">📣 Valrörelse: kampanja</button>'));
  if (st) {
    if (st.powerUse > st.powerSupply) warn.push(tr('⚡ Strömbrist'));
    if (st.powerUse > st.water) warn.push(tr('🚰 Vattenbrist'));
    if (st.homeless > 3) warn.push(tr`🛏️ ${st.homeless} hemlösa`);
    if (st.unemployment > 0.2 && s.citizens.length > 20) warn.push(tr('🧢 Hög arbetslöshet'));
    if (st.sat.food < 0.7 && s.citizens.length > 5) warn.push(tr('🍔 Brist på mat'));
    if (st.sat.health < 0.6 && s.citizens.length > 20) warn.push(tr('🏥 Brist på vård'));
    if (st.dirtiness > 0.2) warn.push(tr('🗑️ Sopor överallt'));
    if (st.crime > 30) warn.push(tr('🔪 Hög brottslighet'));
  }
  // skriv bara om när något ändrats, annars försvinner knappen mitt i ett klick
  const list = warn.map((w) => `<span>${w}</span>`).join('');
  if (list !== warningHtml) $('#warnings').innerHTML = warningHtml = list;
  const ch = s.mode === 'campaign' && CHAPTERS[s.chapter];
  $('#goalbox').innerHTML = ch && st ? `<b>${ch.title}</b>${ch.goals.map((g) => `<div class="${g.now(s) >= g.target ? 'pos' : ''}">${g.now(s) >= g.target ? '✔' : '○'} ${g.text}</div>`).join('')}` : '';
  $('#news').textContent = s.news[0] ? s.news[0].text : tr`Välkommen till ${s.name}.`;
  document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === (ui.paused ? 0 : ui.speed)));
  info();
}

function info() {
  const box = $('#info');
  const b = game.buildings.find((q) => q.id === ui.selected);
  const c = !b && !ui.panel && game.citizens.find((q) => q.id === ui.selectedCitizen);
  box.classList.toggle('wide', !!c);
  if (!b && !c) { box.hidden = true; return; }
  box.hidden = false;
  const paint = (html) => { if (box.dataset.html !== html) { const top = box.scrollTop; box.innerHTML = box.dataset.html = html; box.scrollTop = top; } };
  if (c) { paint(tr`<button class="x" data-close>×</button>${citizenCard(game, c)}<button data-goto="${c.id}">🚶 Gå dit</button>`); return; }
  const def = BUILDINGS[b.type];
  const people = game.citizens.filter((q) => q.home === b.id || q.job === b.id).slice(0, 6);
  const lv = b.level || 1;
  const canUpgrade = !S.isPublic(game, b) && (def.homes || def.jobs || def.cap);
  paint(tr`<button class="x" data-close>×</button><h3>${def.name}${lv > 1 ? tr` <small>nivå ${lv}</small>` : ''}</h3><p>${def.desc}</p>
    ${b.closed > 0 ? tr`<p class="neg">Stängt i ${b.closed} dagar.</p>` : ''}${!S.hasRoad(game, b) ? tr('<p class="neg">Saknar väg!</p>') : ''}
    ${isIllegal(game, def) ? tr('<p class="neg">Olaglig verksamhet</p>') : ''}
    ${def.homes ? tr`<p>Boende: ${b.residents || 0} / ${Math.round(def.homes * S.levelBoost(b))}</p>` : ''}${def.jobs ? tr`<p>Anställda: ${b.staff || 0} / ${Math.round(def.jobs * S.levelBoost(b))}</p>` : ''}
    ${def.serves ? tr`<p>Beläggning</p>${bar((b.util || 0) * 100)}` : ''}
    <p>Netto: <b class="${b.profit < 0 ? 'neg' : 'pos'}">${money(b.profit || 0)}</b>/mån</p>
    ${people.map((p) => `<button class="row" data-citizen="${p.id}">${mood(p)} ${esc(p.name)}</button>`).join('')}
    <button data-visit="${b.id}">🚶 Gå hit (bossen ${venue(game, b).verb})</button>
    ${def.homes ? `<button data-movein="${b.id}" ${game.boss.home === b.id ? 'disabled' : ''}>${game.boss.home === b.id ? tr('🏠 Här bor du') : tr('🏠 Flytta in')}</button>` : ''}
    ${canUpgrade && lv < S.MAX_LEVEL ? tr`<button data-upgrade="${b.id}" ${S.funds(game) >= S.upgradeCost(b) ? '' : 'disabled'}>⬆ Uppgradera (${money(S.upgradeCost(b))})</button>` : ''}
    ${S.isPublic(game, b) ? tr('<p class="dim">Byggt av borgmästaren.</p>') : tr`<button data-demolish="${b.id}">🚜 Riv</button>`}`);
}

// ---------- Dialoger ----------
function openPanel(name) {
  ui.panel = name;
  renderPanel();
}
function renderPanel() {
  const m = $('#modal');
  if (!ui.panel) { m.hidden = true; return; }
  m.hidden = false;
  const p = PANELS[ui.panel];
  const body = m.querySelector('.body');
  const scroll = body ? body.scrollTop : 0;
  const listScroll = m.querySelector('.list')?.scrollTop || 0;
  m.innerHTML = `<div class="dialog"><header><h2>${p.title}</h2><button class="x" data-closepanel>×</button></header><div class="body">${p.html(game, ui)}</div></div>`;
  m.querySelector('.body').scrollTop = scroll;
  if (m.querySelector('.list')) m.querySelector('.list').scrollTop = listScroll;
}

function showEvent() {
  const m = $('#event');
  const ev = EVENTS[game.event];
  if (!ev || ui.menu) { m.hidden = true; return; }
  if (!m.hidden && m.dataset.id === game.event) return;
  m.hidden = false;
  m.dataset.id = game.event;
  const choices = ev.choices.map((c, i) => {
    const cost = choiceCost(game, c);
    const ok = affordable(game, cost);
    const label = c.cashFn ? `${c.label} (${money(cost.cash)})` : c.label;
    return `<button data-choice="${i}" ${ok ? '' : 'disabled'}>${label}</button>`;
  }).join('');
  // Finns inget val man har råd med släpps händelsen igenom gratis.
  const stuck = ev.choices.every((c) => { const k = choiceCost(game, c); return !affordable(game, k); });
  m.innerHTML = `<div class="dialog small"><h2>${ev.title}</h2><p>${ev.text}</p><div class="choices">${choices}${stuck ? tr('<button data-choice="skip">Inget att göra</button>') : ''}</div></div>`;
}

// ---------- Larm ----------
let alarmHtml = '';
function incidentList() {
  const s = game;
  const cards = s.incidents.map((i) => {
    const d = INCIDENTS[i.kind];
    const left = Math.max(0, i.deadline - s.day);
    const actions = i.eta === null
      ? incidentOptions(s, i).map((o) => `<button data-incident="${i.id}" data-option="${o.id}" ${o.ok ? '' : 'disabled'}>${o.label}</button>`).join(' ')
      : `<small>${i.unit ? tr`${UNITS[i.unit].icon} På väg, ${Math.max(0, i.eta - s.day)} d` : tr('Ordnas …')}</small>`;
    return `<div class="alarm ${d.good ? 'good' : ''}"><b data-focus="${i.id}">${d.icon} ${d.title}${i.name ? ` · ${esc(i.name)}` : ''}</b>${i.eta === null ? `<small>${d.text(s, i)} (${left} d)</small>` : ''}${actions}</div>`;
  });
  const units = s.incidents.length ? tr`<div class="units">${Object.entries(UNITS).map(([k, u]) => { const c = unitCount(s, k); return `${u.icon} ${c.free}/${c.total}`; }).join(' · ')} <button data-auto class="${s.auto ? 'on' : ''}" title="Skicka ut enheter automatiskt">Auto</button></div>` : '';
  const html = units + cards.join('');
  if (html !== alarmHtml) $('#incidents').innerHTML = alarmHtml = html;
}

function focusOn(inc) {
  ui.follow = false;
  $('#follow').classList.remove('on');
  const [x, y] = renderer.toScreen(inc.x + inc.size / 2, inc.y + inc.size / 2);
  renderer.pan((x - view.clientWidth / 2) / renderer.cam.scale, (y - view.clientHeight / 2) / renderer.cam.scale);
}

// Ikoner ovanpå kartan: larm, bossen och vad folk känner
const marks = new Map();
let citizenIndex = new Map(), indexDay = '';
function markers(time) {
  const layer = $('#markers'), used = new Set();
  const put = (key, cls, text, u, v, z, data) => {
    let el = marks.get(key);
    if (!el) { el = document.createElement('div'); marks.set(key, el); layer.append(el); }
    const [x, y] = renderer.toScreen(u, v, z);
    el.className = `mk ${cls}`;
    if (el.textContent !== text) el.textContent = text;
    el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    if (data) el.dataset.incident = data;
    used.add(key);
  };
  if (started && !ui.menu) {
    for (const i of game.incidents) {
      const d = INCIDENTS[i.kind], h = i.type ? BUILDINGS[i.type].look.h * 1.7 + 34 : 30;
      put(`i${i.id}`, `alarmmk ${d.good ? 'good' : ''} ${i.eta !== null ? 'sent' : ''}`, d.icon, i.x + i.size / 2, i.y + i.size / 2, h, i.id);
    }
    const [bu, bv] = renderer.bossPos();
    const inside = game.boss.inside && game.buildings.find((q) => q.id === game.boss.inside);
    put('boss', 'boss', '👑', bu, bv, inside ? BUILDINGS[inside.type].look.h * 1.7 + 20 : 24);
    if (renderer.cam.zoom >= 2) {
      let shown = 0;
      const stamp = `${game.seed}:${game.day}:${game.citizens.length}`;
      if (stamp !== indexDay) { indexDay = stamp; citizenIndex = new Map(game.citizens.map((c) => [c.id, c])); }
      for (const [cid, u, v] of renderer.citizenPositions()) {
        if (shown >= 14) break;
        const c = citizenIndex.get(cid);
        const strong = c && ['love', 'angry', 'scared', 'sick', 'high', 'lonely', 'stressed'].includes(c.emotion);
        // bubblorna turas om så att gatan inte blir full
        if (!c || (cid !== ui.selectedCitizen && (!strong || (cid + Math.floor(time / 4)) % 4))) continue;
        const [x, y] = renderer.toScreen(u, v);
        if (x < 0 || y < 0 || x > view.clientWidth || y > view.clientHeight) continue;
        put(`c${cid}`, 'feel', EMOTIONS[c.emotion]?.icon || '🙂', u, v, 20);
        shown++;
      }
    }
  }
  for (const [key, el] of marks) if (!used.has(key)) { el.remove(); marks.delete(key); }
}

// Attentat och vägval under en kupp stoppar tiden tills du bestämt dig
function showCrisis() {
  const m = $('#crisis');
  const s = game;
  const attack = s.boss?.danger, choice = s.heist?.decision;
  if (ui.menu || (!attack && !choice)) { m.hidden = true; m.dataset.id = ''; return; }
  const id = attack || choice;
  if (!m.hidden && m.dataset.id === id) return;
  m.dataset.id = id;
  m.hidden = false;
  audio.play(attack ? 'gunshot' : 'event');
  const data = attack ? ATTACKS[attack] : DECISIONS[choice];
  const buttons = attack
    ? defenceChoices(s).map((c) => `<button data-defend="${c.i}" ${c.ok ? '' : 'disabled'}>${c.label}</button>`).join('')
    : decisionChoices(s).map((c) => `<button data-decide="${c.i}" ${c.ok ? '' : 'disabled'}>${c.label}</button>`).join('');
  m.innerHTML = `<div class="dialog small"><h2>${data.title}</h2><p>${attack ? tr('Någon vill se dig död. ') : tr`${TARGETS[s.heist.target].name}, chans ${Math.round(s.heist.odds)} %. `}${data.text}</p><div class="choices">${buttons}</div></div>`;
}

function showEnd() {
  const m = $('#end');
  const show = started && !ui.menu && (game.gameOver || (game.won && !game.wonSeen));
  if (!show) { m.hidden = true; return; }
  if (!m.hidden) return;
  m.hidden = false;
  m.innerHTML = game.gameOver
    ? tr`<div class="dialog small"><h2>💀 Spelet är slut</h2><p>${esc(game.gameOver)}</p><p>Du höll ut till ${S.dateText(game.day)} med ${game.citizens.length} invånare.</p><div class="choices"><button data-end="menu">Till huvudmenyn</button></div></div>`
    : tr`<div class="dialog small"><h2>👑 Du vann!</h2><p>Syndatornet reser sig över ${esc(game.name)}. Staden är din.</p><div class="choices"><button data-end="continue">Fortsätt spela</button><button data-end="menu">Huvudmenyn</button></div></div>`;
}

// ---------- Meny, spara och ladda ----------
async function showMenu(page = 'main') {
  if (!ui.menu) await save('autosave', true);
  ui.menu = true;
  ui.panel = null;
  renderPanel();
  $('#event').hidden = true;
  $('#crisis').hidden = true;
  $('#end').hidden = true;
  const m = $('#menu');
  m.hidden = false;
  const inf = await store.serverInfo();
  const upd = inf.server ? `<p class="update">${esc(launcherText(inf.update))} <small>version ${esc(inf.version)}</small></p>` : tr('<p class="update">Startad utan launcher: ingen automatisk uppdatering, sparar i webbläsaren.</p>');
  const other = lang === 'sv' ? '🌐 English' : '🌐 Svenska';
  const screenButton = inf.window ? `<button data-menu="fullscreen">${tr('⛶ Helskärm av/på (F11)')}</button>` : '';
  let html = '';
  let latest = null;
  if (page === 'main' && !started) {
    try { latest = (await store.listSaves())[0]; } catch { /* visas under Ladda spel */ }
  }
  if (page === 'main') {
    html = tr`<h1>SIN MAYOR</h1><p class="tag">Bygg syndens huvudstad</p>
      ${started && !game.gameOver ? tr('<button data-menu="resume">▶ Fortsätt</button>') : ''}
      ${latest ? tr`<button data-menu="doload" data-slot="${esc(latest.slot)}">▶ Fortsätt senaste (${esc(latest.meta?.name || latest.slot)})</button>` : ''}
      <button data-menu="new">✨ Nytt spel</button><button data-menu="load">📂 Ladda spel</button>
      ${started && !game.gameOver ? tr('<button data-menu="save">💾 Spara spel</button>') : ''}
      <button data-menu="help">❓ Så spelar du</button><button data-menu="sound">🔊 Ljud och musik</button>${screenButton}${inf.server ? tr('<button data-menu="quit">⏻ Avsluta</button>') : ''}<button data-menu="lang">${other}</button>${upd}
      <p class="dim">18+ · Alla figurer är vuxna och påhittade.</p>`;
  } else if (page === 'new') {
    html = tr`<h2>Nytt spel</h2><label>Stadens namn<input id="cityname" maxlength="24" value="Lusthamn"></label>
      <label>Läge<select id="mode"><option value="campaign">Kampanj (6 kapitel)</option><option value="sandbox">Fri lek (allt upplåst)</option></select></label>
      <label>Svårighet<select id="difficulty">${Object.entries(DIFFICULTIES).map(([k, d]) => `<option value="${k}" ${k === 'normal' ? 'selected' : ''}>${d.name}</option>`).join('')}</select></label>
      <button data-menu="start">Sätt spaden i marken</button><button data-menu="main">Tillbaka</button>`;
  } else if (page === 'sound') {
    const slider = (key, label) => `<label>${label}: <b>${Math.round(audio.settings[key] * 100)} %</b><input type="range" min="0" max="100" value="${Math.round(audio.settings[key] * 100)}" data-volume="${key}"></label>`;
    html = tr`<h2>Ljud och musik</h2>${slider('master', tr('Huvudvolym'))}${slider('music', tr('Musik'))}${slider('sfx', tr('Ljudeffekter'))}${slider('ambience', tr('Stadsljud'))}
      <p class="dim">Musiken följer stämningen: ${Object.values(STYLES).map((v) => v.name).join(' · ')}. Tryck M för att stänga av allt ljud.</p><button data-menu="main">Tillbaka</button>`;
  } else if (page === 'load' || page === 'save') {
    let saves = [], error = '';
    try { saves = await store.listSaves(); } catch (e) { error = e.message; }
    const rows = saves.map((v) => tr`<div class="save"><button data-menu="${page === 'load' ? 'doload' : 'dosave'}" data-slot="${esc(v.slot)}"><b>${esc(v.slot)}</b><small>${esc(v.meta?.name || '?')} · dag ${Number(v.meta?.day) || 0} · ${Number(v.meta?.pop) || 0} inv. · ${new Date(v.meta?.saved || 0).toLocaleString(locale)}</small></button><button data-menu="delete" data-slot="${esc(v.slot)}" data-page="${page}" title="Ta bort">🗑️</button></div>`).join('');
    html = page === 'save'
      ? tr`<h2>Spara spel</h2><label>Namn<input id="slot" maxlength="32" value="${esc(game.name)}"></label><button data-menu="dosave">💾 Spara</button>${rows}<button data-menu="main">Tillbaka</button>`
      : tr`<h2>Ladda spel</h2>${rows || tr('<p>Inga sparade spel.</p>')}<button data-menu="main">Tillbaka</button>`;
    if (error) html += `<p class="neg">${esc(error)}</p>`;
  }
  m.innerHTML = `<div class="dialog small menu">${html}</div>`;
}

function hideMenu() {
  ui.menu = false;
  $('#menu').hidden = true;
}

const meta = () => ({ name: game.name, day: game.day, pop: game.citizens.length });

async function save(slot, quiet) {
  if (!started || game.gameOver) return;
  try {
    await store.saveGame(slot, meta(), JSON.parse(S.serialize(game)));
    if (!quiet) toast(tr`Sparat som "${slot}"`);
  } catch (e) { toast(tr`Kunde inte spara: ${e.message}`); }
}

function adopt(state) {
  game = state;
  game.boss ||= newBoss();
  alarmHtml = '';
  $('#incidents').innerHTML = '';
  started = true;
  ui.selected = ui.selectedCitizen = null;
  ui.overlay = '';
  $('#overlay').value = '';
  acc = 0;
  renderer.invalidate();
  renderer.center();
  // Räkna fram statistik utan att tiden går
  S.occupancy(game);
  setTool(null);
  hideMenu();
  markSeen();
  hud();
}

async function load(slot) {
  try { adopt(S.deserialize(await store.loadGame(slot))); toast(tr`Laddade "${slot}"`); }
  catch (e) { toast(tr`Kunde inte ladda: ${e.message}`); }
}

// Språket byts genom att sidan laddas om; pågående spel följer med
const RESUME = 'sinmayor:resume';
function switchLanguage() {
  if (started && !game.gameOver) sessionStorage.setItem(RESUME, S.serialize(game));
  setLang(lang === 'sv' ? 'en' : 'sv');
  location.reload();
}

// Helskärm styrs av spelets eget fönster; i en webbläsare sköter den F11 själv
const fullscreen = () => store.toggleFullscreen().catch((e) => toast(e.message));

async function menuAction(el) {
  const a = el.dataset.menu;
  if (a === 'resume') hideMenu();
  else if (a === 'lang') switchLanguage();
  else if (a === 'fullscreen') fullscreen();
  else if (['main', 'new', 'load', 'save', 'sound'].includes(a)) showMenu(a);
  else if (a === 'help') { hideMenu(); if (!started) ui.menu = true; openPanel('help'); }
  else if (a === 'start') {
    adopt(S.newGame({ name: $('#cityname').value.trim() || tr('Lusthamn'), mode: $('#mode').value, difficulty: $('#difficulty').value }));
    openPanel('help');
  } else if (a === 'dosave') {
    const slot = (el.dataset.slot || $('#slot').value).trim();
    if (!slot) return;
    await save(slot);
    hideMenu();
  } else if (a === 'doload') load(el.dataset.slot);
  else if (a === 'delete') {
    if (el.dataset.confirm) { await store.deleteSave(el.dataset.slot); showMenu(el.dataset.page); }
    else { el.dataset.confirm = '1'; el.textContent = tr('Säker?'); }
  } else if (a === 'quit') {
    await save('autosave', true);
    await store.quitLauncher();
    document.body.innerHTML = tr('<p style="padding:40px;font:16px monospace;color:#fff">Launchern är stängd. Du kan stänga fliken.</p>');
  }
}

// ---------- Inmatning ----------
function hoverAt(e) {
  const r = view.getBoundingClientRect();
  return renderer.toTile(e.clientX - r.left, e.clientY - r.top);
}

function checkHover() {
  ui.hoverError = null;
  if (!ui.hover || !ui.tool || ui.tool === 'bulldoze') return;
  const { x, y } = ui.hover;
  if (ui.tool !== 'road') ui.hoverError = S.canPlace(game, ui.tool, x, y);
}

function apply(tile, dragging) {
  if (!S.inside(tile.x, tile.y)) return;
  if (ui.tool === 'bulldoze') {
    const hit = S.occupancy(game)[S.idx(tile.x, tile.y)];
    if ((hit && S.isPublic(game, hit)) || (!hit && game.opposition && game.roads[S.idx(tile.x, tile.y)])) { if (!dragging) toast(tr('Det är stadens egendom.')); return; }
    if (S.bulldoze(game, tile.x, tile.y)) { renderer.invalidate(); audio.play('demolish'); }
    return;
  }
  const err = S.place(game, ui.tool, tile.x, tile.y);
  if (!err) audio.play(ui.tool === 'road' ? 'road' : 'build');
  else if (!dragging) { toast(err); audio.play('error'); }
}

view.addEventListener('pointerdown', (e) => {
  view.setPointerCapture(e.pointerId);
  const paint = e.button === 0 && (ui.tool === 'road' || ui.tool === 'bulldoze');
  ui.drag = { x: e.clientX, y: e.clientY, moved: false, pan: !paint, paint, button: e.button, last: null };
  if (paint) { const t = hoverAt(e); ui.drag.last = t; apply(t, false); }
});
view.addEventListener('pointermove', (e) => {
  ui.hover = hoverAt(e);
  checkHover();
  const d = ui.drag;
  if (!d) return;
  if (d.paint) {
    // fyll i rutor som musen hoppat över
    const to = ui.hover;
    let { x, y } = d.last;
    while (x !== to.x || y !== to.y) {
      if (x !== to.x) x += Math.sign(to.x - x); else y += Math.sign(to.y - y);
      apply({ x, y }, true);
    }
    d.last = to;
    return;
  }
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.moved && Math.hypot(dx, dy) < 5) return;
  d.moved = true;
  renderer.pan(-dx / renderer.cam.scale, -dy / renderer.cam.scale);
  d.x = e.clientX; d.y = e.clientY;
});
view.addEventListener('pointerup', (e) => {
  const d = ui.drag;
  ui.drag = null;
  if (!d || d.moved || d.paint) { hud(); return; }
  if (d.button === 2) { setTool(null); return; }
  if (d.button !== 0) return;
  const t = hoverAt(e);
  if (ui.tool) apply(t, false);
  else {
    const r = view.getBoundingClientRect();
    const cid = renderer.citizenAt(e.clientX - r.left, e.clientY - r.top);
    const b = S.inside(t.x, t.y) ? S.occupancy(game)[S.idx(t.x, t.y)] : null;
    ui.selectedCitizen = cid;
    ui.selected = cid ? null : b?.id ?? null;
    if (started && !cid && !b && S.inside(t.x, t.y)) {
      const [x, y] = [e.clientX - r.left, e.clientY - r.top];
      const [bx, by] = renderer.toScreen(...renderer.bossPos(), 8);
      if (Math.hypot(x - bx, y - by) < 16) openPanel('boss');
      else if (game.roads[S.idx(t.x, t.y)]) toast(walkTo(game, t.x, t.y));
    }
  }
  hud();
});
view.addEventListener('pointerleave', () => { ui.hover = null; });
view.addEventListener('contextmenu', (e) => e.preventDefault());
// Tappar grafikkortet kontexten sparar vi och laddar om.
view.addEventListener('webglcontextlost', async (e) => { e.preventDefault(); await save('autosave', true); location.reload(); });
view.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
const zoom = (d) => renderer.zoomBy(d);
function toggleFollow() {
  ui.follow = !ui.follow;
  $('#follow').classList.toggle('on', ui.follow);
}
$('#markers').addEventListener('click', (e) => {
  const inc = game.incidents.find((i) => i.id === Number(e.target.dataset.incident));
  if (!inc) return;
  const best = incidentOptions(game, inc).find((o) => o.ok);
  if (inc.bid) ui.selected = null;
  if (!best) toast(inc.eta === null ? tr('Inga lediga enheter.') : tr('Redan på väg.'));
  else if (best.id === 'unit') toast(handleIncident(game, inc.id, best.id) || tr`${INCIDENTS[inc.kind].title}: på väg!`);
  else toast(tr('Välj åtgärd i larmlistan till vänster.'));
  incidentList();
});
// Närmar sig bossen någon för att kunna prata
function nearCitizen(c) {
  const w = renderer.citizenPositions().find((p) => p[0] === c.id);
  const places = w ? [[w[1], w[2]]] : [];
  for (const id of [c.home, c.job]) { const b = game.buildings.find((q) => q.id === id); if (b) places.push([b.x + BUILDINGS[b.type].size / 2, b.y + BUILDINGS[b.type].size / 2]); }
  const [u, v] = renderer.bossPos();
  return places.some(([x, y]) => Math.abs(x - u) + Math.abs(y - v) < 5);
}
function goTo(c) {
  const w = renderer.citizenPositions().find((p) => p[0] === c.id);
  if (w) return walkTo(game, Math.floor(w[1]), Math.floor(w[2]));
  const b = game.buildings.find((q) => q.id === (c.home || c.job));
  return b ? visit(game, b) : tr('Vet inte var personen håller hus.');
}

const keys = new Set();
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('keydown', (e) => {
  if (e.key === 'F11') { if (!e.repeat) fullscreen(); return; }
  if (e.target.matches('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'f5') { e.preventDefault(); save('snabbsparning'); return; }
  if (k === 'f9') { e.preventDefault(); load('snabbsparning'); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (k === 'escape') {
    if (ui.panel) { ui.panel = null; renderPanel(); if (!started) showMenu(); }
    else if (ui.tool || ui.selected || ui.selectedCitizen) { setTool(null); ui.selectedCitizen = null; hud(); }
    else if (ui.menu && started) hideMenu();
    else showMenu();
    return;
  }
  if (k === 'm') { toggleMute(); return; }
  if (k === 'f' && !ui.menu) { toggleFollow(); return; }
  if (ui.menu) return;
  if (k === ' ') { e.preventDefault(); ui.paused = !ui.paused; hud(); }
  else if (k === '1' || k === '2' || k === '3') { ui.paused = false; ui.speed = [1, 3, 8][k - 1]; hud(); }
  else if (k === 'r') setTool('road');
  else if (k === 'b') setTool('bulldoze');
  else if (k === '+') zoom(1);
  else if (k === '-') zoom(-1);
  else keys.add(k);
});

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (t.id !== 'mute') audio.play('click');
  if (t.id === 'mute') toggleMute();
  else if (d.menu) menuAction(t);
  else if (d.cat) { ui.category = d.cat; buildMenu(); }
  else if (d.type) setTool(ui.tool === d.type ? null : d.type);
  else if (t.id === 'bulldoze') setTool(ui.tool === 'bulldoze' ? null : 'bulldoze');
  else if (t.id === 'menubtn') showMenu();
  else if (t.id === 'follow') toggleFollow();
  else if (d.incident) { toast(handleIncident(game, Number(d.incident), d.option)); incidentList(); hud(); }
  else if (d.auto !== undefined) { game.auto = !game.auto; incidentList(); }
  else if (d.defend !== undefined) { toast(defend(game, Number(d.defend))); $('#crisis').hidden = true; hud(); }
  else if (d.decide !== undefined) { toast(decide(game, Number(d.decide))); $('#crisis').hidden = true; renderPanel(); hud(); }
  else if (d.social) {
    const c = game.citizens.find((q) => q.id === Number(d.id));
    if (c && nearCitizen(c)) toast(interact(game, c.id, d.social));
    else if (c) toast(goTo(c) || tr`Du går mot ${c.name}. Försök igen när du är framme.`);
    renderPanel();
    hud();
  } else if (d.goto) { const c = game.citizens.find((q) => q.id === Number(d.goto)); if (c) toast(goTo(c)); }
  else if (d.visit) { const b = game.buildings.find((q) => q.id === Number(d.visit)); if (b) toast(visit(game, b)); hud(); }
  else if (d.movein) { const b = game.buildings.find((q) => q.id === Number(d.movein)); if (b) toast(setHome(game, b)); hud(); }
  else if (d.upgrade) { const b = game.buildings.find((q) => q.id === Number(d.upgrade)); if (b) { const err = S.upgrade(game, b); toast(err); if (!err) audio.play('build'); } hud(); }
  else if (d.speed !== undefined) { const v = Number(d.speed); ui.paused = v === 0; if (v) ui.speed = v; hud(); }
  else if (d.panel) openPanel(d.panel);
  else if (d.closepanel !== undefined) { ui.panel = null; renderPanel(); if (!started) showMenu(); }
  else if (d.close !== undefined) { ui.selected = ui.selectedCitizen = null; hud(); }
  else if (d.citizen) { ui.selected = null; ui.selectedCitizen = Number(d.citizen); if (d.closeafter !== undefined) { ui.panel = null; renderPanel(); } hud(); }
  else if (d.demolish) { const b = game.buildings.find((q) => q.id === Number(d.demolish)); if (b && !game.gameOver && !S.isPublic(game, b)) { S.removeBuilding(game, b); audio.play('demolish'); } ui.selected = null; renderer.invalidate(); hud(); }
  else if (d.act) {
    const fields = Object.fromEntries([...$('#modal').querySelectorAll('[data-field]')].map((f) => [f.dataset.field, f.value]));
    toast(PANELS[ui.panel].act(game, d.act, d.id, fields, ui));
    renderPanel();
    hud();
  } else if (d.choice !== undefined) {
    if (d.choice === 'skip') game.event = null; else toast(choose(game, Number(d.choice)));
    $('#event').hidden = true;
    renderPanel();
    hud();
  } else if (d.end === 'continue') { game.wonSeen = true; $('#end').hidden = true; }
  else if (d.end === 'menu') { started = false; showMenu(); }
});

document.addEventListener('input', (e) => {
  const volume = e.target.dataset.volume;
  if (volume) {
    audio.set(volume, Number(e.target.value) / 100);
    e.target.previousElementSibling.textContent = `${e.target.value} %`;
    if (volume === 'sfx' || volume === 'master') audio.play('cash');
    return;
  }
  const key = e.target.dataset.input;
  if (key) { PANELS[ui.panel].input(game, key, Number(e.target.value)); e.target.previousElementSibling.textContent = `${e.target.value} %`; }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.plan) { ui.plan[e.target.dataset.plan] = e.target.value; renderPanel(); }
  if (e.target.dataset.look !== undefined) game.boss.look = e.target.value;
  if (e.target.id === 'overlay') ui.overlay = e.target.value;
  if (e.target.dataset.gfx) {
    ui[e.target.dataset.gfx] = e.target.value;
    gfxSettings[e.target.dataset.gfx] = e.target.value;
    localStorage.setItem('sinmayor:gfx', JSON.stringify(gfxSettings));
    e.target.blur();
  }
});
$('#items').addEventListener('mouseover', (e) => { const b = e.target.closest('[data-type]'); if (b) $('#tooltip').innerHTML = describe(BUILDINGS[b.dataset.type]); });
$('#items').addEventListener('mouseleave', () => { $('#tooltip').innerHTML = ui.tool && ui.tool !== 'bulldoze' ? describe(BUILDINGS[ui.tool]) : ''; });

// ---------- Huvudloop ----------
let hudTimer = 0, unlockCount = -1;
// Går det segt länge tipsar vi en gång om den lättare grafiken
let slow = 0, hinted = false;
function watchSpeed(ms) {
  if (hinted || !started || ui.menu || ui.quality === 'low' || document.hidden || ms > 1000) return;
  slow = Math.max(0, slow + (ms > 45 ? ms : -ms) / 1000);
  if (slow > 8) { hinted = true; toast(tr('Går det segt? Välj "Grafik: låg" nere till höger.')); }
}
function frame(now) {
  requestAnimationFrame(frame); // först, så att ett fel inte fryser spelet för gott
  watchSpeed(now - last);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const blocked = ui.menu || ui.panel || game.event || game.gameOver || document.hidden || game.boss?.danger || game.heist?.decision;
  if (started && !blocked && !ui.paused) {
    acc += dt * ui.speed;
    game.clock = ((game.clock ?? 0.05) + (dt * Math.min(ui.speed, 3)) / 110) % 1;
    moveBoss(game, dt * 3.5 * ui.speed);
    while (acc >= SECONDS_PER_DAY && !game.event && !game.gameOver && !game.boss?.danger && !game.heist?.decision) {
      acc -= SECONDS_PER_DAY;
      day(game);
      if (game.day % 60 === 0) save('autosave', true);
    }
    acc = Math.min(acc, SECONDS_PER_DAY);
    game.frac = acc / SECONDS_PER_DAY;
  }
  const speed = 400 * dt / renderer.cam.scale * 2;
  renderer.pan(((keys.has('d') || keys.has('arrowright')) - (keys.has('a') || keys.has('arrowleft'))) * speed,
    ((keys.has('s') || keys.has('arrowdown')) - (keys.has('w') || keys.has('arrowup'))) * speed);
  for (const b of game.buildings) b.roadOk = S.hasRoad(game, b);
  if (ui.follow) renderer.follow(Math.min(1, dt * 4));
  renderer.draw(game, { ...ui, paused: ui.paused }, dt * Math.min(2.5, ui.paused ? 0 : Math.sqrt(ui.speed)), now / 1000);
  hudTimer += dt;
  if (hudTimer > 0.4) {
    hudTimer = 0;
    hud();
    incidentList();
    const unlocked = Object.values(BUILDINGS).filter((d) => S.maxPop(game) >= d.unlock).length;
    if (unlocked !== unlockCount) { unlockCount = unlocked; buildMenu(); }
  }
  if (started) { listen(); showEvent(); showCrisis(); showEnd(); }
  markers(now / 1000);
  for (const name of renderer.takeSounds()) audio.play(name);
  soundTimer += dt;
  if (soundTimer > 0.15) {
    soundTimer = 0;
    audio.update({ ...renderer.soundscape(), menu: !started || ui.menu });
  }
}

globalThis.boot?.step(95, 'Bygger staden …', 'Building the city …');
await globalThis.boot?.paint();
for (const select of document.querySelectorAll('[data-gfx]')) {
  const value = gfxSettings[select.dataset.gfx];
  if (value) { ui[select.dataset.gfx] = value; select.value = value; }
}
translatePage();
setTool(null);
// större pixlar som standard när skärmen räcker till
if (window.innerWidth >= 1100 && window.innerHeight >= 700) renderer.zoomBy(1);
muteButton();
hud();
const carried = sessionStorage.getItem(RESUME);
if (carried) {
  sessionStorage.removeItem(RESUME);
  try { adopt(S.deserialize(carried)); } catch (e) { globalThis.boot?.report(e); }
}
await showMenu();
requestAnimationFrame(frame);
globalThis.boot?.done();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save('autosave', true); audio.suspend(); } else if (!audio.settings.muted) audio.resume();
});
for (const gesture of ['pointerdown', 'keydown']) window.addEventListener(gesture, () => audio.unlock(), { capture: true });
let soundTimer = 0;
window.sinmayor = { get game() { return game; }, ui, renderer, audio };
