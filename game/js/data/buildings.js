// Alla byggnader. Pengar anges per månad (30 dagar), produktion per dag.
import { tr, lang } from '../i18n.js';
import { BUILDINGS_EN } from '../lang/buildings.en.js';

export const CATEGORIES = [
  { id: 'infra', name: 'Infrastruktur', icon: '🛣️' },
  { id: 'home', name: 'Bostäder', icon: '🏠' },
  { id: 'shop', name: 'Mat & handel', icon: '🍔' },
  { id: 'industry', name: 'Industri', icon: '🏭' },
  { id: 'service', name: 'Samhälle', icon: '🚓' },
  { id: 'fun', name: 'Nöje', icon: '🎡' },
  { id: 'adult', name: 'Vuxen', icon: '💋' },
  { id: 'crime', name: 'Undre världen', icon: '💊' },
  { id: 'power', name: 'Makt', icon: '🏛️' },
  { id: 'deco', name: 'Dekor', icon: '🌴' },
];

export const BUILDINGS = {};

// look: [höjd i pixlar, väggfärg, takfärg, stil, skylt, neonfärg]
function b(id, cat, name, cost, upkeep, size, unlock, look, props, desc) {
  const [h, wall, roof, style, sign, neon] = look;
  BUILDINGS[id] = {
    id, cat, name, cost, upkeep, size, unlock, desc,
    look: { h, wall, roof, style, sign: sign || '', neon: neon || '#ff3ea5' },
    ...props,
  };
}

// --- Infrastruktur ---
b('road', 'infra', 'Väg', 20, 0.5, 1, 0, [0, '#444', '#444', 'road'], {}, 'Alla byggnader måste ligga intill en väg.');
b('powerplant', 'infra', 'Kolkraftverk', 3500, 180, 3, 0, [26, '#6d6a70', '#4c4a52', 'factory'], { power: 120, jobs: 8, pollution: 8 }, 'Billig ström. Smutsig rök.');
b('solar', 'infra', 'Solpark', 4200, 90, 3, 150, [3, '#33415c', '#1e3a6e', 'solar'], { power: 60, jobs: 2 }, 'Ren el, men tar plats.');
b('nuclear', 'infra', 'Kärnkraftverk', 18000, 900, 3, 600, [30, '#c9c6c0', '#9a9892', 'nuclear'], { power: 500, jobs: 20, pollution: 2 }, 'Massor av ström. Olyckor kan hända.');
b('waterpump', 'infra', 'Vattenpump', 900, 60, 1, 0, [10, '#4a7fa5', '#2f5d80', 'tank'], { water: 150, jobs: 2 }, 'Byggs intill vatten.', );
BUILDINGS.waterpump.needsWater = true;
b('watertower', 'infra', 'Vattentorn', 1600, 110, 1, 0, [30, '#8c8f99', '#b5433f', 'tower'], { water: 100, jobs: 1 }, 'Vatten var som helst.');
b('dump', 'infra', 'Soptipp', 800, 70, 2, 50, [6, '#6b5a3e', '#57482f', 'dump'], { jobs: 4, pollution: 6, clean: 400 }, 'Städar upp efter 400 invånare. Luktar.');
b('recycle', 'infra', 'Återvinning', 3200, 160, 2, 250, [12, '#4f8a5b', '#356b41', 'factory'], { jobs: 8, clean: 700, pollution: 1 }, 'Städar effektivt utan stank.');
b('harbor', 'infra', 'Hamn', 4000, 150, 3, 100, [12, '#7a6a55', '#4f4436', 'harbor', 'HAMN', '#5ad1ff'], { jobs: 12, export: 60 }, 'Exporterar överskott av mat, varor och sprit. Måste ligga vid vatten.');
BUILDINGS.harbor.needsWater = true;
b('airport', 'infra', 'Flygplats', 14000, 700, 3, 500, [14, '#b9bcc6', '#777c8c', 'airport', 'AIR', '#5ad1ff'], { jobs: 25, tourism: 120, export: 40, pollution: 4 }, 'Turisterna strömmar in.');

// --- Bostäder ---
b('shack', 'home', 'Kåk', 150, 4, 1, 0, [8, '#8a6d52', '#6b4f3a', 'shack'], { homes: 3, quality: 20, rent: 0.5 }, 'Billigast möjliga tak över huvudet.');
b('trailer', 'home', 'Husvagnspark', 500, 15, 2, 0, [6, '#c8c2b0', '#9d9684', 'trailers'], { homes: 10, quality: 28, rent: 0.7 }, 'Många sängar för lite pengar.');
b('house', 'home', 'Villa', 600, 10, 1, 0, [13, '#e8d8b0', '#a8443a', 'house'], { homes: 4, quality: 55, rent: 1.2 }, 'Trevlig villa med trädgård.');
b('rowhouse', 'home', 'Radhus', 1100, 28, 2, 30, [16, '#c77b58', '#5b4a63', 'house'], { homes: 12, quality: 55, rent: 1.1 }, 'Tegelradhus för arbetarfamiljer.');
b('apartment', 'home', 'Hyreshus', 2400, 70, 2, 60, [32, '#b0705a', '#453b47', 'block'], { homes: 30, quality: 45, rent: 1.0 }, 'Tät stadsbebyggelse.');
b('condo', 'home', 'Bostadsrätter', 5200, 130, 2, 200, [40, '#d9d3c5', '#56616e', 'block'], { homes: 32, quality: 70, rent: 1.7 }, 'För den välbetalda medelklassen.');
b('loft', 'home', 'Konstnärsloft', 3000, 80, 2, 150, [24, '#8c4f45', '#2f2a38', 'block'], { homes: 16, quality: 65, rent: 1.3, beauty: 2 }, 'Högt i tak och hög svansföring.');
b('mansion', 'home', 'Herrgård', 6500, 140, 2, 100, [20, '#f1ead8', '#3d5a80', 'mansion'], { homes: 6, quality: 90, rent: 5, beauty: 3 }, 'Ger rejäla hyror av rika invånare.');
b('skyscraper', 'home', 'Lyxskrapa', 16000, 420, 2, 500, [72, '#7fa8c9', '#2d4a63', 'glass'], { homes: 80, quality: 82, rent: 2.2 }, 'Utsikt över hela syndastaden.');

