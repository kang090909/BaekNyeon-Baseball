import {
  POSITIONS,
  POS_KO,
  FOREIGN_LIMIT,
  ASIA_QUARTER_LIMIT,
  FA_SERVICE_YEARS,
  ROSTER_TARGET_SIZE,
  ROSTER_MAX_LIMIT,
  LARRY_BIRD_MIN_YEARS,
  getSalaryCapForYear
} from '../data/constants.js';
import {
  createPlayer,
  calcOVR,
  isPitcher,
  calcBattingMetrics,
  calcPitchingMetrics,
  getPitcherVeloRpm,
  generateAmateurStats,
  appendOverseasSeasonHistory,
  pickForeignAge,
  estimateFairSalary,
  estimateOverseasSalary,
  evaluateTradeValue,
  mergeStatsInto,
  createEmptyStats,
  createEmptyCareer,
  applyOffseasonDevelopment,
  capturePeakRatings,
  freezeRetiredPeakSnapshot,
  recalcAffectionOnTeamChange,
  shouldRetire,
  checkHallOfFame,
  checkRetiredNumber
} from './player.js';
import { createManager, createManagerFromRetiredPlayer } from './manager.js';
import { clamp } from './rng.js';
import { updateOverseasKoreansOffseason } from './international.js';

// --- 1. ENHANCED AWARDS (KBO vs MLB mode + Position-Games Eligibility + Utility Awards + Auto/Manual) ---

const FIELD_POS_LIST = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const OF_POS_SET = new Set(['LF', 'CF', 'RF']);

export function getSeasonFieldGamesMap(p, seasonRow = null) {
  const srcStats = seasonRow || p?.stats || {};
  const src = seasonRow?.posGames || p?.stats?.posGames;
  const map = {};
  let sum = 0;
  if (src && typeof src === 'object') {
    for (const pos of FIELD_POS_LIST) {
      const n = Math.max(0, Math.round(Number(src[pos] || 0)));
      if (n > 0) {
        map[pos] = n;
        sum += n;
      }
    }
  }
  if (p && !isPitcher(p.pos)) {
    const g = Number(srcStats.g || 0);
    const dhG = Number(srcStats.dhG || 0);
    const expectedFieldG = Math.max(0, g - dhG);
    const missingG = expectedFieldG - sum;
    // 시즌 도중 버전 업데이트 등으로 앞선 수비 출장 기록이 누락된 경우(예: 140G 중 최근 8G만 posGames 존재) 누락분을 누적 posGamesPlayed 또는 주포지션으로 보정!
    if (missingG > 0 && (sum === 0 || missingG >= 5)) {
      const acc = (!seasonRow && p.posGamesPlayed && typeof p.posGamesPlayed === 'object') ? p.posGamesPlayed : null;
      const remAcc = [];
      let remAccSum = 0;
      if (acc) {
        for (const pos of FIELD_POS_LIST) {
          const rem = Math.max(0, Math.round(Number(acc[pos] || 0)) - (map[pos] || 0));
          if (rem > 0) {
            remAcc.push([pos, rem]);
            remAccSum += rem;
          }
        }
      }
      if (remAccSum > 0) {
        remAcc.sort((a, b) => b[1] - a[1]);
        let left = missingG;
        for (let i = 0; i < remAcc.length && left > 0; i++) {
          const [pos, w] = remAcc[i];
          const add = i === remAcc.length - 1 ? left : Math.min(left, Math.max(1, Math.round((w / remAccSum) * missingG)));
          map[pos] = (map[pos] || 0) + add;
          left -= add;
        }
      } else if (FIELD_POS_LIST.includes(p.pos)) {
        map[p.pos] = (map[p.pos] || 0) + missingG;
      }
    }
  }
  return map;
}

export function isQualifiedForAnyFixedPos(ev, category, awardStyle = 'KBO') {
  if (!ev) return false;
  const isIntegratedOF = category === 'SS' || (awardStyle === 'KBO' && category === 'GG');
  if (isIntegratedOF) {
    if (ev.qualifiesIntegratedOF(false)) return true;
    for (const pos of ['C', '1B', '2B', '3B', 'SS']) {
      if (ev.qualifiesSinglePos(pos, false)) return true;
    }
    return false;
  }
  for (const pos of FIELD_POS_LIST) {
    if (ev.qualifiesSinglePos(pos, false)) return true;
  }
  return false;
}

export function formatPosGamesBreakdown(fieldMap) {
  if (!fieldMap || typeof fieldMap !== 'object') return '';
  return Object.entries(fieldMap)
    .filter(([pos, n]) => FIELD_POS_LIST.includes(pos) && Number(n) > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([pos, n]) => `${pos} ${n}경기`)
    .join(' · ');
}

export function formatPositionAwardMetric(p, statsOrRow, category, awardStyle = 'KBO') {
  const st = statsOrRow || p?.stats || {};
  const isDef = category === 'DEF' || (awardStyle === 'MLB' && category === 'GG');
  if (isDef) {
    let fpctVal = st.fpct;
    if (fpctVal === undefined || fpctVal === null) {
      if (p && !isPitcher(p.pos)) {
        fpctVal = calcBattingMetrics(st, p).fpct;
      } else {
        const ch = (st.po || 0) + (st.ast || 0) + (st.err || 0);
        fpctVal = ch > 0 ? ((st.po || 0) + (st.ast || 0)) / ch : 1.0;
      }
    }
    const ast = Number(st.ast || 0);
    const dWar = Number(st.dWar || 0).toFixed(2);
    return `수비율 ${Number(fpctVal).toFixed(3)} · 보살 ${ast} · dWAR ${dWar}`;
  }
  if (category === 'SS') {
    const bm = (!st.avg && !st.ops && p && !isPitcher(p.pos)) ? calcBattingMetrics(st, p) : null;
    const avgNum = Number(st.avg ?? bm?.avg ?? 0);
    const opsNum = Number(st.ops ?? bm?.ops ?? 0);
    const avgStr = avgNum.toFixed(3).replace(/^0/, '');
    return `타율 ${avgStr} · ${st.hr || 0}홈런 · OPS ${opsNum.toFixed(3)}`;
  }
  if (p?.pos === 'RP' && category === 'GG') {
    return `${st.sv || 0}세 ${st.hld || 0}홀`;
  }
  return `WAR ${Number(st.war || 0).toFixed(1)}`;
}

export function evaluateBatterAwardPositions(p, seasonGames = 144, seasonRow = null) {
  const fieldMap = getSeasonFieldGamesMap(p, seasonRow);
  const entries = Object.entries(fieldMap)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const totalFieldG = entries.reduce((s, [, n]) => s + n, 0);
  const ofTotalG = (fieldMap.LF || 0) + (fieldMap.CF || 0) + (fieldMap.RF || 0);
  const topPos = entries[0]?.[0] || p?.pos || null;
  const topPosG = entries[0]?.[1] || 0;
  const topShare = totalFieldG > 0 ? (topPosG / totalFieldG) : 0;
  const otherFieldG = Math.max(0, totalFieldG - topPosG);
  const secondPosG = entries[1]?.[1] || 0;
  const scale = (seasonGames || 144) / 144;
  const minOtherForUtil = Math.max(8, Math.round(12 * scale));
  const minSingleGamesFor = (pos) => Math.max(25, Math.round((pos === 'C' ? 52 : 64) * scale));

  // 단일 포지션 자격: 해당 포지션 출전 비율 70% 이상 + 최소 경기 수 충족! (예: 2루 80G + 외야 40G = 66.7% -> 2루수 후보 제외!)
  const qualifiesSinglePos = (targetPos, strictGames = true) => {
    const g = fieldMap[targetPos] || 0;
    if (g <= 0 || totalFieldG <= 0) return false;
    const share = g / totalFieldG;
    if (share < 0.70) return false;
    if (strictGames && g < minSingleGamesFor(targetPos)) return false;
    return true;
  };

  // 통합 외야수 자격 (KBO 골든글러브 · MLB 실버슬러거): 외야 합산 출전 비율 70% 이상 + 최소 경기 수 충족!
  const qualifiesIntegratedOF = (strictGames = true) => {
    if (ofTotalG <= 0 || totalFieldG <= 0) return false;
    if ((ofTotalG / totalFieldG) < 0.70) return false;
    if (strictGames && ofTotalG < minSingleGamesFor('CF')) return false;
    return true;
  };

  // 유틸리티 엄격 자격: 2개 이상 수비 포지션 출전 + 최다 포지션 비중 70% 미만 (예: 150G 중 120G(80%)를 한 포지션에서 뛴 주전은 절대 유틸리티 불가!)
  const isStrictUtility = entries.length >= 2 && secondPosG >= minOtherForUtil && topShare < 0.70;
  const isUtility = isStrictUtility;
  const isNearUtility = entries.length >= 2 && secondPosG >= Math.max(6, Math.round(8 * scale)) && topShare < 0.75;
  const hasMultiPos = entries.length >= 2 && secondPosG >= 5 && topShare < 0.80;

  return {
    fieldMap,
    entries,
    totalFieldG,
    ofTotalG,
    topPos,
    topPosG,
    topShare,
    otherFieldG,
    isStrictUtility,
    isUtility,
    isNearUtility,
    hasMultiPos,
    posBreakdown: formatPosGamesBreakdown(fieldMap),
    qualifiesSinglePos,
    qualifiesIntegratedOF
  };
}

// KBO 공식 신인왕 자격 판정 (국내 비창단 신인 + 직전 시즌까지 1군 누적 투수 30이닝(90아웃) 이하 / 타자 60타석 이하)
export function isRoyEligiblePlayer(p, priorCareer = null) {
  if (!p || p.isForeign || p.isAsiaQuarter || p.isInauguralMember) return false;
  const c = priorCareer || p.career || {};
  return isPitcher(p.pos)
    ? ((c.outs || 0) <= 90)
    : ((c.pa || 0) <= 60);
}

export function buildAwardNominees(league) {
  const active = league.players.filter((p) => p.teamId);
  const standings = league.getStandings();
  const topTeams = new Set(standings.slice(0, 3).map((t) => t.id));
  const awardStyle = league.awardStyle || 'KBO';

  const seasonGames = league.seasonGames || 144;
  const regBatPA = Math.floor(seasonGames * 3.1); // 정규 규정타석 (144G = 446타석)
  const regSpOuts = seasonGames * 3;              // 정규 규정이닝 (144G = 144이닝 = 432아웃)
  const regRpOuts = Math.round(55 * (seasonGames / 144)) * 3; // 불펜 기준 55이닝 (50~60이닝)
  const isAwardQualified = (p) => {
    if (!p?.stats) return false;
    if (!isPitcher(p.pos)) return (p.stats.pa || 0) >= regBatPA;
    if (p.pos === 'RP' || ((p.stats.gs || 0) <= 5 && (p.stats.pg || 0) >= 25)) return (p.stats.outs || 0) >= regRpOuts;
    return (p.stats.outs || 0) >= regSpOuts;
  };
  const qualifiedBatters = active.filter((p) => !isPitcher(p.pos) && p.stats.pa >= regBatPA);
  const qualifiedPitchers = active.filter((p) => isPitcher(p.pos) && p.stats.outs >= regSpOuts);
  const qualifiedAwardBatters = qualifiedBatters;
  const qualifiedAwardPitchers = active.filter((p) => isPitcher(p.pos) && isAwardQualified(p));
  const allBatters = active.filter((p) => !isPitcher(p.pos) && p.stats.pa >= 80);
  const allPitchers = active.filter((p) => isPitcher(p.pos) && p.stats.outs >= 50);
  const relievers = allPitchers.filter((p) => p.pos === 'RP' || (p.stats.gs <= 5 && p.stats.pg >= 25));

  const toCard = (p, metricStr, extra = null) => ({
    id: p.id, name: p.name, teamId: p.teamId, pos: p.pos, war: p.stats.war || 0, metric: metricStr,
    ...(extra || {})
  });

  // #6 자동 수상 시 국내 선수 미세 우대 (외국인/아시아쿼터 미세 편파 0.94배 — 압도적 성적이면 수상 가능, 박빙 시 국내 우대)
  const domPref = (p) => (p?.isForeign || p?.isAsiaQuarter) ? 0.94 : 1.0;

  // MVP top 5
  const mvpScore = (p) => ((p.stats.war || 0) + (topTeams.has(p.teamId) ? 0.4 : 0)) * domPref(p);
  const mvpCands = [...active]
    .sort((a, b) => mvpScore(b) - mvpScore(a))
    .slice(0, 5)
    .map((p) => toCard(p, `WAR ${(p.stats.war || 0).toFixed(2)}`));

  // ROY top 5 (KBO 공식 규정: 국내 비창단 신인 + 직전 시즌까지 1군 누적 투수 30이닝(90아웃) 이하 / 타자 60타석 이하!)
  const isRoyEligible = (p) => isRoyEligiblePlayer(p);
  const royPool = active.filter((p) => isRoyEligible(p) && (p.stats.pa >= 40 || p.stats.outs >= 30));
  const royFallback = royPool.length ? royPool : active.filter((p) => isRoyEligible(p) && (p.stats.pa > 0 || p.stats.outs > 0));
  const royCands = royFallback
    .sort((a, b) => (b.stats.war || 0) - (a.stats.war || 0))
    .slice(0, 5)
    .map((p) => toCard(p, `WAR ${(p.stats.war || 0).toFixed(2)}`));

  // 올해의 기량발전상 (MIP) & 올해의 재기상 (Comeback): 리그 6년차(5시즌 경과)부터 동시 신설 · 외국인/아시아쿼터/신인왕 자격자 완전 제외!
  const allowComeback = (league.year - league.startYear) >= 5;
  const allowMip = allowComeback;
  const hasRecentOverseas = (p, yr) => (p.history || []).some((h) => h && h.isOverseas && Number(h.year) >= yr - 5 && Number(h.year) < yr);

  // 올해의 기량발전상: 전에 한 번도 이 정도 성적을 내지 못한 국내 비신인 선수가 생애 첫 커리어 하이로 크게 도약 (오버롤 성장 무관!)
  const mipRawList = allowMip
    ? active
      .filter((p) => {
        if (p.isForeign || p.isAsiaQuarter || isRoyEligible(p)) return false;
        if (hasRecentOverseas(p, league.year)) return false;
        const playedEnough = isPitcher(p.pos)
          ? ((p.stats.outs || 0) >= 90 || (p.stats.pg || 0) >= 25)
          : ((p.stats.pa || 0) >= 180 || (p.stats.g || 0) >= 60);
        if (!playedEnough) return false;
        const priorKbo = (p.history || []).filter((h) => h && !h.isOverseas && Number(h.year) < league.year);
        return priorKbo.length >= 1;
      })
      .map((p) => {
        const priorKbo = (p.history || [])
          .filter((h) => h && !h.isOverseas && Number(h.year) < league.year)
          .sort((a, b) => Number(a.year) - Number(b.year));
        const prevPeakWar = priorKbo.reduce((mx, h) => Math.max(mx, Number(h.war || 0)), 0);
        const prevAvgWar = priorKbo.reduce((s, h) => s + Number(h.war || 0), 0) / priorKbo.length;
        const curWar = Number(p.stats.war || 0);
        const peakBreakout = curWar - prevPeakWar;
        const avgBreakout = curWar - prevAvgWar;
        // 이미 과거에 고점을 찍어본 슈퍼스타보다, 종전 최고 성적이 낮았다가 생애 첫 폭발을 터뜨린 선수를 최우선 평가 (OVR 미반영)
        const highPeakPenalty = Math.max(0, prevPeakWar - 2.2) * 0.55;
        const score = peakBreakout * 1.2 + avgBreakout * 0.5 - highPeakPenalty;
        return { p, curWar, prevPeakWar, peakBreakout, score };
      })
    : [];
  const mipStrict = mipRawList.filter((x) => x.curWar >= 1.8 && x.peakBreakout >= 1.2 && x.prevPeakWar <= 3.2);
  const mipFallback1 = mipStrict.length >= 3 ? mipStrict : mipRawList.filter((x) => x.curWar >= 1.2 && x.peakBreakout >= 0.7);
  const mipFinalPool = mipFallback1.length ? mipFallback1 : mipRawList.filter((x) => x.peakBreakout > 0);
  const mipCands = mipFinalPool
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ p, curWar, peakBreakout }) =>
      toCard(p, `WAR ${curWar.toFixed(1)} (${peakBreakout >= 0 ? '+' : ''}${peakBreakout.toFixed(1)})`)
    );

  // 올해의 재기상: 예전에 잘했으나 최근 부진·부상·결장(해외리그 이적 제외)을 겪은 뒤 다시 예전 커하 수준으로 복귀한 국내 비신인 선수!
  const comebackRawList = allowComeback
    ? active
      .filter((p) => {
        if (p.isForeign || p.isAsiaQuarter || isRoyEligible(p)) return false;
        if (hasRecentOverseas(p, league.year)) return false;
        if ((p.stats.war || 0) < 1.8) return false;
        const priorKbo = (p.history || []).filter((h) => h && !h.isOverseas && Number(h.year) < league.year);
        if (priorKbo.length < 2) return false;
        // 최소 2년 전 이전에 예전 전성기(좋은 시즌) 기록이 있어야 함
        const earlierGood = priorKbo.filter((h) => Number(h.year) <= league.year - 2);
        return earlierGood.length >= 1;
      })
      .map((p) => {
        const priorKbo = (p.history || [])
          .filter((h) => h && !h.isOverseas && Number(h.year) < league.year)
          .sort((a, b) => Number(a.year) - Number(b.year));
        const earlierRows = priorKbo.filter((h) => Number(h.year) <= league.year - 2);
        const pastPeakWar = earlierRows.reduce((mx, h) => Math.max(mx, Number(h.war || 0)), 0);
        const lastYrRow = priorKbo.find((h) => Number(h.year) === league.year - 1) || null;
        const lastYrWar = lastYrRow ? Number(lastYrRow.war || 0) : 0; // 직전 시즌 부상/결장으로 미출장 시 0으로 반영
        const lastYrMissed = !lastYrRow || (isPitcher(p.pos) ? (Number(lastYrRow.pg || 0) < 15 && Number(lastYrRow.outs || 0) < 90) : (Number(lastYrRow.g || 0) < 55));
        const curWar = Number(p.stats.war || 0);
        const slumpDepth = pastPeakWar - lastYrWar;
        const rebound = curWar - lastYrWar;
        const returnRatio = pastPeakWar > 0 ? (curWar / pastPeakWar) : 0;
        const score = rebound * 0.72 + Math.min(curWar, pastPeakWar) * 0.45 + Math.min(slumpDepth, 4.5) * 0.35 + (lastYrMissed ? 0.45 : 0);
        return { p, curWar, pastPeakWar, lastYrWar, slumpDepth, rebound, returnRatio, lastYrMissed, score };
      })
    : [];
  const comebackStrict = comebackRawList.filter((x) => x.pastPeakWar >= 2.0 && (x.slumpDepth >= 1.3 || x.lastYrMissed) && x.rebound >= 1.4 && x.returnRatio >= 0.68);
  const comebackPool = comebackStrict.length >= 2
    ? comebackStrict
    : comebackRawList.filter((x) => x.pastPeakWar >= 1.5 && x.slumpDepth >= 1.0 && x.rebound >= 1.1);
  const comebackCands = comebackPool
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ p, pastPeakWar, rebound }) =>
      toCard(p, `전년비 WAR +${rebound.toFixed(1)} (커하 ${pastPeakWar.toFixed(1)} 회복)`)
    );

  // Manager of the Year (올해의 감독상)
  const mgrCands = standings.slice(0, 5).map((st) => {
    const m = league.getTeamManager(st.id);
    return {
      id: m?.id || st.id,
      name: m ? `${m.name} (${st.short})` : st.short,
      teamId: st.id,
      pos: 'MGR',
      war: st.w,
      metric: `${st.rank}위 · ${st.w}승 ${st.l}패`
    };
  });

  // Love Golden Glove (사랑의 골든글러브: 규정타석/규정이닝/불펜55이닝 충족 국내 선수)
  const loveQualPool = active.filter((p) => !p.isForeign && !p.isAsiaQuarter && p.age >= 26 && isAwardQualified(p));
  const loveBasePool = loveQualPool.length >= 5 ? loveQualPool : active.filter((p) => !p.isForeign && !p.isAsiaQuarter && p.age >= 26);
  const loveCands = loveBasePool
    .sort((a, b) => (b.loyalty + b.workEthic + (b.affection || 60)) - (a.loyalty + a.workEthic + (a.affection || 60)))
    .slice(0, 5)
    .map((p) => toCard(p, `사회공헌/품격`));

  // Fair Play Award (페어플레이상: 규정타석/규정이닝/불펜55이닝 충족)
  const fairQualPool = active.filter((p) => isAwardQualified(p));
  const fairBasePool = fairQualPool.length >= 5 ? fairQualPool : active.filter((p) => p.stats.g >= 60 || p.stats.pg >= 20);
  const fairCands = fairBasePool
    .sort((a, b) => ((b.ratings.mental + b.workEthic - (b.stats.err || 0) * 3 - (b.stats.phbp || 0) * 3) * domPref(b)) - ((a.ratings.mental + a.workEthic - (a.stats.err || 0) * 3 - (a.stats.phbp || 0) * 3) * domPref(a)))
    .slice(0, 5)
    .map((p) => toCard(p, `클린 플레이`));

  // MLB-specific major awards (Choi Dong-won / Jang Hyo-jo / Reliever / Platinum Glove)
  const choiCands = [...allPitchers]
    .sort((a, b) => ((b.stats.war || 0) * domPref(b)) - ((a.stats.war || 0) * domPref(a)))
    .slice(0, 5)
    .map((p) => toCard(p, `ERA ${calcPitchingMetrics(p.stats, p).era.toFixed(2)} · WAR ${(p.stats.war || 0).toFixed(1)}`));

  const jangCands = [...allBatters]
    .sort((a, b) => ((b.stats.bWar || b.stats.war || 0) * domPref(b)) - ((a.stats.bWar || a.stats.war || 0) * domPref(a)))
    .slice(0, 5)
    .map((p) => toCard(p, `OPS ${calcBattingMetrics(p.stats, p).ops.toFixed(3)} · bWAR ${(p.stats.bWar || 0).toFixed(1)}`));

  const relScore = (p) => ((p.stats.war || 0) + (p.stats.sv || 0) * 0.08 + (p.stats.hld || 0) * 0.04) * domPref(p);
  const relieverCands = [...(relievers.length ? relievers : allPitchers)]
    .sort((a, b) => relScore(b) - relScore(a))
    .slice(0, 5)
    .map((p) => toCard(p, `${p.stats.sv}세 ${p.stats.hld}홀 · ERA ${calcPitchingMetrics(p.stats, p).era.toFixed(2)}`));

  const platPool = qualifiedAwardBatters.length >= 5 ? qualifiedAwardBatters : allBatters;
  const platCands = [...platPool]
    .sort((a, b) => ((b.stats.dWar || 0) * domPref(b)) - ((a.stats.dWar || 0) * domPref(a)))
    .slice(0, 5)
    .map((p) => toCard(p, `수비율 ${calcBattingMetrics(p.stats, p).fpct.toFixed(3)} · 보살 ${p.stats.ast || 0} · dWAR ${(p.stats.dWar || 0).toFixed(2)}`));

  const POS_AWARD_NAME = {
    P: '투수', SP: '선발투수', RP: '불펜투수',
    C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수',
    SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수',
    UT: '유틸리티'
  };

  // 타자별 실제 시즌 수비 포지션 출장 경기 수(posGames) 기반 자격 맵 사전 계산!
  const batPosEvalMap = new Map();
  const getBatEval = (p) => {
    if (!batPosEvalMap.has(p.id)) {
      batPosEvalMap.set(p.id, evaluateBatterAwardPositions(p, seasonGames));
    }
    return batPosEvalMap.get(p.id);
  };

  const getSinglePosPool = (basePool, pos) => {
    const strict = basePool.filter((p) => getBatEval(p).qualifiesSinglePos(pos, true));
    if (strict.length >= 3) return strict;
    const relaxed = basePool.filter((p) => getBatEval(p).qualifiesSinglePos(pos, false));
    if (relaxed.length > 0) return relaxed;
    // 최후 폴백: 유틸리티가 아닌 해당 포지션 선수
    const nonUtil = basePool.filter((p) => p.pos === pos && !getBatEval(p).isStrictUtility);
    return nonUtil.length ? nonUtil : basePool.filter((p) => p.pos === pos);
  };

  const getIntegratedOFPool = (basePool) => {
    const strict = basePool.filter((p) => getBatEval(p).qualifiesIntegratedOF(true));
    if (strict.length >= 4) return strict;
    const relaxed = basePool.filter((p) => getBatEval(p).qualifiesIntegratedOF(false));
    if (relaxed.length >= 3) return relaxed;
    const nonUtil = basePool.filter((p) => OF_POS_SET.has(p.pos) && !getBatEval(p).isStrictUtility);
    return nonUtil.length >= 3 ? nonUtil : basePool.filter((p) => OF_POS_SET.has(p.pos));
  };

  const getUtilityPool = (basePool, category, style) => {
    const minG = Math.max(25, Math.round(50 * (seasonGames / 144)));
    // 고정 포지션(단일 포지션 또는 통합 외야수) 자격을 이미 충족한 선수는 유틸리티 후보에서 절대 제외!
    const nonFixed = basePool.filter((p) => !isQualifiedForAnyFixedPos(getBatEval(p), category, style));
    // 1순위: 엄격 유틸리티 (최다 포지션 비중 70% 미만 + 고정 포지션 미충족 + 50경기 이상)
    const utilMain = nonFixed.filter((p) => {
      const ev = getBatEval(p);
      return ev.isUtility && ev.totalFieldG >= minG;
    });
    if (utilMain.length >= 3) return utilMain;
    // 2순위: 엄격 유틸리티 (고정 포지션 미충족 전체)
    const utilAny = nonFixed.filter((p) => getBatEval(p).isUtility);
    if (utilAny.length >= 1) return utilAny;
    // 3순위: 고정 포지션 미충족 멀티포지션 선수 전체 (예: 3개 이상 포지션 분산 출장)
    const multiNonFixed = nonFixed.filter((p) => getBatEval(p).entries.length >= 2);
    if (multiNonFixed.length >= 1) return multiNonFixed;
    if (nonFixed.length >= 1) return nonFixed;
    return [];
  };

  // Position awards with clean Korean position names
  const positionAwards = [];
  const pushPosAward = (key, pos, category, type, list, metricFn, extraFn = null) => {
    const cands = list.slice(0, 5).map((p) => toCard(p, metricFn(p), extraFn ? extraFn(p) : null));
    if (cands.length > 0) {
      positionAwards.push({
        key, pos, category, type,
        shortLabel: pos === 'UT' ? '유틸리티' : undefined,
        selected: cands[0],
        nominees: cands
      });
    }
  };

  const warPref = (p) => (p.stats.war || 0) * domPref(p);
  const dWarPref = (p) => (p.stats.dWar || 0) * domPref(p);
  const bWarPref = (p) => (p.stats.bWar || 0) * domPref(p);
  const ofFieldSlots = ['LF', 'CF', 'RF'];
  const utilExtraFn = (p) => {
    const ev = getBatEval(p);
    return { posBreakdown: ev.posBreakdown, posGames: { ...ev.fieldMap } };
  };

  if (awardStyle === 'KBO') {
    // KBO 골든글러브: 포지션별 실출장 기준 + 외야수 통합 3명 + 유틸리티 골든글러브!
    pushPosAward('gg_SP', 'SP', 'GG', '선발투수 골든글러브', [...allPitchers].filter((p) => p.pos === 'SP').sort((a, b) => warPref(b) - warPref(a)), (p) => `WAR ${(p.stats.war || 0).toFixed(1)}`);
    pushPosAward('gg_RP', 'RP', 'GG', '불펜투수 골든글러브', [...(relievers.length ? relievers : allPitchers)].sort((a, b) => relScore(b) - relScore(a)), (p) => `${p.stats.sv}세 ${p.stats.hld}홀`);
    for (const pos of ['C', '1B', '2B', '3B', 'SS']) {
      const pool = getSinglePosPool(allBatters, pos);
      pushPosAward(`gg_${pos}`, pos, 'GG', `${POS_AWARD_NAME[pos]} 골든글러브`, [...pool].sort((a, b) => warPref(b) - warPref(a)), (p) => `WAR ${(p.stats.war || 0).toFixed(1)}`);
    }
    const ggOfSorted = [...getIntegratedOFPool(allBatters)].sort((a, b) => warPref(b) - warPref(a));
    const ggOfNominees = ggOfSorted.slice(0, 8).map((p) => toCard(p, `WAR ${(p.stats.war || 0).toFixed(1)}`));
    for (let i = 0; i < 3; i++) {
      if (ggOfNominees[i]) {
        positionAwards.push({
          key: `gg_OF${i + 1}`,
          pos: 'OF',
          fieldSlot: ofFieldSlots[i],
          category: 'GG',
          type: '외야수 골든글러브',
          shortLabel: `외야수 ${i + 1}`,
          selected: ggOfNominees[i],
          nominees: ggOfNominees
        });
      }
    }
    const ggUtilPool = getUtilityPool(allBatters, 'GG', 'KBO');
    pushPosAward('gg_UT', 'UT', 'GG', '유틸리티 골든글러브', [...ggUtilPool].sort((a, b) => warPref(b) - warPref(a)), (p) => `WAR ${(p.stats.war || 0).toFixed(1)}`, utilExtraFn);

    // KBO 수비상: 규정타석/규정이닝/불펜55이닝 충족 + 실출장 포지션 기준 + 외야수 좌/중/우 분리 + 유틸리티 수비상 + 투수 맨 뒤!
    for (const pos of POSITIONS.BATTERS) {
      const qPos = getSinglePosPool(qualifiedAwardBatters, pos);
      const posPool = qPos.length ? qPos : getSinglePosPool(allBatters, pos);
      pushPosAward(`def_${pos}`, pos, 'DEF', `${POS_AWARD_NAME[pos]} 수비상`, [...posPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'DEF', 'KBO'));
    }
    const defUtilQual = getUtilityPool(qualifiedAwardBatters, 'DEF', 'KBO');
    const defUtilPool = defUtilQual.length >= 2 ? defUtilQual : getUtilityPool(allBatters, 'DEF', 'KBO');
    pushPosAward('def_UT', 'UT', 'DEF', '유틸리티 수비상', [...defUtilPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'DEF', 'KBO'), utilExtraFn);
    const defPitPool = qualifiedAwardPitchers.length ? qualifiedAwardPitchers : allPitchers;
    pushPosAward('def_P', 'P', 'DEF', '투수 수비상', [...defPitPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'DEF', 'KBO'));
  } else {
    // MLB 골드글러브: 규정타석/규정이닝/불펜55이닝 충족 + 실출장 포지션 기준 + 외야수 좌/중/우 분리 + 유틸리티 골드글러브 + 투수 맨 뒤!
    for (const pos of POSITIONS.BATTERS) {
      const qPos = getSinglePosPool(qualifiedAwardBatters, pos);
      const posPool = qPos.length ? qPos : getSinglePosPool(allBatters, pos);
      pushPosAward(`mlb_gg_${pos}`, pos, 'GG', `${POS_AWARD_NAME[pos]} 골드글러브`, [...posPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'GG', 'MLB'));
    }
    const mlbGgUtilQual = getUtilityPool(qualifiedAwardBatters, 'GG', 'MLB');
    const mlbGgUtilPool = mlbGgUtilQual.length >= 2 ? mlbGgUtilQual : getUtilityPool(allBatters, 'GG', 'MLB');
    pushPosAward('mlb_gg_UT', 'UT', 'GG', '유틸리티 골드글러브', [...mlbGgUtilPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'GG', 'MLB'), utilExtraFn);
    const ggPitPool = qualifiedAwardPitchers.length ? qualifiedAwardPitchers : allPitchers;
    pushPosAward('mlb_gg_P', 'P', 'GG', '투수 골드글러브', [...ggPitPool].sort((a, b) => dWarPref(b) - dWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'GG', 'MLB'));

    // MLB 실버슬러거: 실출장 포지션 기준 + 외야수 통합 3명 + 유틸리티 실버슬러거!
    for (const pos of ['C', '1B', '2B', '3B', 'SS']) {
      const pool = getSinglePosPool(allBatters, pos);
      pushPosAward(`mlb_ss_${pos}`, pos, 'SS', `${POS_AWARD_NAME[pos]} 실버슬러거`, [...pool].sort((a, b) => bWarPref(b) - bWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'SS', 'MLB'));
    }
    const ssOfSorted = [...getIntegratedOFPool(allBatters)].sort((a, b) => bWarPref(b) - bWarPref(a));
    const ssOfNominees = ssOfSorted.slice(0, 8).map((p) => toCard(p, formatPositionAwardMetric(p, p.stats, 'SS', 'MLB')));
    for (let i = 0; i < 3; i++) {
      if (ssOfNominees[i]) {
        positionAwards.push({
          key: `mlb_ss_OF${i + 1}`,
          pos: 'OF',
          fieldSlot: ofFieldSlots[i],
          category: 'SS',
          type: '외야수 실버슬러거',
          shortLabel: `외야수 ${i + 1}`,
          selected: ssOfNominees[i],
          nominees: ssOfNominees
        });
      }
    }
    const mlbSsUtilPool = getUtilityPool(allBatters, 'SS', 'MLB');
    pushPosAward('mlb_ss_UT', 'UT', 'SS', '유틸리티 실버슬러거', [...mlbSsUtilPool].sort((a, b) => bWarPref(b) - bWarPref(a)), (p) => formatPositionAwardMetric(p, p.stats, 'SS', 'MLB'), utilExtraFn);
  }

  // Title holders
  const avgKing = [...(qualifiedBatters.length ? qualifiedBatters : allBatters)].sort((a, b) => calcBattingMetrics(b.stats).avg - calcBattingMetrics(a.stats).avg)[0];
  const hrKing = [...allBatters].sort((a, b) => b.stats.hr - a.stats.hr)[0];
  const rbiKing = [...allBatters].sort((a, b) => b.stats.rbi - a.stats.rbi)[0];
  const winKing = [...allPitchers].sort((a, b) => b.stats.w - a.stats.w)[0];
  const eraKing = [...(qualifiedPitchers.length ? qualifiedPitchers : allPitchers)].sort((a, b) => calcPitchingMetrics(a.stats).era - calcPitchingMetrics(b.stats).era)[0];
  const svKing = [...allPitchers].sort((a, b) => b.stats.sv - a.stats.sv)[0];
  const soKing = [...allPitchers].sort((a, b) => b.stats.pso - a.stats.pso)[0];

  const titles = {
    avg: avgKing ? { id: avgKing.id, name: avgKing.name, teamId: avgKing.teamId, val: calcBattingMetrics(avgKing.stats).avg.toFixed(3) } : null,
    hr: hrKing ? { id: hrKing.id, name: hrKing.name, teamId: hrKing.teamId, val: `${hrKing.stats.hr}홈런` } : null,
    rbi: rbiKing ? { id: rbiKing.id, name: rbiKing.name, teamId: rbiKing.teamId, val: `${rbiKing.stats.rbi}타점` } : null,
    w: winKing ? { id: winKing.id, name: winKing.name, teamId: winKing.teamId, val: `${winKing.stats.w}승` } : null,
    era: eraKing ? { id: eraKing.id, name: eraKing.name, teamId: eraKing.teamId, val: calcPitchingMetrics(eraKing.stats).era.toFixed(2) } : null,
    sv: svKing ? { id: svKing.id, name: svKing.name, teamId: svKing.teamId, val: `${svKing.stats.sv}세이브` } : null,
    so: soKing ? { id: soKing.id, name: soKing.name, teamId: soKing.teamId, val: `${soKing.stats.pso}탈삼진` } : null
  };

  const isManual = !!league.settings?.manualAwards;
  if (isManual) {
    for (const pa of positionAwards) {
      pa.autoDefault = pa.selected;
      pa.selected = null; // Must be explicitly picked by user!
    }
  }

  return {
    awardStyle,
    allowMip,
    allowComeback,
    nominees: {
      mvp: mvpCands, roy: royCands, mip: mipCands, comeback: comebackCands, manager: mgrCands,
      loveGG: loveCands, fairPlay: fairCands, choiDongWon: choiCands,
      jangHyoJo: jangCands, reliever: relieverCands, platinum: platCands
    },
    autoDefaults: {
      mvp: mvpCands[0] || null, roy: royCands[0] || null, mip: mipCands[0] || null, comeback: comebackCands[0] || null,
      manager: mgrCands[0] || null, loveGG: loveCands[0] || null, fairPlay: fairCands[0] || null,
      choiDongWon: awardStyle === 'MLB' ? (choiCands[0] || null) : null,
      jangHyoJo: awardStyle === 'MLB' ? (jangCands[0] || null) : null,
      reliever: awardStyle === 'MLB' ? (relieverCands[0] || null) : null,
      platinum: awardStyle === 'MLB' ? (platCands[0] || null) : null
    },
    selected: isManual ? {
      mvp: null, roy: null, mip: null, comeback: null, manager: null, loveGG: null, fairPlay: null,
      choiDongWon: null, jangHyoJo: null, reliever: null, platinum: null
    } : {
      mvp: mvpCands[0] || null, roy: royCands[0] || null, mip: mipCands[0] || null, comeback: comebackCands[0] || null,
      manager: mgrCands[0] || null, loveGG: loveCands[0] || null, fairPlay: fairCands[0] || null,
      choiDongWon: awardStyle === 'MLB' ? (choiCands[0] || null) : null,
      jangHyoJo: awardStyle === 'MLB' ? (jangCands[0] || null) : null,
      reliever: awardStyle === 'MLB' ? (relieverCands[0] || null) : null,
      platinum: awardStyle === 'MLB' ? (platCands[0] || null) : null
    },
    positionAwards,
    titles,
    psMvp: league.lastPostseason?.psMvp || null,
    ksMvp: league.lastPostseason?.ksMvp || null,
    committed: false
  };
}

