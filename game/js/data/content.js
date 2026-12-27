// Lagar, samhällsgrupper, gäng, namn och kapitelmål.
import { tr } from '../i18n.js';
export const RESOURCES = {
  food: { name: tr('Mat'), icon: '🥕', import: 3, export: 2, legal: true },
  goods: { name: tr('Varor'), icon: '📦', import: 6, export: 4, legal: true },
  booze: { name: tr('Sprit'), icon: '🍾', import: 5, export: 4, legal: true },
  weed: { name: tr('Gräs'), icon: '🌿', street: 14, smuggle: 8 },
  pills: { name: tr('Piller'), icon: '💊', street: 24, smuggle: 14 },
  dust: { name: tr('Stjärnstoft'), icon: '✨', street: 45, smuggle: 27 },
};

export const FACTIONS = {
  workers: { name: tr('Arbetarna'), icon: '🔧', color: '#ff8a3d' },
  business: { name: tr('Näringslivet'), icon: '💼', color: '#5ad1ff' },
  moral: { name: tr('Moralisterna'), icon: '⛪', color: '#d9d3ff' },
  party: { name: tr('Nattfolket'), icon: '🍸', color: '#ff3ea5' },
  green: { name: tr('De gröna'), icon: '🌱', color: '#9dff6b' },
};

// cost = per månad, per invånare läggs perCap till.
export const POLICIES = {
  brothel: { name: tr('Bordellicens'), desc: tr('Bordeller och eskort blir lagliga och beskattade.'), cost: 0, mood: { party: 14, moral: -20, business: 4 } },
  casino: { name: tr('Spellicens'), desc: tr('Casinon blir lagliga. Annars räknas de som illegala.'), cost: 0, mood: { party: 8, business: 8, moral: -10 } },
  weed: { name: tr('Legalisera gräs'), desc: tr('Odlingar och coffeeshops blir lagliga, pengarna vita.'), cost: 0, mood: { party: 12, green: 6, moral: -16 } },
  freecare: { name: tr('Gratis sjukvård'), desc: tr('Friskare och gladare folk.'), cost: 200, perCap: 1.2, mood: { workers: 16, business: -6 } },
  welfare: { name: tr('A-kassa'), desc: tr('Arbetslösa mår bättre och stjäl mindre.'), cost: 100, perCap: 0.9, mood: { workers: 14, business: -10 } },
  curfew: { name: tr('Utegångsförbud'), desc: tr('Mindre brott. Nattlivet tappar 35 % av gästerna.'), cost: 150, mood: { moral: 14, party: -30, workers: -5 } },
  martial: { name: tr('Polisstat'), desc: tr('Brottsligheten rasar, friheten också.'), cost: 600, perCap: 0.5, mood: { moral: 8, party: -18, workers: -14, green: -10 } },
  tourism: { name: tr('Turistkampanj'), desc: tr('"Vad som händer här, stannar här." +50 % turister.'), cost: 700, mood: { business: 10 } },
  green: { name: tr('Miljölag'), desc: tr('Halverade utsläpp, dyrare industri.'), cost: 250, perCap: 0.3, mood: { green: 22, business: -10 } },
  subsidy: { name: tr('Företagsstöd'), desc: tr('Butiker och industri producerar 15 % mer.'), cost: 800, mood: { business: 18, workers: -4 } },
  rentcap: { name: tr('Hyrestak'), desc: tr('30 % lägre hyror.'), cost: 0, mood: { workers: 14, business: -14 } },
  sobriety: { name: tr('Nykterhetskampanj'), desc: tr('Färre blir beroende, mindre sug efter droger.'), cost: 400, mood: { moral: 12, party: -8 } },
  bribes: { name: tr('Mutad polischef'), desc: tr('Polisen tittar bort. Betalas med svarta pengar.'), cost: 0, dirtyCost: 900, secret: true, mood: {} },
};

export const GANGS = [
  { id: 'vipers', name: tr('Huggormarna'), boss: tr('"Tandlösa" Berit'), color: '#8ee23b' },
  { id: 'moretti', name: tr('Familjen Moretti'), boss: tr('Don Salvatore'), color: '#d4a537' },
];

export const FIRST_NAMES = ['Alex', 'Bella', 'Carlos', 'Diana', 'Erik', 'Frida', 'Gustav', 'Hedda', 'Ivan', 'Jessie', 'Kim', 'Lola', 'Marco', 'Nadia', 'Olof', 'Pia', 'Rocco', 'Sasha', 'Tony', 'Uma', 'Vince', 'Wanda', 'Yasmin', 'Zack', 'Ruby', 'Johnny', 'Mona', 'Leif', 'Roxy', 'Sven'];
export const LAST_NAMES = ['Andersson', 'Bianchi', 'Cruz', 'Dahl', 'Eriksson', 'Falk', 'Grimm', 'Holm', 'Ivarsson', 'Jansen', 'Kowalski', 'Lund', 'Moreno', 'Nyström', 'Olsson', 'Petrov', 'Rask', 'Strand', 'Toivonen', 'Vega', 'Wik', 'Östberg'];