// --- Mat & handel ---
b('hotdog', 'shop', 'Korvkiosk', 300, 25, 1, 0, [9, '#e0b341', '#c0392b', 'kiosk', 'KORV', '#ffd23e'], { jobs: 1, serves: 'food', cap: 30, price: 3 }, 'Snabb mat.');
b('diner', 'shop', 'Diner', 1200, 90, 2, 0, [13, '#d8e2e8', '#c4314b', 'shop', 'DINER', '#ff5964'], { jobs: 6, serves: 'food', cap: 90, price: 5, uses: { food: 2 } }, 'Kaffe, pannkakor och skvaller.');
b('restaurant', 'shop', 'Finkrog', 3200, 220, 2, 80, [18, '#5b2a3c', '#2b1b26', 'shop', 'BISTRO', '#ffc46b'], { jobs: 10, serves: 'food', cap: 80, price: 14, uses: { food: 2, booze: 1 }, beauty: 2 }, 'Vita dukar och dyra viner.');
b('market', 'shop', 'Saluhall', 2600, 130, 2, 60, [14, '#c9a46a', '#3f7d5c', 'market', 'HALL', '#9dff6b'], { jobs: 12, serves: 'food', cap: 220, price: 3, uses: { food: 4 } }, 'Mättar många till lågt pris.');
b('grocery', 'shop', 'Livsbutik', 700, 55, 1, 0, [11, '#d7d0c0', '#2e7d4f', 'shop', 'MAT', '#9dff6b'], { jobs: 3, serves: 'food', cap: 55, price: 3, uses: { food: 1 } }, 'Kvartersbutiken.');
b('shop', 'shop', 'Klädbutik', 900, 60, 1, 20, [12, '#e7b7c8', '#6d3b5e', 'shop', 'MODE', '#ff7ad9'], { jobs: 3, serves: 'goods', cap: 45, price: 7, uses: { goods: 1 } }, 'Sista skriket.');
b('mall', 'shop', 'Galleria', 9000, 520, 3, 250, [24, '#cfd4de', '#5b6cae', 'glass', 'MALL', '#5ad1ff'], { jobs: 35, serves: 'goods', cap: 380, price: 7, uses: { goods: 6 } }, 'Konsumtionens katedral.');
b('liquor', 'shop', 'Spritbutik', 800, 55, 1, 25, [11, '#8f8a80', '#3b3440', 'shop', 'SPRIT', '#ffd23e'], { jobs: 3, serves: 'goods', cap: 50, price: 6, uses: { booze: 1 }, crimeAdd: 3 }, 'Säljer glädje på flaska.');
b('gunshop', 'shop', 'Vapenhandel', 1500, 90, 1, 70, [12, '#5f6b4e', '#31382a', 'shop', 'GUNS', '#ff8a3d'], { jobs: 3, serves: 'goods', cap: 25, price: 18, uses: { goods: 1 }, crimeAdd: 6 }, 'Lagligt. Oftast.');
b('pawn', 'shop', 'Pantbank', 1100, 60, 1, 40, [13, '#7b6a8e', '#3f3550', 'shop', 'PANT', '#c9ff3e'], { jobs: 2, serves: 'goods', cap: 20, price: 9, launder: 25, crimeAdd: 3 }, 'Inga frågor ställs. Tvättar lite svarta pengar.');
b('carwash', 'shop', 'Biltvätt', 1800, 80, 2, 40, [9, '#8fc7e0', '#2a6f97', 'shop', 'TVÄTT', '#5ad1ff'], { jobs: 4, serves: 'goods', cap: 30, price: 4, launder: 70 }, 'Tvättar bilar. Och sedlar.');
b('bank', 'shop', 'Bank', 7000, 260, 2, 200, [30, '#e4dfd0', '#8a8472', 'columns', 'BANK', '#ffd23e'], { jobs: 14, income: 500, launder: 160, beauty: 1 }, 'Ger ränteintäkter och tvättar diskret.');
b('office', 'shop', 'Kontorshus', 6000, 230, 2, 150, [46, '#8bb0b8', '#35525a', 'glass'], { jobs: 30, income: 800, needsEdu: true }, 'Skattepliktiga tjänstemän. Kräver utbildade invånare.');