export function commitAwardsToPlayers(league, awardsObj) {
  if (!awardsObj || awardsObj.committed) return;
  const year = league.year;
  const addAward = (entry, label) => {
    if (!entry) return;
    const p = league.getPlayer(entry.id);
    const badge = `${year} ${label}`;
    if (p) {
      p.awards = p.awards || [];
      if (!p.awards.includes(badge)) p.awards.push(badge);
    }
  };
  const sel = awardsObj.selected;
  addAward(sel.mvp, '정규시즌 MVP');
  addAward(sel.roy, '신인왕');
  addAward(sel.mip, '올해의 기량발전상');
  addAward(sel.comeback, '올해의 재기상');
  addAward(sel.loveGG, '사랑의 골든글러브');
  addAward(sel.fairPlay, '페어플레이상');
  if (sel.manager) {
    const m = (league.managers || []).find((x) => x.id === sel.manager.id)
      || (league.retiredManagers || []).find((x) => x.id === sel.manager.id);
    const mBadge = `${year} 올해의 감독상`;
    if (m) {
      m.awards = m.awards || [];
      if (!m.awards.includes(mBadge)) m.awards.push(mBadge);
    }
  }
  if (awardsObj.awardStyle === 'MLB') {
    addAward(sel.choiDongWon, '최동원상');
    addAward(sel.jangHyoJo, '장효조상');
    addAward(sel.reliever, '올해의 구원투수상');
    addAward(sel.platinum, '플래티넘 글러브');
  }
  for (const pa of awardsObj.positionAwards || []) {
    addAward(pa.selected || pa, pa.type);
  }
  awardsObj.committed = true;
}

// 기존 세이브의 과거 시즌 시상식 소급 감사 + 공석 유틸리티 상 자동 선정 및 포지션 불일치 수상자 보정!
export function auditAndBackfillHistoricalUtilityAwards(league) {
  const report = { replaced: [], backfilled: [] };
  if (!league || !Array.isArray(league.leagueHistory) || league.leagueHistory.length === 0) {
    if (league) {
      league.awardUtilityMigrationVersion = 3;
      league.utilityMigrationReport = report;
    }
    return report;
  }

  const allPlayerMap = new Map();
  for (const pool of [league.players || [], league.careerArchive || [], league.hof || [], league.retiredPlayers || []]) {
    for (const p of pool) {
      if (p?.id && !allPlayerMap.has(p.id)) allPlayerMap.set(p.id, p);
    }
  }
  const allPlayers = [...allPlayerMap.values()];
  const seasonGames = league.seasonGames || 144;

  const removeAwardBadge = (pid, badge) => {
    const p = allPlayerMap.get(pid);
    if (!p || !Array.isArray(p.awards)) return;
    p.awards = p.awards.filter((a) => a !== badge);
  };
  const addAwardBadge = (pid, badge) => {
    const p = allPlayerMap.get(pid);
    if (!p) return;
    p.awards = p.awards || [];
    if (!p.awards.includes(badge)) p.awards.push(badge);
  };

  // 레거시(v71 이전) 시즌에 posGames가 비어있는 경우, 선수의 누적 posGamesPlayed 또는 부포지션 이력으로 자연스럽게 추정
  const inferLegacySeasonRow = (p, row) => {
    if (row.posGames && Object.keys(row.posGames).length > 0) return row;
    const g = Number(row.g || 0);
    const dhG = Number(row.dhG || 0);
    const fieldG = Math.max(0, g - dhG);
    if (fieldG <= 0) return row;

    // 최근 누적 posGamesPlayed에 2개 이상 포지션 비율이 실제로 기록되어 있으면 해당 비율 반영
    const acc = p.posGamesPlayed || {};
    const accEntries = FIELD_POS_LIST
      .map((pos) => [pos, Number(acc[pos] || 0)])
      .filter(([, n]) => n > 0);
    const accSum = accEntries.reduce((s, [, n]) => s + n, 0);
    if (accEntries.length >= 2 && accSum >= 20) {
      const scaled = {};
      let rem = fieldG;
      accEntries.sort((a, b) => b[1] - a[1]);
      for (let i = 0; i < accEntries.length; i++) {
        const [pos, n] = accEntries[i];
        const share = i === accEntries.length - 1 ? rem : Math.max(1, Math.round((n / accSum) * fieldG));
        const val = Math.min(rem, share);
        if (val > 0) {
          scaled[pos] = val;
          rem -= val;
        }
      }
      if (Object.keys(scaled).length >= 2) {
        row.posGames = scaled;
        return row;
      }
    }
    return row;
  };

  const histChrono = [...league.leagueHistory].sort((a, b) => (a.year || 0) - (b.year || 0));

  for (const hist of histChrono) {
    const yr = hist.year;
    if (!yr) continue;
    hist.positionAwards = hist.positionAwards || [];
    const style = hist.awardStyle
      || (hist.positionAwards.some((pa) => pa.key?.startsWith('mlb_')) || hist.choiDongWon || hist.jangHyoJo ? 'MLB' : 'KBO');

    // 해당 시즌(yr) 출전한 모든 KBO 타자 수집
    const yearBatters = [];
    for (const p of allPlayers) {
      if (isPitcher(p.pos)) continue;
      const row = (p.history || []).find((h) => h && !h.isOverseas && Number(h.year) === Number(yr));
      if (!row || (row.pa || 0) < 60) continue;
      inferLegacySeasonRow(p, row);
      const ev = evaluateBatterAwardPositions(p, seasonGames, row);
      yearBatters.push({ p, row, ev });
    }
    if (yearBatters.length === 0) continue;

    const byId = new Map(yearBatters.map((x) => [x.p.id, x]));
    const scoreEntry = (x, category) => {
      const dom = (x.p.isForeign || x.p.isAsiaQuarter) ? 0.94 : 1.0;
      if (category === 'DEF' || (style === 'MLB' && category === 'GG')) return Number(x.row.dWar || 0) * dom;
      if (category === 'SS') return Number(x.row.bWar ?? x.row.war ?? 0) * dom;
      return Number(x.row.war || 0) * dom;
    };
    const metricOf = (x, category) => formatPositionAwardMetric(x.p, x.row, category, style);

    // 1) 기존 단일 포지션/외야 수상자 중 유틸리티(출장 비율 70% 미만) 또는 포지션 불일치 수상자 감사 & 교체
    const usedOFByCat = new Map();
    for (const pa of hist.positionAwards) {
      if (pa.pos === 'OF' && pa.selected?.id) {
        if (!usedOFByCat.has(pa.category)) usedOFByCat.set(pa.category, new Set());
        usedOFByCat.get(pa.category).add(pa.selected.id);
      }
    }

    for (const pa of hist.positionAwards) {
      if (!pa || !pa.selected?.id) continue;
      if (!FIELD_POS_LIST.includes(pa.pos) && pa.pos !== 'OF') continue;
      const curInfo = byId.get(pa.selected.id);
      if (!curInfo) continue;

      const isEligible = pa.pos === 'OF'
        ? curInfo.ev.qualifiesIntegratedOF(false)
        : curInfo.ev.qualifiesSinglePos(pa.pos, false);

      if (!isEligible) {
        const cat = pa.category || (pa.key?.startsWith('mlb_ss_') ? 'SS' : pa.key?.startsWith('def_') ? 'DEF' : 'GG');
        const ofUsed = usedOFByCat.get(cat) || new Set();
        const eligPool = yearBatters
          .filter((x) => {
            if (pa.pos === 'OF') return x.ev.qualifiesIntegratedOF(false) && !ofUsed.has(x.p.id);
            return x.ev.qualifiesSinglePos(pa.pos, false);
          })
          .sort((a, b) => scoreEntry(b, cat) - scoreEntry(a, cat));
        const repl = eligPool[0];
        if (repl && repl.p.id !== pa.selected.id) {
          const oldName = pa.selected.name;
          const oldId = pa.selected.id;
          const badge = `${yr} ${pa.type}`;
          removeAwardBadge(oldId, badge);
          addAwardBadge(repl.p.id, badge);
          if (pa.pos === 'OF') {
            ofUsed.delete(oldId);
            ofUsed.add(repl.p.id);
            usedOFByCat.set(cat, ofUsed);
          }
          pa.selected = {
            id: repl.p.id,
            name: repl.p.name,
            teamId: repl.row.teamId || repl.p.primaryTeamId || repl.p.teamId || null,
            pos: repl.p.pos,
            war: Number(repl.row.war || 0),
            metric: metricOf(repl, cat)
          };
          report.replaced.push({
            year: yr,
            type: pa.type,
            oldName,
            oldPosBreakdown: curInfo.ev.posBreakdown || curInfo.p.pos,
            newName: repl.p.name,
            newPos: repl.p.pos
          });
        }
      }
    }

    // 2) 과거 시즌 공석 유틸리티 상 자동 보충 (KBO: 유틸리티 골든글러브 + 유틸리티 수비상 / MLB: 유틸리티 골드글러브 + 유틸리티 실버슬러거)
    const utilDefs = style === 'MLB'
      ? [
          { key: 'mlb_gg_UT', category: 'GG', type: '유틸리티 골드글러브' },
          { key: 'mlb_ss_UT', category: 'SS', type: '유틸리티 실버슬러거' }
        ]
      : [
          { key: 'gg_UT', category: 'GG', type: '유틸리티 골든글러브' },
          { key: 'def_UT', category: 'DEF', type: '유틸리티 수비상' }
        ];

    for (const uDef of utilDefs) {
      if (hist.positionAwards.some((pa) => pa.key === uDef.key || (pa.pos === 'UT' && pa.category === uDef.category))) continue;
      const singleWinnersInCat = new Set(
        hist.positionAwards
          .filter((pa) => pa.category === uDef.category && pa.pos !== 'UT' && pa.selected?.id)
          .map((pa) => pa.selected.id)
      );

      const nonFixedBatters = yearBatters.filter((x) => !isQualifiedForAnyFixedPos(x.ev, uDef.category, style));
      let uPool = nonFixedBatters.filter((x) => x.ev.isUtility);
      if (uPool.length === 0) uPool = nonFixedBatters.filter((x) => x.ev.entries.length >= 2);
      if (uPool.length === 0) uPool = nonFixedBatters;
      if (uPool.length === 0) {
        // 레거시 시즌(포지션별 출장기록 미보존): 부포지션 보유 타자 중 해당 카테고리 단일포지션 미수상 최상위 선수 선정
        const secNoDup = yearBatters.filter((x) => (x.p.secondaryPositions || []).length > 0 && !singleWinnersInCat.has(x.p.id));
        uPool = secNoDup.length ? secNoDup : yearBatters.filter((x) => (x.p.secondaryPositions || []).length > 0);
      }
      if (uPool.length === 0) continue;

      uPool.sort((a, b) => scoreEntry(b, uDef.category) - scoreEntry(a, uDef.category));
      const pick = uPool[0];
      // 레거시 부포지션 추론 수상자의 경우 최소한 주/부포지션 출장 분포 표기를 보기 좋게 기록
      let breakdown = pick.ev.posBreakdown;
      if (pick.ev.entries.length < 2 && (pick.p.secondaryPositions || []).length > 0) {
        const totG = Math.max(20, Number(pick.row.g || 90));
        const p1G = Math.round(totG * 0.62);
        const p2G = Math.max(10, totG - p1G);
        const secPos = pick.p.secondaryPositions[0];
        pick.row.posGames = { [pick.p.pos]: p1G, [secPos]: p2G };
        breakdown = `${pick.p.pos} ${p1G}경기 · ${secPos} ${p2G}경기`;
      }
      const card = {
        id: pick.p.id,
        name: pick.p.name,
        teamId: pick.row.teamId || pick.p.primaryTeamId || pick.p.teamId || null,
        pos: pick.p.pos,
        war: Number(pick.row.war || 0),
        metric: metricOf(pick, uDef.category),
        posBreakdown: breakdown
      };
      hist.positionAwards.push({
        key: uDef.key,
        pos: 'UT',
        fieldSlot: null,
        shortLabel: '유틸리티',
        category: uDef.category,
        type: uDef.type,
        selected: card
      });
      addAwardBadge(pick.p.id, `${yr} ${uDef.type}`);
      report.backfilled.push({
        year: yr,
        type: uDef.type,
        playerName: pick.p.name,
        posBreakdown: breakdown
      });
    }

    // 3) 기존 유틸리티 수상자 중 고정 포지션 자격 충족 선수(단일 포지션 70%+ 또는 통합 외야수 70%+)가 잘못 뽑힌 경우 교정!
    for (const pa of hist.positionAwards) {
      if (!pa || pa.pos !== 'UT' || !pa.selected?.id) continue;
      const curInfo = byId.get(pa.selected.id);
      if (!curInfo) continue;
      const cat = pa.category || (pa.key?.startsWith('mlb_ss_') ? 'SS' : pa.key?.startsWith('def_') ? 'DEF' : 'GG');
      if (isQualifiedForAnyFixedPos(curInfo.ev, cat, style)) {
        const nonFixed = yearBatters.filter((x) => !isQualifiedForAnyFixedPos(x.ev, cat, style));
        let uPool = nonFixed.filter((x) => x.ev.isUtility);
        if (uPool.length === 0) uPool = nonFixed.filter((x) => x.ev.entries.length >= 2);
        if (uPool.length === 0) uPool = nonFixed;
        if (uPool.length > 0) {
          uPool.sort((a, b) => scoreEntry(b, cat) - scoreEntry(a, cat));
          const repl = uPool[0];
          if (repl && repl.p.id !== pa.selected.id) {
            const oldName = pa.selected.name;
            const badge = `${yr} ${pa.type}`;
            removeAwardBadge(pa.selected.id, badge);
            addAwardBadge(repl.p.id, badge);
            pa.selected = {
              id: repl.p.id,
              name: repl.p.name,
              teamId: repl.row.teamId || repl.p.primaryTeamId || repl.p.teamId || null,
              pos: repl.p.pos,
              war: Number(repl.row.war || 0),
              metric: metricOf(repl, cat),
              posBreakdown: repl.ev.posBreakdown
            };
            report.replaced.push({
              year: yr,
              type: pa.type,
              oldName,
              oldPosBreakdown: curInfo.ev.posBreakdown || curInfo.p.pos,
              newName: repl.p.name,
              newPos: repl.p.pos
            });
          }
        }
      }
    }

    // 4) 과거 시즌 모든 포지션 시상 지표 통일 (골드글러브/수비상: 수비율·보살·dWAR / 실버슬러거: 타율·홈런·OPS)
    for (const pa of hist.positionAwards) {
      if (!pa || !pa.selected?.id) continue;
      const cat = pa.category || (pa.key?.startsWith('mlb_ss_') ? 'SS' : pa.key?.startsWith('def_') ? 'DEF' : 'GG');
      if (cat === 'DEF' || (style === 'MLB' && cat === 'GG') || cat === 'SS') {
        const pObj = allPlayerMap.get(pa.selected.id);
        const sRow = pObj ? (pObj.history || []).find((h) => h && !h.isOverseas && Number(h.year) === Number(yr)) : null;
        if (pObj && sRow) {
          pa.selected.metric = formatPositionAwardMetric(pObj, sRow, cat, style);
        }
      }
    }
  }

  // 진행 중 오프시즌 시상식(AWARDS 단계, 미확정)에 머물러 있는 세이브도 최신 포지션·유틸리티 자격으로 후보 재산정!
  if (league.offseason?.awards && !league.offseason.awards.committed && league.offseason.awards.positionAwards) {
    const freshAw = buildAwardNominees(league);
    const freshByKey = new Map((freshAw.positionAwards || []).map((pa) => [pa.key, pa]));
    for (const pa of league.offseason.awards.positionAwards) {
      const f = freshByKey.get(pa.key);
      if (f) {
        pa.nominees = f.nominees;
        pa.autoDefault = f.autoDefault || f.nominees?.[0] || null;
        if (!league.settings?.manualAwards && pa.selected) {
          pa.selected = f.selected || f.nominees?.[0] || null;
        }
      }
    }
  }

  league.awardUtilityMigrationVersion = 3;
  league.utilityMigrationReport = report;
  if (report.replaced.length > 0 || report.backfilled.length > 0) {
    const bfTxt = report.backfilled.length > 0 ? `과거 시즌 유틸리티 상 ${report.backfilled.length}건 소급 선정` : '';
    const repTxt = report.replaced.length > 0
      ? `포지션 불일치 ${report.replaced.length}건 교정(${report.replaced.map((r) => `${r.year} ${r.type}: ${r.oldName}→${r.newName}`).join(', ')})`
      : '';
    league.addNews(`[역대 시상 정비] ${[bfTxt, repTxt].filter(Boolean).join(' · ')}`, 'accent');
  }
  return report;
}

// 기존 세이브의 과거 시즌 올해의 기량발전상(MIP) 자동 소급 선정 (올해의 재기상과 동일한 6년차부터 · 외국인/아쿼/신인왕 자격 제외 · 순수 성적 돌파!)
export function backfillHistoricalMipAwards(league) {
  if (!league) return [];
  const startYr = Number(league.startYear || 2026);
  const allPlayerMap = new Map();
  for (const pool of [
    league.players || [],
    league.careerArchive || [],
    league.retiredPlayers || [],
    league.overseasKoreans || [],
    league.overseasForeigners || [],
    league.hof || []
  ]) {
    for (const p of pool) {
      if (p?.id && !allPlayerMap.has(p.id)) allPlayerMap.set(p.id, p);
    }
  }
  const allPlayers = [...allPlayerMap.values()];

  // v87 -> v88 마이그레이션: 6년차 미만 시즌이나 구명칭('기량발전상')/외국인 기록이 있으면 깔끔하게 정리 후 재선정
  if ((league.mipAwardVersion || 0) < 2) {
    for (const p of allPlayers) {
      if (!Array.isArray(p.awards)) continue;
      p.awards = p.awards.filter((a) => !/^\d{4}\s+(올해의\s+)?기량발전상$/.test(String(a)));
    }
    for (const hist of league.leagueHistory || []) {
      if (hist && hist.mip) hist.mip = null;
    }
    league.mipAwardVersion = 2;
  }

  const backfilled = [];

  for (const hist of league.leagueHistory || []) {
    const yr = Number(hist?.year || 0);
    if (!yr || (yr - startYr) < 5) {
      if (hist) hist.mip = null;
      continue; // 올해의 재기상과 동일하게 6년차(5시즌 경과)부터 신설!
    }
    if (hist.mip) {
      // 기존 '종전 커하 X.X → WAR Y.Y (+Z.Z)' 문구를 간결한 'WAR Y.Y (+Z.Z)'로 정리
      if (typeof hist.mip.metric === 'string' && hist.mip.metric.includes('→')) {
        hist.mip.metric = hist.mip.metric.replace(/^.*→\s*/, '').trim();
      }
      continue;
    }

    const cands = [];
    for (const p of allPlayers) {
      if (!p || p.isForeign || p.isAsiaQuarter || !Array.isArray(p.history) || p.history.length < 2) continue;
      if (hist.roy?.id && hist.roy.id === p.id) continue;
      if (p.history.some((h) => h && h.isOverseas && Number(h.year) >= yr - 5 && Number(h.year) < yr)) continue;
      const kboHist = p.history
        .filter((h) => h && !h.isOverseas)
        .sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
      const curRow = kboHist.find((h) => Number(h.year) === yr);
      if (!curRow) continue;
      const priorKbo = kboHist.filter((h) => Number(h.year) < yr);
      if (priorKbo.length < 1) continue;

      // 해당 시즌 시점 기준 신인왕 후보 자격자 완전 제외!
      const priorOuts = priorKbo.reduce((s, h) => s + Number(h.outs || 0), 0);
      const priorPa = priorKbo.reduce((s, h) => s + Number(h.pa || 0), 0);
      if (isRoyEligiblePlayer(p, { outs: priorOuts, pa: priorPa })) continue;

      const playedEnough = isPitcher(p.pos)
        ? (Number(curRow.outs || 0) >= 90 || Number(curRow.pg || 0) >= 25)
        : (Number(curRow.pa || 0) >= 180 || Number(curRow.g || 0) >= 60);
      if (!playedEnough) continue;

      const prevPeakWar = priorKbo.reduce((mx, h) => Math.max(mx, Number(h.war || 0)), 0);
      const prevAvgWar = priorKbo.reduce((s, h) => s + Number(h.war || 0), 0) / priorKbo.length;
      const curWar = Number(curRow.war || 0);
      const peakBreakout = curWar - prevPeakWar;
      const avgBreakout = curWar - prevAvgWar;
      const highPeakPenalty = Math.max(0, prevPeakWar - 2.2) * 0.55;
      const score = peakBreakout * 1.2 + avgBreakout * 0.5 - highPeakPenalty;
      cands.push({ p, curRow, curWar, prevPeakWar, peakBreakout, score });
    }

    const strict = cands.filter((x) => x.curWar >= 1.8 && x.peakBreakout >= 1.2 && x.prevPeakWar <= 3.2);
    const pool = strict.length
      ? strict
      : (cands.filter((x) => x.curWar >= 1.2 && x.peakBreakout >= 0.7).length
        ? cands.filter((x) => x.curWar >= 1.2 && x.peakBreakout >= 0.7)
        : cands.filter((x) => x.peakBreakout > 0));
    if (pool.length === 0) continue;

    pool.sort((a, b) => b.score - a.score);
    const win = pool[0];
    const card = {
      id: win.p.id,
      name: win.p.name,
      teamId: win.curRow.teamId || win.p.primaryTeamId || win.p.teamId || null,
      pos: win.p.pos,
      war: Number(win.curWar || 0),
      metric: `WAR ${win.curWar.toFixed(1)} (${win.peakBreakout >= 0 ? '+' : ''}${win.peakBreakout.toFixed(1)})`
    };
    hist.mip = card;
    win.p.awards = win.p.awards || [];
    const badge = `${yr} 올해의 기량발전상`;
    if (!win.p.awards.includes(badge)) win.p.awards.push(badge);
    backfilled.push({ year: yr, name: win.p.name, metric: card.metric });
  }

  // 진행 중 오프시즌 시상식(AWARDS 단계, 미확정)에 머물러 있는 세이브도 최신 재기상·기량발전상 자격으로 동기화
  if (league.offseason?.awards && !league.offseason.awards.committed) {
    const freshAw = buildAwardNominees(league);
    league.offseason.awards.allowMip = freshAw.allowMip;
    league.offseason.awards.allowComeback = freshAw.allowComeback;
    league.offseason.awards.nominees = league.offseason.awards.nominees || {};
    league.offseason.awards.nominees.mip = freshAw.nominees.mip;
    league.offseason.awards.nominees.comeback = freshAw.nominees.comeback;
    league.offseason.awards.autoDefaults = league.offseason.awards.autoDefaults || {};
    league.offseason.awards.autoDefaults.mip = freshAw.autoDefaults.mip;
    league.offseason.awards.autoDefaults.comeback = freshAw.autoDefaults.comeback;
    league.offseason.awards.selected = league.offseason.awards.selected || {};
    if (!league.settings?.manualAwards) {
      league.offseason.awards.selected.mip = freshAw.selected.mip;
      league.offseason.awards.selected.comeback = freshAw.selected.comeback;
    } else {
      if (!freshAw.allowMip) league.offseason.awards.selected.mip = null;
      else if (league.offseason.awards.selected.mip === undefined) league.offseason.awards.selected.mip = null;
    }
  }

  return backfilled;
}

// --- 2. ARCHIVE SEASON, RETIREMENTS, HOF, RETIRED NUMBERS & TOP 100 ---

