export const [DEEP_OCEAN, SHALLOW, ICE, MOUNTAIN, TUNDRA, TAIGA, TEMPERATE_FOREST, GRASSLAND, DESERT, RAINFOREST, SAVANNA] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const BIOMES = [
  ['Deep ocean', 0x16306b], ['Shallow sea', 0x2f6fb0], ['Ice', 0xf2f6fa], ['Mountain', 0x8a8178], ['Tundra', 0xa9b39a],
  ['Taiga', 0x3f6b4f], ['Temperate forest', 0x3d8a3a], ['Grassland', 0x8fbf55], ['Desert', 0xe0c98a], ['Rainforest', 0x1f6e2c], ['Savanna', 0xc2b75a],
].map(([name, color], id) => ({ id, name, color }));

export function biomeOf(e, t, rain) {
  if (e < -200) return DEEP_OCEAN;
  if (e < 0) return SHALLOW;
  if (t < -10) return ICE;
  if (e > 3500) return MOUNTAIN;
  if (t < 0) return TUNDRA;
  if (t < 8) return rain > 0.45 ? TAIGA : TUNDRA;
  if (t < 20) return rain > 0.6 ? TEMPERATE_FOREST : rain > 0.25 ? GRASSLAND : DESERT;
  return rain > 0.65 ? RAINFOREST : rain > 0.3 ? SAVANNA : DESERT;
}
