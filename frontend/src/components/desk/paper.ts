/** Draws the printed and written sides of the postcards. Every card is 1800 by 1200 units. */
import { locale, t } from '../../lib/i18n';

export const CARD_W = 1800;
export const CARD_H = 1200;
const SCALE = 0.8;
const INK = '#08231A';
const PEN = '#0d2c20';
const FOREST = '#0B5A3C';
const SAGE = '#9DB79A';
const PAPER = '#F6F3EA';
const PETAL = '#FF8FB2';
const STAMP_PINK = '#C93A6C';

type G = CanvasRenderingContext2D;

function sheet(w = CARD_W, h = CARD_H, color = PAPER): [HTMLCanvasElement, G] {
  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const g = canvas.getContext('2d')!;
  g.scale(SCALE, SCALE);
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  return [canvas, g];
}

const print = (g: G, size: number, weight = 500, stretch: CanvasFontStretch = 'normal') => {
  g.font = `${weight} ${size}px "Anek Latin", "Anek Devanagari", sans-serif`;
  if ('fontStretch' in g) g.fontStretch = stretch;
};
const hand = (g: G, size: number) => {
  g.font = `400 ${size}px Kalam, cursive`;
  if ('fontStretch' in g) g.fontStretch = 'normal';
};

/** The fonts that the drawings use; a canvas does not wait for them by itself. */
export const loadFonts = (): Promise<unknown> =>
  Promise.all(['500 100px "Anek Latin"', '650 40px "Anek Latin"', '400 80px Kalam'].map(f => document.fonts.load(f)))
    .then(() => (locale() ? Promise.all([document.fonts.load('500 60px "Anek Devanagari"', 'क'), document.fonts.load('400 80px Kalam', 'क')]) : null))
    .catch(() => null);

export function loadPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((done, failed) => {
    const image = new Image();
    // Signed photo links are on another origin; without this the drawing could not be used in 3D.
    image.crossOrigin = 'anonymous';
    image.onload = () => done(image);
    image.onerror = () => failed(new Error('picture'));
    image.src = url;
  });
}

const day = (d: Date) => d.toLocaleDateString(locale() ?? 'en-GB', { day: 'numeric', month: 'short' });
const time = (d: Date) => d.toLocaleTimeString(locale() ?? 'en-US', { hour: 'numeric', minute: '2-digit' });

/** What a reader sees as letters: a vowel sign stays with its consonant. */
const letters = (word: string): string[] =>
  'Segmenter' in Intl ? [...new (Intl as any).Segmenter(locale() ?? 'en').segment(word)].map((s: { segment: string }) => s.segment) : [...word];

export interface Mark { word: string; date: Date; done?: boolean }
interface MarkStyle { color?: string; fill?: string; tilt?: number; waves?: boolean }

/** A round postmark: a word on the curve, the date and time inside. */
export function postmark(g: G, x: number, y: number, scale: number, { word, date }: Mark, { color = '#fff', fill, tilt = -11, waves = true }: MarkStyle = {}) {
  const circle = (r: number) => { g.beginPath(); g.arc(0, 0, r, 0, 7); };
  g.save();
  g.translate(x, y);
  g.rotate((tilt * Math.PI) / 180);
  g.scale(scale, scale);
  g.lineCap = 'round';
  if (!fill && color === '#fff') { g.shadowColor = 'rgba(8,35,26,.8)'; g.shadowBlur = 12; }
  g.strokeStyle = color;
  circle(130);
  if (fill) { g.fillStyle = fill; g.fill(); }
  g.fillStyle = color;
  g.lineWidth = 7;
  g.stroke();
  g.lineWidth = 4;
  circle(88);
  g.stroke();
  g.textAlign = 'center';
  print(g, 42, 650);
  g.fillText(day(date).toUpperCase(), 0, -4, 160);
  print(g, 35, 650);
  g.fillText(time(date), 0, 36, 150);

  print(g, 29, 650);
  const parts = letters(word.toUpperCase());
  const widths = parts.map(p => g.measureText(p).width + 5);
  let at = -widths.reduce((a, b) => a + b, 0) / 2;
  parts.forEach((p, i) => {
    g.save();
    g.rotate((at + widths[i] / 2) / 101);
    g.fillText(p, 0, -99);
    g.restore();
    at += widths[i];
  });
  if (waves) {
    g.lineWidth = 7;
    for (const [sx, sy] of [[136, -58], [142, -20], [142, 18], [136, 56]]) {
      g.beginPath();
      g.moveTo(sx, sy);
      for (let k = 0; k < 3; k++) {
        const bend = sy - 16 * (k % 2 ? -1 : 1);
        g.bezierCurveTo(sx + 68 * k + 23, bend, sx + 68 * k + 45, bend, sx + 68 * (k + 1), sy);
      }
      g.stroke();
    }
  }
  g.restore();
}