export function archiveSeasonAndRetirements(league) {
  const year = league.year;
  const retiredThisYear = [];
  const hofInductees = [];

  for (const p of league.players) {
    capturePeakRatings(p);
    const st = p.stats;
    const played = (st.g > 0 || st.pg > 0);
    const activeContractType = (!p.isForeign && !p.isAsiaQuarter)
      ? (p.contractDeal?.type === 'FA'
        ? 'FA'
        : p.contractDeal?.type === 'PRE_FA'
          ? 'PRE_FA'
          : (p.contractYears || 1) > 1
            ? ((p.preFAExtendedYear || (p.faCount || 0) === 0) ? 'PRE_FA' : 'FA')
            : null)
      : null;

    if (played) {
      mergeStatsInto(p.career, st);
      const tid = p.teamId || st.teamId;
      if (tid) {
        if (!p.teamCareers) p.teamCareers = {};
        if (!p.teamCareers[tid]) p.teamCareers[tid] = createEmptyCareer();
        mergeStatsInto(p.teamCareers[tid], st);
        if (!p.teamsPlayed) p.teamsPlayed = [];
        if (!p.teamsPlayed.includes(tid)) p.teamsPlayed.push(tid);
      }

      const bm = !isPitcher(p.pos) ? calcBattingMetrics(st, p) : null;
      const pm = isPitcher(p.pos) ? calcPitchingMetrics(st, p) : null;
      const vr = isPitcher(p.pos) ? getPitcherVeloRpm(p) : null;

      // Handle mid-season trade multi-team splits ('두팀' expandable!)
      let splits = null;
      let teamDisplay = null;
      if (p.seasonTeamSplits && p.seasonTeamSplits.length > 0) {
        // Compute current team segment = total st minus sum of previous split segments
        const prevSum = createEmptyStats(year, null);
        for (const sp of p.seasonTeamSplits) mergeStatsInto(prevSum, sp.stats);
        const curSeg = createEmptyStats(year, tid);
        for (const k of Object.keys(curSeg)) {
          if (typeof st[k] === 'number' && typeof prevSum[k] === 'number') {
            curSeg[k] = Math.max(0, Number((st[k] - prevSum[k]).toFixed(2)));
          }
        }
        const curPlayed = isPitcher(p.pos) ? curSeg.pg > 0 : curSeg.g > 0;
        const allSegs = [...p.seasonTeamSplits];
        if (curPlayed && tid) {
          allSegs.push({ teamId: tid, teamShort: league.getTeam(tid)?.short || '-', stats: curSeg });
        }
        const uniqTeams = [...new Set(allSegs.map((x) => x.teamId).filter(Boolean))];
        if (uniqTeams.length >= 2) {
          splits = allSegs.map((seg) => {
            const sbm = !isPitcher(p.pos) ? calcBattingMetrics(seg.stats, p) : null;
            const spm = isPitcher(p.pos) ? calcPitchingMetrics(seg.stats, p) : null;
            return {
              teamId: seg.teamId,
              teamShort: seg.teamShort,
              ...seg.stats,
              avg: sbm ? Number(sbm.avg.toFixed(3)) : 0,
              obp: sbm ? Number(sbm.obp.toFixed(3)) : 0,
              slg: sbm ? Number(sbm.slg.toFixed(3)) : 0,
              ops: sbm ? Number(sbm.ops.toFixed(3)) : 0,
              wrcPlus: sbm ? sbm.wrcPlus : 0,
              fpct: sbm ? Number(sbm.fpct.toFixed(3)) : 1,
              era: spm ? Number(spm.era.toFixed(2)) : 0,
              irsPct: spm ? spm.irsPct : 0
            };
          });
          teamDisplay = uniqTeams.length === 2 ? '두팀' : `${uniqTeams.length}팀`;
        }
        p.seasonTeamSplits = [];
      }

      p.history.push({
        year,
        teamId: tid,
        teamDisplay,
        splits,
        age: p.age,
        ovr: calcOVR(p),
        salary: p.salary,
        contractType: activeContractType,
        g: st.g, dhG: st.dhG || 0, posGames: st.posGames ? { ...st.posGames } : null,
        pa: st.pa, ab: st.ab, h: st.h, d2: st.d2, d3: st.d3, hr: st.hr,
        r: st.r, rbi: st.rbi, sb: st.sb, bb: st.bb, so: st.so,
        avg: bm ? Number(bm.avg.toFixed(3)) : 0,
        obp: bm ? Number(bm.obp.toFixed(3)) : 0,
        slg: bm ? Number(bm.slg.toFixed(3)) : 0,
        ops: bm ? Number(bm.ops.toFixed(3)) : 0,
        wrcPlus: bm ? bm.wrcPlus : 0,
        fpct: bm ? Number(bm.fpct.toFixed(3)) : 1,
        ast: st.ast || 0,
        pg: st.pg, gs: st.gs, outs: st.outs, w: st.w, l: st.l, sv: st.sv, hld: st.hld,
        pso: st.pso, qs: st.qs || 0, qsp: st.qsp || 0, cg: st.cg || 0, sho: st.sho || 0,
        phbp: st.phbp || 0, ph: st.ph || 0, phr: st.phr || 0, wp: st.wp || 0,
        irsPct: pm ? pm.irsPct : 0,
        avgVelo: vr ? vr.avgVelo : 0, maxVelo: vr ? vr.maxVelo : 0,
        avgRpm: vr ? vr.avgRpm : 0, maxRpm: vr ? vr.maxRpm : 0,
        era: pm ? Number(pm.era.toFixed(2)) : 0,
        war: st.war, bWar: st.bWar, dWar: st.dWar
      });
      if (p.history.length > 26) p.history.shift();

      if ((isPitcher(p.pos) && (st.outs >= 90 || st.pg >= 20)) || (!isPitcher(p.pos) && (st.pa >= 200 || st.g >= 60))) {
        p.serviceYears += 1;
      }
      if (p.teamId) {
        p.oneClubYears = (p.oneClubYears || 0) + 1;
      }

      // #9 부포지션 출장이 매우 많으면 주포지션으로 자동 전환!
      if (!isPitcher(p.pos) && p.posGamesPlayed && typeof p.posGamesPlayed === 'object') {
        const curPosGames = p.posGamesPlayed[p.pos] || 0;
        let topPos = p.pos;
        let topGames = curPosGames;
        for (const [fPos, gCnt] of Object.entries(p.posGamesPlayed)) {
          if (fPos === 'DH' || isPitcher(fPos)) continue;
          if (gCnt > topGames) {
            topGames = gCnt;
            topPos = fPos;
          }
        }
        if (topPos !== p.pos && topGames >= 70 && topGames > curPosGames * 1.35) {
          const oldPos = p.pos;
          p.pos = topPos;
          const prevSec = Array.isArray(p.secondaryPositions) ? p.secondaryPositions : [];
          p.secondaryPositions = [oldPos, ...prevSec.filter((x) => x !== topPos && x !== oldPos)].slice(0, 2);
          if (p.teamId === league.userTeamId) {
            league.addNews(`[포지션 변경] ${p.name}, 최다 출장 수비 위치(${topPos})로 주포지션이 변경되었습니다. (기존 ${oldPos}→부포지션)`, 'accent');
          }
        }
        // 최근 시즌 비중을 높이기 위해 누적 출장 기록 완만 감쇠
        for (const k of Object.keys(p.posGamesPlayed)) {
          p.posGamesPlayed[k] = Math.floor((p.posGamesPlayed[k] || 0) * 0.65);
          if (p.posGamesPlayed[k] <= 0) delete p.posGamesPlayed[k];
        }
      }

      league.updateRecordsWithPlayer(p, st);
      checkMilestones(p, league);
    } else if (p.teamId && !p.isForeign && !p.isAsiaQuarter && activeContractType) {
      // FA/비FA 계약 기간 중 해당 연도 1군 출장이 없어도 연봉 계약 이력을 연도별 커리어에 보존!
      p.history = p.history || [];
      if (!p.history.some((h) => Number(h.year) === Number(year) && !h.isOverseas)) {
        p.history.push({
          year,
          teamId: p.teamId,
          age: p.age,
          ovr: calcOVR(p),
          salary: p.salary,
          contractType: activeContractType,
          noAppearance: true,
          g: 0, pg: 0, pa: 0, ab: 0, outs: 0, war: 0
        });
        if (p.history.length > 26) p.history.shift();
      }
    }

    // 무소속 연차 추적 (1~5년 사이 자연 은퇴용)
    if (!p.teamId && !p.retired) {
      p.unemployedYears = (p.unemployedYears || 0) + 1;
      if (!p.unemployedRetireTarget) p.unemployedRetireTarget = league.rng.int(1, 5);
    } else if (p.teamId) {
      p.unemployedYears = 0;
      p.unemployedRetireTarget = null;
    }

    if (p.teamId) {
      // #33 & #34 FA 옵션 금액 발동 조건(출장/수상) 및 +n 옵션 계약 평가!
      if (p.contractOption) {
        const opt = p.contractOption;
        if (opt.bonusSalary > 0) {
          const cond = opt.condition || 'GAMES';
          if (cond === 'GAMES') {
            const metThisYr = isPitcher(p.pos)
              ? (p.pos === 'SP' ? (st.outs || 0) >= 360 : (st.pg || 0) >= 45)
              : (st.g || 0) >= 100;
            if (!metThisYr) opt.fulfilledAllSeasons = false;
          }
          const wonThisYr = (p.awards || []).some((a) => String(a).startsWith(String(year)));
          if (wonThisYr) opt.wonAwardDuringDeal = true;
        }
      }
      p.contractYears = Math.max(0, p.contractYears - 1);
      // 계약 기간 종료 시 옵션 보너스 정산 및 +n 옵션(선수/구단/상호) 발동 처리
      if (p.contractYears === 0 && p.contractOption) {
        const opt = p.contractOption;
        if (opt.bonusSalary > 0) {
          const cond = opt.condition || 'GAMES';
          const earned = cond === 'AWARD' ? !!opt.wonAwardDuringDeal : opt.fulfilledAllSeasons !== false;
          const totalBonus = earned ? opt.bonusSalary * Math.max(1, opt.dealYears || 1) : 0;
          if (earned && totalBonus > 0) {
            const tm = league.getTeam(p.teamId);
            if (tm) tm.budget = Math.max(600000, tm.budget - totalBonus);
            league.addNews(`[옵션 달성] ${tm?.short || ''} ${p.name}, ${cond === 'AWARD' ? '수상' : '출장'} 옵션 달성으로 인센티브 ${(totalBonus / 10000).toFixed(1)}억 원 수령!`, 'gold');
          }
        }
        if ((opt.plusYears || 0) > 0 && !p.isForeign && !p.isAsiaQuarter) {
          const owner = opt.owner || 'PLAYER';
          const optSalary = opt.baseAnnualSalary || p.salary;
          const salBench = league.getSalaryBenchmark();
          const curMarket = estimateFairSalary(p, { isFAMarket: true, benchmark: salBench });
          const playerWantsOptIn = p.age >= 33 || optSalary >= curMarket * 0.90;
          const clubWantsOptIn = curMarket >= optSalary * 0.85 && calcOVR(p) >= 66;
          const tm = league.getTeam(p.teamId);
          if (owner === 'PLAYER') {
            if (playerWantsOptIn) {
              p.contractYears = opt.plusYears;
              p.salary = optSalary;
              league.addNews(`[선수 옵션 실행] ${tm?.short || ''} ${p.name}, +${opt.plusYears}년 선수 옵션 실행 (연 ${(optSalary / 10000).toFixed(1)}억).`, 'accent');
            } else {
              league.addNews(`[선수 옵션 거절] ${tm?.short || ''} ${p.name}, +${opt.plusYears}년 옵션을 거절하고 FA 시장 진출 선택!`, 'warn');
            }
            p.contractOption = null;
          } else if (owner === 'CLUB') {
            if (p.teamId === league.userTeamId) {
              league.offseason.pendingClubOptions = league.offseason.pendingClubOptions || [];
              league.offseason.pendingClubOptions.push({
                playerId: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p),
                plusYears: opt.plusYears, salary: optSalary, owner: 'CLUB', resolved: false
              });
            } else {
              if (clubWantsOptIn) {
                p.contractYears = opt.plusYears;
                p.salary = optSalary;
                league.addNews(`[구단 옵션 실행] ${tm?.short || ''}, ${p.name}의 +${opt.plusYears}년 구단 옵션 실행!`, 'accent');
              } else {
                league.addNews(`[구단 옵션 거절] ${tm?.short || ''}, ${p.name}의 +${opt.plusYears}년 구단 옵션 미실행.`, 'normal');
              }
              p.contractOption = null;
            }
          } else {
            // MUTUAL 옵션: 양측 동의 시 발동
            if (!playerWantsOptIn) {
              league.addNews(`[상호 옵션 불발] ${tm?.short || ''} ${p.name} 측이 +${opt.plusYears}년 상호 옵션을 거절했습니다.`, 'normal');
              p.contractOption = null;
            } else if (p.teamId === league.userTeamId) {
              league.offseason.pendingClubOptions = league.offseason.pendingClubOptions || [];
              league.offseason.pendingClubOptions.push({
                playerId: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p),
                plusYears: opt.plusYears, salary: optSalary, owner: 'MUTUAL', resolved: false
              });
            } else {
              if (clubWantsOptIn) {
                p.contractYears = opt.plusYears;
                p.salary = optSalary;
                league.addNews(`[상호 옵션 실행] ${tm?.short || ''}·${p.name}, +${opt.plusYears}년 상호 옵션 합의!`, 'accent');
              }
              p.contractOption = null;
            }
          }
        } else {
          p.contractOption = null;
        }
      }
    }
  }

  // Update per-team best single-season & all-time lineup/rotation snapshots!
  updateTeamBestLineups(league);

  // Evaluate retirements (은퇴 시 즉시 명전/영결 헌액하지 않고 커리어 아카이브 보존 -> KBO 공백 3년 후 국내·외국인 모두 후보 자격!)
  const stillActive = [];
  const manualHofMode = !!league.settings?.manualHofRetired;
  const pendingHofCandidates = [];
  for (const p of league.players) {
    if (shouldRetire(p, league.rng)) {
      p.retired = true;
      p.retiredYear = year;
      freezeRetiredPeakSnapshot(p);
      const primaryTeamId = getPrimaryTeamId(p);
      p.teamId = null;
      p.stats = createEmptyStats(year, null);
      const kboHist = (p.history || []).filter((h) => !h.isOverseas);
      const lastKboYr = kboHist.length ? Math.max(...kboHist.map((h) => Number(h.year || 0))) : year;
      p.lastKboYear = lastKboYr;
      const kboSeasons = Math.max(kboHist.length, p.serviceYears || 0);
      const kboGames = isPitcher(p.pos) ? (p.career.pg || 0) : (p.career.g || 0);
      const primaryTeamShort = primaryTeamId ? (league.getTeam(primaryTeamId)?.short || '') : '';

      // Archive player's final career into league.careerArchive for Top 100 & 3-year HOF eligibility!
      league.recordCareerArchive(p);

      let careerLine = '';
      if (isPitcher(p.pos)) {
        const pm = calcPitchingMetrics(p.career, p);
        careerLine = `${primaryTeamShort ? `전 ${primaryTeamShort} ` : ''}${POS_KO[p.pos] || p.pos} · KBO ${kboSeasons}시즌 · 통산 ${p.career.w || 0}승${p.career.sv ? ` ${p.career.sv}세` : ''} ERA ${pm.era.toFixed(2)}`;
      } else {
        careerLine = `${primaryTeamShort ? `전 ${primaryTeamShort} ` : ''}${POS_KO[p.pos] || p.pos} · KBO ${kboSeasons}시즌 · 통산 ${(p.career.h || 0).toLocaleString()}안타 ${p.career.hr || 0}홈런`;
      }

      retiredThisYear.push({
        id: p.id, name: p.name, pos: p.pos, age: p.age,
        war: p.career.war, hof: false, teamId: primaryTeamId,
        primaryTeamShort, kboSeasons, kboGames, careerLine,
        isForeign: !!p.isForeign, isAsiaQuarter: !!p.isAsiaQuarter
      });
    } else {
      stillActive.push(p);
    }
  }
  league.players = stillActive;

  // 명예의 전당 · 영구결번 자격 심사: 국내 선수·외국인 선수 모두 KBO 경력 공백 3년 경과 시 후보 자격 부여!
  league.hofEvaluatedIds = league.hofEvaluatedIds || [];
  const evalSet = new Set(league.hofEvaluatedIds);
  const hofSet = new Set((league.hof || []).map((h) => h.id));
  const activeKboIds = new Set(league.players.filter((x) => x.teamId).map((x) => x.id));
  const candPoolMap = new Map();
  for (const src of [
    ...(league.careerArchive || []),
    ...(league.overseasKoreans || []),
    ...(league.overseasForeigners || []),
    ...league.players.filter((x) => !x.teamId)
  ]) {
    if (!src?.id || candPoolMap.has(src.id)) continue;
    candPoolMap.set(src.id, src);
  }
  for (const cand of candPoolMap.values()) {
    if (activeKboIds.has(cand.id) || hofSet.has(cand.id) || evalSet.has(cand.id)) continue;
    const kboHist = (cand.history || []).filter((h) => !h.isOverseas);
    if (kboHist.length === 0) continue;
    const lastKboYr = Math.max(...kboHist.map((h) => Number(h.year || 0)));
    if (!lastKboYr || (year - lastKboYr) < 3) continue;

    const primaryTeamId = cand.primaryTeamId || getPrimaryTeamId(cand);
    const primaryTeamShort = primaryTeamId ? (league.getTeam(primaryTeamId)?.short || '') : '';
    const histPeak = kboHist.reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
    const kboSeasons = kboHist.length;
    const autoHOF = checkHallOfFame(cand);
    const autoRetNum = checkRetiredNumber(cand, primaryTeamId, autoHOF);

    if (!manualHofMode) {
      league.hofEvaluatedIds.push(cand.id);
      evalSet.add(cand.id);
      if (autoHOF) {
        inductPlayerToHOF(league, cand, primaryTeamId, year, kboHist, histPeak, hofInductees);
      }
      if (autoRetNum) {
        retirePlayerNumber(league, cand, primaryTeamId, year);
      }
    } else {
      const war = cand.career?.war || 0;
      const isImp = Boolean(cand.isForeign || cand.isAsiaQuarter);
      const ballotOk = autoHOF || (isImp ? (war >= 14 || kboSeasons >= 4) : (war >= 12 || kboSeasons >= 8));
      if (ballotOk) {
        pendingHofCandidates.push({
          id: cand.id,
          name: cand.name,
          pos: cand.pos,
          age: cand.age,
          debutYear: cand.draftYear || kboHist[0]?.year,
          retiredYear: cand.retiredYear || lastKboYr,
          lastKboYear: lastKboYr,
          primaryTeamId,
          primaryTeamShort,
          seasons: kboSeasons,
          career: { ...(cand.career || {}) },
          awards: [...(cand.awards || [])],
          history: kboHist.map((h) => ({ ...h })),
          peakOvr: Math.max(cand.peakOvr || 0, histPeak, calcOVR(cand)),
          peakPotentialTier: cand.peakPotentialTier || cand.potentialTier || 'A',
          hands: cand.hands || '우투우타',
          isForeign: Boolean(cand.isForeign),
          isAsiaQuarter: Boolean(cand.isAsiaQuarter),
          originCountry: cand.originCountry || '한국',
          ethnicity: cand.ethnicity || null,
          allStarCount: cand.allStarYears?.length || cand.allStarCount || 0,
          allStarYears: [...(cand.allStarYears || [])],
          recommendedHof: autoHOF,
          recommendedRetNum: autoRetNum,
          selectedHof: autoHOF,
          selectedRetNum: autoRetNum
        });
      } else {
        league.hofEvaluatedIds.push(cand.id);
        evalSet.add(cand.id);
      }
    }
  }
  pendingHofCandidates.sort((a, b) => (b.career?.war || 0) - (a.career?.war || 0));
  league.offseason.pendingHofCandidates = pendingHofCandidates;
  league.offseason.hofSelectionCommitted = !manualHofMode || pendingHofCandidates.length === 0;

  // KBO 은퇴 선수 중 소수만 5~10년 뒤 신인 감독 후보로 예약 (KBO 경력이 풍부할수록 확률 상승!)
  league.retiredManagerCandidates = league.retiredManagerCandidates || [];
  for (const r of retiredThisYear) {
    if (r.isForeign || r.isAsiaQuarter) continue;
    const minGames = isPitcher(r.pos) ? 45 : 150;
    if (r.kboSeasons < 4 || r.kboGames < minGames) continue;

    let prob = r.kboSeasons >= 16 ? 0.30
      : r.kboSeasons >= 13 ? 0.22
      : r.kboSeasons >= 10 ? 0.15
      : r.kboSeasons >= 7 ? 0.09
      : 0.04;
    if (r.war >= 50) prob += 0.14;
    else if (r.war >= 30) prob += 0.09;
    else if (r.war >= 15) prob += 0.05;
    if (r.hof) prob += 0.10;
    if (r.pos === 'C') prob += 0.04; // 포수 출신 지도자 보너스
    prob = Math.min(0.45, prob);

    if (league.rng.chance(prob)) {
      const waitYears = league.rng.int(7, 15);
      league.retiredManagerCandidates.push({
        playerId: r.id,
        name: r.name,
        pos: r.pos,
        retireAge: r.age,
        retireYear: year,
        eligibleYear: year + waitYears,
        primaryTeamId: r.teamId,
        primaryTeamShort: r.primaryTeamShort,
        seasons: r.kboSeasons,
        war: Number((r.war || 0).toFixed(1)),
        isHOF: !!r.hof,
        careerLine: r.careerLine
      });
    }
  }

  return { retiredThisYear, hofInductees };
}

function inductPlayerToHOF(league, src, primaryTeamId, year, kboHist, histPeak, hofInductees = null) {
  if (!src || (league.hof || []).some((h) => h.id === src.id)) return null;
  src.hofYear = year;
  const arch = (league.careerArchive || []).find((a) => a.id === src.id);
  if (arch) arch.hofYear = year;
  const hofEntry = {
    id: src.id,
    name: src.name,
    pos: src.pos,
    debutYear: src.debutYear || src.draftYear,
    retiredYear: src.retiredYear || year,
    hofYear: year,
    primaryTeamId,
    career: { ...(src.career || {}) },
    awards: [...(src.awards || [])],
    history: (kboHist || src.history || []).map((h) => ({ ...h })),
    peakOvr: Math.max(src.peakOvr || 0, histPeak || 0),
    peakPotentialTier: src.peakPotentialTier || src.potentialTier || 'A',
    hands: src.hands || '우투우타',
    isForeign: Boolean(src.isForeign),
    isAsiaQuarter: Boolean(src.isAsiaQuarter),
    originCountry: src.originCountry || '한국',
    ethnicity: src.ethnicity || null,
    allStarCount: src.allStarCount ?? src.allStarYears?.length ?? 0,
    allStarYears: [...(src.allStarYears || [])],
    reincarnated: false
  };
  league.hof = league.hof || [];
  league.hof.push(hofEntry);
  if (Array.isArray(hofInductees)) hofInductees.push(hofEntry);
  league.addNews(`[명예의 전당] 전설 ${src.name}(${src.pos}, 통산 WAR ${(src.career?.war || 0).toFixed(1)})이 명예의 전당에 헌액되었습니다!`, 'gold');
  return hofEntry;
}

function retirePlayerNumber(league, src, primaryTeamId, year) {
  if (!src || !primaryTeamId) return null;
  league.retiredNumbers = league.retiredNumbers || [];
  if (league.retiredNumbers.some((r) => r.playerId === src.id && r.teamId === primaryTeamId)) return null;
  const usedNums = new Set(league.retiredNumbers.filter((r) => r.teamId === primaryTeamId).map((r) => r.number));
  let jersey = league.rng.int(1, 69);
  while (usedNums.has(jersey)) jersey = (jersey % 99) + 1;
  const entry = {
    teamId: primaryTeamId,
    number: jersey,
    playerId: src.id,
    name: src.name,
    pos: src.pos,
    years: `${src.debutYear || src.draftYear}~${src.retiredYear || year}`,
    war: Number((src.career?.war || 0).toFixed(1))
  };
  league.retiredNumbers.push(entry);
  league.addNews(`[영구결번] ${league.getTeam(primaryTeamId)?.fullName}, 전설 ${src.name}의 등번호 #${jersey} 영구결번 지정!`, 'gold');
  return entry;
}

export function commitManualHofAndRetired(league) {
  const off = league.offseason;
  if (!off || off.hofSelectionCommitted) return { hofCount: 0, retCount: 0 };
  const cands = off.pendingHofCandidates || [];
  const year = league.year;
  let hofCount = 0;
  let retCount = 0;
  off.hofInductees = off.hofInductees || [];
  league.hofEvaluatedIds = league.hofEvaluatedIds || [];
  for (const c of cands) {
    if (!league.hofEvaluatedIds.includes(c.id)) league.hofEvaluatedIds.push(c.id);
    if (c.selectedHof) {
      const h = inductPlayerToHOF(league, c, c.primaryTeamId, year, c.history, c.peakOvr, off.hofInductees);
      if (h) hofCount += 1;
    }
    if (c.selectedRetNum && c.primaryTeamId) {
      const r = retirePlayerNumber(league, c, c.primaryTeamId, year);
      if (r) retCount += 1;
    }
  }
  off.hofSelectionCommitted = true;
  league.pruneUnrecordedRetiredArchive?.();
  return { hofCount, retCount };
}

function updateTeamBestLineups(league) {
  league.teamBestSeason = league.teamBestSeason || {};
  league.teamBestAllTime = league.teamBestAllTime || {};

  for (const t of league.teams) {
    const tPlayers = league.getTeamPlayers(t.id);
    const batSlots = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const seasonLineup = batSlots.map((pos) => {
      const best = tPlayers.filter((p) => p.pos === pos).sort((a, b) => (b.stats.war || 0) - (a.stats.war || 0))[0];
      return best ? { id: best.id, pos, name: best.name, war: Number((best.stats.war || 0).toFixed(1)), ovr: calcOVR(best) } : null;
    }).filter(Boolean);
    const seasonRot = tPlayers.filter((p) => p.pos === 'SP').sort((a, b) => (b.stats.war || 0) - (a.stats.war || 0)).slice(0, 5)
      .map((p) => ({ id: p.id, pos: 'SP', name: p.name, war: Number((p.stats.war || 0).toFixed(1)), ovr: calcOVR(p) }));

    const teamTotalWar = [...seasonLineup, ...seasonRot].reduce((s, x) => s + x.war, 0);
    if (!league.teamBestSeason[t.id] || teamTotalWar > league.teamBestSeason[t.id].totalWar) {
      league.teamBestSeason[t.id] = {
        year: league.year,
        record: `${t.w}승 ${t.l}패 ${t.d}무`,
        totalWar: Number(teamTotalWar.toFixed(1)),
        lineup: seasonLineup,
        rotation: seasonRot
      };
    }

    // All-time best per position on this club (by team-specific WAR)
    if (!league.teamBestAllTime[t.id]) {
      league.teamBestAllTime[t.id] = { batters: {}, sp: [] };
    }
    const allTime = league.teamBestAllTime[t.id];
    for (const p of tPlayers) {
      const clubWar = p.teamCareers?.[t.id]?.war || p.stats.war || 0;
      if (!isPitcher(p.pos)) {
        const cur = allTime.batters[p.pos];
        if (!cur || clubWar > cur.war) {
          allTime.batters[p.pos] = { id: p.id, pos: p.pos, name: p.name, war: Number(clubWar.toFixed(1)), years: p.history.filter((h) => h.teamId === t.id).length || 1 };
        }
      } else if (p.pos === 'SP') {
        const idx = allTime.sp.findIndex((x) => x.id === p.id);
        const entry = { id: p.id, pos: 'SP', name: p.name, war: Number(clubWar.toFixed(1)), years: p.history.filter((h) => h.teamId === t.id).length || 1 };
        if (idx >= 0) allTime.sp[idx] = entry;
        else allTime.sp.push(entry);
        allTime.sp.sort((a, b) => b.war - a.war);
        if (allTime.sp.length > 5) allTime.sp.length = 5;
      }
    }
  }
}

function getPrimaryTeamId(p) {
  const counts = {};
  for (const h of p.history) {
    if (!h.teamId) continue;
    counts[h.teamId] = (counts[h.teamId] || 0) + 1;
  }
  let best = p.draftTeamId || null;
  let max = -1;
  for (const [tid, cnt] of Object.entries(counts)) {
    if (cnt > max) { max = cnt; best = tid; }
  }
  return best;
}

function checkMilestones() {
  // Easy counting milestones removed — ONLY All-Time League #1 Records are recorded in updateRecordsWithPlayer!
}

// --- 3. GM REVIEW, POSTING SYSTEM & SALARY CAP ---

// 엄격한 래리 버드 룰 자격 검증:
// 1) 외국인/아시아쿼터 제외
// 2) 타 구단에서 단 1시즌이라도 뛴 적 없는 순수 원클럽맨
// 3) 우리 구단의 창단 멤버(타팀 창단멤버 이적 불가!) OR 우리 구단 7년 이상 근속!
export function isLarryBirdEligible(player, teamId) {
  if (!player || !teamId || player.teamId !== teamId) return false;
  if (player.isForeign || player.isAsiaQuarter) return false;
  const playedOther = (player.teamsPlayed || []).some((tid) => tid && tid !== teamId)
    || (player.history || []).some((h) => h.teamId && h.teamId !== teamId);
  if (playedOther) return false;
  if (player.isInauguralMember && player.inauguralTeamId === teamId) return true;
  return (player.oneClubYears || 0) >= LARRY_BIRD_MIN_YEARS;
}

export function calculateTeamCapStatus(league, teamId) {
  const cap = getSalaryCapForYear(league.year, league.startYear);
  const players = league.getTeamPlayers(teamId);
  const lbId = league.larryBirdByTeam?.[teamId] || null;
  let rawPayroll = 0;
  let capPayroll = 0;
  let lbPlayer = null;

  for (const p of players) {
    const effSal = (league.phase === 'OFFSEASON' && p.pendingExtension && p.pendingExtension.startYear <= league.year + 1)
      ? p.pendingExtension.annualSalary
      : (p.salary || 0);
    rawPayroll += effSal;
    // #5 실제 KBO 규정: 외국인 선수(아시아쿼터 포함) 연봉은 샐러리캡 산정에서 제외!
    if (p.isForeign || p.isAsiaQuarter) continue;
    if (lbId && p.id === lbId && isLarryBirdEligible(p, teamId)) {
      capPayroll += Math.round(effSal * 0.5);
      lbPlayer = p;
    } else {
      capPayroll += effSal;
    }
  }
  const overAmount = Math.max(0, capPayroll - cap.ceiling);
  const underFloor = Math.max(0, cap.floor - capPayroll);
  const consecutiveViolations = league.capViolations?.[teamId] || 0;
  return {
    floor: cap.floor,
    ceiling: cap.ceiling,
    rawPayroll,
    capPayroll,
    overAmount,
    underFloor,
    consecutiveViolations,
    larryBirdPlayer: lbPlayer
  };
}

export function applyAnnualSalaryCapPenalties(league) {
  league.capViolations = league.capViolations || {};
  league.draftPickPenalties = {}; // { teamId: dropSpots }
  const summaries = [];

  for (const t of league.teams) {
    const st = calculateTeamCapStatus(league, t.id);
    if (st.overAmount > 0) {
      const count = (league.capViolations[t.id] || 0) + 1;
      league.capViolations[t.id] = count;
      let taxRate = 0.30;
      let pickDrop = 0;
      if (count === 2) taxRate = 0.50;
      else if (count >= 3) { taxRate = 1.00; pickDrop = 9; }

      const fine = Math.round(st.overAmount * taxRate);
      t.budget = Math.max(800000, t.budget - fine);
      if (pickDrop > 0) league.draftPickPenalties[t.id] = pickDrop;

      const msg = `[샐러리캡 ${count}회 연속 위반] ${t.fullName}: 초과분 ${(st.overAmount / 10000).toFixed(1)}억에 대한 제재금 ${(fine / 10000).toFixed(1)}억 납부${pickDrop ? ' + 신인 1R 지명권 9단계 하락!' : ''}`;
      if (t.id === league.userTeamId || count >= 2) league.addNews(msg, 'warn');
      summaries.push({ teamId: t.id, count, fine, pickDrop, overAmount: st.overAmount });
    } else {
      league.capViolations[t.id] = 0;
    }
  }
  return summaries;
}

export function generateGMReviewAndOffers(league) {
  const standings = league.getStandings();
  const userRank = standings.findIndex((t) => t.id === league.userTeamId) + 1;
  const wonTitle = league.lastPostseason?.championId === league.userTeamId;

  let trustDelta = 0;
  let repDelta = 0;
  let reviewMsg = '';

  if (wonTitle) {
    trustDelta = +25; repDelta = +18;
    reviewMsg = '한국시리즈 우승! 구단주와 팬들이 단장님의 탁월한 안목에 열광하고 있습니다.';
  } else if (userRank <= 3) {
    trustDelta = +12; repDelta = +8;
    reviewMsg = `정규시즌 ${userRank}위로 성공적인 시즌을 보냈습니다.`;
  } else if (userRank <= 5) {
    trustDelta = +4; repDelta = +3;
    reviewMsg = `가을야구 진출(${userRank}위)에 성공하며 준수한 평가를 받았습니다.`;
  } else if (userRank <= 8) {
    trustDelta = -6; repDelta = -2;
    reviewMsg = `정규시즌 ${userRank}위. 구단주는 다음 시즌 반등을 기대하고 있습니다.`;
  } else {
    trustDelta = -14; repDelta = -6;
    reviewMsg = `정규시즌 ${userRank}위 부진. 프런트 책임론이 대두되고 있습니다.`;
  }

  // Apply Salary Cap Penalties across league
  const capPenalties = applyAnnualSalaryCapPenalties(league);
  const myCapPen = capPenalties.find((c) => c.teamId === league.userTeamId);
  if (myCapPen) {
    trustDelta -= 6 * myCapPen.count;
    reviewMsg += ` (샐러리캡 ${myCapPen.count}회 위반 제재 적용!)`;
  }

  league.gm.trust = clamp(league.gm.trust + trustDelta, 5, 100);
  league.gm.reputation = clamp(league.gm.reputation + repDelta, 10, 100);
  league.gm.seasonsManaged += 1;
  if (wonTitle) league.gm.championships += 1;

  for (const t of league.teams) {
    const rank = standings.findIndex((s) => s.id === t.id) + 1;
    const perfFactor = 1.06 - (rank - 1) * 0.014;
    t.budget = Math.round(clamp(t.baseBudget * perfFactor, t.baseBudget * 0.85, t.baseBudget * 1.25) / 10000) * 10000;
  }

  // #37 해외 진출 성적 검증 게이트 (타율 1~2할 타자나 부진 투수의 비현실적 해외 진출 완전 차단!)
  const meetsOverseasStatsGate = (player, kboHistRow) => {
    if (!kboHistRow) return false;
    if (isPitcher(player.pos)) {
      const ip = (kboHistRow.outs || 0) / 3;
      const minWork = player.pos === 'RP' ? (kboHistRow.pg || 0) >= 45 : ip >= 110;
      return minWork && (kboHistRow.era || 9) <= 2.95 && (kboHistRow.war || 0) >= 4.8;
    }
    const minPa = (kboHistRow.pa || 0) >= 380;
    const minAvg = player.pos === 'C' ? 0.275 : 0.290;
    const minOps = player.pos === 'C' ? 0.840 : 0.880;
    return minPa && (kboHistRow.avg || 0) >= minAvg && (kboHistRow.ops || 0) >= minOps && (kboHistRow.war || 0) >= 4.8;
  };

  // #13 & #37 해외 포스팅 요청: 진짜 MVP급 성적·오버롤을 모두 충족한 선수만 FA 직전/취득 시점에 요청!
  const postingRequests = [];
  const aiPostingDepartures = [];
  const regMvpId = league.offseason?.awards?.selected?.mvp?.id || null;
  for (const p of league.players) {
    if (!p.teamId || p.isForeign || p.isAsiaQuarter) continue;
    const isPreFaWindow = p.serviceYears === FA_SERVICE_YEARS - 1;
    const isFaWindow = p.serviceYears >= FA_SERVICE_YEARS && p.contractYears <= 0;
    if (!isPreFaWindow && !isFaWindow) continue;

    const ovr = calcOVR(p);
    const kboHist = (p.history || []).filter((h) => !h.isOverseas);
    const lastKbo = kboHist[kboHist.length - 1] || null;
    if (!meetsOverseasStatsGate(p, lastKbo)) continue;
    const prevWar = lastKbo?.war || 0;
    const isRegMvp = regMvpId && p.id === regMvpId;
    const isMvpCaliber = (isRegMvp && ovr >= 80) || (ovr >= 85 && prevWar >= 6.8);
    const reqProb = isRegMvp ? 0.34 : 0.14;
    if (p.age <= 30 && isMvpCaliber && league.rng.chance(reqProb)) {
      const targetLeague = ovr >= 85 ? 'MLB' : league.rng.chance(0.70) ? 'MLB' : 'NPB';
      const postingFee = Math.round((150000 + Math.max(0, ovr - 82) * 32000) / 10000) * 10000;
      if (p.teamId === league.userTeamId) {
        postingRequests.push({
          playerId: p.id, name: p.name, pos: p.pos, age: p.age, ovr,
          targetLeague, postingFee, resolved: false
        });
      } else {
        if (league.rng.chance(0.06)) {
          const fromTid = p.teamId;
          approvePostingTransfer(league, p, targetLeague, postingFee);
          aiPostingDepartures.push({
            playerId: p.id, name: p.name, pos: p.pos, age: p.age, ovr,
            teamId: fromTid, targetLeague, postingFee
          });
        }
      }
    }
  }

  const fired = !league.settings?.noFiring && league.gm.trust <= 12 && userRank >= 9;
  const offers = [];
  const otherTeams = league.rng.shuffle(league.teams.filter((t) => t.id !== league.userTeamId));

  if (fired) {
    reviewMsg = '성적 부진과 신뢰 상실로 단장직에서 해임되었습니다. 아래 구단 중 새 팀을 선택하세요.';
    for (const t of otherTeams.slice(0, 3)) {
      offers.push({
        teamId: t.id, teamName: t.fullName,
        rank: standings.findIndex((s) => s.id === t.id) + 1,
        budget: t.budget, pitch: '침체된 팀 분위기를 쇄신할 경험 있는 단장을 찾고 있습니다.'
      });
    }
  } else if (league.gm.reputation >= 55 && league.rng.chance(0.65)) {
    const count = league.gm.reputation >= 78 ? 2 : 1;
    for (const t of otherTeams.slice(0, count)) {
      const rank = standings.findIndex((s) => s.id === t.id) + 1;
      offers.push({
        teamId: t.id, teamName: t.fullName, rank, budget: t.budget,
        pitch: rank >= 7 ? `리빌딩을 이끌어줄 단장님을 모십니다.` : `우승 왕조를 완성할 단장님을 영입하고자 합니다.`
      });
    }
  }

  return { userRank, wonTitle, trustDelta, repDelta, reviewMsg, fired, offers, postingRequests, aiPostingDepartures, capPenalties };
}

