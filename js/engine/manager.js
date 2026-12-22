import { MANAGER_STYLES, generateKoreanName, ROSTER_ACTIVE_LIMIT, POTENTIAL_TIERS } from '../data/constants.js';
import { calcOVR, isPitcher, getBatterDefenseScore, calcBattingMetrics, calcPitchingMetrics } from './player.js';

export function createManager({ rng, id, teamId = null, age = null, tier = 'NORMAL' }) {
  const style = rng.pick(MANAGER_STYLES);
  const base = tier === 'ELITE' ? 74 : tier === 'GOOD' ? 65 : 56;
  const spread = 10;

  let tactics = rng.normalInt(base, spread, 35, 95);
  let dev = rng.normalInt(base, spread, 35, 95);
  let bullpen = rng.normalInt(base, spread, 35, 95);
  let battingFocus = rng.normalInt(base, spread, 35, 95);
  let pitchingFocus = rng.normalInt(base, spread, 35, 95);
  let youthBias = rng.normalInt(50, 18, 15, 90);

  if (style.id === 'DEV') { dev = Math.min(96, dev + 12); youthBias = Math.min(92, youthBias + 22); }
  if (style.id === 'WINNOW') { tactics = Math.min(96, tactics + 10); youthBias = Math.max(15, youthBias - 22); }
  if (style.id === 'SMALLBALL') { bullpen = Math.min(96, bullpen + 10); tactics = Math.min(96, tactics + 6); }
  if (style.id === 'BIGBALL') { battingFocus = Math.min(96, battingFocus + 12); }
  if (style.id === 'PITCHING') { pitchingFocus = Math.min(96, pitchingFocus + 12); bullpen = Math.min(96, bullpen + 8); }
  if (style.id === 'ANALYTICS') { tactics = Math.min(96, tactics + 8); dev = Math.min(96, dev + 6); }

  const rating = Math.round((tactics + dev + bullpen + battingFocus + pitchingFocus) / 5);
  const salary = Math.round((25000 + Math.max(0, rating - 50) * 1400) / 1000) * 1000;

  return {
    id,
    name: generateKoreanName(rng),
    age: age || rng.int(42, 62),
    teamId,
    styleId: style.id,
    styleName: style.name,
    styleDesc: style.desc,
    tactics,
    dev,
    bullpen,
    battingFocus,
    pitchingFocus,
    youthBias,
    salary,
    contractYears: teamId ? rng.int(2, 3) : 2,
    careerW: 0,
    careerL: 0,
    careerD: 0,
    championships: 0,
    awards: []
  };
}

// KBO 은퇴 선수 출신 신인 감독 생성 (은퇴 7~15년 후 소수만 코칭 시장에 합류!)
export function createManagerFromRetiredPlayer({ rng, id, candidate, currentYear }) {
  const yearsSinceRetire = Math.max(7, currentYear - (candidate.retireYear || currentYear - 9));
  const age = Math.min(58, Math.max(38, (candidate.retireAge || 36) + yearsSinceRetire));

  // 선수 시절 포지션·성향에 맞춘 감독 스타일 선택
  const styleCandidates = isPitcher(candidate.pos)
    ? ['PITCHING', 'ANALYTICS', 'DEV', 'SMALLBALL']
    : candidate.pos === 'C'
      ? ['SMALLBALL', 'PITCHING', 'ANALYTICS', 'DEV']
      : ['1B', '3B', 'LF', 'RF'].includes(candidate.pos)
        ? ['BIGBALL', 'WINNOW', 'DEV', 'ANALYTICS']
        : ['SMALLBALL', 'DEV', 'ANALYTICS', 'WINNOW'];
  const pickedStyleId = rng.pick(styleCandidates);
  const style = MANAGER_STYLES.find((s) => s.id === pickedStyleId) || rng.pick(MANAGER_STYLES);

  // 신인 감독이므로 초기 능력치는 현실적(NORMAL~GOOD, 명예의 전당/베테랑 소폭 가산)
  const tier = candidate.isHOF ? 'GOOD' : (candidate.war >= 30 || candidate.seasons >= 14 ? 'GOOD' : 'NORMAL');
  const mgr = createManager({ rng, id, teamId: null, age, tier });
  mgr.name = candidate.name;
  mgr.styleId = style.id;
  mgr.styleName = style.name;
  mgr.styleDesc = style.desc;
  if (candidate.isHOF) {
    mgr.tactics = Math.min(92, mgr.tactics + 4);
    mgr.dev = Math.min(92, mgr.dev + 4);
  }
  mgr.isFormerPlayer = true;
  mgr.isRookieManager = true;
  mgr.formerPlayerId = candidate.playerId || null;
  mgr.formerPos = candidate.pos;
  mgr.formerTeamId = candidate.primaryTeamId || null;
  mgr.formerTeamShort = candidate.primaryTeamShort || '';
  mgr.kboSeasons = candidate.seasons || 0;
  mgr.playerCareerSummary = candidate.careerLine || '';
  mgr.retireYear = candidate.retireYear;
  mgr.debutManagerYear = currentYear;
  return mgr;
}