// --- Industri ---
b('farm', 'industry', 'Gård', 900, 55, 3, 0, [8, '#a8743f', '#7c3f2c', 'farm'], { jobs: 6, produces: { food: 14 } }, 'Odlar mat.');
b('fishery', 'industry', 'Fiskeläge', 1200, 70, 2, 30, [10, '#7d9fb0', '#3f5f6f', 'harbor'], { jobs: 6, produces: { food: 12 } }, 'Färsk fisk. Vid vatten.');
BUILDINGS.fishery.needsWater = true;
b('factory', 'industry', 'Fabrik', 3000, 180, 3, 50, [22, '#9a5b4c', '#5a4a4a', 'factory'], { jobs: 25, produces: { goods: 10 }, pollution: 7 }, 'Jobb och varor. Och sot.');
b('brewery', 'industry', 'Bryggeri', 2200, 130, 2, 40, [18, '#b5793b', '#6e4424', 'factory', 'ÖL', '#ffd23e'], { jobs: 10, produces: { booze: 8 }, uses: { food: 3 }, pollution: 2 }, 'Gör mat till öl.');
b('distillery', 'industry', 'Destilleri', 4200, 210, 2, 120, [22, '#7a4a35', '#3c2a22', 'factory', 'GIN', '#7dffea'], { jobs: 12, produces: { booze: 16 }, uses: { food: 5 }, pollution: 3 }, 'Starkare saker.');
b('techpark', 'industry', 'Techpark', 11000, 420, 3, 350, [26, '#9fc4d6', '#31506b', 'glass', 'TECH', '#7dffea'], { jobs: 35, produces: { goods: 14 }, income: 600, needsEdu: true }, 'Ren industri för utbildade.');
b('construction', 'industry', 'Byggfirma', 2000, 120, 2, 80, [14, '#c29a3a', '#5a5348', 'shop', 'BYGG', '#ffb000'], { jobs: 12, discount: 0.06, launder: 40 }, 'Billigare byggen (6 % per firma, max 24 %). Fakturor som tvättar pengar.');

// --- Samhälle ---
b('police', 'service', 'Polisstation', 2500, 220, 2, 0, [18, '#5b78a8', '#27375c', 'civic', 'POLIS', '#4aa8ff'], { jobs: 10, cover: { police: 9 } }, 'Minskar brott. Ser också DINA brott.');
b('swat', 'service', 'Insatsstyrka', 8000, 650, 2, 300, [22, '#3b4658', '#1c2330', 'civic', 'SWAT', '#4aa8ff'], { jobs: 20, cover: { police: 14 } }, 'Tungt beväpnad ordning.');
b('jail', 'service', 'Fängelse', 6000, 380, 3, 200, [18, '#76767a', '#47474d', 'jail'], { jobs: 18, jail: true, beauty: -4 }, 'Sänker brottsligheten i hela staden.');
b('fire', 'service', 'Brandstation', 2000, 170, 2, 40, [16, '#c0463a', '#6f2620', 'civic', 'BRAND', '#ffb000'], { jobs: 8, cover: { fire: 10 } }, 'Skyddar mot bränder.');
b('clinic', 'service', 'Vårdcentral', 1600, 150, 2, 0, [14, '#eef1f2', '#4aa39a', 'civic', '+', '#ff5964'], { jobs: 6, serves: 'health', cap: 120, price: 2, cover: { health: 8 } }, 'Grundläggande vård.');
b('hospital', 'service', 'Sjukhus', 9000, 720, 3, 250, [36, '#f2f4f5', '#8fb8c4', 'block', '+', '#ff5964'], { jobs: 35, serves: 'health', cap: 600, price: 3, cover: { health: 16 } }, 'Full vård för stora städer.');
b('rehab', 'service', 'Rehabcenter', 3500, 260, 2, 120, [14, '#b7d8b0', '#4d7c56', 'civic', 'HOPP', '#9dff6b'], { jobs: 8, rehab: 6 }, 'Hjälper missbrukare bli fria.');
b('school', 'service', 'Skola', 2200, 190, 2, 40, [18, '#d89b55', '#7a3f2a', 'civic', 'SKOLA', '#ffd23e'], { jobs: 10, serves: 'edu', cap: 200, price: 0, cover: { school: 9 } }, 'Utbildade invånare får bättre jobb.');
b('university', 'service', 'Universitet', 10000, 650, 3, 400, [30, '#a9553f', '#4a2a22', 'columns', 'UNI', '#ffd23e'], { jobs: 30, serves: 'edu', cap: 700, price: 1, cover: { school: 16 }, beauty: 3 }, 'Elitutbildning.');
b('church', 'service', 'Kyrka', 1800, 60, 2, 0, [20, '#d6d0c4', '#5c4a6e', 'church'], { jobs: 2, serves: 'faith', cap: 160, price: 1, beauty: 2 }, 'Moralisterna älskar den.');
b('chapel', 'service', 'Vigselkapell 24h', 1400, 70, 1, 60, [14, '#f7e1ea', '#c2517f', 'church', '♥', '#ff3ea5'], { jobs: 2, serves: 'faith', cap: 50, price: 8, tourism: 10 }, 'Gift dig kl 03. Ångra dig kl 09.');
b('soup', 'service', 'Soppkök', 700, 90, 1, 30, [10, '#a89878', '#5e5240', 'shop', 'SOPPA', '#9dff6b'], { jobs: 2, serves: 'food', cap: 60, price: 0 }, 'Gratis mat åt de fattiga.');