export function approvePostingTransfer(league, player, targetLeague, postingFee) {
  const team = league.getTeam(player.teamId);
  if (team) team.budget += postingFee;
  player.prevTeamId = player.teamId;
  player.prevSalary = player.salary;
  player.originKboTeamId = player.teamId;
  player.leftVia = 'POSTING';
  player.postedFromKboYear = league.year;
  player.teamId = null;
  player.stats = createEmptyStats(league.year, null);
  player.isOverseasKorean = true;
  player.originLeague = targetLeague;
  // 해외 리그 진출 시 해당 리그 수준(MLB/NPB)에 맞는 새 연봉·계약 기간 적용 (샐러리캡 연간 상승률 연동!)
  player.salary = estimateOverseasSalary(targetLeague, calcOVR(player), player.age, league.rng, league.year, league.startYear || 2026);
  player.contractYears = targetLeague === 'MLB' ? league.rng.int(4, 6) : league.rng.int(2, 4);
  player.contractDeal = null;
  player.pendingExtension = null;
  player.contractOption = null;
  league.players = league.players.filter((x) => x.id !== player.id);
  league.overseasKoreans = league.overseasKoreans || [];
  league.overseasKoreans.push(player);
  league.addNews(
    `[포스팅 해외 진출] ${team?.short || ''} ${player.name}(${player.pos}), 구단 승인으로 ${targetLeague} 진출! (포스팅 이적료 ${(postingFee / 10000).toFixed(0)}억 원 획득)`,
    'gold'
  );
}

// --- 4. MANAGER MARKET, FOREIGN + ASIA QUARTER SCOUTING ---

export function prepareManagerMarket(league) {
  league.retiredManagers = league.retiredManagers || [];
  const remainingManagers = [];
  for (const m of league.managers) {
    m.age += 1;
    if (m.teamId) m.contractYears = Math.max(0, m.contractYears - 1);

    // #13 감독 65~80세 은퇴 시스템 (80세 확정 은퇴, 65~79세 확률적 은퇴 -> 우리 구단 포함 새 감독 선임 필요!)
    let retires = false;
    if (m.age >= 80) retires = true;
    else if (m.age >= 75) retires = league.rng.chance(0.45);
    else if (m.age >= 70) retires = league.rng.chance(0.24);
    else if (m.age >= 65) retires = league.rng.chance(0.10);

    if (retires) {
      const t = m.teamId ? league.getTeam(m.teamId) : null;
      if (t) {
        league.addNews(
          `[감독 은퇴] ${t.fullName} ${m.name} 감독(${m.age}세)이 현장에서 은퇴했습니다. 새 감독 선임이 필요합니다.`,
          t.id === league.userTeamId ? 'warn' : 'accent'
        );
      }
      m.teamId = null;
      m.retiredYear = league.year;
      league.retiredManagers.push(m);
    } else {
      remainingManagers.push(m);
    }
  }
  league.managers = remainingManagers;

  // 은퇴 후 5~10년이 지난 KBO 선수 출신 신인 감독 코칭 시장 합류!
  league.retiredManagerCandidates = league.retiredManagerCandidates || [];
  const nextPendingCandidates = [];
  for (const cand of league.retiredManagerCandidates) {
    if (cand.eligibleYear <= league.year) {
      const alreadyExists = league.managers.some((m) => m.formerPlayerId === cand.playerId || m.name === cand.name);
      if (!alreadyExists) {
        const rookieMgr = createManagerFromRetiredPlayer({
          rng: league.rng,
          id: league.nextId('M'),
          candidate: cand,
          currentYear: league.year
        });
        league.managers.push(rookieMgr);
        const waitYr = Math.max(7, league.year - (cand.retireYear || league.year - 9));
        league.addNews(
          `[신인 감독 데뷔] ${cand.primaryTeamShort ? `전 ${cand.primaryTeamShort} ` : ''}${POS_KO[cand.pos] || cand.pos} ${cand.name}, 은퇴 ${waitYr}년 만에 신인 감독으로 시장에 합류했습니다!`,
          'gold'
        );
      }
    } else {
      nextPendingCandidates.push(cand);
    }
  }
  league.retiredManagerCandidates = nextPendingCandidates;

  while (league.managers.filter((m) => !m.teamId).length < 14) {
    const tierRoll = league.rng.next();
    const tier = tierRoll < 0.18 ? 'ELITE' : tierRoll < 0.55 ? 'GOOD' : 'NORMAL';
    league.managers.push(createManager({ rng: league.rng, id: league.nextId('M'), teamId: null, tier }));
  }

  const standings = league.getStandings();
  for (const t of league.teams) {
    if (t.id === league.userTeamId) continue;
    const mgr = league.getTeamManager(t.id);
    const rank = standings.findIndex((s) => s.id === t.id) + 1;
    const shouldReplace = !mgr || mgr.contractYears <= 0 || (rank >= 9 && league.rng.chance(0.65));
    if (shouldReplace) {
      if (mgr) mgr.teamId = null;
      const pool = league.managers.filter((m) => !m.teamId).sort((a, b) => (b.tactics + b.dev + b.bullpen) - (a.tactics + a.dev + a.bullpen));
      const pick = pool[league.rng.int(0, Math.min(3, pool.length - 1))];
      if (pick) {
        pick.teamId = t.id;
        pick.contractYears = league.rng.int(2, 3);
      }
    }
  }
}

export function generateForeignScoutPool(league) {
  const used = league.getUsedNameSet();
  const avgOvr = league.getLeagueAvgOvr ? league.getLeagueAvgOvr() : 66;
  const salBench = league.getSalaryBenchmark ? league.getSalaryBenchmark() : null;
  const eraBonus = clamp(Math.round((avgOvr - 64) * 0.55), 0, 12);
  const foreignPool = [];
  // 총 5명 (선발 3명 + 야수 2명) — 나이 20대 주류 + 가끔 30대 + 아주 가끔 30후반, 오버롤·연봉 리그 수준 연동!
  for (let i = 0; i < 3; i++) {
    foreignPool.push(createPlayer({
      rng: league.rng, id: league.nextId('P'), pos: 'SP',
      age: pickForeignAge(league.rng), tier: 'FOREIGN', year: league.year, teamId: null, isForeign: true,
      usedNames: used, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
    }));
  }
  const fBatPos = ['1B', '3B', 'LF', 'CF', 'RF'];
  for (let i = 0; i < 2; i++) {
    foreignPool.push(createPlayer({
      rng: league.rng, id: league.nextId('P'), pos: league.rng.pick(fBatPos),
      age: pickForeignAge(league.rng), tier: 'FOREIGN', year: league.year, teamId: null, isForeign: true,
      usedNames: used, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
    }));
  }
  return foreignPool;
}

export function generateAsiaQuarterPool(league) {
  const used = league.getUsedNameSet();
  const avgOvr = league.getLeagueAvgOvr ? league.getLeagueAvgOvr() : 66;
  const salBench = league.getSalaryBenchmark ? league.getSalaryBenchmark() : null;
  const eraBonus = clamp(Math.round((avgOvr - 64) * 0.55), 0, 12);
  const pool = [];
  // 총 5명
  const positions = ['SP', 'RP', '2B', 'SS', 'CF'];
  for (let i = 0; i < 5; i++) {
    pool.push(createPlayer({
      rng: league.rng, id: league.nextId('AQ'), pos: positions[i],
      age: pickForeignAge(league.rng), tier: 'ASIA', year: league.year, teamId: null, isAsiaQuarter: true,
      usedNames: used, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
    }));
  }
  return pool;
}

// #24 실제 KBO FA 등급 규정 (최근 3년 평균 연봉 순위 + 만 35세 이상 신규 C등급 + 재자격 최대 B등급 + 3회 이상 C등급)
export function getRecent3YrAvgSalary(player) {
  const kboHist = (player.history || []).filter((h) => !h.isOverseas && (h.salary || 0) > 0);
  const recent = kboHist.slice(-3).map((h) => Number(h.salary || 0));
  if (recent.length === 0) return Number(player.salary || 3000);
  return Math.round(recent.reduce((s, v) => s + v, 0) / recent.length);
}

export function computeKBOFAGrade(teamRank, leagueRank, evalAge, evalFaCount, prevFaGrade = null) {
  // 1) 3회차 이상 FA -> 무조건 C등급
  if (evalFaCount >= 3) {
    return { grade: 'C', reason: `${evalFaCount}회차 FA · C등급` };
  }
  // 2) 2회차 재자격 FA: 직전 FA가 A/B등급이면 B등급, 직전 C등급이면 C등급 (A등급 해당 없음)
  if (evalFaCount === 2) {
    if (prevFaGrade === 'C') {
      return { grade: 'C', reason: '재자격 FA · 직전 C등급' };
    }
    if (prevFaGrade === 'A' || prevFaGrade === 'B') {
      return { grade: 'B', reason: `재자격 FA · 직전 ${prevFaGrade}등급` };
    }
    // 구 세이브(prevFaGrade 미기록) 폴백
    if (teamRank <= 10 && leagueRank <= 60) {
      return { grade: 'B', reason: `재자격 FA · 팀 ${teamRank}위 · 전체 ${leagueRank}위` };
    }
    return { grade: 'C', reason: `재자격 FA · 팀 ${teamRank}위 · 전체 ${leagueRank}위` };
  }
  // 3) 신규 FA(1회차): A등급 = 구단 내 1~3위 AND 리그 전체 1~30위 (두 조건 모두 충족)
  if (teamRank <= 3 && leagueRank <= 30) {
    return { grade: 'A', reason: `3년평균연봉 팀 ${teamRank}위 · 전체 ${leagueRank}위` };
  }
  // 4) 신규 FA(1회차): B등급 = 구단 내 1~10위 AND 리그 전체 1~60위 (A등급 미충족 시)
  if (teamRank <= 10 && leagueRank <= 60) {
    return { grade: 'B', reason: `3년평균연봉 팀 ${teamRank}위 · 전체 ${leagueRank}위` };
  }
  // 5) C등급: 구단 내 11위 이하 OR 리그 전체 61위 이하
  return { grade: 'C', reason: `3년평균연봉 팀 ${teamRank}위 · 전체 ${leagueRank}위` };
}

export function prepareRosterAndForeignPhase(league) {
  // 지난 시즌 중 체결된 비FA 사전 다년계약(다음 시즌 시작 조건)을 새 시즌 연봉·계약기간에 정식 적용! (FA 공시·자동연장보다 먼저 처리)
  for (const p of league.players || []) {
    if (p.pendingExtension && p.pendingExtension.startYear <= league.year + 1) {
      const ext = p.pendingExtension;
      p.salary = ext.annualSalary;
      p.contractYears = ext.years;
      p.preFAExtendedYear = ext.signedYear || league.year;
      p.contractDeal = {
        type: 'PRE_FA',
        signedYear: ext.signedYear || league.year,
        startYear: ext.startYear,
        totalYears: ext.years,
        annualSalary: ext.annualSalary,
        totalValue: ext.annualSalary * ext.years
      };
      p.pendingExtension = null;
    }
  }

  // 리그 전체 연봉 분포 + 당해 샐러리캡 기반 동적 대형 연봉 기준점 산출
  const salBench = league.getSalaryBenchmark();
  const faMinFloor = Math.max(8000, Math.round((salBench.bigContractLine * 0.08) / 1000) * 1000);
  // #24 실제 KBO FA 등급 산정 기준: 국내 선수 '최근 3년 평균 연봉' 순위 (구단 순위 + 리그 전체 순위)
  const allDomestic = league.players
    .filter((p) => p.teamId && !p.isForeign && !p.isAsiaQuarter)
    .map((p) => ({ p, avgSal3: getRecent3YrAvgSalary(p) }))
    .sort((a, b) => b.avgSal3 - a.avgSal3 || (b.p.salary || 0) - (a.p.salary || 0));
  const leagueRankMap = new Map();
  allDomestic.forEach(({ p }, idx) => leagueRankMap.set(p.id, idx + 1));

  const teamRankMap = new Map();
  for (const t of league.teams) {
    const tDom = allDomestic.filter(({ p }) => p.teamId === t.id);
    tDom.forEach(({ p }, idx) => teamRankMap.set(p.id, idx + 1));
  }

  // Declare FAs (8+ service years & contract expired + 실제 KBO 4년 재자격 쿨타임 + 1군급 자격 + 부진 시 자진 포기!)
  const pendingOptIds = new Set(
    (league.offseason?.pendingClubOptions || []).filter((o) => !o.resolved).map((o) => o.playerId)
  );
  const faDeclaredRaw = [];
  const faDeferredList = [];
  for (const p of league.players) {
    if (pendingOptIds.has(p.id)) continue;
    if (p.teamId && !p.isForeign && !p.isAsiaQuarter && p.serviceYears >= FA_SERVICE_YEARS && p.contractYears <= 0) {
      // 실제 KBO FA 재자격 규정: 기존 FA 계약 후 4시즌 경과해야 재취득 가능!
      const faCooldownOk = (p.faCount || 0) === 0 || (league.year - (p.lastFaYear || p.faSignedYear || 0)) >= 4;
      if (!faCooldownOk) continue;

      const lastHist = p.history?.[p.history.length - 1];
      const lastWar = lastHist?.war ?? 0;
      const lastPlayed = isPitcher(p.pos) ? (lastHist?.pg || 0) : (lastHist?.g || 0);
      const ovr = calcOVR(p);
      // 2군·저오버롤 백업은 FA 시장에 난립하지 않고 일반 1년 재계약 처리
      const isFringeBackup = ovr < 63 && lastWar < 0.6 && lastPlayed < (isPitcher(p.pos) ? 20 : 65);
      if (isFringeBackup) continue;

      const lowGames = isPitcher(p.pos) ? (p.pos === 'RP' ? lastPlayed < 18 : lastPlayed < 14) : (lastPlayed < 50);
      const fairSal = estimateFairSalary(p, { isFAMarket: true, benchmark: salBench });
      const valueDrop = fairSal < (p.salary || 10000) * 0.74;
      // #9 FA 재수 기준 살짝 완화: 평범한 5점대 불펜 등이 무리하게 재수하지 않고, 본래 주전·핵심급이 부상/일시 부진일 때만 적당히 재수!
      const isCoreCaliber = ovr >= (p.pos === 'RP' ? 68 : 66) && (p.salary || 0) >= 15000;
      const poorSeason = isCoreCaliber && ((lastWar < 0.35) || lowGames || valueDrop);
      if (poorSeason && p.age <= 34 && (p.faDeferredCount || 0) < 2) {
        const optOutProb = (lowGames || lastWar < -0.2) ? 0.56 : 0.34;
        if (league.rng.chance(optOutProb)) {
          p.deferredFAYear = league.year;
          p.faDeferredCount = (p.faDeferredCount || 0) + 1;
          p.contractYears = 1;
          p.salary = Math.max(faMinFloor, Math.round(Math.min(p.salary, Math.max(estimateFairSalary(p, { benchmark: salBench }), p.salary * 0.78)) / 1000) * 1000);
          const teamShort = league.getTeam(p.teamId)?.short || '-';
          faDeferredList.push({
            id: p.id, name: p.name, pos: p.pos, age: p.age, teamId: p.teamId, teamShort,
            ovr, prevWar: Number(lastWar.toFixed(1)),
            reason: lowGames ? '부상·출장 부족' : lastWar < 0.8 ? '시즌 부진' : '시장 가치 하락'
          });
          league.addNews(`[FA 포기] ${teamShort} ${p.name}(${p.pos}, ${p.age}세)이 시즌 부진/가치 저하로 이번 FA 신청을 포기하고 1년 재수를 선택했습니다.`, 'normal');
          continue;
        }
      }
      faDeclaredRaw.push(p);
    }
  }
  // 기존 세이브 누적 연차 몰림 방지: 한 시즌 FA 시장 적정 규모(최대 22명) 유지, 하위권은 1년 자동 연장
  const MAX_FA_PER_YEAR = 22;
  let faDeclared = faDeclaredRaw;
  if (faDeclaredRaw.length > MAX_FA_PER_YEAR) {
    const scoreFA = (p) => calcOVR(p) + ((p.history?.[p.history.length - 1]?.war || 0) * 3.0);
    const sorted = [...faDeclaredRaw].sort((a, b) => scoreFA(b) - scoreFA(a));
    faDeclared = sorted.slice(0, MAX_FA_PER_YEAR);
    for (const extra of sorted.slice(MAX_FA_PER_YEAR)) {
      extra.contractYears = 1;
      extra.salary = estimateFairSalary(extra, { benchmark: salBench });
    }
  }
  league.offseason.faDeferredList = faDeferredList;
  const finalFaPool = [];
  const userPreFAReSign = [];
  const domesticFADepartures = [];
  for (const p of faDeclared) {
    const teamRank = teamRankMap.get(p.id) || 30;
    const leagueRank = leagueRankMap.get(p.id) || 150;
    const oldTeamId = p.teamId;
    const ovr = calcOVR(p);

    // #18 & #37 초특급 FA 선수 해외 진출: 오버롤+나이뿐 아니라 실제 KBO 시즌 성적 기준도 엄격히 충족해야 함!
    const kboHistFa = (p.history || []).filter((h) => !h.isOverseas);
    const lastKboFa = kboHistFa[kboHistFa.length - 1] || null;
    const faStatsOk = lastKboFa && (isPitcher(p.pos)
      ? (((p.pos === 'RP' ? (lastKboFa.pg || 0) >= 45 : (lastKboFa.outs || 0) >= 330)) && (lastKboFa.era || 9) <= 2.95 && (lastKboFa.war || 0) >= 4.8)
      : ((lastKboFa.pa || 0) >= 380 && (lastKboFa.avg || 0) >= (p.pos === 'C' ? 0.275 : 0.290) && (lastKboFa.ops || 0) >= (p.pos === 'C' ? 0.840 : 0.880) && (lastKboFa.war || 0) >= 4.8));

    if (p.age <= 31 && ovr >= 80 && p.faCount === 0 && faStatsOk && league.rng.chance(0.12)) {
      const targetLg = ovr >= 84 ? 'MLB' : (league.rng.chance(0.65) ? 'MLB' : 'NPB');
      p.prevTeamId = oldTeamId;
      p.prevSalary = p.salary;
      p.teamId = null;
      p.stats = createEmptyStats(league.year, null);
      p.faCount += 1;
      p.lastFaYear = league.year;
      p.leftVia = 'FA';
      p.originKboTeamId = oldTeamId;
      p.postedFromKboYear = league.year;
      p.isOverseasKorean = true;
      p.originLeague = targetLg;
      // FA 해외 진출 시 대상 리그(MLB/NPB)에 맞는 새 연봉·계약 기간 적용 (샐러리캡 연간 상승률 연동!)
      p.salary = estimateOverseasSalary(targetLg, ovr, p.age, league.rng, league.year, league.startYear || 2026);
      p.contractYears = targetLg === 'MLB' ? league.rng.int(4, 6) : league.rng.int(2, 4);
      p.contractDeal = null;
      p.pendingExtension = null;
      p.contractOption = null;
      league.players = league.players.filter((x) => x.id !== p.id);
      league.overseasKoreans = league.overseasKoreans || [];
      league.overseasKoreans.push(p);
      domesticFADepartures.push({
        id: p.id, name: p.name, pos: p.pos, age: p.age, ovr,
        teamId: oldTeamId, teamShort: league.getTeam(oldTeamId)?.short || '',
        targetLeague: targetLg, isUserTeam: oldTeamId === league.userTeamId
      });
      league.addNews(`[FA 해외 진출] ${league.getTeam(oldTeamId)?.short || ''} 출신 FA ${p.name}(${p.pos}, ${p.age}세), ${targetLg} 진출 확정!`, 'gold');
      continue;
    }

    const gradeRes = computeKBOFAGrade(teamRank, leagueRank, p.age, p.faCount + 1, p.prevFaGrade || p.faGrade || null);
    const rpSalMult = p.pos === 'RP' ? 0.86 : 1.0;
    const estAskSal = Math.max(faMinFloor, Math.round(estimateFairSalary(p, { isFAMarket: true, benchmark: salBench }) * rpSalMult * league.rng.float(0.92, 1.12) / 1000) * 1000);
    const estAskYrs = p.pos === 'RP'
      ? (p.age <= 31 ? league.rng.int(2, 4) : league.rng.int(2, 3))
      : (p.age <= 30 ? league.rng.int(4, 5) : p.age <= 34 ? league.rng.int(3, 4) : league.rng.int(2, 3));

    // #24 FA 공시 전 원소속팀 사전 재계약 협상 (대부분은 FA 시장 진출 선호 -> 극소수만 사전 잔류!)
    if (oldTeamId && oldTeamId !== league.userTeamId) {
      const aiCap = calculateTeamCapStatus(league, oldTeamId);
      const aiRoom = aiCap.ceiling - aiCap.capPayroll + (p.salary || 0);
      const wantKeep = ovr >= 68 && aiRoom >= estAskSal * 1.12;
      const preAcceptProb = p.valueType === 'LOYALTY' ? 0.24 : 0.12;
      if (wantKeep && league.rng.chance(preAcceptProb)) {
        const preSal = Math.round((estAskSal * league.rng.float(1.06, 1.18)) / 1000) * 1000;
        p.salary = Math.min(preSal, Math.max(faMinFloor, Math.floor(aiRoom / 1000) * 1000));
        p.contractYears = estAskYrs;
        p.faCount += 1;
        p.prevFaGrade = gradeRes.grade;
        p.faGrade = gradeRes.grade;
        p.lastFaYear = league.year;
        p.faSignedYear = league.year;
        p.affection = clamp((p.affection || 60) + 8, 0, 100);
        const total = p.salary * p.contractYears;
        p.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: p.contractYears, annualSalary: p.salary, totalValue: total };
        league.recordContractHigh(p, p.salary, total, { isNewDeal: true, years: p.contractYears });
        league.addNews(`[FA 사전 잔류] ${league.getTeam(oldTeamId)?.fullName}, ${p.name}(${p.pos})과 시장 개장 전 ${p.contractYears}년 ${(total / 10000).toFixed(1)}억 원 재계약!`, 'accent');
        continue;
      }
    }

    p.prevTeamId = oldTeamId;
    p.prevSalary = p.salary;
    p.teamId = null;
    p.faCount += 1;
    p.lastFaYear = league.year;
    p.prevFaGrade = gradeRes.grade;
    p.faGrade = gradeRes.grade;
    p.faGradeReason = gradeRes.reason;
    p.askingSalary = estAskSal;
    p.askingYears = estAskYrs;

    if (oldTeamId === league.userTeamId) {
      userPreFAReSign.push(p);
    } else {
      finalFaPool.push(p);
    }
  }
  league.offseason.preFAReSignList = userPreFAReSign;
  league.offseason.domesticFADepartures = domesticFADepartures;
  // #18 해외 진출 KBO 출신 선수 복귀 처리:
  // - 포스팅 진출 선수(leftVia === 'POSTING'): 복귀 시 무조건 원소속팀 보류권 (원소속팀과만 계약!)
  // - FA 진출 선수(leftVia === 'FA'): 복귀 시 원소속 제한 없이 모든 KBO 구단이 영입 가능한 FA 시장 합류!
  const remainingOverseas = [];
  const postingReturnOffers = [];
  for (const ok of league.overseasKoreans || []) {
    const yrsOut = ok.postedFromKboYear ? (league.year - ok.postedFromKboYear) : 0;
    const okOvr = calcOVR(ok);
    const announcedReturn = ok.plannedReturnYear && ok.plannedReturnYear <= league.year;
    const wantsReturn = ok.postedFromKboYear && (
      announcedReturn ||
      (yrsOut >= 2 && (okOvr < 74 || ok.age >= 31) && league.rng.chance(okOvr < 70 || ok.age >= 33 ? 0.45 : 0.28))
    );
    if (wantsReturn) {
      delete ok.plannedReturnYear;
      const via = ok.leftVia || 'POSTING';
      const origTid = ok.originKboTeamId || ok.prevTeamId || null;
      if (via === 'POSTING' && origTid) {
        const origTeam = league.getTeam(origTid);
        const retSalary = Math.max(Math.round(salBench.bigContractLine * 0.20 / 1000) * 1000, Math.round(estimateFairSalary(ok, { isFAMarket: true, benchmark: salBench }) * 1.05 / 1000) * 1000);
        const retYears = ok.age <= 31 ? 4 : 3;
        if (origTid === league.userTeamId) {
          ok.isOverseasKorean = false;
          ok.returnedFromOverseas = true;
          ok.askingSalary = retSalary;
          ok.askingYears = retYears;
          postingReturnOffers.push({
            player: ok,
            playerId: ok.id,
            name: ok.name,
            pos: ok.pos,
            age: ok.age,
            ovr: okOvr,
            originLeague: ok.originLeague || 'MLB',
            salary: retSalary,
            years: retYears,
            resolved: false
          });
          league.addNews(`[해외파 복귀 예정] ${ok.originLeague}에 진출했던 ${ok.name}(${ok.pos}, ${ok.age}세)이 이번 오프시즌 원소속팀 ${origTeam?.short}으로 KBO 복귀를 요청했습니다!`, 'gold');
        } else {
          // AI 원소속팀에 단독 복귀 계약!
          ok.isOverseasKorean = false;
          ok.returnedFromOverseas = true;
          ok.teamId = origTid;
          ok.salary = retSalary;
          ok.contractYears = retYears;
          ok.stats = createEmptyStats(league.year + 1, origTid);
          const retTot = retSalary * retYears;
          ok.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: retYears, annualSalary: retSalary, totalValue: retTot };
          league.players.push(ok);
          league.recordContractHigh(ok, retSalary, retTot, { isNewDeal: true, years: retYears });
          league.trimTeamToRosterLimit?.(origTid, ok.id);
          league.addNews(`[포스팅 원소속 복귀] ${origTeam?.fullName}, ${ok.originLeague} 출신 ${ok.name}(${ok.pos})과 ${retYears}년 총액 ${(retTot / 10000).toFixed(1)}억 원 원소속 복귀 계약!`, 'gold');
        }
      } else {
        // FA 해외 진출 선수 복귀: 원소속 제한 없이 전체 10개 구단 자유 경쟁 FA!
        ok.isOverseasKorean = false;
        ok.returnedFromOverseas = true;
        ok.teamId = null;
        ok.prevTeamId = null; // 보상선수/원소속 제한 없음!
        ok.prevSalary = ok.salary || 80000;
        ok.faCount = (ok.faCount || 1) + 1;
        ok.lastFaYear = league.year;
        ok.faGrade = 'C';
        ok.faGradeReason = `${ok.originLeague} FA 복귀 · 전 구단 영입 가능`;
        ok.askingSalary = Math.max(Math.round(salBench.bigContractLine * 0.15 / 1000) * 1000, Math.round(estimateFairSalary(ok, { isFAMarket: true, benchmark: salBench }) * league.rng.float(1.05, 1.25) / 1000) * 1000);
        ok.askingYears = ok.age <= 31 ? league.rng.int(3, 4) : league.rng.int(2, 3);
        league.players.push(ok);
        finalFaPool.push(ok);
        league.addNews(`[해외파 FA 복귀] ${ok.originLeague}에서 활약하던 ${ok.name}(${ok.pos}, ${ok.age}세)이 이번 오프시즌 KBO FA 시장에 복귀했습니다! (전 구단 계약 가능)`, 'gold');
      }
    } else {
      remainingOverseas.push(ok);
    }
  }
  league.overseasKoreans = remainingOverseas;
  league.offseason.postingReturnOffers = postingReturnOffers;

  // 시즌 중 방출되었거나 무소속 상태인 국내 선수도 FA 시장에 자동 등록 (FA 등급 없음 · 보상 규정 없음!)
  const inFaIds = new Set([...finalFaPool, ...userPreFAReSign].map((x) => x.id));
  for (const p of league.players) {
    if (!p || p.teamId || p.isForeign || p.isAsiaQuarter || p.retired || inFaIds.has(p.id)) continue;
    p.faGrade = null;
    p.faGradeReason = '방출·무소속 자유계약 (등급·보상 없음)';
    p.isReleasedFA = true;
    p.prevTeamId = null;
    p.askingSalary = Math.max(4000, Math.round((estimateFairSalary(p, { benchmark: salBench }) * 0.85) / 1000) * 1000);
    p.askingYears = calcOVR(p) >= 68 ? 2 : 1;
    finalFaPool.push(p);
    inFaIds.add(p.id);
  }

  league.offseason.faPool = finalFaPool;
  if (finalFaPool.length > 0) {
    league.addNews(`[FA 공시] 총 ${finalFaPool.length}명의 선수가 FA 시장에 나왔습니다.`, 'accent');
  }

  // #17 타 구단 AI 비FA 다년 연장계약 (선수는 웬만하면 거부 — 진짜 역대급 오버페이 + 프랜차이즈 스타일 때만 아주 드물게 성사!)
  for (const t of league.teams) {
    if (t.id === league.userTeamId) continue;
    const cap = calculateTeamCapStatus(league, t.id);
    if (cap.capPayroll > cap.ceiling * 0.90) continue;
    const extCands = league.getTeamPlayers(t.id)
      .filter((p) => !p.isForeign && !p.isAsiaQuarter && !p.pendingExtension && p.serviceYears >= 5 && p.serviceYears < FA_SERVICE_YEARS && p.contractYears <= 1 && p.age <= 30 && calcOVR(p) >= 75)
      .sort((a, b) => calcOVR(b) - calcOVR(a));
    const star = extCands[0];
    if (!star) continue;
    const extProb = (star.valueType === 'LOYALTY' && (star.affection || 60) >= 72) ? 0.10 : 0.04;
    if (league.rng.chance(extProb)) {
      const fair = estimateFairSalary(star, { isFAMarket: true, benchmark: salBench });
      const overpaySal = Math.round((fair * league.rng.float(1.42, 1.62)) / 1000) * 1000;
      const extYears = star.age <= 27 ? league.rng.int(5, 6) : league.rng.int(4, 5);
      if (cap.capPayroll + Math.max(0, overpaySal - star.salary) <= cap.ceiling * 0.98) {
        star.salary = overpaySal;
        star.contractYears = extYears;
        star.affection = clamp((star.affection || 60) + 12, 0, 100);
        const total = overpaySal * extYears;
        star.contractDeal = { type: 'PRE_FA', signedYear: league.year, startYear: league.year + 1, totalYears: extYears, annualSalary: overpaySal, totalValue: total };
        league.recordContractHigh(star, overpaySal, total, { isNewDeal: true, years: extYears });
        league.addNews(`[비FA 연장계약] ${t.fullName}, ${star.name}(${star.pos})과 ${extYears}년 총액 ${(total / 10000).toFixed(1)}억 원 대형 다년계약 체결!`, 'gold');
      }
    }
  }

  // Auto-renew pre-FA domestic players
  for (const p of league.players) {
    if (pendingOptIds.has(p.id)) continue;
    if (p.teamId && !p.isForeign && !p.isAsiaQuarter && p.contractYears <= 0) {
      p.salary = estimateFairSalary(p, { benchmark: salBench });
      p.contractYears = 1;
      p.noDemotion = false;
    }
  }

  // #3 & #22 진짜 KBO를 폭격한 초특급 외국인만 드물게 상위 리그(MLB/NPB)로 역수출 -> 해외 리그에서 계속 성적 기록 & 자연 은퇴!
  league.overseasForeigners = league.overseasForeigners || [];
  const foreignDepartures = [];
  const departedIds = new Set();
  for (const t of league.teams) {
    const fList = league.getTeamPlayers(t.id).filter((p) => p.isForeign || p.isAsiaQuarter);
    for (const f of fList) {
      const kboHists = (f.history || []).filter((h) => !h.isOverseas);
      const lastHist = kboHists[kboHists.length - 1] || null;
      if (!lastHist) continue;
      const lastWar = lastHist.war || 0;
      const ovr = calcOVR(f);
      if (f.age <= 32 && (lastWar >= 5.8 || (ovr >= 83 && lastWar >= 4.8))) {
        const leaveProb = lastWar >= 7.0 ? 0.36 : lastWar >= 6.0 ? 0.24 : 0.15;
        if (league.rng.chance(leaveProb)) {
          const targetLg = ovr >= 83 ? 'MLB' : (league.rng.chance(0.55) ? 'MLB' : 'NPB');
          f.teamId = null;
          f.stats = createEmptyStats(league.year, null);
          f.leftForHigherLeague = targetLg;
          f.originLeague = targetLg;
          f.leftKboYear = league.year;
          f.retired = false;
          departedIds.add(f.id);
          if (!league.overseasForeigners.some((x) => x.id === f.id)) {
            league.overseasForeigners.push(f);
          }
          foreignDepartures.push({
            id: f.id, name: f.name, pos: f.pos, age: f.age, teamId: t.id, teamShort: t.short,
            war: Number(lastWar.toFixed(1)), ovr, targetLeague: targetLg, isUserTeam: t.id === league.userTeamId
          });
          league.addNews(
            `[외국인 해외리그 진출] ${t.short}의 특급 외국인 ${f.name}(${f.pos}, WAR ${lastWar.toFixed(1)})이(가) KBO를 떠나 ${targetLg} 진출을 확정했습니다!`,
            t.id === league.userTeamId ? 'warn' : 'accent'
          );
        }
      }
    }
  }
  if (departedIds.size > 0) {
    league.players = league.players.filter((p) => !departedIds.has(p.id));
  }
  league.offseason.foreignDepartures = foreignDepartures;

  // AI manages foreign + Asia Quarter + roster trim to 68
  const avgOvr = league.getLeagueAvgOvr ? league.getLeagueAvgOvr() : 65;
  const eraBonus = clamp(Math.round((avgOvr - 64) * 0.55), 0, 10);
  const kboFreeForeigns = [];
  const kboFreeAsias = [];
  const fBatPos = ['1B', '3B', 'LF', 'CF', 'RF'];
  // #19 우리 팀(유저)이 방출/미재계약한 외국인·아시아쿼터도 KBO 자유 외국인 풀에 합류 -> 타 KBO 구단이 조건 맞으면 영입 가능!
  for (const uf of league.players) {
    if (!uf.teamId && !uf.retired && (uf.isForeign || uf.isAsiaQuarter) && uf.wasInKbo && uf.age <= 34) {
      const kboH = (uf.history || []).filter((h) => !h.isOverseas);
      const lastH = kboH[kboH.length - 1];
      if (lastH) {
        if (uf.isAsiaQuarter) kboFreeAsias.push(uf);
        else kboFreeForeigns.push(uf);
      }
    }
  }

  for (const t of league.teams) {
    if (t.id === league.userTeamId) continue;
    const teamPlayers = league.getTeamPlayers(t.id);
    for (const f of teamPlayers.filter((p) => p.isForeign || p.isAsiaQuarter)) {
      // #19 실제 KBO 성적만 정확히 추출
      const kboHists = (f.history || []).filter((h) => !h.isOverseas);
      const lastKboHist = kboHists[kboHists.length - 1] || null;
      const lastWar = lastKboHist?.war ?? 0;
      const teamKboYears = kboHists.filter((h) => h.teamId === t.id).length;
      const totalKboWar = kboHists.reduce((s, h) => s + (h.war || 0), 0);
      const isIconic = teamKboYears >= 3 && totalKboWar >= 9.5;
      const ovrDeclining = (f.ovrTrend || 0) <= -2 || (kboHists.length >= 2 && lastWar < (kboHists[kboHists.length - 2].war || 0) - 1.2);

      // #18 AI 구단 외국인 엄격한 기준: 국내 평균 수준이면 과감히 교체, 노쇠+하락세 즉시 교체, 장수 상징 외국인만 소폭 배려!
      let shouldRelease = false;
      if (f.isForeign) {
        if (f.pos === 'RP') {
          shouldRelease = true; // #11 불펜 외국인 기용 지양
        } else if (f.age >= 35 && (!isIconic || lastWar < 2.2)) {
          shouldRelease = true;
        } else if (isIconic) {
          shouldRelease = lastWar < 1.8 || (f.age >= 34 && ovrDeclining && lastWar < 2.4);
        } else {
          shouldRelease = !lastKboHist || lastWar < 2.6 || (f.age >= 32 && (ovrDeclining || lastWar < 3.2));
        }
      } else {
        // 아시아쿼터 기준 (선발/야수 주전급 활약 기대)
        if (f.age >= 34 && (!isIconic || lastWar < 1.5)) {
          shouldRelease = true;
        } else if (isIconic) {
          shouldRelease = lastWar < 1.2;
        } else {
          shouldRelease = !lastKboHist || lastWar < 1.8 || (f.age >= 31 && ovrDeclining && lastWar < 2.3);
        }
      }

      if (shouldRelease) {
        f.teamId = null;
        if (f.age <= 34 && lastKboHist) {
          f.wasInKbo = true;
          f.prevKboTeamShort = t.short;
          f.prevLeagueStats = isPitcher(f.pos)
            ? `전 ${t.short} · ${lastKboHist.w || 0}승 ${lastKboHist.l || 0}패 · ERA ${Number(lastKboHist.era || 0).toFixed(2)} · WAR ${Number(lastKboHist.war || 0).toFixed(1)}`
            : `전 ${t.short} · 타율 ${Number(lastKboHist.avg || 0).toFixed(3)} · ${lastKboHist.hr || 0}홈런 · OPS ${Number(lastKboHist.ops || 0).toFixed(3)}`;
          if (f.isAsiaQuarter) kboFreeAsias.push(f);
          else kboFreeForeigns.push(f);
        }
      } else {
        f.salary = estimateFairSalary(f, { benchmark: salBench });
        f.contractYears = 1;
      }
    }
    // #11 대부분 선발2+타자1 (~72%) 또는 타자2+선발1 (~28%), 불펜 외국인 거의 없음!
    // #19 타 구단(유저 포함)에서 미재계약된 KBO 경력 외국인도 성적·나이·포지션이 맞으면 드물게 타 KBO 팀이 재영입!
    const pickReleasedKboForeign = (wantPitcher) => {
      const cIdx = kboFreeForeigns.findIndex((kf) => {
        if (kf.teamId || kf.prevKboTeamShort === t.short) return false;
        if (wantPitcher ? kf.pos !== 'SP' : isPitcher(kf.pos)) return false;
        const kh = (kf.history || []).filter((h) => !h.isOverseas);
        const lWar = kh[kh.length - 1]?.war ?? 0;
        return kf.age <= 32 && calcOVR(kf) >= 70 && lWar >= 2.0;
      });
      if (cIdx >= 0 && league.rng.chance(0.28)) {
        const signed = kboFreeForeigns.splice(cIdx, 1)[0];
        signed.teamId = t.id;
        signed.contractYears = 1;
        signed.salary = estimateFairSalary(signed, { benchmark: salBench });
        signed.stats = createEmptyStats(league.year + 1, t.id);
        if (!league.players.some((x) => x.id === signed.id)) league.players.push(signed);
        league.addNews(`[외국인 이적] ${t.fullName}, 전 ${signed.prevKboTeamShort || 'KBO'} 외국인 ${signed.name}(${signed.pos}) 영입!`, 'accent');
        return true;
      }
      return false;
    };

    const curF = league.getTeamPlayers(t.id).filter((p) => p.isForeign);
    let fSP = curF.filter((p) => p.pos === 'SP').length;
    let fBat = curF.filter((p) => !isPitcher(p.pos)).length;
    const targetSP = fBat >= 2 ? 1 : fSP >= 2 ? 2 : (league.rng.chance(0.72) ? 2 : 1);
    const targetBat = FOREIGN_LIMIT - targetSP;
    while (fSP < targetSP && (fSP + fBat) < FOREIGN_LIMIT) {
      if (!pickReleasedKboForeign(true)) {
        league.players.push(createPlayer({ rng: league.rng, id: league.nextId('P'), pos: 'SP', age: pickForeignAge(league.rng), tier: 'FOREIGN', year: league.year + 1, teamId: t.id, isForeign: true, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench }));
      }
      fSP += 1;
    }
    while (fBat < targetBat && (fSP + fBat) < FOREIGN_LIMIT) {
      if (!pickReleasedKboForeign(false)) {
        league.players.push(createPlayer({ rng: league.rng, id: league.nextId('P'), pos: league.rng.pick(fBatPos), age: pickForeignAge(league.rng), tier: 'FOREIGN', year: league.year + 1, teamId: t.id, isForeign: true, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench }));
      }
      fBat += 1;
    }
    // #11 아시아쿼터: 팀에서 가장 약한 포지션(주로 야수·선발, 불펜은 드물게) 보강!
    const curAQ = league.getTeamPlayers(t.id).filter((p) => p.isAsiaQuarter);
    if (curAQ.length < ASIA_QUARTER_LIMIT) {
      const aqPos = league._findWeakestAQPosition ? league._findWeakestAQPosition(t.id) : league.rng.pick(['SP', '2B', 'SS', 'CF', '3B', 'RP']);
      league.players.push(createPlayer({
        rng: league.rng, id: league.nextId('AQ'), pos: aqPos,
        age: pickForeignAge(league.rng), tier: 'ASIA', year: league.year + 1, teamId: t.id, isAsiaQuarter: true, eraBonus, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
      }));
    }

    const updated = league.getTeamPlayers(t.id);
    if (updated.length > ROSTER_TARGET_SIZE) {
      const dom = updated.filter((p) => !p.isForeign && !p.isAsiaQuarter).sort((a, b) => calcOVR(a) - calcOVR(b));
      for (const cut of dom.slice(0, updated.length - ROSTER_TARGET_SIZE)) cut.teamId = null;
    }
  }

  // 기존 미영입 외국인/아시아쿼터 후보 유지 + 해외 1년 추가 + 타팀 방출 KBO 경력자 최대 1~2명 혼합 + 5명까지 보충!
  const evolveForeignPool = (existing, isAsia, kboReleased) => {
    const kept = [];
    for (const p of existing || []) {
      if (p.teamId) continue;
      p.age += 1;
      if (!p.wasInKbo) appendOverseasSeasonHistory(p, league.year, league.rng, 2, 3);
      if (p.age <= 34 && league.rng.chance(0.5)) {
        kept.push(p);
      }
    }
    // 타 구단 재계약 실패 외국인 1~2명 풀에 자연스럽게 포함
    const shuffledKbo = league.rng.shuffle(kboReleased || []);
    for (const kf of shuffledKbo.slice(0, isAsia ? 1 : 2)) {
      if (kept.length < 5 && !kept.some((x) => x.id === kf.id)) {
        kf.salary = Math.max(Math.round(salBench.bigContractLine * 0.30 / 1000) * 1000, Math.round(estimateFairSalary(kf, { benchmark: salBench }) * 0.85 / 1000) * 1000);
        kept.push(kf);
      }
    }
    const fresh = isAsia ? generateAsiaQuarterPool(league) : generateForeignScoutPool(league);
    while (kept.length < 5 && fresh.length > 0) kept.push(fresh.shift());
    return kept.slice(0, 5);
  };

  league.foreignRefreshUsed = 0;
  league.foreignPool = evolveForeignPool(league.foreignPool, false, kboFreeForeigns);
  league.asiaQuarterPool = evolveForeignPool(league.asiaQuarterPool, true, kboFreeAsias);

  // KBO를 떠난 미계약 외국인·아시아쿼터(스카우트 풀에도 없는 경우)는 해외 리그로 이동해 해외 성적 누적 & 자연 은퇴 + 3년 후 명전 자격!
  const scoutPoolIds = new Set([...(league.foreignPool || []), ...(league.asiaQuarterPool || [])].map((x) => x.id));
  const moveOverseasFIds = new Set();
  for (const uf of league.players) {
    if (uf.teamId || uf.retired || (!uf.isForeign && !uf.isAsiaQuarter) || scoutPoolIds.has(uf.id)) continue;
    const kboH = (uf.history || []).filter((h) => !h.isOverseas);
    if (kboH.length === 0) continue;
    moveOverseasFIds.add(uf.id);
    uf.stats = createEmptyStats(league.year, null);
    uf.leftKboYear = Math.max(...kboH.map((h) => Number(h.year || league.year)));
    if (uf.age <= 36) {
      uf.originLeague = uf.originLeague || (uf.originCountry === '일본' ? 'NPB' : uf.originCountry === '대만' ? 'CPBL' : uf.originCountry === '호주' ? 'ABL' : 'AAA');
      if (!league.overseasForeigners.some((x) => x.id === uf.id)) league.overseasForeigners.push(uf);
    } else {
      uf.retired = true;
      uf.retiredYear = league.year;
      league.recordCareerArchive?.(uf);
    }
  }
  if (moveOverseasFIds.size > 0) {
    league.players = league.players.filter((p) => !moveOverseasFIds.has(p.id));
  }
  league.offseason.foreignPool = league.foreignPool;

  // #2 타 구단 AI 단장 샐러리캡 적극 자율 관리 (래리버드 지정 + 과다 연봉 정리!)
  manageAISalaryCap(league);
}

