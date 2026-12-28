import { clamp } from './rng.js';
import { PITCH_CATALOG } from '../data/constants.js';
import { buildManagerDepthChart } from './manager.js';
import { isPitcher, updatePlayerSeasonWAR, getBatterDefenseScore, getPitcherVeloRpm } from './player.js';

const PITCH_META_MAP = new Map(PITCH_CATALOG.map((p) => [p.id, p]));
const STRIKE_ZONES = [
  { label: '왼쪽 구석', px: 28, py: 50 },
  { label: '오른쪽 구석', px: 72, py: 50 },
  { label: '바깥쪽 낮은 코스', px: 70, py: 72 },
  { label: '몸쪽 꽉 찬 코스', px: 29, py: 44 },
  { label: '한복판', px: 50, py: 50 },
  { label: '높은 코스', px: 50, py: 27 },
  { label: '낮은 스트라이크존', px: 50, py: 73 }
];
const BALL_ZONES = [
  { label: '바깥쪽 빠지는', px: 88, py: 54 },
  { label: '몸쪽 깊숙한', px: 12, py: 46 },
  { label: '원바운드', px: 52, py: 93 },
  { label: '높게 뜬', px: 48, py: 10 },
  { label: '오른쪽 빠지는', px: 87, py: 66 },
  { label: '왼쪽 벗어나는', px: 13, py: 62 }
];
function pickZoneCoords(z, rng) {
  return {
    label: z.label,
    px: Math.round(clamp(z.px + rng.gaussian(0, 3.2), 6, 94)),
    py: Math.round(clamp(z.py + rng.gaussian(0, 3.2), 6, 94))
  };
}
const HIT_DIRS = {
  '1B': ['좌익수 앞 안타', '중견수 앞 안타', '우익수 앞 안타', '유격수 옆 내야 안타', '우중간 안타', '좌중간 안타'],
  '2B': ['좌익선상 2루타', '우중간을 가르는 2루타', '좌중간 깊숙한 2루타', '우익선상 2루타'],
  '3B': ['우중간을 완전히 가르는 3루타', '우익선상 깊숙한 3루타', '좌중간 펜스 직격 3루타'],
  HR: ['좌측 담장을 넘기는 홈런', '우측 담장을 넘기는 홈런', '중앙 담장 넘어가는 대형 홈런', '좌중월 큼지막한 홈런'],
  FO: ['중견수 뜬공 아웃', '좌익수 뜬공 아웃', '우익수 뜬공 아웃', '내야 뜬공 아웃'],
  GO: ['유격수 땅볼 아웃', '2루수 땅볼 아웃', '3루수 땅볼 아웃', '투수 앞 땅볼 아웃']
};

function pickPitchDelivery(pitcher, rng) {
  const arsenal = pitcher.pitches && pitcher.pitches.length ? pitcher.pitches : [{ id: 'FOUR_SEAM', name: '포심', category: 'FB', rating: 60 }];
  let chosen = arsenal[0];
  if (arsenal.length > 1 && !rng.chance(0.43)) {
    const secondaries = arsenal.slice(1);
    const totalW = secondaries.reduce((s, p) => s + Math.max(20, p.rating || 55), 0);
    let roll = rng.next() * totalW;
    chosen = secondaries[secondaries.length - 1];
    for (const sp of secondaries) {
      roll -= Math.max(20, sp.rating || 55);
      if (roll <= 0) { chosen = sp; break; }
    }
  }
  const meta = PITCH_META_MAP.get(chosen.id) || { veloMod: 0 };
  const baseVelo = getPitcherVeloRpm(pitcher)?.avgVelo || 144;
  const velo = Math.round(clamp(baseVelo + (meta.veloMod || 0) + rng.gaussian(0, 1.8), 95, 164));
  const label = chosen.name === '포심' ? '직구' : chosen.name;
  return { name: label, velo };
}

function buildPAPitchSequence({
  pitcher, batter, batterOrder, inningPitchStart = 0, outcome, runsScored, isSF, isDP, isError, fielderName,
  specialPlay = null,
  inning, half, offId, offShort, defShort, outsBefore, outsAfter,
  basesBefore, basesAfter, awayScoreBefore, homeScoreBefore, awayScoreAfter, homeScoreAfter,
  awayHitsBefore, homeHitsBefore, awayHitsAfter, homeHitsAfter, rng
}) {
  const events = [];
  let b = 0;
  let s = 0;
  const isClutchSit = basesBefore[1] || basesBefore[2] || (inning >= 9 && Math.abs(homeScoreBefore - awayScoreBefore) <= 2);

  // Target pitch counts before final pitch based on outcome (#7 초구/2구 범타 감소 & 파울 소폭 증가!)
  let targetBalls = outcome === 'BB' ? 3 : rng.int(0, 3);
  let targetStrikes = outcome === 'SO' ? 2 : rng.int(0, 2);
  if (outcome === 'HBP') { targetBalls = rng.int(0, 2); targetStrikes = rng.int(0, 1); }
  else if (!['BB', 'SO'].includes(outcome) && (targetBalls + targetStrikes) <= 1 && rng.chance(0.62)) {
    if (rng.chance(0.55)) targetStrikes = Math.min(2, targetStrikes + 1);
    else targetBalls = Math.min(3, targetBalls + 1);
  }

  const prePitches = [];
  for (let i = 0; i < targetBalls; i++) prePitches.push('B');
  for (let i = 0; i < targetStrikes; i++) prePitches.push('S');
  const seq = rng.shuffle(prePitches);
  // 1스트라이크 파울 & 2스트라이크 파울 커트 추가 (적당한 수준)
  if (targetStrikes >= 1 && rng.chance(0.22)) {
    const sIdx = seq.indexOf('S');
    if (sIdx >= 0) seq.splice(sIdx + 1, 0, 'F');
  }
  if (targetStrikes === 2) {
    if (rng.chance(0.56)) seq.push('F');
    if (rng.chance(0.26)) seq.push('F');
  }

  let pitchNum = 0;
  for (const kind of seq) {
    pitchNum += 1;
    const del = pickPitchDelivery(pitcher, rng);
    const zInfo = kind === 'B'
      ? pickZoneCoords(rng.pick(BALL_ZONES), rng)
      : pickZoneCoords(rng.pick(STRIKE_ZONES), rng);
    let text = '';
    let call = 'STRIKE';
    if (kind === 'B') {
      b += 1;
      call = 'BALL';
      text = `${zInfo.label} ${del.velo}km ${del.name} — 볼`;
    } else if (kind === 'S') {
      s += 1;
      call = 'STRIKE';
      const sw = rng.chance(0.42) ? '헛스윙 스트라이크' : '스트라이크';
      text = `${zInfo.label} ${del.velo}km ${del.name} — ${sw}`;
    } else {
      call = 'FOUL';
      text = `${zInfo.label} ${del.velo}km ${del.name} — 파울 커트`;
    }
    events.push({
      inning, half, offId, offShort, defShort,
      pitcherId: pitcher.id, batterId: batter.id,
      pitcherName: pitcher.name, batterName: batter.name, batterOrder,
      pitchNum, inningPitchNum: inningPitchStart + pitchNum,
      pitchName: del.name, velo: del.velo,
      px: zInfo.px, py: zInfo.py,
      call, text, balls: b, strikes: s, outs: outsBefore,
      bases: [...basesBefore],
      awayScore: awayScoreBefore, homeScore: homeScoreBefore,
      awayHits: awayHitsBefore, homeHits: homeHitsBefore,
      isScoringSituation: isClutchSit,
      isPAEnd: false
    });
  }

  // Final decisive pitch of the PA!
  pitchNum += 1;
  const del = pickPitchDelivery(pitcher, rng);
  const zFinal = (outcome === 'BB' || outcome === 'HBP')
    ? pickZoneCoords(outcome === 'HBP' ? BALL_ZONES[1] : rng.pick(BALL_ZONES), rng)
    : pickZoneCoords(rng.pick(STRIKE_ZONES), rng);
  const zone = zFinal.label;
  let finalText = '';
  let finalCall = 'INPLAY';

  if (outcome === 'BB') {
    finalCall = runsScored > 0 ? 'SCORE' : 'BALL';
    finalText = `${zone} ${del.velo}km ${del.name} — 볼넷 출루${runsScored > 0 ? ` (밀어내기 +${runsScored}점!)` : ''}`;
  } else if (outcome === 'HBP') {
    finalCall = runsScored > 0 ? 'SCORE' : 'BALL';
    finalText = `몸쪽 깊숙한 ${del.velo}km ${del.name} — 몸에 맞는 공 출루${runsScored > 0 ? ` (+${runsScored}점!)` : ''}`;
  } else if (outcome === 'SO') {
    finalCall = 'OUT';
    const kType = rng.chance(0.65) ? '헛스윙 삼진 아웃!' : '루킹 삼진 아웃!';
    finalText = `${zone} ${del.velo}km ${del.name} — ${kType}`;
  } else if (specialPlay === 'HR_ROBBERY') {
    finalCall = 'OUT';
    finalText = `😱 ${zone} ${del.velo}km ${del.name} 큼지막한 홈런성 타구! ${fielderName || '외야수'}가 담장을 타고 올라 홈런을 훔쳐냅니다!!`;
  } else if (specialPlay === 'DIVING_CATCH') {
    finalCall = 'OUT';
    finalText = `🧤 ${zone} ${del.velo}km ${del.name} 강한 타구 → ${fielderName || '야수'}의 몸을 날린 다이빙 캐치 아웃!`;
  } else if (specialPlay === 'LEAP_CATCH') {
    finalCall = 'OUT';
    finalText = `🦘 ${zone} ${del.velo}km ${del.name} 날카로운 직선타 → ${fielderName || '야수'}의 점프 캐치 아웃!`;
  } else if (specialPlay === 'FORCE_OUT') {
    finalCall = 'OUT';
    finalText = `${zone} ${del.velo}km ${del.name} 땅볼 → ${fielderName || '내야수'} 2루 송구, 선행 주자 포스 아웃!`;
  } else if (specialPlay === 'OF_ASSIST') {
    finalCall = 'OUT';
    finalText = `🎯 ${zone} ${del.velo}km ${del.name} 안타 → ${fielderName || '외야수'}의 빨랫줄 홈 송구 보살! 주자 아웃!${runsScored > 0 ? ` (+${runsScored}점)` : ''}`;
  } else if (specialPlay === 'MISSED_DIVE') {
    finalCall = runsScored > 0 ? 'SCORE' : 'INPLAY';
    finalText = `⚡ ${zone} ${del.velo}km ${del.name} 타격 → ${fielderName || '외야수'} 다이빙 캐치 실패! 공이 뒤로 빠지며 ${outcome === '3B' ? '3루타' : '2루타'}!${runsScored > 0 ? ` (+${runsScored}점)` : ''}`;
  } else if (isError) {
    finalCall = runsScored > 0 ? 'SCORE' : 'INPLAY';
    finalText = `${zone} ${del.velo}km ${del.name} 타격 → ${fielderName || '내야'} 실책 출루!${runsScored > 0 ? ` (+${runsScored}점)` : ''}`;
  } else if (isSF) {
    finalCall = 'SCORE';
    finalText = `${zone} ${del.velo}km ${del.name} 받아쳐 외야 희생플라이! (+1점)`;
  } else if (isDP) {
    finalCall = 'OUT';
    const dpTag = rng.pick(['6-4-3 병살타', '4-6-3 병살타', '5-4-3 병살타', '1-6-3 병살타']);
    finalText = `${zone} ${del.velo}km ${del.name} 땅볼 → ${dpTag} 아웃!`;
  } else if (outcome === 'HR') {
    finalCall = 'SCORE';
    const hrKind = runsScored === 4 ? '만루' : runsScored === 3 ? '3점' : runsScored === 2 ? '2점' : '솔로';
    finalText = `💥 ${zone} ${del.velo}km ${del.name} 통타! ${rng.pick(HIT_DIRS.HR)} (${hrKind} +${runsScored}점!)`;
  } else if (['1B', '2B', '3B'].includes(outcome)) {
    finalCall = runsScored > 0 ? 'SCORE' : 'INPLAY';
    finalText = `${runsScored > 0 ? '🔥 ' : ''}${zone} ${del.velo}km ${del.name} 받아쳐서 ${rng.pick(HIT_DIRS[outcome])}!${runsScored > 0 ? ` (+${runsScored}점)` : ''}`;
  } else {
    finalCall = 'OUT';
    finalText = `${zone} ${del.velo}km ${del.name} 타격 → ${rng.pick(HIT_DIRS[outcome] || HIT_DIRS.GO)}`;
  }

  events.push({
    inning, half, offId, offShort, defShort,
    pitcherId: pitcher.id, batterId: batter.id,
    pitcherName: pitcher.name, batterName: batter.name, batterOrder,
    pitchNum, inningPitchNum: inningPitchStart + pitchNum,
    pitchName: del.name, velo: del.velo,
    px: zFinal.px, py: zFinal.py,
    call: finalCall, text: finalText,
    balls: outcome === 'BB' ? 4 : b,
    strikes: outcome === 'SO' ? 3 : s,
    outs: outsAfter,
    bases: [...basesAfter],
    awayScore: awayScoreAfter, homeScore: homeScoreAfter,
    awayHits: awayHitsAfter, homeHits: homeHitsAfter,
    isScoringSituation: isClutchSit || runsScored > 0,
    isPAEnd: true
  });

  return events;
}

