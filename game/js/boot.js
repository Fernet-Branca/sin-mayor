// Laddningsskärm och felskydd. Ett vanligt skript utan beroenden, så att det kan visa fel även när spelet inte går att ladda.
(() => {
  const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  let en = get('sinmayor:lang') === 'en';
  const say = (sv, eng) => (en ? eng : sv);
  const box = document.getElementById('loading');
  const fill = box.querySelector('i'), note = box.querySelector('p'), actions = box.querySelector('div.actions');
  let ready = false, failed = false, reports = 0;
  const reported = new Set();

  function step(percent, sv, eng) {
    if (failed) return;
    fill.style.width = `${percent}%`;
    note.textContent = `${say(sv, eng)} ${percent} %`;
    log(`Laddar ${percent} %`); // visar var det stannade om något går fel
  }
  // Låter webbläsaren rita mätaren innan nästa tunga steg
  const paint = () => new Promise((done) => {
    requestAnimationFrame(() => setTimeout(done));
    setTimeout(done, 200); // dolda fönster ritar inga bilder
  });

  // Skriver en rad i launcher.log via launchern
  async function log(text) {
    try {
      const info = await (await fetch('/api/info', { cache: 'no-store' })).json();
      await fetch('/api/log', { method: 'POST', headers: { 'X-SinMayor-Token': info.token }, body: text.slice(0, 4000) });
    } catch { /* startad utan launcher */ }
  }
  function report(text) {
    if (reports >= 10 || reported.has(text)) return; // ett fel i varje bild får inte fylla loggen
    reported.add(text);
    reports += 1;
    log(text);
  }

  function button(label, run) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', run);
    actions.append(b);
  }
  function offerHelp() {
    if (actions.childElementCount) return;
    button(say('Försök igen', 'Try again'), () => location.reload());
    button(say('Switch to English', 'Byt till svenska'), () => {
      localStorage.setItem('sinmayor:lang', en ? 'sv' : 'en');
      location.reload();
    });
    // sparade spel rörs inte
    button(say('Återställ inställningar', 'Reset settings'), () => {
      for (const key of ['lang', 'gfx', 'audio']) localStorage.removeItem(`sinmayor:${key}`);
      sessionStorage.clear();
      location.reload();
    });
  }

  function onError(error) {
    const text = String(error?.stack || error?.message || error);
    report(`${ready ? 'Fel i spelet' : 'Fel vid start'} (${en ? 'en' : 'sv'}): ${text}`);
    if (ready || failed) return;
    failed = true;
    box.classList.add('failed');
    note.textContent = `${say('Spelet kunde inte starta.', 'The game could not start.')}\n${String(error?.message || error)}`;
    offerHelp();
  }
  window.addEventListener('error', (e) => onError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => onError(e.reason));

  const slow = setTimeout(() => {
    note.textContent = say('Det här tar längre tid än vanligt …', 'This is taking longer than usual …');
    offerHelp();
  }, 30000);

  globalThis.boot = {
    step, paint, report: onError,
    done() {
      ready = true;
      clearTimeout(slow);
      box.remove();
      log(`Spelet laddat (${en ? 'en' : 'sv'}) efter ${Math.round(performance.now() / 100) / 10} s`);
    },
  };

  const PARTS = ['./i18n.js', './data/buildings.js', './data/events.js', './sim/state.js', './sim/sim.js', './ui/panels.js', './audio/audio.js', './gfx/render.js'];
  (async () => {
    step(5, 'Laddar spelet …', 'Loading the game …');
    await paint();
    // Launchern stänger sig själv när den här anslutningen försvinner, alltså när fönstret stängs.
    // Den öppnas först av allt, så att en långsam start eller ett felmeddelande inte avslutar den.
    try {
      const info = await (await fetch('/api/info', { cache: 'no-store' })).json();
      if (info.server) new EventSource('/api/alive');
      if (info.lang) { localStorage.setItem('sinmayor:lang', info.lang); en = info.lang === 'en'; } // provkörningen av exe-filen
    } catch { /* startad utan launcher */ }
    for (let n = 0; n < PARTS.length; n++) {
      await import(PARTS[n]);
      step(10 + Math.round(((n + 1) / PARTS.length) * 40), 'Laddar spelet …', 'Loading the game …');
      await paint();
    }
    await import('./main.js');
  })().catch(onError);
})();