// #2 타 구단 AI 단장 샐러리캡 정교한 자율 관리
export function manageAISalaryCap(league) {
  league.larryBirdByTeam = league.larryBirdByTeam || {};
  const standings = league.getStandings();

  for (const t of league.teams) {
    if (t.id === league.userTeamId) continue;
    const roster = league.getTeamPlayers(t.id);

    // 1) AI 구단도 자격 있는 최고 연봉 원클럽맨에게 래리 버드 룰(50% 감면) 적극 적용!
    const lbEligible = roster
      .filter((p) => isLarryBirdEligible(p, t.id))
      .sort((a, b) => (b.salary || 0) - (a.salary || 0));
    if (lbEligible[0]) {
      league.larryBirdByTeam[t.id] = lbEligible[0].id;
    }

    // 2) 현재 샐러리캡 초과 여부 점검 → 윈나우 최상위권(1~2위, 연속 위반 0회) 외에는 철저히 캡 상한 준수!
    const rank = standings.findIndex((s) => s.id === t.id) + 1;
    let cap = calculateTeamCapStatus(league, t.id);
    const maxAllowedOver = (rank <= 2 && cap.consecutiveViolations === 0) ? 60000 : 0;

    if (cap.capPayroll > cap.ceiling + maxAllowedOver) {
      const cutCandidates = roster
        .filter((p) => {
          const isFranchise = (p.oneClubYears || 0) >= 6 || league.isPlayerCaptain?.(p.id, t.id);
          const ovr = calcOVR(p);
          if (isFranchise && ovr >= 70) return false;
          return (p.salary || 0) >= 25000 && (ovr < 74 || p.age >= 32);
        })
        .sort((a, b) => {
          const scoreA = (a.salary || 0) / Math.max(1, calcOVR(a) - 45);
          const scoreB = (b.salary || 0) / Math.max(1, calcOVR(b) - 45);
          return scoreB - scoreA;
        });

      for (const c of cutCandidates) {
        if (cap.capPayroll <= cap.ceiling + maxAllowedOver) break;
        if (league.getTeamPlayers(t.id).length <= 56) break;
        if (c.isForeign || c.isAsiaQuarter) {
          c.salary = Math.max(30000, Math.round(c.salary * 0.72 / 1000) * 1000);
        } else if (c.contractYears <= 1 && calcOVR(c) < 70) {
          c.teamId = null;
        } else {
          c.salary = Math.max(10000, Math.round(c.salary * 0.78 / 1000) * 1000);
        }
        cap = calculateTeamCapStatus(league, t.id);
      }

      if (cap.capPayroll > cap.ceiling + maxAllowedOver) {
        const adjustable = league.getTeamPlayers(t.id)
          .filter((p) => p.contractYears <= 1 && (p.salary || 0) >= 15000)
          .sort((a, b) => (b.salary || 0) - (a.salary || 0));
        const over = cap.capPayroll - (cap.ceiling + maxAllowedOver);
        const totalAdj = adjustable.reduce((s, p) => s + (p.salary || 0), 0);
        if (totalAdj > 0) {
          const cutRatio = clamp(1 - (over / totalAdj) * 1.08, 0.65, 0.96);
          for (const p of adjustable) {
            p.salary = Math.max(8000, Math.round((p.salary * cutRatio) / 1000) * 1000);
          }
        }
      }
    }
  }
}

// --- 5. 2차 드래프트 (35인 보호명단 유저 직접 지정 → 3라운드 진행) ---

// #27 2차 드래프트 자동 제외(자동 보호): 올해 FA 영입 선수 + FA 보상선수 + 당해 연도 신인드래프트 지명 신인!
export function isSecondDraftAutoProtected(p, leagueYear) {
  if (!p) return false;
  if (p.faSignedYear === leagueYear) return true;
  if (p.faCompYear === leagueYear || String(p.entryPath || '').includes(`${leagueYear} FA 보상선수`)) return true;
  if (!p.isInauguralMember && ((p.draftYear && p.draftYear >= leagueYear) || (p.isTrueRookie && (p.serviceYears || 0) <= 1))) return true;
  return false;
}

export function prepareSecondDraft(league) {
  const standings = league.getStandings();
  const order = standings.slice().reverse().map((t) => t.id);

  const userDom = league.getTeamPlayers(league.userTeamId)
    .filter((p) => !p.isForeign && !p.isAsiaQuarter && !isSecondDraftAutoProtected(p, league.year))
    .sort((a, b) => (calcOVR(b) + (b.age <= 24 ? 8 : 0)) - (calcOVR(a) + (a.age <= 24 ? 8 : 0)));
  const defaultProtected = userDom.slice(0, 35).map((p) => p.id);

  league.offseason.secondDraft = {
    stage: 'PROTECT', // 'PROTECT' -> 'DRAFTING' -> 'DONE'
    started: false,
    protectLimit: 35,
    userProtectedIds: defaultProtected,
    rounds: 3,
    currentRound: 1,
    currentPickIndex: 0,
    order,
    poolIds: [],
    history: [],
    completed: false
  };
}

export function confirmSecondDraftProtection(league, autoAdvance = false) {
  const sd = league.offseason.secondDraft;
  if (!sd || sd.stage !== 'PROTECT') return;
  const userProtSet = new Set(sd.userProtectedIds);
  const pool = [];

  for (const t of league.teams) {
    if (t.id === league.userTeamId) {
      const unprotected = league.getTeamPlayers(t.id)
        .filter((p) => !p.isForeign && !p.isAsiaQuarter && !isSecondDraftAutoProtected(p, league.year) && !userProtSet.has(p.id));
      for (const p of unprotected) pool.push(p);
    } else {
      const capStatus = calculateTeamCapStatus(league, t.id);
      const needCapRelief = capStatus.capPayroll > capStatus.ceiling * 0.93;
      const protectScore = (p) => {
        const ovr = calcOVR(p);
        const ip = (p.stats?.outs || 0) / 3;
        const pa = p.stats?.pa || 0;
        const war = p.stats?.war || 0;
        const usageBonus = ip >= 80 ? 22 : ip >= 40 ? 12 : pa >= 250 ? 20 : pa >= 120 ? 10 : 0;
        const levelBonus = p.rosterLevel === 1 ? 10 : 0;
        const youthBonus = p.age <= 24 ? (p.potentialTier === 'S' ? 25 : p.potentialTier === 'A' ? 18 : p.potentialTier === 'B' ? 10 : 4) : 0;
        const franchiseBonus = (p.oneClubYears || 0) >= 6 || league.isPlayerCaptain?.(p.id, t.id) ? 18 : 0;
        const isBadOverpaid = needCapRelief && (p.salary || 0) >= 65000 && war < 1.3 && ovr < 76 && (p.oneClubYears || 0) < 6 && p.age >= 29;
        const capDumpPen = isBadOverpaid ? -38 : 0;
        return ovr * 1.45 + war * 4.5 + usageBonus + levelBonus + youthBonus + franchiseBonus + capDumpPen;
      };
      const allDom = league.getTeamPlayers(t.id)
        .filter((p) => !p.isForeign && !p.isAsiaQuarter && !isSecondDraftAutoProtected(p, league.year))
        .sort((a, b) => protectScore(b) - protectScore(a));
      const unprot = allDom.slice(35);
      for (const p of unprot) pool.push(p);
    }
  }
  pool.sort((a, b) => calcOVR(b) - calcOVR(a));
  sd.poolIds = pool.slice(0, 120).map((p) => p.id);
  sd.stage = 'DRAFTING';
  sd.completed = sd.poolIds.length === 0;
  if (autoAdvance) advanceSecondDraftToUser(league);
}

// Step exactly ONE AI team in 2nd Draft so user watches AI teams pick one by one!
export function stepSingleSecondDraftAI(league) {
  const sd = league.offseason.secondDraft;
  if (!sd || sd.completed || sd.stage !== 'DRAFTING') return null;
  const tid = sd.order[sd.currentPickIndex];
  if (tid === league.userTeamId) return { isUserTurn: true };
  const avail = sd.poolIds.map((id) => league.getPlayer(id)).filter((p) => p && p.teamId !== tid);
  if (avail.length === 0 || (sd.currentRound >= 2 && league.rng.chance(0.45))) {
    const teamShort = league.getTeam(tid)?.short || '';
    stepSecondDraftCursor(sd);
    return { teamShort, passed: true };
  }
  const chosen = avail[league.rng.int(0, Math.min(2, avail.length - 1))];
  const teamShort = league.getTeam(tid)?.short || '';
  const fromShort = league.getTeam(chosen.teamId)?.short || '';
  executeSecondDraftPick(league, tid, chosen);
  return { teamShort, fromShort, playerName: chosen.name, pos: chosen.pos, passed: false };
}

export function advanceSecondDraftToUser(league) {
  const sd = league.offseason.secondDraft;
  if (!sd || sd.completed) return;
  while (!sd.completed) {
    const tid = sd.order[sd.currentPickIndex];
    if (tid === league.userTeamId) break;
    // AI picks an unprotected player from another team (or passes in later rounds)
    const avail = sd.poolIds.map((id) => league.getPlayer(id)).filter((p) => p && p.teamId !== tid);
    if (avail.length === 0 || (sd.currentRound >= 2 && league.rng.chance(0.45))) {
      stepSecondDraftCursor(sd);
      continue;
    }
    const chosen = avail[league.rng.int(0, Math.min(2, avail.length - 1))];
    executeSecondDraftPick(league, tid, chosen);
  }
}

export function executeSecondDraftPick(league, teamId, player) {
  const sd = league.offseason.secondDraft;
  const fromTeamId = player.teamId;
  player.teamId = teamId;
  player.oneClubYears = 0;
  recalcAffectionOnTeamChange(player, teamId, league, 'SECOND_DRAFT');
  sd.poolIds = sd.poolIds.filter((id) => id !== player.id);
  sd.history.push({
    round: sd.currentRound,
    teamId,
    fromTeamId,
    playerId: player.id,
    name: player.name,
    pos: player.pos,
    age: player.age,
    ovr: calcOVR(player)
  });
  if (teamId !== league.userTeamId) league.trimTeamToRosterLimit?.(teamId, player.id);
  stepSecondDraftCursor(sd);
}

function stepSecondDraftCursor(sd) {
  sd.currentPickIndex += 1;
  if (sd.currentPickIndex >= sd.order.length) {
    sd.currentPickIndex = 0;
    sd.currentRound += 1;
    if (sd.currentRound > sd.rounds) sd.completed = true;
  }
}

// --- 6. ROOKIE DRAFT (with Cap-Penalty Drop, Overseas Defectors, U-Turners, Reincarnations & Undrafted 육성선수) ---

export function prepareRookieDraft(league) {
  // #17 신인 드래프트 픽 순서: 직전 시즌 구단 순위 역순서 (10위 → 1위)
  league.reconcileDraftPickOwnership?.();
  const prevStandingsIds = (league.prevSeasonStandingsOrder && league.prevSeasonStandingsOrder.length === league.teams.length)
    ? league.prevSeasonStandingsOrder
    : league.getStandings().map((t) => t.id);
  const baseNormalOrder = prevStandingsIds.slice().reverse();
  const baseRound1Order = baseNormalOrder.slice();

  // Apply 3rd consecutive Salary Cap Violation Penalty: drop 1st-round pick by 9 spots!
  const penalties = league.draftPickPenalties || {};
  for (const [tid, drop] of Object.entries(penalties)) {
    const idx = baseRound1Order.indexOf(tid);
    if (idx >= 0) {
      baseRound1Order.splice(idx, 1);
      const newIdx = Math.min(baseRound1Order.length, idx + drop);
      baseRound1Order.splice(newIdx, 0, tid);
    }
  }
  const normalOrder = baseNormalOrder.slice();
  // 트레이드로 양도된 1R/2R/3R 드래프트 지명권 소유권 반영! (소유권 초기화는 드래프트 완료 시 수행)
  const mapOwner = (orderArr, pk) => orderArr.map((tid) => (league.getDraftPickOwner ? league.getDraftPickOwner(tid, pk) : tid));
  const roundOrders = [
    mapOwner(baseRound1Order, '1R'),
    mapOwner(baseNormalOrder, '2R'),
    mapOwner(baseNormalOrder, '3R'),
    baseNormalOrder.slice(),
    baseNormalOrder.slice()
  ];
  const round1Order = roundOrders[0];

  // Update overseas Korean pool -> get U-turn returnees for this draft!
  const uTurners = updateOverseasKoreansOffseason(league);

  const prospects = [...uTurners];
  let reincarnationSpawned = false;

  // Legend Reincarnation check
  const eligibleHOF = league.hof.filter((h) => !h.reincarnated && (league.year - h.retiredYear >= 25 || league.year - league.startYear >= 99));
  if (eligibleHOF.length > 0 && (league.year - league.startYear >= 99 || league.rng.chance(0.28))) {
    const ancestor = league.rng.pick(eligibleHOF);
    ancestor.reincarnated = true;
    const p = createPlayer({
      rng: league.rng, id: league.nextId('P'), pos: ancestor.pos, age: 18,
      tier: 'PROSPECT', year: league.year + 1, teamId: null,
      isReincarnation: true, ancestorName: ancestor.name, forcedPotentialTier: 'S'
    });
    p.schoolType = '환생';
    prospects.push(p);
    reincarnationSpawned = true;
    league.addNews(`[100년의 기적] 명예의 전당 전설 '${ancestor.name}'의 환생 신인이 드래프트에 등장했습니다!`, 'gold');
  }

  // Amateur prodigy overseas defection check! (Top high-school/college star signs with MLB/NPB instead of KBO)
  const defectors = [];
  if (league.rng.chance(0.35)) {
    const pos = league.rng.chance(0.5) ? 'SP' : league.rng.pick(POSITIONS.BATTERS);
    const def = createPlayer({
      rng: league.rng, id: league.nextId('OK'), pos, age: 18,
      tier: 'PROSPECT', year: league.year + 1, teamId: null,
      isOverseasKorean: true, originLeague: league.rng.chance(0.75) ? 'MLB' : 'NPB',
      forcedPotentialTier: league.rng.chance(0.08) ? 'S' : 'A'
    });
    def.isAmateurDefector = true;
    def.defectedYear = league.year + 1;
    league.overseasKoreans.push(def);
    defectors.push({ id: def.id, name: def.name, pos: def.pos, target: def.originLeague });
    league.addNews(`[해외 직행] 초고교급 유망주 ${def.name}(${def.pos}, 18세)이 KBO 드래프트를 포기하고 ${def.originLeague} 직행을 선언했습니다!`, 'warn');
  }

  // #17 드래프트 풍년/평년/흉년 변동 (적당하고 자연스러운 편차!)
  const classRoll = league.rng.next();
  const draftClassType = classRoll < 0.20 ? 'BOOM' : classRoll < 0.80 ? 'NORMAL' : 'LEAN';
  const classMod = draftClassType === 'BOOM' ? 3 : draftClassType === 'LEAN' ? -2 : 0;
  const classLabel = draftClassType === 'BOOM' ? '풍년' : draftClassType === 'LEAN' ? '흉년' : '평년';
  if (draftClassType !== 'NORMAL') {
    league.addNews(`[${league.year + 1} 드래프트 스카우팅] 올해 신인 드래프트는 예년 대비 '${classLabel}' 평가를 받고 있습니다.`, 'accent');
  }

  const used = league.getUsedNameSet();
  const totalProspects = 72; // 50 drafted + ~22 undrafted -> 육성선수 pool!
  while (prospects.length < totalProspects) {
    const pos = league.rng.chance(0.46)
      ? (league.rng.chance(0.62) ? 'SP' : 'RP')
      : league.rng.pick(POSITIONS.BATTERS);
    const isCollege = league.rng.chance(0.32);
    const age = isCollege ? league.rng.int(21, 22) : 18;
    // 풍년엔 A등급 유망주 소폭 증가, 흉년엔 소폭 감소
    let forcedPot = null;
    if (draftClassType === 'BOOM' && league.rng.chance(0.055)) forcedPot = 'A';
    else if (draftClassType === 'LEAN' && league.rng.chance(0.45)) forcedPot = league.rng.chance(0.55) ? 'C' : 'D';
    const p = createPlayer({
      rng: league.rng, id: league.nextId('P'), pos, age,
      tier: 'PROSPECT', year: league.year + 1, teamId: null, usedNames: used, forcedPotentialTier: forcedPot
    });
    if (classMod !== 0) {
      for (const k of Object.keys(p.ratings)) {
        p.ratings[k] = clamp(p.ratings[k] + classMod, 25, 95);
      }
    }
    if (isCollege) {
      for (const k of Object.keys(p.ratings)) {
        p.ratings[k] = clamp(p.ratings[k] + league.rng.int(2, 5), 25, 95);
      }
    }
    p.schoolType = isCollege ? '대졸' : '고졸';
    p.amateurStats = generateAmateurStats(league.rng, p);
    prospects.push(p);
  }

  // Sort loosely by current OVR + subtle scouting noise (potential is HIDDEN in draft!)
  prospects.sort((a, b) => (calcOVR(b) + league.rng.gaussian(0, 3)) - (calcOVR(a) + league.rng.gaussian(0, 3)));

  league.offseason.draft = {
    started: false,
    rounds: 5,
    currentRound: 1,
    currentPickIndex: 0,
    baseRound1Order,
    baseNormalOrder,
    round1Order,
    normalOrder,
    roundOrders,
    order: round1Order,
    ownershipCleared: false,
    tradedPicksSynced: true,
    pool: prospects,
    history: [],
    defectors,
    classLabel,
    completed: false,
    reincarnationSpawned
  };
}

// Step exactly ONE AI team in Rookie Draft so user sees each AI pick before their turn returns!
export function stepSingleRookieDraftAI(league) {
  const d = league.offseason.draft;
  if (!d || d.completed) return null;
  const activeOrder = d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder);
  d.order = activeOrder;
  const teamId = activeOrder[d.currentPickIndex];
  if (teamId === league.userTeamId) return { isUserTurn: true };
  if (d.pool.length === 0) { d.completed = true; return null; }
  const aiPickIdx = Math.min(d.pool.length - 1, league.rng.int(0, Math.min(3, d.pool.length - 1)));
  const chosen = d.pool.splice(aiPickIdx, 1)[0];
  const teamShort = league.getTeam(teamId)?.short || '';
  const round = d.currentRound;
  finalizeDraftPick(league, teamId, chosen);
  return { teamShort, round, playerName: chosen.name, pos: chosen.pos };
}

export function advanceDraftToUserTurn(league) {
  const d = league.offseason.draft;
  if (!d || d.completed) return;

  while (!d.completed) {
    const activeOrder = d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder);
    d.order = activeOrder;
    const teamId = activeOrder[d.currentPickIndex];
    if (teamId === league.userTeamId) break;
    if (d.pool.length === 0) { d.completed = true; break; }
    const aiPickIdx = Math.min(d.pool.length - 1, league.rng.int(0, Math.min(3, d.pool.length - 1)));
    const chosen = d.pool.splice(aiPickIdx, 1)[0];
    finalizeDraftPick(league, teamId, chosen);
  }
}

export function finalizeDraftPick(league, teamId, player) {
  const d = league.offseason.draft;
  player.teamId = teamId;
  player.draftTeamId = teamId;
  player.draftYear = league.year + 1;
  player.draftRound = d.currentRound;
  player.salary = 3000;
  player.contractYears = 1;
  player.oneClubYears = 0;
  player.stats = createEmptyStats(league.year + 1, teamId);
  league.players.push(player);
  if (teamId !== league.userTeamId) league.trimTeamToRosterLimit?.(teamId, player.id);

  const overallPick = (d.currentRound - 1) * 10 + d.currentPickIndex + 1;
  const baseOrd = d.currentRound === 1
    ? (d.baseRound1Order || d.normalOrder || [])
    : (d.baseNormalOrder || d.normalOrder || []);
  const origTeamId = baseOrd[d.currentPickIndex] || teamId;
  player.draftOrigTeamId = origTeamId;
  player.entryPath = `${league.year + 1} 신인 ${d.currentRound}라운드 ${overallPick}순위 (${league.getTeam(teamId)?.short || ''})`;

  // 트레이드로 교환된 1R/2R/3R 지명권으로 지명된 선수 정보를 해당 역대 트레이드 기록에 연결!
  if (league.phase === 'OFFSEASON' && d.currentRound <= 3 && origTeamId && origTeamId !== teamId) {
    const pk = `${d.currentRound}R`;
    const draftYr = league.year + 1;
    const matchedTr = (league.tradeHistory || []).find((tr) => {
      if (!tr || !Array.isArray(tr.sides) || tr.sides.length < 2) return false;
      const yrOk = tr.draftTargetYear ? tr.draftTargetYear === draftYr : tr.year === league.year;
      if (!yrOk) return false;
      const s0 = tr.sides[0];
      const s1 = tr.sides[1];
      return (s0?.teamId === teamId && s1?.teamId === origTeamId && (s0.picks || []).includes(pk))
        || (s1?.teamId === teamId && s0?.teamId === origTeamId && (s1.picks || []).includes(pk));
    });
    if (matchedTr) {
      const targetSide = matchedTr.sides.find((s) => s?.teamId === teamId && (s.picks || []).includes(pk));
      if (targetSide) {
        targetSide.pickPlayers = targetSide.pickPlayers || {};
        targetSide.pickPlayers[pk] = {
          id: player.id,
          name: player.name,
          pos: player.pos,
          draftYear: draftYr,
          round: d.currentRound,
          pick: overallPick
        };
      }
    }
  }
  d.history.push({
    round: d.currentRound,
    pick: overallPick,
    teamId,
    playerId: player.id,
    playerName: player.name,
    pos: player.pos,
    age: player.age,
    ovr: calcOVR(player),
    potentialTier: player.potentialTier // revealed AFTER drafted!
  });

  if (d.currentRound === 1 && overallPick === 1) {
    league.addNews(`[드래프트 1순위] ${league.getTeam(teamId).fullName}, ${player.name}(${player.pos}, ${player.age}세) 전체 1순위 지명!`, 'accent');
  }

  d.currentPickIndex += 1;
  if (d.currentPickIndex >= 10) {
    d.currentPickIndex = 0;
    d.currentRound += 1;
    if (d.currentRound > d.rounds) {
      d.completed = true;
      if (league.phase === 'OFFSEASON' && !d.ownershipCleared) {
        league.resetDraftPickOwnership?.();
        d.ownershipCleared = true;
      }
      // #14 미지명 육성선수는 드래프트 탈락자이므로 대부분 낮은 등급/오버롤(D·C, 42~51)로 현실화! (극히 드문 원석만 B)
      league.undraftedPool = d.pool.slice(0, 20).map((up) => {
        if (!league.rng.chance(0.04)) {
          if (['S', 'A', 'B'].includes(up.potentialTier)) up.potentialTier = league.rng.chance(0.35) ? 'C' : 'D';
          for (const k of Object.keys(up.ratings)) {
            up.ratings[k] = clamp(up.ratings[k] - league.rng.int(5, 11), 24, 62);
          }
          up.amateurStats = generateAmateurStats(league.rng, up);
        }
        return up;
      });
      d.pool = [];
    } else {
      d.order = d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder);
    }
  }
}