function isSevereSlump(player) {
  if (!player || !player.stats) return false;
  if (isPitcher(player.pos)) {
    const outs = player.stats.outs || 0;
    if (outs < 105) return false; // 최소 35이닝 이상 부진해야 심각한 부진 판정
    return calcPitchingMetrics(player.stats, player).era > 6.50;
  }
  const pa = player.stats.pa || 0;
  if (pa < 120) return false;
  return calcBattingMetrics(player.stats, player).ops < 0.600;
}

function isMildSlump(player) {
  if (!player || !player.stats || isPitcher(player.pos)) return false;
  const pa = player.stats.pa || 0;
  if (pa < 90) return false;
  return calcBattingMetrics(player.stats, player).ops < 0.680;
}

export function managerEvaluatePlayer(manager, player, includeFatigue = true) {
  const ovr = calcOVR(player);
  if (!manager) return ovr;

  let score = ovr;
  const potCap = POTENTIAL_TIERS[player.potentialTier]?.cap || 79;
  const effPot = potCap === Infinity ? 105 : potCap;
  const biasShift = (manager.youthBias - 50) / 50;

  if (player.age <= 24) {
    score += biasShift * (Math.max(0, effPot - ovr) * 0.25 + 3.5);
  } else if (player.age >= 32) {
    score -= biasShift * 4.2;
  }

  // Respect FA 2군 거부권 (No-Demotion clause) strongly in 1군 selection!
  if (player.noDemotion) score += 18;

  // 외국인·아시아쿼터는 심각한 부진이 아니면 1군 우선 보호 (#25)
  if ((player.isForeign || player.isAsiaQuarter) && !isSevereSlump(player)) {
    score += player.isForeign ? 22 : 16;
  }

  // 1군 호성적 선수 보호: 잘 치고/던지는 선수가 2군으로 내려가는 일 방지 (#1)
  if (player.stats) {
    if (!isPitcher(player.pos) && (player.stats.pa || 0) >= 60) {
      const m = calcBattingMetrics(player.stats, player);
      if (m.ops >= 0.800 || (player.stats.war || 0) >= 1.5) score += 9;
      else if (m.ops >= 0.730 || (player.stats.war || 0) >= 0.6) score += 5;
      else if (m.ops < 0.590 && (player.stats.pa || 0) >= 110) score -= 7;
    } else if (isPitcher(player.pos) && (player.stats.outs || 0) >= 45) {
      const m = calcPitchingMetrics(player.stats, player);
      if (m.era <= 3.30 || (player.stats.war || 0) >= 1.5) score += 9;
      else if (m.era <= 4.15 || (player.stats.war || 0) >= 0.6) score += 5;
      else if (m.era > 6.40 && (player.stats.outs || 0) >= 90) score -= 7;
    }
  }

  if (!isPitcher(player.pos)) {
    const def = getBatterDefenseScore(player.ratings);
    if (manager.styleId === 'BIGBALL') score += (player.ratings.power - 55) * 0.12;
    if (manager.styleId === 'SMALLBALL') score += ((def + player.ratings.speed) / 2 - 55) * 0.14;
    if (manager.styleId === 'ANALYTICS') score += ((player.ratings.eye + player.ratings.power) / 2 - 55) * 0.12;
  } else {
    if (manager.styleId === 'PITCHING') score += (player.ratings.control - 55) * 0.10;
  }

  if (player.injuryDays > 0) score -= 200;
  if (includeFatigue) {
    const fat = player.fatigue || 0;
    if (!isPitcher(player.pos)) {
      // 당일 라인업 휴식 판정용 (1군 엔트리 제외가 아니라 1군 벤치 휴식으로만 사용!)
      score -= fat * 0.16;
      if (fat >= 60) score -= 55 + (fat - 60) * 1.4;
    } else {
      score -= fat * 0.12;
    }
  }
  return score;
}

