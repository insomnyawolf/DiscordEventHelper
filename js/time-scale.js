// Where times go on the timeline. Distances grow with the logarithm of the time between neighbours, so "15 minutes
// before" and "3 days before" fit on the same line, and there is detail around every slot, not only the first.
// Times are in minutes, positions in the scale's own units (the first point is at 0).

/** Gaps well under this many minutes grow evenly; longer ones, more and more slowly. */
const EVEN = 15;
/** A gap never takes more than this (about 8 hours' worth): beyond it, only its written length tells. */
const MAX_GAP = 3.5;
/** How far past either end a position can point (about 2 years). */
const MAX_REACH = 11;

/**
 * @param {number} minutes
 * @returns {number}
 */
function sizeOf(minutes) {
  return Math.log1p(minutes / EVEN);
}

/**
 * @param {number} size
 * @returns {number} the minutes that take that size
 */
function minutesOf(size) {
  return EVEN * Math.expm1(Math.min(size, MAX_REACH));
}

/**
 * @param {number[]} times the slots' times, in any order (at least one)
 * @returns {{ size: number, toPosition: (time: number) => number, toTime: (position: number) => number }}
 *   size: where the last one is; toPosition and toTime undo each other
 */
export function timeScale(times) {
  const points = [...new Set(times)].sort((a, b) => a - b);
  const positions = [0];
  for (let i = 1; i < points.length; i++) {
    positions.push(positions[i - 1] + Math.min(sizeOf(points[i] - points[i - 1]), MAX_GAP));
  }
  const [first, last, size] = [points[0], points.at(-1), positions.at(-1)];

  function toPosition(time) {
    if (time <= first) return -sizeOf(first - time);
    if (time >= last) return size + sizeOf(time - last);
    const i = points.findIndex(point => point > time);
    // Inside a gap both of its ends get the detail.
    const [before, after] = [sizeOf(time - points[i - 1]), sizeOf(points[i] - time)];
    return positions[i - 1] + (positions[i] - positions[i - 1]) * before / (before + after);
  }

  function toTime(position) {
    if (position <= 0) return first - minutesOf(-position);
    if (position >= size) return last + minutesOf(position - size);
    // No formula for the inside of a gap: close in on it by halves.
    let [low, high] = [first, last];
    while (high - low > 0.1) {
      const middle = (low + high) / 2;
      if (toPosition(middle) < position) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  return { size, toPosition, toTime };
}
