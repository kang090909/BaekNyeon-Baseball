import {
  POTENTIAL_TIERS,
  PITCH_CATALOG,
  PITCH_RARITY_WEIGHT,
  SALARY_CAP_BASE_CEILING,
  getSalaryCapForYear,
  rollPotentialTier,
  generateKoreanName,
  generateForeignName,
  generateAsiaQuarterMeta
} from '../data/constants.js';
import { clamp } from './rng.js';

export function isPitcher(pos) {
  return pos === 'SP' || pos === 'RP';
}

export function createEmptyStats(year, teamId) {
  return {
    year,
    teamId,
    // Batting
    g: 0, dhG: 0, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0,
    r: 0, rbi: 0, bb: 0, so: 0, sb: 0, cs: 0, sf: 0, hbp: 0,
    po: 0, ast: 0, err: 0,
    posGames: {},
    // Pitching
    pg: 0, gs: 0, outs: 0, w: 0, l: 0, sv: 0, hld: 0,
    er: 0, ra: 0, ph: 0, phr: 0, pbb: 0, pso: 0, phbp: 0, wp: 0,
    qs: 0, qsp: 0, cg: 0, sho: 0, ir: 0, irs: 0,
    // Derived caches
    war: 0, bWar: 0, dWar: 0
  };
}

export function createEmptyCareer() {
  return {
    g: 0, dhG: 0, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0,
    r: 0, rbi: 0, bb: 0, so: 0, sb: 0, cs: 0, sf: 0, hbp: 0,
    po: 0, ast: 0, err: 0,
    pg: 0, gs: 0, outs: 0, w: 0, l: 0, sv: 0, hld: 0,
    er: 0, ra: 0, ph: 0, phr: 0, pbb: 0, pso: 0, phbp: 0, wp: 0,
    qs: 0, qsp: 0, cg: 0, sho: 0, ir: 0, irs: 0,
    war: 0, bWar: 0, dWar: 0
  };
}

export function mergeStatsInto(target, src) {
  const keys = [
    'g', 'dhG', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'r', 'rbi', 'bb', 'so', 'sb', 'cs', 'sf', 'hbp',
    'po', 'ast', 'err',
    'pg', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'er', 'ra', 'ph', 'phr', 'pbb', 'pso', 'phbp', 'wp',
    'qs', 'qsp', 'cg', 'sho', 'ir', 'irs'
  ];
  for (const k of keys) {
    target[k] = (target[k] || 0) + (src[k] || 0);
  }
  target.war = Number(((target.war || 0) + (src.war || 0)).toFixed(2));
  target.bWar = Number(((target.bWar || 0) + (src.bWar || 0)).toFixed(2));
  target.dWar = Number(((target.dWar || 0) + (src.dWar || 0)).toFixed(2));
}

export function getBatterDefenseScore(r) {
  const arm = r.arm ?? r.throw ?? 55;
  return (r.fielding || 55) * 0.36 + (r.throw || 55) * 0.22 + arm * 0.16 + (r.reflex || 55) * 0.16 + (r.speed || 55) * 0.10;
}

// #10 선수 신장(cm)·체중(kg) 현실적 생성 (투수·외국인은 더 큰 체격)
export function generatePlayerPhysique(rng, { pos = 'CF', isForeign = false, isAsiaQuarter = false, ratings = null } = {}) {
  const pit = isPitcher(pos);
  let hMean = pit ? 185.5 : 180.5;
  let wMean = pit ? 88.5 : 83.0;

  if (!pit) {
    if (pos === '1B') { hMean += 4.2; wMean += 9.5; }
    else if (pos === 'C') { hMean += 0.5; wMean += 7.5; }
    else if (pos === '3B' || pos === 'RF' || pos === 'LF') { hMean += 2.2; wMean += 4.5; }
    else if (pos === '2B' || pos === 'SS') { hMean -= 2.2; wMean -= 4.5; }
    else if (pos === 'CF') { hMean -= 0.5; wMean -= 2.5; }
  } else if (pos === 'SP') {
    hMean += 1.2; wMean += 1.8;
  }

  if (isForeign) {
    hMean += pit ? 6.8 : 5.5;
    wMean += pit ? 11.5 : 10.0;
  } else if (isAsiaQuarter) {
    hMean += pit ? 1.5 : 0.6;
    wMean += pit ? 2.5 : 1.5;
  }

  if (ratings) {
    if (!pit) {
      wMean += ((ratings.power || 60) - 60) * 0.18 - ((ratings.speed || 60) - 60) * 0.12;
      hMean += ((ratings.power || 60) - 60) * 0.06;
    } else {
      hMean += ((ratings.velocity || 60) - 60) * 0.09;
      wMean += ((ratings.velocity || 60) - 60) * 0.14;
    }
  }

  const heightCm = rng.normalInt(hMean, isForeign ? 4.2 : 3.8, 168, isForeign ? 206 : 199);
  const weightKg = rng.normalInt(wMean + (heightCm - hMean) * 0.65, 5.2, 66, isForeign ? 126 : 115);
  return { heightCm, weightKg };
}

// #9 선수 부포지션 생성 (내야→인접 내야, 외야→다른 외야, 간혹 내외야 유틸, 단일 포지션 선수도 공존!)
export function generateSecondaryPositions(rng, pos) {
  if (isPitcher(pos)) return [];
  const r = rng.next();
  switch (pos) {
    case 'C':
      if (r < 0.58) return [];
      if (r < 0.92) return ['1B'];
      return ['1B', 'LF'];
    case '1B':
      if (r < 0.34) return [];
      if (r < 0.76) return ['3B'];
      if (r < 0.90) return ['LF'];
      return ['3B', 'RF'];
    case '2B':
      if (r < 0.22) return [];
      if (r < 0.58) return ['SS'];
      if (r < 0.80) return ['3B'];
      if (r < 0.93) return ['SS', '3B'];
      return ['SS', 'CF'];
    case '3B':
      if (r < 0.22) return [];
      if (r < 0.64) return ['1B'];
      if (r < 0.82) return ['SS'];
      if (r < 0.93) return ['1B', 'LF'];
      return ['2B', '1B'];
    case 'SS':
      if (r < 0.18) return [];
      if (r < 0.54) return ['2B'];
      if (r < 0.78) return ['3B'];
      if (r < 0.93) return ['2B', '3B'];
      return ['2B', 'CF'];
    case 'LF':
      if (r < 0.22) return [];
      if (r < 0.62) return ['RF'];
      if (r < 0.80) return ['CF'];
      if (r < 0.91) return ['RF', 'CF'];
      return ['RF', '1B'];
    case 'CF':
      if (r < 0.18) return [];
      if (r < 0.56) return ['LF', 'RF'];
      if (r < 0.78) return ['LF'];
      if (r < 0.93) return ['RF'];
      return ['LF', '2B'];
    case 'RF':
      if (r < 0.22) return [];
      if (r < 0.62) return ['LF'];
      if (r < 0.80) return ['CF'];
      if (r < 0.91) return ['LF', 'CF'];
      return ['LF', '1B'];
    default:
      return [];
  }
}

export function getPitcherDefenseScore(r) {
  return (r.fielding || 55) * 0.45 + (r.reflex || 55) * 0.30 + (r.pickoff || 55) * 0.25;
}

export function calcOVR(player) {
  const r = player.ratings;
  if (player.pos === 'SP') {
    return Math.round(
      r.velocity * 0.16 + r.stuff * 0.19 + r.control * 0.19 + r.stamina * 0.13 +
      r.fastball * 0.13 + r.breaking * 0.13 + r.mental * 0.05 + r.matchup * 0.02
    );
  }
  if (player.pos === 'RP') {
    return Math.round(
      r.velocity * 0.20 + r.stuff * 0.22 + r.control * 0.20 +
      r.fastball * 0.15 + r.breaking * 0.15 + r.mental * 0.06 + r.matchup * 0.02
    );
  }
  const def = getBatterDefenseScore(r);
  const run = (r.speed * 0.55 + r.baserunning * 0.45);
  switch (player.pos) {
    case 'C':
      return Math.round(r.contact * 0.23 + r.power * 0.18 + r.eye * 0.16 + def * 0.30 + r.mental * 0.07 + run * 0.04 + r.matchup * 0.02);
    case 'SS':
      return Math.round(r.contact * 0.24 + r.power * 0.16 + r.eye * 0.16 + def * 0.27 + run * 0.10 + r.mental * 0.05 + r.matchup * 0.02);
    case '2B':
    case 'CF':
      return Math.round(r.contact * 0.26 + r.power * 0.17 + r.eye * 0.16 + def * 0.22 + run * 0.12 + r.mental * 0.05 + r.matchup * 0.02);
    case '3B':
      return Math.round(r.contact * 0.26 + r.power * 0.26 + r.eye * 0.17 + def * 0.17 + run * 0.07 + r.mental * 0.05 + r.matchup * 0.02);
    case '1B':
      return Math.round(r.contact * 0.29 + r.power * 0.34 + r.eye * 0.21 + def * 0.06 + run * 0.03 + r.mental * 0.05 + r.matchup * 0.02);
    default: // LF, RF
      return Math.round(r.contact * 0.27 + r.power * 0.30 + r.eye * 0.18 + def * 0.10 + run * 0.08 + r.mental * 0.05 + r.matchup * 0.02);
  }
}

// Pure grade S / A / B / C / D / E (no + / -)
export function gradeFromValue(v) {
  if (v >= 95) return 'S';
  if (v >= 82) return 'A';
  if (v >= 71) return 'B';
  if (v >= 59) return 'C';
  if (v >= 46) return 'D';
  return 'E';
}

// Realistic KBO calibration: KBO 1군 평균 = 143.0 km/h & 2300 RPM!
export function getPitcherVeloRpm(player) {
  if (!isPitcher(player.pos)) return null;
  const r = player.ratings;
  const avgVelo = Number(clamp(143.0 + (r.velocity - 56.5) * 0.21 + (r.fastball - 56.5) * 0.08, 132.0, 158.0).toFixed(1));
  const maxVelo = Number(clamp(avgVelo + 3.6 + Math.max(0, (r.velocity - 55) * 0.03), avgVelo + 3.0, 163.0).toFixed(1));
  // #4 KBO 현실 직구 RPM: 리그 평균 ~2,250 (2,200~2,300), 높은 편 2,400+, 최상급 2,500+
  const avgRpm = Math.round(clamp(2245 + (r.stuff - 58) * 6.2 + (r.fastball - 58) * 1.8, 1950, 2650));
  const maxRpm = Math.round(clamp(avgRpm + 95 + Math.max(0, (r.stuff - 60) * 1.1), avgRpm + 75, 2760));
  return { avgVelo, maxVelo, avgRpm, maxRpm };
}

const PITCH_BY_ID = new Map(PITCH_CATALOG.map((p) => [p.id, p]));
const PITCH_FAMILY = {
  FOUR_SEAM: '4FB', TWO_SEAM: 'SINK', SINKER: 'SINK', CUTTER: 'CUT',
  SPLITTER: 'SPLIT', SPLINKER: 'SPLIT',
  SLIDER: 'SL', SWEEPER: 'SL', SLURVE: 'SL',
  CURVE: 'CB', KNUCKLE_CURVE: 'CB', POWER_CURVE: 'CB', CURVE_12_6: 'CB',
  CHANGEUP: 'CH', CIRCLE_CH: 'CH', VULCAN_CH: 'CH', KICK_CH: 'CH',
  FORKBALL: 'FORK', KNUCKLEBALL: 'EXOTIC', SCREWBALL: 'EXOTIC', EEPHUS: 'EXOTIC', PALMBALL: 'EXOTIC'
};

function weightedPickFromEntries(rng, entries, usedIds, usedFamilies) {
  const avail = entries.filter(([id]) => {
    if (usedIds.has(id)) return false;
    const fam = PITCH_FAMILY[id];
    if (fam && usedFamilies.has(fam)) return false;
    return PITCH_BY_ID.has(id);
  });
  if (!avail.length) return null;
  const totalW = avail.reduce((s, [, w]) => s + w, 0);
  let roll = rng.next() * totalW;
  for (const [id, w] of avail) {
    roll -= w;
    if (roll <= 0) return PITCH_BY_ID.get(id);
  }
  return PITCH_BY_ID.get(avail[avail.length - 1][0]);
}

const PRIMARY_FB_POOL = [['FOUR_SEAM', 75], ['SINKER', 14], ['TWO_SEAM', 11]];
const SECONDARY_FB_POOL = [['CUTTER', 34], ['TWO_SEAM', 26], ['SINKER', 24], ['SPLITTER', 12], ['SPLINKER', 4]];
const SLIDER_POOL = [['SLIDER', 62], ['SWEEPER', 27], ['SLURVE', 11]];
const CURVE_POOL = [['CURVE', 56], ['KNUCKLE_CURVE', 16], ['POWER_CURVE', 15], ['CURVE_12_6', 13]];
const OFFSPEED_POOL = [
  ['CHANGEUP', 34], ['FORKBALL', 24], ['SPLITTER', 20],
  ['CIRCLE_CH', 9], ['VULCAN_CH', 5], ['KICK_CH', 5],
  ['PALMBALL', 1.4], ['SCREWBALL', 0.8], ['KNUCKLEBALL', 0.5], ['EEPHUS', 0.3]
];