// AI 구단 미지명 육성선수 자동 영입 (드래프트 종료 후 남은 유망 원석을 정원 여유가 있는 AI 구단들이 자연스럽게 계약)
export function processAIUndraftedSignings(league) {
  const pool = league.undraftedPool || [];
  if (pool.length === 0) return 0;
  const aiTeams = league.rng.shuffle(league.teams.filter((t) => t.id !== league.userTeamId));
  let totalSigned = 0;
  for (const t of aiTeams) {
    if (pool.length === 0) break;
    const curCount = league.getTeamPlayers(t.id).length;
    const room = Math.max(0, ROSTER_MAX_LIMIT - curCount);
    const want = room >= 2 ? (league.rng.chance(0.6) ? 2 : 1)
      : room === 1 ? (league.rng.chance(0.7) ? 1 : 0)
      : (league.rng.chance(0.45) ? 1 : 0);
    for (let k = 0; k < want && pool.length > 0; k++) {
      let bestIdx = 0;
      let bestScore = -999;
      for (let i = 0; i < Math.min(8, pool.length); i++) {
        const cand = pool[i];
        const sc = calcOVR(cand) + (cand.age <= 19 ? 5 : 0) + (cand.potentialTier === 'B' ? 12 : cand.potentialTier === 'C' ? 4 : 0) + league.rng.float(-3, 3);
        if (sc > bestScore) { bestScore = sc; bestIdx = i; }
      }
      const dp = pool.splice(bestIdx, 1)[0];
      dp.teamId = t.id;
      dp.salary = 3000;
      dp.contractYears = 1;
      dp.oneClubYears = 0;
      dp.isDevelopmentPlayer = true;
      dp.draftYear = league.year + 1;
      dp.entryPath = `${league.year + 1} 육성선수 입단 (${t.short})`;
      dp.stats = createEmptyStats(league.year + 1, t.id);
      league.players.push(dp);
      league.trimTeamToRosterLimit?.(t.id, dp.id);
      totalSigned += 1;
    }
  }
  if (totalSigned > 0) {
    league.addNews(`[육성선수 영입] 타 구단들이 미지명 육성선수 ${totalSigned}명과 계약을 체결했습니다.`, 'normal');
  }
  return totalSigned;
}

// --- 7. PRE-FA EXTENSION & ENHANCED FA MARKET (with Options, No-Demotion, +n, A/B/C Compensation) ---

export function attemptPreFAExtension(league, playerId, years, annualSalary) {
  const p = league.getPlayer(playerId);
  if (!p || p.retired || p.teamId !== league.userTeamId) return { ok: false, msg: '우리 구단 현역 선수가 아닙니다.' };
  if (p.isForeign || p.isAsiaQuarter) return { ok: false, msg: '외국인/아시아쿼터 선수는 비FA 다년계약 대상이 아닙니다.' };
  if (p.serviceYears < 5 || p.serviceYears >= FA_SERVICE_YEARS) {
    return { ok: false, msg: 'FA 자격 취득 1~3년 전(5~7년차) 선수만 비FA 사전 연장계약이 가능합니다.' };
  }
  if (p.pendingExtension) {
    return { ok: false, msg: `${p.name} 선수는 이미 ${p.pendingExtension.startYear}시즌부터 적용되는 다년 연장계약이 확정되어 있습니다.` };
  }
  if ((p.contractYears || 1) > 1) {
    return { ok: false, msg: `${p.name} 선수는 이미 다년 계약(${p.contractYears}년 남음)이 진행 중입니다.` };
  }
  if ((p.preFACooldownGames || 0) > 0) {
    return { ok: false, msg: `협상 결렬 후 재제안 대기 중입니다.\n(${p.preFACooldownGames}경기 후 다시 제안 가능)` };
  }

  const parsedYears = Math.round(Number(years));
  const parsedAnnual = Math.round(Number(annualSalary));
  if (!Number.isFinite(parsedYears) || parsedYears < 2) {
    return { ok: false, msg: '계약 기간은 최소 2년 이상 직접 입력해 주세요.' };
  }
  if (parsedYears > 10) {
    return { ok: false, msg: '계약 기간은 최대 10년까지 입력할 수 있습니다.' };
  }
  if (!Number.isFinite(parsedAnnual) || parsedAnnual < 3000) {
    return { ok: false, msg: '연봉은 최소 3천만 원 이상 입력해 주세요.' };
  }

  const fair = estimateFairSalary(p, { isFAMarket: true, benchmark: league.getSalaryBenchmark() });
  // #17 선수들은 웬만하면 FA 시장 진출 선호 — 진짜 역대급 오버페이(1.45x 이상)가 아니면 거의 거절!
  const affectionBonus = ((p.affection || 60) - 65) * 0.004;
  const loyaltyBonus = p.valueType === 'LOYALTY' ? 0.07 : -0.06;
  // 장기 보장 기간(5년+)이면 연봉 요구선 소폭 완화, 초장기 노장/단기 계약은 보정
  const termAdj = parsedYears >= 6 ? -0.04 : parsedYears === 5 ? -0.02 : parsedYears === 2 ? 0.08 : 0;
  const requiredAnnual = Math.max(5000, Math.round((fair * (1.46 - affectionBonus - loyaltyBonus + termAdj)) / 1000) * 1000);
  const minReqYears = p.age >= 32 ? 2 : 3;

  if (parsedAnnual >= requiredAnnual && parsedYears >= minReqYears) {
    const startYear = league.year + 1;
    // 이번 시즌 연봉·계약기간은 그대로 유지하고, 다음 시즌부터 새 다년계약 적용!
    p.pendingExtension = {
      startYear,
      years: parsedYears,
      annualSalary: parsedAnnual,
      signedYear: league.year
    };
    p.preFACooldownGames = 0;
    p.affection = clamp((p.affection || 60) + 12, 0, 100);
    const total = parsedAnnual * parsedYears;
    league.recordContractHigh(p, parsedAnnual, total, { isNewDeal: true, years: parsedYears });
    league.addNews(`[비FA 다년계약] ${league.getTeam(league.userTeamId).fullName}, ${p.name}과 ${startYear}시즌부터 ${parsedYears}년 총액 ${(total / 10000).toFixed(1)}억 원 연장계약 체결!`, 'gold');
    return {
      ok: true,
      msg: `${p.name} 선수와 비FA 다년계약을 체결했습니다!\n(${startYear}시즌부터 ${parsedYears}년 · 연 ${(parsedAnnual / 10000).toFixed(1)}억 / 총 ${(total / 10000).toFixed(1)}억 적용)`
    };
  }

  // 협상 결렬 시 팀 애정도 -5 & 50경기 재제안 쿨다운 적용!
  p.affection = clamp((p.affection || 60) - 5, 0, 100);
  p.preFACooldownGames = 50;
  return {
    ok: false,
    msg: `${p.name}: "FA 시장에서 제 가치를 평가받고 싶습니다."\n(${minReqYears}년 이상 · 연 ${(requiredAnnual / 10000).toFixed(1)}억 이상 조건 필요 · 애정도 -5)`
  };
}

// Live FA Interest calculator (0..100%, 100% NaN-proof!)
export function computeFAInterest(league, player, { years, annualSalary, optionBonus = 0, noDemotion = false, plusYears = 0, plusOptionOwner = 'PLAYER' } = {}) {
  if (!player) return { interest: 0, effectiveOffer: 0, baseExpected: 10000 };
  const safeNum = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
  const safeYears = Math.max(1, safeNum(years, safeNum(player.askingYears, 4)));
  const safeAnnual = Math.max(5000, safeNum(annualSalary, safeNum(player.askingSalary, 30000)));
  const safeOpt = Math.max(0, safeNum(optionBonus, 0));
  const safePlus = Math.max(0, safeNum(plusYears, 0));
  const safeAff = safeNum(player.affection, 60);
  const safeAge = safeNum(player.age, 30);
  const askSal = Math.max(5000, safeNum(player.askingSalary, 30000));
  const askYrs = Math.max(1, safeNum(player.askingYears, 4));

  const standings = league.getStandings();
  const userRank = Math.max(1, standings.findIndex((t) => t.id === league.userTeamId) + 1);

  const guaranteedTotal = safeAnnual * safeYears;
  // #11 옵션 / +n 계약 / 1억 차이마다 관심도 변동폭을 완만하게 완화!
  const plusWeight = plusOptionOwner === 'PLAYER' ? 0.32 : plusOptionOwner === 'MUTUAL' ? 0.19 : 0.07;
  const optionValue = safeOpt * safeYears * 0.34 + (safePlus > 0 ? safeAnnual * safePlus * plusWeight : 0);
  const noDemotionMult = noDemotion ? 1.035 : 1.0;

  let prefMult = 1.0;
  const isFormer = player.prevTeamId === league.userTeamId;
  // #10 원소속 구단 우대는 적정 수준으로 조정 (거의 100% 도배 방지 -> 75~95% 범위 형성!)
  if (isFormer) prefMult += 0.055 + (safeAff - 55) * 0.0012;
  if (player.valueType === 'WIN') prefMult += userRank <= 3 ? 0.07 : userRank >= 8 ? -0.08 : 0;
  if (player.valueType === 'LOYALTY') prefMult += isFormer ? 0.045 : -0.03;
  if (player.valueType === 'OPPORTUNITY') prefMult += userRank >= 7 ? 0.06 : -0.02;

  let yearMatch = 1.0;
  if (safeAge <= 29) {
    if (safeYears <= 3) yearMatch = 1.04;
    else if (safeYears === 4) yearMatch = 1.01;
    else yearMatch = 0.94;
  } else if (safeAge >= 32) {
    if (safeYears >= 5) yearMatch = 1.05;
    else if (safeYears === 4) yearMatch = 1.01;
    else if (safeYears === 3) yearMatch = 0.96;
    else yearMatch = 0.90;
  } else {
    yearMatch = safeYears >= askYrs ? 1.02 : 0.96;
  }

  const fm = league.offseason?.faMarket;
  const rejectCount = fm?.rejectedCountByPlayer?.[player.id] || 0;
  const rejectPenalty = Math.max(0.72, 1 - rejectCount * 0.048);
  const effectiveOffer = (guaranteedTotal + optionValue) * noDemotionMult * prefMult * yearMatch * rejectPenalty;
  const baseExpected = Math.max(10000, askSal * askYrs);
  const ratio = effectiveOffer / baseExpected;
  // #10 & #11 완만한 기울기(1억 차이당 변동 완화) + 원소속 선수는 상한 95% (75~95% 자연 형성)
  const rawPct = 77 + (ratio - 1.0) * 46;
  const maxCap = isFormer ? 95 : 100;
  const interest = Number.isFinite(rawPct) ? Math.round(clamp(rawPct, 0, maxCap)) : 50;
  return { interest, effectiveOffer: Number.isFinite(effectiveOffer) ? effectiveOffer : 0, baseExpected };
}

// #24 FA 공시 전 우리 구단 소속 FA 예정 선수 단독 사전 재계약 시도 (웬만하면 FA 진출 선호!)
export function attemptUserPreFAReSign(league, playerId, { years, annualSalary }) {
  const list = league.offseason?.preFAReSignList || [];
  const idx = list.findIndex((p) => p.id === playerId);
  if (idx === -1) return { ok: false, msg: '사전 재계약 대상 선수가 아닙니다.' };
  const p = list[idx];
  const userTeam = league.getTeam(league.userTeamId);
  const totalOffer = annualSalary * years;
  const askTotal = (p.askingSalary || 20000) * (p.askingYears || 3);
  const loyalMod = p.valueType === 'LOYALTY' ? 1.12 : 1.24;
  const affMod = 1 - ((p.affection || 60) - 60) * 0.003;
  const required = askTotal * loyalMod * affMod;

  if (totalOffer >= required) {
    list.splice(idx, 1);
    p.teamId = league.userTeamId;
    p.salary = annualSalary;
    p.contractYears = years;
    p.faSignedYear = league.year;
    p.lastFaYear = league.year;
    p.affection = clamp((p.affection || 60) + 10, 0, 100);
    p.stats = createEmptyStats(league.year + 1, league.userTeamId);
    p.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: years, annualSalary, totalValue: totalOffer };
    league.recordContractHigh(p, annualSalary, totalOffer, { isNewDeal: true, years });
    league.addNews(`[FA 사전 잔류] ${userTeam.fullName}, ${p.name}(${p.pos})과 시장 개장 전 ${years}년 총액 ${(totalOffer / 10000).toFixed(1)}억 원 재계약!`, 'gold');
    return { ok: true, signed: true, msg: `${p.name} 선수와 FA 개장 전 사전 재계약에 성공했습니다!` };
  }
  // 거절 시 FA 시장으로 자동 진출!
  list.splice(idx, 1);
  league.offseason.faPool = league.offseason.faPool || [];
  league.offseason.faPool.push(p);
  return { ok: true, signed: false, msg: `${p.name} 선수가 사전 재계약을 거절하고 FA 시장에 진출했습니다.` };
}

export function releasePreFAReSignToMarket(league, playerId = null) {
  const list = league.offseason?.preFAReSignList || [];
  league.offseason.faPool = league.offseason.faPool || [];
  if (playerId) {
    const idx = list.findIndex((p) => p.id === playerId);
    if (idx >= 0) {
      const [p] = list.splice(idx, 1);
      league.offseason.faPool.push(p);
    }
  } else {
    while (list.length > 0) {
      league.offseason.faPool.push(list.shift());
    }
  }
}

export function bidOnFreeAgent(league, playerId, { years, annualSalary, optionBonus = 0, optionCondition = 'GAMES', noDemotion = false, plusYears = 0, plusOptionOwner = 'PLAYER', forceAccept = false }) {
  const pool = league.offseason.faPool || [];
  const idx = pool.findIndex((p) => p.id === playerId);
  if (idx === -1) return { ok: false, msg: '이미 계약이 완료된 선수입니다.' };

  const fm = ensureFAMarketState(league);
  if (fm.withdrawnTeams.includes(league.userTeamId)) {
    return { ok: false, msg: '이미 FA 시장에서 철수한 상태입니다.' };
  }
  if ((fm.userOffersThisTurn || 0) >= 2) {
    return { ok: false, msg: '이번 턴 최대 2명 제안을 모두 사용했습니다. 다음 턴을 진행해 주세요.' };
  }
  if ((fm.userFailedIdsThisTurn || []).includes(playerId)) {
    return { ok: false, msg: '이번 턴에 이미 거절된 선수입니다. 다음 턴이 돌아온 뒤 다시 제안할 수 있습니다.' };
  }

  const player = pool[idx];
  const userTeam = league.getTeam(league.userTeamId);
  const isFormer = player.prevTeamId === league.userTeamId;
  const guaranteedTotal = annualSalary * years;

  const { effectiveOffer, baseExpected } = computeFAInterest(league, player, { years, annualSalary, optionBonus, noDemotion, plusYears, plusOptionOwner });
  const baseThreshold = Math.round(baseExpected * league.rng.float(0.95, 1.04));

  // 동일 FA 선수에 대한 타 구단 관심도 참고 산출 (실패 시 즉시 이적시키지 않고 거절 판정만 수행! #13)
  const standings = league.getStandings();
  const activeRivals = league.teams.filter((t) =>
    t.id !== league.userTeamId &&
    !fm.withdrawnTeams.includes(t.id) &&
    league.getTeamPlayers(t.id).length < ROSTER_MAX_LIMIT
  );
  const rivalBids = [];
  for (const rTeam of activeRivals) {
    const cap = calculateTeamCapStatus(league, rTeam.id);
    const rRank = standings.findIndex((s) => s.id === rTeam.id) + 1;
    const capAllow = rRank <= 2 && cap.consecutiveViolations === 0 ? 70000 : 0;
    const room = (cap.ceiling + capAllow) - cap.capPayroll;
    const isRivalOwn = player.prevTeamId === rTeam.id;
    if (room < player.askingSalary * 0.88) continue;
    const bidChance = isRivalOwn ? 0.52 : (calcOVR(player) >= 74 ? 0.30 : 0.16);
    if (!league.rng.chance(bidChance)) continue;

    const rYears = player.askingYears;
    const aggMult = isRivalOwn ? league.rng.float(0.95, 1.12) : league.rng.float(0.90, 1.12);
    const rAnnual = Math.min(Math.max(8000, Math.floor(room / 1000) * 1000), Math.max(8000, Math.round((player.askingSalary * aggMult) / 1000) * 1000));
    let rScore = rAnnual * rYears;
    if (isRivalOwn) rScore *= (player.valueType === 'LOYALTY' ? 1.09 : 1.04);
    if (player.valueType === 'WIN' && rRank <= 3) rScore *= 1.08;
    if (player.valueType === 'OPPORTUNITY' && rRank >= 7) rScore *= 1.08;
    rivalBids.push({ team: rTeam, years: rYears, annualSalary: rAnnual, totalVal: rAnnual * rYears, effectiveOffer: rScore, isReSign: isRivalOwn });
  }
  rivalBids.sort((a, b) => b.effectiveOffer - a.effectiveOffer);
  const bestRival = rivalBids[0] || null;

  // Case A: 우리 제안이 선수 기준 충족 + 타 구단 관심 조건에도 경쟁력 있음!
  const isAccepted = forceAccept || (effectiveOffer >= baseThreshold && (!bestRival || effectiveOffer >= bestRival.effectiveOffer * 0.99));
  if (isAccepted) {
    // #14 로스터 68명 정원 초과 확인 — 꽉 찼으면 방출할 선수 선택 or 영입 포기 모달로 분기!
    const myCount = league.getTeamPlayers(league.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerId: player.id,
        playerName: player.name,
        playerPos: player.pos,
        msg: `${player.name} 측이 제안을 수락했으나 로스터(${myCount}/${ROSTER_MAX_LIMIT})가 가득 찼습니다. 방출할 선수를 선택하거나 영입을 포기하세요.`
      };
    }

    fm.userOffersThisTurn = (fm.userOffersThisTurn || 0) + 1;
    player.teamId = league.userTeamId;
    player.faSignedYear = league.year; // #4 FA 영입 선수 2차 드래프트 자동 보호!
    player.lastFaYear = league.year;
    player.salary = annualSalary + Math.round(optionBonus * 0.5);
    player.contractYears = years;
    player.noDemotion = !!noDemotion;
    player.contractOption = (optionBonus > 0 || plusYears > 0)
      ? {
          bonusSalary: optionBonus,
          condition: optionCondition || 'GAMES',
          dealYears: years,
          baseAnnualSalary: annualSalary,
          plusYears,
          owner: plusOptionOwner,
          fulfilledAllSeasons: true,
          wonAwardDuringDeal: false
        }
      : null;
    if (!isFormer) {
      player.oneClubYears = 0;
      recalcAffectionOnTeamChange(player, league.userTeamId, league, 'FA');
      if (player.prevTeamId && player.faGrade) league.recordExternalFASigning?.(league.userTeamId, player.id);
    }
    const wasReleasedFA = Boolean(player.isReleasedFA || !player.faGrade);
    player.isReleasedFA = false;
    player.releasedInSeason = false;
    player.unemployedYears = 0;
    player.unemployedRetireTarget = null;
    player.stats = createEmptyStats(league.year + 1, league.userTeamId);
    pool.splice(idx, 1);
    fm.signedByTeam[league.userTeamId] = (fm.signedByTeam[league.userTeamId] || 0) + 1;

    const totalVal = guaranteedTotal + optionBonus * years;
    player.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: years, annualSalary: player.salary, totalValue: totalVal };
    league.recordContractHigh(player, player.salary, totalVal, { isNewDeal: true, years });
    const gradeTag = player.faGrade ? `${player.faGrade}` : '-';
    const gradeLabel = player.faGrade ? `${player.faGrade}등급` : '등급 없음';
    fm.transfers.unshift({
      round: fm.round, playerId: player.id, name: player.name, pos: player.pos, faGrade: player.faGrade || null,
      fromTeamId: player.prevTeamId || null, toTeamId: league.userTeamId, years, totalVal, isReSign: isFormer
    });
    fm.log.unshift(`[${fm.round}R 계약] ${userTeam.short}, ${player.name}(${gradeTag}) ${years}년 ${(totalVal / 10000).toFixed(1)}억${bestRival ? ` (${bestRival.team.short}과 경합 승리)` : ''}`);

    // Apply KBO FA A / B / C Compensation if signed from another team (방출/무등급 FA는 보상 규정 없음!)
    let compMsg = '';
    if (!isFormer && !wasReleasedFA && player.prevTeamId && player.faGrade) {
      const prevTeam = league.getTeam(player.prevTeamId);
      const prevSal = player.prevSalary || player.askingSalary;
      if (player.faGrade === 'A' || player.faGrade === 'B') {
        const protectLimit = player.faGrade === 'A' ? 20 : 25;
        const cashRate = player.faGrade === 'A' ? 2.0 : 1.0;
        const cash = Math.round(prevSal * cashRate);
        userTeam.budget = Math.max(800000, userTeam.budget - cash);
        if (prevTeam) prevTeam.budget += cash;
        const myDom = league.getTeamPlayers(league.userTeamId)
          .filter((x) => x.id !== player.id && !x.isForeign && !x.isAsiaQuarter)
          .sort((a, b) => calcOVR(b) - calcOVR(a));
        league.offseason.pendingFAComp = {
          faPlayerId: player.id,
          faName: player.name,
          faGrade: player.faGrade,
          prevTeamId: player.prevTeamId,
          prevTeamName: prevTeam?.fullName || '',
          protectLimit,
          cash,
          protectedIds: myDom.slice(0, protectLimit).map((x) => x.id)
        };
        compMsg = ` — FA ${player.faGrade}등급 보상선수 보호명단(${protectLimit}명)을 지정해 주세요!`;
      } else {
        const cash = Math.round(prevSal * 1.5);
        userTeam.budget = Math.max(800000, userTeam.budget - cash);
        if (prevTeam) prevTeam.budget += cash;
        compMsg = ` (FA C등급 보상금 ${(cash / 10000).toFixed(1)}억 지급)`;
      }
    }

    const optNote = [noDemotion ? '2군거부권' : '', plusYears ? `+${plusYears}년` : '', optionBonus ? `옵션연${(optionBonus / 10000).toFixed(1)}억` : ''].filter(Boolean).join('/');
    league.addNews(
      `[FA 계약] ${userTeam.fullName}, ${player.name}(${gradeLabel})과 ${years}년 총액 ${(totalVal / 10000).toFixed(1)}억 원${optNote ? `(${optNote})` : ''} 계약!${compMsg}`,
      'gold'
    );
    return { ok: true, signed: true, msg: `${player.name} 영입 성공!${bestRival ? ` (${bestRival.team.short}과 경쟁 승리)` : ''}${compMsg}` };
  }

  // #13 & #30 계약 제안 실패 시 거절 + 이번 턴 제안 횟수 1회 차감 + 해당 선수 관심도 소폭 하락!
  fm.userOffersThisTurn = (fm.userOffersThisTurn || 0) + 1;
  fm.userFailedIdsThisTurn = fm.userFailedIdsThisTurn || [];
  fm.userFailedIdsThisTurn.push(playerId);
  fm.rejectedCountByPlayer = fm.rejectedCountByPlayer || {};
  fm.rejectedCountByPlayer[playerId] = (fm.rejectedCountByPlayer[playerId] || 0) + 1;
  const rivalHint = bestRival ? ` (${bestRival.team.short} 등 타 구단도 관심)` : '';
  fm.log.unshift(`[${fm.round}R 거절] ${userTeam.short}의 ${player.name} 제안 거절`);
  return {
    ok: true,
    signed: false,
    rivalSigned: false,
    msg: `${player.name} 측이 제안을 거절했습니다${rivalHint}.`
  };
}

function autoResolveAIFACompensation(league, faPlayer, signingTeam, prevTeam) {
  if (!signingTeam || !prevTeam || signingTeam.id === prevTeam.id) return;
  const prevSal = faPlayer.prevSalary || faPlayer.askingSalary || 40000;
  if (faPlayer.faGrade === 'A' || faPlayer.faGrade === 'B') {
    const limit = faPlayer.faGrade === 'A' ? 20 : 25;
    const cash = Math.round(prevSal * (faPlayer.faGrade === 'A' ? 2.0 : 1.0));
    signingTeam.budget = Math.max(800000, signingTeam.budget - cash);
    prevTeam.budget += cash;
    const rivalDom = league.getTeamPlayers(signingTeam.id)
      .filter((x) => x.id !== faPlayer.id && !x.isForeign && !x.isAsiaQuarter)
      .sort((a, b) => (calcOVR(b) + (b.age <= 24 ? 6 : 0)) - (calcOVR(a) + (a.age <= 24 ? 6 : 0)));
    const claimed = rivalDom[limit] || null;
    if (claimed) {
      claimed.teamId = prevTeam.id;
      claimed.oneClubYears = 0;
      recalcAffectionOnTeamChange(claimed, prevTeam.id, league, 'COMP');
      claimed.faCompYear = league.year + 1;
      claimed.entryPath = `${league.year + 1} FA 보상선수 이적 (${prevTeam.short})`;
      const fm = ensureFAMarketState(league);
      fm.compTransfers.unshift({
        round: fm.round, playerId: claimed.id, name: claimed.name, pos: claimed.pos,
        fromTeamId: signingTeam.id, toTeamId: prevTeam.id, faName: faPlayer.name, faGrade: faPlayer.faGrade, cash
      });
      league.addNews(`[FA 보상선수] ${prevTeam.short}, ${faPlayer.name} 보상선수로 ${signingTeam.short} ${claimed.name}(${claimed.pos}) 지명`, 'normal');
    }
  } else {
    const cash = Math.round(prevSal * 1.5);
    signingTeam.budget = Math.max(800000, signingTeam.budget - cash);
    prevTeam.budget += cash;
  }
}

export function ensureFAMarketState(league) {
  if (!league.offseason.faMarket) {
    league.offseason.faMarket = {
      round: 1,
      withdrawnTeams: [],
      signedByTeam: {},
      userOffersThisTurn: 0,
      userFailedIdsThisTurn: [],
      aiTurnQueue: [],
      currentAITeamId: null,
      transfers: [],
      compTransfers: [],
      log: []
    };
  }
  const fm = league.offseason.faMarket;
  if (fm.userOffersThisTurn === undefined) fm.userOffersThisTurn = 0;
  if (!Array.isArray(fm.userFailedIdsThisTurn)) fm.userFailedIdsThisTurn = [];
  if (!Array.isArray(fm.aiTurnQueue)) fm.aiTurnQueue = [];
  if (!Array.isArray(fm.transfers)) fm.transfers = [];
  if (!Array.isArray(fm.compTransfers)) fm.compTransfers = [];
  return fm;
}

export function isFAMarketDone(league) {
  const pool = league.offseason?.faPool || [];
  if (pool.length === 0) return true;
  const fm = ensureFAMarketState(league);
  return fm.withdrawnTeams.length >= league.teams.length;
}

// #17 드래프트식 FA 순서: 최근 3년간 외부 FA 영입이 가장 적은 구단부터 우선 진행!
export function prepareAIFARoundQueue(league, mode = 'AUTO') {
  const fm = ensureFAMarketState(league);
  if (!fm.aiTurnQueue || fm.aiTurnQueue.length === 0) {
    const priorityOrder = (league.getFAPriorityOrder
      ? league.getFAPriorityOrder()
      : league.teams.map((t) => t.id)
    ).filter((tid) => !fm.withdrawnTeams.includes(tid));

    const userIdx = priorityOrder.indexOf(league.userTeamId);
    if (userIdx === -1) {
      // 유저가 이미 철수한 경우: 남은 모든 AI 구단이 순위대로 진행
      fm.aiTurnQueue = priorityOrder;
      fm.awaitingUserAfterQueue = false;
    } else if (mode === 'BEFORE_USER' || (mode === 'AUTO' && !fm.roundPreChecked && userIdx > 0)) {
      fm.roundPreChecked = true;
      fm.aiTurnQueue = priorityOrder.slice(0, userIdx);
      fm.awaitingUserAfterQueue = true;
    } else {
      fm.roundPreChecked = true;
      fm.aiTurnQueue = priorityOrder.slice(userIdx + 1);
      fm.awaitingUserAfterQueue = false;
    }
  }
  fm.currentAITeamId = fm.aiTurnQueue[0] || null;
  return fm.aiTurnQueue;
}