// Supports 128G, 144G, or 162G schedules for 10 teams!
export function generateSchedule(teamIds, rng, seasonGames = 144) {
  const n = teamIds.length; // 10
  const ids = rng.shuffle(teamIds);

  // Circle method: 9 base rounds (every team plays every other once)
  const baseRounds = [];
  const fixed = ids[0];
  const rotating = ids.slice(1);

  for (let r = 0; r < n - 1; r++) {
    const pairings = [];
    pairings.push([fixed, rotating[0]]);
    for (let i = 1; i < n / 2; i++) {
      pairings.push([rotating[i], rotating[n - 1 - i]]);
    }
    baseRounds.push(pairings);
    rotating.unshift(rotating.pop());
  }

  const days = [];
  let blockIdx = 0;
  while (days.length < seasonGames) {
    const roundOrder = rng.shuffle(baseRounds);
    const seriesLen = 3;
    const flip = blockIdx % 2 === 1;
    blockIdx += 1;

    for (const roundPairings of roundOrder) {
      for (let g = 0; g < seriesLen; g++) {
        if (days.length >= seasonGames) break;
        const games = roundPairings.map(([a, b], idx) => {
          const swap = flip ? idx % 2 === 0 : idx % 2 === 1;
          return {
            homeId: swap ? b : a,
            awayId: swap ? a : b,
            played: false,
            homeScore: 0,
            awayScore: 0
          };
        });
        days.push({
          dayNumber: days.length + 1,
          dateLabel: formatSeasonDate(days.length + 1, seasonGames),
          games
        });
      }
      if (days.length >= seasonGames) break;
    }
  }
  return days;
}

