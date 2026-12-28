// Dialoger: ekonomi, politik, undre världen, folk, mål, spara/ladda, hjälp.
import { tr, locale } from '../i18n.js';
import { funds, pay } from '../sim/state.js';
import { BUILDINGS } from '../data/buildings.js';
import { POLICIES, FACTIONS, GANGS, TRAITS, CHAPTERS, RESOURCES } from '../data/content.js';
import { voteShare, campaign, propose, tally, memberVote, lobby, rivalMove, promiseShare, newCouncil, LOBBY, RIVAL, RIVAL_MOVES, motionDef, motionTally, voteMotion, buyBacking, backingCost, backs, coupOdds, coup } from '../sim/politics.js';
import { issueTitle, issueLikes, describePlan } from '../sim/government.js';
import { campaignOpen, promiseChoices, promiseDef, rivalPledges, worries, waitDays, COSTS } from '../sim/campaign.js';
import { OPS, opChance, runOp, gangAction, stars } from '../sim/underworld.js';
import { isIllegal } from '../sim/sim.js';
import { ROLES, TARGETS, APPROACHES, GEAR, odds, lineup, heistCost, startHeist, hire, fireMember, bail } from '../sim/heists.js';
import { BOSS_NEEDS, LOOKS, PROTECTION, SOCIAL, protect, visit } from '../sim/boss.js';
import { EMOTIONS, NEEDS, fill } from '../sim/people.js';

export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (v) => `${v < 0 ? '−' : ''}$${Math.abs(Math.round(v)).toLocaleString(locale)}`;
export const bar = (v, color = '#ff3ea5') => `<span class="bar"><i style="width:${Math.max(0, Math.min(100, v))}%;background:${color}"></i></span>`;

