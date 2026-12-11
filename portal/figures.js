/* Where the room's figures sit on the portrait (merlyn-square.jpg, 1408 px a side): written by
   tools/figures/prepare.mjs, which also made the files in portal/figures/. A cleaner render: run that again.
   x, y, w, h: where it sits on the picture, in its pixels. Each file is W x H: the figure's colour in its top th rows
   (tw wide; th = h and tw = w where not given), then 16 rows of gap, then its alpha as grey. */
export const REF = 1408, GAP = 16;
export const FIGURES = {
  merlyn: { x: 0, y: 18, w: 1129, h: 1390, W: 1130, H: 2796 },
  archimedes: { x: 196.7, y: 396.6, w: 330.3, h: 506.9, tw: 240, th: 368, W: 240, H: 752, motes: true },
};
export const OWL_EYES = [[0.3016, 0.3416], [0.3504, 0.3469]];   /* Archimedes' eyes, on the picture (his blink) */