export function formatSeasonDate(dayNumber, totalGames = 144) {
  const start = new Date(2026, 2, 28); // Mar 28
  const spanDays = totalGames >= 162 ? 195 : totalGames <= 128 ? 172 : 185;
  const offsetDays = Math.floor(((dayNumber - 1) / Math.max(1, totalGames - 1)) * spanDays);
  const d = new Date(start.getTime() + offsetDays * 86400000);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// 포지션별 수비 부담 타격 보정 (9인 라인업 합 = 0.0 -> 리그 평균 중립, C/SS/CF/2B 하락 · 1B/코너외야/DH 상승)
const POS_BATTING_BURDEN = {
  C: -2.2,
  SS: -1.3,
  CF: -0.7,
  '2B': -0.6,
  '3B': +0.2,
  RF: +0.6,
  LF: +0.9,
  '1B': +1.3,
  DH: +1.8
};

// 4단계 나이대별 성적 특성 보정 (신인/전성기/베테랑/노년 — 리그 평균 중립 설계)
function getBatterAgeMods(batter, isClutch, rng) {
  const age = batter.age || 27;
  const svc = batter.serviceYears || 0;
  const health = clamp(batter.ratings?.health || 60, 20, 100);
  const ironMult = health >= 90 ? 0.52 : health >= 80 ? 0.75 : 1.0;

  // 1) 신인 / 저연차: 적응기 선구안·컨택 기복, 패기 있는 장타/주루
  if (!batter.isForeign && !batter.isAsiaQuarter && (age <= 22 || (svc <= 1 && age <= 24))) {
    const expGap = age <= 20 ? 1.0 : 0.72;
    const rawSwing = rng.gaussian(0, 1.4) * expGap;
    return {
      con: -2.4 * expGap + rawSwing,
      pow: -1.2 * expGap + Math.max(0, rawSwing * 0.5),
      eye: -2.8 * expGap,
      clutch: isClutch ? -1.6 * expGap : 0
    };
  }
  // 2) 전성기 (25~31세): 타격 밸런스·안정감 정점 (리그 기준선 유지 -> 인플레 방지)
  if (age >= 25 && age <= 31) {
    return { con: +0.35, pow: +0.20, eye: +0.25, clutch: isClutch ? +0.4 : 0 };
  }
  // 3) 베테랑 (32~35세): 노련한 선구안·클러치 우위 vs 순수 배트스피드·파워 완만 저하
  if (age >= 32 && age <= 35) {
    const yrs = age - 31;
    return {
      con: (-0.55 * yrs) * ironMult,
      pow: (-0.75 * yrs) * ironMult,
      eye: +1.1,
      clutch: isClutch ? +1.5 : 0
    };
  }
  // 4) 노년 / 황혼기 (36세+): 반응속도·장타력 저하, 선구안·승부처 노련미만 유지
  if (age >= 36) {
    const yrs = Math.min(6, age - 35);
    return {
      con: (-2.1 - yrs * 0.70) * ironMult,
      pow: (-2.6 - yrs * 0.85) * ironMult,
      eye: +0.7,
      clutch: isClutch ? +1.0 : 0
    };
  }
  // 23~24세 성장 과도기
  return { con: -0.3, pow: -0.2, eye: -0.6, clutch: 0 };
}

function getPitcherAgeMods(pitcher, isClutch, rng) {
  const age = pitcher.age || 27;
  const svc = pitcher.serviceYears || 0;
  const health = clamp(pitcher.ratings?.health || 60, 20, 100);
  const ironMult = health >= 90 ? 0.52 : health >= 80 ? 0.75 : 1.0;

  // 1) 신인 / 저연차: 구위 패기 vs 제구 기복·클러치 긴장
  if (!pitcher.isForeign && !pitcher.isAsiaQuarter && (age <= 22 || (svc <= 1 && age <= 24))) {
    const expGap = age <= 20 ? 1.0 : 0.72;
    return {
      stuff: -0.4 * expGap + rng.gaussian(0, 1.2) * expGap,
      ctrl: -2.8 * expGap,
      mov: -1.4 * expGap,
      clutch: isClutch ? -1.6 * expGap : 0
    };
  }
  // 2) 전성기 (25~31세): 구위·제구·변화구 정점 (리그 기준선 유지)
  if (age >= 25 && age <= 31) {
    return { stuff: +0.28, ctrl: +0.22, mov: +0.22, clutch: isClutch ? +0.4 : 0 };
  }
  // 3) 베테랑 (32~35세): 제구·완급·클러치 강점 vs 구속/구위 소폭 하락
  if (age >= 32 && age <= 35) {
    const yrs = age - 31;
    return {
      stuff: (-0.60 * yrs) * ironMult,
      ctrl: +1.3,
      mov: +0.2 - (0.25 * yrs) * ironMult,
      clutch: isClutch ? +1.5 : 0
    };
  }
  // 4) 노년 / 황혼기 (36세+): 구위 뚜렷 하락, 제구 노련미로 버팀
  if (age >= 36) {
    const yrs = Math.min(6, age - 35);
    return {
      stuff: (-2.4 - yrs * 0.85) * ironMult,
      ctrl: +0.6 - yrs * 0.25 * ironMult,
      mov: (-1.1 - yrs * 0.45) * ironMult,
      clutch: isClutch ? +0.9 : 0
    };
  }
  // 23~24세 성장 과도기
  return { stuff: -0.2, ctrl: -0.6, mov: -0.2, clutch: 0 };
}

function simPlateAppearance(batter, pitcher, park, teamDefAvg, tacticsDiff, pitcherFatiguePen, isClutch, rng, batAura = 0, pitAura = 0, runEnv = 1.0, isStarter = true, pitcherOuts = 0, fieldPos = null) {
  const br = batter.ratings;
  const pr = pitcher.ratings;

  const posMod = POS_BATTING_BURDEN[fieldPos || batter.pos] ?? 0;
  const bAge = getBatterAgeMods(batter, isClutch, rng);
  const pAge = getPitcherAgeMods(pitcher, isClutch, rng);

  // Matchup bonus: whoever has higher matchup stat gets an edge!
  const matchDiff = (br.matchup - pr.matchup);
  const matchEdge = matchDiff * 0.14;
  const hiddenEdge = ((batter.hiddenSkill || 0) - (pitcher.hiddenSkill || 0)) * 0.35;
  const clutchEdge = isClutch ? ((br.mental - pr.mental) * 0.14 + (bAge.clutch - pAge.clutch) * 0.65) : 0;

  const bCon = (br.contact + batAura + matchEdge + hiddenEdge + clutchEdge + posMod + bAge.con - 60) / 15;
  const bPow = (br.power + batAura * 0.6 + clutchEdge * 0.7 + posMod * 0.72 + bAge.pow - 60) / 15;
  const bEye = (br.eye + batAura * 0.4 + posMod * 0.45 + bAge.eye - 60) / 15;
  const bSpd = (br.speed - 60) / 15;

  // 실제 야구 불펜 단기 전력투구 보정(1이닝 최대 구위) vs 선발 타순 3바퀴 피로 보정
  const relieverBoost = (!isStarter && pitcherOuts <= 4) ? 6.1 : (!isStarter ? 2.4 : 0);
  const ttoPen = (isStarter && pitcherOuts >= 12) ? 2.7 : 0;
  const effPen = pitcherFatiguePen + ttoPen - relieverBoost;

  const pVelo = (pr.velocity + pr.fastball) / 2;
  const pStuff = ((pr.stuff * 0.55 + pVelo * 0.45) + pitAura + pAge.stuff - 60 - effPen) / 15;
  const pCtrl = (pr.control + pitAura * 0.8 + pAge.ctrl - 60 - effPen * 0.75) / 15;
  const pMov = ((pr.breaking * 0.65 + pr.stuff * 0.35) + pAge.mov - 60 - effPen * 0.75) / 15;
  const defMod = (teamDefAvg - 60) / 15;
  const tacMod = tacticsDiff * 0.008;

  // 1. HBP & Walk (현실 KBO -> 평균 WHIP ~1.40 / OPS ~.745 / ERA ~4.50)
  const pHBP = clamp(0.009 - pCtrl * 0.0020, 0.003, 0.020);
  const pBB = clamp(0.0748 + (bEye - pCtrl) * 0.0212 + tacMod * 0.35, 0.026, 0.183);
  const r1 = rng.next();
  if (r1 < pHBP) return 'HBP';
  if (r1 < pHBP + pBB) return 'BB';

  // 2. Strikeout (상대 격차 기반 + 고구위 에이스 보정 -> 10년 기준 200K ~4회)
  const soEdge = (pStuff * 0.68 + pMov * 0.32) - (bCon * 0.68 + bEye * 0.32);
  const soAceBonus = soEdge > 0 ? (soEdge * soEdge * 0.0105) : 0;
  const pSO = clamp(0.197 + soEdge * 0.055 + soAceBonus, 0.078, 0.435);
  if (rng.next() < pSO) return 'SO';

  // 3. Home run (상대 파워 격차 -> 10년 기준 30HR 85~90회 / 40HR ~11회)
  const hrEdge = bPow - (pMov * 0.55 + pStuff * 0.45);
  const hrConv = hrEdge > 0 ? (hrEdge * hrEdge * 0.0007) : 0;
  const pHR = clamp(
    (0.0462 + hrEdge * 0.0282 + hrConv) * park.parkHR * runEnv,
    0.002,
    0.116
  );
  if (rng.next() < pHR) return 'HR';

  // 4. Non-HR Hit (상위 컨택 테일 압축 -> 200안타 10년 1~4회 / 평균 타율 ~.270 / 3할 ~220회 / .350+ 10~18회)
  const hitEdge = (bCon * 0.85 + bSpd * 0.15) - (pStuff * 0.35 + pMov * 0.35 + defMod * 0.30);
  const effHitEdge = hitEdge > 0.52 ? (0.52 + (hitEdge - 0.52) * 0.22) : hitEdge;
  const pHit = clamp(
    (0.3102 + effHitEdge * 0.0302 + tacMod) * park.parkHit * runEnv,
    0.175,
    0.347
  );
  if (rng.next() < pHit) {
    const rHit = rng.next();
    const p3B = clamp(0.011 + bSpd * 0.007, 0.002, 0.036);
    const p2B = clamp(0.153 + bPow * 0.021 + bSpd * 0.010, 0.06, 0.228);
    if (rHit < p3B) return '3B';
    if (rHit < p3B + p2B) return '2B';
    return '1B';
  }

  return rng.chance(0.46) ? 'FO' : 'GO';
}

function advanceRunners(bases, hitType, rng, batterSpeed = 60) {
  let runs = 0;
  let [b1, b2, b3] = bases;

  if (hitType === 'BB' || hitType === 'HBP') {
    if (b1 && b2 && b3) runs += 1;
    if (b1 && b2) b3 = b2;
    if (b1) b2 = b1;
    b1 = true;
    return { bases: [b1, b2, b3], runs };
  }
  if (hitType === 'HR') {
    runs = 1 + (b1 ? 1 : 0) + (b2 ? 1 : 0) + (b3 ? 1 : 0);
    return { bases: [false, false, false], runs };
  }
  if (hitType === '3B') {
    runs = (b1 ? 1 : 0) + (b2 ? 1 : 0) + (b3 ? 1 : 0);
    return { bases: [false, false, true], runs };
  }
  if (hitType === '2B') {
    if (b3) runs += 1;
    if (b2) runs += 1;
    const scoreFrom1st = b1 && rng.chance(0.54 + (batterSpeed - 60) * 0.005);
    if (scoreFrom1st) { runs += 1; b3 = false; }
    else b3 = b1;
    return { bases: [false, true, b3], runs };
  }
  if (hitType === '1B') {
    if (b3) runs += 1;
    const scoreFrom2nd = b2 && rng.chance(0.70 + (batterSpeed - 60) * 0.005);
    if (scoreFrom2nd) { runs += 1; b3 = false; }
    else b3 = b2;
    b2 = b1;
    b1 = true;
    return { bases: [b1, b2, b3], runs };
  }
  return { bases, runs: 0 };
}

function pickReliever(depth, usedIds, inning, scoreDiff, manager) {
  const bullpenPriority = [];
  const isSaveSit = inning >= 9 && scoreDiff > 0 && scoreDiff <= 3;
  const isHoldSit = inning >= 7 && inning <= 8 && scoreDiff >= 0 && scoreDiff <= 3;

  if (isSaveSit && depth.closer) {
    bullpenPriority.push(depth.closer, ...depth.setup, ...depth.middle);
  } else if (isHoldSit) {
    bullpenPriority.push(...depth.setup, ...depth.middle, depth.closer);
  } else {
    bullpenPriority.push(...depth.middle, ...depth.setup, depth.closer);
  }

  const avail = bullpenPriority.filter((p) => p && !usedIds.has(p.id) && p.injuryDays <= 0);
  if (avail.length === 0) {
    // 초장기 연장전(12회+)으로 불펜 전원 소진 시, 미등판 선발 투수 긴급 구원 투입!
    const emergencySPs = (depth.rotation || []).filter((p) => p && !usedIds.has(p.id) && p.injuryDays <= 0);
    if (emergencySPs.length === 0) return null;
    emergencySPs.sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0));
    return emergencySPs[0];
  }

  const fatigueWeight = manager ? (manager.bullpen / 55) : 1.0;
  avail.sort((a, b) => {
    const scoreA = (a.fatigue || 0) * fatigueWeight;
    const scoreB = (b.fatigue || 0) * fatigueWeight;
    const idxA = bullpenPriority.indexOf(a);
    const idxB = bullpenPriority.indexOf(b);
    return (idxA * 18 + scoreA) - (idxB * 18 + scoreB);
  });
  return avail[0];
}

