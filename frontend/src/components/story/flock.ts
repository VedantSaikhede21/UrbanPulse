const POSES = 10;

/** Thirteen flamingos in a loose V, each a little off its place and rhythm. */
const BIRDS = Array.from({ length: 13 }, (_, i) => {
  const lowerArm = i % 2 === 1;
  const rank = (i + 1) >> 1;
  return {
    x: rank * (lowerArm ? 64 : 52) + ((i * 37) % 23),
    y: (lowerArm ? rank * 25 : -rank * 13) + ((i * 53) % 31) - 15,
    size: 0.82 + 0.3 * (((i * 29) % 10) / 10),
    phase: i * 0.37,
  };
});

export function createFlock(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const poses = Array.from({ length: POSES }, (_, i) => {
    const image = new Image();
    image.src = `/story/v2/img/bird-${i}.webp`;
    return image;
  });

  return {
    clear: () => ctx.clearRect(0, 0, canvas.width, canvas.height),
    paint(x: number, y: number, scale: number, opacity: number, time: number) {
      ctx.globalAlpha = opacity;
      for (const bird of BIRDS) {
        const pose = poses[Math.floor(time * 9 + bird.phase * 10) % POSES];
        if (!pose.complete || !pose.naturalWidth) continue;
        const size = 92 * scale * bird.size;
        const bob = Math.sin(time * 1.3 + bird.phase * 5) * 4;
        ctx.save();
        ctx.translate(x + bird.x * scale, y + (bird.y + bob) * scale);
        ctx.scale(-1, 1);
        ctx.drawImage(pose, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  };
}