export function generatePitchArsenal(rng, pos, baseLevel) {
  const isSP = pos === 'SP';
  // 현실 프로 투수 구종 수: 선발 4~6구종 (4구종 46%, 5구종 40%, 6구종 14%), 불펜 3~4구종 (3구종 58%, 4구종 42%)
  const rCount = rng.next();
  const targetCount = isSP
    ? (rCount < 0.46 ? 4 : rCount < 0.86 ? 5 : 6)
    : (rCount < 0.58 ? 3 : 4);

  const chosen = [];
  const usedIds = new Set();
  const usedFams = new Set();

  const addPitch = (meta, bonus = 0) => {
    if (!meta || usedIds.has(meta.id)) return false;
    usedIds.add(meta.id);
    if (PITCH_FAMILY[meta.id]) usedFams.add(PITCH_FAMILY[meta.id]);
    chosen.push({
      id: meta.id,
      name: meta.name,
      category: meta.category,
      rarity: meta.rarity,
      rating: clamp(Math.round(baseLevel + rng.gaussian(bonus, 6)), 28, 99)
    });
    return true;
  };

  // 1) 주무기 패스트볼 (포심/싱커/투심)
  const p1 = weightedPickFromEntries(rng, PRIMARY_FB_POOL, usedIds, usedFams) || PITCH_BY_ID.get('FOUR_SEAM');
  addPitch(p1, 3);

  // 2) 필수 브레이킹볼 1개 (슬라이더·스위퍼 또는 커브 계열)
  const pickSliderFirst = rng.chance(isSP ? 0.64 : 0.74);
  const p2 = weightedPickFromEntries(rng, pickSliderFirst ? SLIDER_POOL : CURVE_POOL, usedIds, usedFams);
  addPitch(p2, 1);

  // 3) 3번째 구종: 선발은 필수 오프스피드/종변화구, 불펜은 오프스피드(62%)/보조패스트볼(23%)/반대 브레이킹볼(15%)
  if (isSP) {
    const p3 = weightedPickFromEntries(rng, OFFSPEED_POOL, usedIds, usedFams);
    addPitch(p3, 0);
  } else {
    const roll3 = rng.next();
    const pool3 = roll3 < 0.62 ? OFFSPEED_POOL : roll3 < 0.85 ? SECONDARY_FB_POOL : (pickSliderFirst ? CURVE_POOL : SLIDER_POOL);
    const p3 = weightedPickFromEntries(rng, pool3, usedIds, usedFams) || weightedPickFromEntries(rng, OFFSPEED_POOL, usedIds, usedFams);
    addPitch(p3, 0);
  }

  // 4~6) 추가 현실 레퍼토리 (반대 브레이킹볼 / 보조 패스트볼 / 추가 오프스피드 — 동일 계열 중복 없음!)
  const extraOrder = [
    pickSliderFirst ? CURVE_POOL : SLIDER_POOL,
    SECONDARY_FB_POOL,
    OFFSPEED_POOL,
    SLIDER_POOL,
    CURVE_POOL
  ];
  let guard = 0;
  while (chosen.length < targetCount && guard < 12) {
    guard += 1;
    const pool = guard === 1
      ? (rng.chance(0.58) ? extraOrder[0] : extraOrder[1])
      : extraOrder[(guard - 1) % extraOrder.length];
    const nextP = weightedPickFromEntries(rng, pool, usedIds, usedFams);
    if (nextP) addPitch(nextP, -2);
  }

  return chosen;
}

// 기존 세이브의 2구종/비현실 구종 투수(예: 포심+체인지업만 보유)를 현실 레퍼토리로 자동 보강!
export function normalizePitchArsenal(rng, player) {
  if (!player || !isPitcher(player.pos)) return false;
  const minCount = player.pos === 'SP' ? 4 : 3;
  const cur = Array.isArray(player.pitches) ? player.pitches : [];
  const hasBrk = cur.some((p) => p.category === 'BRK');
  const hasOff = cur.some((p) => p.category === 'OFF' || p.id === 'SPLITTER');
  if (cur.length >= minCount && hasBrk && (player.pos !== 'SP' || hasOff)) return false;

  const baseLevel = Math.round(((player.ratings?.breaking || 60) + (player.ratings?.stuff || 60)) / 2);
  const usedIds = new Set(cur.map((p) => p.id));
  const usedFams = new Set(cur.map((p) => PITCH_FAMILY[p.id]).filter(Boolean));
  const next = cur.slice();

  const pushNew = (meta, bonus = -1) => {
    if (!meta || usedIds.has(meta.id)) return false;
    usedIds.add(meta.id);
    if (PITCH_FAMILY[meta.id]) usedFams.add(PITCH_FAMILY[meta.id]);
    next.push({
      id: meta.id,
      name: meta.name,
      category: meta.category,
      rarity: meta.rarity,
      rating: clamp(Math.round(baseLevel + rng.gaussian(bonus, 5)), 30, 96)
    });
    return true;
  };

  if (!next.some((p) => p.category === 'FB')) {
    const fb = weightedPickFromEntries(rng, PRIMARY_FB_POOL, usedIds, usedFams) || PITCH_BY_ID.get('FOUR_SEAM');
    if (fb) {
      usedIds.add(fb.id);
      usedFams.add(PITCH_FAMILY[fb.id]);
      next.unshift({ id: fb.id, name: fb.name, category: fb.category, rarity: fb.rarity, rating: clamp(Math.round(baseLevel + 2), 35, 96) });
    }
  }
  if (!next.some((p) => p.category === 'BRK')) {
    const brkPool = rng.chance(0.68) ? SLIDER_POOL : CURVE_POOL;
    pushNew(weightedPickFromEntries(rng, brkPool, usedIds, usedFams), 0);
  }
  if (player.pos === 'SP' && !next.some((p) => p.category === 'OFF' || p.id === 'SPLITTER')) {
    pushNew(weightedPickFromEntries(rng, OFFSPEED_POOL, usedIds, usedFams), -1);
  }
  const fillPools = [CURVE_POOL, SLIDER_POOL, SECONDARY_FB_POOL, OFFSPEED_POOL];
  let g = 0;
  while (next.length < minCount && g < 10) {
    const pool = fillPools[g % fillPools.length];
    pushNew(weightedPickFromEntries(rng, pool, usedIds, usedFams), -2);
    g += 1;
  }
  player.pitches = next;
  return true;
}

// #20 투수 보유 구종별 현실적 구사율(%) 산출 (합계 100%)
export function computePitchUsage(pitches = [], pos = 'SP') {
  if (!Array.isArray(pitches) || pitches.length === 0) return [];
  if (pitches.length === 1) return [{ ...pitches[0], usage: 100 }];

  const isRP = pos === 'RP';
  const weights = pitches.map((pt, idx) => {
    const ratingFactor = 0.72 + Math.max(0, (Number(pt.rating || 60) - 40)) * 0.011;
    let baseW = 12;
    if (idx === 0) {
      baseW = isRP ? 52 : 44; // 주무기 패스트볼
    } else if (idx === 1) {
      baseW = isRP ? 28 : 23; // 제1 변화구
    } else if (idx === 2) {
      baseW = isRP ? 14 : 16; // 제2 변화구/오프스피드
    } else if (idx === 3) {
      baseW = isRP ? 8 : 11;
    } else {
      baseW = 6;
    }
    if (pt.category === 'FB' && idx > 0) baseW *= 1.05;
    if (pt.id === 'EEPHUS' || pt.id === 'KNUCKLEBALL') baseW *= 0.45;
    return Math.max(2, baseW * ratingFactor);
  });

  const sumW = weights.reduce((s, w) => s + w, 0) || 1;
  const raw = weights.map((w) => (w / sumW) * 100);
  const ints = raw.map((v) => Math.max(2, Math.floor(v)));
  let diff = 100 - ints.reduce((s, v) => s + v, 0);

  // Distribute remainder by largest fractional parts
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  let k = 0;
  while (diff !== 0 && k < 50) {
    const idx = order[k % order.length].i;
    if (diff > 0) {
      ints[idx] += 1;
      diff -= 1;
    } else if (ints[idx] > 2) {
      ints[idx] -= 1;
      diff += 1;
    }
    k += 1;
  }
  return pitches.map((pt, i) => ({ ...pt, usage: ints[i] }));
}

export function calcBattingMetrics(st, player = null) {
  const ab = st.ab || 0;
  const pa = st.pa || 0;
  const h = st.h || 0;
  const d2 = st.d2 || 0;
  const d3 = st.d3 || 0;
  const hr = st.hr || 0;
  const singles = Math.max(0, h - d2 - d3 - hr);
  const tb = singles + 2 * d2 + 3 * d3 + 4 * hr;
  const avg = ab > 0 ? h / ab : 0;
  const obpDen = ab + (st.bb || 0) + (st.hbp || 0) + (st.sf || 0);
  const obp = obpDen > 0 ? (h + (st.bb || 0) + (st.hbp || 0)) / obpDen : 0;
  const slg = ab > 0 ? tb / ab : 0;
  const ops = obp + slg;
  const woba = obpDen > 0
    ? (0.69 * ((st.bb || 0) + (st.hbp || 0)) + 0.89 * singles + 1.27 * d2 + 1.62 * d3 + 2.10 * hr) / obpDen
    : 0;
  const lgWoba = 0.340;
  const wRAA = pa > 0 ? ((woba - lgWoba) / 1.22) * pa : 0;
  const wrcPlus = pa > 0 ? Math.max(0, Math.round(((wRAA / pa + 0.118) / 0.118) * 100)) : 0;
  const sbRuns = (st.sb || 0) * 0.18 - (st.cs || 0) * 0.40;
  const repRuns = (pa / 600) * 17.2;
  const bWar = pa > 0 ? Number(((wRAA + sbRuns + repRuns) / 10.6).toFixed(2)) : 0;

  // Fielding percentage & dWAR (현실 KBO 포지션 수비 부담 + 지명타자(DH) 감점 + 센터라인 수비 가중치 반영)
  const chances = (st.po || 0) + (st.ast || 0) + (st.err || 0);
  const fpct = chances > 0 ? ((st.po || 0) + (st.ast || 0)) / chances : 1.0;
  const defSkill = player ? getBatterDefenseScore(player.ratings) : 58;
  const posAdj = player
    ? ({ C: 1.15, SS: 0.85, CF: 0.50, '2B': 0.35, '3B': 0.15, RF: -0.35, LF: -0.55, '1B': -0.95 }[player.pos] ?? 0)
    : 0;
  const defImpactMult = player
    ? ({ C: 1.24, SS: 1.22, CF: 1.15, '2B': 1.12, '3B': 1.0, RF: 0.90, LF: 0.85, '1B': 0.65 }[player.pos] ?? 1.0)
    : 1.0;
  const dhG = Math.min(st.g || 0, st.dhG || 0);
  const fieldG = Math.max(0, (st.g || 0) - dhG);
  const dhAdj = -1.45 * (dhG / 144);
  const fieldDWar = ((((defSkill - 58) * 0.052 * defImpactMult) + posAdj) * (fieldG / 144)) - (st.err || 0) * 0.042 + (st.ast || 0) * 0.0018;
  const dWar = st.g > 0 ? Number((fieldDWar + dhAdj).toFixed(2)) : 0;

  const war = Number((bWar + dWar).toFixed(2));
  return { avg, obp, slg, ops, tb, woba, wrcPlus, fpct, bWar, dWar, war };
}

export function calcPitchingMetrics(st, player = null) {
  const outs = st.outs || 0;
  const ip = outs / 3;
  const ipStr = `${Math.floor(outs / 3)}.${outs % 3}`;
  const era = ip > 0 ? (st.er * 9) / ip : 0;
  const whip = ip > 0 ? ((st.ph || 0) + (st.pbb || 0)) / ip : 0;
  const k9 = ip > 0 ? ((st.pso || 0) * 9) / ip : 0;
  const bb9 = ip > 0 ? ((st.pbb || 0) * 9) / ip : 0;
  const fip = ip > 0
    ? (13 * (st.phr || 0) + 3 * ((st.pbb || 0) + (st.phbp || 0)) - 2 * (st.pso || 0)) / ip + 3.45
    : 0;
  const effRuns = ip > 0 ? (era * 0.6 + fip * 0.4) : 5.55;
  const runsSaved = ip > 0 ? ((5.66 - effRuns) / 9) * ip : 0;
  const leverageBonus = ((st.sv || 0) * 0.04 + (st.hld || 0) * 0.02);
  const pWar = ip > 0 ? Number((runsSaved / 9.3 + leverageBonus).toFixed(2)) : 0;
  const defSkill = player ? getPitcherDefenseScore(player.ratings) : 55;
  const dWar = ip > 0 ? Number((((defSkill - 55) * 0.014) * Math.min(1.2, ip / 140)).toFixed(2)) : 0;
  const war = Number((pWar + dWar).toFixed(2));
  const safeIr = Math.max(0, Number(st.ir || 0));
  const safeIrs = Math.min(safeIr, Math.max(0, Number(st.irs || 0)));
  const irsPct = safeIr > 0 ? Number(((safeIrs / safeIr) * 100).toFixed(1)) : 0;
  return { ip, ipStr, era, whip, k9, bb9, fip, irsPct, pWar, dWar, war };
}

export function updatePlayerSeasonWAR(player) {
  if (isPitcher(player.pos)) {
    const m = calcPitchingMetrics(player.stats, player);
    player.stats.war = m.war;
    player.stats.bWar = m.pWar;
    player.stats.dWar = m.dWar;
  } else {
    const m = calcBattingMetrics(player.stats, player);
    player.stats.war = m.war;
    player.stats.bWar = m.bWar;
    player.stats.dWar = m.dWar;
  }
}