export function simulateGame({
  homeTeam,
  awayTeam,
  homePlayers,
  awayPlayers,
  homeManager,
  awayManager,
  homeCaptainEffect = null,
  awayCaptainEffect = null,
  runEnv = 1.0,
  rotationIndex,
  rng,
  isPostseason = false,
  recordStats = true,
  captureDetails = false,
  captureBoxscore = false
}) {
  const wantBox = captureDetails || captureBoxscore;
  const homeDepth = buildManagerDepthChart(homePlayers, homeManager);
  const awayDepth = buildManagerDepthChart(awayPlayers, awayManager);

  const pickStarter = (depth, rotIdx) => {
    if (depth.rotation.length === 0) return depth.bullpen[0];
    // Strict 5-man rotation cycling + never start a pitcher on <4 days rest!
    const len = depth.rotation.length;
    for (let offset = 0; offset < len; offset++) {
      const cand = depth.rotation[(rotIdx + offset) % len];
      if (!cand) continue;
      if (isPostseason || (rotIdx - (cand.lastStartDay ?? -10)) >= 4) {
        if (!isPostseason && recordStats) cand.lastStartDay = rotIdx;
        return cand;
      }
    }
    // Fallback: pick whoever has rested longest
    const rested = [...depth.rotation].sort((a, b) => (a.lastStartDay ?? -10) - (b.lastStartDay ?? -10))[0];
    if (!isPostseason && recordStats && rested) rested.lastStartDay = rotIdx;
    return rested;
  };

  const homeSP = pickStarter(homeDepth, rotationIndex);
  const awaySP = pickStarter(awayDepth, rotationIndex);

  const calcDef = (depth) => {
    if (!depth.lineup.length) return 55;
    return depth.lineup.reduce((acc, s) => acc + getBatterDefenseScore(s.player.ratings), 0) / depth.lineup.length;
  };
  const homeDef = calcDef(homeDepth);
  const awayDef = calcDef(awayDepth);

  const park = { parkHR: homeTeam.parkHR, parkHit: homeTeam.parkHit };
  const homeTac = (homeManager?.tactics || 55) / 15;
  const awayTac = (awayManager?.tactics || 55) / 15;

  const makeBatBox = (depth) =>
    depth.lineup.map((s, idx) => ({
      order: idx + 1,
      id: s.player.id,
      name: s.player.name,
      pos: s.fieldPos,
      ab: 0, h: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0
    }));

  const addBoxRun = (sideObj, runner) => {
    if (!sideObj?.batBox || !runner) return;
    const row = sideObj.batBox.find((x) => x.id === runner.id);
    if (row) row.r += 1;
  };

  const makeHitTracker = (depth) => {
    const map = {};
    for (const s of depth.lineup) map[s.player.id] = { s1: false, s2: false, s3: false, hr: false, player: s.player };
    return map;
  };

  const cloneDepth = (d) => ({ ...d, lineup: (d.lineup || []).map((s) => ({ ...s })), bench: [...(d.bench || [])] });
  const homeD = cloneDepth(homeDepth);
  const awayD = cloneDepth(awayDepth);
  const startHomeFielders = captureDetails ? Object.fromEntries(homeD.lineup.map((s) => [s.fieldPos, { id: s.player.id, name: s.player.name }])) : null;
  const startAwayFielders = captureDetails ? Object.fromEntries(awayD.lineup.map((s) => [s.fieldPos, { id: s.player.id, name: s.player.name }])) : null;

  const state = {
    home: {
      team: homeTeam, depth: homeD, manager: homeManager, def: homeDef, tac: homeTac,
      captainEffect: homeCaptainEffect,
      score: 0, hits: 0, innings: [], batIdx: 0,
      batBox: wantBox ? makeBatBox(homeD) : null,
      batterPALogs: captureDetails ? {} : null,
      hitTracker: makeHitTracker(homeD),
      usedBench: new Set(), subbedSlots: new Set(),
      pitcher: homeSP, pitcherOuts: 0, pitcherRuns: 0, pitcherIndex: 0,
      usedPitchers: new Set(homeSP ? [homeSP.id] : []),
      pitcherLog: []
    },
    away: {
      team: awayTeam, depth: awayD, manager: awayManager, def: awayDef, tac: awayTac,
      captainEffect: awayCaptainEffect,
      score: 0, hits: 0, innings: [], batIdx: 0,
      batBox: wantBox ? makeBatBox(awayD) : null,
      batterPALogs: captureDetails ? {} : null,
      hitTracker: makeHitTracker(awayD),
      usedBench: new Set(), subbedSlots: new Set(),
      pitcher: awaySP, pitcherOuts: 0, pitcherRuns: 0, pitcherIndex: 0,
      usedPitchers: new Set(awaySP ? [awaySP.id] : []),
      pitcherLog: []
    }
  };

  const trackMisc = recordStats && !isPostseason;
  const recBatMap = trackMisc ? new Map() : null;
  const recPitMap = trackMisc ? new Map() : null;
  const ensureRecBat = (player, teamId) => {
    if (!trackMisc || !player) return null;
    let r = recBatMap.get(player.id);
    if (!r) {
      r = { id: player.id, name: player.name, pos: player.pos, teamId, rbi: 0, paSeq: [], hadHit: false, hadOnBase: false, hadHr: false };
      recBatMap.set(player.id, r);
    }
    return r;
  };
  const ensureRecPit = (player, teamId) => {
    if (!trackMisc || !player) return null;
    let r = recPitMap.get(player.id);
    if (!r) {
      r = { id: player.id, name: player.name, pos: player.pos, teamId, kSeq: [], outEvents: [] };
      recPitMap.set(player.id, r);
    }
    return r;
  };
  if (trackMisc) {
    for (const s of homeD.lineup) ensureRecBat(s.player, homeTeam.id);
    for (const s of awayD.lineup) ensureRecBat(s.player, awayTeam.id);
    if (homeSP) ensureRecPit(homeSP, homeTeam.id);
    if (awaySP) ensureRecPit(awaySP, awayTeam.id);
  }

  if (recordStats) {
    if (homeSP) { homeSP.stats.pg += 1; homeSP.stats.gs += 1; }
    if (awaySP) { awaySP.stats.pg += 1; awaySP.stats.gs += 1; }
    for (const s of homeDepth.lineup) {
      s.player.stats.g += 1;
      s.player.stats.posGames = s.player.stats.posGames || {};
      const fp = s.fieldPos || s.player.pos;
      if (fp) s.player.stats.posGames[fp] = (s.player.stats.posGames[fp] || 0) + 1;
      if (s.fieldPos === 'DH') {
        s.player.stats.dhG = (s.player.stats.dhG || 0) + 1;
      } else if (s.fieldPos) {
        s.player.posGamesPlayed = s.player.posGamesPlayed || {};
        s.player.posGamesPlayed[s.fieldPos] = (s.player.posGamesPlayed[s.fieldPos] || 0) + 1;
      }
    }
    for (const s of awayDepth.lineup) {
      s.player.stats.g += 1;
      s.player.stats.posGames = s.player.stats.posGames || {};
      const fp = s.fieldPos || s.player.pos;
      if (fp) s.player.stats.posGames[fp] = (s.player.stats.posGames[fp] || 0) + 1;
      if (s.fieldPos === 'DH') {
        s.player.stats.dhG = (s.player.stats.dhG || 0) + 1;
      } else if (s.fieldPos) {
        s.player.posGamesPlayed = s.player.posGamesPlayed || {};
        s.player.posGamesPlayed[s.fieldPos] = (s.player.posGamesPlayed[s.fieldPos] || 0) + 1;
      }
    }
  }

  state.home.pitcherLog.push({ player: homeSP, outs: 0, ra: 0, er: 0, h: 0, bb: 0, so: 0, pitches: 0, enteredDiff: 0, isStarter: true, decision: '' });
  state.away.pitcherLog.push({ player: awaySP, outs: 0, ra: 0, er: 0, h: 0, bb: 0, so: 0, pitches: 0, enteredDiff: 0, isStarter: true, decision: '' });

  const homers = [];
  const halfInnings = captureDetails ? [] : null;
  const pitchEvents = captureDetails ? [] : null;
  let winningPitcherCandidate = null;
  let losingPitcherCandidate = null;
  // 무승부 없음 · 승부치기 없음: 승부가 날 때까지 정상 연장전 진행!
  const maxInnings = 99;

  const ensurePitcher = (defSide, offSide, inning, curEvents, runnersOnBase = 0) => {
    const p = defSide.pitcher;
    if (!p) return;
    const isStarter = defSide.pitcherIndex === 0;
    const spLog = defSide.pitcherLog[0];
    // Allow ace throwing a no-hitter or shutout to go for CG/SHO/No-Hitter!
    const throwingGem = isStarter && spLog && spLog.h === 0 && inning >= 7 && defSide.pitcherOuts < 27;
    const staminaLimitOuts = isStarter
      ? clamp(Math.round(11.1 + (p.ratings.stamina - 45) * 0.197) + (throwingGem ? 6 : 0), 10, 24)
      : clamp(Math.round(3 + (p.ratings.stamina - 35) * 0.08), 3, 6);
    const runLimit = isStarter ? 5 : 3;
    const scoreDiff = defSide.score - offSide.score;

    const shouldPull =
      (isStarter && !throwingGem && (defSide.pitcherOuts >= staminaLimitOuts || defSide.pitcherRuns >= runLimit || (inning >= 8 && Math.abs(scoreDiff) <= 3 && defSide.pitcherOuts >= 21))) ||
      (!isStarter && (defSide.pitcherOuts >= staminaLimitOuts || defSide.pitcherRuns >= runLimit || (inning >= 9 && scoreDiff > 0 && scoreDiff <= 3 && defSide.depth.closer && p.id !== defSide.depth.closer.id)));

    if (shouldPull) {
      const nextP = pickReliever(defSide.depth, defSide.usedPitchers, inning, scoreDiff, defSide.manager);
      if (nextP) {
        defSide.pitcher = nextP;
        defSide.pitcherOuts = 0;
        defSide.pitcherRuns = 0;
        defSide.pitcherIndex += 1;
        defSide.usedPitchers.add(nextP.id);
        if (recordStats) {
          nextP.stats.pg += 1;
          if (runnersOnBase > 0) nextP.stats.ir += runnersOnBase;
        }
        defSide.pitcherLog.push({
          player: nextP, outs: 0, ra: 0, er: 0, h: 0, bb: 0, so: 0, pitches: 0,
          enteredDiff: scoreDiff, isStarter: false, decision: '', inheritedCount: runnersOnBase
        });
        if (curEvents) curEvents.push(`[투수교체] ${defSide.team.short} ${nextP.name} 등판`);
      }
    }
  };

  for (let inning = 1; inning <= maxInnings; inning++) {
    for (const half of ['top', 'bottom']) {
      if (half === 'bottom' && inning >= 9 && state.home.score > state.away.score) break;

      const off = half === 'top' ? state.away : state.home;
      const def = half === 'top' ? state.home : state.away;
      const curEvents = captureDetails ? [] : null;

      if (!off.depth.lineup.length || !def.pitcher) {
        off.innings.push(0);
        continue;
      }

      if (inning > 1) ensurePitcher(def, off, inning, curEvents, 0);

      let outs = 0;
      let inningRuns = 0;
      let inningHits = 0;
      let inningPitchCount = 0;
      let bases = [false, false, false];
      let baseRunners = [null, null, null];
      let inheritedLeft = 0;
      let safetyLoop = 0;

      while (outs < 3 && safetyLoop < 30) {
        safetyLoop += 1;
        const slotIdx = off.batIdx % off.depth.lineup.length;
        const slot = off.depth.lineup[slotIdx];
        // 경기 후반 대승/대패 주전 체력 안배 & 대타/대수비 교체 (현실 KBO 타수·벤치 출전 반영!)
        if (!isPostseason && inning >= 7 && !off.subbedSlots.has(slotIdx) && off.depth.bench.length > 0) {
          const scoreGap = Math.abs(state.home.score - state.away.score);
          const subProb = scoreGap >= 4 ? 0.52 : (inning >= 8 && slotIdx >= 5 ? 0.28 : (inning >= 8 && (slot.player.fatigue || 0) >= 50 ? 0.30 : 0));
          if (subProb > 0 && rng.chance(subProb)) {
            const availBench = off.depth.bench.filter((bp) => bp && !off.usedBench.has(bp.id) && bp.injuryDays <= 0 && (bp.fatigue || 0) < 42);
            if (availBench.length > 0) {
              const sub = availBench.find((bp) => bp.pos === slot.fieldPos) || rng.pick(availBench);
              off.usedBench.add(sub.id);
              off.subbedSlots.add(slotIdx);
              slot.player = sub;
              if (recordStats) {
                sub.stats.g += 1;
                sub.stats.posGames = sub.stats.posGames || {};
                const subFp = slot.fieldPos || sub.pos;
                if (subFp) sub.stats.posGames[subFp] = (sub.stats.posGames[subFp] || 0) + 1;
                if (slot.fieldPos === 'DH') {
                  sub.stats.dhG = (sub.stats.dhG || 0) + 1;
                } else if (slot.fieldPos) {
                  sub.posGamesPlayed = sub.posGamesPlayed || {};
                  sub.posGamesPlayed[slot.fieldPos] = (sub.posGamesPlayed[slot.fieldPos] || 0) + 1;
                }
              }
              if (trackMisc) ensureRecBat(sub, off.team.id);
              if (!off.hitTracker[sub.id]) off.hitTracker[sub.id] = { s1: false, s2: false, s3: false, hr: false, player: sub };
              if (off.batBox && !off.batBox.some((x) => x.id === sub.id)) {
                off.batBox.push({ order: slotIdx + 1, id: sub.id, name: sub.name, pos: slot.fieldPos, isSub: true, enteredInning: inning, ab: 0, h: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0 });
              }
            }
          }
        }
        const bBox = off.batBox ? (off.batBox.find((x) => x.id === slot.player.id) || off.batBox[slotIdx]) : null;
        off.batIdx += 1;
        const batter = slot.player;
        if (def.pitcherRuns >= 4 && outs < 3) {
          const prevPitcher = def.pitcher;
          const onBase = (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);
          ensurePitcher(def, off, inning, curEvents, onBase);
          if (def.pitcher !== prevPitcher) {
            inheritedLeft = onBase;
          }
        }

        const pitcher = def.pitcher;
        const curPLog = def.pitcherLog[def.pitcherLog.length - 1];

        const isStarter = curPLog.isStarter;
        const fatigueStart = isStarter ? (10 + (pitcher.ratings.stamina - 45) * 0.16) : 3;
        const outingFatigue = Math.max(0, def.pitcherOuts - fatigueStart) * 2.1;
        const carryFatigue = (pitcher.fatigue || 0) * 0.14;
        const totalFatiguePen = outingFatigue + carryFatigue;

        // Wild pitch chance when runners on base
        if ((bases[0] || bases[1] || bases[2]) && rng.chance(clamp(0.011 - (pitcher.ratings.control - 55) * 0.00025, 0.002, 0.025))) {
          if (recordStats) pitcher.stats.wp += 1;
          if (bases[2]) {
            off.score += 1; inningRuns += 1; def.pitcherRuns += 1; curPLog.ra = (curPLog.ra || 0) + 1; curPLog.er += 1;
            if (trackMisc) ensureRecPit(pitcher, def.team.id)?.outEvents.push({ outsDelta: 0, raDelta: 1 });
            if (recordStats) {
              if (baseRunners[2]) baseRunners[2].stats.r += 1;
              pitcher.stats.ra += 1; pitcher.stats.er += 1;
            }
            bases[2] = false; baseRunners[2] = null;
            if (curEvents) curEvents.push(`폭투로 3루 주자 득점! (+1점)`);
          }
          if (bases[1]) { bases[2] = true; baseRunners[2] = baseRunners[1]; bases[1] = false; baseRunners[1] = null; }
          if (bases[0]) { bases[1] = true; baseRunners[1] = baseRunners[0]; bases[0] = false; baseRunners[0] = null; }
          if (half === 'bottom' && inning >= 9 && state.home.score > state.away.score) break;
        }

        // Stolen base check (speed + baserunning vs pickoff + catcher throw — KBO 연 4~7명 30도루 기준!)
        if (bases[0] && !bases[1] && baseRunners[0] && outs <= 2) {
          const runner = baseRunners[0];
          const runSkill = (runner.ratings.speed * 0.55 + runner.ratings.baserunning * 0.45);
          const pickoffSuppress = ((pitcher.ratings.pickoff || 55) - 55) * 0.0018;
          const speedBoost = runSkill >= 75 ? (runSkill - 75) * 0.0058 : 0;
          const sbTendency = (runSkill - 56.2) * 0.0068 + speedBoost - pickoffSuppress + (off.manager?.styleId === 'SMALLBALL' ? 0.035 : 0);
          if (sbTendency > 0.025 && rng.chance(clamp(sbTendency, 0, 0.25))) {
            const catcher = def.depth.lineup.find((s) => s.fieldPos === 'C')?.player;
            const catcherArm = catcher ? Math.round(((catcher.ratings.arm ?? catcher.ratings.throw ?? 55) * 0.58) + ((catcher.ratings.throw ?? 55) * 0.42)) : 55;
            const sbSuccess = clamp(0.75 + (runSkill - (catcherArm * 0.7 + (pitcher.ratings.pickoff || 55) * 0.3)) * 0.0055, 0.46, 0.91);
            if (rng.chance(sbSuccess)) {
              bases[1] = true; bases[0] = false;
              baseRunners[1] = runner; baseRunners[0] = null;
              if (recordStats) runner.stats.sb += 1;
              if (curEvents) curEvents.push(`${runner.name} 2루 도루 성공!`);
            } else {
              bases[0] = false; baseRunners[0] = null;
              outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
              if (trackMisc) ensureRecPit(pitcher, def.team.id)?.outEvents.push({ outsDelta: 1, raDelta: 0 });
              if (recordStats) {
                runner.stats.cs += 1;
                pitcher.stats.outs += 1;
                if (catcher) catcher.stats.ast += 1;
              }
              if (outs >= 3) break;
            }
          }
        }

        const prevLeadHome = state.home.score - state.away.score;
        const pOutsBeforePA = curPLog.outs;
        const pRaBeforePA = curPLog.ra || 0;
        const isClutch = (bases[1] || bases[2]) || (inning >= 7 && Math.abs(prevLeadHome) <= 2);
        const outsBeforePA = outs;
        const basesBeforePA = [...bases];
        const awayScoreBeforePA = state.away.score;
        const homeScoreBeforePA = state.home.score;
        const awayHitsBeforePA = state.away.hits;
        const homeHitsBeforePA = state.home.hits;
        const pitSnapBefore = captureDetails ? {
          outs: curPLog.outs, ra: curPLog.ra || 0, er: curPLog.er || 0,
          h: curPLog.h || 0, so: curPLog.so || 0, pitches: curPLog.pitches || 0
        } : null;
        let paIsSF = false;
        let paIsDP = false;
        let paIsError = false;
        let paFielderName = '';

        let batAura = off.captainEffect?.batTeamBonus ?? off.captainEffect?.teamBonus ?? 0;
        let pitAura = def.captainEffect?.pitTeamBonus ?? def.captainEffect?.teamBonus ?? 0;
        if (off.captainEffect?.youngPenaltyById?.[batter.id]) {
          batAura += off.captainEffect.youngPenaltyById[batter.id];
        }
        if (def.captainEffect?.youngPenaltyById?.[pitcher.id]) {
          pitAura += def.captainEffect.youngPenaltyById[pitcher.id];
        }

        let outcome = simPlateAppearance(
          batter, pitcher, park, def.def, off.tac - def.tac, totalFatiguePen, isClutch, rng, batAura, pitAura, runEnv, isStarter, def.pitcherOuts, slot.fieldPos
        );
        let paSpecialPlay = null;
        const defByPos = {};
        for (const s of def.depth.lineup) defByPos[s.fieldPos] = s.player;

        // #10 홈런 훔치기 (리그 전체에서 1~2시즌에 1~2회 정도만 터지는 초희귀 슈퍼 캐치!)
        if (outcome === 'HR') {
          const ofRobber = rng.pick([defByPos.CF, defByPos.LF, defByPos.RF].filter(Boolean));
          const robSkill = ofRobber ? ((ofRobber.ratings?.fielding || 60) + (ofRobber.ratings?.speed || 60)) / 2 : 60;
          const robProb = clamp(0.0014 + Math.max(0, robSkill - 62) * 0.00009, 0.0008, 0.0045);
          if (ofRobber && rng.chance(robProb)) {
            outcome = 'FO';
            paSpecialPlay = 'HR_ROBBERY';
            paFielderName = ofRobber.name;
          }
        }

        if (recordStats) batter.stats.pa += 1;

        let runsScored = 0;
        if (outcome === 'BB' || outcome === 'HBP') {
          if (bBox) bBox.bb += 1;
          curPLog.bb += 1;
          if (recordStats) {
            if (outcome === 'BB') { batter.stats.bb += 1; pitcher.stats.pbb += 1; }
            else { batter.stats.hbp += 1; pitcher.stats.phbp += 1; }
          }
          const res = advanceRunners(bases, outcome, rng, batter.ratings.speed);
          runsScored = res.runs;
          // #10 외야 보살 (2루 주자 홈 쇄도 저지) & 다이빙 캐치 실패 장타 연출!
          const ofDef = rng.pick([defByPos.RF, defByPos.CF, defByPos.LF].filter(Boolean));
          if (outcome === '1B' && bases[1] && outs < 2 && ofDef) {
            const armSkill = Math.round(((ofDef.ratings?.arm ?? ofDef.ratings?.throw ?? 60) * 0.62) + ((ofDef.ratings?.throw ?? 60) * 0.38));
            const assistProb = clamp(0.042 + (armSkill - 60) * 0.0015, 0.018, 0.095);
            if (rng.chance(assistProb)) {
              paSpecialPlay = 'OF_ASSIST';
              paFielderName = ofDef.name;
              outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
              if (recordStats) {
                pitcher.stats.outs += 1;
                ofDef.stats.ast += 1;
                if (defByPos.C) defByPos.C.stats.po += 1;
              }
              if (runsScored > (bases[2] ? 1 : 0)) runsScored = bases[2] ? 1 : 0;
              res.bases[2] = false;
            }
          } else if ((outcome === '2B' || outcome === '3B') && ofDef && rng.chance(0.045)) {
            paSpecialPlay = 'MISSED_DIVE';
            paFielderName = ofDef.name;
          }
          if (runsScored > 0 && baseRunners[2]) {
            addBoxRun(off, baseRunners[2]);
            if (recordStats) baseRunners[2].stats.r += 1;
          }
          if (bases[0] && bases[1]) baseRunners[2] = baseRunners[1];
          if (bases[0]) baseRunners[1] = baseRunners[0];
          baseRunners[0] = batter;
          bases = res.bases;
          if (curEvents && runsScored > 0) curEvents.push(`${batter.name} 밀어내기 ${outcome === 'HBP' ? '사구' : '볼넷'}! (+1점)`);
        } else if (outcome === 'SO') {
          outs += 1; def.pitcherOuts += 1; curPLog.outs += 1; curPLog.so += 1;
          if (bBox) { bBox.ab += 1; bBox.so += 1; }
          if (recordStats) {
            batter.stats.ab += 1; batter.stats.so += 1;
            pitcher.stats.outs += 1; pitcher.stats.pso += 1;
          }
        } else if (outcome === 'FO' || outcome === 'GO') {
          // Position-realistic defender attribution (fixes OF getting 200 assists!)
          const byPos = {};
          for (const s of def.depth.lineup) byPos[s.fieldPos] = s.player;
          const pickWeightedPos = (weights) => {
            let roll = rng.next();
            for (const [posKey, w] of weights) {
              roll -= w;
              if (roll <= 0 && byPos[posKey]) return byPos[posKey];
            }
            return byPos.SS || byPos.CF || def.depth.lineup[0]?.player || null;
          };
          const fielder = outcome === 'GO'
            ? pickWeightedPos([['SS', 0.32], ['2B', 0.30], ['3B', 0.22], ['1B', 0.12], ['C', 0.04]])
            : pickWeightedPos([['CF', 0.33], ['LF', 0.27], ['RF', 0.27], ['SS', 0.04], ['2B', 0.04], ['3B', 0.03], ['1B', 0.02]]);
          const firstBaseman = byPos['1B'] || fielder;
          const errProb = fielder
            ? clamp(0.019 - ((fielder.ratings.fielding * 0.65 + fielder.ratings.reflex * 0.35) - 55) * 0.00045, 0.004, 0.042)
            : 0.014;

          if (rng.chance(errProb) && fielder) {
            paIsError = true;
            paFielderName = fielder.name;
            if (bBox) bBox.ab += 1;
            if (recordStats) {
              batter.stats.ab += 1;
              fielder.stats.err += 1;
            }
            const res = advanceRunners(bases, '1B', rng, batter.ratings.speed);
            runsScored = res.runs;
            if (runsScored > 0) {
              if (baseRunners[2]) { addBoxRun(off, baseRunners[2]); if (recordStats) baseRunners[2].stats.r += 1; }
              if (runsScored >= 2 && baseRunners[1]) { addBoxRun(off, baseRunners[1]); if (recordStats) baseRunners[1].stats.r += 1; }
            }
            bases = res.bases;
            baseRunners = [batter, res.bases[1] ? baseRunners[0] : null, res.bases[2] ? baseRunners[1] : null];
            if (curEvents) curEvents.push(`${fielder.name} 실책 출루${runsScored > 0 ? ` (+${runsScored}점)` : ''}`);
          } else if (outcome === 'FO' && bases[2] && outs < 2 && rng.chance(0.55)) {
            paIsSF = true;
            outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
            runsScored = 1;
            if (bBox) bBox.rbi += 1;
            if (baseRunners[2]) addBoxRun(off, baseRunners[2]);
            if (recordStats) {
              batter.stats.sf += 1; batter.stats.rbi += 1;
              if (baseRunners[2]) baseRunners[2].stats.r += 1;
              pitcher.stats.outs += 1;
              if (fielder) fielder.stats.po += 1;
            }
            if (trackMisc) {
              const rb = ensureRecBat(batter, off.team.id);
              if (rb) rb.rbi += 1;
            }
            bases[2] = false; baseRunners[2] = null;
            if (curEvents) curEvents.push(`${batter.name} 희생플라이 타점! (+1점)`);
          } else if (outcome === 'GO' && bases[0] && outs < 2 && rng.chance(0.30)) {
            paIsDP = true;
            outs += 2; def.pitcherOuts += 2; curPLog.outs += 2;
            bases[0] = false; baseRunners[0] = null;
            if (bBox) bBox.ab += 1;
            if (recordStats) {
              batter.stats.ab += 1; pitcher.stats.outs += 2;
              if (fielder) fielder.stats.ast += 1;
              if (firstBaseman) firstBaseman.stats.po += 1;
            }
            if (curEvents) curEvents.push(`${batter.name} 병살타`);
          } else if (paSpecialPlay === 'HR_ROBBERY') {
            outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
            if (bBox) bBox.ab += 1;
            if (recordStats) {
              batter.stats.ab += 1; pitcher.stats.outs += 1;
              if (fielder) fielder.stats.po += 1;
            }
            if (curEvents) curEvents.push(`😱 ${paFielderName || '외야수'} 담장 위 홈런 훔치기 슈퍼 캐치!`);
          } else if (outcome === 'GO' && bases[0] && outs < 2 && rng.chance(0.42)) {
            // 포스 아웃 (선행주자 2루 아웃, 타자 1루 야수선택 출루)
            paSpecialPlay = 'FORCE_OUT';
            paFielderName = fielder?.name || '';
            outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
            if (bBox) bBox.ab += 1;
            if (recordStats) {
              batter.stats.ab += 1; pitcher.stats.outs += 1;
              if (fielder) fielder.stats.ast += 1;
              if (byPos['2B'] || byPos.SS) (byPos['2B'] || byPos.SS).stats.po += 1;
            }
            if (bases[2] && outs < 3) {
              runsScored = 1;
              if (baseRunners[2]) { addBoxRun(off, baseRunners[2]); if (recordStats) baseRunners[2].stats.r += 1; }
            }
            const nextB3 = bases[1];
            const nextR3 = bases[1] ? baseRunners[1] : null;
            bases = [true, false, nextB3];
            baseRunners = [batter, null, nextR3];
            if (curEvents) curEvents.push(`${fielder?.name || '내야수'} 2루 포스 아웃${runsScored > 0 ? ' (+1점)' : ''}`);
          } else {
            outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
            if (bBox) bBox.ab += 1;
            const defGemSkill = fielder ? ((fielder.ratings?.fielding || 60) * 0.6 + (fielder.ratings?.reflex || 60) * 0.4) : 60;
            const diveProb = clamp(0.018 + (defGemSkill - 60) * 0.0007, 0.008, 0.042);
            const leapProb = clamp(0.012 + (defGemSkill - 60) * 0.0005, 0.005, 0.028);
            if (fielder && rng.chance(diveProb)) {
              paSpecialPlay = 'DIVING_CATCH';
              paFielderName = fielder.name;
              if (curEvents) curEvents.push(`🧤 ${fielder.name} 환상적인 다이빙 캐치!`);
            } else if (fielder && rng.chance(leapProb)) {
              paSpecialPlay = 'LEAP_CATCH';
              paFielderName = fielder.name;
              if (curEvents) curEvents.push(`🦘 ${fielder.name} 직선타 점프 캐치!`);
            }
            if (recordStats) {
              batter.stats.ab += 1; pitcher.stats.outs += 1;
              if (outcome === 'GO') {
                if (fielder && fielder.id !== firstBaseman?.id) fielder.stats.ast += 1;
                if (firstBaseman) firstBaseman.stats.po += 1;
              } else {
                if (fielder) {
                  fielder.stats.po += 1;
                  if ((bases[1] || bases[2]) && ['LF', 'CF', 'RF'].includes(fielder.pos) && rng.chance(0.032)) {
                    fielder.stats.ast += 1;
                  }
                }
              }
            }
          }
        } else {
          // Hit: 1B, 2B, 3B, HR
          off.hits += 1; inningHits += 1; curPLog.h += 1;
          const ht = off.hitTracker[batter.id];
          if (ht) {
            if (outcome === '1B') ht.s1 = true;
            if (outcome === '2B') ht.s2 = true;
            if (outcome === '3B') ht.s3 = true;
            if (outcome === 'HR') ht.hr = true;
          }
          if (bBox) {
            bBox.ab += 1; bBox.h += 1;
            if (outcome === 'HR') bBox.hr += 1;
          }
          if (recordStats) {
            batter.stats.ab += 1; batter.stats.h += 1; pitcher.stats.ph += 1;
            if (outcome === '2B') batter.stats.d2 += 1;
            if (outcome === '3B') batter.stats.d3 += 1;
            if (outcome === 'HR') {
              batter.stats.hr += 1; pitcher.stats.phr += 1;
              homers.push({ name: batter.name, teamId: off.team.id, inning });
            }
          }
          const res = advanceRunners(bases, outcome, rng, batter.ratings.speed);
          runsScored = res.runs;
          // #10 외야 보살 (2루 주자 홈 쇄도 저지) & 다이빙 캐치 실패 장타 연출!
          const ofDef = rng.pick([defByPos.RF, defByPos.CF, defByPos.LF].filter(Boolean));
          if (outcome === '1B' && bases[1] && outs < 2 && ofDef) {
            const armSkill = Math.round(((ofDef.ratings?.arm ?? ofDef.ratings?.throw ?? 60) * 0.62) + ((ofDef.ratings?.throw ?? 60) * 0.38));
            const assistProb = clamp(0.042 + (armSkill - 60) * 0.0015, 0.018, 0.095);
            if (rng.chance(assistProb)) {
              paSpecialPlay = 'OF_ASSIST';
              paFielderName = ofDef.name;
              outs += 1; def.pitcherOuts += 1; curPLog.outs += 1;
              if (recordStats) {
                pitcher.stats.outs += 1;
                ofDef.stats.ast += 1;
                if (defByPos.C) defByPos.C.stats.po += 1;
              }
              if (runsScored > (bases[2] ? 1 : 0)) runsScored = bases[2] ? 1 : 0;
              res.bases[2] = false;
            }
          } else if ((outcome === '2B' || outcome === '3B') && ofDef && rng.chance(0.045)) {
            paSpecialPlay = 'MISSED_DIVE';
            paFielderName = ofDef.name;
          }
          if (runsScored > 0) {
            const scoredRunners = [];
            if (outcome === 'HR') {
              if (baseRunners[2]) scoredRunners.push(baseRunners[2]);
              if (baseRunners[1]) scoredRunners.push(baseRunners[1]);
              if (baseRunners[0]) scoredRunners.push(baseRunners[0]);
              scoredRunners.push(batter);
            } else {
              // 3루 -> 2루 -> 1루 선행 주자 순으로 실제 득점 수만큼 정확히 득점(R) 기록!
              if (baseRunners[2]) scoredRunners.push(baseRunners[2]);
              if (baseRunners[1]) scoredRunners.push(baseRunners[1]);
              if (baseRunners[0]) scoredRunners.push(baseRunners[0]);
            }
            for (const sr of scoredRunners.slice(0, runsScored)) {
              addBoxRun(off, sr);
              if (recordStats) sr.stats.r += 1;
            }
          }
          if (outcome === 'HR') baseRunners = [null, null, null];
          else if (outcome === '3B') baseRunners = [null, null, batter];
          else if (outcome === '2B') baseRunners = [null, batter, res.bases[2] ? baseRunners[0] : null];
          else baseRunners = [batter, res.bases[1] ? baseRunners[0] : null, res.bases[2] ? baseRunners[1] : null];
          bases = res.bases;

          if (curEvents) {
            if (paSpecialPlay === 'OF_ASSIST') {
              curEvents.push(`🎯 ${paFielderName || '외야수'} 홈 빨랫줄 송구 보살 아웃!${runsScored > 0 ? ` (+${runsScored}점)` : ''}`);
            } else if (paSpecialPlay === 'MISSED_DIVE') {
              curEvents.push(`⚡ ${paFielderName || '외야수'} 다이빙 캐치 실패! ${batter.name} ${outcome === '3B' ? '3루타' : '2루타'}${runsScored > 0 ? ` (+${runsScored}점)` : ''}`);
            } else if (outcome === 'HR') {
              const hrLabel = runsScored === 4 ? '만루 홈런!' : runsScored === 3 ? '3점 홈런!' : runsScored === 2 ? '2점 홈런!' : '솔로 홈런!';
              curEvents.push(`💥 ${batter.name} ${hrLabel} (+${runsScored}점)`);
            } else if (runsScored > 0) {
              const hitKo = outcome === '3B' ? '적시 3루타' : outcome === '2B' ? '적시 2루타' : '적시타';
              curEvents.push(`🔥 ${batter.name} ${hitKo}! (+${runsScored}점)`);
            } else if (outcome === '2B' || outcome === '3B') {
              curEvents.push(`${batter.name} ${outcome === '3B' ? '3루타' : '2루타'}`);
            }
          }
        }

        if (runsScored > 0) {
          off.score += runsScored;
          inningRuns += runsScored;
          def.pitcherRuns += runsScored;
          const earnedNow = paIsError ? Math.max(0, runsScored - 1) : (rng.chance(0.96) ? runsScored : Math.max(0, runsScored - 1));
          curPLog.ra = (curPLog.ra || 0) + runsScored;
          curPLog.er += earnedNow;
          if (inheritedLeft > 0 && recordStats) {
            const scoredInh = Math.min(inheritedLeft, runsScored);
            pitcher.stats.irs = Math.min((pitcher.stats.ir || 0), (pitcher.stats.irs || 0) + scoredInh);
            inheritedLeft -= scoredInh;
          }
          if (bBox && outcome !== 'FO') bBox.rbi += runsScored;
          if (recordStats) {
            if (outcome !== 'FO') batter.stats.rbi += runsScored;
            pitcher.stats.ra += runsScored;
            pitcher.stats.er += earnedNow;
          }
          if (trackMisc && outcome !== 'FO') {
            const rb = ensureRecBat(batter, off.team.id);
            if (rb) rb.rbi += runsScored;
          }

          const newLeadHome = state.home.score - state.away.score;
          if (prevLeadHome <= 0 && newLeadHome > 0) {
            winningPitcherCandidate = state.home.pitcher;
            losingPitcherCandidate = state.away.pitcher;
          } else if (prevLeadHome >= 0 && newLeadHome < 0) {
            winningPitcherCandidate = state.away.pitcher;
            losingPitcherCandidate = state.home.pitcher;
          }

          if (half === 'bottom' && inning >= 9 && state.home.score > state.away.score) {
            if (trackMisc) {
              const rb = ensureRecBat(batter, off.team.id);
              if (rb) {
                const isHit = ['1B', '2B', '3B', 'HR'].includes(outcome);
                const isOnBase = isHit || outcome === 'BB' || outcome === 'HBP';
                const isHr = outcome === 'HR';
                rb.paSeq.push({ isOnBase, isHit, isHr });
                if (isHit) rb.hadHit = true;
                if (isOnBase) rb.hadOnBase = true;
                if (isHr) rb.hadHr = true;
              }
              const rp = ensureRecPit(pitcher, def.team.id);
              if (rp) {
                rp.kSeq.push(outcome === 'SO');
                const oDelta = Math.max(0, curPLog.outs - pOutsBeforePA);
                const rDelta = Math.max(0, (curPLog.ra || 0) - pRaBeforePA);
                if (oDelta > 0 || rDelta > 0) rp.outEvents.push({ outsDelta: oDelta, raDelta: rDelta });
              }
            }
            if (curEvents) curEvents.push(`🎉 ${state.home.team.short} 끝내기 승리!`);
            if (pitchEvents) {
              const paPitches = buildPAPitchSequence({
                pitcher, batter, batterOrder: slotIdx + 1, inningPitchStart: inningPitchCount,
                outcome, runsScored, isSF: paIsSF, isDP: paIsDP, isError: paIsError, fielderName: paFielderName,
                specialPlay: paSpecialPlay,
                inning, half, offId: off.team.id, offShort: off.team.short, defShort: def.team.short,
                outsBefore: outsBeforePA, outsAfter: outs, basesBefore: basesBeforePA, basesAfter: bases,
                awayScoreBefore: awayScoreBeforePA, homeScoreBefore: homeScoreBeforePA,
                awayScoreAfter: state.away.score, homeScoreAfter: state.home.score,
                awayHitsBefore: awayHitsBeforePA, homeHitsBefore: homeHitsBeforePA,
                awayHitsAfter: state.away.hits, homeHitsAfter: state.home.hits, rng
              });
              const shortRes = paSpecialPlay === 'HR_ROBBERY' ? '홈런강탈' : paSpecialPlay === 'DIVING_CATCH' || paSpecialPlay === 'LEAP_CATCH' ? '호수비' : paSpecialPlay === 'FORCE_OUT' ? '포스' : paSpecialPlay === 'OF_ASSIST' ? '안타(보살)' : outcome === 'HR' ? '홈런' : outcome === '3B' ? '3루타' : outcome === '2B' ? '2루타' : outcome === '1B' ? '안타' : outcome === 'BB' ? '볼넷' : outcome === 'HBP' ? '사구' : outcome === 'SO' ? '삼진' : paIsError ? '실책' : paIsSF ? '희플' : paIsDP ? '병살' : outcome === 'GO' ? '땅볼' : '뜬공';
              const priorPAs = [...(off.batterPALogs[batter.id] || [])];
              const maxP = curPLog.isStarter ? Math.round(78 + (pitcher.ratings.stamina - 45) * 0.85) : Math.round(24 + (pitcher.ratings.stamina - 35) * 0.45);
              paPitches.forEach((ev, idx) => {
                const isLast = idx === paPitches.length - 1;
                const pCnt = (pitSnapBefore?.pitches || 0) + idx + 1;
                const stPct = Math.round(clamp(100 - (pCnt / Math.max(20, maxP)) * 100 - (pitcher.fatigue || 0) * 0.25, 0, 100));
                ev.batterPAs = isLast ? [...priorPAs, shortRes] : priorPAs;
                ev.pitcherLive = {
                  outs: isLast ? curPLog.outs : (pitSnapBefore?.outs || 0),
                  ra: isLast ? curPLog.ra : (pitSnapBefore?.ra || 0),
                  er: isLast ? curPLog.er : (pitSnapBefore?.er || 0),
                  h: isLast ? curPLog.h : (pitSnapBefore?.h || 0),
                  so: isLast ? curPLog.so : (pitSnapBefore?.so || 0),
                  pitches: pCnt,
                  staminaPct: stPct
                };
                pitchEvents.push(ev);
              });
              curPLog.pitches = (curPLog.pitches || 0) + paPitches.length;
              off.batterPALogs[batter.id] = [...priorPAs, shortRes];
              inningPitchCount += paPitches.length;
            }
            break;
          }
        }

        if (trackMisc) {
          const rb = ensureRecBat(batter, off.team.id);
          if (rb) {
            const isHit = ['1B', '2B', '3B', 'HR'].includes(outcome);
            const isOnBase = isHit || outcome === 'BB' || outcome === 'HBP';
            const isHr = outcome === 'HR';
            rb.paSeq.push({ isOnBase, isHit, isHr });
            if (isHit) rb.hadHit = true;
            if (isOnBase) rb.hadOnBase = true;
            if (isHr) rb.hadHr = true;
          }
          const rp = ensureRecPit(pitcher, def.team.id);
          if (rp) {
            rp.kSeq.push(outcome === 'SO');
            const oDelta = Math.max(0, curPLog.outs - pOutsBeforePA);
            const rDelta = Math.max(0, (curPLog.ra || 0) - pRaBeforePA);
            if (oDelta > 0 || rDelta > 0) rp.outEvents.push({ outsDelta: oDelta, raDelta: rDelta });
          }
        }

        if (pitchEvents) {
          const paPitches = buildPAPitchSequence({
            pitcher, batter, batterOrder: slotIdx + 1, inningPitchStart: inningPitchCount,
            outcome, runsScored, isSF: paIsSF, isDP: paIsDP, isError: paIsError, fielderName: paFielderName,
            inning, half, offId: off.team.id, offShort: off.team.short, defShort: def.team.short,
            outsBefore: outsBeforePA, outsAfter: outs, basesBefore: basesBeforePA, basesAfter: bases,
            awayScoreBefore: awayScoreBeforePA, homeScoreBefore: homeScoreBeforePA,
            awayScoreAfter: state.away.score, homeScoreAfter: state.home.score,
            awayHitsBefore: awayHitsBeforePA, homeHitsBefore: homeHitsBeforePA,
            awayHitsAfter: state.away.hits, homeHitsAfter: state.home.hits, rng
          });
          const shortRes = outcome === 'HR' ? '홈런' : outcome === '3B' ? '3루타' : outcome === '2B' ? '2루타' : outcome === '1B' ? '안타' : outcome === 'BB' ? '볼넷' : outcome === 'HBP' ? '사구' : outcome === 'SO' ? '삼진' : paIsError ? '실책' : paIsSF ? '희플' : paIsDP ? '병살' : outcome === 'GO' ? '땅볼' : '뜬공';
          const priorPAs = [...(off.batterPALogs[batter.id] || [])];
          const maxP = curPLog.isStarter ? Math.round(78 + (pitcher.ratings.stamina - 45) * 0.85) : Math.round(24 + (pitcher.ratings.stamina - 35) * 0.45);
          paPitches.forEach((ev, idx) => {
            const isLast = idx === paPitches.length - 1;
            const pCnt = (pitSnapBefore?.pitches || 0) + idx + 1;
            const stPct = Math.round(clamp(100 - (pCnt / Math.max(20, maxP)) * 100 - (pitcher.fatigue || 0) * 0.25, 0, 100));
            ev.batterPAs = isLast ? [...priorPAs, shortRes] : priorPAs;
            ev.pitcherLive = {
              outs: isLast ? curPLog.outs : (pitSnapBefore?.outs || 0),
              ra: isLast ? curPLog.ra : (pitSnapBefore?.ra || 0),
              er: isLast ? curPLog.er : (pitSnapBefore?.er || 0),
              h: isLast ? curPLog.h : (pitSnapBefore?.h || 0),
              so: isLast ? curPLog.so : (pitSnapBefore?.so || 0),
              pitches: pCnt,
              staminaPct: stPct
            };
            pitchEvents.push(ev);
          });
          curPLog.pitches = (curPLog.pitches || 0) + paPitches.length;
          off.batterPALogs[batter.id] = [...priorPAs, shortRes];
          inningPitchCount += paPitches.length;
        }
      }

      off.innings.push(inningRuns);
      if (halfInnings) {
        if (curEvents.length === 0) {
          curEvents.push(inningHits === 0 ? `${def.pitcher.name} 깔끔한 삼자범퇴 처리` : `${off.team.short} 무득점 잔루`);
        }
        halfInnings.push({
          inning, half, offId: off.team.id, offShort: off.team.short,
          runs: inningRuns, hits: inningHits,
          awayScoreAfter: state.away.score, homeScoreAfter: state.home.score,
          awayHitsAfter: state.away.hits, homeHitsAfter: state.home.hits,
          highlights: curEvents.slice(0, 4)
        });
      }

      if (half === 'bottom' && inning >= 9 && state.home.score > state.away.score) break;
    }

    if (inning >= 9 && state.home.score !== state.away.score) break;
  }

  let winnerSide = null;
  let loserSide = null;
  if (state.home.score > state.away.score) {
    winnerSide = state.home; loserSide = state.away;
  } else if (state.away.score > state.home.score) {
    winnerSide = state.away; loserSide = state.home;
  }

  // Detect special feats: No-Hitters & Cycles!
  const noHitters = [];
  const cycles = [];

  for (const [sideKey, oppKey] of [['home', 'away'], ['away', 'home']]) {
    const side = state[sideKey];
    const opp = state[oppKey];
    const spLog = side.pitcherLog[0];
    if (spLog?.player) {
      if (recordStats) {
        if (spLog.outs >= 18 && spLog.er <= 3) spLog.player.stats.qs += 1;
        if (spLog.outs >= 21 && spLog.er <= 3) spLog.player.stats.qsp += 1;
        if (side.pitcherLog.length === 1 && spLog.outs >= 24) {
          spLog.player.stats.cg += 1;
          if (opp.score === 0 && spLog.outs >= 27) spLog.player.stats.sho += 1;
        }
      }
      if (side.pitcherLog.length === 1 && spLog.outs >= 27 && spLog.h === 0) {
        noHitters.push({
          playerId: spLog.player.id,
          name: spLog.player.name,
          teamId: side.team.id,
          oppId: opp.team.id,
          so: spLog.so,
          bb: spLog.bb,
          isPerfect: spLog.bb === 0
        });
      }
    }

    for (const ht of Object.values(side.hitTracker)) {
      if (ht.s1 && ht.s2 && ht.s3 && ht.hr) {
        cycles.push({
          playerId: ht.player.id,
          name: ht.player.name,
          pos: ht.player.pos,
          teamId: side.team.id,
          oppId: opp.team.id
        });
      }
    }
  }

  if (recordStats) {
    for (const side of [state.home, state.away]) {
      for (const pl of side.pitcherLog) {
        if (!pl.player) continue;
        const addFatigue = pl.isStarter ? Math.min(72, pl.outs * 3.4) : Math.min(42, pl.outs * 7.2);
        pl.player.fatigue = clamp((pl.player.fatigue || 0) + addFatigue, 0, 100);
        updatePlayerSeasonWAR(pl.player);
      }
      for (const s of side.depth.lineup) updatePlayerSeasonWAR(s.player);
    }
  }

  if (winnerSide && loserSide) {
    let wp = winningPitcherCandidate;
    const winSP = winnerSide.pitcherLog[0];
    if (wp && wp.id === winSP?.player?.id && winSP.outs < 15 && winnerSide.pitcherLog.length > 1) {
      wp = winnerSide.pitcherLog[1].player;
    }
    if (!wp) wp = winnerSide.pitcherLog[winnerSide.pitcherLog.length - 1]?.player;
    const wpLog = winnerSide.pitcherLog.find((l) => l.player?.id === wp?.id);
    if (wpLog) wpLog.decision = '승';
    if (wp && recordStats) wp.stats.w += 1;

    let lp = losingPitcherCandidate || loserSide.pitcherLog[0]?.player;
    const lpLog = loserSide.pitcherLog.find((l) => l.player?.id === lp?.id);
    if (lpLog) lpLog.decision = '패';
    if (lp && recordStats) lp.stats.l += 1;

    const lastRel = winnerSide.pitcherLog[winnerSide.pitcherLog.length - 1];
    if (lastRel && !lastRel.isStarter && lastRel.player && lastRel.player.id !== wp?.id) {
      if (lastRel.enteredDiff > 0 && lastRel.enteredDiff <= 3 && lastRel.outs >= 3) {
        lastRel.decision = '세';
        if (recordStats) lastRel.player.stats.sv += 1;
      }
    }
    for (let i = 1; i < winnerSide.pitcherLog.length - 1; i++) {
      const rl = winnerSide.pitcherLog[i];
      if (rl.player && rl.player.id !== wp?.id && rl.enteredDiff > 0 && rl.enteredDiff <= 3 && rl.er === 0) {
        rl.decision = '홀';
        if (recordStats) rl.player.stats.hld += 1;
      }
    }
  }

  if (recordStats) {
    const allPlayed = [
      ...state.home.depth.lineup.map((s) => s.player),
      ...state.away.depth.lineup.map((s) => s.player),
      ...state.home.pitcherLog.map((l) => l.player).filter(Boolean),
      ...state.away.pitcherLog.map((l) => l.player).filter(Boolean)
    ];
    const batterFieldPosMap = new Map();
    for (const s of state.home.depth.lineup) batterFieldPosMap.set(s.player.id, s.fieldPos);
    for (const s of state.away.depth.lineup) batterFieldPosMap.set(s.player.id, s.fieldPos);

    const playedIdSet = new Set(allPlayed.map((p) => p.id));
    for (const p of [...homePlayers, ...awayPlayers]) {
      if (!isPitcher(p.pos) && !playedIdSet.has(p.id) && (p.fatigue || 0) > 0) {
        p.fatigue = Math.max(0, p.fatigue - 28); // 벤치 휴식일 대폭 피로 회복!
      }
    }

    for (const p of allPlayed) {
      const health = clamp(p.ratings.health || 60, 20, 100);
      const ageWear = p.age >= 36 ? 2.8 : p.age >= 32 ? 1.2 : p.age <= 24 ? -0.3 : 0;
      // 풀경기(144G ~47회/10년, 162G ~37회/10년): 포지션 수비부담·나이·건강 오버롤에 따라 차등 피로 누적!
      if (!isPitcher(p.pos)) {
        const fPos = batterFieldPosMap.get(p.id) || p.pos;
        const posWear = { C: 3.4, SS: 1.8, CF: 1.4, '2B': 1.1, '3B': 0.5, RF: 0.2, LF: 0.1, '1B': -0.4, DH: -1.4 }[fPos] ?? 0;
        const baseWear = health >= 99
          ? clamp(12.5 + posWear * 0.65 + ageWear * 0.45, 10.5, 16.0)
          : clamp(18.85 - (health - 45) * 0.145 + posWear + ageWear * (health >= 90 ? 0.50 : 1.0), 11.4, 26.5);
        const wear = baseWear * rng.float(0.90, 1.10);
        p.fatigue = clamp((p.fatigue || 0) + wear, 0, 100);
      } else {
        const extraPitWear = health >= 99 ? 0 : Math.max(0, (78 - health) * 0.24) + Math.max(0, ageWear) * (health >= 90 ? 0.5 : 1.1);
        p.fatigue = clamp((p.fatigue || 0) + extraPitWear, 0, 100);
      }
      // #9 부상 빈도 소폭 상향 (건강 99 철인은 매우 낮음, 일반·유리몸은 현실적 부상 발생)
      const fragility = health >= 99
        ? 0.16
        : Math.pow(clamp((108 - health) / 48, 0.34, 2.35), 1.80);
      const injProb = 0.00095 * fragility * (1 + (p.fatigue || 0) / 100);
      if (rng.chance(injProb)) {
        const severity = rng.next();
        if (severity < 0.36) {
          p.injuryDays = 3;
          p.injuryTier = '3일';
          p.injuryNote = rng.pick(['경미한 타박상', '손목 뻐근함', '가벼운 근육 뭉침', '발목 가벼운 접질림']);
        } else if (severity < 0.74) {
          p.injuryDays = 15;
          p.injuryTier = '15일';
          p.injuryNote = rng.pick(['허벅지 근육통', '손목 염좌', '어깨 피로 누적', '옆구리 통증']);
        } else if (severity < 0.94) {
          p.injuryDays = 60;
          p.injuryTier = '60일';
          p.injuryNote = rng.pick(['햄스트링 미세 파열', '팔꿈치 염증', '발목 인대 손상', '내복사근 부상']);
        } else {
          p.injuryDays = 150;
          p.injuryTier = '한시즌';
          p.injuryNote = rng.pick(['팔꿈치 인대 파열 (시즌 아웃)', '어깨 회전근개 손상 (시즌 아웃)', '십자인대 부상 (시즌 아웃)']);
        }
      }
    }
  }

  const fmtPitchers = (logs) =>
    logs.filter((l) => l.player).map((l) => ({
      id: l.player.id, name: l.player.name,
      ip: `${Math.floor(l.outs / 3)}.${l.outs % 3}`,
      h: l.h, er: l.er, bb: l.bb, so: l.so, decision: l.decision
    }));

  let gameRecordEvents = null;
  if (trackMisc) {
    const pitList = [];
    for (const [sideObj, oppObj] of [[state.home, state.away], [state.away, state.home]]) {
      for (const pl of sideObj.pitcherLog) {
        if (!pl.player) continue;
        const rp = recPitMap.get(pl.player.id) || { id: pl.player.id, name: pl.player.name, pos: pl.player.pos, teamId: sideObj.team.id, kSeq: [], outEvents: [] };
        const isSaveSit = !pl.isStarter && pl.enteredDiff > 0 && pl.enteredDiff <= 3;
        const blownSave = isSaveSit && pl.decision !== '세' && ((pl.ra || 0) >= pl.enteredDiff);
        pitList.push({
          id: rp.id,
          name: rp.name,
          pos: rp.pos,
          teamId: sideObj.team.id,
          oppId: oppObj.team.id,
          isStarter: !!pl.isStarter,
          so: pl.so || 0,
          decision: pl.decision || '',
          blownSave,
          kSeq: rp.kSeq,
          outEvents: rp.outEvents
        });
      }
    }
    const batList = Array.from(recBatMap.values()).map((b) => ({
      ...b,
      oppId: b.teamId === homeTeam.id ? awayTeam.id : homeTeam.id
    }));
    gameRecordEvents = {
      batters: batList,
      pitchers: pitList,
      playedBatterIds: Array.from(recBatMap.keys())
    };
  }

  return {
    homeId: homeTeam.id, awayId: awayTeam.id,
    homeScore: state.home.score, awayScore: state.away.score,
    homeHits: state.home.hits, awayHits: state.away.hits,
    homeInnings: state.home.innings, awayInnings: state.away.innings,
    winnerId: winnerSide ? winnerSide.team.id : null,
    isDraw: !winnerSide,
    homeStarter: homeSP?.name || '-', awayStarter: awaySP?.name || '-',
    homers, noHitters, cycles, halfInnings, pitchEvents,
    homeBatters: state.home.batBox, awayBatters: state.away.batBox,
    homePitchers: wantBox ? fmtPitchers(state.home.pitcherLog) : null,
    awayPitchers: wantBox ? fmtPitchers(state.away.pitcherLog) : null,
    homeFielders: startHomeFielders,
    awayFielders: startAwayFielders,
    gameRecordEvents
  };
}
