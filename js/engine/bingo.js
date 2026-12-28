import { isPitcher, calcBattingMetrics, calcPitchingMetrics } from './player.js';

function mergeCareerStats(p, includeLive) {
  const c = p.career || {};
  const s = includeLive ? (p.stats || {}) : {};
  return {
    g: (c.g || 0) + (s.g || 0),
    pa: (c.pa || 0) + (s.pa || 0),
    ab: (c.ab || 0) + (s.ab || 0),
    h: (c.h || 0) + (s.h || 0),
    hr: (c.hr || 0) + (s.hr || 0),
    rbi: (c.rbi || 0) + (s.rbi || 0),
    sb: (c.sb || 0) + (s.sb || 0),
    pg: (c.pg || 0) + (s.pg || 0),
    outs: (c.outs || 0) + (s.outs || 0),
    w: (c.w || 0) + (s.w || 0),
    sv: (c.sv || 0) + (s.sv || 0),
    hld: (c.hld || 0) + (s.hld || 0),
    pso: (c.pso || 0) + (s.pso || 0),
    war: (c.war || 0) + (s.war || 0)
  };
}

export function buildBingoPlayerPool(league) {
  const byId = new Map();
  const hofIds = new Set((league.hof || []).map((h) => h.id));
  const includeLive = !league.offseason?.archivedDone && (league.currentDay || 0) > 0;

  const upsert = (raw, isActive) => {
    if (!raw?.id || !raw?.name || byId.has(raw.id)) return;
    const hist = (raw.history || []).filter((h) => !h.isOverseas);
    const teamsSet = new Set();
    if (raw.teamId) teamsSet.add(raw.teamId);
    if (raw.primaryTeamId) teamsSet.add(raw.primaryTeamId);
    for (const tid of raw.teamsPlayed || []) if (tid) teamsSet.add(tid);
    for (const tid of Object.keys(raw.teamCareers || {})) if (tid) teamsSet.add(tid);
    for (const h of hist) if (h.teamId) teamsSet.add(h.teamId);
    if (teamsSet.size === 0) return;

    const pitcher = isPitcher(raw.pos);
    const seasons = [...hist];
    if (isActive && includeLive && ((raw.stats?.g || 0) > 0 || (raw.stats?.pg || 0) > 0)) {
      const bm = !pitcher ? calcBattingMetrics(raw.stats, raw) : null;
      const pm = pitcher ? calcPitchingMetrics(raw.stats, raw) : null;
      seasons.push({
        year: league.year,
        teamId: raw.teamId,
        ...raw.stats,
        avg: bm ? bm.avg : 0,
        era: pm ? pm.era : 99
      });
    }

    let maxHR = 0, maxH = 0, maxRBI = 0, maxSB = 0, maxAvg = 0;
    let maxW = 0, maxSO = 0, maxSV = 0, maxHLD = 0, maxWAR = -99, minERA = 99;
    let minYr = Infinity, maxYr = 0;

    for (const s of seasons) {
      if (s.year) {
        if (s.year < minYr) minYr = s.year;
        if (s.year > maxYr) maxYr = s.year;
      }
      if ((s.war || 0) > maxWAR) maxWAR = s.war || 0;
      if (!pitcher) {
        if ((s.hr || 0) > maxHR) maxHR = s.hr || 0;
        if ((s.h || 0) > maxH) maxH = s.h || 0;
        if ((s.rbi || 0) > maxRBI) maxRBI = s.rbi || 0;
        if ((s.sb || 0) > maxSB) maxSB = s.sb || 0;
        const pa = s.pa || 0;
        if (pa >= 220) {
          const avg = s.avg !== undefined ? Number(s.avg) : ((s.ab || 0) > 0 ? (s.h || 0) / s.ab : 0);
          if (avg > maxAvg) maxAvg = avg;
        }
      } else {
        if ((s.w || 0) > maxW) maxW = s.w || 0;
        if ((s.pso || 0) > maxSO) maxSO = s.pso || 0;
        if ((s.sv || 0) > maxSV) maxSV = s.sv || 0;
        if ((s.hld || 0) > maxHLD) maxHLD = s.hld || 0;
        if ((s.outs || 0) >= 240) {
          const era = s.era !== undefined ? Number(s.era) : ((s.er || 0) * 27 / Math.max(1, s.outs || 1));
          if (era < minERA) minERA = era;
        }
      }
    }

    const car = mergeCareerStats(raw, isActive && includeLive);
    const awards = raw.awards || [];
    const allStarCount = raw.allStarYears?.length || raw.allStarCount || 0;
    const ntCapsCount = raw.nationalTeamCaps?.length || 0;
    const primaryTeamId = league.getBestPrimaryTeamId?.(raw) || raw.primaryTeamId || raw.teamId || [...teamsSet][0];
    const startY = Number.isFinite(minYr) ? minYr : (raw.draftYear || raw.debutYear || league.startYear);
    const endY = isActive ? '현재' : (raw.retiredYear || maxYr || league.year);

    byId.set(raw.id, {
      id: raw.id,
      name: raw.name,
      pos: raw.pos,
      age: raw.age || 30,
      isPitcher: pitcher,
      isForeign: Boolean(raw.isForeign),
      isAsiaQuarter: Boolean(raw.isAsiaQuarter),
      isActive,
      primaryTeamId,
      teamsSet,
      yearsLabel: `${startY}~${endY}`,
      awards,
      allStarCount,
      ntCapsCount,
      isHOF: hofIds.has(raw.id),
      oneClubYears: raw.oneClubYears || 0,
      career: car,
      maxHR, maxH, maxRBI, maxSB, maxAvg, maxW, maxSO, maxSV, maxHLD, maxWAR, minERA
    });
  };

  for (const p of league.players || []) upsert(p, true);
  for (const ok of league.overseasKoreans || []) upsert(ok, false);
  for (const ofn of league.overseasForeigners || []) upsert(ofn, false);
  for (const a of league.careerArchive || []) upsert(a, false);
  for (const h of league.hof || []) upsert(h, false);

  return [...byId.values()];
}