// 리그 전체 국내 선수 연봉 분포 + 당해 샐러리캡 기반 동적 '대형 연봉 기준점' 산출
export function computeLeagueSalaryBenchmark(league) {
  const year = league?.year || 2026;
  const startYear = league?.startYear || 2026;
  const cap = getSalaryCapForYear(year, startYear);
  const capCeiling = cap.ceiling || SALARY_CAP_BASE_CEILING;
  const capScale = capCeiling / SALARY_CAP_BASE_CEILING;

  const activeAll = (league?.players || []).filter((p) => p.teamId);
  const leagueAvgOvr = activeAll.length > 0
    ? Number((activeAll.reduce((s, p) => s + calcOVR(p), 0) / activeAll.length).toFixed(1))
    : 66;

  const domSals = activeAll
    .filter((p) => !p.isForeign && !p.isAsiaQuarter && (p.salary || 0) > 0)
    .map((p) => Number(p.salary || 3000))
    .sort((a, b) => b - a);

  const count = domSals.length;
  if (count === 0) {
    const bigLine = Math.round((capCeiling * 0.062) / 500) * 500;
    return {
      capCeiling,
      capScale,
      leagueAvgOvr,
      domAvg: Math.round((bigLine * 0.16) / 500) * 500,
      top10PctAvg: Math.round((bigLine * 0.55) / 500) * 500,
      top5PctAvg: Math.round((bigLine * 0.78) / 500) * 500,
      bigContractLine: bigLine,
      economyScale: bigLine / 100000,
      minSalary: Math.max(3000, Math.round((3000 * capScale) / 500) * 500)
    };
  }

  const domAvg = Math.round(domSals.reduce((s, v) => s + v, 0) / count);
  const top10N = Math.max(5, Math.ceil(count * 0.10));
  const top5N = Math.max(3, Math.ceil(count * 0.05));
  const top10PctAvg = Math.round(domSals.slice(0, top10N).reduce((s, v) => s + v, 0) / top10N);
  const top5PctAvg = Math.round(domSals.slice(0, top5N).reduce((s, v) => s + v, 0) / top5N);

  // 실제 리그 국내 연봉 분포(상위 5% 평균 · 전체 국내 평균) 75% + 당해 샐러리캡 기준 25%
  const actualBigLine = Math.max(top5PctAvg * 1.18, domAvg * 4.4);
  const capAnchor = capCeiling * 0.062;
  const rawBigLine = actualBigLine * 0.75 + capAnchor * 0.25;
  const bigContractLine = Math.round(clamp(rawBigLine, capCeiling * 0.035, capCeiling * 0.105) / 500) * 500;
  const economyScale = bigContractLine / 100000;
  const minSalary = Math.max(3000, Math.round((3000 * Math.max(1, capScale * 0.6 + economyScale * 0.4)) / 500) * 500);

  return {
    capCeiling,
    capScale,
    leagueAvgOvr,
    domAvg,
    top10PctAvg,
    top5PctAvg,
    bigContractLine,
    economyScale,
    minSalary
  };
}

export function pickForeignAge(rng) {
  const r = rng.next();
  if (r < 0.68) return rng.int(24, 29);      // 대부분 20대
  if (r < 0.94) return rng.int(30, 34);      // 가끔 30대 초중반
  return rng.int(35, 38);                    // 아주 가끔 30대 후반 베테랑
}

export function estimateFairSalary(player, { isFAMarket = false, benchmark = null } = {}) {
  const ovr = calcOVR(player);
  const prevWar = player.history.length > 0 ? player.history[player.history.length - 1].war : (player.stats.war || 0);
  const bigLine = benchmark?.bigContractLine || 100000;
  const scale = benchmark?.economyScale || (bigLine / 100000);
  const lgAvg = benchmark?.leagueAvgOvr || 66;
  const minSal = benchmark?.minSalary || 3000;

  if (player.isForeign || player.isAsiaQuarter) {
    // 리그 수준(leagueAvgOvr) 대비 상대 기량 + 리그 대형 연봉 기준점(bigLine)에 연동 -> 수십 년 지나도 연봉 균형 유지!
    const relOvr = ovr - lgAvg;
    if (player.isAsiaQuarter) {
      const ratio = clamp(0.28 + Math.max(-2, relOvr) * 0.042 + Math.max(0, prevWar) * 0.032, 0.22, 0.72);
      return Math.round((bigLine * ratio) / 1000) * 1000;
    }
    const ratio = clamp(0.68 + Math.max(-3, relOvr - 2) * 0.078 + Math.max(0, prevWar) * 0.052, 0.55, 1.85);
    return Math.round((bigLine * ratio) / 1000) * 1000;
  }
  const sy = player.serviceYears || 0;
  if (sy === 0 && !isFAMarket) return minSal;

  // FA 시장 / 비FA 다년 연장계약 시장가: 샐러리캡 안에서 활발히 계약 성사되도록 현실적 수준으로 조정
  if (isFAMarket) {
    let base = 3000;
    if (ovr >= 52) {
      base = 3000 + Math.pow(Math.max(0, ovr - 48), 2.08) * 31;
    }
    const warBoost = Math.max(-2200, prevWar * 6800);
    const expFactor = 0.70 + Math.min(sy, 9) * 0.055;
    const rpMult = player.pos === 'RP' ? 0.68 : 1.0;
    const maxSalCap = Math.round((player.pos === 'RP' ? bigLine * 1.15 : bigLine * 2.15) / 500) * 500;
    const raw = (base + warBoost) * expFactor * rpMult * scale;
    return Math.round(clamp(raw, minSal, Math.max(minSal, maxSalCap)) / 500) * 500;
  }

  // 일반 비FA 국내 선수 연봉 재계약: 리그 대형 연봉 기준점(bigLine) 대비 연차별 비율 상한 적용!
  // (미FA 일반 재계약은 MVP급도 리그 대형 연봉 기준점의 74% 이하로 제한, 대형 연봉은 FA/다년계약으로만!)
  const preFaRatios = [0.03, 0.11, 0.21, 0.32, 0.43, 0.54, 0.65, 0.74];
  const overallCapMult = (player.faCount || 0) > 0 ? 0.85 : 0.74;
  const rpCapMult = player.pos === 'RP' ? 0.78 : 1.0;
  const overallPreFaCap = Math.round((bigLine * overallCapMult * rpCapMult) / 500) * 500;
  const baseCap = (player.faCount || 0) > 0
    ? bigLine * 0.85
    : bigLine * (preFaRatios[Math.min(sy, preFaRatios.length - 1)] || 0.74);
  const rpMult = player.pos === 'RP' ? 0.72 : 1.0;
  const maxCap = Math.round((baseCap * rpCapMult) / 500) * 500;

  let base = 3000;
  if (ovr >= 52) {
    base = 3200 + Math.pow(Math.max(0, ovr - 49), 1.92) * 18;
  }
  const warBoost = Math.max(-1800, prevWar * 4600);
  const expFactor = 0.56 + Math.min(sy, 7) * 0.085;
  const raw = (base + warBoost) * expFactor * rpMult * scale;
  let result = Math.round(clamp(raw, minSal, Math.max(minSal, maxCap)) / 500) * 500;

  // 성적이 좋은 선수(WAR 1.2 이상)는 비FA/창단 멤버라도 연봉이 오히려 깎이지 않고 성과 인상 보장 (비FA 전체 상한선 내)
  if (prevWar >= 1.2 && (player.salary || 0) > 0) {
    const raiseRate = clamp(0.05 + (prevWar - 1.2) * 0.075, 0.05, 0.35);
    const raised = Math.round((player.salary * (1 + raiseRate)) / 500) * 500;
    const perfTarget = Math.min(Math.max(player.salary, overallPreFaCap), raised);
    result = Math.max(result, perfTarget);
  }
  return result;
}

export function evaluateTradeValue(player, teamWindow = 'BALANCED') {
  const ovr = calcOVR(player);
  const potTier = player.potentialTier || 'C';
  const potCap = POTENTIAL_TIERS[potTier]?.cap || 79;
  const effectivePot = potCap === Infinity ? 108 : potCap;
  const age = player.age;

  // 1) 현재 실력(OVR) + 1군 성적(WAR) 기반 가치
  let val = Math.pow(Math.max(0, ovr - 40), 1.52);
  const lastHistWar = (player.history && player.history.length > 0) ? (player.history[player.history.length - 1].war || 0) : 0;
  const curWar = player.stats?.war || 0;
  const prodWar = Math.max(curWar, lastHistWar * 0.85);
  if (prodWar > 0.5) val += Math.min(85, prodWar * 13);

  // 2) 잠재력 등급 + 나이(유망주 프리미엄) — 23세 A급 유망주가 C급 1군 백업보다 확실히 높게 평가!
  const tierYoungBonus = { S: 270, A: 160, B: 75, C: 14, D: 0, E: 0 }[potTier] ?? 0;
  const ageFactor = age <= 21 ? 1.32
    : age <= 23 ? 1.18
    : age === 24 ? 0.96
    : age === 25 ? 0.74
    : age === 26 ? 0.50
    : age <= 28 ? 0.22
    : 0;
  const youthMult = teamWindow === 'REBUILD' ? 1.48 : teamWindow === 'CONTEND' ? 0.78 : 1.05;
  if (ageFactor > 0) {
    const upside = Math.max(0, effectivePot - ovr);
    val += (tierYoungBonus * ageFactor + Math.pow(upside, 1.24) * 1.15 * ageFactor) * youthMult;
  }

  // 3) 노장(31세 이상) 감가 — 리빌딩 팀은 노장 기피, 윈나우 팀은 즉시전력 우대
  if (age >= 31) {
    const declineMult = teamWindow === 'CONTEND' ? 0.93 : teamWindow === 'REBUILD' ? 0.45 : 0.62;
    val *= Math.pow(declineMult, (age - 30) * 0.44);
  }
  if (teamWindow === 'CONTEND' && ovr >= 74) val *= 1.22;
  if (teamWindow === 'REBUILD' && age >= 30 && ovr < 78) val *= 0.72;

  // 4) 원클럽 프랜차이즈 스타 프리미엄
  if ((player.oneClubYears || 0) >= 6) val *= 1.18;

  // 5) 악성 고액 계약 감점 / 희소 포지션 가점
  const fair = estimateFairSalary(player, { isFAMarket: (player.faCount || 0) > 0 || (player.contractYears || 0) >= 3 });
  if (player.salary > fair * 1.35 && player.contractYears >= 2) val *= 0.76;
  if (['SP', 'SS', 'C', 'CF'].includes(player.pos)) val *= 1.08;
  if (player.isForeign || player.isAsiaQuarter) val *= 0.72;
  return Math.round(Math.max(5, val));
}

function generateOriginLeagueLine(rng, pos, originLeague, ovr) {
  const mod = originLeague === 'MLB' ? -0.025 : originLeague === 'NPB' ? -0.012 : 0.015;
  if (isPitcher(pos)) {
    const era = clamp(4.65 - (ovr - 65) * 0.09 + (originLeague === 'MLB' ? 0.55 : 0) + rng.gaussian(0, 0.45), 1.85, 6.20);
    const w = rng.int(4, 14);
    const l = rng.int(3, 12);
    const ip = rng.int(75, 175);
    const so = Math.round(ip * rng.float(0.75, 1.15));
    return `${originLeague} ${w}승 ${l}패 · ${ip}이닝 · ERA ${era.toFixed(2)} · ${so}K`;
  }
  const avg = clamp(0.245 + (ovr - 65) * 0.004 + mod + rng.gaussian(0, 0.018), 0.205, 0.345);
  const hr = clamp(Math.round(12 + (ovr - 65) * 0.8 + rng.gaussian(0, 6)), 4, 38);
  const ops = clamp(avg * 2.6 + hr * 0.006, 0.650, 1.040);
  return `${originLeague} 타율 ${avg.toFixed(3)} · ${hr}홈런 · OPS ${ops.toFixed(3)}`;
}

export function generateAmateurStats(rng, player) {
  const ovr = calcOVR(player);
  const potBonus = player.potentialTier === 'S' ? 14 : player.potentialTier === 'A' ? 8 : player.potentialTier === 'B' ? 3 : 0;
  const eff = ovr + potBonus;
  const level = player.schoolType === '대졸' ? '대학' : player.schoolType === '해외유턴' ? '마이너' : '고교';
  if (isPitcher(player.pos)) {
    const g = rng.int(11, 20);
    const ip = rng.int(38, 76);
    // 현실적 아마추어 ERA: 대부분 2.6~4.6, 1라운더 최대어 2~3명만 1~2점대, 진짜 극소수(0~2명)만 0점대!
    let baseEra = 4.35 - (eff - 52) * 0.095 + rng.gaussian(0, 0.45);
    if (player.potentialTier === 'S' || (player.potentialTier === 'A' && eff >= 72 && rng.chance(0.28))) {
      baseEra = rng.float(0.68, 1.35);
    } else if (player.potentialTier === 'A' && eff >= 65) {
      baseEra = rng.float(1.25, 2.35);
    }
    const era = clamp(baseEra, 0.62, 5.45);
    const w = clamp(Math.round(g * clamp(0.36 + (eff - 52) * 0.014, 0.18, 0.72)), 1, 11);
    const l = clamp(rng.int(1, 5), 0, Math.max(0, g - w));
    const so = Math.round(ip * clamp(0.88 + (player.ratings.stuff - 48) * 0.02 + rng.gaussian(0, 0.12), 0.62, 1.55));
    const maxV = getPitcherVeloRpm(player)?.maxVelo || 146;
    return `${level} ${g}G · ${w}승 ${l}패 · ${ip}이닝 · ERA ${era.toFixed(2)} · ${so}K · 최고 ${maxV}km`;
  }
  const g = rng.int(18, 28);
  // 현실적 아마추어 타율: 대부분 .255~.365, 최대어 .375~.425, 진짜 0~2명만 .430+!
  let baseAvg = 0.285 + (eff - 52) * 0.0052 + rng.gaussian(0, 0.026);
  if (player.potentialTier === 'S' || (player.potentialTier === 'A' && eff >= 72 && rng.chance(0.25))) {
    baseAvg = rng.float(0.415, 0.465);
  }
  const avg = clamp(baseAvg, 0.218, 0.468);
  const hr = clamp(Math.round(1 + Math.max(0, player.ratings.power - 46) * 0.24 + rng.gaussian(0, 1.4)), 0, 14);
  const rbi = clamp(Math.round(g * rng.float(0.55, 1.15) + hr * 1.5), 5, 42);
  const sb = clamp(Math.round(Math.max(0, player.ratings.speed - 48) * 0.32 + rng.int(0, 3)), 0, 20);
  return `${level} ${g}G · 타율 ${avg.toFixed(3)} · ${hr}홈런 · ${rbi}타점 · ${sb}도루`;
}