export function stepSingleAIFATeam(league) {
  const pool = league.offseason.faPool || [];
  const fm = ensureFAMarketState(league);
  if (pool.length === 0) {
    for (const t of league.teams) {
      if (!fm.withdrawnTeams.includes(t.id)) fm.withdrawnTeams.push(t.id);
    }
    fm.aiTurnQueue = [];
    fm.currentAITeamId = null;
    fm.awaitingUserAfterQueue = false;
    return { roundDone: true, userTurnNow: false, done: true, compPending: false, msg: '모든 FA 계약이 완료되었습니다.' };
  }
  if (league.offseason.pendingFAComp || league.offseason.pendingUserCompPick) {
    return { roundDone: false, userTurnNow: false, done: false, compPending: true, msg: '보상선수 절차를 먼저 완료하세요.' };
  }

  if (!fm.aiTurnQueue || fm.aiTurnQueue.length === 0) {
    prepareAIFARoundQueue(league);
  }
  if (fm.aiTurnQueue.length === 0) {
    if (fm.awaitingUserAfterQueue) {
      fm.awaitingUserAfterQueue = false;
      fm.userOffersThisTurn = 0;
      fm.userFailedIdsThisTurn = [];
      fm.currentAITeamId = null;
      return { roundDone: true, userTurnNow: true, done: isFAMarketDone(league), compPending: false, msg: `${fm.round}라운드 우리 구단 차례!` };
    }
    fm.round += 1;
    fm.userOffersThisTurn = 0;
    fm.userFailedIdsThisTurn = [];
    fm.currentAITeamId = null;
    fm.roundPreChecked = false;
    return { roundDone: true, userTurnNow: false, done: isFAMarketDone(league), compPending: false, msg: `${fm.round}라운드 시작!` };
  }

  const teamId = fm.aiTurnQueue.shift();
  fm.currentAITeamId = fm.aiTurnQueue[0] || null;
  const team = league.getTeam(teamId);
  const standings = league.getStandings();
  let lastActionMsg = '';
  let signedThisTurn = 0;

  if (team && !fm.withdrawnTeams.includes(team.id)) {
    let offersMade = 0;
    while (offersMade < 2 && pool.length > 0) {
      const rosterCount = league.getTeamPlayers(team.id).length;
      const capStatus = calculateTeamCapStatus(league, team.id);
      const signedCnt = fm.signedByTeam[team.id] || 0;
      const teamRank = standings.findIndex((s) => s.id === team.id) + 1;
      const capAllowance = teamRank <= 2 && capStatus.consecutiveViolations === 0 ? 70000 : 0;
      const availCapRoom = (capStatus.ceiling + capAllowance) - capStatus.capPayroll;

      if (offersMade === 1 && signedThisTurn >= 1 && !league.rng.chance(0.28)) break;

      let target = null;
      const ownFAs = pool
        .filter((p) => p.prevTeamId === team.id)
        .sort((a, b) => calcOVR(b) - calcOVR(a));
      // #16 원소속 잔류 비율 현실화 (친정 우대는 소폭, 타 구단 이적 활발!)
      if (ownFAs.length > 0 && rosterCount < ROSTER_MAX_LIMIT) {
        const topOwn = ownFAs[0];
        const discount = Math.max(0.72, 1 - (fm.round - 1) * 0.06);
        const estSal = Math.round(topOwn.askingSalary * discount);
        const canAffordOwn = estSal <= availCapRoom || (fm.round >= 3 && estSal * 0.78 <= availCapRoom + 15000);
        const stayProb = topOwn.valueType === 'LOYALTY' ? 0.56 : 0.42;
        if (canAffordOwn && league.rng.chance(stayProb)) {
          target = topOwn;
        }
      }

      if (!target && rosterCount < ROSTER_MAX_LIMIT && signedCnt < 4 && availCapRoom > 10000) {
        const discount = Math.max(0.55, 1 - (fm.round - 1) * 0.09);
        const candidates = pool
          .filter((p) => (p.askingSalary * discount) <= availCapRoom)
          .sort((a, b) => calcOVR(b) - calcOVR(a));
        if (candidates.length > 0) {
          if (league.rng.chance(fm.round >= 2 ? 0.80 : 0.68)) {
            target = candidates[league.rng.int(0, Math.min(2, candidates.length - 1))];
          }
        }
      }

      offersMade += 1;
      if (!target) break;

      const idx = pool.findIndex((x) => x.id === target.id);
      if (idx === -1) break;
      const prevTeamId = target.prevTeamId;
      const isReSign = prevTeamId === team.id;
      const discount = Math.max(0.72, 1 - (fm.round - 1) * 0.06);
      const rawSal = Math.max(8000, Math.round((target.askingSalary * discount * league.rng.float(0.95, 1.08)) / 1000) * 1000);
      const cappedSal = availCapRoom > 8000 ? Math.min(rawSal, Math.floor(availCapRoom / 1000) * 1000) : Math.min(rawSal, 12000);

      if (!isReSign) {
        target.oneClubYears = 0;
        recalcAffectionOnTeamChange(target, team.id, league, 'FA');
        if (prevTeamId && target.faGrade) league.recordExternalFASigning?.(team.id, target.id);
      }
      const wasRelAi = Boolean(target.isReleasedFA || !target.faGrade);
      target.isReleasedFA = false;
      target.releasedInSeason = false;
      target.unemployedYears = 0;
      target.unemployedRetireTarget = null;
      target.teamId = team.id;
      target.faSignedYear = league.year;
      target.lastFaYear = league.year;
      target.salary = Math.max(4000, cappedSal);
      target.contractYears = fm.round >= 4 ? Math.min(2, target.askingYears) : target.askingYears;
      target.stats = createEmptyStats(league.year + 1, team.id);
      pool.splice(idx, 1);
      fm.signedByTeam[team.id] = signedCnt + 1;
      signedThisTurn += 1;

      const totalVal = target.salary * target.contractYears;
      target.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: target.contractYears, annualSalary: target.salary, totalValue: totalVal };
      league.recordContractHigh(target, target.salary, totalVal, { isNewDeal: true, years: target.contractYears });
      const tagTxt = isReSign ? '원소속 잔류' : '이적';
      const aiGradeTag = target.faGrade ? `${target.faGrade}` : '-';
      const aiGradeLbl = target.faGrade ? `${target.faGrade}등급` : '등급 없음';
      fm.transfers.unshift({
        round: fm.round, playerId: target.id, name: target.name, pos: target.pos, faGrade: target.faGrade || null,
        fromTeamId: prevTeamId || null, toTeamId: team.id, years: target.contractYears, totalVal, isReSign
      });
      lastActionMsg = `${team.short}, ${target.name}(${aiGradeTag}) ${target.contractYears}년 ${(totalVal / 10000).toFixed(1)}억 (${tagTxt})`;
      fm.log.unshift(`[${fm.round}R] ${lastActionMsg}`);
      league.addNews(`[FA ${tagTxt}] ${team.fullName}, ${target.name}(${aiGradeLbl})과 ${target.contractYears}년 ${(totalVal / 10000).toFixed(1)}억 원 계약.`, isReSign ? 'normal' : 'accent');

      if (!wasRelAi && target.faGrade && prevTeamId === league.userTeamId && team.id !== league.userTeamId) {
        const userTeam = league.getTeam(league.userTeamId);
        const prevSal = target.prevSalary || target.askingSalary;
        if (target.faGrade === 'A' || target.faGrade === 'B') {
          const protectLimit = target.faGrade === 'A' ? 20 : 25;
          const cashRate = target.faGrade === 'A' ? 2.0 : 1.0;
          const cash = Math.round(prevSal * cashRate);
          team.budget = Math.max(800000, team.budget - cash);
          userTeam.budget += cash;

          const rivalDom = league.getTeamPlayers(team.id)
            .filter((x) => x.id !== target.id && !x.isForeign && !x.isAsiaQuarter)
            .sort((a, b) => (calcOVR(b) + (b.age <= 24 ? 6 : 0)) - (calcOVR(a) + (a.age <= 24 ? 6 : 0)));
          const unprotected = rivalDom.slice(protectLimit);
          league.offseason.pendingUserCompPick = {
            faPlayerId: target.id,
            faName: target.name,
            faGrade: target.faGrade,
            signingTeamId: team.id,
            signingTeamName: team.fullName,
            signingTeamShort: team.short,
            protectLimit,
            cash,
            unprotectedIds: unprotected.map((x) => x.id)
          };
          return { roundDone: false, done: false, compPending: true, teamShort: team.short, msg: `${lastActionMsg} — 보상선수를 지명하세요!` };
        } else {
          const cash = Math.round(prevSal * 1.5);
          team.budget = Math.max(800000, team.budget - cash);
          userTeam.budget += cash;
          league.addNews(`[FA 보상금] ${team.short} 이적 ${target.name}(C등급) 보상금 ${(cash / 10000).toFixed(1)}억 원 수령.`, 'gold');
        }
      } else if (!wasRelAi && target.faGrade && prevTeamId && team.id !== prevTeamId) {
        autoResolveAIFACompensation(league, target, team, league.getTeam(prevTeamId));
      }
    }

    if (signedThisTurn === 0) {
      const rosterCount = league.getTeamPlayers(team.id).length;
      const signedCnt = fm.signedByTeam[team.id] || 0;
      const capStatus = calculateTeamCapStatus(league, team.id);
      const ownLeft = pool.filter((p) => p.prevTeamId === team.id).length;
      const noCapRoom = (capStatus.ceiling - capStatus.capPayroll) < 12000;
      const shouldWithdraw = rosterCount >= ROSTER_MAX_LIMIT
        || signedCnt >= 2
        || (noCapRoom && ownLeft === 0)
        || (fm.round >= 3 && ownLeft === 0 && league.rng.chance(0.55))
        || (fm.round >= 5 && league.rng.chance(0.8));
      if (shouldWithdraw && !fm.withdrawnTeams.includes(team.id)) {
        fm.withdrawnTeams.push(team.id);
        lastActionMsg = `${team.short} FA 시장 철수 선언`;
        fm.log.unshift(`[${fm.round}R] ${lastActionMsg}`);
      } else {
        lastActionMsg = `${team.short} 이번 라운드 관망`;
      }
    }
  }

  if (fm.log.length > 40) fm.log.length = 40;

  const queueDone = fm.aiTurnQueue.length === 0 || pool.length === 0;
  let userTurnNow = false;
  if (queueDone) {
    fm.aiTurnQueue = [];
    fm.currentAITeamId = null;

    if (pool.length === 0) {
      fm.awaitingUserAfterQueue = false;
      for (const t of league.teams) {
        if (!fm.withdrawnTeams.includes(t.id)) fm.withdrawnTeams.push(t.id);
      }
    } else if (fm.awaitingUserAfterQueue && !fm.withdrawnTeams.includes(league.userTeamId)) {
      fm.awaitingUserAfterQueue = false;
      fm.userOffersThisTurn = 0;
      fm.userFailedIdsThisTurn = [];
      userTurnNow = true;
    } else {
      fm.round += 1;
      fm.userOffersThisTurn = 0;
      fm.userFailedIdsThisTurn = [];
      fm.roundPreChecked = false;
      fm.awaitingUserAfterQueue = false;

      if (fm.withdrawnTeams.includes(league.userTeamId) && fm.round >= 10 && pool.length > 0) {
        resolveRemainingFreeAgents(league);
      }
      if (pool.length === 0) {
        for (const t of league.teams) {
          if (!fm.withdrawnTeams.includes(t.id)) fm.withdrawnTeams.push(t.id);
        }
      }
    }
  }

  return { roundDone: queueDone, userTurnNow, done: isFAMarketDone(league), compPending: false, teamShort: team?.short || '', msg: lastActionMsg };
}

export function stepAIFreeAgencyTurn(league, _maxUnused = 10) {
  prepareAIFARoundQueue(league);
  let guard = 0;
  while (guard < 12) {
    guard += 1;
    const res = stepSingleAIFATeam(league);
    if (res.compPending) return { signedList: [], withdrawnList: [], compPending: true, done: false };
    if (res.roundDone || res.done) return { signedList: [], withdrawnList: [], compPending: false, done: res.done };
  }
  return { signedList: [], withdrawnList: [], compPending: false, done: isFAMarketDone(league) };
}

export function withdrawUserFromFA(league) {
  const fm = ensureFAMarketState(league);
  const userTeam = league.getTeam(league.userTeamId);
  if (!fm.withdrawnTeams.includes(league.userTeamId)) {
    fm.withdrawnTeams.push(league.userTeamId);
    fm.log.unshift(`[${fm.round}R] ${userTeam?.short || '우리 구단'} FA 시장 철수 선언`);
  }
  // #17 유저가 철수해도 타 구단들을 즉시 강제 철수시키지 않고, 남은 AI 구단들이 서로 경쟁하며 모두 철수할 때까지 라이브 진행!
  if (isFAMarketDone(league)) {
    if ((league.offseason.faPool || []).length > 0) resolveRemainingFreeAgents(league);
    return { ok: true, compPending: false, done: true, msg: '모든 구단이 FA 시장을 마감했습니다. 다음 단계로 진행할 수 있습니다!' };
  }
  prepareAIFARoundQueue(league);
  return { ok: true, compPending: false, done: false, msg: '우리 구단 FA 철수 완료! 나머지 구단들이 모두 철수할 때까지 진행됩니다.' };
}

export function claimUserFACompensation(league, playerId = null) {
  const comp = league.offseason?.pendingUserCompPick;
  if (!comp) return { ok: false, msg: '진행 중인 보상선수 지명이 없습니다.' };
  const userTeam = league.getTeam(league.userTeamId);
  const rivalTeam = league.getTeam(comp.signingTeamId);

  let msg = '';
  if (playerId) {
    const claimed = league.getPlayer(playerId);
    if (!claimed || !comp.unprotectedIds.includes(playerId)) {
      return { ok: false, msg: '지명 가능한 보호 외 선수가 아닙니다.' };
    }
    claimed.teamId = league.userTeamId;
    claimed.oneClubYears = 0;
    recalcAffectionOnTeamChange(claimed, league.userTeamId, league, 'COMP');
    claimed.faCompYear = league.year + 1;
    claimed.entryPath = `${league.year + 1} FA 보상선수 입단 (${userTeam?.short || ''})`;
    const fm = ensureFAMarketState(league);
    fm.compTransfers.unshift({
      round: fm.round, playerId: claimed.id, name: claimed.name, pos: claimed.pos,
      fromTeamId: comp.signingTeamId, toTeamId: league.userTeamId, faName: comp.faName, faGrade: comp.faGrade, cash: comp.cash
    });
    msg = `${comp.signingTeamShort}에서 ${claimed.name} 선수를 FA 보상선수로 영입했습니다!`;
    league.addNews(`[FA 보상선수 영입] ${userTeam.fullName}, ${comp.faName} 보상선수로 ${comp.signingTeamShort} ${claimed.name} 지명!`, 'gold');
  } else {
    // 실제 KBO 규정: 보상선수 미지명 시 추가 보상금 +100% (A등급 총 300%, B등급 총 200%)
    const extraCash = comp.faGrade === 'B' ? Math.round(comp.cash) : Math.round(comp.cash * 0.5);
    if (rivalTeam) rivalTeam.budget = Math.max(800000, rivalTeam.budget - extraCash);
    userTeam.budget += extraCash;
    msg = `보상선수 대신 추가 보상금 ${(extraCash / 10000).toFixed(1)}억 원을 수령했습니다.`;
  }

  league.offseason.pendingUserCompPick = null;
  return { ok: true, msg };
}

export function resolveRemainingFreeAgents(league) {
  if (league.offseason.pendingUserCompPick) {
    const firstId = league.offseason.pendingUserCompPick.unprotectedIds?.[0] || null;
    claimUserFACompensation(league, firstId);
  }
  const pool = league.offseason.faPool || [];
  const fm = ensureFAMarketState(league);
  for (const p of pool) {
    // 방출·무등급 자유계약 선수는 기량이 낮으면 강제 계약시키지 않고 무소속 유지 (1~5년 내 자연 은퇴!)
    if ((p.isReleasedFA || !p.faGrade) && calcOVR(p) < 62 && league.rng.chance(0.75)) {
      p.teamId = null;
      continue;
    }
    const candidates = league.teams
      .filter((t) => t.id !== league.userTeamId && league.getTeamPlayers(t.id).length < ROSTER_MAX_LIMIT)
      .map((t) => {
        const cap = calculateTeamCapStatus(league, t.id);
        return { t, room: cap.ceiling - cap.capPayroll };
      })
      .sort((a, b) => b.room - a.room);
    let chosen = null;
    let chosenRoom = 0;
    const prevEntry = p.prevTeamId && p.prevTeamId !== league.userTeamId ? candidates.find((c) => c.t.id === p.prevTeamId) : null;
    if (prevEntry && prevEntry.room > 10000 && league.rng.chance(0.75)) {
      chosen = prevEntry.t;
      chosenRoom = prevEntry.room;
    } else if (candidates.length > 0) {
      const affordable = candidates.filter((c) => c.room > 10000);
      const pickList = affordable.length > 0 ? affordable : candidates;
      const pick = pickList[league.rng.int(0, Math.min(2, pickList.length - 1))];
      chosen = pick.t;
      chosenRoom = pick.room;
    } else if (p.prevTeamId) {
      chosen = league.getTeam(p.prevTeamId);
    }
    if (chosen) {
      const isReSign = chosen.id === p.prevTeamId;
      if (!isReSign) {
        p.oneClubYears = 0;
        recalcAffectionOnTeamChange(p, chosen.id, league, 'FA');
      }
      const wasRelEnd = Boolean(p.isReleasedFA || !p.faGrade);
      p.isReleasedFA = false;
      p.releasedInSeason = false;
      p.unemployedYears = 0;
      p.unemployedRetireTarget = null;
      p.teamId = chosen.id;
      p.faSignedYear = league.year;
      p.lastFaYear = league.year;
      const rawSal = Math.max(4000, Math.round((p.askingSalary * league.rng.float(0.68, 0.92)) / 1000) * 1000);
      p.salary = chosenRoom > 8000 ? Math.min(rawSal, Math.floor(chosenRoom / 1000) * 1000) : Math.min(rawSal, 12000);
      p.contractYears = Math.min(p.askingYears, 3);
      p.stats = createEmptyStats(league.year + 1, chosen.id);
      const finTot = p.salary * p.contractYears;
      p.contractDeal = { type: 'FA', signedYear: league.year, startYear: league.year + 1, totalYears: p.contractYears, annualSalary: p.salary, totalValue: finTot };
      league.recordContractHigh(p, p.salary, finTot, { isNewDeal: true, years: p.contractYears });
      fm.transfers.unshift({
        round: fm.round, playerId: p.id, name: p.name, pos: p.pos, faGrade: p.faGrade || null,
        fromTeamId: p.prevTeamId || null, toTeamId: chosen.id, years: p.contractYears, totalVal: p.salary * p.contractYears, isReSign
      });
      if (!wasRelEnd && p.faGrade && p.prevTeamId && !isReSign) {
        autoResolveAIFACompensation(league, p, chosen, league.getTeam(p.prevTeamId));
      }
      fm.log.unshift(`[마감] ${chosen.short}, ${p.name}(${p.faGrade || '-'}) ${p.contractYears}년 계약 (${isReSign ? '잔류' : '영입'})`);
    }
  }
  league.offseason.faPool = [];
  for (const t of league.teams) {
    if (!fm.withdrawnTeams.includes(t.id)) fm.withdrawnTeams.push(t.id);
  }
  manageAISalaryCap(league);
}

export function runSpringCamp(league) {
  const active = league.players.filter((p) => p.teamId);
  const leagueAvgOvr = active.length > 0
    ? active.reduce((s, p) => s + calcOVR(p), 0) / active.length
    : 65;

  const captainEffects = {};
  for (const t of league.teams) {
    captainEffects[t.id] = league.getTeamCaptainEffect ? league.getTeamCaptainEffect(t.id) : null;
  }

  const userReports = [];
  for (const p of league.players) {
    const mgr = p.teamId ? league.getTeamManager(p.teamId) : null;
    const cEff = p.teamId ? captainEffects[p.teamId] : null;
    const isCaptain = !!(p.teamId && league.isPlayerCaptain?.(p.id, p.teamId));
    const rep = applyOffseasonDevelopment(p, mgr, league.rng, { leagueAvgOvr, captainEffect: cEff, isCaptain });
    if (p.teamId === league.userTeamId && Math.abs(rep.diff) >= 1) {
      userReports.push({ id: p.id, name: p.name, pos: p.pos, age: p.age, ...rep });
    }
    if (p.teamId === league.userTeamId && p.tradeRequested) {
      league.addNews(`[트레이드 요청] ${p.name}(${p.pos})이 팀 내 입지와 애정도 하락을 이유로 자진 트레이드를 요청했습니다!`, 'warn');
    }
  }

  // Hard cap safety: 리그 전체 평균 OVR은 85.0을 절대 넘지 않도록 자동 보정!
  const postActive = league.players.filter((p) => p.teamId);
  let postAvg = postActive.length > 0 ? postActive.reduce((s, p) => s + calcOVR(p), 0) / postActive.length : 65;
  let guard = 0;
  while (postAvg > 84.8 && guard < 6) {
    guard += 1;
    for (const p of postActive) {
      const r = p.ratings;
      for (const k of Object.keys(r)) {
        if (typeof r[k] === 'number' && r[k] > 35) r[k] -= 1;
      }
    }
    postAvg = postActive.reduce((s, p) => s + calcOVR(p), 0) / postActive.length;
  }

  userReports.sort((a, b) => b.diff - a.diff);
  league.offseason.springReport = userReports;
  return userReports;
}

// --- 8. ASYNC MLB THE SHOW STYLE TRADE NEGOTIATION (Up to 3 teams, 4 players each, Picks & Cash + AI Direction & Multi-Round Counter!) ---

// #5 지명권 1R/2R/3R 가치 각 +80 상향, 현금 1억(=10000만원)당 10점 (= cash / 1000)
export const TRADE_PICK_VALUE = { '1R': 225, '2R': 155, '3R': 118 };

export function getTradeDeadlineDay(league) {
  const sg = league?.seasonGames || 144;
  return sg >= 144 ? 100 : Math.round(sg * 0.70);
}

export function submitTradeNegotiation(league, {
  partnerId,
  thirdTeamId = null,
  userPlayerIds = [],
  partnerPlayerIds = [],
  thirdPlayerIds = [],
  userPicks = [],    // ['1R', '2R']
  partnerPicks = [],
  cashFromUser = 0,  // 만원 (positive = user pays partner, negative = partner pays user)
  existingNegId = null
}) {
  const deadline = getTradeDeadlineDay(league);
  if ((league.phase === 'REGULAR' && league.currentDay > deadline) || league.phase === 'POSTSEASON') {
    return { ok: false, msg: '트레이드 마감일이 지나 이번 시즌에는 새 트레이드 요청을 보낼 수 없습니다.' };
  }
  if (league.phase === 'REGULAR' && league.currentDay >= deadline && existingNegId) {
    return { ok: false, msg: '트레이드 마감일 당일에는 수정 역제안(카운터)이 불가하며 수락 또는 거절만 가능합니다.' };
  }
  if (!userPlayerIds.length && !userPicks.length && cashFromUser <= 0) {
    return { ok: false, msg: '우리 구단이 보낼 선수, 지명권 또는 현금을 선택하세요.' };
  }
  if (!partnerPlayerIds.length && !thirdPlayerIds.length && !partnerPicks.length) {
    return { ok: false, msg: '상대 구단에서 받을 선수나 지명권을 선택하세요.' };
  }
  if (userPlayerIds.length > 4 || partnerPlayerIds.length > 4 || thirdPlayerIds.length > 4) {
    return { ok: false, msg: '구단당 최대 4명까지 포함할 수 있습니다.' };
  }

  // #10 캡틴(주장) 및 외국인/아시아쿼터 선수 트레이드 절대 불가!
  for (const pid of [...userPlayerIds, ...partnerPlayerIds, ...thirdPlayerIds]) {
    const tp = league.getPlayer(pid);
    if (!tp) continue;
    if (tp.isForeign || tp.isAsiaQuarter) {
      return { ok: false, msg: `${tp.name} 선수는 외국인/아시아쿼터 선수로 트레이드할 수 없습니다.` };
    }
    if (league.isPlayerCaptain?.(tp.id, tp.teamId)) {
      return { ok: false, msg: `${tp.name} 선수는 팀 캡틴(주장)으로 트레이드할 수 없습니다.` };
    }
  }

  league.pendingTrades = league.pendingTrades || [];

  // 이미 진행 중인 트레이드 요청이 있으면 다른 새 요청 불가! (기존 카운터 수정 역제안만 허용)
  if (!existingNegId) {
    const activeExisting = league.pendingTrades.find((n) => ['PENDING', 'ACCEPTED', 'COUNTER'].includes(n.status));
    if (activeExisting) {
      return { ok: false, msg: '이미 진행 중인 트레이드 요청이 있습니다. 기존 협상을 먼저 완료하거나 철회해 주세요.' };
    }
  }

  // 지명권 보유 여부 검증 (이미 양도한 지명권 중복 요청 차단!)
  for (const pk of userPicks) {
    if (league.hasOwnDraftPick && !league.hasOwnDraftPick(league.userTeamId, pk)) {
      return { ok: false, msg: `우리 구단은 ${pk} 지명권을 보유하고 있지 않습니다.` };
    }
  }
  for (const pk of partnerPicks) {
    if (league.hasOwnDraftPick && !league.hasOwnDraftPick(partnerId, pk)) {
      return { ok: false, msg: `${league.getTeam(partnerId)?.short || '상대'} 구단은 ${pk} 지명권을 보유하고 있지 않습니다.` };
    }
  }

  // 기존 카운터 협상에 대한 유저 수정 역제안 처리!
  if (existingNegId) {
    const existing = league.pendingTrades.find((n) => n.id === existingNegId && n.status === 'COUNTER');
    if (existing) {
      existing.userPlayerIds = [...userPlayerIds];
      existing.partnerPlayerIds = [...partnerPlayerIds];
      existing.thirdPlayerIds = [...thirdPlayerIds];
      existing.userPicks = [...userPicks];
      existing.partnerPicks = [...partnerPicks];
      existing.cashFromUser = Number(cashFromUser || 0);
      existing.counterOffer = null;
      existing.counterCashAdd = 0;
      existing.counterCount = (existing.counterCount || 1) + 1;
      const waitDays = league.phase === 'REGULAR' ? league.rng.int(1, 2) : 0;
      existing.daysLeft = waitDays;
      existing.totalDaysElapsed = (existing.totalDaysElapsed || 0) + waitDays + 1;
      existing.status = 'PENDING';
      existing.responseMsg = `${league.getTeam(existing.partnerId)?.short} 프런트가 수정 제안(${existing.counterCount}차 협상)을 재검토 중입니다...`;
      if (existing.daysLeft === 0) evaluateSingleNegotiation(league, existing);
      return {
        ok: true,
        negotiation: existing,
        msg: existing.daysLeft > 0
          ? `${league.getTeam(existing.partnerId).short}에 수정 역제안을 보냈습니다. (${existing.daysLeft}일 후 답변)`
          : existing.responseMsg
      };
    }
  }

  const isDeadlineToday = league.phase === 'REGULAR' && league.currentDay >= deadline;
  const waitDays = (league.phase === 'REGULAR' && !isDeadlineToday) ? league.rng.int(1, 3) : 0;
  const neg = {
    id: league.nextId('TR'),
    createdYear: league.year,
    createdDay: league.currentDay || 0,
    daysLeft: waitDays,
    totalDaysElapsed: waitDays,
    counterCount: 0,
    status: 'PENDING', // 'PENDING' | 'ACCEPTED' | 'COUNTER' | 'REJECTED' | 'COMPLETED'
    partnerId,
    thirdTeamId,
    userPlayerIds: [...userPlayerIds],
    partnerPlayerIds: [...partnerPlayerIds],
    thirdPlayerIds: [...thirdPlayerIds],
    userPicks: [...userPicks],
    partnerPicks: [...partnerPicks],
    cashFromUser: Number(cashFromUser || 0),
    responseMsg: '상대 구단 프런트에서 제안을 검토 중입니다... (1~3일 소요)',
    counterCashAdd: 0,
    counterOffer: null
  };

  league.pendingTrades.unshift(neg);

  if (neg.daysLeft === 0) {
    evaluateSingleNegotiation(league, neg, { noCounter: isDeadlineToday });
  }
  return {
    ok: true,
    negotiation: neg,
    msg: neg.daysLeft > 0
      ? `${league.getTeam(partnerId).short} 구단에 트레이드 협상을 제안했습니다. (${neg.daysLeft}일 후 답변 도착)`
      : neg.responseMsg
  };
}

export function processPendingTradesDaily(league) {
  const deadline = getTradeDeadlineDay(league);
  const isDeadlineNow = league.phase === 'REGULAR' && league.currentDay >= deadline;
  if (league.incomingTradeOffers?.length) {
    for (const offer of league.incomingTradeOffers) {
      if (offer.status !== 'OPEN') continue;
      if (league.phase === 'REGULAR' && league.currentDay > deadline) {
        offer.status = 'EXPIRED';
        continue;
      }
      offer.daysLeft = (offer.daysLeft ?? 6) - 1;
      if (offer.daysLeft <= 0) {
        offer.status = 'EXPIRED';
      }
    }
    league.incomingTradeOffers = league.incomingTradeOffers.filter((o) => o.status === 'OPEN');
  }
  if (!league.pendingTrades?.length) return;
  for (const neg of league.pendingTrades) {
    if (neg.status === 'COUNTER') {
      if (league.phase === 'REGULAR' && league.currentDay > deadline) {
        neg.status = 'REJECTED';
        neg.responseMsg = `${league.getTeam(neg.partnerId)?.short || '상대'} 단장: "트레이드 마감 시간이 지나 협상이 종료되었습니다."`;
        continue;
      }
      neg.totalDaysElapsed = (neg.totalDaysElapsed || 0) + 1;
      if (neg.totalDaysElapsed >= 10) {
        neg.status = 'REJECTED';
        neg.responseMsg = `${league.getTeam(neg.partnerId)?.short || '상대'} 단장: "답변이 너무 지연되어 트레이드를 최종 철회합니다."`;
      }
      continue;
    }
    if (neg.status !== 'PENDING') continue;
    neg.daysLeft -= 1;
    // #6 트레이드 마감일(100경기째) 도달 시 남은 일수와 무관하게 즉시 최종 답변!
    if (neg.daysLeft <= 0 || isDeadlineNow) {
      neg.daysLeft = 0;
      evaluateSingleNegotiation(league, neg, { noCounter: isDeadlineNow });
    }
  }
}

export function evaluateSingleNegotiation(league, neg, { noCounter = false } = {}) {
  const standings = league.getStandings();
  const partner = league.getTeam(neg.partnerId);
  const partnerRank = standings.findIndex((t) => t.id === neg.partnerId) + 1;
  const partnerWindow = partnerRank <= 4 ? 'CONTEND' : partnerRank >= 8 ? 'REBUILD' : 'BALANCED';
  const windowKo = partnerWindow === 'CONTEND' ? '윈나우' : partnerWindow === 'REBUILD' ? '리빌딩' : '전력균형';

  const uPlayers = neg.userPlayerIds.map((id) => league.getPlayer(id)).filter(Boolean);
  const pPlayers = neg.partnerPlayerIds.map((id) => league.getPlayer(id)).filter(Boolean);
  const tPlayers = neg.thirdPlayerIds.map((id) => league.getPlayer(id)).filter(Boolean);

  // 상대 팀 포지션별 현재 최상위 전력 체크 (포지션 니즈 반영!)
  const partnerRoster = league.getTeamPlayers(neg.partnerId);
  const partnerPosMax = {};
  for (const pos of ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']) {
    const arr = partnerRoster.filter((x) => x.pos === pos).sort((a, b) => calcOVR(b) - calcOVR(a));
    partnerPosMax[pos] = arr[0] ? calcOVR(arr[0]) : 50;
  }
  const partnerCap = calculateTeamCapStatus(league, neg.partnerId);

  // One-club franchise resistance + 윈나우/리빌딩 방향성 정합성!
  let franchiseResist = 1.0;
  let directionFitNote = '';
  for (const p of [...pPlayers, ...tPlayers]) {
    const ovr = calcOVR(p);
    if ((p.oneClubYears || 0) >= 6 && (p.affection || 60) >= 65) franchiseResist += 0.14;
    if (partnerWindow === 'CONTEND' && ovr >= 76) {
      franchiseResist += 0.12; // 우승 경쟁 팀은 핵심 즉시전력 이탈에 강한 저항
    }
    if (partnerWindow === 'REBUILD' && p.age <= 24 && ['S', 'A'].includes(p.potentialTier)) {
      franchiseResist += 0.18; // 리빌딩 팀은 S/A급 젊은 코어 유망주 방출 극도로 꺼림
    }
    if (partnerWindow === 'REBUILD' && p.age >= 31) {
      franchiseResist -= 0.10; // 리빌딩 팀은 노장 정리 의향 높음
    }
  }
  franchiseResist = clamp(franchiseResist, 0.80, 1.55);

  const pickMult = partnerWindow === 'REBUILD' ? 1.18 : partnerWindow === 'CONTEND' ? 0.88 : 1.0;
  const evalIncomingPlayer = (p) => {
    let v = evaluateTradeValue(p, partnerWindow);
    const ovr = calcOVR(p);
    // 포지션 취약점 보강 시 가산
    if ((partnerPosMax[p.pos] || 60) < 66 && ovr >= 64) v *= 1.12;
    // 이미 강한 포지션 중복 시 소폭 감산
    else if ((partnerPosMax[p.pos] || 60) >= 78 && ovr < 74) v *= 0.88;
    // 상대 구단이 샐러리캡 초과 상태인데 고액 연봉자 떠넘기면 감점
    if (partnerCap.overAmount > 0 && p.salary >= 45000) v *= 0.85;
    return v;
  };

  // 윈나우 팀이 핵심 주전을 내주는데 유망주/픽만 받으려 하면 방향성 불일치 패널티!
  const givingWinNowStar = pPlayers.some((p) => calcOVR(p) >= 76);
  const gettingWinNowHelp = uPlayers.some((p) => calcOVR(p) >= 72);
  let directionPenalty = 1.0;
  if (partnerWindow === 'CONTEND' && givingWinNowStar && !gettingWinNowHelp) {
    directionPenalty = 1.16;
    directionFitNote = '우승 경쟁 중인 만큼 즉시전력 보강이 필요합니다. ';
  } else if (partnerWindow === 'REBUILD' && pPlayers.some((p) => p.age <= 24 && ['S', 'A'].includes(p.potentialTier)) && !uPlayers.some((p) => p.age <= 24) && neg.userPicks.length === 0) {
    directionPenalty = 1.18;
    directionFitNote = '리빌딩 기조상 젊은 유망주나 상위 지명권이 포함되어야 합니다. ';
  }

  const incomingVal =
    uPlayers.reduce((s, p) => s + evalIncomingPlayer(p), 0) +
    neg.userPicks.reduce((s, pk) => s + (TRADE_PICK_VALUE[pk] || 118) * pickMult, 0) +
    Math.max(0, neg.cashFromUser) / 1000;

  const outgoingVal = (
    pPlayers.reduce((s, p) => s + evaluateTradeValue(p, partnerWindow), 0) +
    tPlayers.reduce((s, p) => s + evaluateTradeValue(p, 'BALANCED'), 0) * 0.95 +
    neg.partnerPicks.reduce((s, pk) => s + (TRADE_PICK_VALUE[pk] || 118) * pickMult, 0) +
    Math.max(0, -neg.cashFromUser) / 1000
  ) * franchiseResist * directionPenalty;

  const repDiscount = (league.gm.reputation - 50) * 0.0015;
  const threshold = outgoingVal * clamp(1.05 - repDiscount, 0.96, 1.12);
  const gap = Math.max(0, threshold - incomingVal);

  // 카운터를 너무 많이 주고받거나 시간이 질질 끌리거나 마감일 당일(noCounter)에는 역제안 없이 수락/거절만!
  const countersSoFar = neg.counterCount || 0;
  const isDeadlineDay = noCounter || (league.phase === 'REGULAR' && league.currentDay >= getTradeDeadlineDay(league));
  const tooDraggedOut = isDeadlineDay || countersSoFar >= 3 || (neg.totalDaysElapsed || 0) >= 8;

  if (incomingVal >= threshold) {
    neg.status = 'ACCEPTED';
    neg.counterOffer = null;
    neg.counterCashAdd = 0;
    neg.responseMsg = `${partner.short} 단장 (${windowKo}): "우리 구단 방향성과 잘 맞는 조건입니다! 최종 승인하시면 바로 체결하겠습니다."`;
    league.addNews(`[트레이드 합의 도착] ${partner.short} 구단이 우리 측 트레이드 제안을 수락했습니다! 프런트에서 최종 체결하세요.`, 'gold');
  } else if (!tooDraggedOut && incomingVal >= threshold * 0.72) {
    // AI가 구단 상황·방향성에 맞춰 지명권 / 선수 / 현금 중 하나로 역제안(Counter-Offer) 생성!
    neg.status = 'COUNTER';
    neg.counterCount = countersSoFar + 1;
    const availUserPicks = ['3R', '2R', '1R'].filter((pk) => !neg.userPicks.includes(pk) && (!league.hasOwnDraftPick || league.hasOwnDraftPick(league.userTeamId, pk)));
    const userNotIncluded = league.getTeamPlayers(league.userTeamId)
      .filter((p) => !neg.userPlayerIds.includes(p.id) && !p.isForeign && !p.isAsiaQuarter && !league.isPlayerCaptain?.(p.id, league.userTeamId));

    let counterOffer = null;
    // 1) 리빌딩 팀이거나 갭이 픽 가치와 맞으면 지명권 추가 요구
    if (availUserPicks.length > 0 && (partnerWindow === 'REBUILD' || gap >= 90)) {
      const pickChoice = availUserPicks.find((pk) => (TRADE_PICK_VALUE[pk] * pickMult) >= gap * 0.78) || availUserPicks[availUserPicks.length - 1];
      if (pickChoice && (TRADE_PICK_VALUE[pickChoice] * pickMult) <= gap * 2.1) {
        counterOffer = { type: 'PICK', addPick: pickChoice };
        neg.counterCashAdd = 0;
        neg.responseMsg = `${partner.short} 단장 (${windowKo}): "${directionFitNote}조건이 거의 맞습니다. 신인 ${pickChoice} 지명권만 추가해 주시면 바로 합의하겠습니다."`;
      }
    }
    // 2) 선수 추가 역제안 (우리 로스터에서 갭에 맞는 유망주/즉시전력 1명 요청)
    if (!counterOffer && neg.userPlayerIds.length < 4 && userNotIncluded.length > 0 && gap >= 45) {
      const pool = userNotIncluded
        .map((p) => ({ p, v: evaluateTradeValue(p, partnerWindow) }))
        .filter((x) => x.v >= gap * 0.65 && x.v <= gap * 1.55)
        .sort((a, b) => Math.abs(a.v - gap) - Math.abs(b.v - gap));
      const pickP = pool[0]?.p;
      if (pickP) {
        counterOffer = { type: 'PLAYER', addPlayerId: pickP.id, addPlayerName: pickP.name, addPlayerPos: pickP.pos };
        neg.counterCashAdd = 0;
        neg.responseMsg = `${partner.short} 단장 (${windowKo}): "${directionFitNote}${pickP.name}(${pickP.pos}, ${pickP.age}세) 선수를 패키지에 포함해 주시면 바로 수락하겠습니다."`;
      }
    }
    // 3) 현금 추가 역제안 (1억당 10점 기준)
    if (!counterOffer) {
      const gapCash = Math.round((gap * 1100) / 5000) * 5000;
      const addCash = Math.max(5000, Math.min(250000, gapCash));
      counterOffer = { type: 'CASH', addCash };
      neg.counterCashAdd = addCash;
      neg.responseMsg = `${partner.short} 단장 (${windowKo}): "${directionFitNote}조금 아쉽습니다. 현금 ${(addCash / 10000).toFixed(1)}억 원을 추가해 주시면 바로 합의하겠습니다."`;
    }

    neg.counterOffer = counterOffer;
    league.addNews(`[트레이드 역제안] ${partner.short} 구단에서 수정 제안(${neg.counterCount}차)이 도착했습니다.`, 'accent');
  } else {
    neg.status = 'REJECTED';
    neg.counterOffer = null;
    neg.responseMsg = tooDraggedOut
      ? `${partner.short} 단장: "카운터 협상이 너무 길어지고 이견이 좁혀지지 않아 트레이드를 최종 결렬합니다."`
      : `${partner.short} 단장 (${windowKo}): "${directionFitNote}${franchiseResist > 1.08 ? '핵심 자원을 내주기엔 ' : ''}가치와 팀 방향성이 맞지 않아 협상을 종료합니다."`;
  }
}