// --- Nöje ---
b('bar', 'fun', 'Sunkbar', 700, 50, 1, 0, [11, '#6b4a3a', '#2f2430', 'shop', 'BAR', '#ff8a3d'], { jobs: 3, serves: 'fun', cap: 50, price: 4, uses: { booze: 1 }, crimeAdd: 3 }, 'Klibbiga golv, billig öl.');
b('pub', 'fun', 'Irländsk pub', 1400, 80, 1, 40, [15, '#2f6b45', '#1d3b28', 'shop', 'PUB', '#9dff6b'], { jobs: 4, serves: 'fun', cap: 65, price: 6, uses: { booze: 1 } }, 'Fiol och mörk öl.');
b('nightclub', 'fun', 'Nattklubb', 3500, 230, 2, 60, [20, '#2b2140', '#171226', 'club', 'CLUB', '#b23eff'], { jobs: 12, serves: 'fun', cap: 160, price: 9, uses: { booze: 3 }, crimeAdd: 6, tourism: 12, night: true, drugSpot: 4 }, 'Bas som skakar kvarteret.');
b('cinema', 'fun', 'Biograf', 2600, 140, 2, 50, [20, '#7c2f45', '#3c1622', 'shop', 'BIO', '#ffd23e'], { jobs: 6, serves: 'fun', cap: 140, price: 5 }, 'Film noir varje kväll.');
b('arcade', 'fun', 'Spelhall', 1100, 70, 1, 20, [12, '#31427a', '#1b2448', 'club', 'ARCADE', '#7dffea'], { jobs: 3, serves: 'fun', cap: 50, price: 4, launder: 20 }, 'Flipper och blinkande lampor.');
b('bowling', 'fun', 'Bowlinghall', 2000, 110, 2, 40, [13, '#d0563f', '#3a5a8a', 'shop', 'BOWL', '#ff8a3d'], { jobs: 6, serves: 'fun', cap: 90, price: 6 }, 'Strike!');
b('boxing', 'fun', 'Boxningsklubb', 1600, 90, 2, 60, [14, '#8a3b32', '#3b3b3b', 'shop', 'BOX', '#ff5964'], { jobs: 5, serves: 'fun', cap: 70, price: 5, thugs: 3 }, 'Underhållning och framtida torpeder.');
b('casino', 'fun', 'Casino', 9000, 500, 3, 150, [30, '#8e1f3f', '#d4a537', 'casino', 'CASINO', '#ffd23e'], { jobs: 30, serves: 'fun', cap: 250, price: 16, uses: { booze: 3 }, launder: 250, crimeAdd: 10, tourism: 45, license: 'casino' }, 'Huset vinner alltid. Kräver spellicens för att vara lagligt.');
b('megacasino', 'fun', 'Lyxcasino & resort', 32000, 1700, 3, 700, [60, '#c9a13b', '#7a1634', 'casino', 'ROYALE', '#ff3ea5'], { jobs: 70, serves: 'fun', cap: 700, price: 20, uses: { booze: 8 }, launder: 700, crimeAdd: 12, tourism: 160, license: 'casino', hotel: 120 }, 'Stadens stolthet. Och skam.');
b('hotel', 'fun', 'Hotell', 4000, 210, 2, 80, [34, '#c9b08a', '#5a3b4e', 'block', 'HOTEL', '#5ad1ff'], { jobs: 12, hotel: 60, income: 150 }, 'Rum åt turisterna.');
b('motel', 'fun', 'Sunkigt motell', 1300, 70, 2, 30, [11, '#9fb3a0', '#7a3b3b', 'motel', 'MOTEL', '#ff5964'], { jobs: 4, hotel: 25, crimeAdd: 4 }, 'Betalas per natt. Eller timme.');
b('themepark', 'fun', 'Nöjesfält', 12000, 700, 3, 400, [30, '#e55c8a', '#3aa6c9', 'ferris', 'TIVOLI', '#ffd23e'], { jobs: 30, serves: 'fun', cap: 450, price: 9, tourism: 90, beauty: 2 }, 'Pariserhjul över neonhavet.');
b('stadium', 'fun', 'Arena', 15000, 850, 3, 550, [20, '#b8bcc8', '#3f8f4f', 'stadium', 'ARENA', '#5ad1ff'], { jobs: 30, serves: 'fun', cap: 800, price: 7, tourism: 70 }, 'Folkets bröd och skådespel.');