function evalOverseasPrevPerf(prevStats, isPit) {
  if (!prevStats) return 'AVG';
  if (isPit) {
    const era = Number(prevStats.era ?? 4.10);
    if (era <= 2.15) return 'MONSTER';
    if (era <= 2.65) return 'ELITE';
    if (era <= 3.30) return 'GOOD';
    if (era >= 5.60) return 'COLLAPSE';
    if (era >= 5.05) return 'POOR';
    return 'AVG';
  }
  const ops = Number(prevStats.ops ?? 0.740);
  if (ops >= 0.960) return 'MONSTER';
  if (ops >= 0.895) return 'ELITE';
  if (ops >= 0.820) return 'GOOD';
  if (ops <= 0.605) return 'COLLAPSE';
  if (ops <= 0.655) return 'POOR';
  return 'AVG';
}

function getInitialOverseasLeague(player, ovr, age, rng) {
  const c = player.originCountry || player.country || '';
  if (player.isAsiaQuarter) {
    if (c === '일본') return (age <= 21 && ovr < 62) ? 'NPB2군' : 'NPB';
    if (c === '대만') return 'CPBL';
    if (c === '호주') return 'ABL';
    return 'AAA';
  }
  if (player.isOverseasKorean) {
    if (player.isAmateurDefector) {
      return player.originLeague === 'NPB' ? 'NPB2군' : 'A';
    }
    if (player.postedFromKboYear || player.leftVia) {
      return player.originLeague || 'MLB';
    }
    if (player.originLeague === 'NPB') {
      return (age <= 20 && ovr < 64) ? 'NPB2군' : 'NPB';
    }
    if (age <= 20) return 'A';
    if (age <= 22 || ovr < 66) return 'AA';
    if (ovr < 75) return 'AAA';
    return 'MLB';
  }
  // 일반 외국인 용병: 각자 주 무대(마이너/MLB/NPB)에서 안정적으로 출발
  if (c === '일본') return (age <= 21 && ovr < 63) ? 'NPB2군' : 'NPB';
  if (c === '대만') return 'CPBL';
  if (c === '호주') return 'ABL';
  if (age <= 20) return 'A';
  if (age <= 22 || ovr < 65) return 'AA';
  if (ovr >= 76 && age >= 24 && rng.chance(0.30)) return 'MLB';
  if (age >= 26 && ovr >= 68 && rng.chance(0.10)) return 'NPB';
  return 'AAA';
}

export function stepRealisticOverseasLeague({
  player,
  prevLeague = null,
  prevStats = null,
  prevPrevLeague = null,
  ovr = 68,
  age = 26,
  seasonYear = 2026,
  rng,
  startYear = 2026
}) {
  const forbidKbo = Number(seasonYear) < Number(startYear || 2026);
  const sanitize = (lg) => {
    if (!lg) return 'AAA';
    if (forbidKbo && lg === 'KBO') {
      const c = player.originCountry || player.country || '';
      return c === '호주' ? 'ABL' : c === '일본' ? 'NPB' : c === '대만' ? 'CPBL' : 'AAA';
    }
    return lg;
  };

  if (!prevLeague || (forbidKbo && prevLeague === 'KBO')) {
    return sanitize(getInitialOverseasLeague(player, ovr, age, rng));
  }

  const cur = sanitize(prevLeague);
  const ovHist = (player.history || []).filter((h) => h && h.isOverseas);
  const prevLeagues = new Set(ovHist.map((h) => h.teamShort));
  // 최근 2시즌 이내에 리그를 옮겼으면(A/AA 유망주 승격 제외) 정착 유지!
  const recentMoved = Boolean(
    (prevPrevLeague && prevPrevLeague !== cur) ||
    (ovHist.length >= 3 && ovHist[ovHist.length - 3]?.teamShort !== cur)
  );
  // 국가/리그권 왕복 절대 금지 (이미 떠났던 다른 권역 리그로 다시 돌아가지 않음!)
  const canMoveTo = (target) => {
    if (!target || target === cur) return false;
    const isUs = (lg) => ['A', 'AA', 'AAA', 'MLB'].includes(lg);
    const isJp = (lg) => ['NPB', 'NPB2군'].includes(lg);
    // 미국<->일본/아시아 간 이미 왔다 간 경우 재왕복 금지
    if (isUs(cur) && isJp(target) && (prevLeagues.has('NPB') || prevLeagues.has('NPB2군'))) return false;
    if (isJp(cur) && isUs(target) && (prevLeagues.has('MLB') || prevLeagues.has('AAA'))) return false;
    return true;
  };

  const perf = evalOverseasPrevPerf(prevStats, isPitcher(player.pos));
  const c = player.originCountry || player.country || '';
  const isJapanTrack = c === '일본' || (player.isOverseasKorean && player.originLeague === 'NPB');

  // 1) A -> AA (마이너 육성 승격)
  if (cur === 'A') {
    if (perf === 'MONSTER' || perf === 'ELITE' || (perf === 'GOOD' && ovr >= 60) || ovr >= 65) return 'AA';
    return 'A';
  }

  // 2) AA -> AAA (뛰어난 성적 시 승격, 그 외 잔류)
  if (cur === 'AA') {
    if ((perf === 'MONSTER' && ovr >= 64) || (perf === 'ELITE' && ovr >= 66 && rng.chance(0.75)) || (perf === 'GOOD' && ovr >= 70 && rng.chance(0.45))) {
      return 'AAA';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 55 && rng.chance(0.28)) return 'A';
    return 'AA';
  }

  // 3) AAA -> MLB (특출난 성적 시 콜업, 그 외 AAA 잔류!)
  if (cur === 'AAA') {
    if ((perf === 'MONSTER' && ovr >= 73 && rng.chance(0.70)) || (perf === 'ELITE' && ovr >= 76 && rng.chance(0.45))) {
      return 'MLB';
    }
    // 극히 드문 베테랑 NPB 진출 (1회 한정, 미국<->일본 왕복 금지)
    if (!recentMoved && !player.isAsiaQuarter && !player.isOverseasKorean && canMoveTo('NPB') && age >= 27 && age <= 31 && perf === 'ELITE' && ovr >= 70 && ovr < 75 && rng.chance(0.05)) {
      return 'NPB';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 60 && rng.chance(0.30)) return 'AA';
    return 'AAA';
  }

  // 4) MLB -> 웬만하면 MLB에 쭉 잔류! 심각한 부진+기량 하락 시에만 AAA 강등
  if (cur === 'MLB') {
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 70 && rng.chance(0.38)) {
      return 'AAA';
    }
    if (!recentMoved && perf === 'POOR' && ovr < 66 && rng.chance(0.25)) {
      return 'AAA';
    }
    return 'MLB';
  }

  // 5) NPB2군 -> NPB 1군 승격
  if (cur === 'NPB2군') {
    if (perf === 'MONSTER' || perf === 'ELITE' || (perf === 'GOOD' && ovr >= 64 && rng.chance(0.60)) || ovr >= 69) return 'NPB';
    return 'NPB2군';
  }

  // 6) NPB -> 웬만하면 NPB에 쭉 잔류! 정말 특출난 슈퍼스타 성적(MONSTER)일 때만 MLB 진출
  if (cur === 'NPB') {
    if (!recentMoved && canMoveTo('MLB') && perf === 'MONSTER' && ovr >= 79 && age <= 29 && rng.chance(0.30)) {
      return 'MLB';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 61 && rng.chance(0.28)) {
      return isJapanTrack ? 'NPB2군' : 'CPBL';
    }
    return 'NPB';
  }

  // 7) CPBL -> 웬만하면 잔류, 특출난 성적(MONSTER) 시에만 상위 리그 진출
  if (cur === 'CPBL') {
    if (!recentMoved && perf === 'MONSTER' && ovr >= 70 && age <= 29 && rng.chance(0.25)) {
      const dest = c === '대만' ? 'NPB' : 'AAA';
      if (canMoveTo(dest)) return dest;
    }
    return 'CPBL';
  }

  // 8) ABL -> 웬만하면 잔류, 특출난 성적 시에만 AA/AAA 진출
  if (cur === 'ABL') {
    if (!recentMoved && perf === 'MONSTER' && ovr >= 68 && age <= 28 && rng.chance(0.25)) {
      return ovr >= 72 ? 'AAA' : 'AA';
    }
    return 'ABL';
  }

  return cur;
}

export function estimateOverseasSalary(leagueName, ovr, age = 28, rng = null, year = 2026, startYear = 2026) {
  const lg = String(leagueName || 'AAA').toUpperCase();
  const safeOvr = clamp(Number(ovr || 70), 48, 99);
  const noise = rng ? rng.float(0.88, 1.14) : 1.0;
  const ageFactor = age >= 35 ? 0.80 : age >= 32 ? 0.92 : 1.0;
  const cap = getSalaryCapForYear(Number(year || startYear || 2026), Number(startYear || 2026));
  const capMult = (cap?.ceiling || SALARY_CAP_BASE_CEILING) / SALARY_CAP_BASE_CEILING;
  let raw = 25000;
  if (lg === 'MLB') {
    // MLB 최저연봉 약 10억($760K), 주전 60~180억, 슈퍼스타 200~450억 (샐러리캡 연간 상승률 연동!)
    if (safeOvr >= 86) raw = (2000000 + (safeOvr - 86) * 240000) * noise * ageFactor * capMult;
    else if (safeOvr >= 78) raw = (750000 + (safeOvr - 78) * 155000) * noise * ageFactor * capMult;
    else if (safeOvr >= 72) raw = (250000 + (safeOvr - 72) * 80000) * noise * ageFactor * capMult;
    else raw = (100000 + Math.max(0, safeOvr - 64) * 18000) * noise * ageFactor * capMult;
    return Math.max(Math.round((100000 * capMult) / 1000) * 1000, Math.round(raw / 10000) * 10000);
  }
  if (lg === 'NPB') {
    // NPB 주전 10~35억, 특급 35~70억 (샐러리캡 연간 상승률 연동!)
    if (safeOvr >= 80) raw = (300000 + (safeOvr - 80) * 38000) * noise * ageFactor * capMult;
    else if (safeOvr >= 72) raw = (110000 + (safeOvr - 72) * 23000) * noise * ageFactor * capMult;
    else raw = (50000 + Math.max(0, safeOvr - 62) * 6000) * noise * ageFactor * capMult;
    return Math.max(Math.round((45000 * capMult) / 1000) * 1000, Math.round(raw / 10000) * 10000);
  }
  if (lg === 'AAA') {
    raw = (18000 + Math.max(0, safeOvr - 62) * 3500) * noise * capMult;
    return clamp(Math.round(raw / 1000) * 1000, Math.round((12000 * capMult) / 1000) * 1000, Math.round((110000 * capMult) / 1000) * 1000);
  }
  // AA / NPB2군 / CPBL / ABL / 멕시코 / 독립리그
  raw = (8000 + Math.max(0, safeOvr - 58) * 1400) * noise * capMult;
  return clamp(Math.round(raw / 1000) * 1000, Math.round((6000 * capMult) / 1000) * 1000, Math.round((48000 * capMult) / 1000) * 1000);
}