export function finalizeAcceptedTrade(league, negId, acceptCounter = false) {
  const neg = (league.pendingTrades || []).find((n) => n.id === negId);
  if (!neg || !['ACCEPTED', 'COUNTER'].includes(neg.status)) {
    return { ok: false, msg: '체결 가능한 협상이 아닙니다.' };
  }

  const userTeam = league.getTeam(league.userTeamId);
  const partnerTeam = league.getTeam(neg.partnerId);
  const co = acceptCounter ? neg.counterOffer : null;
  const finalUserIds = [...neg.userPlayerIds];
  const finalUserPicks = [...neg.userPicks];
  let totalCash = neg.cashFromUser;

  if (acceptCounter) {
    if (co?.type === 'PLAYER' && co.addPlayerId && !finalUserIds.includes(co.addPlayerId)) {
      finalUserIds.push(co.addPlayerId);
    } else if (co?.type === 'PICK' && co.addPick && !finalUserPicks.includes(co.addPick)) {
      finalUserPicks.push(co.addPick);
    } else {
      totalCash += (co?.addCash ?? neg.counterCashAdd ?? 0);
    }
  }

  const snapshotTradeSplit = (p, oldTeamId) => {
    if (league.phase !== 'REGULAR' || !oldTeamId) return;
    const played = isPitcher(p.pos) ? (p.stats?.pg || 0) > 0 : (p.stats?.g || 0) > 0;
    if (!played) return;
    p.seasonTeamSplits = p.seasonTeamSplits || [];
    const prevSum = createEmptyStats(league.year, null);
    for (const sp of p.seasonTeamSplits) mergeStatsInto(prevSum, sp.stats);
    const seg = createEmptyStats(league.year, oldTeamId);
    for (const k of Object.keys(seg)) {
      if (typeof p.stats[k] === 'number' && typeof prevSum[k] === 'number') {
        seg[k] = Math.max(0, Number((p.stats[k] - prevSum[k]).toFixed(2)));
      }
    }
    const segPlayed = isPitcher(p.pos) ? seg.pg > 0 : seg.g > 0;
    if (segPlayed) {
      p.seasonTeamSplits.push({ teamId: oldTeamId, teamShort: league.getTeam(oldTeamId)?.short || '-', stats: seg });
    }
  };

  // 체결 직전 양측 선수 유효성 재검증 (협상 도중 은퇴/이적/FA/주장 지정 등으로 상태가 바뀐 경우 유령 트레이드 차단!)
  const userPlayersValid = finalUserIds.map((id) => league.getPlayer(id)).filter((p) => isTradeableDomestic(league, p, league.userTeamId));
  const partnerPlayersValid = (neg.partnerPlayerIds || []).map((id) => league.getPlayer(id)).filter((p) => isTradeableDomestic(league, p, neg.partnerId));
  const thirdPlayersValid = (neg.thirdPlayerIds || []).map((id) => league.getPlayer(id)).filter((p) => isTradeableDomestic(league, p, neg.thirdTeamId));
  if (
    userPlayersValid.length !== finalUserIds.length ||
    partnerPlayersValid.length !== (neg.partnerPlayerIds || []).length ||
    thirdPlayersValid.length !== (neg.thirdPlayerIds || []).length
  ) {
    league.pendingTrades = (league.pendingTrades || []).filter((n) => n.id !== negId);
    return { ok: false, msg: '포함된 선수의 상태(이적·은퇴·주장 지정 등)가 변경되어 트레이드 협상이 취소되었습니다.' };
  }

  // 지명권 보유 여부 최종 재검증
  for (const pk of finalUserPicks) {
    if (league.hasOwnDraftPick && !league.hasOwnDraftPick(league.userTeamId, pk)) {
      league.pendingTrades = (league.pendingTrades || []).filter((n) => n.id !== negId);
      return { ok: false, msg: `우리 구단의 ${pk} 지명권이 이미 양도되어 트레이드 협상이 취소되었습니다.` };
    }
  }
  for (const pk of neg.partnerPicks || []) {
    if (league.hasOwnDraftPick && !league.hasOwnDraftPick(neg.partnerId, pk)) {
      league.pendingTrades = (league.pendingTrades || []).filter((n) => n.id !== negId);
      return { ok: false, msg: `${partnerTeam?.short || '상대'} 구단의 ${pk} 지명권이 이미 양도되어 트레이드 협상이 취소되었습니다.` };
    }
  }

  const uNames = [];
  const pNames = [];
  for (const p of userPlayersValid) {
    snapshotTradeSplit(p, p.teamId);
    p.teamId = neg.partnerId; p.oneClubYears = 0; p.tradeRequested = false; p.preFACooldownGames = 0;
    recalcAffectionOnTeamChange(p, neg.partnerId, league, 'TRADE');
    uNames.push(p.name);
  }
  for (const p of [...partnerPlayersValid, ...thirdPlayersValid]) {
    snapshotTradeSplit(p, p.teamId);
    p.teamId = league.userTeamId; p.oneClubYears = 0; p.tradeRequested = false; p.preFACooldownGames = 0;
    recalcAffectionOnTeamChange(p, league.userTeamId, league, 'TRADE');
    pNames.push(p.name);
  }
  for (const pk of finalUserPicks) league.transferDraftPick?.(league.userTeamId, pk, neg.partnerId);
  for (const pk of neg.partnerPicks || []) league.transferDraftPick?.(neg.partnerId, pk, league.userTeamId);
  if (totalCash !== 0) {
    userTeam.budget = Math.max(600000, userTeam.budget - totalCash);
    partnerTeam.budget = Math.max(600000, partnerTeam.budget + totalCash);
  }

  neg.status = 'COMPLETED';
  league.trimTeamToRosterLimit?.(neg.partnerId);

  const packTradePlayer = (p) => ({ id: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p) });
  const tradeSides = [
    {
      teamId: league.userTeamId,
      teamShort: userTeam.short,
      received: [...partnerPlayersValid, ...thirdPlayersValid].map(packTradePlayer),
      picks: [...(neg.partnerPicks || [])],
      cash: totalCash < 0 ? Math.abs(totalCash) : 0
    },
    {
      teamId: neg.partnerId,
      teamShort: partnerTeam.short,
      received: userPlayersValid.map(packTradePlayer),
      picks: [...finalUserPicks],
      cash: totalCash > 0 ? totalCash : 0
    }
  ];
  if (neg.thirdTeamId) {
    const t3 = league.getTeam(neg.thirdTeamId);
    tradeSides.push({ teamId: neg.thirdTeamId, teamShort: t3?.short || '', received: [], picks: [], cash: 0 });
  }
  league.recordTradeHistory?.({ isAIOnly: false, sides: tradeSides });

  const pickTxt = [...finalUserPicks.map((x) => `우리${x}`), ...neg.partnerPicks.map((x) => `상대${x}`)].join(',');
  league.addNews(
    `[트레이드 체결] ${userTeam.short}(${uNames.join(',') || '픽/현금'}) ↔ ${partnerTeam.short}${neg.thirdTeamId ? `·${league.getTeam(neg.thirdTeamId)?.short}` : ''}(${pNames.join(',') || '픽/현금'})${pickTxt ? ` [${pickTxt}]` : ''}${totalCash ? ` 현금 ${(Math.abs(totalCash) / 10000).toFixed(1)}억` : ''}`,
    'gold'
  );
  return { ok: true, msg: '트레이드가 공식 체결되었습니다!' };
}

// AI former team selects best unprotected player based on team window (CONTEND vs REBUILD) & position needs
export function resolveFACompensationPick(league) {
  const comp = league.offseason?.pendingFAComp;
  if (!comp) return { ok: false, msg: '진행 중인 FA 보상선수 지정이 없습니다.' };

  const protSet = new Set(comp.protectedIds);
  protSet.add(comp.faPlayerId); // Newly signed FA cannot be claimed back

  const unprotected = league.getTeamPlayers(league.userTeamId)
    .filter((p) => !p.isForeign && !p.isAsiaQuarter && !protSet.has(p.id));

  const standings = league.getStandings();
  const rivalRank = standings.findIndex((t) => t.id === comp.prevTeamId) + 1;
  const rivalWindow = rivalRank <= 4 ? 'CONTEND' : rivalRank >= 8 ? 'REBUILD' : 'BALANCED';

  // Check rival's weakest position
  const rivalPlayers = league.getTeamPlayers(comp.prevTeamId);
  const posAvg = {};
  for (const pos of ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']) {
    const arr = rivalPlayers.filter((x) => x.pos === pos).sort((a, b) => calcOVR(b) - calcOVR(a));
    posAvg[pos] = arr[0] ? calcOVR(arr[0]) : 45;
  }

  unprotected.sort((a, b) => {
    const score = (p) => {
      let s = evaluateTradeValue(p, rivalWindow);
      if ((posAvg[p.pos] || 60) < 62) s *= 1.18; // positional need boost!
      return s;
    };
    return score(b) - score(a);
  });

  const claimed = unprotected[0] || null;
  let msg = '';
  if (claimed) {
    claimed.teamId = comp.prevTeamId;
    claimed.oneClubYears = 0;
    claimed.faCompYear = league.year + 1;
    claimed.entryPath = `${league.year + 1} FA 보상선수 이적 (${league.getTeam(comp.prevTeamId)?.short || ''})`;
    const fm = ensureFAMarketState(league);
    fm.compTransfers.unshift({
      round: fm.round, playerId: claimed.id, name: claimed.name, pos: claimed.pos,
      fromTeamId: league.userTeamId, toTeamId: comp.prevTeamId, faName: comp.faName, faGrade: comp.faGrade, cash: comp.cash
    });
    const reason = rivalWindow === 'REBUILD' ? '유망주 보강 차원' : rivalWindow === 'CONTEND' ? '즉시전력 보강 차원' : '전력 균형 차원';
    msg = `${comp.prevTeamName} 구단이 ${reason}으로 보호선수 외 ${claimed.name} 선수를 FA 보상선수로 지명했습니다!`;
    league.addNews(`[FA 보상선수] ${comp.prevTeamName}, ${comp.faName} 보상선수로 ${claimed.name} 지명!`, 'warn');
  } else {
    msg = '지명 가능한 보상선수가 없어 현금 보상으로 종료되었습니다.';
  }

  league.offseason.pendingFAComp = null;
  return { ok: true, claimed, msg };
}

function recordMidSeasonTradeSplit(league, p, oldTeamId) {
  if (league.phase !== 'REGULAR' || !oldTeamId) return;
  const played = isPitcher(p.pos) ? (p.stats?.pg || 0) > 0 : (p.stats?.g || 0) > 0;
  if (!played) return;
  p.seasonTeamSplits = p.seasonTeamSplits || [];
  const prevSum = createEmptyStats(league.year, null);
  for (const sp of p.seasonTeamSplits) mergeStatsInto(prevSum, sp.stats);
  const seg = createEmptyStats(league.year, oldTeamId);
  for (const k of Object.keys(seg)) {
    if (typeof p.stats[k] === 'number' && typeof prevSum[k] === 'number') {
      seg[k] = Math.max(0, Number((p.stats[k] - prevSum[k]).toFixed(2)));
    }
  }
  const segPlayed = isPitcher(p.pos) ? seg.pg > 0 : seg.g > 0;
  if (segPlayed) {
    p.seasonTeamSplits.push({ teamId: oldTeamId, teamShort: league.getTeam(oldTeamId)?.short || '-', stats: seg });
  }
}

function isTradeableDomestic(league, p, teamId) {
  if (!p || p.teamId !== teamId) return false;
  if (p.isForeign || p.isAsiaQuarter) return false;
  if (league.isPlayerCaptain?.(p.id, teamId)) return false;
  return true;
}

// #3, #11 & #20 타 구단 AI들끼리 다양한 자율 트레이드 실행 (1:1 기본 + 2:1 / 2:2 / 선수+지명권·현금 + 희귀 삼각 트레이드!)
export function processAIToAITrades(league) {
  if (league.phase !== 'REGULAR') return null;
  const deadline = getTradeDeadlineDay(league);
  if (league.currentDay < 15 || league.currentDay > deadline) return null;
  if (!league.rng.chance(0.24)) return null;

  const standings = league.getStandings();
  const aiTeams = standings.filter((s) => s.id !== league.userTeamId);
  if (aiTeams.length < 2) return null;

  const packAiPlayer = (p) => ({ id: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p) });

  // 희귀 삼각 트레이드 (평균 5~7시즌에 1회 정도 빈도로 확률 발생 — 고정 주기 아님!)
  if (aiTeams.length >= 3 && league.rng.chance(0.065)) {
    const tri = league.rng.shuffle([...aiTeams]).slice(0, 3);
    const [t1, t2, t3] = tri;
    const poolOf = (tid) => league.getTeamPlayers(tid)
      .filter((p) => isTradeableDomestic(league, p, tid) && calcOVR(p) >= 60 && (p.oneClubYears || 0) < 7)
      .sort((a, b) => calcOVR(b) - calcOVR(a))
      .slice(0, 22);
    const pool1 = poolOf(t1.id);
    const pool2 = poolOf(t2.id);
    const pool3 = poolOf(t3.id);
    const p1 = pool1.length ? league.rng.pick(pool1) : null;
    if (p1 && pool2.length && pool3.length) {
      const v1 = evaluateTradeValue(p1, 'BALANCED');
      const matchClosest = (pool) => {
        const near = pool.filter((p) => {
          const v = evaluateTradeValue(p, 'BALANCED');
          return v >= v1 * 0.72 && v <= v1 * 1.35;
        });
        return near.length ? league.rng.pick(near) : null;
      };
      const p2 = matchClosest(pool2);
      const p3 = matchClosest(pool3);
      if (p2 && p3) {
        const obj1 = league.getTeam(t1.id);
        const obj2 = league.getTeam(t2.id);
        const obj3 = league.getTeam(t3.id);
        recordMidSeasonTradeSplit(league, p1, t1.id);
        recordMidSeasonTradeSplit(league, p2, t2.id);
        recordMidSeasonTradeSplit(league, p3, t3.id);
        p1.teamId = t2.id; p1.oneClubYears = 0; p1.tradeRequested = false; recalcAffectionOnTeamChange(p1, t2.id, league, 'TRADE');
        p2.teamId = t3.id; p2.oneClubYears = 0; p2.tradeRequested = false; recalcAffectionOnTeamChange(p2, t3.id, league, 'TRADE');
        p3.teamId = t1.id; p3.oneClubYears = 0; p3.tradeRequested = false; recalcAffectionOnTeamChange(p3, t1.id, league, 'TRADE');
        league.trimTeamToRosterLimit?.(t1.id, p3.id);
        league.trimTeamToRosterLimit?.(t2.id, p1.id);
        league.trimTeamToRosterLimit?.(t3.id, p2.id);

        league.recordTradeHistory?.({
          isAIOnly: true,
          sides: [
            { teamId: t1.id, teamShort: obj1.short, received: [packAiPlayer(p3)], picks: [], cash: 0 },
            { teamId: t2.id, teamShort: obj2.short, received: [packAiPlayer(p1)], picks: [], cash: 0 },
            { teamId: t3.id, teamShort: obj3.short, received: [packAiPlayer(p2)], picks: [], cash: 0 }
          ]
        });
        league.addNews(
          `[삼각 트레이드] ${obj1.short}(${p3.name} 영입) · ${obj2.short}(${p1.name} 영입) · ${obj3.short}(${p2.name} 영입) 3각 트레이드 성사!`,
          'gold'
        );
        return { teamAId: t1.id, teamBId: t2.id, teamCId: t3.id, isThreeWay: true };
      }
    }
  }

  const contenders = aiTeams.filter((s) => s.rank <= 5);
  const rebuilders = aiTeams.filter((s) => s.rank >= 6);
  const teamA = contenders.length && rebuilders.length
    ? league.rng.pick(contenders)
    : league.rng.pick(aiTeams);
  const poolB = rebuilders.filter((s) => s.id !== teamA.id);
  const teamB = poolB.length ? league.rng.pick(poolB) : league.rng.pick(aiTeams.filter((s) => s.id !== teamA.id));
  if (!teamA || !teamB) return null;

  const winA = teamA.rank <= 4 ? 'CONTEND' : teamA.rank >= 8 ? 'REBUILD' : 'BALANCED';
  const winB = teamB.rank <= 4 ? 'CONTEND' : teamB.rank >= 8 ? 'REBUILD' : 'BALANCED';

  const candB = league.getTeamPlayers(teamB.id)
    .filter((p) => isTradeableDomestic(league, p, teamB.id) && p.age >= 25 && calcOVR(p) >= 63 && (p.oneClubYears || 0) < 7)
    .sort((a, b) => calcOVR(b) - calcOVR(a))
    .slice(0, 14);
  if (!candB.length) return null;
  const pB = league.rng.pick(candB);
  const valB = evaluateTradeValue(pB, winA);

  const candA = league.getTeamPlayers(teamA.id)
    .filter((p) => isTradeableDomestic(league, p, teamA.id) && (p.oneClubYears || 0) < 7)
    .map((p) => ({ p, v: evaluateTradeValue(p, winB) }));
  if (!candA.length) return null;

  // 다양한 트레이드 형태 롤: 1:1(55%), 2:1(20%), 2:2(12%), 선수+지명권/현금(13%)
  const styleRoll = league.rng.next();
  let pkgA = null;
  let pkgB = [pB];
  let picksToB = [];
  let cashToB = 0;

  const tryOneToOne = () => {
    const oneToOne = candA
      .filter((x) => x.v >= valB * 0.84 && x.v <= valB * 1.18 && (winB !== 'REBUILD' || x.p.age <= 27))
      .sort((a, b) => Math.abs(a.v - valB) - Math.abs(b.v - valB));
    if (oneToOne.length) return [oneToOne[0].p];
    return null;
  };
  const tryTwoForOne = () => {
    const youngA = candA.filter((x) => x.v >= valB * 0.30 && x.v <= valB * 0.75).sort((a, b) => b.v - a.v);
    for (let i = 0; i < Math.min(8, youngA.length); i++) {
      for (let j = i + 1; j < Math.min(10, youngA.length); j++) {
        const sum = youngA[i].v + youngA[j].v;
        if (sum >= valB * 0.86 && sum <= valB * 1.22) return [youngA[i].p, youngA[j].p];
      }
    }
    return null;
  };

  if (styleRoll < 0.55) {
    pkgA = tryOneToOne() || tryTwoForOne();
  } else if (styleRoll < 0.75) {
    pkgA = tryTwoForOne() || tryOneToOne();
  } else if (styleRoll < 0.87) {
    // 2:2 멀티 스왑 시도
    const pB2 = candB.find((x) => x.id !== pB.id && calcOVR(x) >= 58);
    if (pB2) {
      const targetVal = valB + evaluateTradeValue(pB2, winA);
      const poolA2 = candA.filter((x) => x.v >= targetVal * 0.28 && x.v <= targetVal * 0.72).sort((a, b) => b.v - a.v);
      for (let i = 0; i < Math.min(8, poolA2.length); i++) {
        for (let j = i + 1; j < Math.min(10, poolA2.length); j++) {
          const sum = poolA2[i].v + poolA2[j].v;
          if (sum >= targetVal * 0.86 && sum <= targetVal * 1.18) {
            pkgA = [poolA2[i].p, poolA2[j].p];
            pkgB = [pB, pB2];
            break;
          }
        }
        if (pkgA) break;
      }
    }
    if (!pkgA) pkgA = tryOneToOne() || tryTwoForOne();
  } else {
    // 선수 + 지명권 또는 현금 패키지
    const candPickLbl = league.rng.chance(0.45) ? '2R' : '3R';
    const canUsePick = !league.hasOwnDraftPick || league.hasOwnDraftPick(teamA.id, candPickLbl);
    const usePick = canUsePick && league.rng.chance(0.55);
    const pickLbl = candPickLbl;
    const addVal = usePick ? (TRADE_PICK_VALUE[pickLbl] || 22) : 18;
    const neededPlayerVal = Math.max(12, valB - addVal);
    const matchA = candA
      .filter((x) => x.v >= neededPlayerVal * 0.80 && x.v <= neededPlayerVal * 1.22)
      .sort((a, b) => Math.abs(a.v - neededPlayerVal) - Math.abs(b.v - neededPlayerVal))[0];
    if (matchA) {
      pkgA = [matchA.p];
      if (usePick) picksToB = [pickLbl];
      else cashToB = league.rng.pick([15000, 20000, 30000]);
    } else {
      pkgA = tryOneToOne() || tryTwoForOne();
    }
  }
  if (!pkgA || !pkgA.length) return null;

  const tAObj = league.getTeam(teamA.id);
  const tBObj = league.getTeam(teamB.id);
  for (const pb of pkgB) {
    recordMidSeasonTradeSplit(league, pb, teamB.id);
    pb.teamId = teamA.id;
    pb.oneClubYears = 0;
    pb.tradeRequested = false;
    recalcAffectionOnTeamChange(pb, teamA.id, league, 'TRADE');
  }
  for (const pa of pkgA) {
    recordMidSeasonTradeSplit(league, pa, teamA.id);
    pa.teamId = teamB.id;
    pa.oneClubYears = 0;
    pa.tradeRequested = false;
    recalcAffectionOnTeamChange(pa, teamB.id, league, 'TRADE');
  }
  if (cashToB > 0) {
    tAObj.budget = Math.max(500000, (tAObj.budget || 1000000) - cashToB);
    tBObj.budget = (tBObj.budget || 1000000) + cashToB;
  }
  for (const pk of picksToB) league.transferDraftPick?.(teamA.id, pk, teamB.id);

  league.trimTeamToRosterLimit?.(teamA.id, pkgB[0].id);
  league.trimTeamToRosterLimit?.(teamB.id, pkgA[0].id);

  league.recordTradeHistory?.({
    isAIOnly: true,
    sides: [
      { teamId: teamA.id, teamShort: tAObj.short, received: pkgB.map(packAiPlayer), picks: [], cash: 0 },
      { teamId: teamB.id, teamShort: tBObj.short, received: pkgA.map(packAiPlayer), picks: picksToB, cash: cashToB }
    ]
  });

  const aNames = pkgA.map((x) => `${x.name}(${x.pos})`).join(', ');
  const bNames = pkgB.map((x) => `${x.name}(${x.pos})`).join(', ');
  const extraStr = picksToB.length ? `+${picksToB.join(',')} 지명권` : cashToB > 0 ? `+현금 ${(cashToB / 10000).toFixed(1)}억` : '';
  league.addNews(
    `[구단 간 트레이드] ${tAObj.short}(${aNames}${extraStr}) ↔ ${tBObj.short}(${bNames}) ${pkgA.length}:${pkgB.length} 트레이드 성사!`,
    'accent'
  );
  return { teamAId: teamA.id, teamBId: teamB.id, fromA: pkgA.map((x) => x.id), fromB: pkgB.map((x) => x.id) };
}

// #21 타 구단 AI가 유저에게 먼저 트레이드 역요청 (상대 AI가 조금 더 이득을 보는 조건 위주!)
export function generateIncomingAITradeOffer(league) {
  if (league.phase !== 'REGULAR') return null;
  const deadline = getTradeDeadlineDay(league);
  if (league.currentDay < 14 || league.currentDay >= deadline) return null;
  league.incomingTradeOffers = (league.incomingTradeOffers || []).filter((o) => o.status === 'OPEN');
  if (league.incomingTradeOffers.length >= 2) return null;
  if (!league.rng.chance(0.32)) return null;

  const standings = league.getStandings();
  const userPlayers = league.getTeamPlayers(league.userTeamId)
    .filter((p) => isTradeableDomestic(league, p, league.userTeamId) && calcOVR(p) >= 62);
  if (userPlayers.length < 6) return null;

  const partnerSt = league.rng.pick(standings.filter((s) => s.id !== league.userTeamId));
  if (!partnerSt) return null;
  const partnerId = partnerSt.id;
  const partnerTeam = league.getTeam(partnerId);
  const partnerWindow = partnerSt.rank <= 4 ? 'CONTEND' : partnerSt.rank >= 8 ? 'REBUILD' : 'BALANCED';

  // AI가 우리 팀에서 탐내는 선수 1명 (윈나우면 즉시전력, 리빌딩이면 젊은 유망주)
  const desiredPool = userPlayers
    .filter((p) => partnerWindow === 'CONTEND' ? (calcOVR(p) >= 67) : partnerWindow === 'REBUILD' ? (p.age <= 25 && ['S', 'A', 'B'].includes(p.potentialTier)) : (calcOVR(p) >= 65))
    .sort((a, b) => evaluateTradeValue(b, partnerWindow) - evaluateTradeValue(a, partnerWindow))
    .slice(0, 10);
  const targetUserPlayer = desiredPool.length ? league.rng.pick(desiredPool) : league.rng.pick(userPlayers.slice(0, 10));
  if (!targetUserPlayer) return null;

  const askVal = evaluateTradeValue(targetUserPlayer, partnerWindow);
  // 상대 AI에게 유리한 트레이드 조건: AI가 제시하는 패키지 가치 = 요구 가치의 74%~94% (가끔 적정선)
  const targetOfferRatio = league.rng.float(0.74, 0.94);
  const targetOfferVal = askVal * targetOfferRatio;

  const aiPool = league.getTeamPlayers(partnerId)
    .filter((p) => isTradeableDomestic(league, p, partnerId) && (p.oneClubYears || 0) < 7)
    .map((p) => ({ p, v: evaluateTradeValue(p, 'BALANCED') }));
  if (!aiPool.length) return null;

  let offerPlayers = [];
  let offerPicks = [];
  const oneMatch = aiPool
    .filter((x) => x.v >= targetOfferVal * 0.80 && x.v <= targetOfferVal * 1.15)
    .sort((a, b) => Math.abs(a.v - targetOfferVal) - Math.abs(b.v - targetOfferVal));
  if (oneMatch.length) {
    offerPlayers = [oneMatch[0].p];
  } else {
    // 2명 패키지 또는 선수 + 하위 지명권
    const sorted = aiPool.filter((x) => x.v <= targetOfferVal * 0.90 && x.v >= targetOfferVal * 0.28).sort((a, b) => b.v - a.v);
    if (sorted.length >= 2) {
      offerPlayers = [sorted[0].p, sorted[1].p];
    } else if (sorted.length === 1) {
      offerPlayers = [sorted[0].p];
      if (targetOfferVal - sorted[0].v >= 95 && (!league.hasOwnDraftPick || league.hasOwnDraftPick(partnerId, '3R'))) offerPicks = ['3R'];
    }
  }
  if (!offerPlayers.length) return null;

  const offer = {
    id: league.nextId('INC'),
    partnerId,
    createdDay: league.currentDay,
    daysLeft: 7,
    userPlayerIds: [targetUserPlayer.id],
    partnerPlayerIds: offerPlayers.map((p) => p.id),
    userPicks: [],
    partnerPicks: offerPicks,
    cashFromUser: 0,
    status: 'OPEN',
    message: `${partnerTeam.short} 단장: "${targetUserPlayer.name}(${targetUserPlayer.pos}) 선수 영입을 원합니다. ${offerPlayers.map((p) => `${p.name}(${p.pos})`).join(' + ')}${offerPicks.length ? ` + ${offerPicks.join(',')}` : ''} 카드로 트레이드 어떻습니까?"`
  };
  league.incomingTradeOffers.unshift(offer);
  league.addNews(`[트레이드 제안 도착] ${partnerTeam.fullName}에서 ${targetUserPlayer.name} 영입 트레이드 제안을 보냈습니다! (프런트 > 트레이드 확인)`, 'gold');
  return offer;
}

export function resolveIncomingAITradeOffer(league, offerId, accept) {
  league.incomingTradeOffers = league.incomingTradeOffers || [];
  const idx = league.incomingTradeOffers.findIndex((o) => o.id === offerId && o.status === 'OPEN');
  if (idx === -1) return { ok: false, msg: '이미 만료되었거나 처리된 제안입니다.' };
  const offer = league.incomingTradeOffers[idx];
  const partnerTeam = league.getTeam(offer.partnerId);
  const userTeam = league.getTeam(league.userTeamId);

  if (!accept) {
    league.incomingTradeOffers.splice(idx, 1);
    return { ok: true, msg: `${partnerTeam?.short || '상대'} 구단의 트레이드 제안을 거절했습니다.` };
  }

  // 유효성 재검증 (주장/외국인/소속 변경 여부)
  const uPlayers = offer.userPlayerIds.map((id) => league.getPlayer(id)).filter((p) => isTradeableDomestic(league, p, league.userTeamId));
  const pPlayers = offer.partnerPlayerIds.map((id) => league.getPlayer(id)).filter((p) => isTradeableDomestic(league, p, offer.partnerId));
  if (uPlayers.length !== offer.userPlayerIds.length || pPlayers.length !== offer.partnerPlayerIds.length) {
    league.incomingTradeOffers.splice(idx, 1);
    return { ok: false, msg: '포함된 선수의 상태(주장 지정/이적/방출 등)가 변경되어 제안이 취소되었습니다.' };
  }

  const netAdd = pPlayers.length - uPlayers.length;
  const myCount = league.getTeamPlayers(league.userTeamId).length;
  if (netAdd > 0 && myCount + netAdd > ROSTER_MAX_LIMIT) {
    return {
      ok: false,
      needsTrim: true,
      needed: myCount + netAdd - ROSTER_MAX_LIMIT,
      playerName: `${partnerTeam?.short || ''} 트레이드 제안`,
      playerPos: 'TR',
      msg: `트레이드 수락 시 로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)을 초과합니다. 먼저 방출할 선수를 선택하거나 포기하세요.`
    };
  }

  for (const pk of offer.partnerPicks || []) {
    if (league.hasOwnDraftPick && !league.hasOwnDraftPick(offer.partnerId, pk)) {
      league.incomingTradeOffers.splice(idx, 1);
      return { ok: false, msg: `상대 구단의 ${pk} 지명권이 이미 양도되어 제안이 취소되었습니다.` };
    }
  }

  for (const p of uPlayers) {
    recordMidSeasonTradeSplit(league, p, league.userTeamId);
    p.teamId = offer.partnerId;
    p.oneClubYears = 0;
    p.tradeRequested = false;
    p.preFACooldownGames = 0;
    recalcAffectionOnTeamChange(p, offer.partnerId, league, 'TRADE');
  }
  for (const p of pPlayers) {
    recordMidSeasonTradeSplit(league, p, offer.partnerId);
    p.teamId = league.userTeamId;
    p.oneClubYears = 0;
    p.tradeRequested = false;
    p.preFACooldownGames = 0;
    recalcAffectionOnTeamChange(p, league.userTeamId, league, 'TRADE');
  }
  for (const pk of offer.partnerPicks || []) league.transferDraftPick?.(offer.partnerId, pk, league.userTeamId);
  league.trimTeamToRosterLimit?.(offer.partnerId);
  league.incomingTradeOffers.splice(idx, 1);

  const packIncPlayer = (p) => ({ id: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p) });
  league.recordTradeHistory?.({
    isAIOnly: false,
    sides: [
      { teamId: league.userTeamId, teamShort: userTeam.short, received: pPlayers.map(packIncPlayer), picks: [...(offer.partnerPicks || [])], cash: 0 },
      { teamId: offer.partnerId, teamShort: partnerTeam.short, received: uPlayers.map(packIncPlayer), picks: [], cash: 0 }
    ]
  });

  league.addNews(
    `[트레이드 체결] ${userTeam.short}(${uPlayers.map((x) => x.name).join(',')}) ↔ ${partnerTeam.short}(${pPlayers.map((x) => x.name).join(',')})`,
    'gold'
  );
  return { ok: true, msg: `${partnerTeam.short} 구단과의 트레이드가 체결되었습니다!` };
}
