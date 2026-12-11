/**
 * The world's palette, keyed to the time of day.
 *
 * WHY THIS EXISTS RATHER THAN A HARDCODED THEME.
 *
 * The previous site already changed its look by the clock (three style identities, each with
 * a light and a dark mode). If the new 3D world picked its own unrelated colours, the two
 * versions of Jeremy would look like two different people's work. So the same idea carries
 * over, reduced to what a 3D scene actually needs: three moods, each a background, an ink
 * and two accents.
 *
 * The windows match the old schedule exactly:
 *   07:00–12:00  morning  — cold, high contrast, sharp edges
 *   12:00–18:00  noon     — warm, volumetric, paper/amber
 *   18:00–07:00  night    — deep space, single fluorescent accent
 *
 * A palette is data, never a CSS variable: shaders and materials need raw values, and
 * `var(--accent)` cannot be read inside GLSL.
 */

export const MOODS = {
  morning: {
    id: 'morning',
    background: '#eef0f2',
    ink: '#111113',
    accent: '#2f6f5e',
    accent2: '#8aa39b',
    /** Fog density: morning is readable, so less atmosphere. */
    fog: 0.028,
  },
  noon: {
    id: 'noon',
    background: '#fff8ec',
    ink: '#23201b',
    accent: '#9a5b2b',
    accent2: '#d9a05b',
    fog: 0.04,
  },
  night: {
    id: 'night',
    background: '#05070b',
    ink: '#e3e6eb',
    accent: '#4fd1c5',
    accent2: '#2b6f9a',
    fog: 0.055,
  },
};

/**
 * Which mood a given local time belongs to.
 *
 * Exported separately from the clock reading so it can be unit-tested without mocking
 * `Date`, which is the same reason the old schedule module kept its windows as data.
 */
export function moodForHour(hour) {
  if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return MOODS.night;
  if (hour >= 7 && hour < 12) return MOODS.morning;
  if (hour >= 12 && hour < 18) return MOODS.noon;
  return MOODS.night;
}

/** The mood for a moment in time, in the visitor's own timezone. */
export function moodForDate(date = new Date()) {
  return moodForHour(date.getHours());
}