function buildOverseasSeasonRow(player, seasonYear, lgName, ovr, rng, startYear = 2026) {
  const pitcher = isPitcher(player.pos);
  const isTopTier = lgName === 'MLB';
  const isHighTier = lgName === 'NPB';
  const overseasSal = estimateOverseasSalary(lgName, ovr, player.age || 28, rng, seasonYear, startYear);

  if (pitcher) {
    const isSP = player.pos === 'SP';
    const pg = isTopTier
      ? (isSP ? rng.int(8, 28) : rng.int(18, 54))
      : isHighTier
        ? (isSP ? rng.int(14, 26) : rng.int(26, 52))
        : (isSP ? rng.int(19, 28) : rng.int(34, 56));
    const gs = isSP ? Math.max(1, Math.round(pg * (isTopTier ? 0.85 : 0.94))) : 0;
    const outs = isSP
      ? Math.round(pg * rng.float(isTopTier ? 14.0 : 15.2, isTopTier ? 17.5 : 18.2))
      : Math.round(pg * rng.float(2.6, 3.6));
    const diffPen = isTopTier ? 0.85 : isHighTier ? 0.40 : lgName === 'AAA' ? 0.12 : -0.25;
    const era = Number(clamp(4.90 - (ovr - 66) * 0.082 + diffPen + rng.gaussian(0, 0.48), 1.95, 6.45).toFixed(2));
    const w = isSP ? clamp(Math.round(pg * clamp(0.42 - (era - 3.8) * 0.085, 0.12, 0.68)), 1, 18) : rng.int(0, 6);
    const l = isSP ? clamp(Math.round(pg * clamp(0.35 + (era - 3.8) * 0.075, 0.12, 0.62)), 1, 15) : rng.int(0, 5);
    const sv = isSP ? 0 : (rng.chance(0.28) ? rng.int(4, Math.min(28, Math.round(pg * 0.48))) : rng.int(0, 2));
    const hld = isSP ? 0 : (sv > 4 ? rng.int(0, 3) : rng.int(3, Math.min(20, Math.round(pg * 0.36))));
    const pso = Math.round((outs / 3) * clamp(0.76 + (player.ratings.stuff - 64) * 0.014 + rng.gaussian(0, 0.11), 0.52, 1.32));
    const er = Math.round((era * (outs / 3)) / 9);
    const ph = Math.round((outs / 3) * rng.float(0.82, 1.10));
    const phr = Math.max(1, Math.round((outs / 3) * rng.float(0.08, 0.16)));
    const pbb = Math.max(3, Math.round((outs / 3) * rng.float(0.26, 0.45)));
    const qs = isSP ? Math.round(gs * clamp(0.55 - (era - 3.5) * 0.1, 0.15, 0.80)) : 0;
    const v = getPitcherVeloRpm(player) || { avgVelo: 145, maxVelo: 150, avgRpm: 2340, maxRpm: 2480 };
    const war = Number(clamp((4.5 - era) * (outs / 3) / 100, -0.8, 5.8).toFixed(2));
    return {
      row: {
        year: seasonYear, teamId: null, teamShort: lgName, isOverseas: true, ovr, salary: overseasSal,
        pg, gs, outs, w, l, hld, sv, pso, qs, qsp: Math.round(qs * 0.30), cg: isSP && !isTopTier && rng.chance(0.15) ? 1 : 0, sho: 0,
        phbp: rng.int(1, 6), ph, phr, pbb, er, wp: rng.int(1, 5), irsPct: rng.int(20, 42),
        avgVelo: v.avgVelo, maxVelo: v.maxVelo, avgRpm: v.avgRpm, maxRpm: v.maxRpm,
        era, war, bWar: war, dWar: 0
      },
      summary: `${lgName} ${pg}G · ${w}승 ${l}패 · ${Math.floor(outs / 3)}이닝 · ERA ${era.toFixed(2)} · ${pso}K`
    };
  }

  const g = isTopTier ? rng.int(45, 138) : isHighTier ? rng.int(65, 128) : rng.int(84, 132);
  const pa = Math.round(g * rng.float(isTopTier ? 3.5 : 3.7, isTopTier ? 4.2 : 4.3));
  const bb = Math.round(pa * clamp(0.075 + (player.ratings.eye - 65) * 0.0022, 0.04, 0.15));
  const ab = Math.max(45, pa - bb - rng.int(1, 6));
  const diffPen = isTopTier ? -0.032 : isHighTier ? -0.015 : lgName === 'AAA' ? -0.004 : 0.012;
  const avg = Number(clamp(0.258 + (ovr - 68) * 0.0036 + diffPen + rng.gaussian(0, 0.02), 0.185, 0.340).toFixed(3));
  const h = Math.round(ab * avg);
  const hrRate = clamp(0.028 + (player.ratings.power - 64) * 0.0014 + (isTopTier ? -0.006 : 0), 0.008, 0.072);
  const hr = clamp(Math.round(ab * hrRate + rng.gaussian(0, 2.2)), 1, Math.min(42, Math.max(4, Math.round(g * 0.32))));
  const d2 = clamp(Math.round(h * rng.float(0.16, 0.24)), 2, 42);
  const d3 = rng.int(0, 5);
  const rbi = clamp(Math.round(hr * 2.0 + h * 0.26 + rng.int(-5, 8)), Math.max(4, Math.round(g * 0.22)), 118);
  const r = clamp(Math.round(h * 0.44 + bb * 0.34 + hr * 0.45), Math.max(4, Math.round(g * 0.25)), 110);
  const sb = clamp(Math.round((g / 120) * Math.max(0, player.ratings.speed - 54) * 0.42 + rng.int(0, 3)), 0, 32);
  const so = Math.round(pa * clamp(0.22 - (player.ratings.contact - 65) * 0.0024 + (isTopTier ? 0.025 : 0), 0.11, 0.35));
  const obp = Number(clamp((h + bb + 3) / Math.max(1, pa), 0.24, 0.44).toFixed(3));
  const slg = Number(clamp((h + d2 + d3 * 2 + hr * 3) / Math.max(1, ab), 0.29, 0.64).toFixed(3));
  const ops = Number((obp + slg).toFixed(3));
  const wrcPlus = Math.round(clamp(100 + (ops - 0.745) * 240, 45, 175));
  const war = Number(clamp((ops - 0.70) * (g / 130) * 12 + rng.gaussian(0, 0.4), -0.6, 6.2).toFixed(2));
  return {
    row: {
      year: seasonYear, teamId: null, teamShort: lgName, isOverseas: true, ovr, salary: overseasSal,
      g, pa, ab, h, d2, d3, hr, rbi, r, sb, bb, so,
      avg, obp, slg, ops, wrcPlus, fpct: Number(rng.float(0.970, 0.995).toFixed(3)),
      ast: rng.int(4, 140), war, bWar: war, dWar: 0
    },
    summary: `${lgName} ${g}G · 타율 ${avg.toFixed(3)} · ${hr}홈런 · OPS ${ops.toFixed(3)}`
  };
}

export function appendOverseasSeasonHistory(player, seasonYear, rng, yearIdx = 2, totalYears = 3, startYear = 2026) {
  const curOvr = calcOVR(player);
  const yearsAgo = Math.max(0, (totalYears - 1) - yearIdx);
  // #8 외국인·해외파 연도별 성적에 현실적인 연차별 OVR 성장·하락 변화 반영!
  let histOvr = curOvr;
  if (yearsAgo > 0) {
    const ageNow = player.age || 28;
    let delta = 0;
    if (ageNow >= 32) {
      delta = Math.round(yearsAgo * rng.float(0.7, 1.6) + rng.gaussian(0, 1.5));
    } else if (ageNow <= 27) {
      delta = -Math.round(yearsAgo * rng.float(1.1, 2.2) + rng.gaussian(0, 1.4));
    } else {
      delta = Math.round(rng.gaussian(-yearsAgo * 0.55, 2.1));
    }
    if (delta === 0) delta = rng.chance(0.5) ? -1 : 1;
    histOvr = clamp(curOvr + delta, 50, 92);
  }
  const ovr = histOvr;
  player.history = player.history || [];
  const prevOverseas = player.history
    .filter((h) => h && h.isOverseas && Number(h.year) < Number(seasonYear))
    .sort((a, b) => Number(a.year) - Number(b.year));
  const lastOv = prevOverseas[prevOverseas.length - 1] || null;
  const prevPrevOv = prevOverseas[prevOverseas.length - 2] || null;
  const ageAtYear = Math.max(18, (player.age || 26) - yearsAgo);
  const lgName = stepRealisticOverseasLeague({
    player,
    prevLeague: lastOv?.teamShort || null,
    prevStats: lastOv,
    prevPrevLeague: prevPrevOv?.teamShort || null,
    ovr,
    age: ageAtYear,
    seasonYear,
    rng,
    startYear
  });
  player.originLeague = lgName;
  const { row, summary } = buildOverseasSeasonRow(player, seasonYear, lgName, ovr, rng, startYear);
  player.history.push(row);
  player.prevLeagueStats = summary;
  // 현재 해외 리그 소속(해외파 한국인 / 해외 진출 외국인)이면 현재 연봉도 해당 해외 리그 수준으로 갱신!
  if ((player.isOverseasKorean || player.leftForHigherLeague) && !player.teamId && row.salary) {
    player.salary = row.salary;
  }
}

export function rebuildOverseasHistoryRealistically(player, rng, startYear = 2026) {
  if (!player || !Array.isArray(player.history)) return;
  const overseasRows = player.history
    .filter((h) => h && h.isOverseas)
    .sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
  if (overseasRows.length === 0) return;
  const kboRows = player.history.filter((h) => h && !h.isOverseas);

  const rebuilt = [];
  let prevLg = null;
  let prevPrevLg = null;
  let prevRow = null;
  const latestYr = Number(overseasRows[overseasRows.length - 1].year || startYear);

  // 임시 빈 history로 중복 방문 판단 간섭 방지
  const savedHist = player.history;
  player.history = [];
  for (const oldRow of overseasRows) {
    const yr = Number(oldRow.year || startYear);
    const ovr = clamp(Number(oldRow.ovr || calcOVR(player)), 48, 95);
    const ageAtYr = Math.max(18, (player.age || 26) - Math.max(0, latestYr - yr));
    const lgName = stepRealisticOverseasLeague({
      player,
      prevLeague: prevLg,
      prevStats: prevRow,
      prevPrevLeague: prevPrevLg,
      ovr,
      age: ageAtYr,
      seasonYear: yr,
      rng,
      startYear
    });
    const { row, summary } = buildOverseasSeasonRow(player, yr, lgName, ovr, rng, startYear);
    rebuilt.push(row);
    player.history.push(row);
    prevPrevLg = prevLg;
    prevLg = lgName;
    prevRow = row;
    player.originLeague = lgName;
    player.prevLeagueStats = summary;
  }

  player.history = [...kboRows, ...rebuilt].sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
  if (!player.history.length) player.history = savedHist;
}

