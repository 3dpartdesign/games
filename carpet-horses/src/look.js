// Everything a player can choose in the wardrobe
export const COATS = [['#8a4a26', 'Brown'], ['#211d24', 'Black'], ['#f6f1ec', 'White'], ['#f6f1ec', 'White with black patches']];
export const MANES = [['#2a1c1c', 'Dark'], ['#f7ecd8', 'Cream'], ['#d9a254', 'Golden'], ['#ff8fc0', 'Pink'], ['#a98bf0', 'Lilac'], ['#6fd0de', 'Turquoise']];
export const OUTFITS = [['#f2689f', 'Pink'], ['#8f6fe0', 'Purple'], ['#3fb6c6', 'Turquoise'], ['#e8485c', 'Red'], ['#4d86e0', 'Blue'], ['#5bb974', 'Green'], ['#f5a93b', 'Orange'], ['#ffd6e6', 'Powder pink']];
export const HAIRS = [['#5a3320', 'Brown'], ['#edc46b', 'Blond'], ['#241a1e', 'Black'], ['#c4572b', 'Red'], ['#f58bb9', 'Pink']];
export const SKINS = [['#ffd9c2', 'Light'], ['#f0bd98', 'Medium'], ['#c98a62', 'Tan'], ['#8a5638', 'Dark']];
export const STYLES = ['Flowing', 'Plaited', 'Short'], HAIRDOS = ['Ponytail', 'Plaits', 'Long', 'Short'], EXTRAS = ['None', 'Bows', 'Flowers', 'Unicorn', 'Garland'];
// g: 0 girl, 1 boy; o outfit, h hair, y hairdo, s skin; horse: c coat, m mane color, t mane style, p saddle pad, x extras
export const KEYS = { g: 2, o: OUTFITS.length, h: HAIRS.length, y: 4, s: SKINS.length, c: 4, m: MANES.length, t: 3, p: OUTFITS.length, x: 5 };
const R = n => Math.random() * n | 0; export const randomLook = () => { const L = {}; for (const k in KEYS) L[k] = R(KEYS[k]); L.g = Math.random() < .25 ? 1 : 0; if (L.g) L.y = 3; else if (L.y === 3) L.y = 0; if (Math.random() < .5) L.p = L.o; return L; };
export const safeLook = q => { const L = {}; for (const k in KEYS) { const v = q && typeof q === 'object' ? q[k] : 0; L[k] = Number.isInteger(v) && v >= 0 && v < KEYS[k] ? v : 0; } return L; };
export const HORSES = ['Starlight', 'Biscuit', 'Clover', 'Moonbeam', 'Cookie', 'Bluebell', 'Pepper', 'Honey', 'Snowflake', 'Domino', 'Maple', 'Pumpkin'];
