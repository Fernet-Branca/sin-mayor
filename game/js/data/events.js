// Händelser med val och konsekvenser. api = se sim/events.js.
import { tr } from '../i18n.js';
const has = (s, ...types) => types.some((t) => s.stats.count[t] > 0);

export const EVENTS = {
  journalist: {
    title: tr('📰 Den grävande journalisten'),
    text: tr('Reportern Vera Stål har foton på dig och en väska kontanter.'),
    when: (s) => s.dirty > 3000 || s.totals.dirtyEarned > 5000,
    choices: [
      { label: tr('Muta henne ($2 500 svart)'), dirty: 2500, run: (a) => { a.news(tr('Vera Stål "tar semester".')); a.later('journalist_back', 200, 0.45); } },
      { label: tr('Hota henne'), run: (a) => { if (a.chance(0.6)) { a.news(tr('Artikeln läggs ner. Folk viskar.')); a.mood('moral', -5); } else { a.news(tr('Hotet spelades in! Skandal.')); a.heat(25); a.approval(-10); } } },
      { label: tr('Låt henne skriva'), run: (a) => { a.approval(-8); a.heat(12); a.news(tr('Skandalrubriker i hela staden.')); } },
    ],
  },
  journalist_back: {
    title: tr('📰 Vera Stål är tillbaka'),
    text: tr('"Semestern är slut. Priset har fördubblats."'),
    choices: [
      { label: tr('Betala ($5 000 svart)'), dirty: 5000, run: (a) => a.news(tr('Vera köper en villa långt härifrån.')) },
      { label: tr('Vägra'), run: (a) => { a.approval(-14); a.heat(20); a.news(tr('Hela historien publiceras.')); } },
    ],
  },
  preacher: {
    title: tr('⛪ Pastor Ljungqvist rasar'),
    text: tr('En folkmassa protesterar mot "Babylon" utanför dina vuxenklubbar.'),
    when: (s) => s.stats.count.adult >= 2,
    choices: [
      { label: tr('Skänk till kyrkan ($1 500)'), cash: 1500, run: (a) => { a.mood('moral', 15); a.news(tr('Pastorn finner plötsligt förlåtelse.')); } },
      { label: tr('Skicka polisen'), run: (a) => { a.mood('moral', -15); a.mood('party', 6); a.news(tr('Kravaller med psalmböcker.')); a.approval(-3); } },
      { label: tr('Stäng klubbarna i 20 dagar'), run: (a) => { a.closeCategory('adult', 20); a.mood('moral', 20); a.mood('party', -12); } },
    ],
  },
  strike: {
    title: tr('✊ Strejkhot'),
    text: tr('Facket kräver högre löner.'),
    when: (s) => s.citizens.length > 60,
    choices: [
      { label: tr('Betala bonus'), cashFn: (s) => Math.round(s.citizens.length * 12), run: (a) => { a.mood('workers', 14); a.news(tr('Arbetarna jublar.')); } },
      { label: tr('Vägra'), run: (a) => { a.mood('workers', -16); a.closeRandom(['factory', 'farm', 'brewery', 'distillery', 'harbor', 'diner'], 4, 25); a.news(tr('Strejk! Arbetsplatser står still.')); } },
      { label: tr('Skicka torpeder'), dirty: 800, run: (a) => { a.mood('workers', -10); a.later('strike_revenge', 90, 0.6); a.news(tr('Strejken "löser sig".')); } },
    ],
  },
  strike_revenge: {
    title: tr('🔥 Hämnden'),
    text: tr('Någon har inte glömt de brutna fingrarna. En av dina byggnader brinner.'),
    choices: [{ label: tr('Fan också'), run: (a) => { a.burnRandom(); a.mood('workers', -5); } }],
  },
  moretti_offer: {
    title: tr('🤝 Don Salvatore bjuder på middag'),
    text: tr('"Du och jag kan tjäna pengar ihop. Låt min systerson sköta en av dina klubbar."'),
    when: (s) => has(s, 'stripclub', 'casino', 'nightclub') && !s.gangs[1].dead && !s.gangs[1].allied,
    choices: [
      { label: tr('Skål!'), run: (a) => { a.relation('moretti', 30); a.dirtyGain(3000); a.later('moretti_favor', 120, 1); } },
      { label: tr('Artigt nej'), run: (a) => a.relation('moretti', -12) },
      { label: tr('Kasta vin i ansiktet på honom'), run: (a) => { a.relation('moretti', -50); a.mood('party', 4); a.news(tr('Moretti glömmer aldrig.')); } },
    ],
  },
  moretti_favor: {
    title: tr('🤝 En gentjänst'),
    text: tr('"Minns du middagen? En kusin behöver gömmas undan lagen."'),
    choices: [
      { label: tr('Göm kusinen'), run: (a) => { a.heat(18); a.relation('moretti', 25); } },
      { label: tr('Ange honom för polisen'), run: (a) => { a.heat(-20); a.relation('moretti', -70); a.news(tr('Du är en tjallare nu.')); } },
    ],
  },
  overdose: {
    title: tr('🚑 Överdoser på dansgolvet'),
    text: tr('Tre personer förs till sjukhus. Allt pekar på dina piller.'),
    when: (s) => s.stats.addicts > 8,
    choices: [
      { label: tr('Betala gratis testning ($2 000)'), cash: 2000, run: (a) => { a.mood('party', 8); a.approval(2); } },
      { label: tr('Tysta ner det'), dirty: 1500, run: (a) => a.later('overdose_leak', 60, 0.4) },
      { label: tr('Rensa gatorna'), run: (a) => { a.closeType('dealer', 30); a.mood('moral', 10); a.news(tr('Alla langargömmor stängda i en månad.')); } },
    ],
  },
  overdose_leak: {
    title: tr('💀 Mörkläggningen spricker'),
    text: tr('En sjuksköterska läcker journalerna.'),
    choices: [{ label: tr('Inga kommentarer'), run: (a) => { a.approval(-12); a.heat(20); a.mood('moral', -10); } }],
  },
  celebrity: {
    title: tr('🌟 Världsstjärnan Dixie Diamond'),
    text: tr('Popstjärnan vill filma en video i din stad.'),
    when: (s) => s.stats.tourists > 20,
    choices: [
      { label: tr('Rulla ut röda mattan ($3 000)'), cash: 3000, run: (a) => { a.tourismBoost(1.6, 90); a.approval(5); } },
      { label: tr('Låt stjärnan klara sig'), run: () => {} },
      { label: tr('Smygfilma och utpressa'), run: (a) => { if (a.chance(0.5)) { a.dirtyGain(8000); a.news(tr('Dixie betalar.')); } else { a.tourismBoost(0.5, 120); a.heat(25); a.news(tr('Dixies advokater slår tillbaka!')); } } },
    ],
  },
  investor: {
    title: tr('💼 En investerare'),
    text: tr('Herr Lindqvist erbjuder kapital mot att du sänker skatten.'),
    when: (s) => !s.opposition && s.taxRate > 8,
    choices: [
      { label: tr('Ta pengarna, sänk skatten till 8 %'), run: (a) => { a.setTax(8); a.cashGain(9000); a.mood('business', 10); } },
      { label: tr('Nej tack'), run: () => {} },
    ],
  },
  heatwave: {
    title: tr('🥵 Värmebölja'),
    text: tr('Asfalten kokar och törsten är enorm.'),
    choices: [
      { label: tr('Dela ut gratis vatten ($800)'), cash: 800, run: (a) => a.approval(4) },
      { label: tr('Höj ölpriset'), run: (a) => { a.cashGain(2000); a.approval(-4); } },
    ],
  },
  recession: {
    title: tr('📉 Börskrasch'),
    text: tr('Hela landet går på knäna.'),
    when: (s) => s.day > 400,
    choices: [
      { label: tr('Stimulanspaket ($5 000)'), cash: 5000, run: (a) => { a.approval(6); a.tourismBoost(0.85, 90); } },
      { label: tr('Vänta ut det'), run: (a) => { a.tourismBoost(0.5, 150); a.approval(-4); } },
    ],
  },
  epidemic: {
    title: tr('🦠 Magsjuka i staden'),
    text: tr('Halva staden kräks.'),
    when: (s) => s.stats.dirtiness > 0.3 || (s.citizens.length > 150 && !has(s, 'hospital')),
    choices: [
      { label: tr('Akutinsats ($2 500)'), cash: 2500, run: (a) => a.sick(0.1) },
      { label: tr('Det går över'), run: (a) => { a.sick(0.45); a.approval(-6); } },
    ],
  },
  fed: {
    title: tr('🕵️ Agent Holmberg knackar på'),
    text: tr('"Vi vet allt. Nästan. Något att säga?"'),
    when: (s) => s.heat > 55,
    choices: [
      { label: tr('Advokater ($6 000)'), cash: 6000, run: (a) => a.heat(-25) },
      { label: tr('Muta agenten ($4 000 svart)'), dirty: 4000, run: (a) => { if (a.chance(0.65)) a.heat(-40); else { a.heat(25); a.news(tr('Agenten bar mikrofon!')); } } },
      { label: tr('Offra en underhuggare'), run: (a) => { a.closeType('hideout', 45); a.heat(-18); } },
    ],
  },
  nuclear: {
    title: tr('☢️ Larm i kärnkraftverket'),
    text: tr('Varningslamporna blinkar.'),
    when: (s) => has(s, 'nuclear'),
    choices: [
      { label: tr('Byt ut delarna ($4 000)'), cash: 4000, run: (a) => a.news(tr('Falskt larm, men nu är allt nytt.')) },
      { label: tr('Tejpa över lampan'), run: (a) => { if (a.chance(0.35)) { a.destroyType('nuclear'); a.sick(0.5); a.approval(-25); a.news(tr('HÄRDSMÄLTA!')); } else a.news(tr('Det gick bra. Den här gången.')); } },
    ],
  },
  baby: {
    title: tr('🎪 Stadsfestival'),
    text: tr('Invånarna vill ha en karneval.'),
    when: (s) => s.citizens.length > 40,
    choices: [
      { label: tr('Fullskalig karneval ($3 000)'), cash: 3000, run: (a) => { a.approval(9); a.mood('party', 10); a.tourismBoost(1.3, 40); } },
      { label: tr('En grillkorv per person ($600)'), cash: 600, run: (a) => a.approval(3) },
      { label: tr('Inget trams'), run: (a) => a.approval(-3) },
    ],
  },
};