export function createPlayer({
  rng,
  id,
  pos,
  age,
  tier = 'REGULAR',
  year = 2026,
  teamId = null,
  isForeign = false,
  isAsiaQuarter = false,
  isDevelopmentPlayer = false,
  isOverseasKorean = false,
  isHeritage = false,
  draftRound = 0,
  isReincarnation = false,
  ancestorName = null,
  forcedPotentialTier = null,
  customName = null,
  originLeague = null,
  originCountry = '한국',
  entryPath = null,
  usedNames = null,
  eraBonus = 0,
  leagueAvgOvr = null,
  salaryBenchmark = null
}) {
  const pitcher = isPitcher(pos);
  const potentialTier = forcedPotentialTier || rollPotentialTier(rng);
  const potInfo = POTENTIAL_TIERS[potentialTier] || POTENTIAL_TIERS.C;
  const cap = potInfo.cap === Infinity ? 108 : potInfo.cap;

  let meanBase = 53;
  let spread = 6;
  const lgRef = leagueAvgOvr ?? (65 + eraBonus);

  if (tier === 'SUPERSTAR') { meanBase = 78; spread = 2.8; }
  else if (tier === 'STAR') { meanBase = 72; spread = 3.2; }
  else if (tier === 'REGULAR') { meanBase = 66; spread = 4.2; }
  else if (tier === 'BACKUP') { meanBase = 62; spread = 4.2; }
  else if (tier === 'PROSPECT') {
    meanBase = potentialTier === 'S' ? 66 : potentialTier === 'A' ? 61 : potentialTier === 'B' ? 57 : potentialTier === 'C' ? 53 : 50;
    spread = 4.2;
  } else if (tier === 'FOREIGN') {
    // 리그 수준(leagueAvgOvr) 연동: 평균 1~2선발·클린업급, 가끔 복권/실패형 및 초특급 포함!
    const fRoll = rng.next();
    if (fRoll < 0.14) meanBase = lgRef + rng.float(1.5, 4.5);
    else if (fRoll < 0.86) meanBase = lgRef + rng.float(6.5, 11.2);
    else meanBase = lgRef + rng.float(11.8, 16.0);
    meanBase = clamp(meanBase, 67, 94);
    spread = 3.8;
  } else if (tier === 'ASIA') {
    // 아시아쿼터: 외국인 평균과 국내 평균의 딱 중간 수준
    const aRoll = rng.next();
    meanBase = aRoll < 0.12 ? (lgRef + rng.float(6.8, 9.5)) : (lgRef + rng.float(2.4, 6.4));
    meanBase = clamp(meanBase, 64, 88);
    spread = 3.8;
  } else if (tier === 'OVERSEAS_KR') { meanBase = clamp(lgRef + rng.float(7.5, 13.5), 72, 92); spread = 4.0; }

  // Respect exact rarity distribution (S: 0.01%, A: 4.99%, B: 20%, C: 40%, D: 35%)
  let finalPotTier = potentialTier;
  if (tier === 'SUPERSTAR' && finalPotTier === 'D') finalPotTier = 'B';
  if (tier === 'FOREIGN') {
    if (meanBase >= 85) finalPotTier = rng.chance(0.35) ? 'S' : 'A';
    else if (finalPotTier === 'D' || finalPotTier === 'C') finalPotTier = rng.chance(0.55) ? 'A' : 'B';
  }
  if (tier === 'ASIA') {
    if (meanBase >= 80 && (finalPotTier === 'D' || finalPotTier === 'C')) finalPotTier = 'A';
    else if (finalPotTier === 'D') finalPotTier = rng.chance(0.45) ? 'B' : 'C';
  }
  const effCap = POTENTIAL_TIERS[finalPotTier].cap === Infinity ? 110 : POTENTIAL_TIERS[finalPotTier].cap;

  const peakAge = rng.int(26, 30) + Math.max(0, Math.floor((POTENTIAL_TIERS[finalPotTier].longevityBonus || 0) / 2));
  let ageMod = 0;
  if (tier !== 'PROSPECT' && age < 23) ageMod = -(23 - age) * 2.4;
  if (age > 32) {
    ageMod = (tier === 'FOREIGN' || tier === 'ASIA') ? -(age - 32) * 0.45 : -(age - 32) * 2.1;
  }

  const base = Math.min(effCap - 2, meanBase + ageMod);
  const ratings = {};

  if (pitcher) {
    // #12 투수 아키타입: 대부분 강점이 뚜렷한 특화형, 드물게(~10%) 완성형 육각형 투수!
    const pRoll = rng.next();
    const pArch = pRoll < 0.25
      ? { velocity: +7, fastball: +6, stuff: +5, control: -5, breaking: -2, stamina: 0 }      // 파이어볼러
      : pRoll < 0.51
        ? { velocity: -5, fastball: -2, stuff: -1, control: +8, breaking: +5, stamina: +3 }   // 제구·기교파
        : pRoll < 0.74
          ? { velocity: -2, fastball: -3, stuff: +6, control: +1, breaking: +8, stamina: -2 } // 변화구 마스터
          : pRoll < 0.90
            ? { velocity: -1, fastball: +2, stuff: -2, control: +4, breaking: 0, stamina: +8 } // 이닝이터
            : { velocity: +3, fastball: +3, stuff: +3, control: +3, breaking: +3, stamina: +3 }; // 드문 육각형 에이스

    // 현대 고교/대학 투수 구속혁명 (이전보다 1.5~2km 살짝 완화: 대어 148~152km, 일반 141~146km)
    const veloBoost = tier === 'PROSPECT'
      ? (finalPotTier === 'S' ? 26 : finalPotTier === 'A' ? 21 : finalPotTier === 'B' ? 14 : 6)
      : (pos === 'RP' ? 3 : 0);
    const fbBoost = tier === 'PROSPECT'
      ? (finalPotTier === 'S' ? 15 : finalPotTier === 'A' ? 11 : finalPotTier === 'B' ? 6 : 2)
      : 0;
    const pSp = spread + 1.2;
    ratings.velocity = rng.normalInt(base + veloBoost + pArch.velocity, pSp, 25, Math.min(99, Math.max(effCap, base + veloBoost + 9)));
    ratings.stuff = rng.normalInt(base + (pos === 'RP' ? 2 : 0) + (tier === 'PROSPECT' ? 5 : 0) + pArch.stuff, pSp, 25, effCap);
    ratings.control = rng.normalInt(base - (tier === 'PROSPECT' ? 3 : 0) + pArch.control, pSp, 25, effCap);
    ratings.mental = rng.normalInt(clamp(base * 0.65 + (age - 18) * 1.1, 36, 92), 6, 25, effCap);
    ratings.stamina = pos === 'SP'
      ? rng.normalInt(base + 4 + pArch.stamina, 6, 42, Math.min(99, effCap))
      : rng.normalInt(33 + Math.round(pArch.stamina * 0.35), 6, 20, 46);
    ratings.fastball = rng.normalInt(base + fbBoost + pArch.fastball, pSp, 25, Math.min(99, Math.max(effCap, base + fbBoost + 7)));
    ratings.breaking = rng.normalInt(base + pArch.breaking, pSp, 25, effCap);
    ratings.fielding = rng.normalInt(clamp(base * 0.85 + 5, 35, 88), 7, 28, Math.min(92, effCap));
    ratings.reflex = rng.normalInt(clamp(base * 0.85 + 4, 35, 88), 7, 28, Math.min(92, effCap));
    ratings.pickoff = rng.normalInt(clamp(base * 0.85 + 5, 35, 90), 8, 25, Math.min(95, effCap));
    ratings.matchup = rng.normalInt(clamp(base * 0.85 + 4, 35, 90), 8, 25, Math.min(95, effCap));
    ratings.health = rng.chance(0.022) ? 99 : rng.normalInt(62, 14, 25, 97);
  } else {
    const posBias = {
      C:    { contact: -3, power: -2, eye: -1, speed: -9, field: +7, thr: +7, arm: +7 },
      '1B': { contact: +2, power: +5, eye: +2, speed: -9, field: -4, thr: -5, arm: -6 },
      '2B': { contact: 0,  power: -4, eye: 0,  speed: +4, field: +6, thr: +3, arm: -2 },
      '3B': { contact: +1, power: +3, eye: +1, speed: -2, field: +2, thr: +3, arm: +5 },
      SS:   { contact: -1, power: -4, eye: -1, speed: +5, field: +8, thr: +6, arm: +6 },
      LF:   { contact: +2, power: +4, eye: +2, speed: +1, field: -3, thr: -3, arm: -2 },
      CF:   { contact: 0,  power: -3, eye: 0,  speed: +7, field: +6, thr: +4, arm: +4 },
      RF:   { contact: +2, power: +4, eye: +2, speed: +2, field: +1, thr: +4, arm: +7 }
    }[pos] || { contact: 0, power: 0, eye: 0, speed: 0, field: 0, thr: 0, arm: 0 };

    // #12 타자 아키타입: 장타형·컨택형·수비/주루형·출루형·강견수비형 위주, 드물게(~8%) 육각형 5툴!
    const bRoll = rng.next();
    const bArch = bRoll < 0.23
      ? { contact: -4, power: +9, eye: +2, speed: -5, field: -4, thr: -1, arm: +2 }    // 거포형
      : bRoll < 0.48
        ? { contact: +8, power: -6, eye: +4, speed: +2, field: 0, thr: 0, arm: -2 }    // 교타/컨택형
        : bRoll < 0.69
          ? { contact: +1, power: -7, eye: -1, speed: +8, field: +7, thr: +3, arm: +2 } // 수비·주루 특화
          : bRoll < 0.82
            ? { contact: +3, power: +1, eye: +8, speed: -3, field: -2, thr: 0, arm: 0 } // 선구안/출루형
            : bRoll < 0.92
              ? { contact: -3, power: -3, eye: -2, speed: +1, field: +8, thr: +7, arm: +8 } // 수비·강견 스페셜리스트
              : { contact: +3, power: +3, eye: +3, speed: +3, field: +3, thr: +3, arm: +3 }; // 드문 육각형 5툴

    const bSp = spread + 1.2;
    ratings.contact = rng.normalInt(base + posBias.contact + bArch.contact, bSp, 25, effCap);
    ratings.power = rng.normalInt(base + posBias.power + bArch.power, bSp, 25, effCap);
    ratings.mental = rng.normalInt(clamp(base * 0.65 + (age - 18) * 1.1, 36, 92), 6, 25, effCap);
    ratings.eye = rng.normalInt(base + posBias.eye + bArch.eye, bSp, 25, effCap);
    ratings.speed = rng.normalInt(base + posBias.speed + bArch.speed, bSp, 22, Math.min(99, effCap));
    ratings.baserunning = rng.normalInt(base + Math.round((posBias.speed + bArch.speed) * 0.65), bSp, 22, Math.min(99, effCap));
    ratings.throw = rng.normalInt(base + posBias.thr + bArch.thr, bSp, 25, Math.min(99, effCap));
    ratings.arm = rng.normalInt(base + posBias.arm + bArch.arm, bSp, 25, Math.min(99, effCap));
    ratings.fielding = rng.normalInt(base + posBias.field + bArch.field, bSp, 25, Math.min(99, effCap));
    ratings.reflex = rng.normalInt(base + Math.round((posBias.field + bArch.field) * 0.55), bSp, 25, Math.min(99, effCap));
    ratings.matchup = rng.normalInt(clamp(base * 0.85 + 4, 35, 90), 8, 25, Math.min(95, effCap));
    ratings.health = rng.chance(0.025) ? 99 : rng.normalInt(63, 14, 25, 97);
  }

  let name = customName;
  let country = originCountry;
  let leagueFrom = originLeague;
  let ethnicity = 'ASIAN';
  if (!name) {
    if (isReincarnation && ancestorName) {
      name = ancestorName;
      ethnicity = 'ASIAN';
    } else if (isAsiaQuarter) {
      const meta = generateAsiaQuarterMeta(rng, usedNames);
      name = meta.name;
      country = meta.country;
      leagueFrom = leagueFrom || meta.originLeague;
      ethnicity = country === '호주' ? 'WHITE' : 'ASIAN';
    } else if (isForeign) {
      country = rng.pick(['미국', '미국', '캐나다', '도미니카', '베네수엘라', '쿠바']);
      const isLatinCountry = ['도미니카', '베네수엘라', '쿠바'].includes(country);
      ethnicity = isLatinCountry
        ? (rng.chance(0.28) ? 'BLACK' : 'LATIN')
        : (rng.chance(0.36) ? 'BLACK' : 'WHITE');
      name = generateForeignName(rng, country, usedNames, ethnicity);
      leagueFrom = leagueFrom || rng.pick(['MLB', 'AAA', 'AAA', 'NPB']);
    } else {
      name = generateKoreanName(rng, usedNames);
      country = '한국';
      leagueFrom = leagueFrom || 'KBO';
      ethnicity = 'ASIAN';
    }
  } else {
    if (usedNames) usedNames.add(name);
    if (isForeign) {
      ethnicity = ['도미니카', '베네수엘라', '쿠바'].includes(country) ? 'LATIN' : 'WHITE';
    } else if (country === '호주') {
      ethnicity = 'WHITE';
    }
  }

  const hands = pitcher
    ? (rng.chance(0.28) ? '좌투좌타' : '우투우타')
    : (rng.chance(0.32) ? '우투좌타' : rng.chance(0.10) ? '좌투좌타' : '우투우타');

  const serviceYears = (isForeign || isAsiaQuarter)
    ? rng.int(0, 2)
    : tier === 'PROSPECT'
      ? 0
      : clamp(age - rng.int(19, 22), 0, 15);

  // Value type influenced by personality & starter vs backup status
  const tempOvr = calcOVR({ pos, ratings });
  let valueType = 'LOYALTY';
  const vRoll = rng.next();
  if (tempOvr >= 68) {
    valueType = vRoll < 0.45 ? 'WIN' : vRoll < 0.85 ? 'LOYALTY' : 'OPPORTUNITY';
  } else {
    valueType = vRoll < 0.50 ? 'OPPORTUNITY' : vRoll < 0.80 ? 'LOYALTY' : 'WIN';
  }

  const physique = generatePlayerPhysique(rng, { pos, isForeign, isAsiaQuarter, ratings });

  const player = {
    id,
    name,
    pos,
    secondaryPositions: generateSecondaryPositions(rng, pos),
    posGamesPlayed: {},
    age,
    hands,
    heightCm: physique.heightCm,
    weightKg: physique.weightKg,
    teamId,
    isForeign,
    isAsiaQuarter,
    isDevelopmentPlayer,
    isOverseasKorean,
    isHeritage,
    originCountry: country,
    originLeague: leagueFrom || ((isForeign || isAsiaQuarter || isOverseasKorean) ? 'AAA' : 'KBO'),
    ethnicity,
    prevLeagueStats: (isForeign || isAsiaQuarter || isOverseasKorean)
      ? generateOriginLeagueLine(rng, pos, leagueFrom || 'AAA', tempOvr)
      : '',
    isReincarnation,
    ancestorName: ancestorName || null,
    draftYear: year - serviceYears,
    draftRound,
    draftTeamId: teamId,
    entryPath: entryPath || (isForeign ? `${year} 외국인 영입` : isAsiaQuarter ? `${year} 아시아 쿼터 입단` : isDevelopmentPlayer ? `${year} 육성선수 입단` : '창단 멤버'),
    amateurStats: '',
    lastStartDay: -10,
    ratings,
    pitches: pitcher ? generatePitchArsenal(rng, pos, base) : [],
    potentialTier: finalPotTier, // Pure S / A / B / C / D (no +/-)
    peakPotentialTier: finalPotTier,
    peakOvr: tempOvr,
    peakAge,
    agingOnsetOffset: rng.pick([-2, -1, -1, 0, 0, 0, 0, 1, 1, 2]), // 히든 노쇠화 시작 시점 편차
    agingRateMult: Number(rng.float(0.74, 1.32).toFixed(2)),      // 히든 노쇠화 속도 편차
    workEthic: rng.normalInt(60, 15, 25, 95),
    loyalty: rng.normalInt(58, 17, 20, 96),
    greed: rng.normalInt(55, 16, 20, 95),
    valueType, // 'WIN' | 'LOYALTY' | 'OPPORTUNITY'
    affection: teamId ? rng.normalInt(64, 14, 30, 95) : 50,
    hiddenSkill: rng.normalInt(0, 3.2, -6, 8), // Hidden intangible ability not shown in ratings!
    oneClubYears: teamId && !isForeign && !isAsiaQuarter ? serviceYears : 0,
    tradeRequested: false,
    postingRequested: false,
    noDemotion: false, // 2군 거부권
    contractOption: null, // { bonusSalary, plusYears }
    rosterLevel: 1,
    fatigue: 0,
    injuryDays: 0,
    injuryNote: '',
    serviceYears,
    faCount: 0,
    contractYears: (isForeign || isAsiaQuarter) ? 1 : (serviceYears >= 8 ? rng.int(1, 4) : 1),
    salary: 3000,
    stats: createEmptyStats(year, teamId),
    career: createEmptyCareer(),
    teamCareers: {}, // { [teamId]: { ...careerStats } } for club-only Top 100!
    teamsPlayed: teamId ? [teamId] : [],
    history: [],
    awards: [],
    allStarYears: [],
    nationalTeamCaps: [], // e.g. '2026 WBC'
    milestones: [],
    ovrTrend: 0,
    retiredYear: null,
    hofYear: null
  };

  player.salary = estimateFairSalary(player, { benchmark: salaryBenchmark });
  capturePeakRatings(player);
  if (tier === 'PROSPECT') {
    player.amateurStats = generateAmateurStats(rng, player);
  }
  if (isForeign || isAsiaQuarter || isOverseasKorean) {
    // 나이·선수별 해외 데뷔 연도를 다양하게 분산 (모든 외국인이 2021 데뷔로 고정되는 문제 해결!)
    const maxDebutAge = Math.min(25, Math.max(19, age - 1));
    const debutAge = rng.int(19, maxDebutAge);
    const priorYrs = clamp(age - debutAge, 1, Math.min(10, Math.max(1, age - 18)));
    for (let i = 0; i < priorYrs; i++) {
      appendOverseasSeasonHistory(player, year - priorYrs + i, rng, i, priorYrs);
    }
  }
  return player;
}