/** Where the postmark sits on the picture side. */
export const FRONT_MARK: [x: number, y: number] = [1190, 340];

export const markFront = (canvas: HTMLCanvasElement, mark: Mark) =>
  postmark(canvas.getContext('2d')!, ...FRONT_MARK, 1.42, mark, mark.done ? { color: PETAL, fill: FOREST } : {});

/** Picture side with a photo. */
export function photoSide(image: HTMLImageElement, mark?: Mark | null): HTMLCanvasElement {
  const [canvas, g] = sheet();
  const w = 1700;
  const h = 1100;
  const s = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  g.drawImage(image, (image.naturalWidth - w / s) / 2, (image.naturalHeight - h / s) / 2, w / s, h / s, 50, 50, w, h);
  if (mark) markFront(canvas, mark);
  return canvas;
}

/** Picture side of a card without a photo: its own words, set large. */
export function wordSide(text: string, small: string, mark?: Mark | null): HTMLCanvasElement {
  const [canvas, g] = sheet();
  g.fillStyle = SAGE;
  g.fillRect(50, 50, 1700, 1100);
  g.fillStyle = INK;
  const size = [190, 160, 136, 116, 98].find(s => { print(g, s, 500, 'semi-expanded'); return wrap(g, text, 1500).length * s * 1.02 <= 480; }) ?? 98;
  print(g, size, 500, 'semi-expanded');
  const lines = wrap(g, text, 1500).slice(0, 6);
  lines.forEach((line, i) => g.fillText(line, 140, 990 - (lines.length - 1 - i) * size * 1.02, 1520));
  print(g, 64, 500);
  g.fillText(small, 140, 1110, 1520);
  if (mark) markFront(canvas, mark);
  return canvas;
}

/** A card that waits for a photo. */
export function blankSide(): HTMLCanvasElement {
  const [canvas, g] = sheet();
  g.fillStyle = SAGE;
  g.fillRect(50, 50, 1700, 1100);
  g.fillStyle = INK;
  g.textAlign = 'center';
  print(g, 110, 500, 'semi-expanded');
  g.fillText(t('Add your photo'), 900, 590, 1600);
  print(g, 56, 400);
  g.fillText(t('Press here, or drop a picture'), 900, 690, 1600);
  return canvas;
}

function postageStamp(g: G, x: number, y: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(8,35,26,.25)';
  g.shadowBlur = 5;
  g.fillRect(0, 0, 300, 370);
  g.shadowBlur = 0;
  g.fillStyle = PAPER;
  const hole = (a: number, b: number) => { g.beginPath(); g.arc(a, b, 9, 0, 7); g.fill(); };
  for (let i = 0; i <= 10; i++) { hole(i * 30, 0); hole(i * 30, 370); }
  for (let i = 1; i < 12; i++) { hole(0, i * 30.8); hole(300, i * 30.8); }
  g.beginPath();
  g.rect(20, 20, 260, 330);
  g.clip();
  g.fillStyle = FOREST;
  g.fillRect(20, 20, 260, 330);
  g.translate(20, 20);
  g.fillStyle = PETAL;
  g.beginPath();
  g.arc(130, 150, 84, 0, 7);
  g.fill();
  g.fillStyle = '#083f2a';
  g.fill(new Path2D('M0 214H34V150H66V192H92V96H128V176H152V128H188V200H214V164H240V214H260V330H0Z'));
  g.strokeStyle = SAGE;
  g.lineWidth = 5;
  for (const v of [262, 282]) g.stroke(new Path2D(`M0 ${v}Q65 ${v - 16} 130 ${v}T260 ${v}`));
  g.fillStyle = '#F3F6EF';
  print(g, 26, 600);
  g.fillText(t('City post'), 18, 40, 224);
  g.restore();
}

