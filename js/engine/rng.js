// Seeded PRNG (Mulberry32) & statistical distributions for realistic baseball simulation

export class RNG {
  constructor(seed = Date.now()) {
    this.state = (seed >>> 0) || 123456789;
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min, max) {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  float(min, max) {
    return this.next() * (max - min) + min;
  }

  chance(p) {
    return this.next() < p;
  }

  pick(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(this.next() * arr.length)];
  }

  shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Box-Muller normal distribution
  gaussian(mean = 0, stdDev = 1) {
    let u = 0;
    let v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    return mean + z * stdDev;
  }

  clampInt(val, min, max) {
    return Math.max(min, Math.min(max, Math.round(val)));
  }

  normalInt(mean, stdDev, min, max) {
    return this.clampInt(this.gaussian(mean, stdDev), min, max);
  }
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}