// --- Vuxenunderhållning (alla gäster och anställda är 18+) ---
b('sexshop', 'adult', 'Sexshop', 900, 55, 1, 20, [11, '#4a1f3d', '#24101f', 'club', 'XXX', '#ff3ea5'], { jobs: 3, serves: 'vice', cap: 35, price: 7, uses: { goods: 1 } }, 'Diskreta påsar.');
b('peepshow', 'adult', 'Peepshow', 1300, 70, 1, 40, [12, '#511b2e', '#2a0d18', 'club', 'PEEP', '#ff5964'], { jobs: 4, serves: 'vice', cap: 45, price: 6, crimeAdd: 5 }, 'Mynt i automaten.');
b('adultcinema', 'adult', 'Vuxenbio', 1700, 80, 2, 50, [17, '#3d2338', '#1f0f1d', 'shop', 'XXX BIO', '#b23eff'], { jobs: 3, serves: 'vice', cap: 70, price: 6 }, 'Klibbiga stolar ingår.');
b('burlesque', 'adult', 'Burleskteater', 3000, 180, 2, 60, [22, '#8c1c4a', '#2e0d1e', 'columns', 'CABARET', '#ffc46b'], { jobs: 12, serves: 'vice', cap: 90, price: 11, uses: { booze: 1 }, tourism: 25, beauty: 1 }, 'Fjädrar, glitter och klass.');
b('stripclub', 'adult', 'Strippklubb', 3200, 210, 2, 40, [17, '#5a1540', '#230820', 'club', '♥ GIRLS', '#ff3ea5'], { jobs: 12, serves: 'vice', cap: 120, price: 11, uses: { booze: 2 }, launder: 90, crimeAdd: 7, tourism: 18, night: true, drugSpot: 3 }, 'Dollarregn. Utmärkt penningtvätt.');
b('boysclub', 'adult', 'Herrshow', 3200, 210, 2, 80, [17, '#1d2f5e', '#0d1530', 'club', '♠ BOYS', '#5ad1ff'], { jobs: 12, serves: 'vice', cap: 110, price: 11, uses: { booze: 2 }, tourism: 18, night: true }, 'Oljiga magrutor och tjut från publiken.');
b('massage', 'adult', 'Massagesalong', 1200, 70, 1, 50, [12, '#7a4a6a', '#3a1f33', 'shop', 'SPA ♥', '#ff7ad9'], { jobs: 4, serves: 'vice', cap: 30, price: 13, launder: 30 }, 'Lyckligt slut på dagen.');
b('lovehotel', 'adult', 'Kärlekshotell', 3600, 170, 2, 100, [30, '#e06a95', '#7a2247', 'block', 'LOVE', '#ff3ea5'], { jobs: 7, serves: 'vice', cap: 80, price: 10, hotel: 25 }, 'Timpris och speglar i taket.');
b('brothel', 'adult', 'Bordell "Röda Lyktan"', 3800, 220, 2, 90, [22, '#9b2226', '#3b0a0c', 'bordello', '♥♥♥', '#ff2a2a'], { jobs: 14, serves: 'vice', cap: 100, price: 20, crimeAdd: 8, tourism: 22, license: 'brothel', night: true }, 'Med bordellicens: laglig, trygg och beskattad. Utan: svarta pengar.');
b('escort', 'adult', 'Eskortagentur', 2500, 120, 1, 130, [24, '#2c2c3a', '#15151f', 'block', 'VIP', '#ffd23e'], { jobs: 8, serves: 'vice', cap: 40, price: 28, license: 'brothel' }, 'Diskret sällskap för eliten.');
b('swingers', 'adult', 'Swingersklubb', 2800, 130, 2, 120, [13, '#6a2c70', '#2d1133', 'mansion', 'PAR', '#b23eff'], { jobs: 6, serves: 'vice', cap: 80, price: 10, uses: { booze: 1 } }, 'Nycklarna i skålen.');
b('leather', 'adult', 'Läder & Spets', 2400, 130, 2, 160, [16, '#1a1a1e', '#3d0f17', 'club', 'DUNGEON', '#ff2a2a'], { jobs: 8, serves: 'vice', cap: 70, price: 13, tourism: 12, night: true }, 'Fetischklubb med stränga regler.');
b('studio', 'adult', 'Vuxenfilmstudio', 6500, 320, 3, 250, [20, '#6e6a78', '#3a3644', 'factory', '18+', '#ff3ea5'], { jobs: 22, income: 1500, launder: 80 }, 'Exportfilm som drar in stora pengar.');
b('gentlemen', 'adult', 'Gentlemannaklubb', 8000, 380, 2, 350, [28, '#2f1b12', '#0f3b2e', 'columns', 'PRIVÉ', '#ffd23e'], { jobs: 16, serves: 'vice', cap: 70, price: 34, uses: { booze: 3 }, launder: 150, tourism: 20, beauty: 1 }, 'Cigarrer, sammet och hemligheter.');
b('nudebeach', 'adult', 'Naturiststrand', 1500, 40, 2, 100, [3, '#e8cf95', '#e8cf95', 'beach'], { jobs: 2, serves: 'fun', cap: 90, price: 2, tourism: 40, beauty: 3 }, 'Soliga skinkor bakom staketet. Vid vatten.');
BUILDINGS.nudebeach.needsWater = true;