function chart(history, key, color, label) {
  if (history.length < 2) return '';
  const vals = history.map((h) => h[key]);
  const min = Math.min(0, ...vals), max = Math.max(1, ...vals);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * 200},${48 - ((v - min) / (max - min)) * 46}`).join(' ');
  return `<figure><figcaption>${label}: ${Math.round(vals.at(-1)).toLocaleString(locale)}</figcaption><svg viewBox="0 0 200 50" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="1.5" points="${pts}"/></svg></figure>`;
}

export const PANELS = {
  economy: {
    title: tr('💰 Ekonomi'),
    html(s) {
      const st = s.stats;
      if (!st) return tr('<p>Låt tiden gå en dag först.</p>');
      const m = st.money;
      const row = (n, v) => `<tr><td>${n}</td><td class="${v < 0 ? 'neg' : 'pos'}">${money(v)}</td></tr>`;
      return tr`<div class="cols"><section><h3>Per månad</h3><table>
        ${row(tr('Hyror'), m.rent)}${row(tr('Inkomstskatt'), m.tax)}${row(tr('Försäljning'), m.sales)}${row(tr('Export'), m.export)}${row(tr('Tvättade pengar'), m.other)}
        ${row(tr('Drift och löner'), -m.upkeep)}${row(tr('Import av råvaror'), -m.imports)}${row(tr('Lagar och program'), -m.policy)}${row(tr('Ränta'), -m.loan)}
        <tr class="sum"><td>Resultat</td><td class="${st.profit < 0 ? 'neg' : 'pos'}">${money(st.profit)}</td></tr></table>
        <h3>Svarta pengar</h3><p>In: ${money(st.dirtyIn)}/mån · Tvättkapacitet: ${money(st.launderCap)}/mån</p></section>
      <section><h3>Reglage</h3>
        <label>Skatt: <b>${s.taxRate} %</b><input type="range" min="0" max="30" value="${s.taxRate}" data-input="tax" ${s.opposition ? 'disabled' : ''}></label>
        ${s.opposition ? tr('<p class="neg">Stadskassan och lånen är borgmästarens. Du har bara dina svarta pengar: det du bygger och det skumma du äger är ditt.</p>') : ''}
        <label>Hyresnivå: <b>${s.rentLevel} %</b><input type="range" min="50" max="180" step="5" value="${s.rentLevel}" data-input="rent" ${s.opposition ? 'disabled' : ''}></label>
        <h3>Lån</h3><p>Skuld: ${money(s.loan)} (1,2 % ränta per månad)</p>
        <button data-act="loan" ${s.opposition ? 'disabled' : ''}>Låna $5 000</button> <button data-act="repay" ${!s.opposition && s.loan && s.cash >= 5000 ? '' : 'disabled'}>Amortera $5 000</button></section></div>
      <h3>Lager</h3><p class="chips">${Object.entries(RESOURCES).map(([k, r]) => `<span>${r.icon} ${r.name}: ${Math.floor(s.res[k])}</span>`).join('')}</p>
      <div class="charts">${chart(s.history, 'cash', '#ffd23e', tr('Kassa'))}${chart(s.history, 'pop', '#5ad1ff', tr('Invånare'))}${chart(s.history, 'happy', '#9dff6b', tr('Lycka'))}${chart(s.history, 'crime', '#ff5964', tr('Brott'))}</div>`;
    },
    act(s, a) {
      if (s.opposition) return tr('Det går inte just nu.');
      if (a === 'loan') { if (s.loan >= 30000) return tr('Banken säger nej.'); s.loan += 5000; s.cash += 5000; }
      if (a === 'repay' && s.loan >= 5000 && s.cash >= 5000) { s.loan -= 5000; s.cash -= 5000; }
      return null;
    },
    input(s, key, v) { if (key === 'tax' && !s.opposition) s.taxRate = v; if (key === 'rent' && !s.opposition) s.rentLevel = v; },
  },
  campaign: {
    title: tr('📣 Valkampanj'),
    html(s) {
      if (!campaignOpen(s)) return tr`<p>Nästa val om ${s.election.day - s.day} dagar. Kampanjen öppnar 90 dagar före.</p>`;
      const e = s.election;
      const total = voteShare(s);
      const pledges = rivalPledges(s);
      const stands = (likes) => Object.entries(likes).map(([f, v]) => `${FACTIONS[f].icon}${v > 0 ? '👍' : '👎'}`).join(' ');
      const act = (id, label) => {
        const { cash, dirty } = COSTS[id](s);
        const wait = waitDays(s, id);
        const off = wait || e.done?.[id] || (id === 'rig' && e.rigged) || (id === 'broadcast' && !s.stats?.media);
        return `<button data-act="${id}" class="${dirty ? 'dirty' : ''}" ${off ? 'disabled' : ''}>${label}${cash ? ` (${money(cash)})` : dirty ? ` (${money(dirty)}${tr(' svart')})` : ''}${wait ? ` · ${tr`${wait} d`}` : ''}</button>`;
      };
      return tr`<div class="cols"><section><h3>Opinion</h3><p class="big">${Math.round(total)} % stöder dig</p>${bar(total, total >= 50 ? '#9dff6b' : '#ff5964')}
        <p>Val om <b>${e.day - s.day}</b> dagar. Du behöver 50 %.</p>
        ${Object.entries(FACTIONS).map(([k, f]) => { const n = voteShare(s, k); return `<div class="stat"><span>${f.icon} ${f.name} ${Math.round(n)} %</span>${bar(n, f.color)}</div>`; }).join('')}
        <h3>Det här oroar väljarna</h3>${worries(s).map((i) => `<div class="card">${issueTitle(i.id)}<small>${stands(issueLikes(i.id))}</small></div>`).join('') || tr('<p class="dim">Staden klagar ovanligt lite.</p>')}
        <h3>Motståndaren lovar</h3>${pledges.map((id) => `<div class="card">${issueTitle(id)}<small>${stands(issueLikes(id))}</small></div>`).join('') || tr('<p class="dim">Ingenting än.</p>')}</section>
      <section><h3>Valtalet</h3>
        <label>Hylla en grupp<select data-field="praise">${Object.entries(FACTIONS).map(([k, f]) => `<option value="${k}">${f.icon} ${f.name}</option>`).join('')}</select></label>
        <label>Vallöfte<select data-field="promise">${promiseChoices(s).map((id) => `<option value="${id}">${promiseDef(id).text}</option>`).join('')}</select></label>
        <button data-act="speech" ${e.done?.speech ? 'disabled' : ''}>🎤 Håll talet</button>
        <h3>Angrip motståndaren</h3>
        <label>Löfte att attackera<select data-field="pledge">${pledges.map((id) => `<option value="${id}">${issueTitle(id)}</option>`).join('')}</select></label>
        <button data-act="attack" ${e.done?.attack || !pledges.length ? 'disabled' : ''}>🗯️ Gå till angrepp</button>
        <h3>Kampanjarbete</h3>
        ${act('doors', tr('🚪 Knacka dörr'))} ${act('posters', tr('🪧 Affischer'))} ${act('broadcast', tr('📺 Reklam'))} ${act('party', tr('🎉 Valfest'))}
        <h3>Fula knep</h3>
        ${act('buy', tr('Köp röster'))} ${act('rig', tr('Rigga valet'))}</section></div>`;
    },
    act(s, a, id, fields) {
      const said = { speech: tr('Torget jublar, i alla fall delvis.'), attack: tr('Nu är det krig om rubrikerna.') };
      const problem = campaign(s, a, a === 'attack' ? fields.pledge : fields.promise, fields.praise);
      return problem || said[a] || null;
    },
  },
  politics: {
    title: tr('🗳️ Politik'),
    html(s) {
      const share = voteShare(s);
      const left = s.election.day - s.day;
      const e = s.election;
      const hall = s.buildings.some((b) => b.type === 'cityhall');
      const mood = s.stats?.mood || {};
      if (hall && !s.council.length) newCouncil(s);
      const open = left <= 90;
      const res = e.result ? tr`<p>Förra valet: ${e.result.share} % – ${e.result.won ? tr('vinst') : tr('förlust')}. ${esc(e.result.note)}</p>` : '';
      return tr`<div class="cols"><section><h3>Opinion</h3><p class="big">${Math.round(share)} % stöder dig</p>${bar(share, share >= 50 ? '#9dff6b' : '#ff5964')}
        <p>Val om <b>${left}</b> dagar. Du behöver 50 %.</p>${res}
        ${Object.entries(FACTIONS).map(([k, f]) => tr`<div class="stat"><span>${f.icon} ${f.name} · ${s.citizens.filter((c) => c.faction === k).length} st</span>${bar(mood[k] ?? 50, f.color)}</div>`).join('')}
        ${s.opposition ? tr`<h3>🪧 Du sitter i opposition</h3><p>${RIVAL} styr staden. Vinn nästa val för att få tillbaka makten.</p>
          ${s.opposition.program?.length ? tr`<div class="card"><b>📜 Borgmästarens valprogram</b>${s.opposition.program.map((id) => `<small>• ${issueTitle(id)}</small>`).join('')}
            <small>${tr`Stadskassan: ${money(s.cash)} · skuld ${money(s.loan)}`}</small>
            <small>${s.opposition.next ? tr`Nästa: ${describePlan(s, s.opposition.next.plan)} om ${s.opposition.next.day - s.day} dagar.` : tr('Nästa projekt presenteras snart.')}</small></div>` : ''}
          ${s.motion ? (() => {
    const def = motionDef(s);
    const show = (dir) => { const t = motionTally(s, s.motion.id, dir); return `${t.passed ? tr('går igenom') : tr('fälls')} ${t.yes}–${t.no}`; };
    return tr`<div class="card"><b>🗳️ ${def.name}</b><small>${def.desc}</small><small>${s.motion.until - s.day} dagar kvar att rösta</small>
            <button data-act="yes">Rösta ja (${show(1)})</button> <button data-act="no">Rösta nej (${show(-1)})</button>
            <small>${Object.entries(def.likes).map(([f, v]) => tr`${FACTIONS[f].icon} ${v > 0 ? tr('vill ha') : tr('ogillar')} det`).join(' · ')}</small></div>`;
  })() : tr('<p class="dim">Borgmästaren lägger ett förslag ungefär en gång i månaden. Fälls det ser borgmästaren svag ut.</p>')}
          ${Object.entries(RIVAL_MOVES).map(([k, m]) => `<div class="policy"><button data-act="${k}" class="${m.dirty ? 'dirty' : ''}" ${(s.opposition.ready[k] || 0) > s.day ? 'disabled' : ''}>▶</button>
            <div><b>${m.name}</b><small>${m.desc} (${money(m.cash || m.dirty)}${m.dirty || s.opposition ? tr(' svart') : ''})</small></div></div>`).join('')}
          <label>Lag att ändra med muta<select data-field="law">${Object.entries(POLICIES).filter(([, p]) => !p.secret).map(([k, p]) => `<option value="${k}">${p.name} (${s.policies[k] ? tr('på') : tr('av')})</option>`).join('')}</select></label>` : ''}
        ${s.opposition ? (() => {
    const o = coupOdds(s);
    return tr`<h3>🔫 Statskupp</h3><p class="dim">Ta makten med våld. Lyckas det blir hettan hög och folk rädda. Misslyckas det förlorar du hälften av de svarta pengarna och polisen stänger dina olagliga lokaler.</p>
          ${s.gangs.filter((g) => !g.dead).map((g) => `<button data-act="back" data-id="${g.id}" class="dirty" ${backs(s, g) ? 'disabled' : ''}>${backs(s, g) ? '✔' : tr('Köp stöd av')} ${GANGS.find((q) => q.id === g.id).name} ${backs(s, g) ? '' : money(backingCost(s, g))}</button>`).join(' ')}
          <p>Din styrka <b>${o.power}</b> mot stadens försvar <b>${o.defence}</b> · ${Math.round(o.chance * 100)} % att lyckas</p>
          <button data-act="coup" ${(s.coup?.wait || 0) > s.day ? 'disabled' : ''}>Störta borgmästaren</button>`;
  })() : ''}
        <h3>Valkampanj</h3>${open ? tr('<button data-panel="campaign">📣 Öppna valkampanjen</button>') : tr('<p class="dim">Öppnar 90 dagar före valet.</p>')}
        ${s.promises.length ? tr`<h3>Dina löften</h3><ul>${s.promises.map((p) => `<li>${promiseDef(p.id).text} – ${s.opposition ? tr('börjar räknas om du vinner') : tr`${p.due - s.day} dagar kvar, ${promiseShare(p) === null ? tr('mätningen har inte börjat') : tr`hållet ${Math.round(promiseShare(p) * 100)} % av tiden`}`}</li>`).join('')}</ul><p class="dim">Ett löfte ska hållas minst 75 % av tiden efter 60 dagars frist.</p>` : ''}
        ${(hall || s.opposition) && s.council.length ? tr`<h3>Stadsfullmäktige</h3><p class="dim">Sex ledamöter och du.</p>${s.council.map((m) => tr`<div class="card"><b>${FACTIONS[m.faction].icon} ${esc(m.name)}</b>
          <small>${FACTIONS[m.faction].name} · relation ${m.relation > 0 ? '+' : ''}${m.relation}${m.bought > s.day ? tr` · i din ficka ${m.bought - s.day} dagar` : ''}</small>
          ${Object.entries(LOBBY).map(([k, a]) => `<button data-act="${k}" data-id="${m.id}" title="${a.desc}" class="${k === 'dinner' ? '' : 'dirty'}">${a.name}${a.cash ? ` ${money(a.cash)}` : a.dirty ? ` ${money(a.dirty)}` : ''}</button>`).join(' ')}</div>`).join('')}` : ''}
      </section><section><h3>Lagar</h3>${s.opposition ? tr('<p class="neg">Borgmästaren bestämmer lagarna.</p>') : hall ? tr('<p class="dim">Klicka för att lägga fram förslaget. Det krävs 4 av 7 röster, din egen inräknad.</p>') : tr('<p class="neg">Bygg ett Stadshus för att stifta lagar.</p>')}
        ${Object.entries(POLICIES).map(([k, p]) => `<div class="policy ${s.policies[k] ? 'on' : ''}"><button data-act="policy" data-id="${k}" ${p.secret || (hall && !s.opposition) ? '' : 'disabled'}>${s.policies[k] ? tr('PÅ') : tr('AV')}</button>
          <div><b>${p.name}</b><small>${p.desc} ${p.dirtyCost ? tr`(${money(p.dirtyCost)} svart/mån)` : p.cost || p.perCap ? tr`(${money(p.cost + (p.perCap || 0) * s.citizens.length)}/mån)` : ''}</small>
          ${hall && !s.opposition && !p.secret ? tr`<small title="${s.council.map((m) => `${esc(m.name)}: ${memberVote(s, m, k, !s.policies[k]) ? tr('ja') : tr('nej')}`).join(', ')}">Att ${s.policies[k] ? tr('avskaffa') : tr('införa')}: ${tally(s, k)} ja, ${s.council.length + 1 - tally(s, k)} nej</small>` : ''}</div></div>`).join('')}</section></div>`;
    },
    act(s, a, id, fields) {
      if (a === 'policy') return propose(s, id);
      if (a === 'back') return buyBacking(s, id);
      if (a === 'coup') return coup(s);
      if (a === 'yes' || a === 'no') return voteMotion(s, a === 'yes' ? 1 : -1);
      if (LOBBY[a]) return lobby(s, Number(id), a);
      if (RIVAL_MOVES[a]) return rivalMove(s, a, fields.law);
      return null;
    },
  },
  underworld: {
    title: tr('🕶️ Undre världen'),
    html(s) {
      const illegal = s.buildings.filter((b) => isIllegal(s, BUILDINGS[b.type])).length;
      return tr`<div class="cols"><section><h3>Läget</h3>
        <p class="big">${'★'.repeat(stars(s))}${'☆'.repeat(5 - stars(s))}</p><div class="stat"><span>Hetta</span>${bar(s.heat, '#ff5964')}</div>
        <p>Torpeder: <b>${s.stats?.thugs ?? 2}</b> · Olagliga verksamheter: <b>${illegal}</b> · Missbrukare: <b>${s.stats?.addicts ?? 0}</b></p>
        <p class="dim">Vid hög hetta kommer razzior. Håller den sig över 90 i två månader blir du åtalad. Mutor, advokater och tid kyler ner.</p>
        <button data-act="lawyer" ${funds(s) >= 3000 ? '' : 'disabled'}>Anlita advokater ($3 000, −15 hetta)</button>
        <h3>Rivaler</h3>${s.gangs.map((g) => {
    const i = GANGS.find((q) => q.id === g.id);
    if (g.dead) return tr`<div class="card dim"><b>${i.name}</b> – utplånade</div>`;
    return tr`<div class="card"><b style="color:${i.color}">${i.name}</b> · ${i.boss} ${g.allied ? tr('· 🤝 allierade') : ''}
      <div class="stat"><span>Styrka</span>${bar(g.strength, i.color)}</div><div class="stat"><span>Relation ${Math.round(g.relation)}</span>${bar((g.relation + 100) / 2, '#5ad1ff')}</div>
      <button data-act="pay" data-id="${g.id}">Betala tribut (${money(500 + g.strength * 25)})</button>
      <button data-act="ally" data-id="${g.id}" ${g.allied ? 'disabled' : ''}>Alliera ($6 000 svart)</button>
      <button data-act="attack" data-id="${g.id}" class="dirty">Anfall</button></div>`;
  }).join('')}</section>
      <section><h3>Snabba jobb</h3><p class="dim">Körs direkt med dina torpeder. Stora stötar planeras under 🎭 Kupper.</p>${Object.entries(OPS).map(([k, o]) => {
    const wait = (s.opsReady[k] || 0) - s.day;
    return tr`<div class="card"><b>${o.name}</b><small>${o.desc}</small><small>${o.thugs} torpeder · förberedelser ${money(o.cost)} · byte ${money(o.reward[0])}–${money(o.reward[1])} · chans ${Math.round(opChance(s, o) * 100)} %</small>
      <button data-act="op" data-id="${k}" ${wait > 0 ? 'disabled' : ''}>${wait > 0 ? tr`Ligg lågt ${wait} d` : tr('Kör!')}</button></div>`;
  }).join('')}</section></div>`;
    },
    act(s, a, id) {
      if (a === 'lawyer') { if (funds(s) < 3000) return tr('Inte råd.'); pay(s, 3000); s.heat = Math.max(0, s.heat - 15); return null; }
      if (a === 'op') return runOp(s, id).msg;
      return gangAction(s, id, a);
    },
  },
  people: {
    title: tr('👥 Invånare'),
    html(s, ui) {
      const sel = s.citizens.find((c) => c.id === ui.selectedCitizen);
      const sorted = [...s.citizens].sort((a, b) => a.happy - b.happy).slice(0, 80);
      return tr`<div class="cols"><section><h3>Missnöjdast först (${s.citizens.length} st)</h3><div class="list">
        ${sorted.map((c) => `<button class="row" data-act="pick" data-id="${c.id}">${mood(c)} ${esc(c.name)}, ${c.age} <small>${TRAITS[c.trait].name}</small></button>`).join('') || tr('<p>Ingen bor här än.</p>')}</div></section>
        <section>${sel ? citizenCard(s, sel) : tr('<p class="dim">Välj en invånare, eller klicka på någon på gatan.</p>')}</section></div>`;
    },
    act(s, a, id, f, ui) { if (a === 'pick') ui.selectedCitizen = Number(id); return null; },
  },
  boss: {
    title: tr('👑 Bossen'),
    html(s) {
      const b = s.boss;
      const home = s.buildings.find((q) => q.id === b.home), here = s.buildings.find((q) => q.id === b.inside);
      const friends = s.citizens.filter((c) => (c.rel || 0) > 20).sort((x, y) => y.rel - x.rel).slice(0, 8);
      const enemies = s.citizens.filter((c) => (c.rel || 0) < -10).slice(0, 4);
      return tr`<div class="cols"><section><h3>${esc(b.name)}</h3>
        <p>${here ? tr`Befinner sig på ${BUILDINGS[here.type].name}.` : b.path.length ? tr('På väg genom stan.') : tr('Står på gatan.')}</p>
        ${BOSS_NEEDS.map(([k, n]) => `<div class="stat"><span>${n}</span>${bar(b[k], b[k] < 30 ? '#ff5964' : '#ffd23e')}</div>`).join('')}
        <p class="dim">En boss som mår bra och är respekterad vinner lättare val. Klicka på en gata för att gå dit, på ett hus för att besöka det. F håller kameran på dig.</p>
        <label>Kläder<select data-look>${Object.entries(LOOKS).map(([k, n]) => `<option value="${k}" ${k === b.look ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <button data-act="auto" class="${b.auto ? 'on' : ''}">${b.auto ? tr('✔ Sköter sig själv') : tr('Sköter sig inte själv')}</button>
        <button data-act="home" ${home ? '' : 'disabled'}>🏠 Gå hem${home ? ` (${BUILDINGS[home.type].name})` : ''}</button></section>
      <section><h3>Säkerhet</h3><p>${b.attempts} attentat överlevda.</p>
        ${Object.entries(PROTECTION).map(([k, p]) => { const have = k === 'guard' ? b.guards : b[k]; return tr`<div class="card"><b>${p.name}</b><small>${have} av ${p.max}${p.wage ? tr` · lön ${money(p.wage)}/mån` : ''}</small><button data-act="protect" data-id="${k}" ${have >= p.max ? 'disabled' : ''}>Skaffa (${money(p.cost)})</button></div>`; }).join('')}
        <h3>Vänner</h3>${friends.map((c) => tr`<button class="row" data-citizen="${c.id}" data-closeafter>${EMOTIONS[c.emotion]?.icon || '🙂'} ${esc(c.name)} <small>relation ${Math.round(c.rel)}</small></button>`).join('') || tr('<p class="dim">Inga än. Klicka på folk på gatan och prata med dem.</p>')}
        ${enemies.length ? tr`<h3>Fiender</h3>${enemies.map((c) => `<button class="row" data-citizen="${c.id}" data-closeafter>${EMOTIONS[c.emotion]?.icon || '😠'} ${esc(c.name)}</button>`).join('')}` : ''}</section></div>`;
    },
    act(s, a, id) {
      if (a === 'auto') { s.boss.auto = !s.boss.auto; return null; }
      if (a === 'protect') return protect(s, id);
      if (a === 'home') { const h = s.buildings.find((q) => q.id === s.boss.home); return h ? visit(s, h) : null; }
      return null;
    },
  },
  heists: {
    title: tr('🎭 Kupper'),
    html(s, ui) {
      const plan = (ui.plan ||= { target: 'jeweler', approach: 'stealth', gear: [] });
      const h = s.heist, t = TARGETS[plan.target];
      const { team, missing } = lineup(s, plan.target);
      const wait = (s.heistCooldown[plan.target] || 0) - s.day;
      const member = (c, extra) => tr`<div class="card"><b>${ROLES[c.role].icon} ${esc(c.name)}</b><small>${ROLES[c.role].name} · skicklighet ${'★'.repeat(c.skill)}${'☆'.repeat(5 - c.skill)} · lön ${money(c.wage)}/mån</small>${extra}</div>`;
      const last = s.heistResult;
      return tr`<div class="cols"><section><h3>Planera stöten</h3>${h ? tr`<div class="card"><b>${TARGETS[h.target].name}</b><small>${APPROACHES[h.approach].name} · chans ${Math.round(h.odds)} % · ${h.phase === 0 ? tr`förberedelser, ${Math.max(0, h.next - s.day)} dagar kvar` : tr('pågår just nu')}</small>${bar(Math.min(100, ((s.day - h.start) / (h.end - h.start)) * 100), '#ffd23e')}</div>` : tr`
        <label>Mål<select data-plan="target">${Object.entries(TARGETS).map(([k, q]) => `<option value="${k}" ${k === plan.target ? 'selected' : ''}>${q.name} (${money(q.take[0])}–${money(q.take[1])})</option>`).join('')}</select></label>
        <label>Metod<select data-plan="approach">${Object.entries(APPROACHES).map(([k, a]) => `<option value="${k}" ${k === plan.approach ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
        <p class="dim">${APPROACHES[plan.approach].desc}</p>
        <p>Utrustning:</p>${Object.entries(GEAR).map(([k, g]) => `<button data-act="gear" data-id="${k}" class="${plan.gear.includes(k) ? 'on' : ''}">${g.name} ${money(g.cost)}</button>`).join(' ')}
        <p>Behövs: ${t.roles.map((r) => `<span class="${missing.includes(r) ? 'neg' : 'pos'}">${ROLES[r].icon} ${ROLES[r].name}</span>`).join(' · ')}</p>
        <p>Ligan: ${team.map((c) => esc(c.name)).join(', ') || '–'}</p>
        <p class="big">${missing.length ? tr('Fyll ligan först') : tr`${odds(s, plan.target, plan.approach, plan.gear)} % chans`}</p>
        <button data-act="start" ${missing.length || wait > 0 ? 'disabled' : ''}>${wait > 0 ? tr`Bevakat ${wait} dagar till` : tr`Kör igång (${money(heistCost(plan.target, plan.gear))})`}</button>`}
        ${last ? tr`<p class="${last.success ? 'pos' : 'neg'}">Senast: ${TARGETS[last.target].name} – ${last.success ? tr`lyckades, ${money(last.gain)}` : tr`misslyckades. ${esc(last.fallen.join(', '))}`}</p>` : ''}
      </section><section><h3>Din liga (${s.crew.length}/8)</h3>
        ${s.crew.map((c) => member(c, tr`<small>Lojalitet ${Math.round(c.loyalty)} · ${{ ready: tr('redo'), job: tr('på jobb'), hurt: tr('skadad'), jail: tr('sitter inne') }[c.status]}</small>${c.status === 'jail' ? tr`<button data-act="bail" data-id="${c.id}">Betala borgen</button> ` : ''}<button data-act="fire" data-id="${c.id}">Sparka</button>`)).join('') || tr('<p class="dim">Tomt. Värva folk nedan, eller bli vän med invånare.</p>')}
        <h3>Att värva</h3>${s.recruits.map((c) => member(c, tr`<button data-act="hire" data-id="${c.id}">Värva (${money(c.hire)})</button>`)).join('') || tr('<p class="dim">Låt tiden gå.</p>')}</section></div>`;
    },
    act(s, a, id, fields, ui) {
      const plan = ui.plan;
      if (a === 'gear') { plan.gear = plan.gear.includes(id) ? plan.gear.filter((g) => g !== id) : [...plan.gear, id]; return null; }
      if (a === 'start') return startHeist(s, plan.target, plan.approach, plan.gear);
      if (a === 'hire') return hire(s, Number(id));
      if (a === 'fire') return fireMember(s, Number(id));
      if (a === 'bail') return bail(s, Number(id));
      return null;
    },
  },
  goals: {
    title: tr('🏆 Mål'),
    html(s) {
      const news = tr`<h3>Nyheter</h3><ul class="news">${s.news.slice(0, 20).map((n) => tr`<li><small>dag ${n.day}</small> ${esc(n.text)}</li>`).join('') || tr('<li>Lugnt än så länge.</li>')}</ul>`;
      if (s.mode === 'sandbox') return tr`<p>Fri lek: inga krav, du kan inte förlora.</p>${news}`;
      return `<div class="cols"><section>${CHAPTERS.map((c, i) => {
        if (i > s.chapter) return `<p class="dim">🔒 ${c.title}</p>`;
        if (i < s.chapter) return `<p class="pos">✔ ${c.title}</p>`;
        return `<h3>${c.title}</h3><p>${c.intro}</p><ul>${c.goals.map((g) => { const v = s.stats ? g.now(s) : 0; return `<li class="${v >= g.target ? 'pos' : ''}">${g.text} <small>${v} / ${g.target}</small></li>`; }).join('')}</ul>${c.reward ? tr`<p>Belöning: ${money(c.reward)}</p>` : ''}`;
      }).join('')}</section><section>${news}</section></div>`;
    },
  },
  help: {
    title: tr('❓ Så spelar du'),
    html: () => tr`<div class="cols"><section><h3>Styrning</h3><ul>
      <li>Vänsterklick: bygg eller välj</li><li>Dra: lägg väg / riv med bulldozern / flytta kartan</li>
      <li>Höger- eller mittknapp och dra, WASD eller piltangenter: flytta</li><li>Mushjul eller + / −: zooma</li>
      <li>Utan verktyg: klicka på en gata så går bossen dit · F: följ bossen</li><li>Klicka på människor, hus och ikoner på kartan</li>
      <li>Mellanslag: paus · 1, 2, 3: hastighet</li><li>R: väg · B: bulldozer · Esc: avbryt / meny</li><li>M: ljud av/på · F5: snabbspara · F9: snabbladda</li></ul></section>
      <section><h3>Grunderna</h3><ul>
      <li>Alla byggnader behöver väg, ström och vatten.</li><li>Bostäder lockar folk. Folk vill ha jobb, mat, nöje, vård och trygghet.</li>
      <li>Olagliga verksamheter ger <b>svarta pengar</b>. Tvätta dem i biltvätt, casino, bank eller strippklubb.</li>
      <li>Droger produceras, säljs via langare och smugglas. De ger pengar, missbruk, brott och hetta.</li>
      <li>Vinn valet varje år. Grupperna vill olika saker. De sista 90 dagarna kampanjar du (📣). Förlorar du hamnar du i opposition tills du vinner igen. Då genomför borgmästaren sitt eget valprogram i staden: river, ersätter, flyttar och bygger.</li>
      <li>Lagar röstas igenom av stadsfullmäktige. Vallöften ska hållas över tid.</li>
      <li>Larm (bränder, rån, olyckor) löses med brandstation, polis och vård, eller med pengar.</li>
      <li>Värva en liga och planera kupper. Sköt om din boss och se upp för attentat.</li></ul></section></div>`,
  },
};

export const mood = (c) => (c.happy > 70 ? '😄' : c.happy > 50 ? '🙂' : c.happy > 32 ? '😐' : '😠');

export function citizenCard(s, c) {
  fill(c);
  const home = s.buildings.find((b) => b.id === c.home);
  const job = s.buildings.find((b) => b.id === c.job);
  const partner = c.partner && s.citizens.find((q) => q.id === c.partner);
  const feeling = EMOTIONS[c.emotion] || EMOTIONS.content;
  const thought = c.addict > 30 ? tr('"Bara en gång till..."') : !home ? tr('"Jag sover på en parkbänk."') : c.safety < 40 ? tr('"Man vågar knappt gå ut."') : !c.job && c.works ? tr('"Någon som anställer?"')
    : c.food < 50 ? tr('"Var får man tag på mat?"') : c.rest < 40 ? tr('"Jag får ingen sömn."') : c.social < 35 ? tr('"Ingen ringer längre."') : c.love > 85 ? tr('"Jag tror det är på riktigt."') : c.fun < 45 ? tr('"Den här stan är död."') : c.vice < 40 ? tr('"Lite spänning vore inte fel."')
      : c.health < 45 ? tr('"Jag mår inget vidare."') : c.status < 30 ? tr('"Ingen respekterar en sån som jag."') : c.happy > 70 ? tr('"Bästa stan jag bott i!"') : tr('"Det går väl an."');
  const values = { food: c.food, rest: c.rest, fun: c.fun, social: c.social, love: c.love, vice: c.vice, safety: c.safety, status: c.status, health: c.health };
  return tr`<h3>${feeling.icon} ${esc(c.name)}, ${c.age} år</h3><p>${feeling.name} · ${TRAITS[c.trait].name} · ${FACTIONS[c.faction].name}</p><p><i>${thought}</i></p>
    <p>Bor: ${home ? BUILDINGS[home.type].name : tr('hemlös')}<br>Jobb: ${job ? BUILDINGS[job.type].name : c.works ? tr('arbetslös') : tr('jobbar inte')}<br>Sparpengar: ${money(c.money)}<br>Partner: ${partner ? esc(partner.name) : tr('singel')}</p>
    <div class="stat"><span>Om dig: ${Math.round(c.rel)}</span>${bar((c.rel + 100) / 2, '#5ad1ff')}</div>
    <div class="social">${Object.entries(SOCIAL).map(([k, a]) => `<button data-social="${k}" data-id="${c.id}" ${a.need && c.rel < a.need ? 'disabled' : ''} title="${a.need ? tr`Kräver relation ${a.need}` : a.cost ? money(a.cost) : ''}">${a.label}</button>`).join('')}</div>
    <div class="stat"><span>Lycka</span>${bar(c.happy, '#9dff6b')}</div>
    ${NEEDS.map(([k, n]) => `<div class="stat"><span>${n}</span>${bar(values[k])}</div>`).join('')}
    <div class="stat"><span>Beroende</span>${bar(c.addict, '#b23eff')}</div>
    ${c.memo.length ? tr`<p class="dim">Minns:<br>${c.memo.map((m) => tr`dag ${m.day}: ${esc(m.text)}`).join('<br>')}</p>` : ''}`;
}
