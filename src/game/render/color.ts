const cache = new Map<string, string>();

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mix two hex colours (t = 0 → a, 1 → b). Results are cached. */
export function mixHex(a: string, b: string, t: number): string {
  const q = Math.round(t * 20) / 20;
  if (q <= 0) return a;
  const key = `${a}|${b}|${q}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const out = `rgb(${Math.round(r1 + (r2 - r1) * q)},${Math.round(g1 + (g2 - g1) * q)},${Math.round(b1 + (b2 - b1) * q)})`;
  if (cache.size > 4000) cache.clear();
  cache.set(key, out);
  return out;
}

export function darken(hex: string, t: number): string {
  return mixHex(hex, '#000000', t);
}

export function lighten(hex: string, t: number): string {
  return mixHex(hex, '#ffffff', t);
}
