import { hexToInt } from './util.js';

/** Discord timestamp style used when nothing else is chosen. */
export const DEFAULT_FORMAT = 'f';
/** Discord blurple: the embed accent when none is set. */
export const DEFAULT_COLOR = '#5865f2';
export const DEFAULT_COLOR_INT = hexToInt(DEFAULT_COLOR);