function buildCriteriaCatalog(league) {
  const criteria = [];

  for (const t of league.teams || []) {
    criteria.push({
      id: `team_${t.id}`,
      kind: 'team',
      teamId: t.id,
      label: t.short,
      sub: '',
      match: (p) => p.teamsSet.has(t.id)
    });
  }

  const isMLB = (league.awardStyle || 'KBO') === 'MLB';
  const positionAwardCrits = isMLB
    ? [
        { id: 'award_gg_mlb', kind: 'award', label: '골드글러브', sub: '수비상', match: (p) => p.awards.some((a) => a.includes('골드글러브') || a.includes('플래티넘')) },
        { id: 'award_ss_mlb', kind: 'award', label: '실버슬러거', sub: '타격상', match: (p) => p.awards.some((a) => a.includes('실버슬러거')) }
      ]
    : [
        { id: 'award_gg', kind: 'award', label: '골든글러브', sub: '포지션상', match: (p) => p.awards.some((a) => a.includes('골든글러브')) },
        { id: 'award_def_kbo', kind: 'award', label: 'KBO 수비상', sub: '수비상', match: (p) => p.awards.some((a) => a.includes('수비상')) }
      ];

  const extras = [
    { id: 'pos_SP', kind: 'pos', label: '선발 투수', sub: 'SP', match: (p) => p.pos === 'SP' },
    { id: 'pos_RP', kind: 'pos', label: '구원 투수', sub: 'RP', match: (p) => p.pos === 'RP' },
    { id: 'pos_C', kind: 'pos', label: '포수', sub: 'C', match: (p) => p.pos === 'C' },
    { id: 'pos_IF', kind: 'pos', label: '내야수', sub: '1B·2B·3B·SS', match: (p) => ['1B', '2B', '3B', 'SS'].includes(p.pos) },
    { id: 'pos_OF', kind: 'pos', label: '외야수', sub: 'LF·CF·RF', match: (p) => ['LF', 'CF', 'RF'].includes(p.pos) },
    { id: 'attr_foreign', kind: 'attr', label: '외국인 선수', sub: '용병', match: (p) => p.isForeign },
    { id: 'attr_aq', kind: 'attr', label: '아시아쿼터', sub: 'AQ', match: (p) => p.isAsiaQuarter },
    { id: 'attr_allstar', kind: 'award', label: '올스타', sub: '1회 이상', match: (p) => p.allStarCount >= 1 },
    { id: 'attr_nt', kind: 'award', label: '국가대표', sub: '태극마크', match: (p) => p.ntCapsCount >= 1 },
    { id: 'attr_multi', kind: 'attr', label: '2개 구단+', sub: '이적 경력', match: (p) => p.teamsSet.size >= 2 },
    { id: 'attr_oneclub', kind: 'attr', label: '원클럽 5년+', sub: '프랜차이즈', match: (p) => p.oneClubYears >= 5 && p.teamsSet.size === 1 },
    ...positionAwardCrits,
    { id: 'award_major', kind: 'award', label: 'MVP·신인왕', sub: '주요 수상', match: (p) => p.awards.some((a) => a.includes('MVP') || a.includes('신인왕')) },
    { id: 'award_hof', kind: 'award', label: '명예의 전당', sub: 'HOF', match: (p) => p.isHOF },
    { id: 'st_hr20', kind: 'stat', label: '시즌 20HR+', sub: '단일시즌', match: (p) => !p.isPitcher && p.maxHR >= 20 },
    { id: 'st_hr30', kind: 'stat', label: '시즌 30HR+', sub: '단일시즌', match: (p) => !p.isPitcher && p.maxHR >= 30 },
    { id: 'st_avg300', kind: 'stat', label: '시즌 .300+', sub: '단일시즌', match: (p) => !p.isPitcher && p.maxAvg >= 0.300 },
    { id: 'st_h150', kind: 'stat', label: '시즌 150안타+', sub: '단일시즌', match: (p) => !p.isPitcher && p.maxH >= 150 },
    { id: 'st_sb20', kind: 'stat', label: '시즌 20도루+', sub: '단일시즌', match: (p) => !p.isPitcher && p.maxSB >= 20 },
    { id: 'st_w10', kind: 'stat', label: '시즌 10승+', sub: '단일시즌', match: (p) => p.isPitcher && p.maxW >= 10 },
    { id: 'st_sv20', kind: 'stat', label: '시즌 20SV+', sub: '단일시즌', match: (p) => p.isPitcher && p.maxSV >= 20 },
    { id: 'st_so150', kind: 'stat', label: '시즌 150K+', sub: '단일시즌', match: (p) => p.isPitcher && p.maxSO >= 150 },
    { id: 'st_war5', kind: 'stat', label: '시즌 WAR 5+', sub: '단일시즌', match: (p) => p.maxWAR >= 5.0 },
    { id: 'car_h500', kind: 'stat', label: '통산 500안타+', sub: '커리어', match: (p) => !p.isPitcher && p.career.h >= 500 },
    { id: 'car_h1000', kind: 'stat', label: '통산 1000안타+', sub: '커리어', match: (p) => !p.isPitcher && p.career.h >= 1000 },
    { id: 'car_hr100', kind: 'stat', label: '통산 100HR+', sub: '커리어', match: (p) => !p.isPitcher && p.career.hr >= 100 },
    { id: 'car_w50', kind: 'stat', label: '통산 50승+', sub: '커리어', match: (p) => p.isPitcher && p.career.w >= 50 },
    { id: 'car_w100', kind: 'stat', label: '통산 100승+', sub: '커리어', match: (p) => p.isPitcher && p.career.w >= 100 }
  ];

  return [...criteria, ...extras];
}

