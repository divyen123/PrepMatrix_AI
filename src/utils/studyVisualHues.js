/** Each stage has a colour of its own. They go once round the colour wheel, so neighbours are easy to tell apart. */
export const hueOf = (index, count) => Math.round((250 + index * 360 / Math.max(count, 8)) % 360);

/** Colours for two to four things side by side, such as the columns of a comparison or the variables of a formula. */
export const SIDE_HUES = [250, 45, 155, 320];