// --- Undre världen (intäkter i svarta pengar) ---
b('weedfarm', 'crime', 'Gräsodling', 1500, 70, 2, 30, [10, '#4b6b3a', '#2f4527', 'greenhouse'], { jobs: 5, produces: { weed: 8 }, illegal: true, license: 'weed', crimeAdd: 3 }, 'Laglig endast med legaliserat gräs.');
b('pilllab', 'crime', 'Pillerlabb', 3500, 140, 2, 80, [14, '#5e6e74', '#37444a', 'factory'], { jobs: 6, produces: { pills: 6 }, illegal: true, crimeAdd: 8, pollution: 3, fireRisk: true }, 'Partypiller. Kan explodera.');
b('powderlab', 'crime', 'Stoftlabb', 7000, 260, 2, 200, [15, '#6b5b6e', '#3b2f40', 'factory'], { jobs: 8, produces: { dust: 5 }, illegal: true, crimeAdd: 12, pollution: 4, fireRisk: true }, '"Stjärnstoft". Enorm vinst, enorm risk.');
b('dealer', 'crime', 'Langargömma', 500, 30, 1, 25, [9, '#4a4a52', '#2a2a30', 'shack', '¤', '#9dff6b'], { jobs: 2, dealer: 7, illegal: true, crimeAdd: 9 }, 'Säljer droger till invånare och turister.');
b('coffeeshop', 'crime', 'Coffeeshop', 1600, 80, 1, 50, [12, '#3f7d3a', '#1f4020', 'shop', '☘ CAFE', '#9dff6b'], { jobs: 4, dealer: 12, onlyWeed: true, license: 'weed', illegal: true, serves: 'fun', cap: 30, price: 4 }, 'Säljer gräs. Helt lagligt om gräs legaliserats.');
b('smuggler', 'crime', 'Smugglarbrygga', 3000, 120, 2, 100, [8, '#4f4436', '#2e271f', 'harbor'], { jobs: 6, smuggle: 25, illegal: true, crimeAdd: 8 }, 'Exporterar drogöverskott mot svarta pengar. Vid vatten.');
BUILDINGS.smuggler.needsWater = true;
b('gambling', 'crime', 'Spelhåla', 1400, 70, 1, 35, [10, '#3a3228', '#1f1a14', 'shack', '♣', '#ffb000'], { jobs: 4, serves: 'fun', cap: 45, price: 14, illegal: true, crimeAdd: 8 }, 'Poker i källaren.');
b('chopshop', 'crime', 'Bildemontering', 1800, 90, 2, 60, [12, '#6e5a4a', '#3b3029', 'factory'], { jobs: 6, dirtyIncome: 900, illegal: true, crimeAdd: 14 }, 'Stulna bilar blir reservdelar.');
b('counterfeit', 'crime', 'Sedeltryckeri', 6000, 200, 2, 250, [16, '#55606b', '#2c343c', 'factory'], { jobs: 8, dirtyIncome: 2600, illegal: true, crimeAdd: 6 }, 'Nytryckta pengar. Drar till sig federala agenter.');
BUILDINGS.counterfeit.heatExtra = 3;
b('hideout', 'crime', 'Gänghögkvarter', 2500, 180, 2, 45, [16, '#3d3d46', '#6e1423', 'shop', '☠', '#ff2a2a'], { jobs: 10, thugs: 10, illegal: true, crimeAdd: 6 }, 'Torpeder till kupper och gängkrig.');
b('mobvilla', 'crime', 'Gudfaderns villa', 9000, 300, 3, 200, [22, '#d9cdb0', '#5e1a1a', 'mansion', '', '#ffd23e'], { jobs: 12, thugs: 15, heatShield: 1, illegal: false, beauty: 2, unique: true }, 'Din maktbas. Skyddar mot hetta.');

// --- Makt & monument ---
b('cityhall', 'power', 'Stadshus', 3000, 150, 3, 0, [30, '#e6dfcc', '#3f7a6b', 'dome', '', '#ffd23e'], { jobs: 12, unique: true, beauty: 3, civic: true }, 'Krävs för att stifta lagar.');
b('newspaper', 'power', 'Tidningsredaktion', 2800, 170, 2, 90, [22, '#b9a98c', '#453c30', 'block', 'NEWS', '#ffd23e'], { jobs: 10, media: 3, unique: true }, 'Vänligt inställd press: +stöd i val.');
b('tvstation', 'power', 'TV-station', 8000, 450, 2, 300, [26, '#54607a', '#2b3245', 'antenna', 'TV', '#5ad1ff'], { jobs: 20, media: 6, unique: true }, 'Propaganda i bästa sändningstid.');
b('courthouse', 'power', 'Domstol', 5500, 300, 2, 200, [24, '#dcd8cf', '#77736a', 'columns', 'LAG', '#ffd23e'], { jobs: 14, courts: true, unique: true }, 'Ordning. Domare kan också mutas.');
b('statue', 'power', 'Staty av dig själv', 5000, 40, 1, 100, [28, '#c9a13b', '#c9a13b', 'statue'], { beauty: 7, unique: true, media: 2 }, 'Blygsamhet är för förlorare.');
b('tower', 'power', 'Syndatornet', 60000, 1500, 3, 800, [110, '#3a2a5e', '#ff3ea5', 'spire', 'SIN', '#ff3ea5'], { jobs: 50, tourism: 250, income: 2500, beauty: 10, unique: true }, 'Det ultimata monumentet över din makt.');