function shuffleArr(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createBingoPuzzle(league) {
  const pool = buildBingoPlayerPool(league);
  const allCriteria = buildCriteriaCatalog(league);

  // Precompute matching player IDs per criterion
  const matchMap = new Map();
  const activeCriteria = [];
  for (const c of allCriteria) {
    const ids = pool.filter((p) => c.match(p)).map((p) => p.id);
    if (ids.length >= 3) {
      matchMap.set(c.id, new Set(ids));
      activeCriteria.push(c);
    }
  }

  const teamCrits = activeCriteria.filter((c) => c.kind === 'team');
  const nonTeamCrits = activeCriteria.filter((c) => c.kind !== 'team');
  const richNonTeam = nonTeamCrits.filter((c) => c.kind !== 'pos');

  const evaluateBoard = (rows, cols) => {
    const usedIds = new Set([...rows.map((r) => r.id), ...cols.map((c) => c.id)]);
    if (usedIds.size < 6) return null;
    const cells = [];
    const unionAll = new Set();
    for (let r = 0; r < 3; r++) {
      const rSet = matchMap.get(rows[r].id);
      for (let c = 0; c < 3; c++) {
        const cSet = matchMap.get(cols[c].id);
        const validIds = [];
        for (const id of rSet) {
          if (cSet.has(id)) {
            validIds.push(id);
            unionAll.add(id);
          }
        }
        if (validIds.length === 0) return null;
        cells.push({
          idx: r * 3 + c,
          row: r,
          col: c,
          validIds,
          solved: false,
          pickedId: null,
          pickedName: null,
          pickedTeamId: null,
          pickedPos: null,
          pickedAge: null,
          rarity: null
        });
      }
    }
    if (unionAll.size < 9) return null;
    return {
      id: `bingo_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      rows: rows.map((x) => ({ id: x.id, kind: x.kind, teamId: x.teamId || null, label: x.label, sub: x.sub || '' })),
      cols: cols.map((x) => ({ id: x.id, kind: x.kind, teamId: x.teamId || null, label: x.label, sub: x.sub || '' })),
      cells,
      guessesLeft: 9,
      solvedCount: 0,
      usedPlayerIds: [],
      revealAnswers: false,
      completed: false,
      lastFeedback: null
    };
  };

  // Try 180 randomized boards: prefer 3 teams on columns + mix of teams/awards/stats/pos on rows
  for (let attempt = 0; attempt < 180; attempt++) {
    const shTeams = shuffleArr(teamCrits);
    if (shTeams.length < 3) break;
    const cols = shTeams.slice(0, 3);
    const remTeams = shTeams.slice(3);

    let rows = [];
    if (attempt < 90 && richNonTeam.length >= 2) {
      // Classic Immaculate Grid: 3 teams on top × (1~2 teams + 1~2 awards/stats) on left
      const teamRowCount = Math.random() < 0.5 && remTeams.length >= 2 ? 2 : (remTeams.length >= 1 ? 1 : 0);
      const otherPool = shuffleArr(Math.random() < 0.72 ? richNonTeam : nonTeamCrits);
      rows = [...remTeams.slice(0, teamRowCount), ...otherPool.slice(0, 3 - teamRowCount)];
    } else if (attempt < 140) {
      // 3 teams on top × mixed (remaining teams + all non-team criteria)
      const mix = shuffleArr([...remTeams, ...nonTeamCrits]);
      rows = mix.slice(0, 3);
    } else {
      // Guaranteed fallback (works even on Year 1 Day 0): 3 teams × 3 positions
      const posPool = shuffleArr(nonTeamCrits);
      rows = posPool.slice(0, 3);
    }

    if (rows.length < 3) continue;
    const board = evaluateBoard(rows, cols);
    if (board) return board;
  }

  return null;
}

export function searchBingoPlayers(league, query, usedPlayerIds = []) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const usedSet = new Set(usedPlayerIds || []);
  const pool = buildBingoPlayerPool(league);

  const matched = pool.filter((p) => p.name.toLowerCase().includes(q));

  matched.sort((a, b) => {
    const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
    const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
    if (bStarts !== aStarts) return bStarts - aStarts;
    return (b.career.war || 0) - (a.career.war || 0);
  });

  return matched.slice(0, 14).map((p) => ({
    ...p,
    alreadyUsed: usedSet.has(p.id)
  }));
}

export function submitBingoGuess(league, puzzle, cellIdx, playerId) {
  if (!puzzle || puzzle.completed) return { ok: false, msg: '이미 종료된 빙고판입니다.' };
  const cell = puzzle.cells[cellIdx];
  if (!cell) return { ok: false, msg: '잘못된 칸입니다.' };
  if (cell.solved) return { ok: false, msg: '이미 맞힌 칸입니다.' };
  if ((puzzle.usedPlayerIds || []).includes(playerId)) {
    return { ok: false, msg: '이미 다른 칸에 사용한 선수입니다.' };
  }

  const pool = buildBingoPlayerPool(league);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const picked = byId.get(playerId);
  if (!picked) return { ok: false, msg: '선수를 찾을 수 없습니다.' };

  puzzle.guessesLeft = Math.max(0, puzzle.guessesLeft - 1);

  if (cell.validIds.includes(playerId)) {
    // Compute realistic rarity % (lower = rarer hidden gem!)
    const validPlayers = cell.validIds.map((id) => byId.get(id)).filter(Boolean);
    validPlayers.sort((a, b) => (b.career.war || 0) - (a.career.war || 0));
    const rankIdx = Math.max(0, validPlayers.findIndex((x) => x.id === playerId));
    const n = Math.max(1, validPlayers.length);
    let rarity;
    if (n === 1) {
      rarity = 100;
    } else {
      const share = Math.pow(0.76, rankIdx) / (1 + (n - 1) * 0.28);
      rarity = Math.max(1, Math.min(92, Math.round(share * 100)));
    }

    cell.solved = true;
    cell.pickedId = picked.id;
    cell.pickedName = picked.name;
    cell.pickedTeamId = picked.primaryTeamId;
    cell.pickedPos = picked.pos;
    cell.pickedAge = picked.age;
    cell.pickedIsForeign = picked.isForeign;
    cell.pickedIsAsiaQuarter = picked.isAsiaQuarter;
    cell.rarity = rarity;
    puzzle.usedPlayerIds.push(picked.id);
    puzzle.solvedCount = puzzle.cells.filter((c) => c.solved).length;
    puzzle.lastFeedback = { ok: true, msg: `정답! ${picked.name} (희귀도 ${rarity}%)` };
  } else {
    puzzle.lastFeedback = { ok: false, msg: `오답! ${picked.name} 선수는 해당 조건에 맞지 않습니다.` };
  }

  if (puzzle.guessesLeft <= 0 || puzzle.solvedCount >= 9) {
    puzzle.completed = true;
  }
  return { ok: true, correct: cell.solved, msg: puzzle.lastFeedback.msg };
}

export function getBingoRarityTotal(puzzle) {
  if (!puzzle?.cells) return 900;
  return puzzle.cells.reduce((sum, c) => sum + (c.solved ? (c.rarity || 50) : 100), 0);
}
