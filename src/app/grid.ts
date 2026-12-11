/**
 * The layout grid. Every size in the pipeline is a multiple of --grid, and
 * text is sized in cap heights (--cap), so changing these two numbers
 * scales everything together. Set on <html> (layout.tsx).
 */

/** One grid cell, in px. */
export const GRID = 26.4;

/**
 * Cap height of Instrument Sans as a fraction of its font size (a capital
 * H is 0.71875em tall). Re-measure this if you change the font.
 */
export const CAP_HEIGHT = 0.71875;

export const GRID_VARS = {
  "--grid": `${GRID}px`,
  "--cap": CAP_HEIGHT,
};
