// Invånarnas inre liv: fler behov, känslor, relationer och minnen.
import { rand, pick } from './state.js';

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const toward = (v, t, k) => v + (t - v) * k;

export const EMOTIONS = {
  happy: { name: 'Glad', icon: '😄' }, content: { name: 'Nöjd', icon: '🙂' }, love: { name: 'Förälskad', icon: '😍' },
  angry: { name: 'Arg', icon: '😠' }, scared: { name: 'Rädd', icon: '😨' }, sad: { name: 'Nedstämd', icon: '😢' },
  bored: { name: 'Uttråkad', icon: '😒' }, lonely: { name: 'Ensam', icon: '🥺' }, stressed: { name: 'Stressad', icon: '😫' },
  high: { name: 'Påtänd', icon: '🤪' }, sick: { name: 'Krasslig', icon: '🤒' }, hungry: { name: 'Hungrig', icon: '😋' },
};

export const NEEDS = [['food', 'Mätthet'], ['rest', 'Sömn'], ['fun', 'Nöje'], ['social', 'Gemenskap'], ['love', 'Kärlek'], ['vice', 'Spänning'], ['safety', 'Trygghet'], ['status', 'Status'], ['health', 'Hälsa']];

export function fill(c) {
  const d = { social: 60, love: 55, rest: 70, safety: 70, status: 45, emotion: 'content', partner: 0, memo: [], rel: 0, shock: 0 };
  for (const [k, v] of Object.entries(d)) if (c[k] === undefined) c[k] = Array.isArray(v) ? [] : v;
}

export function remember(s, c, text) {
  c.memo.unshift({ day: s.day, text });
  if (c.memo.length > 5) c.memo.pop();
}

function feel(c) {
  if (c.health < 40) return 'sick';
  if (c.shock > 20 || c.safety < 30) return 'scared';
  if (c.addict > 45) return 'high';
  if (c.food < 40) return 'hungry';
  if (c.happy < 30) return 'angry';
  if (c.rest < 35) return 'stressed';
  if (c.partner && c.love > 80) return 'love';
  if (c.social < 32) return 'lonely';
  if (c.fun < 40) return 'bored';
  if (c.happy < 45) return 'sad';
  return c.happy > 72 ? 'happy' : 'content';
}

// Körs en gång per dag. Returnerar hur mycket de nya behoven påverkar lyckan.
export function innerLife(s, c, env) {
  fill(c);
  c.safety = clamp(toward(c.safety, 100 - env.crime * 1.6 - env.incidentNear * 30, 0.08));
  c.rest = clamp(toward(c.rest, env.home ? 45 + env.quality * 0.6 - env.pollution * 0.3 - (env.night ? 15 : 0) : 15, 0.07));
  c.social = clamp(toward(c.social, 25 + env.fun * 55 + (c.partner ? 20 : 0), 0.05));
  c.love = clamp(toward(c.love, c.partner ? 92 : 30 + env.vice * 30, 0.03));
  c.status = clamp(toward(c.status, (c.job ? 40 : 15) + env.quality * 0.35 + Math.min(30, c.money / 60), 0.04));
  if (c.shock > 0) c.shock -= 1;
  if (env.incidentNear && rand(s) < 0.15) { c.shock = 30; remember(s, c, 'Såg något hemskt i kvarteret'); }

  // relationer
  if (!c.partner && c.social > 45 && rand(s) < 0.004) {
    const other = pick(s, s.citizens);
    if (other !== c && !other.partner) {
      c.partner = other.id; other.partner = c.id;
      fill(other);
      remember(s, c, `Blev ihop med ${other.name}`); remember(s, other, `Blev ihop med ${c.name}`);
    }
  } else if (c.partner && rand(s) < (c.happy < 40 ? 0.004 : 0.0007)) {
    const other = s.citizens.find((q) => q.id === c.partner);
    if (other) { other.partner = 0; other.love = 10; fill(other); remember(s, other, `${c.name} gjorde slut`); }
    c.partner = 0; c.love = 15;
    remember(s, c, 'Det tog slut');
  }
  c.emotion = feel(c);
  return ((c.safety - 60) * 0.08 + (c.rest - 60) * 0.05 + (c.social - 55) * 0.06 + (c.love - 55) * 0.05 + (c.status - 45) * 0.04);
}
