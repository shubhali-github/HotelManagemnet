import { savedLang, translate } from '../i18n.js';

// Small helpers: money/time formatting, image compression, sounds.

export const rupee = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function timeAgo(ms) {
  if (!ms) return '';
  const lang = savedLang();
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return translate(lang, 'just now');
  if (m < 60) return translate(lang, '{m} min ago', { m });
  return translate(lang, '{h} h {m} min ago', { h: Math.floor(m / 60), m: m % 60 });
}

export const fmtTime = (ms) =>
  ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
export const fmtDate = (s) =>
  s ? new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** Days between two yyyy-mm-dd dates, inclusive. Half day = 0.5. */
export function leaveDays(l) {
  if (!l.from) return 0;
  const a = new Date(l.from);
  const b = new Date(l.to || l.from);
  const days = Math.round((b - a) / 86400000) + 1;
  return l.halfDay ? 0.5 : Math.max(days, 0);
}

/**
 * Shrinks a photo from the phone/computer to a small JPEG (max 600px) and returns a data URL.
 * Stored directly in Firestore, so no Firebase Storage (paid plan) is needed.
 */
export function compressImage(file, max = 600, quality = 0.72, type = 'image/jpeg') {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL(type, quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read this image'));
    };
    img.src = url;
  });
}

let audioCtx;
/** Short "ding" for new orders / kitchen replies. Phones also vibrate. */
export function ding(times = 2) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const t = audioCtx.currentTime + i * 0.25;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = i % 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.24);
    }
  } catch {
    /* sound not allowed yet */
  }
  navigator.vibrate?.([120, 60, 120]);
}

export function friendlyError(e) {
  const code = e?.code || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))
    return 'Wrong Login ID or password.';
  if (code.includes('email-already-in-use')) return 'This Login ID is already used. Choose another.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (code.includes('invalid-email')) return 'Login ID can only have letters, numbers, dot and dash.';
  if (code.includes('permission-denied')) return 'You do not have permission for this. (Did you publish firestore.rules?)';
  if (code.includes('network') || code === 'unavailable' || (typeof navigator !== 'undefined' && !navigator.onLine))
    return 'No internet. Orders are saved and go out when the connection is back; billing needs internet.';
  if (code.includes('api-key')) return 'Firebase is not set up yet. Paste your config in src/firebase-config.js.';
  return e?.message || 'Something went wrong.';
}

/** Emoji + colour used when a dish has no photo. */
const CAT_STYLE = [
  [/drink|beverage|juice|lassi|chaas|tea|coffee|shake/i, '🥤', ['#0891b2', '#164e63']],
  [/starter|tikka|kebab|snack/i, '🍢', ['#f97316', '#b45309']],
  [/main|curry|sabzi|gravy/i, '🍛', ['#ea580c', '#7c2d12']],
  [/bread|roti|naan|paratha/i, '🫓', ['#d97706', '#78350f']],
  [/rice|biryani|pulao/i, '🍚', ['#ca8a04', '#713f12']],
  [/chinese|noodle/i, '🍜', ['#dc2626', '#7f1d1d']],
  [/soup/i, '🥣', ['#65a30d', '#365314']],
  [/dessert|sweet/i, '🍨', ['#db2777', '#831843']],
  [/pizza/i, '🍕', ['#e11d48', '#881337']],
  [/burger|sandwich/i, '🍔', ['#ea580c', '#431407']],
];
export function dishStyle(dish) {
  const text = `${dish.category || ''} ${dish.name || ''}`;
  for (const [re, emoji, colors] of CAT_STYLE) if (re.test(text)) return { emoji, colors };
  return { emoji: '🍽️', colors: ['#78716c', '#292524'] };
}

/**
 * Fast dish search for busy counters:
 *  "paneer" (any part of the name, Hindi / Marathi too), "pbm" (first letters → Paneer Butter Masala),
 *  "pa bu" (start of each word), or the dish's short code.
 */
export function matchDish(d, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  const name = (d.name || '').toLowerCase();
  if (`${name} ${d.nameHi || ''} ${d.nameMr || ''}`.toLowerCase().includes(q)) return true;
  if (d.code && d.code.toLowerCase() === q) return true;
  const words = name.split(/[\s-]+/).filter(Boolean);
  if (!q.includes(' ') && words.map((w) => w[0]).join('').startsWith(q)) return true;
  const parts = q.split(/\s+/);
  let k = 0;
  for (const w of words) if (k < parts.length && w.startsWith(parts[k])) k++;
  return k === parts.length;
}