function wrap(g: G, text: string, width: number): string[] {
  return text.split('\n').flatMap(part => {
    const lines: string[] = [];
    let line = '';
    for (const word of part.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });
}

const HAND_SIZES = [82, 70, 60, 52, 44, 36];
let ruler: G | null = null;

/** The largest handwriting with which the words still fit on the card. */
export function handSize(text: string): number {
  ruler ??= sheet(10, 10)[1];
  const g = ruler;
  return HAND_SIZES.find(s => { hand(g, s); return wrap(g, text, 870).length * s * 1.42 <= 820; }) ?? HAND_SIZES[HAND_SIZES.length - 1];
}

/** Written side. Leave out `text` and `to` where real fields lie on top of the paper. */
export function writtenSide({ head = 'UrbanPulse', text = '', to = [], mark }: { head?: string; text?: string; to?: string[]; mark?: Mark | null } = {}): HTMLCanvasElement {
  const [canvas, g] = sheet();
  g.fillStyle = FOREST;
  print(g, 36, 560, 'semi-expanded');
  g.fillText(head, 100, 134, 860);
  g.fillStyle = SAGE;
  g.fillRect(1040, 110, 3, 980);
  postageStamp(g, 1400, 90);
  for (let i = 0; i < 3; i++) g.fillRect(1120, 750 + i * 104, 580, 3);
  g.fillStyle = PEN;
  const s = handSize(text);
  hand(g, s);
  // A very long text ends at the edge of the card; the page shows it in full.
  wrap(g, text, 870).slice(0, Math.floor(900 / (s * 1.42))).forEach((line, i) => g.fillText(line, 100, 210 + s * 1.42 * (i + 0.5) + s * 0.36));
  hand(g, 56);
  to.forEach((line, i) => g.fillText(line, 1120, 732 + i * 104, 580));
  if (mark) postmark(g, 1230, 342, 1.05, mark, { color: mark.done ? STAMP_PINK : '#16241d' });
  return canvas;
}

/** The answer of the resident, stamped on the city's card. */
export const ANSWER_MARK: [x: number, y: number] = [760, 960];
export const markAnswer = (canvas: HTMLCanvasElement, mark: Mark) =>
  postmark(canvas.getContext('2d')!, ...ANSWER_MARK, 1.25, mark, { color: FOREST, tilt: 9, waves: false });

/** The sign-in card. The form lies on top of it. */
export function signInSide(): HTMLCanvasElement {
  const [canvas, g] = sheet();
  g.fillStyle = INK;
  print(g, 112, 500, 'semi-expanded');
  if ('letterSpacing' in g) g.letterSpacing = '-2px';
  g.fillText('Welcome', 100, 214);
  g.fillText('back', 100, 330);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = PEN;
  hand(g, 62);
  g.fillText('Your postcards are', 100, 470);
  g.fillText('waiting for you.', 100, 556);
  g.fillStyle = SAGE;
  g.fillRect(920, 110, 3, 980);
  postageStamp(g, 1400, 90);
  return canvas;
}

/** The words behind the letterbox, in world units: the whole sheet, and how far each word starts from the middle. The lid hides more than the body. */
export const WORDS = { w: 10.6, h: 4.7, inner: [1.3, 1.56, 1.2, 1.25], outer: 4.86, lines: [1.72, 3.28] };

/** Two lines of two words, one to each side of the box. All four have the same size. */
export function bigWords(words: string[]): HTMLCanvasElement {
  const px = 220;
  const canvas = document.createElement('canvas');
  canvas.width = WORDS.w * px;
  canvas.height = WORDS.h * px;
  const g = canvas.getContext('2d')!;
  g.scale(px, px);
  g.fillStyle = '#fff';
  // Measured at 100 pixels, because very small type is rounded.
  print(g, 100, 500, 'semi-expanded');
  const size = Math.min(locale() ? 1.36 : 1.6, ...words.map((word, i) => ((WORDS.outer - WORDS.inner[i]) / g.measureText(word).width) * 100));
  words.forEach((word, i) => {
    g.save();
    g.translate(WORDS.w / 2 + (i % 2 ? 1 : -1) * WORDS.inner[i], WORDS.lines[i >> 1]);
    g.scale(size / 100, size / 100);
    g.textAlign = i % 2 ? 'left' : 'right';
    g.fillText(word, 0, 0);
    g.restore();
  });
  return canvas;
}

/** The band under the lid of the letterbox. */
export function bandSide(): HTMLCanvasElement {
  const [canvas, g] = sheet(1240, 210, '#F2709C');
  g.fillStyle = INK;
  g.textAlign = 'center';
  print(g, 128, 600, 'semi-expanded');
  if ('letterSpacing' in g) g.letterSpacing = locale() ? '0px' : '14px';
  g.fillText(t('City post').toUpperCase(), 620, 150, 1160);
  return canvas;
}

/** The white plate on the door of the letterbox. */
export function plateSide({ top, main, lines }: { top: string; main: string; lines: string[] }): HTMLCanvasElement {
  const [canvas, g] = sheet(1210, 840, '#F3F6EF');
  g.textAlign = 'center';
  g.fillStyle = FOREST;
  print(g, 92, 500);
  g.fillText(top, 605, 170, 1080);
  g.fillStyle = INK;
  print(g, 236, 600);
  g.fillText(main, 605, 410, 1080);
  print(g, 78, 400);
  lines.forEach((line, i) => g.fillText(line, 605, 550 + i * 110, 1080));
  return canvas;
}