export const TRAITS = {
  worker: { name: tr('Slitvarg'), faction: 'workers', fun: 1, vice: 0.6, drug: 0.06 },
  family: { name: tr('Familjemänniska'), faction: 'moral', fun: 0.7, vice: 0.15, drug: 0.02 },
  party: { name: tr('Festprisse'), faction: 'party', fun: 1.6, vice: 1.4, drug: 0.3 },
  hustler: { name: tr('Fixare'), faction: 'business', fun: 1, vice: 1, drug: 0.1 },
  hippie: { name: tr('Fri själ'), faction: 'green', fun: 1.1, vice: 0.8, drug: 0.25 },
  pious: { name: tr('Gudfruktig'), faction: 'moral', fun: 0.5, vice: 0.05, drug: 0.01 },
  shady: { name: tr('Skum typ'), faction: 'party', fun: 1.1, vice: 1.3, drug: 0.3 },
};

// Kampanjens kapitel. test(s) får statistiken ur s.stats.
export const CHAPTERS = [
  { title: tr('Kapitel 1: Ett hål i öknen'), intro: tr('Din farbror lämnade dig en bit mark, en väska kontanter och ett rykte. Bygg en stad.'), reward: 3000, goals: [
    { text: tr('Nå 40 invånare'), now: (s) => s.citizens.length, target: 40 },
    { text: tr('Ha 2 matställen'), now: (s) => s.stats.count.shopFood, target: 2 },
    { text: tr('Öppna en bar'), now: (s) => s.stats.count.bar || 0, target: 1 }] },
  { title: tr('Kapitel 2: Röda lyktor'), intro: tr('Synden säljer. Ge folket vad de vill ha.'), reward: 6000, goals: [
    { text: tr('Nå 120 invånare'), now: (s) => s.citizens.length, target: 120 },
    { text: tr('Driv 3 vuxennöjen'), now: (s) => s.stats.count.adult, target: 3 },
    { text: tr('Månadsvinst på $1 500'), now: (s) => Math.round(s.stats.profit), target: 1500 }] },
  { title: tr('Kapitel 3: Vita skjortor, svarta pengar'), intro: tr('Den riktiga vinsten syns inte i bokföringen.'), reward: 10000, goals: [
    { text: tr('Tjäna ihop $10 000 i svarta pengar'), now: (s) => Math.round(s.totals.dirtyEarned), target: 10000 },
    { text: tr('Tvätta $5 000'), now: (s) => Math.round(s.totals.laundered), target: 5000 },
    { text: tr('Vinn ett val'), now: (s) => s.totals.electionsWon, target: 1 }] },
  { title: tr('Kapitel 4: Gängkrig'), intro: tr('Någon annan vill ha din stad.'), reward: 15000, goals: [
    { text: tr('Nå 350 invånare'), now: (s) => s.citizens.length, target: 350 },
    { text: tr('Krossa eller alliera båda gängen'), now: (s) => s.gangs.filter((g) => g.dead || g.allied).length, target: 2 },
    { text: tr('Lycka minst 55'), now: (s) => Math.round(s.stats.happiness), target: 55 }] },
  { title: tr('Kapitel 5: Syndens huvudstad'), intro: tr('Hela världen ska känna till din stad.'), reward: 25000, goals: [
    { text: tr('Nå 800 invånare'), now: (s) => s.citizens.length, target: 800 },
    { text: tr('200 turister i staden'), now: (s) => Math.round(s.stats.tourists), target: 200 },
    { text: tr('Vinn totalt 3 val'), now: (s) => s.totals.electionsWon, target: 3 }] },
  { title: tr('Final: Syndatornet'), intro: tr('Res monumentet. Bli odödlig.'), reward: 0, goals: [
    { text: tr('Bygg Syndatornet'), now: (s) => s.stats.count.tower || 0, target: 1 }] },
];

export const DIFFICULTIES = {
  easy: { name: tr('Småskurk (lätt)'), cash: 40000, dirty: 3000, upkeep: 0.8, heat: 0.6, rival: 40 },
  normal: { name: tr('Boss (normal)'), cash: 25000, dirty: 1500, upkeep: 1, heat: 1, rival: 45 },
  hard: { name: tr('Gudfader (svår)'), cash: 16000, dirty: 0, upkeep: 1.2, heat: 1.4, rival: 51 },
};
