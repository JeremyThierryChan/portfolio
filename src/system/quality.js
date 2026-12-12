/**
 * How much world this device should be asked to draw.
 *
 * WHY THIS IS DATA AND NOT A GUESS. The phone viewport measured a p95 frame time of 66.6 ms at
 * station 02 — four frames dropped in a row — while desktop sat at 16.7 ms. The cause was not
 * the geometry: it was 32 textures being uploaded in one go. So the degradation is expressed as
 * a few numbers that the scenes and the renderer can both read, rather than as an
 * `if (isMobile)` sprinkled through the components.
 *
 * `constrained` is deliberately coarse-pointer OR narrow, not both: a phone in landscape is
 * still a phone, and a narrow desktop window is still a capable machine but has no more pixels
 * to spend on quality than a tablet.
 */

const query = (value) => {
  try { return window.matchMedia?.(value).matches ?? false; }
  catch { return false; }
};

export function deviceProfile() {
  const coarse = query('(pointer: coarse)');
  const narrow = query('(max-width: 767.98px)');
  const constrained = coarse || narrow;

  return {
    constrained,

    /**
     * Pixel-ratio bounds. The floor is below 1 on constrained devices because a phone at
     * 0.85 dpr still looks sharp at that size, while the same scene at 2 dpr is four times the
     * fill cost for detail nobody can resolve.
     */
    dpr: constrained ? [0.85, 1.25] : [1, 2],

    /**
     * How many photographs station 02 mounts before it starts staggering the rest, and how many
     * it adds per tick. The corridor stays readable — the first batch is the near end — while
     * the rest of the uploads are spread over a second or so instead of one frame.
     */
    photoInitial: constrained ? 8 : 16,
    photoBatch: constrained ? 4 : 6,
    photoDelay: constrained ? 200 : 140,
  };
}