// --- Dekor ---
b('palm', 'deco', 'Palm', 60, 1, 1, 0, [0, '#2f8f4e', '#2f8f4e', 'palm'], { beauty: 1.5, noRoad: true }, 'Lite tropisk känsla.');
b('park', 'deco', 'Park', 300, 12, 1, 0, [0, '#3f8f3f', '#3f8f3f', 'park'], { beauty: 3, noRoad: true }, 'Grönska höjer trivseln.');
b('plaza', 'deco', 'Torg med fontän', 1400, 40, 2, 40, [6, '#b9b2a6', '#5ad1ff', 'fountain'], { beauty: 7, noRoad: true, tourism: 5 }, 'Turisterna fotar.');
b('pool', 'deco', 'Pool med solstolar', 900, 45, 2, 70, [2, '#d8d2c4', '#4fc3e8', 'pool'], { beauty: 5, serves: 'fun', cap: 40, price: 3 }, 'Plask och paraplydrinkar.');
b('neonsign', 'deco', 'Neonskylt', 250, 8, 1, 30, [18, '#444', '#444', 'sign', '♥', '#ff3ea5'], { beauty: 0.5, tourism: 3, noRoad: true }, 'Mer ljus!');
b('billboard', 'deco', 'Reklamtavla', 500, 5, 1, 50, [22, '#ddd', '#333', 'billboard', 'VÄLJ MIG', '#ffd23e'], { beauty: -1, media: 0.5, noRoad: true }, 'Ditt ansikte i jätteformat.');

