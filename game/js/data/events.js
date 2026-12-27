// Händelser med val och konsekvenser. api = se sim/events.js.
const has = (s, ...types) => types.some((t) => s.stats.count[t] > 0);

export const EVENTS = {
  journalist: {
    title: '📰 Den grävande journalisten',
    text: 'Reportern Vera Stål har foton på dig och en väska kontanter.',
    when: (s) => s.dirty > 3000 || s.totals.dirtyEarned > 5000,
    choices: [
      { label: 'Muta henne ($2 500 svart)', dirty: 2500, run: (a) => { a.news('Vera Stål "tar semester".'); a.later('journalist_back', 200, 0.45); } },
      { label: 'Hota henne', run: (a) => { if (a.chance(0.6)) { a.news('Artikeln läggs ner. Folk viskar.'); a.mood('moral', -5); } else { a.news('Hotet spelades in! Skandal.'); a.heat(25); a.approval(-10); } } },
      { label: 'Låt henne skriva', run: (a) => { a.approval(-8); a.heat(12); a.news('Skandalrubriker i hela staden.'); } },
    ],
  },
  journalist_back: {
    title: '📰 Vera Stål är tillbaka',
    text: '"Semestern är slut. Priset har fördubblats."',
    choices: [
      { label: 'Betala ($5 000 svart)', dirty: 5000, run: (a) => a.news('Vera köper en villa långt härifrån.') },
      { label: 'Vägra', run: (a) => { a.approval(-14); a.heat(20); a.news('Hela historien publiceras.'); } },
    ],
  },
  preacher: {
    title: '⛪ Pastor Ljungqvist rasar',
    text: 'En folkmassa protesterar mot "Babylon" utanför dina vuxenklubbar.',
    when: (s) => s.stats.count.adult >= 2,
    choices: [
      { label: 'Skänk till kyrkan ($1 500)', cash: 1500, run: (a) => { a.mood('moral', 15); a.news('Pastorn finner plötsligt förlåtelse.'); } },
      { label: 'Skicka polisen', run: (a) => { a.mood('moral', -15); a.mood('party', 6); a.news('Kravaller med psalmböcker.'); a.approval(-3); } },
      { label: 'Stäng klubbarna i 20 dagar', run: (a) => { a.closeCategory('adult', 20); a.mood('moral', 20); a.mood('party', -12); } },
    ],
  },
  strike: {
    title: '✊ Strejkhot',
    text: 'Facket kräver högre löner.',
    when: (s) => s.citizens.length > 60,
    choices: [
      { label: 'Betala bonus', cashFn: (s) => Math.round(s.citizens.length * 12), run: (a) => { a.mood('workers', 14); a.news('Arbetarna jublar.'); } },
      { label: 'Vägra', run: (a) => { a.mood('workers', -16); a.closeRandom(['factory', 'farm', 'brewery', 'distillery', 'harbor', 'diner'], 4, 25); a.news('Strejk! Arbetsplatser står still.'); } },
      { label: 'Skicka torpeder', dirty: 800, run: (a) => { a.mood('workers', -10); a.later('strike_revenge', 90, 0.6); a.news('Strejken "löser sig".'); } },
    ],
  },
  strike_revenge: {
    title: '🔥 Hämnden',
    text: 'Någon har inte glömt de brutna fingrarna. En av dina byggnader brinner.',
    choices: [{ label: 'Fan också', run: (a) => { a.burnRandom(); a.mood('workers', -5); } }],
  },
  moretti_offer: {
    title: '🤝 Don Salvatore bjuder på middag',
    text: '"Du och jag kan tjäna pengar ihop. Låt min systerson sköta en av dina klubbar."',
    when: (s) => has(s, 'stripclub', 'casino', 'nightclub') && !s.gangs[1].dead && !s.gangs[1].allied,
    choices: [
      { label: 'Skål!', run: (a) => { a.relation('moretti', 30); a.dirtyGain(3000); a.later('moretti_favor', 120, 1); } },
      { label: 'Artigt nej', run: (a) => a.relation('moretti', -12) },
      { label: 'Kasta vin i ansiktet på honom', run: (a) => { a.relation('moretti', -50); a.mood('party', 4); a.news('Moretti glömmer aldrig.'); } },
    ],
  },
  moretti_favor: {
    title: '🤝 En gentjänst',
    text: '"Minns du middagen? En kusin behöver gömmas undan lagen."',
    choices: [
      { label: 'Göm kusinen', run: (a) => { a.heat(18); a.relation('moretti', 25); } },
      { label: 'Ange honom för polisen', run: (a) => { a.heat(-20); a.relation('moretti', -70); a.news('Du är en tjallare nu.'); } },
    ],
  },
  overdose: {
    title: '🚑 Överdoser på dansgolvet',
    text: 'Tre personer förs till sjukhus. Allt pekar på dina piller.',
    when: (s) => s.stats.addicts > 8,
    choices: [
      { label: 'Betala gratis testning ($2 000)', cash: 2000, run: (a) => { a.mood('party', 8); a.approval(2); } },
      { label: 'Tysta ner det', dirty: 1500, run: (a) => a.later('overdose_leak', 60, 0.4) },
      { label: 'Rensa gatorna', run: (a) => { a.closeType('dealer', 30); a.mood('moral', 10); a.news('Alla langargömmor stängda i en månad.'); } },
    ],
  },
  overdose_leak: {
    title: '💀 Mörkläggningen spricker',
    text: 'En sjuksköterska läcker journalerna.',
    choices: [{ label: 'Inga kommentarer', run: (a) => { a.approval(-12); a.heat(20); a.mood('moral', -10); } }],
  },
  celebrity: {
    title: '🌟 Världsstjärnan Dixie Diamond',
    text: 'Popstjärnan vill filma en video i din stad.',
    when: (s) => s.stats.tourists > 20,
    choices: [
      { label: 'Rulla ut röda mattan ($3 000)', cash: 3000, run: (a) => { a.tourismBoost(1.6, 90); a.approval(5); } },
      { label: 'Låt stjärnan klara sig', run: () => {} },
      { label: 'Smygfilma och utpressa', run: (a) => { if (a.chance(0.5)) { a.dirtyGain(8000); a.news('Dixie betalar.'); } else { a.tourismBoost(0.5, 120); a.heat(25); a.news('Dixies advokater slår tillbaka!'); } } },
    ],
  },
  investor: {
    title: '💼 En investerare',
    text: 'Herr Lindqvist erbjuder kapital mot att du sänker skatten.',
    when: (s) => !s.opposition && s.taxRate > 8,
    choices: [
      { label: 'Ta pengarna, sänk skatten till 8 %', run: (a) => { a.setTax(8); a.cashGain(9000); a.mood('business', 10); } },
      { label: 'Nej tack', run: () => {} },
    ],
  },
  heatwave: {
    title: '🥵 Värmebölja',
    text: 'Asfalten kokar och törsten är enorm.',
    choices: [
      { label: 'Dela ut gratis vatten ($800)', cash: 800, run: (a) => a.approval(4) },
      { label: 'Höj ölpriset', run: (a) => { a.cashGain(2000); a.approval(-4); } },
    ],
  },
  recession: {
    title: '📉 Börskrasch',
    text: 'Hela landet går på knäna.',
    when: (s) => s.day > 400,
    choices: [
      { label: 'Stimulanspaket ($5 000)', cash: 5000, run: (a) => { a.approval(6); a.tourismBoost(0.85, 90); } },
      { label: 'Vänta ut det', run: (a) => { a.tourismBoost(0.5, 150); a.approval(-4); } },
    ],
  },
  epidemic: {
    title: '🦠 Magsjuka i staden',
    text: 'Halva staden kräks.',
    when: (s) => s.stats.dirtiness > 0.3 || (s.citizens.length > 150 && !has(s, 'hospital')),
    choices: [
      { label: 'Akutinsats ($2 500)', cash: 2500, run: (a) => a.sick(0.1) },
      { label: 'Det går över', run: (a) => { a.sick(0.45); a.approval(-6); } },
    ],
  },
  fed: {
    title: '🕵️ Agent Holmberg knackar på',
    text: '"Vi vet allt. Nästan. Något att säga?"',
    when: (s) => s.heat > 55,
    choices: [
      { label: 'Advokater ($6 000)', cash: 6000, run: (a) => a.heat(-25) },
      { label: 'Muta agenten ($4 000 svart)', dirty: 4000, run: (a) => { if (a.chance(0.65)) a.heat(-40); else { a.heat(25); a.news('Agenten bar mikrofon!'); } } },
      { label: 'Offra en underhuggare', run: (a) => { a.closeType('hideout', 45); a.heat(-18); } },
    ],
  },
  nuclear: {
    title: '☢️ Larm i kärnkraftverket',
    text: 'Varningslamporna blinkar.',
    when: (s) => has(s, 'nuclear'),
    choices: [
      { label: 'Byt ut delarna ($4 000)', cash: 4000, run: (a) => a.news('Falskt larm, men nu är allt nytt.') },
      { label: 'Tejpa över lampan', run: (a) => { if (a.chance(0.35)) { a.destroyType('nuclear'); a.sick(0.5); a.approval(-25); a.news('HÄRDSMÄLTA!'); } else a.news('Det gick bra. Den här gången.'); } },
    ],
  },
  baby: {
    title: '🎪 Stadsfestival',
    text: 'Invånarna vill ha en karneval.',
    when: (s) => s.citizens.length > 40,
    choices: [
      { label: 'Fullskalig karneval ($3 000)', cash: 3000, run: (a) => { a.approval(9); a.mood('party', 10); a.tourismBoost(1.3, 40); } },
      { label: 'En grillkorv per person ($600)', cash: 600, run: (a) => a.approval(3) },
      { label: 'Inget trams', run: (a) => a.approval(-3) },
    ],
  },
};
