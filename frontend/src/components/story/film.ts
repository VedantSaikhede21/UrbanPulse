import { H, W } from './math';

const FRAMES = { city: 108, broken: 40, fixed: 40 };
export type Reel = keyof typeof FRAMES;
const PREFIX: Record<Reel, string> = { city: 'c', broken: 'b', fixed: 'f' };
const REELS = Object.keys(FRAMES) as Reel[];
const PARALLEL = 8;

export const lastFrame = (reel: Reel) => FRAMES[reel] - 1;

/**
 * Loads the rendered frames and paints the one the scroll position asks for.
 * Every 8th frame comes first, then the gaps are filled, so the whole story
 * can be scrolled early; until a frame arrives its nearest neighbour stands in.
 */
export function createFilm(canvas: HTMLCanvasElement, onProgress: (done: number) => void) {
  const ctx = canvas.getContext('2d')!;
  const images: Record<Reel, HTMLImageElement[]> = { city: [], broken: [], fixed: [] };
  let painted = '';
  let stopped = false;

  const queue: [Reel, number][] = [];
  const queued = new Set<string>();
  for (const step of [8, 4, 2, 1]) {
    for (const reel of REELS) {
      for (let i = 0; i < FRAMES[reel]; i++) {
        const key = reel + i;
        if ((i % step === 0 || i === lastFrame(reel)) && !queued.has(key)) {
          queued.add(key);
          queue.push([reel, i]);
        }
      }
    }
  }

  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < queue.length && !stopped) {
      const [reel, i] = queue[next++];
      const image = new Image();
      image.src = `/story/v2/frames/${PREFIX[reel]}${String(i).padStart(3, '0')}.webp`;
      try {
        await image.decode();
        images[reel][i] = image;
      } catch {
        // A missing frame is covered by its neighbours.
      }
      done++;
      if (!stopped) onProgress(done / queue.length);
    }
  };
  for (let i = 0; i < PARALLEL; i++) void worker();

  return {
    paint(reel: Reel, position: number) {
      const wanted = Math.round(position);
      for (let d = 0; d < FRAMES[reel]; d++) {
        const i = images[reel][wanted - d] ? wanted - d : wanted + d;
        const image = images[reel][i];
        if (!image) continue;
        if (painted !== reel + i) {
          painted = reel + i;
          ctx.drawImage(image, 0, 0, W, H);
        }
        return;
      }
    },
    stop() {
      stopped = true;
    },
  };
}