// --- Fler byggnader ---
b('gasstation', 'infra', 'Bensinmack', 1300, 60, 2, 0, [12, '#e8e8ee', '#d8402c', 'gas', 'MACK', '#ff8a3d'], { jobs: 4, serves: 'goods', cap: 40, price: 6, pollution: 2 }, 'Bensin, kaffe och tvivelaktiga korvar.');
b('refinery', 'industry', 'Raffinaderi', 9000, 480, 3, 250, [30, '#8a8f98', '#4a505a', 'refinery'], { jobs: 30, produces: { goods: 22 }, pollution: 12, fireRisk: true }, 'Enorma vinster. Kan smälla.');
b('poolvilla', 'home', 'Poolvilla', 4200, 90, 2, 80, [18, '#f6d9e2', '#3aa6c9', 'mansion'], { homes: 6, quality: 85, rent: 3.6, beauty: 4 }, 'Palmer, pool och privatliv.');
b('projects', 'home', 'Miljonprogram', 3800, 110, 3, 120, [44, '#9a9c94', '#55574f', 'block'], { homes: 90, quality: 32, rent: 0.8, beauty: -3 }, 'Många hem, lite charm.');
b('houseboat', 'home', 'Husbåtar', 1000, 30, 2, 40, [6, '#b58a5a', '#3f5f6f', 'marina'], { homes: 8, quality: 60, rent: 1.4 }, 'Guppande boende. Vid vatten.');
BUILDINGS.houseboat.needsWater = true;
b('sushi', 'shop', 'Sushibar', 2100, 140, 1, 90, [14, '#26303f', '#b8323c', 'shop', 'SUSHI', '#ff7ad9'], { jobs: 5, serves: 'food', cap: 45, price: 12, uses: { food: 2 } }, 'Rå fisk, raka knivar.');
b('foodtruck', 'shop', 'Matvagnar', 450, 30, 1, 0, [6, '#ffb000', '#2f6e4a', 'stalls'], { jobs: 3, serves: 'food', cap: 40, price: 4 }, 'Tacos till klockan fyra.');
b('nightmarket', 'shop', 'Nattmarknad', 2400, 120, 2, 100, [8, '#c0463a', '#ffd23e', 'stalls'], { jobs: 14, serves: 'goods', cap: 160, price: 5, tourism: 25, crimeAdd: 4, night: true }, 'Allt går att köpa. Nästan allt.');
b('jeweler', 'shop', 'Juvelerare', 2800, 120, 1, 130, [16, '#1f3050', '#c9a13b', 'shop', 'GULD', '#ffd23e'], { jobs: 4, serves: 'goods', cap: 20, price: 30, launder: 60, crimeAdd: 4 }, 'Glittrar. Lockar rånare.');
b('tattoo', 'shop', 'Tatueringsstudio', 700, 45, 1, 30, [12, '#2a2a34', '#7a3fa0', 'shop', 'INK', '#b23eff'], { jobs: 3, serves: 'fun', cap: 30, price: 9 }, 'Permanent beslut på fem minuter.');
b('cardealer', 'shop', 'Bilfirma', 3600, 180, 3, 180, [14, '#dfe6ee', '#2d4a63', 'glass', 'BILAR', '#5ad1ff'], { jobs: 12, serves: 'goods', cap: 40, price: 30, launder: 110 }, 'Begagnat guld på hjul.');
b('firehq', 'service', 'Räddningscentral', 6500, 440, 3, 300, [24, '#d0503f', '#3a3236', 'civic', '112', '#ffb000'], { jobs: 22, cover: { fire: 18 } }, 'Fyra utryckningsfordon.');
b('cemetery', 'service', 'Kyrkogård', 900, 35, 2, 60, [6, '#8a8f88', '#4d5a48', 'cemetery'], { jobs: 2, serves: 'faith', cap: 60, price: 0, beauty: 1 }, 'Förr eller senare hamnar alla här.');
b('library', 'service', 'Bibliotek', 2600, 160, 2, 120, [22, '#c9b090', '#5a3a2a', 'columns', 'BOK', '#ffd23e'], { jobs: 8, serves: 'edu', cap: 250, price: 0, beauty: 3, cover: { school: 7 } }, 'Tyst! Även i Lusthamn.');
b('museum', 'fun', 'Konstmuseum', 7500, 380, 3, 350, [28, '#e8e2d4', '#8a7a5a', 'columns', 'KONST', '#ffc46b'], { jobs: 16, serves: 'fun', cap: 200, price: 10, tourism: 85, beauty: 6 }, 'Äkta mästerverk. De flesta.');
b('zoo', 'fun', 'Djurpark', 8500, 460, 3, 300, [8, '#8a6a3a', '#4a8a44', 'zoo'], { jobs: 18, serves: 'fun', cap: 300, price: 8, tourism: 60, beauty: 3 }, 'Flamingos och en tiger med dåligt humör.');
b('drivein', 'fun', 'Drive-in-bio', 2800, 130, 3, 90, [4, '#e8e8f0', '#47454f', 'drivein'], { jobs: 5, serves: 'fun', cap: 120, price: 7 }, 'Filmen är det minst intressanta.');
b('rooftop', 'fun', 'Takbar', 4500, 250, 2, 200, [46, '#3a3450', '#ff7ad9', 'club', 'SKY BAR', '#5ad1ff'], { jobs: 10, serves: 'fun', cap: 100, price: 17, uses: { booze: 2 }, tourism: 30, night: true }, 'Drinkar med utsikt.');
b('afterclub', 'fun', 'Svartklubb', 1900, 90, 2, 80, [12, '#1c1c22', '#2a1030', 'club', 'AFTER', '#9dff6b'], { jobs: 6, serves: 'fun', cap: 120, price: 10, uses: { booze: 2 }, illegal: true, crimeAdd: 10, night: true, drugSpot: 6 }, 'Öppnar när allt annat stänger.');
b('bathhouse', 'adult', 'Badhus & Bastu', 2600, 140, 2, 90, [16, '#3a6a78', '#1d3a44', 'columns', 'BASTU', '#7dffea'], { jobs: 8, serves: 'vice', cap: 80, price: 11, tourism: 10, beauty: 1 }, 'Ånga, handdukar och skvaller.');
b('pyramid', 'fun', 'Pyramidcasino', 26000, 1300, 3, 500, [46, '#d8a83a', '#8a5a1a', 'pyramid', 'LUXOR', '#5ad1ff'], { jobs: 55, serves: 'fun', cap: 550, price: 18, uses: { booze: 6 }, launder: 500, crimeAdd: 10, tourism: 130, license: 'casino', hotel: 80, unique: true }, 'Faraonisk smaklöshet.');
b('megaresort', 'fun', 'Strandresort', 21000, 1000, 3, 450, [52, '#f4efe4', '#ff7ad9', 'block', 'PARADIS', '#ff7ad9'], { jobs: 45, income: 900, hotel: 180, tourism: 110, beauty: 4 }, 'Allt ingår. Även det som inte borde.');
b('bikerclub', 'crime', 'Motorcykelklubb', 2000, 130, 2, 60, [14, '#3a2a22', '#141418', 'shop', 'MC', '#ff8a3d'], { jobs: 8, thugs: 7, illegal: true, crimeAdd: 8 }, 'Läder, krom och lojalitet.');
b('weedlounge', 'crime', 'Rökklubb', 2300, 100, 2, 130, [14, '#2f5a3a', '#16301f', 'club', 'HAZE', '#9dff6b'], { jobs: 6, serves: 'fun', cap: 80, price: 9, dealer: 14, onlyWeed: true, license: 'weed', illegal: true }, 'Soffor, lavalampor och långa samtal.');
b('radio', 'power', 'Piratradio', 1500, 80, 1, 50, [16, '#5a4a6a', '#2a2036', 'antenna', 'FM', '#ff8a3d'], { jobs: 4, media: 2, unique: true }, 'Din röst i varje kök.');
b('helipad', 'power', 'Helikopterplatta', 5500, 260, 2, 300, [4, '#6a6e78', '#ffd23e', 'helipad'], { jobs: 4, tourism: 25, heatShield: 1, unique: true }, 'Snabb väg ut när det hettar till.');
b('flamingo', 'deco', 'Flamingodamm', 500, 14, 1, 20, [0, '#4fc3e8', '#ff7ad9', 'flamingo'], { beauty: 4, noRoad: true }, 'Rosa fåglar på ett ben.');
b('mural', 'deco', 'Neonmonument', 1100, 20, 1, 60, [30, '#2a2236', '#ff3ea5', 'sign', '★', '#5ad1ff'], { beauty: 3, tourism: 8, noRoad: true }, 'Syns från rymden.');

if (lang === 'en') {
  for (const def of Object.values(BUILDINGS)) {
    [def.name, def.desc] = BUILDINGS_EN[def.id] ?? [def.name, def.desc];
    if (def.look.sign) def.look.sign = tr(def.look.sign);
  }
  for (const c of CATEGORIES) c.name = tr(c.name);
}