export function applyOffseasonDevelopment(player, manager, rng, opts = {}) {
  const { leagueAvgOvr = 68, captainEffect = null, isCaptain = false } = opts;
  player.age += 1;
  player.fatigue = 0;
  player.injuryDays = 0;
  player.injuryNote = '';

  const pitcher = isPitcher(player.pos);
  const oldOvr = calcOVR(player);
  const potInfo = POTENTIAL_TIERS[player.potentialTier] || POTENTIAL_TIERS.C;
  const cap = potInfo.cap; // Infinity for S!
  const effectiveTarget = cap === Infinity ? Math.max(106, oldOvr + 8) : cap;
  const gap = Math.max(0, effectiveTarget - oldOvr);

  // #5 리그 평균 OVR 상한 75 보정 (85~90+는 진정한 세대급 슈퍼스타만 도달!)
  const leagueUpBoost = leagueAvgOvr < 67.5 ? clamp((67.5 - leagueAvgOvr) * 0.007, 0, 0.05) : 0;
  const capDamper = leagueAvgOvr >= 69.5 ? clamp((75.0 - leagueAvgOvr) / 5.5, 0.03, 1.0) : 1.0;
  const overCapDrag = leagueAvgOvr >= 73.5 ? (leagueAvgOvr - 73.2) * 1.45 : 0;

  // Manager development + 1군 vs 2군 experience bonus (1군 grows faster!)
  const mgrDev = manager ? manager.dev : 55;
  const mgrSpec = manager ? (pitcher ? manager.pitchingFocus : manager.battingFocus) : 55;
  const mgrFactor = ((mgrDev - 55) * 0.0045) + ((mgrSpec - 55) * 0.0030);
  const ethicFactor = (player.workEthic - 55) * 0.0045;
  const played1st = pitcher ? player.stats.outs >= 75 : player.stats.pa >= 150;
  const levelBonus = played1st ? 0.030 : (player.rosterLevel === 1 ? 0.018 : 0.004);

  const health = clamp(player.ratings?.health || 60, 20, 100);
  if (player.agingOnsetOffset === undefined) {
    player.agingOnsetOffset = rng.pick([-2, -1, -1, 0, 0, 0, 0, 1, 1, 2]);
  }
  if (!player.agingRateMult) {
    player.agingRateMult = Number(rng.float(0.74, 1.32).toFixed(2));
  }
  // #16 현실 노쇠화 곡선: 보통 33세부터 완만히 하락 -> 35세부터 급격히 하락!
  // 건강 90+ 철인은 38세까지도 기량 유지 가능, 히든 특성(agingOnsetOffset/agingRateMult)에 따라 빠르거나 느리게 변화!
  const healthAgeShift = health >= 95 ? 3 : health >= 90 ? 2 : health >= 80 ? 1 : health <= 45 ? -1 : 0;
  const gradualStart = clamp(33 + player.agingOnsetOffset + healthAgeShift, 29, 37);
  const steepStart = gradualStart + 2; // 보통 35세, 건강 90+면 37~38세!
  const rateMult = player.agingRateMult * (health >= 90 ? 0.78 : health >= 80 ? 0.90 : health <= 45 ? 1.18 : 1.0);

  const lastHist = (player.history || []).filter((h) => !h.isOverseas).slice(-1)[0] || null;
  const seasonWar = lastHist ? (lastHist.war ?? 0) : (player.stats?.war || 0);
  const seasonPlayed = pitcher ? ((lastHist?.pg ?? player.stats?.pg) || 0) : ((lastHist?.g ?? player.stats?.g) || 0);
  const perfBonus = seasonPlayed >= (pitcher ? 15 : 40)
    ? clamp((seasonWar - 1.5) * 0.22, -0.80, 0.95)
    : 0;
  // 돌파성장 확률 ~10% (잠재력·시즌 활약에 따라 소폭 가중, 평균 약 10%)
  const btBaseProb = ['S', 'A'].includes(player.potentialTier) ? 0.13 : player.potentialTier === 'B' ? 0.10 : 0.065;
  const btProb = clamp(btBaseProb + (seasonWar >= 2.5 ? 0.04 : seasonWar >= 1.2 ? 0.015 : 0), 0.05, 0.18);
  const isBreakthroughSeason = player.age <= player.peakAge && player.age < gradualStart && oldOvr < 88 && leagueAvgOvr < 74.5 && rng.chance(btProb);

  let deltaMean = 0;
  let deltaStd = 1.05;
  let inSteepDecline = false;

  if (player.age <= player.peakAge && player.age < gradualStart) {
    let growthRate = clamp((0.050 + leagueUpBoost + mgrFactor + ethicFactor + levelBonus) * potInfo.growthMult, 0.02, 0.135);
    growthRate *= capDamper;
    if (oldOvr >= 85) growthRate *= 0.20;
    else if (oldOvr >= 80) growthRate *= 0.42;
    deltaMean = Math.min(2.05, gap * growthRate) + perfBonus - overCapDrag;

    // Captain mentorship subtly lifts young prospects (<=24세)!
    if (captainEffect && player.age <= 24) {
      deltaMean += (captainEffect.prospectBoost || 0) * 0.35;
    }

    // 돌파성장 (~10%) 시 +3~+4 도약!
    const roll = rng.next();
    if (isBreakthroughSeason) deltaMean += rng.float(2.3, 3.3);
    else if (roll > 0.93 && player.age <= 24) deltaMean -= 1.0;
  } else if (player.age < gradualStart) {
    // Prime plateau (전성기 유지 — 시즌 성적·건강·코칭 종합 반영)
    deltaMean = rng.float(-0.45, 0.40) + perfBonus * 0.65 + mgrFactor * 0.45 - overCapDrag;
    deltaStd = 1.00;
  } else if (player.age < steepStart) {
    // 33~34세 완만한 노쇠화 구간 (활약 시 하락 완화)
    const yearsIn = player.age - gradualStart;
    deltaMean = -(0.75 + yearsIn * 0.55) * rateMult * potInfo.declineMult + Math.max(0, perfBonus * 0.40) - overCapDrag;
    deltaStd = 1.20;
  } else {
    // 35세+ 급격한 노쇠화 구간
    inSteepDecline = true;
    const yearsSteep = player.age - steepStart;
    deltaMean = -(2.15 + yearsSteep * 1.05) * rateMult * potInfo.declineMult - overCapDrag;
    deltaStd = 1.60;
  }

  // Young captain (<=25세) pressure side-effect!
  if (isCaptain && player.age <= 25 && rng.chance(0.55)) {
    deltaMean -= rng.float(0.6, 1.5);
  }

  const r = player.ratings;
  const maxStatCap = cap === Infinity ? 125 : cap;
  const capFor = (cur) => Math.max(maxStatCap, cur);

  // Mental auto-grows with experience!
  const playedGames = pitcher ? (player.stats.pg || 0) : (player.stats.g || 0);
  if (playedGames >= 15 || player.age <= 34) {
    const expGain = playedGames >= 80 ? rng.int(1, 3) : playedGames >= 25 ? rng.int(1, 2) : rng.chance(0.45) ? 1 : 0;
    r.mental = clamp(r.mental + expGain, 22, capFor(r.mental));
  }

  const isRookieStage = player.age <= 23;
  const isVeteranStage = player.age >= 32 && player.age < 36;
  const isElderStage = player.age >= 36;

  if (pitcher) {
    const keys = ['velocity', 'stuff', 'control', 'stamina', 'fastball', 'breaking', 'fielding', 'reflex', 'pickoff'];
    for (const k of keys) {
      let kMod = 1.0;
      if (isRookieStage && deltaMean > 0) {
        if (k === 'velocity' || k === 'stuff') kMod = 1.18;
        else if (k === 'control') kMod = 0.84; // 신인 투수는 제구가 점진적으로 완성
      }
      if (deltaMean < 0 && k === 'control') kMod = isElderStage ? 0.58 : 0.38;
      if (deltaMean < 0 && (k === 'velocity' || k === 'stamina')) kMod = isElderStage ? 1.45 : 1.28;
      if (deltaMean < 0 && k === 'breaking' && isVeteranStage) kMod = 0.72; // 베테랑은 변화구 감각 유지
      if (k === 'fielding' || k === 'reflex' || k === 'pickoff') kMod = 0.45;
      if (k === 'stamina' && player.pos === 'RP') kMod = 0.25;
      let d = rng.gaussian(deltaMean * kMod, k === 'stamina' && player.pos === 'RP' ? 1.0 : deltaStd);
      // 베테랑(32~35세)은 경험으로 제구가 소폭 보정되기도 함
      if (isVeteranStage && k === 'control' && playedGames >= 15 && deltaMean > -1.8) d += rng.float(0.15, 0.75);
      const nextVal = Math.round(r[k] + d);
      if (k === 'stamina' && player.pos === 'RP') {
        r[k] = clamp(nextVal, 20, 48);
      } else {
        r[k] = clamp(nextVal, 22, capFor(r[k]));
      }
    }
    // Matchup is very hard to grow
    if (deltaMean > 0 && rng.chance(0.18)) r.matchup = clamp(r.matchup + 1, 22, capFor(r.matchup));
    else if (deltaMean < -2 && rng.chance(0.35)) r.matchup = clamp(r.matchup - 1, 22, capFor(r.matchup));

    // Update pitch ratings gently
    for (const pitch of player.pitches || []) {
      pitch.rating = clamp(Math.round(pitch.rating + rng.gaussian(deltaMean * 0.65, 1.8)), 25, capFor(pitch.rating));
    }
  } else {
    const keys = ['contact', 'power', 'eye', 'speed', 'baserunning', 'throw', 'arm', 'fielding', 'reflex'];
    for (const k of keys) {
      let kMod = 1.0;
      if (isRookieStage && deltaMean > 0) {
        if (k === 'power' || k === 'speed') kMod = 1.15;
        else if (k === 'eye') kMod = 0.82; // 신인 타자는 선구안이 경험과 함께 점진 상승
      }
      if (deltaMean < 0 && k === 'eye') kMod = isElderStage ? 0.50 : 0.32;
      if (deltaMean < 0 && (k === 'speed' || k === 'baserunning')) kMod = isElderStage ? 1.52 : 1.35;
      if (deltaMean < 0 && k === 'power' && isElderStage) kMod = 1.24;
      if (k === 'throw' || k === 'arm' || k === 'fielding' || k === 'reflex') {
        kMod = (deltaMean < 0 && isElderStage && k === 'reflex') ? 1.12 : 0.55;
      }
      const curVal = r[k] ?? (k === 'arm' ? (r.throw || 55) : 55);
      let d = rng.gaussian(deltaMean * kMod, deltaStd);
      // 베테랑(32~35세)은 타석 노련미로 선구안 유지·소폭 보정
      if (isVeteranStage && k === 'eye' && playedGames >= 40 && deltaMean > -1.8) d += rng.float(0.15, 0.70);
      r[k] = clamp(Math.round(curVal + d), 22, capFor(curVal));
    }
    // Matchup is very hard to grow
    if (deltaMean > 0 && rng.chance(0.18)) r.matchup = clamp(r.matchup + 1, 22, capFor(r.matchup));
    else if (deltaMean < -2 && rng.chance(0.35)) r.matchup = clamp(r.matchup - 1, 22, capFor(r.matchup));
  }

  // Update player affection based on playing time & team rank (set externally or baseline drift)
  if (player.teamId) {
    if (played1st) player.affection = clamp((player.affection || 60) + rng.int(1, 3), 5, 100);
    else if (player.valueType === 'OPPORTUNITY' && calcOVR(player) >= 62) {
      player.affection = clamp((player.affection || 60) - rng.int(4, 8), 5, 100);
    }
    // Very rarely submit trade request when affection is critically low
    player.tradeRequested = (player.affection <= 22 && rng.chance(0.28));
  }

  let newOvr = calcOVR(player);
  let diff = newOvr - oldOvr;
  // 스프링캠프 오버롤 변동폭 보정 (일반 성장은 최대 +3, 돌파성장 10% 시 최대 +4, 급격 노쇠화는 최대 -6)
  const allowPlus4 = isBreakthroughSeason;
  const maxUp = allowPlus4 ? 4 : 3;
  const maxDown = inSteepDecline ? 6 : 3;
  const adjKeys = pitcher
    ? (player.pos === 'RP'
      ? ['velocity', 'stuff', 'control', 'fastball', 'breaking', 'mental']
      : ['velocity', 'stuff', 'control', 'stamina', 'fastball', 'breaking', 'mental'])
    : ['contact', 'power', 'eye', 'speed', 'baserunning', 'throw', 'arm', 'fielding', 'reflex', 'mental'];
  const ceilingForAdj = Math.max(maxStatCap, oldOvr + maxUp);
  let guard = 0;
  while ((diff > maxUp || diff < -maxDown) && guard < 20) {
    guard += 1;
    const step = diff > maxUp ? -1 : 1;
    for (const k of adjKeys) {
      r[k] = clamp(r[k] + step, 22, ceilingForAdj);
    }
    newOvr = calcOVR(player);
    diff = newOvr - oldOvr;
  }
  let label = '유지';
  if (diff >= 3) label = '급성장';
  else if (diff >= 1) label = '성장';
  else if (diff <= -3) label = '노쇠화';
  else if (diff <= -1) label = '소폭 하락';

  player.ovrTrend = diff;
  player.peakOvr = Math.max(player.peakOvr || 0, oldOvr, newOvr);
  capturePeakRatings(player);
  if (!player.peakPotentialTier) player.peakPotentialTier = player.potentialTier;
  return { oldOvr, newOvr, diff, label };
}