// 8개 수비 포지션(C, 1B, 2B, 3B, SS, LF, CF, RF)을 주·부포지션 적합도 최우선 + 최대 기량으로 전역 최적 매칭 (헝가리안 알고리즘)
// 그리디 순서 때문에 2루수가 1루로 빠지며 유격/2루가 비포수로 채워지는 현상을 수학적으로 완전 차단!
export function assignOptimalFieldPositions(fieldPositions, primaryPool, fallbackPool, evalFn) {
  const seen = new Set();
  const cands = [];
  for (const b of primaryPool || []) {
    if (!b || seen.has(b.id)) continue;
    seen.add(b.id);
    cands.push({ b, fatiguedFallback: false });
  }
  for (const b of fallbackPool || []) {
    if (!b || seen.has(b.id)) continue;
    seen.add(b.id);
    cands.push({ b, fatiguedFallback: true });
  }
  const n = fieldPositions.length;
  const m = cands.length;
  if (n === 0 || m === 0) return {};

  const rows = Math.min(n, m);
  // 비용 행렬 (최소화 대상): 적합(주/부포지션)은 -100000 보너스 부여 -> 어떤 경우에도 비포지션보다 우선!
  const cost = Array.from({ length: rows + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= rows; i++) {
    const pos = fieldPositions[i - 1];
    for (let j = 1; j <= m; j++) {
      const { b, fatiguedFallback } = cands[j - 1];
      const isNat = b.pos === pos;
      const isSec = !isNat && (b.secondaryPositions || []).includes(pos);
      const rawEval = Number(evalFn(b));
      let weight = Number.isFinite(rawEval) ? rawEval : 50;
      if (isNat) weight += 100000;
      else if (isSec) weight += 100000 - 5.5;
      if (fatiguedFallback) weight -= 18;
      cost[i][j] = -weight;
    }
  }

  // 표준 1-indexed O(rows^2 * m) 헝가리안 알고리즘 (rows <= m 보장)
  const u = new Array(rows + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const way = new Array(m + 1).fill(0);
  for (let i = 1; i <= rows; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(Infinity);
    const used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      if (j1 === 0) break;
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    if (j0 === 0) continue;
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assigned = {};
  for (let j = 1; j <= m; j++) {
    if (p[j] > 0 && p[j] <= rows) {
      assigned[fieldPositions[p[j] - 1]] = cands[j - 1].b;
    }
  }
  return assigned;
}

export function buildManagerDepthChart(teamPlayers, manager, { unlimitedRoster = false } = {}) {
  const healthy = teamPlayers.filter((p) => p.injuryDays <= 0);
  const injured = teamPlayers.filter((p) => p.injuryDays > 0);
  // 1군 28인 엔트리는 일일 피로도를 제외하고 순수 기량/성적으로 편성 -> 잘하는 주전이 휴식 때문에 2군 가는 버그 완전 차단!
  const rosterEval = (p) => managerEvaluatePlayer(manager, p, false);
  const gameEval = (p) => managerEvaluatePlayer(manager, p, true);

  const pitchers = healthy.filter((p) => isPitcher(p.pos)).sort((a, b) => rosterEval(b) - rosterEval(a));
  const allBattersByRoster = healthy.filter((p) => !isPitcher(p.pos)).sort((a, b) => rosterEval(b) - rosterEval(a));

  const spPool = pitchers.filter((p) => p.pos === 'SP');
  const rpPool = pitchers.filter((p) => p.pos === 'RP');

  const rotationRaw = [];
  for (const p of spPool) {
    if (rotationRaw.length < 5) rotationRaw.push(p);
  }
  for (const p of rpPool) {
    if (rotationRaw.length < 5 && !rotationRaw.includes(p)) rotationRaw.push(p);
  }
  // 외국인 선발은 국내 특급 에이스(OVR +5 이상 우위)가 없는 한 1·2선발 우선 배치 (#27)
  const rotPriority = (p) => {
    const ovr = calcOVR(p);
    const fBonus = (p.isForeign && !isSevereSlump(p)) ? 4.8 : (p.isAsiaQuarter && !isSevereSlump(p)) ? 1.5 : 0;
    return ovr + fBonus;
  };
  const rotation = rotationRaw.slice().sort((a, b) => rotPriority(b) - rotPriority(a));

  const remainingPitchers = pitchers.filter((p) => !rotation.includes(p));
  const bullpen = unlimitedRoster ? remainingPitchers : remainingPitchers.slice(0, 8);
  const activePitchers = [...rotation, ...bullpen];

  const closer = bullpen[0] || null;
  const setup = bullpen.slice(1, 3);
  const middle = bullpen.slice(3);

  // --- 1단계: 1군 야수 15명 엔트리 먼저 확정 (피로도 무관 + 벤치 포수/내야/외야 균형!) ---
  const activeBatTarget = unlimitedRoster ? allBattersByRoster.length : Math.max(12, ROSTER_ACTIVE_LIMIT - activePitchers.length); // 보통 15명
  const fieldPositions = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const coreIds = new Set();
  const pickRosterSlot = (pred) => {
    const found = allBattersByRoster.find((b) => !coreIds.has(b.id) && pred(b));
    if (found) coreIds.add(found.id);
    return found || null;
  };
  // 주전 8개 수비 포지션 최적 매칭 확보 (주/부포지션 전원 커버!)
  const coreAssigned = assignOptimalFieldPositions(fieldPositions, allBattersByRoster, [], rosterEval);
  for (const b of Object.values(coreAssigned)) {
    if (b) coreIds.add(b.id);
  }
  pickRosterSlot(() => true); // DH급 핵심 타자
  // 벤치 포지션 균형 확보: 백업 포수 1 + 내야 2 + 외야 2 + 잔여 최고 타자 (#31)
  const IF_POS = new Set(['1B', '2B', '3B', 'SS']);
  const OF_POS = new Set(['LF', 'CF', 'RF']);
  if (coreIds.size < activeBatTarget) pickRosterSlot((b) => b.pos === 'C');
  for (let i = 0; i < 2 && coreIds.size < activeBatTarget; i++) pickRosterSlot((b) => IF_POS.has(b.pos));
  for (let i = 0; i < 2 && coreIds.size < activeBatTarget; i++) pickRosterSlot((b) => OF_POS.has(b.pos));
  while (coreIds.size < activeBatTarget && coreIds.size < allBattersByRoster.length) {
    if (!pickRosterSlot(() => true)) break;
  }

  // 1군 야수단 내에서 오늘의 선발 9명 & 벤치 결정 (피로도 60+ 주전은 2군이 아니라 1군 벤치에서 확실히 1일 휴식!)
  const activeBatters = allBattersByRoster.filter((b) => coreIds.has(b.id));
  const battersForGame = activeBatters.slice().sort((a, b) => gameEval(b) - gameEval(a));
  const restedSet = new Set(battersForGame.filter((b) => (b.fatigue || 0) < 60).map((b) => b.id));
  if (restedSet.size < 9) {
    const leastTired = battersForGame.filter((b) => !restedSet.has(b.id)).sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0));
    for (const p of leastTired) {
      if (restedSet.size >= 9) break;
      restedSet.add(p.id);
    }
  }
  const pickPool = battersForGame.filter((b) => restedSet.has(b.id));

  // 8개 수비 포지션 전부 주포지션·부포지션 기반으로 전역 최적 배정 (비적합 포지션 출전 원천 차단!)
  const startersByPos = assignOptimalFieldPositions(fieldPositions, pickPool, battersForGame, gameEval);
  const usedBatters = new Set(Object.values(startersByPos).filter(Boolean).map((b) => b.id));

  const dhCandidate = pickPool
    .filter((b) => !usedBatters.has(b.id))
    .sort((a, b) => (gameEval(b) + (b.ratings.contact + b.ratings.power + b.ratings.eye) * 0.15) - (gameEval(a) + (a.ratings.contact + a.ratings.power + a.ratings.eye) * 0.15))[0]
    || battersForGame.find((b) => !usedBatters.has(b.id));
  if (dhCandidate) {
    startersByPos.DH = dhCandidate;
    usedBatters.add(dhCandidate.id);
  }

  const starterList = Object.entries(startersByPos).map(([fieldPos, player]) => ({ fieldPos, player }));
  const pool = starterList.slice();
  const pickBest = (scoreFn) => {
    if (pool.length === 0) return null;
    pool.sort((a, b) => scoreFn(b.player) - scoreFn(a.player));
    return pool.shift();
  };

  // 외국인 타자는 부진이 아닌 이상 2~4번 중심 타선 우선 배치, 부진 시 하위 타순 이동 (#27)
  const fCleanupBonus = (p) => (p.isForeign ? (isMildSlump(p) ? -45 : 32) : 0);
  const slots = new Array(9).fill(null);
  slots[3] = pickBest((p) => p.ratings.power * 1.4 + p.ratings.contact + p.ratings.mental * 0.4 + fCleanupBonus(p));
  slots[2] = pickBest((p) => p.ratings.contact * 1.2 + p.ratings.power * 1.1 + p.ratings.eye * 0.9 + fCleanupBonus(p));
  slots[1] = pickBest((p) =>
    (manager?.styleId === 'ANALYTICS'
      ? p.ratings.contact * 1.2 + p.ratings.eye * 1.2 + p.ratings.power * 1.0
      : p.ratings.contact * 1.2 + p.ratings.eye * 1.0 + p.ratings.speed * 0.7) + fCleanupBonus(p) * 0.85
  );
  slots[0] = pickBest((p) => p.ratings.eye * 1.2 + p.ratings.contact * 1.1 + p.ratings.speed * 0.8 + p.ratings.baserunning * 0.5);
  slots[4] = pickBest((p) => p.ratings.power * 1.2 + p.ratings.contact * 1.0 + p.ratings.mental * 0.5);
  for (const idx of [5, 6, 7, 8]) {
    slots[idx] = pickBest((p) => p.ratings.contact + p.ratings.power * 0.9 + p.ratings.eye * 0.7);
  }
  const lineup = slots.filter(Boolean);

  const bench = activeBatters.filter((b) => !usedBatters.has(b.id));

  const activeSet = new Set([
    ...activePitchers.map((p) => p.id),
    ...activeBatters.map((b) => b.id)
  ]);

  for (const p of teamPlayers) {
    p.rosterLevel = activeSet.has(p.id) && p.injuryDays <= 0 ? 1 : 2;
  }

  return {
    rotation,
    bullpen,
    closer,
    setup,
    middle,
    lineup,
    bench,
    injured,
    activeCount: activeSet.size
  };
}