// 최대 오버롤 당시 세부 능력치·구종 스냅샷 기록 (은퇴 후 최고점 능력치·구속·구종 고정용)
export function capturePeakRatings(player) {
  if (!player || !player.ratings) return;
  const ovr = calcOVR(player);
  const prevPeak = Number(player.peakOvr || 0);
  if (!player.peakRatings || ovr >= prevPeak) {
    player.peakOvr = Math.max(prevPeak, ovr);
    player.peakRatings = { ...player.ratings };
    if (Array.isArray(player.pitches)) {
      player.peakPitches = player.pitches.map((pt) => ({ ...pt }));
    }
  }
}

// 은퇴 선수 세부 능력치·구속·구종을 본인 최대 오버롤 당시 기준으로 고정 (기존 세이브 소급 보정 포함)
export function freezeRetiredPeakSnapshot(player) {
  if (!player || !player.ratings) return;
  const histPeakOvr = (player.history || [])
    .filter((h) => h && !h.isOverseas)
    .reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
  const curOvr = calcOVR(player);
  const targetPeak = Math.max(Number(player.peakOvr || 0), histPeakOvr, curOvr);
  player.peakOvr = targetPeak;

  if (player.peakRatings) {
    player.ratings = { ...player.peakRatings };
    if (Array.isArray(player.peakPitches) && player.peakPitches.length > 0) {
      player.pitches = player.peakPitches.map((pt) => ({ ...pt }));
    }
    return;
  }

  // 기존 세이브에서 peakRatings 저장 없이 은퇴했던 선수: 커리어 최대 OVR 대비 차이만큼 세부 능력치·구종 비례 복원 후 고정
  const delta = targetPeak - curOvr;
  if (delta > 0) {
    const lifted = {};
    for (const [k, v] of Object.entries(player.ratings)) {
      const n = Number(v);
      lifted[k] = Number.isFinite(n) ? clamp(Math.round(n + delta), 28, 99) : v;
    }
    player.ratings = lifted;
    if (Array.isArray(player.pitches)) {
      player.pitches = player.pitches.map((pt) => ({
        ...pt,
        rating: clamp(Math.round((pt.rating || 60) + delta), 35, 99)
      }));
    }
  }
  player.peakRatings = { ...player.ratings };
  if (Array.isArray(player.pitches)) {
    player.peakPitches = player.pitches.map((pt) => ({ ...pt }));
  }
}

// 팀 이적 시 팀 애정도 재산정 (이전 팀 애정도를 유지하지 않고 새 팀 상태·선수 성격·이적 사유에 따라 새로 형성!)
export function recalcAffectionOnTeamChange(player, newTeamId, league, reason = 'TRADE') {
  if (!player || !newTeamId) return;
  const rng = league?.rng;
  const standings = league?.getStandings ? league.getStandings() : [];
  const rankIdx = standings.findIndex((t) => t.id === newTeamId);
  const rank = rankIdx >= 0 ? rankIdx + 1 : 5;
  const isContender = rank <= 3;
  const isBottom = rank >= 7;

  let base = reason === 'FA' ? 66
    : (reason === 'DRAFT' || reason === 'UNDRAFTED') ? 68
    : reason === 'SECOND_DRAFT' ? 56
    : reason === 'COMP' ? 54
    : 52; // TRADE

  if (player.valueType === 'WIN') {
    base += isContender ? 13 : isBottom ? -12 : 1;
  } else if (player.valueType === 'OPPORTUNITY') {
    base += isBottom ? 11 : isContender ? -3 : 3;
  } else if (player.valueType === 'LOYALTY') {
    base += reason === 'FA' ? -3 : -10;
    if (isContender) base += 4;
  }

  const loyalty = Number(player.loyalty ?? 58);
  const greed = Number(player.greed ?? 55);
  if (reason === 'TRADE' || reason === 'COMP' || reason === 'SECOND_DRAFT') {
    if (loyalty >= 75) base -= 6;
    else if (loyalty <= 40) base += 4;
  }
  if (reason === 'FA' && greed >= 70) base += 6;
  if (isContender && player.valueType !== 'WIN') base += 4;
  if (isBottom && player.valueType !== 'OPPORTUNITY') base -= 4;

  const jitter = rng ? rng.int(-6, 6) : 0;
  player.affection = clamp(Math.round(base + jitter), 22, 94);
  player.unemployedYears = 0;
  player.releasedInSeason = false;
}

export function shouldRetire(player, rng) {
  const ovr = calcOVR(player);
  const health = clamp(player.ratings?.health || 60, 20, 100);
  const potInfo = POTENTIAL_TIERS[player.potentialTier] || POTENTIAL_TIERS.C;
  const healthBonus = (health >= 90 ? 2.4 : (health - 60) * 0.06) + (potInfo.longevityBonus || 0) * 0.35;
  const effAge = player.age - healthBonus;

  // 무소속 선수: 1~5년 사이 자연 은퇴 보장 (5년 도달 시 100% 은퇴)
  if (!player.teamId) {
    const unemp = Math.max(0, Number(player.unemployedYears || 0));
    if (unemp >= 5) return true;
    if (unemp >= 1) {
      if (player.unemployedRetireTarget && unemp >= player.unemployedRetireTarget) return true;
      const baseProb = unemp >= 4 ? 0.80 : unemp >= 3 ? 0.55 : unemp >= 2 ? 0.32 : 0.18;
      const extra = (player.age >= 33 ? 0.22 : 0) + (ovr < 56 ? 0.22 : ovr < 64 ? 0.08 : -0.05);
      if (rng.chance(clamp(baseProb + extra, 0.10, 0.96))) return true;
    }
  }

  // #11 나이가 많거나 오버롤이 낮아도 직전 시즌 성적이 좋으면 웬만하면 현역 연장 (극소수 예외적 은퇴만 허용!)
  const kboHists = (player.history || []).filter((h) => !h.isOverseas);
  const lastH = kboHists[kboHists.length - 1] || null;
  let hadGoodSeason = false;
  if (lastH) {
    const lw = lastH.war || 0;
    if (isPitcher(player.pos)) {
      const ip = (lastH.outs || 0) / 3;
      const activePit = (lastH.pg || 0) >= 22 || ip >= 65;
      hadGoodSeason = lw >= 2.0 || (activePit && (lw >= 1.2 || (lastH.era || 9) <= 3.75 || (lastH.sv || 0) >= 15 || (lastH.hld || 0) >= 15));
    } else {
      const activeBat = (lastH.g || 0) >= 70 || (lastH.pa || 0) >= 220;
      hadGoodSeason = lw >= 2.0 || (activeBat && (lw >= 1.2 || (lastH.ops || 0) >= 0.770 || (lastH.avg || 0) >= 0.280));
    }
  }
  if (hadGoodSeason && player.teamId) {
    if (player.age >= 44) return rng.chance(0.55);
    if (player.age >= 42) return rng.chance(0.24);
    if (player.age >= 39) return rng.chance(0.08);
    if (player.age >= 37) return rng.chance(0.03);
    return false;
  }

  // 1) 절대 상한 및 성적/오버롤 무관 순수 고령 은퇴
  if (player.age >= 42) return true;
  if (player.age >= 40 && rng.chance(health >= 90 ? 0.55 : 0.82)) return true;
  if (player.age >= 38 && rng.chance(health >= 90 ? 0.16 : 0.42)) return true;
  if (player.age >= 36 && rng.chance(health >= 90 ? 0.05 : 0.16)) return true;

  // 2) 기량 저하(오버롤 급락) 은퇴
  if (player.age >= 29 && ovr <= 40) return true;
  if (player.age >= 31 && ovr <= 45 && rng.chance(0.72)) return true;
  if (effAge >= 37.5 && ovr < 64) return rng.chance(0.75);
  if (effAge >= 35.5 && ovr < 58) return rng.chance(0.58);
  if (effAge >= 33.5 && ovr < 51) return rng.chance(0.48);

  // 3) 미계약(무소속) 선수 은퇴
  if (player.age >= 32 && !player.teamId && ovr < 54) return rng.chance(0.72);
  if (player.age >= 29 && !player.teamId && ovr < 48) return rng.chance(0.60);
  return false;
}

function calcAwardsAndMilestonesScore(player) {
  const awards = player.awards || [];
  const milestones = player.milestones || [];
  let s = 0;
  s += awards.filter((a) => a.includes('정규시즌 MVP')).length * 18;
  s += awards.filter((a) => a.includes('한국시리즈 MVP')).length * 11;
  s += awards.filter((a) => a.includes('포스트시즌 MVP')).length * 6;
  s += awards.filter((a) => a.includes('최동원') || a.includes('장효조')).length * 11;
  s += awards.filter((a) => a.includes('신인왕')).length * 6;
  s += awards.filter((a) => a.includes('기량발전상') || a.includes('올해의 재기상')).length * 3;
  s += awards.filter((a) => a.includes('올스타전 MVP')).length * 3;
  s += awards.filter((a) => a.includes('골든글러브') || a.includes('골드글러브') || a.includes('실버슬러거') || a.includes('플래티넘')).length * 4.5;
  s += awards.filter((a) => /(타격왕|홈런왕|타점왕|안타왕|도루왕|다승왕|평균자책점왕|탈삼진왕|세이브왕|홀드왕)/.test(a)).length * 3.5;
  s += (player.allStarYears?.length || 0) * 1.4;
  s += milestones.filter((m) => m.includes('퍼펙트') || m.includes('노히트') || m.includes('사이클') || m.includes('1위 신기록')).length * 9;
  s += milestones.filter((m) => !m.includes('퍼펙트') && !m.includes('노히트') && !m.includes('사이클') && !m.includes('1위 신기록')).length * 3;
  return s;
}

export function checkHallOfFame(player) {
  const c = player.career || {};
  const pitcher = isPitcher(player.pos);
  const war = c.war || 0;
  const awardScore = calcAwardsAndMilestonesScore(player);
  const isLegendCloser = pitcher && (c.sv || 0) >= 320 && war >= 38;
  // 외국인/아시아쿼터 전설은 체류 기간 한계를 고려하되 여전히 역대급 커리어만 자동 헌액 (WAR 38+ 또는 수상 대활약)
  if (player.isForeign || player.isAsiaQuarter) {
    if (war < 34 && !(war >= 28 && awardScore >= 36)) return false;
    const fScore = war * 1.55 + awardScore;
    return fScore >= 88;
  }
  // #8, #21 명예의 전당: 통산 기록 + 수상/대기록을 종합 반영하되 컷을 엄격하게 유지!
  if (war < 55 && !isLegendCloser && !(war >= 48 && awardScore >= 52)) return false;

  let score = war * 1.45 + awardScore;
  if (pitcher) {
    if ((c.w || 0) >= 200) score += 28;
    else if ((c.w || 0) >= 165) score += 16;
    if ((c.sv || 0) >= 350) score += 34;
    else if ((c.sv || 0) >= 300) score += 22;
    if ((c.pso || 0) >= 2100) score += 14;
  } else {
    if ((c.h || 0) >= 2300) score += 26;
    else if ((c.h || 0) >= 2000) score += 14;
    if ((c.hr || 0) >= 400) score += 24;
    else if ((c.hr || 0) >= 320) score += 12;
  }
  return score >= 134;
}

// #6, #8 영구결번: 명예의 전당보다 훨씬 까다로운 역대급 구단 불멸의 전설 기준!
export function checkRetiredNumber(player, primaryTeamId, isHOF = false) {
  if (!player || !primaryTeamId || !isHOF) return false;
  const pitcher = isPitcher(player.pos);
  const teamHist = (player.history || []).filter((h) => !h.isOverseas && h.teamId === primaryTeamId);
  const teamYears = teamHist.length;
  const clubCareer = player.teamCareers?.[primaryTeamId] || {};
  const clubWar = Number(clubCareer.war || teamHist.reduce((s, h) => s + (h.war || 0), 0));
  const clubSv = Number(clubCareer.sv || teamHist.reduce((s, h) => s + (h.sv || 0), 0));
  const awardScore = calcAwardsAndMilestonesScore(player);
  const mvpCount = (player.awards || []).filter((a) => a.includes('정규시즌 MVP') || a.includes('한국시리즈 MVP')).length;

  // 외국인 레전드 영구결번: 단일 구단 6시즌 이상 + 구단 WAR 42+ 초특급 헌신
  if (player.isForeign || player.isAsiaQuarter) {
    if (teamYears < 6 || clubWar < 42) return false;
    return (clubWar * 1.6 + awardScore + teamYears * 2.5 + (mvpCount >= 1 ? 12 : 0)) >= 122;
  }

  // 최소 10시즌 이상 구단 헌신 (단, 구단 WAR 80+ 초전설은 8시즌부터 예외)
  if (teamYears < 10 && !(teamYears >= 8 && clubWar >= 80)) return false;

  const isImmortalCloser = pitcher && clubSv >= 340 && clubWar >= 46;
  if (clubWar < 68 && !isImmortalCloser) return false;

  const totalScore = clubWar * 1.55 + awardScore + teamYears * 2.0 + (mvpCount >= 2 ? 15 : 0);
  return totalScore >= 186;
}
