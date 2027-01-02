import { POS_KO, FA_SERVICE_YEARS, PLAYER_VALUES } from '../../data/constants.js';
import {
  calcOVR,
  isPitcher,
  calcBattingMetrics,
  calcPitchingMetrics,
  getPitcherVeloRpm,
  estimateFairSalary,
  computePitchUsage,
  freezeRetiredPeakSnapshot
} from '../../engine/player.js';
import {
  esc,
  fmtMoney,
  fmtAvg,
  fmtEra,
  fmtWar,
  renderOvrTrend,
  renderTeamLogo,
  renderPotential,
  renderPosPill,
  renderAttrBar
} from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

function buildCurrentSeasonSplits(league, p, pitcher, velo) {
  const prevSplits = p.seasonTeamSplits || [];
  if (prevSplits.length === 0) return null;
  const sub = (a, b) => {
    const out = {};
    for (const k of Object.keys(a || {})) {
      if (typeof a[k] === 'number') out[k] = Math.max(0, (a[k] || 0) - (b?.[k] || 0));
    }
    return out;
  };
  const sumPrev = {};
  for (const sp of prevSplits) {
    for (const [k, v] of Object.entries(sp.stats || {})) {
      if (typeof v === 'number') sumPrev[k] = (sumPrev[k] || 0) + v;
    }
  }
  const curDelta = sub(p.stats, sumPrev);
  const parts = [...prevSplits];
  if (p.teamId) {
    parts.push({ teamId: p.teamId, stats: curDelta });
  }
  const uniqueTeams = new Set(parts.map((x) => x.teamId).filter(Boolean));
  if (uniqueTeams.size < 2) return null;

  return parts.map((sp) => {
    const st = sp.stats || {};
    const mBat = !pitcher ? calcBattingMetrics(st, p) : null;
    const mPit = pitcher ? calcPitchingMetrics(st, p) : null;
    return {
      teamId: sp.teamId,
      teamShort: league.getTeam(sp.teamId)?.short || '-',
      ...st,
      avg: mBat ? mBat.avg : 0, obp: mBat ? mBat.obp : 0, slg: mBat ? mBat.slg : 0,
      ops: mBat ? mBat.ops : 0, wrcPlus: mBat ? mBat.wrcPlus : 0, fpct: mBat ? mBat.fpct : 1,
      era: mPit ? mPit.era : 0, whip: mPit ? mPit.whip : 0, irsPct: mPit ? mPit.irsPct : 0,
      avgVelo: velo?.avgVelo || '-', maxVelo: velo?.maxVelo || '-',
      avgRpm: velo?.avgRpm || '-', maxRpm: velo?.maxRpm || '-'
    };
  });
}

export function renderPlayerModal(league, playerId, uiState = {}) {
  const p = league.getPlayer(playerId);
  if (!p) return '';
  const isRetired = Boolean(p.isRetiredProfile || p.retiredYear || p.retired);
  // 은퇴 선수는 본인 최대 오버롤 당시 세부 능력치·구속·구종 기준으로 고정 표시!
  if (isRetired) freezeRetiredPeakSnapshot(p);
  const displayRatings = isRetired && p.peakRatings ? p.peakRatings : (p.ratings || {});
  const displayPitches = isRetired && Array.isArray(p.peakPitches) && p.peakPitches.length > 0 ? p.peakPitches : (p.pitches || []);
  const statViewPlayer = isRetired ? { ...p, ratings: displayRatings, pitches: displayPitches } : p;
  const team = !isRetired && p.teamId ? league.getTeam(p.teamId) : (p.primaryTeamId ? league.getTeam(p.primaryTeamId) : (p.teamId ? league.getTeam(p.teamId) : null));
  const ovr = calcOVR(statViewPlayer);
  const histPeakOvr = (p.history || []).filter((h) => !h.isOverseas).reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
  const displayOvr = isRetired ? Math.max(p.peakOvr || 0, histPeakOvr, ovr) : ovr;
  const displayPot = isRetired ? (p.peakPotentialTier || p.potentialTier) : p.potentialTier;
  const pitcher = isPitcher(p.pos);
  const sBat = !pitcher ? calcBattingMetrics(p.stats, p) : null;
  const sPit = pitcher ? calcPitchingMetrics(p.stats, p) : null;
  const velo = pitcher ? getPitcherVeloRpm(statViewPlayer) : null;
  const pitchWithUsage = pitcher ? computePitchUsage(displayPitches, p.pos) : [];
  const valInfo = PLAYER_VALUES[p.valueType] || PLAYER_VALUES.LOYALTY;
  const expandedSplits = uiState.expandedSplits || {};
  const ntCapsOpen = Boolean(uiState.expandedNtCaps?.[p.id]);

  const isMyPlayer = !isRetired && p.teamId === league.userTeamId;
  const isForeignScout = !isRetired && (league.foreignPool || []).some((x) => x.id === p.id);
  const isAsiaScout = !isRetired && (league.asiaQuarterPool || []).some((x) => x.id === p.id);
  const isScoutCandidate = isForeignScout || isAsiaScout;
  // 현재 해외 리그 소속 해외파 한국 선수 및 해외 진출 외국인: 해외 성적 표시! 국내 리그(KBO) 소속이면 국내 성적만 표시!
  const isCurrentlyOverseasKR = !isRetired && Boolean(p.isOverseasKorean) && !p.teamId;
  const isOverseasForeigner = !isRetired && !p.teamId && (p.isForeign || p.isAsiaQuarter) && (Boolean(p.leftForHigherLeague) || (league.overseasForeigners || []).some((x) => x.id === p.id));
  const isRetiredOverseasForeign = isRetired && (p.isForeign || p.isAsiaQuarter) && Boolean(p.leftForHigherLeague);
  const showOverseasHistory = isScoutCandidate || isCurrentlyOverseasKR || isOverseasForeigner || isRetiredOverseasForeign;

  // Build combined KBO-ONLY career totals (live KBO stats ONLY when active on a KBO team in current year & not yet archived!)
  const statsYear = Number(p.stats?.year || league.year);
  const alreadyArchivedStatsYear = (p.history || []).some((h) => Number(h.year) === statsYear && !h.isOverseas);
  const hasCurPlayed = !isRetired && !isScoutCandidate && !isCurrentlyOverseasKR && !isOverseasForeigner
    && Boolean(p.teamId) && statsYear === league.year && !alreadyArchivedStatsYear
    && (pitcher ? ((p.stats?.pg || 0) > 0) : ((p.stats?.g || 0) > 0));
  const tot = {};
  for (const k of Object.keys(p.career || {})) {
    tot[k] = (p.career[k] || 0) + (hasCurPlayed ? (p.stats?.[k] || 0) : 0);
  }
  const cBat = !pitcher ? calcBattingMetrics(tot, p) : null;
  const cPit = pitcher ? calcPitchingMetrics(tot, p) : null;

  const faRemain = isRetired
    ? (p.retiredYear ? `${p.retiredYear}년` : '-')
    : (isOverseasForeigner || isCurrentlyOverseasKR)
      ? `${p.originLeague || p.leftForHigherLeague || '해외'}`
      : (p.isForeign || p.isAsiaQuarter)
        ? (p.isAsiaQuarter ? '아시아쿼터(1년)' : '외국인(1년)')
        : p.pendingExtension
          ? `${p.pendingExtension.startYear} 연장`
          : Math.max(0, FA_SERVICE_YEARS - p.serviceYears) === 0
            ? 'FA 자격 충족'
            : `FA까지 ${FA_SERVICE_YEARS - p.serviceYears}년`;

  const attrHtml = pitcher
    ? `
      ${renderAttrBar('구속', displayRatings.velocity, 'amber')}
      ${renderAttrBar('구위', displayRatings.stuff, 'amber')}
      ${renderAttrBar('제구', displayRatings.control, 'amber')}
      ${renderAttrBar('멘탈', displayRatings.mental, 'amber')}
      ${renderAttrBar('체력', displayRatings.stamina, 'amber')}
      ${renderAttrBar('속구', displayRatings.fastball, 'amber')}
      ${renderAttrBar('변화', displayRatings.breaking, 'amber')}
      ${renderAttrBar('수비', displayRatings.fielding, 'green')}
      ${renderAttrBar('강습', displayRatings.reflex, 'green')}
      ${renderAttrBar('견제', displayRatings.pickoff, 'green')}
      ${renderAttrBar('상성', displayRatings.matchup, 'gray')}
      ${renderAttrBar('건강', displayRatings.health, 'gray')}
    `
    : `
      ${renderAttrBar('컨택', displayRatings.contact, 'amber')}
      ${renderAttrBar('장타', displayRatings.power, 'amber')}
      ${renderAttrBar('멘탈', displayRatings.mental, 'amber')}
      ${renderAttrBar('선구', displayRatings.eye, 'amber')}
      ${renderAttrBar('주력', displayRatings.speed, 'blue')}
      ${renderAttrBar('주루', displayRatings.baserunning, 'blue')}
      ${renderAttrBar('포구', displayRatings.fielding, 'green')}
      ${renderAttrBar('강습', displayRatings.reflex, 'green')}
      ${renderAttrBar('송구', displayRatings.throw, 'green')}
      ${renderAttrBar('어깨', displayRatings.arm ?? displayRatings.throw, 'green')}
      ${renderAttrBar('상성', displayRatings.matchup, 'gray')}
      ${renderAttrBar('건강', displayRatings.health, 'gray')}
    `;

  const curContractType = (!p.isForeign && !p.isAsiaQuarter)
    ? (p.contractDeal?.type === 'FA'
      ? 'FA'
      : p.contractDeal?.type === 'PRE_FA'
        ? 'PRE_FA'
        : (p.contractYears || 1) > 1
          ? ((p.preFAExtendedYear || (p.faCount || 0) === 0) ? 'PRE_FA' : 'FA')
          : null)
    : null;
  const showCurContractOnly = !hasCurPlayed && !isRetired && !isScoutCandidate && !isCurrentlyOverseasKR && !isOverseasForeigner
    && Boolean(p.teamId) && !alreadyArchivedStatsYear && Boolean(curContractType) && (league.currentDay || 0) > 0;

  const allSeasonRows = [];
  const seenRowKeys = new Set();
  if (hasCurPlayed || showCurContractOnly) {
    const curSplits = hasCurPlayed ? buildCurrentSeasonSplits(league, p, pitcher, velo) : null;
    seenRowKeys.add(`${league.year}_KBO`);
    allSeasonRows.push({
      year: `${league.year}*`,
      numYear: league.year,
      isCurrentSeason: true,
      isOverseas: false,
      noAppearance: !hasCurPlayed,
      contractType: curContractType,
      splitKey: `${p.id}_${league.year}`,
      teamId: p.teamId,
      teamShort: team?.short || '-',
      teamDisplay: curSplits ? (curSplits.length === 2 ? '두팀' : `${curSplits.length}팀`) : null,
      splits: curSplits,
      ovr,
      salary: p.salary,
      ...p.stats,
      avg: sBat ? sBat.avg : 0, obp: sBat ? sBat.obp : 0, slg: sBat ? sBat.slg : 0,
      ops: sBat ? sBat.ops : 0, wrcPlus: sBat ? sBat.wrcPlus : 0, fpct: sBat ? sBat.fpct : 1,
      era: sPit ? sPit.era : 0, whip: sPit ? sPit.whip : 0, irsPct: sPit ? sPit.irsPct : 0,
      avgVelo: velo ? velo.avgVelo : 0, maxVelo: velo ? velo.maxVelo : 0,
      avgRpm: velo ? velo.avgRpm : 0, maxRpm: velo ? velo.maxRpm : 0
    });
  }
  for (const h of [...(p.history || [])].reverse()) {
    // KBO 소속/복귀 선수는 국내 리그(KBO) 기록만 표시, 스카우트 후보·해외파·해외진출 외국인은 해외 성적도 표시!
    if (!showOverseasHistory && h.isOverseas) continue;
    const nYr = Number(String(h.year).replace(/[^0-9]/g, '')) || 0;
    const rKey = `${nYr}_${h.isOverseas ? 'OV' : 'KBO'}`;
    if (seenRowKeys.has(rKey)) continue;
    seenRowKeys.add(rKey);
    const resolvedShort = h.isOverseas
      ? (h.teamShort || h.league || '해외')
      : (h.teamDisplay || league.getTeam(h.teamId)?.short || h.teamShort || '-');
    allSeasonRows.push({
      ...h,
      numYear: nYr,
      isCurrentSeason: !isRetired && !isCurrentlyOverseasKR && !isOverseasForeigner && Boolean(p.teamId) && nYr === league.year && !h.isOverseas,
      splitKey: `${p.id}_${h.year}`,
      teamShort: resolvedShort,
      splits: h.splits ? h.splits.map((sp) => ({
        ...sp,
        teamShort: league.getTeam(sp.teamId)?.short || sp.teamShort || '-'
      })) : null
    });
  }
  // 최신 시즌이 위로 오도록 연도 내림차순 정렬 (동일 연도면 KBO 우선)
  allSeasonRows.sort((a, b) => (b.numYear - a.numYear) || (Number(!!a.isOverseas) - Number(!!b.isOverseas)));

  // #8 데뷔 시즌(파랑), 커리어 하이(빨강 — 최소 5시즌 이상 출전 시!), 현재 활동 시즌(초록) 마킹
  const kboRows = allSeasonRows.filter((r) => !r.isOverseas);
  if (kboRows.length > 0) {
    const debutRow = kboRows[kboRows.length - 1];
    debutRow.isDebutSeason = true;
    if (kboRows.length >= 5) {
      let bestRow = null;
      for (const kr of kboRows) {
        if ((kr.war || 0) > 0 && (!bestRow || (kr.war || 0) > (bestRow.war || 0))) {
          bestRow = kr;
        }
      }
      if (bestRow) bestRow.isCareerHigh = true;
    }
  }

  const renderTeamCell = (r, isSub = false) => {
    const tObj = r.teamId ? league.getTeam(r.teamId) : league.teams.find((x) => x.short === r.teamShort);
    if (isSub) return `<td class="left text-dim" style="padding-left:10px">└ ${tObj ? renderTeamLogo(tObj, 18) : esc(r.teamShort)}</td>`;
    if (r.splits && r.splits.length > 1) {
      const open = !!expandedSplits[r.splitKey];
      const orderedTeams = [];
      for (const sp of r.splits) {
        const spTeam = sp.teamId ? league.getTeam(sp.teamId) : league.teams.find((x) => x.short === sp.teamShort);
        if (!spTeam) continue;
        if (orderedTeams.length === 0 || orderedTeams[orderedTeams.length - 1].id !== spTeam.id) {
          orderedTeams.push(spTeam);
        }
      }
      if (orderedTeams.length >= 2) {
        const logosHtml = orderedTeams.map((tm, idx) => `
          <span style="display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:#0f172a;box-shadow:0 0 0 1.5px #0f172a;position:relative;z-index:${idx + 1};${idx > 0 ? 'margin-left:-7px;' : ''}">${renderTeamLogo(tm, 20)}</span>
        `).join('');
        return `<td class="left"><span class="link-name" data-action="toggle-split" data-key="${r.splitKey}" style="display:inline-flex;align-items:center;cursor:pointer;vertical-align:middle">${logosHtml}</span></td>`;
      }
      return `<td class="left"><span class="link-name text-gold fw-700" data-action="toggle-split" data-key="${r.splitKey}">${esc(r.teamDisplay || '두팀')} ${open ? '▲' : '▼'}</span></td>`;
    }
    if (r.isOverseas) {
      return `<td class="left"><span class="tag blue" style="padding:0 4px;font-size:10px">${esc(r.teamShort)}</span></td>`;
    }
    if (tObj) {
      return `<td class="left">${renderTeamLogo(tObj, 22)}</td>`;
    }
    return `<td class="left">${esc(r.teamShort)}</td>`;
  };

  const getRowHighlightCls = (r, isTotal, isSub) => {
    if (isTotal) return 'highlight-user fw-700';
    if (isSub) return 'text-sub';
    if (r.isCurrentSeason) return 'current-season-row';
    if (r.isCareerHigh) return 'career-high-row';
    if (r.isDebutSeason) return 'debut-season-row';
    return '';
  };

  // 기존 세이브 행의 FA / 비FA 다년계약 유형 추론 + 연봉 셀 색상 결정 (FA: 연한 초록, 비FA: 연한 파랑)
  const inferRowContractType = (r) => {
    if (!r || r.isOverseas || p.isForeign || p.isAsiaQuarter) return null;
    if (r.contractType === 'FA' || r.contractType === 'PRE_FA') return r.contractType;
    const yr = Number(r.numYear || 0);
    if (p.contractDeal && yr > 0) {
      const sy = Number(p.contractDeal.startYear || (Number(p.contractDeal.signedYear || 0) + 1));
      const ey = sy + Math.max(1, Number(p.contractDeal.totalYears || 1)) - 1;
      if (yr >= sy && yr <= ey) return p.contractDeal.type === 'PRE_FA' ? 'PRE_FA' : 'FA';
    }
    if (p.faSignedYear && yr > Number(p.faSignedYear) && yr <= Number(p.faSignedYear) + 5 && Number(r.salary || 0) >= 15000) {
      return 'FA';
    }
    if (p.preFAExtendedYear && yr > Number(p.preFAExtendedYear) && yr <= Number(p.preFAExtendedYear) + 6 && Number(r.salary || 0) >= 15000) {
      return 'PRE_FA';
    }
    return null;
  };
  const renderSalaryCell = (r, isTotal, isSub) => {
    if (isSub || !r.salary) return '<td>-</td>';
    if (isTotal) return `<td class="fw-700">${fmtMoney(r.salary)}</td>`;
    const cType = inferRowContractType(r);
    const cls = cType === 'FA' ? 'salary-fa' : cType === 'PRE_FA' ? 'salary-prefa' : '';
    return `<td class="${cls}">${fmtMoney(r.salary)}</td>`;
  };

  // #11 기본 화면 맨 오른쪽에 타율이 딱 보이도록 배치 + 현재/데뷔/커리어하이 행 배경 구분 (#8)
  const renderBatRow = (r, isTotal = false, isSub = false) => {
    const rowCls = getRowHighlightCls(r, isTotal, isSub);
    const blankStats = !isTotal && !isSub && !r.isOverseas && (Boolean(r.noAppearance) || ((r.g || 0) === 0 && (r.pa || 0) === 0));
    const main = `
      <tr class="${rowCls}" style="${isSub ? 'background:rgba(255,255,255,0.025)' : ''}">
        <td class="left fw-700">${isSub ? '' : r.year}</td>
        ${renderTeamCell(r, isSub)}
        <td>${isSub ? '-' : (r.ovr ?? '-')}</td>
        <td>${blankStats ? '-' : (r.g || 0)}</td>
        <td>${blankStats ? '-' : (r.ab || 0)}</td>
        <td>${blankStats ? '-' : (r.h || 0)}</td>
        <td>${blankStats ? '-' : (r.hr || 0)}</td>
        <td>${blankStats ? '-' : (r.rbi || 0)}</td>
        <td class="fw-700 text-gold">${blankStats ? '-' : fmtAvg(r.avg)}</td>
        <td>${blankStats ? '-' : fmtAvg(r.obp)}</td>
        <td>${blankStats ? '-' : fmtAvg(r.slg)}</td>
        <td>${blankStats ? '-' : (r.ops || 0).toFixed(3)}</td>
        <td>${blankStats ? '-' : (r.wrcPlus || 0)}</td>
        <td>${blankStats ? '-' : (r.r || 0)}</td>
        <td>${blankStats ? '-' : (r.d2 || 0)}</td>
        <td>${blankStats ? '-' : (r.d3 || 0)}</td>
        <td>${blankStats ? '-' : (r.sb || 0)}</td>
        <td>${blankStats ? '-' : (r.bb || 0)}</td>
        <td>${blankStats ? '-' : (r.so || 0)}</td>
        <td>${blankStats ? '-' : (r.pa || 0)}</td>
        <td>${blankStats ? '-' : (r.fpct ?? 1).toFixed(3)}</td>
        <td>${blankStats ? '-' : (r.ast || 0)}</td>
        <td>${blankStats ? '-' : fmtWar(r.bWar)}</td>
        <td>${blankStats ? '-' : fmtWar(r.dWar)}</td>
        <td class="text-gold fw-700">${blankStats ? '-' : fmtWar(r.war)}</td>
        ${renderSalaryCell(r, isTotal, isSub)}
      </tr>
    `;
    if (!isSub && !isTotal && r.splits && r.splits.length > 1 && expandedSplits[r.splitKey]) {
      return main + r.splits.map((sp) => renderBatRow(sp, false, true)).join('');
    }
    return main;
  };

  // 투수 열 순서: 시즌, 팀/리그, OVR, 경기, 선발, 승, 패, 이닝, 삼진, ERA, WHIP, 세, 홀 ...
  const renderPitRow = (r, isTotal = false, isSub = false) => {
    const outs = r.outs || 0;
    const ip = `${Math.floor(outs / 3)}.${outs % 3}`;
    const whipVal = r.whip !== undefined && Number.isFinite(Number(r.whip))
      ? Number(r.whip)
      : (outs > 0 ? (((r.pbb || 0) + (r.ph || 0)) / (outs / 3)) : 0);
    const safeIrsPct = Math.min(100, Math.max(0, Number(r.irsPct ?? 0)));
    const rowCls = getRowHighlightCls(r, isTotal, isSub);
    const blankStats = !isTotal && !isSub && !r.isOverseas && (Boolean(r.noAppearance) || ((r.pg || 0) === 0 && (r.outs || 0) === 0));
    const main = `
      <tr class="${rowCls}" style="${isSub ? 'background:rgba(255,255,255,0.025)' : ''}">
        <td class="left fw-700">${isSub ? '' : r.year}</td>
        ${renderTeamCell(r, isSub)}
        <td>${isSub ? '-' : (r.ovr ?? '-')}</td>
        <td>${blankStats ? '-' : (r.pg || 0)}</td>
        <td>${blankStats ? '-' : (r.gs || 0)}</td>
        <td>${blankStats ? '-' : (r.w || 0)}</td>
        <td>${blankStats ? '-' : (r.l || 0)}</td>
        <td>${blankStats ? '-' : ip}</td>
        <td>${blankStats ? '-' : (r.pso || 0)}</td>
        <td class="fw-700 text-gold">${blankStats ? '-' : fmtEra(r.era)}</td>
        <td>${blankStats ? '-' : whipVal.toFixed(2)}</td>
        <td>${blankStats ? '-' : (r.sv || 0)}</td>
        <td>${blankStats ? '-' : (r.hld || 0)}</td>
        <td>${blankStats ? '-' : (r.qs || 0)}</td>
        <td>${blankStats ? '-' : (r.qsp || 0)}</td>
        <td>${blankStats ? '-' : (r.cg || 0)}</td>
        <td>${blankStats ? '-' : (r.sho || 0)}</td>
        <td>${blankStats ? '-' : (r.phbp || 0)}</td>
        <td>${blankStats ? '-' : (r.ph || 0)}</td>
        <td>${blankStats ? '-' : (r.phr || 0)}</td>
        <td>${blankStats ? '-' : (r.wp || 0)}</td>
        <td>${blankStats ? '-' : `${safeIrsPct}%`}</td>
        <td>${blankStats ? '-' : (r.avgVelo || '-')}</td>
        <td>${blankStats ? '-' : (r.maxVelo || '-')}</td>
        <td>${blankStats ? '-' : (r.avgRpm || '-')}</td>
        <td>${blankStats ? '-' : (r.maxRpm || '-')}</td>
        <td>${blankStats ? '-' : fmtWar(r.dWar)}</td>
        <td class="text-gold fw-700">${blankStats ? '-' : fmtWar(r.war)}</td>
        ${renderSalaryCell(r, isTotal, isSub)}
      </tr>
    `;
    if (!isSub && !isTotal && r.splits && r.splits.length > 1 && expandedSplits[r.splitKey]) {
      return main + r.splits.map((sp) => renderPitRow(sp, false, true)).join('');
    }
    return main;
  };

  const hasKboPlayed = hasCurPlayed || showCurContractOnly || (p.history || []).some((h) => !h.isOverseas);
  const kboSeasonYears = Math.max(1, kboRows.length);
  const totalYearLabel = `${kboSeasonYears}년`;
  const kboTeamIdSet = new Set();
  for (const r of kboRows) {
    if (r.splits && r.splits.length) {
      for (const sp of r.splits) if (sp.teamId) kboTeamIdSet.add(sp.teamId);
    } else if (r.teamId) {
      kboTeamIdSet.add(r.teamId);
    }
  }
  for (const tid of p.teamsPlayed || []) if (tid) kboTeamIdSet.add(tid);
  if (p.teamId && !isRetired) kboTeamIdSet.add(p.teamId);
  const totalTeamLabel = kboTeamIdSet.size > 0 ? `${kboTeamIdSet.size}팀` : '-';
  const peakRowOvr = kboRows.reduce((mx, r) => Math.max(mx, Number(r.ovr || 0)), 0);
  const totalPeakOvr = Math.max(p.peakOvr || 0, peakRowOvr, ovr) || '-';
  const totalKboSalary = kboRows.reduce((sum, r) => sum + Number(r.salary || 0), 0);

  let totalRowHtml = '';
  if (hasKboPlayed) {
    totalRowHtml = pitcher
      ? renderPitRow({
          year: totalYearLabel, teamShort: totalTeamLabel, ovr: totalPeakOvr,
          ...tot, era: cPit.era, whip: cPit.whip, irsPct: cPit.irsPct,
          avgVelo: velo?.avgVelo || '-', maxVelo: velo?.maxVelo || '-',
          avgRpm: velo?.avgRpm || '-', maxRpm: velo?.maxRpm || '-', salary: totalKboSalary
        }, true)
      : renderBatRow({
          year: totalYearLabel, teamShort: totalTeamLabel, ovr: totalPeakOvr,
          ...tot, avg: cBat.avg, obp: cBat.obp, slg: cBat.slg,
          ops: cBat.ops, wrcPlus: cBat.wrcPlus, fpct: cBat.fpct, salary: totalKboSalary
        }, true);
  } else if (isCurrentlyOverseasKR && allSeasonRows.length > 0) {
    // 해외파 한국 선수(KBO 미경험)의 해외 통산 합계 행
    const ovTot = {};
    const sumKeys = pitcher
      ? ['pg', 'gs', 'outs', 'w', 'l', 'hld', 'sv', 'pso', 'qs', 'qsp', 'cg', 'sho', 'phbp', 'ph', 'phr', 'pbb', 'er', 'wp', 'war', 'dWar']
      : ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'bb', 'so', 'ast', 'war', 'bWar', 'dWar'];
    for (const k of sumKeys) ovTot[k] = allSeasonRows.reduce((s, r) => s + Number(r[k] || 0), 0);
    if (pitcher) {
      const ovEra = ovTot.outs > 0 ? Number(((ovTot.er * 27) / ovTot.outs).toFixed(2)) : 0;
      const ovWhip = ovTot.outs > 0 ? Number((((ovTot.pbb || 0) + (ovTot.ph || 0)) / (ovTot.outs / 3)).toFixed(2)) : 0;
      totalRowHtml = renderPitRow({
        year: `${allSeasonRows.length}년`, teamShort: '-', ovr: '-',
        ...ovTot, era: ovEra, whip: ovWhip, irsPct: 0,
        avgVelo: velo?.avgVelo || '-', maxVelo: velo?.maxVelo || '-',
        avgRpm: velo?.avgRpm || '-', maxRpm: velo?.maxRpm || '-', salary: 0
      }, true);
    } else {
      const ovAvg = ovTot.ab > 0 ? ovTot.h / ovTot.ab : 0;
      const ovObp = ovTot.pa > 0 ? (ovTot.h + ovTot.bb) / ovTot.pa : 0;
      const tb = ovTot.h + ovTot.d2 + ovTot.d3 * 2 + ovTot.hr * 3;
      const ovSlg = ovTot.ab > 0 ? tb / ovTot.ab : 0;
      const ovOps = ovObp + ovSlg;
      const ovWrc = Math.round(100 + (ovOps - 0.745) * 240);
      totalRowHtml = renderBatRow({
        year: `${allSeasonRows.length}년`, teamShort: '-', ovr: '-',
        ...ovTot, avg: ovAvg, obp: ovObp, slg: ovSlg,
        ops: ovOps, wrcPlus: ovWrc, fpct: 0.985, salary: 0
      }, true);
    }
  }

  const hidePot = isScoutCandidate;
  const myTeamAll = league.getTeamPlayers(league.userTeamId);
  const myForeigns = myTeamAll.filter((x) => x.isForeign);
  const myForeignCount = myForeigns.length;
  const myAsiaCount = myTeamAll.filter((x) => x.isAsiaQuarter).length;
  const myAllImported = myTeamAll.filter((x) => x.isForeign || x.isAsiaQuarter);
  const myImpPit = myAllImported.filter((x) => isPitcher(x.pos)).length;
  const myImpBat = myAllImported.length - myImpPit;
  const importRoleBlocked = (isForeignScout || isAsiaScout) && myAllImported.length >= 3 && ((pitcher && myImpBat === 0) || (!pitcher && myImpPit === 0));
  const cooldownBlocked = league.phase === 'REGULAR' && (league.foreignSignCooldownDays || 0) > 0;
  const asiaCooldownBlocked = league.phase === 'REGULAR' && (league.asiaSignCooldownDays || 0) > 0;
  const liveTop100Badges = league.getPlayerLiveTop100Badges ? league.getPlayerLiveTop100Badges(p) : [];
  const hasPendingExt = Boolean(!isRetired && p.pendingExtension);
  const preFACooldown = Math.max(0, Number(p.preFACooldownGames || 0));
  const canPreFA = !isRetired && isMyPlayer && !p.isForeign && !p.isAsiaQuarter
    && p.serviceYears >= 5 && p.serviceYears < FA_SERVICE_YEARS
    && !hasPendingExt && (p.contractYears || 1) <= 1;
  const isLarryBird = !isRetired && league.larryBirdByTeam?.[league.userTeamId] === p.id;
  const isCaptain = !isRetired && league.isPlayerCaptain?.(p.id, p.teamId);
  const captainRoleLabel = isPitcher(p.pos) ? '투수 캡틴' : '타자 캡틴';
  const isHofProfile = Boolean(p.hofYear || (league.hof || []).some((h) => h.id === p.id));
  const isRetNumProfile = (league.retiredNumbers || []).some((r) => r.playerId === p.id || (r.name === p.name && r.pos === p.pos));
  const isFreeAgentProfile = !isRetired && !isScoutCandidate && !isCurrentlyOverseasKR && !isOverseasForeigner && !p.teamId;
  const profileToneCls = isRetNumProfile
    ? ' retnum-profile'
    : isHofProfile
      ? ' hof-profile'
      : (isCurrentlyOverseasKR || isOverseasForeigner)
        ? ' overseas-profile'
        : isRetired
          ? ' retired-profile'
          : isFreeAgentProfile
            ? ' freeagent-profile'
            : '';
  const profileSheetCls = `modal-sheet${profileToneCls}`;
  // #12 감독이 된 은퇴 선수는 은퇴 당시 나이와 현재 나이 둘 다 표시!
  const activeMgrObj = (league.managers || []).find((m) => m.formerPlayerId === p.id);
  const retiredMgrObj = !activeMgrObj ? (league.retiredManagers || []).find((m) => m.formerPlayerId === p.id) : null;
  const ageDisplayText = activeMgrObj
    ? `은퇴 ${p.age}세 · 현재 ${activeMgrObj.age}세 (감독)`
    : retiredMgrObj
      ? `은퇴 ${p.age}세 · 현재 ${retiredMgrObj.age}세`
      : `${p.age}세`;
  const suggestedExtSal = Math.round(estimateFairSalary(p, { isFAMarket: true, benchmark: league.getSalaryBenchmark() }) * 1.25 / 1000) * 1000;
  const suggestedUk = Math.floor(suggestedExtSal / 10000);
  const suggestedCheon = Math.min(9, Math.max(0, Math.round((suggestedExtSal % 10000) / 1000)));

  return `
    <div class="modal-backdrop" data-action="close-modal">
      <div class="${profileSheetCls}">
        <div class="modal-head">
          <div class="row">
            ${renderPlayerPortrait(p, team, { size: 58 })}
            <div>
              <div class="row" style="flex-wrap:wrap;gap:4px">
                ${renderPosPill(p.pos)}
                <strong style="font-size:16px">${esc(p.name)}</strong>
                ${isRetired ? '<span class="tag">은퇴</span>' : ''}
                ${isRetNumProfile ? '<span class="tag retnum">영구결번</span>' : (isHofProfile ? '<span class="tag gold">명예의 전당</span>' : '')}
                ${p.isForeign ? '<span class="tag blue">외국인</span>' : ''}
                ${p.isAsiaQuarter ? '<span class="tag green">아시아쿼터</span>' : ''}
                ${p.isDevelopmentPlayer ? '<span class="tag">육성</span>' : ''}
                ${p.isReincarnation ? '<span class="tag gold">환생</span>' : ''}
                ${isLarryBird ? '<span class="tag gold">래리버드</span>' : ''}
                ${isCaptain ? `<span class="tag gold">C✓ ${captainRoleLabel}</span>` : ''}
                ${p.noDemotion ? '<span class="tag blue">2군거부권</span>' : ''}
                ${p.tradeRequested ? '<span class="tag red">트레이드 요청</span>' : ''}
                ${p.injuryDays > 0 ? `<span class="tag red">부상 ${p.injuryDays}일</span>` : ''}
              </div>
              <div class="fs-11 text-sub">
                ${team ? esc(team.fullName) : ((p.isOverseasKorean || isOverseasForeigner) ? `${esc(p.originLeague || p.leftForHigherLeague || '해외')} 리그 소속` : '무소속')} · ${POS_KO[p.pos] || p.pos}${!pitcher && p.secondaryPositions?.length ? ` (부: ${p.secondaryPositions.join(', ')})` : ''} · ${p.hands}
              </div>
              <div class="fs-11 text-sub">
                ${ageDisplayText}${p.heightCm && p.weightKg ? ` · ${p.heightCm}cm / ${p.weightKg}kg` : ''}
              </div>
              <div class="fs-11 text-gold">입단: ${esc(p.entryPath || `${p.draftYear}년 입단`)}</div>
            </div>
          </div>
          <button class="close-btn" data-action="close-modal">✕</button>
        </div>

        <div class="modal-body">
          <div class="kpi-grid cols-4">
            <div class="kpi-box"><div class="kpi-label">${isRetired ? '최고 오버롤' : '오버롤'}</div><div class="kpi-val num">${displayOvr} ${isRetired ? '' : renderOvrTrend(p)}</div></div>
            <div class="kpi-box"><div class="kpi-label">잠재력</div><div class="kpi-val num">${renderPotential(displayPot, hidePot)}</div></div>
            <div class="kpi-box"><div class="kpi-label">연봉 / 계약</div><div class="kpi-val num" style="font-size:12px">${isRetired || isOverseasForeigner ? '-' : `${fmtMoney(p.salary)}<br><span class="text-dim">${p.contractYears}년${p.contractOption?.plusYears ? `+${p.contractOption.plusYears}` : ''}</span>`}</div></div>
            <div class="kpi-box"><div class="kpi-label">상태 / FA</div><div class="kpi-val" style="font-size:11px">${isRetired ? '<span class="text-sub">은퇴</span>' : isScoutCandidate ? '<span class="text-gold">영입 후보</span>' : (isCurrentlyOverseasKR || isOverseasForeigner) ? '<span class="text-blue">해외 리그</span>' : p.rosterLevel === 1 ? '<span class="text-green">1군</span>' : '<span class="text-sub">2군</span>'}<br><span class="text-dim">${faRemain}</span></div></div>
          </div>

          ${isScoutCandidate && p.prevLeagueStats ? `
            <div class="card gold-border mt-10" style="padding:9px 11px">
              <div class="fs-11 text-sub">직전 해외 리그 성적</div>
              <div class="fs-12 fw-700 text-gold mt-6">${esc(p.prevLeagueStats)}</div>
              <div class="fs-11 text-dim mt-6">잠재력 등급은 계약 체결 후 공개됩니다.</div>
              <button class="btn ${isAsiaScout ? 'btn-green' : 'btn-primary'} btn-sm w-full mt-10"
                ${(isForeignScout && (myForeignCount >= 3 || cooldownBlocked || importRoleBlocked)) || (isAsiaScout && (myAsiaCount >= 1 || asiaCooldownBlocked || importRoleBlocked)) ? 'disabled' : ''}
                data-action="${isAsiaScout ? 'sign-asia' : 'sign-foreign'}" data-id="${p.id}">
                ${isAsiaScout
                  ? (asiaCooldownBlocked ? `아시아 쿼터 방출 쿨다운 (${league.asiaSignCooldownDays}일 남음)` : myAsiaCount >= 1 ? '아시아쿼터 정원(1명) 초과' : importRoleBlocked ? '포지션 구성 불가' : '이 선수 아시아쿼터 계약하기')
                  : (cooldownBlocked ? `외국인 방출 쿨다운 (${league.foreignSignCooldownDays}일 남음)` : myForeignCount >= 3 ? '외국인 정원(3명) 초과' : importRoleBlocked ? '포지션 구성 불가' : '이 선수 외국인 영입하기')}
              </button>
            </div>
          ` : ''}

          <div class="card mt-10" style="padding:9px 11px">
            <div class="row-between fs-11">
              <span>가치관: <b class="text-gold">${esc(valInfo.label)}</b></span>
              <span>팀 애정도: ${isRetired || !p.teamId ? '<b class="text-dim">-</b>' : `<b class="${(p.affection || 60) >= 70 ? 'text-green' : (p.affection || 60) <= 30 ? 'text-red' : ''}">${p.affection || 60}</b>`}</span>
              <span class="${p.nationalTeamCaps?.length ? 'clickable link-name' : ''}" ${p.nationalTeamCaps?.length ? `data-action="toggle-nt-caps" data-id="${p.id}"` : ''}>국가대표: <b>${p.nationalTeamCaps?.length || 0}회</b></span>
              <span>올스타: <b>${p.allStarYears?.length || 0}회</b></span>
            </div>
            ${ntCapsOpen && p.nationalTeamCaps?.length ? `<div class="fs-11 text-dim mt-6" style="padding-top:6px;border-top:1px solid rgba(255,255,255,0.06);line-height:1.5">${p.nationalTeamCaps.map((cap) => {
              const cls = cap.includes('금메달') ? 'medal-gold' : cap.includes('은메달') ? 'medal-silver' : cap.includes('동메달') ? 'medal-bronze' : '';
              return cls ? `<span class="${cls}">${esc(cap)}</span>` : esc(cap);
            }).join(', ')}</div>` : ''}
          </div>

          ${(() => {
            if (isRetired || isOverseasForeigner || isCurrentlyOverseasKR) return '';
            const cards = [];
            if (hasPendingExt) {
              const ext = p.pendingExtension;
              cards.push(`
                <div class="card gold-border mt-10" style="padding:9px 11px">
                  <div class="row-between fs-11">
                    <span class="fw-700 text-gold">✅ 비FA 연장계약 확정 (${ext.startYear}시즌부터)</span>
                    <span class="tag blue">잔여 ${ext.years}년</span>
                  </div>
                  <div class="fs-12 fw-700 mt-6">${ext.years}년 총 ${fmtMoney(ext.annualSalary * ext.years)} <span class="fs-11 text-sub">(연 ${fmtMoney(ext.annualSalary)})</span></div>
                </div>
              `);
            }
            let deal = p.contractDeal || null;
            if (!deal && !p.isForeign && !p.isAsiaQuarter && (p.contractYears || 0) > 1) {
              // 기존(v81 이전) 세이브에서 체결된 연장/FA 다년계약도 총 기간·총액·잔여 년수 자동 복원 표시!
              const kboHist = (p.history || []).filter((h) => !h.isOverseas);
              let prevSameSal = 0;
              for (let i = kboHist.length - 1; i >= 0; i--) {
                if (Math.abs((kboHist[i].salary || 0) - (p.salary || 0)) < 500) prevSameSal += 1;
                else break;
              }
              const optYrs = Number(p.contractOption?.dealYears || 0);
              const signedY = Number(p.preFAExtendedYear || p.faSignedYear || 0);
              const elapsedByYear = signedY > 0 ? Math.max(0, (league.year || 2026) - signedY - 1) : 0;
              const estTotalYears = Math.max(p.contractYears, optYrs, p.contractYears + Math.max(prevSameSal, elapsedByYear));
              const isPreFaDeal = Boolean(p.preFAExtendedYear || (p.faCount || 0) === 0);
              deal = {
                type: isPreFaDeal ? 'PRE_FA' : 'FA',
                totalYears: estTotalYears,
                annualSalary: p.salary,
                totalValue: p.salary * estTotalYears
              };
            }
            if (deal && (p.contractYears || 0) > 0) {
              const title = deal.type === 'PRE_FA' ? '📝 비FA 연장계약' : '✍️ FA 다년계약';
              cards.push(`
                <div class="card mt-10" style="padding:9px 11px;border-color:rgba(234,185,91,0.4)">
                  <div class="row-between fs-11">
                    <span class="fw-700 text-gold">${title}</span>
                    <span class="tag blue">잔여 ${p.contractYears}년${p.contractOption?.plusYears ? ` (+${p.contractOption.plusYears})` : ''}</span>
                  </div>
                  <div class="fs-12 fw-700 mt-6">${deal.totalYears}년 총 ${fmtMoney(deal.totalValue)} <span class="fs-11 text-sub">(연 ${fmtMoney(deal.annualSalary)})</span></div>
                </div>
              `);
            }
            return cards.join('');
          })()}

          ${p.injuryDays > 0 ? `<div class="card" style="border-color:rgba(235,87,94,0.4);padding:9px 11px"><span class="text-red fw-700">부상 리포트:</span> ${esc(p.injuryNote)} (복귀까지 약 ${p.injuryDays}일)</div>` : ''}

          ${pitcher && velo ? `
            <div class="card">
              <div class="card-title mb-6">🔥 보유 구종 & 직구 구속/회전수</div>
              <div class="kpi-grid cols-4 mb-6">
                <div class="kpi-box"><div class="kpi-label">평균 구속</div><div class="kpi-val num" style="font-size:13px">${velo.avgVelo}km</div></div>
                <div class="kpi-box"><div class="kpi-label">최대 구속</div><div class="kpi-val num gold" style="font-size:13px">${velo.maxVelo}km</div></div>
                <div class="kpi-box"><div class="kpi-label">평균 RPM</div><div class="kpi-val num" style="font-size:13px">${velo.avgRpm}</div></div>
                <div class="kpi-box"><div class="kpi-label">최대 RPM</div><div class="kpi-val num gold" style="font-size:13px">${velo.maxRpm}</div></div>
              </div>
              <div class="chip-row" style="margin-bottom:0">
                ${pitchWithUsage.map((pt) => `<span class="tag blue">${esc(pt.name)} <b>${pt.usage}%</b></span>`).join('')}
              </div>
            </div>
          ` : ''}

          <div class="mt-10">
            <div class="card-title mb-6">세부 능력치</div>
            <div class="attr-grid">${attrHtml}</div>
          </div>

          <div class="card mt-10">
            <div class="card-head">
              <div class="card-title">📊 연도별 커리어 성적</div>
              <span class="card-sub">
                <span class="text-green">●현재</span>
                <span class="text-blue" style="margin-left:5px">●데뷔</span>
                <span class="text-red" style="margin-left:5px">●커리어하이</span>
              </span>
            </div>
            <div class="table-wrap career-table-scroll">
              <table class="stat-table career-stat-table">
                <thead>
                  ${pitcher
                    ? `<tr><th class="left">시즌</th><th class="left">${isScoutCandidate ? '리그' : '팀'}</th><th>OVR</th><th>경기</th><th>선발</th><th>승</th><th>패</th><th>이닝</th><th>삼진</th><th class="text-gold">ERA</th><th>WHIP</th><th>세</th><th>홀</th><th>QS</th><th>QS+</th><th>완투</th><th>완봉</th><th>사구</th><th>피안타</th><th>피홈런</th><th>폭투</th><th>승계%</th><th>평균구속</th><th>최대구속</th><th>평균RPM</th><th>최대RPM</th><th>dWAR</th><th>WAR</th><th>연봉</th></tr>`
                    : `<tr><th class="left">시즌</th><th class="left">${isScoutCandidate ? '리그' : '팀'}</th><th>OVR</th><th>경기</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th class="text-gold">타율</th><th>출루율</th><th>장타율</th><th>OPS</th><th>wRC+</th><th>득점</th><th>2루타</th><th>3루타</th><th>도루</th><th>볼넷</th><th>삼진</th><th>타석</th><th>수비율</th><th>보살</th><th>bWAR</th><th>dWAR</th><th>WAR</th><th>연봉</th></tr>`}
                </thead>
                <tbody>
                  ${totalRowHtml}
                  ${allSeasonRows.map((r) => pitcher ? renderPitRow(r) : renderBatRow(r)).join('') || `<tr><td colspan="12" class="left text-dim">아직 출장 기록이 없습니다.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          ${(() => {
            // #5 같은 상/올스타 연도 합치기 + 5회 이상은 앞 4년 + 외 N회 클릭 펼치기!
            const expandedGroups = uiState.expandedAwardGroups || {};
            const awardMap = new Map();
            const addGrouped = (title, yearNum, icon = '') => {
              const key = `${icon}|${title}`;
              if (!awardMap.has(key)) awardMap.set(key, { key, title, icon, years: [], raw: [] });
              const g = awardMap.get(key);
              if (yearNum && !g.years.includes(yearNum)) g.years.push(yearNum);
            };
            const ungrouped = [];
            for (const a of p.awards || []) {
              const m = String(a).match(/^(\d{4})\s+(.+)$/);
              if (m) addGrouped(m[2].trim(), Number(m[1]), '');
              else ungrouped.push(a);
            }
            for (const y of (p.allStarYears || []).filter((yr) => Number(yr) > 0)) {
              addGrouped('올스타', Number(y), '⭐ ');
            }
            const getAwardOrder = (title) => {
              const t = String(title || '');
              if (t === '정규시즌 MVP') return 10;
              if (t === '한국시리즈 MVP') return 15;
              if (t === '포스트시즌 MVP') return 20;
              if (t === '장효조상') return 25;
              if (t === '최동원상') return 27;
              if (t === '올해의 구원투수상') return 30;
              if (t === '신인왕') return 35;
              if (t.includes('기량발전상')) return 40;
              if (t.includes('재기상')) return 43;
              if (t.includes('플래티넘')) return 48;
              if (t.includes('골든글러브') && !t.includes('사랑의')) return 52;
              if (t.includes('골드글러브')) return 52;
              if (t.includes('실버슬러거')) return 55;
              if (t.includes('수비상')) return 58;
              if (t.includes('사랑의 골든글러브')) return 62;
              if (t.includes('페어플레이상')) return 64;
              if (t === '타격왕') return 70;
              if (t === '홈런왕') return 71;
              if (t === '타점왕') return 72;
              if (t === '안타왕') return 73;
              if (t === '득점왕') return 74;
              if (t === '도루왕') return 75;
              if (t === '다승왕') return 76;
              if (t === '평균자책점왕') return 77;
              if (t === '탈삼진왕') return 78;
              if (t === '세이브왕') return 79;
              if (t === '홀드왕') return 80;
              if (t.includes('퍼펙트')) return 84;
              if (t.includes('노히트')) return 85;
              if (t.includes('사이클링')) return 86;
              if (t === '올스타전 MVP') return 90;
              if (t === '올스타') return 95;
              return 100;
            };
            const groupedItems = [...awardMap.values()]
              .map((g) => {
                g.years.sort((a, b) => a - b);
                return g;
              })
              .sort((a, b) => getAwardOrder(a.title) - getAwardOrder(b.title) || a.title.localeCompare(b.title, 'ko'));
            ungrouped.sort((a, b) => getAwardOrder(a) - getAwardOrder(b) || String(a).localeCompare(String(b), 'ko'));
            const hasAny = groupedItems.length || ungrouped.length || liveTop100Badges.length;
            if (!hasAny) return '';
            const renderGroupChip = (g) => {
              const cnt = g.years.length;
              if (cnt >= 5) {
                const isOpen = !!expandedGroups[`${p.id}_${g.key}`];
                const txt = isOpen
                  ? `${g.icon}${g.years.map((y) => `${y}년`).join(', ')} ${g.title} (${cnt}회) ▲`
                  : `${g.icon}${g.years.slice(0, 4).map((y) => `${y}년`).join(', ')} 외 ${cnt - 4}회 ${g.title} ▼`;
                return `<span class="tag gold clickable" data-action="toggle-award-group" data-key="${esc(`${p.id}_${g.key}`)}">${esc(txt)}</span>`;
              }
              return `<span class="tag gold">${esc(`${g.icon}${g.years.join(', ')} ${g.title}`)}</span>`;
            };
            return `
            <div class="card">
              <div class="card-title mb-6">수상 및 대기록</div>
              <div class="chip-row awards-chip-row" style="margin-bottom:0">
                ${groupedItems.map(renderGroupChip).join('')}
                ${ungrouped.map((a) => `<span class="tag gold">${esc(a)}</span>`).join('')}
                ${liveTop100Badges.map((b) => `<span class="tag blue">📊 ${esc(b)}</span>`).join('')}
              </div>
            </div>
            `;
          })()}

          ${canPreFA && !uiState?.inMatchScreen ? `
            <div class="card gold-border">
              <div class="card-head" style="margin-bottom:6px">
                <div class="card-title">📝 비FA 사전 다년 연장계약 제안</div>
                ${preFACooldown > 0 ? `<span class="tag red">${preFACooldown}경기 후 재제안</span>` : `<span class="tag blue">${league.year + 1}시즌부터 적용</span>`}
              </div>
              <div class="row" style="flex-wrap:wrap;gap:6px">
                <div class="money-inputs">
                  <input id="prefa-years" type="number" min="2" max="10" value="4" class="input-field money-num" ${preFACooldown > 0 ? 'disabled' : ''} />
                  <span class="fs-11 fw-700">년</span>
                </div>
                <div class="money-inputs">
                  <span class="fs-11 text-sub">연봉</span>
                  <input id="prefa-uk" type="number" min="0" max="50" value="${suggestedUk}" class="input-field money-num" ${preFACooldown > 0 ? 'disabled' : ''} />
                  <span class="fs-11 fw-700">억</span>
                  <input id="prefa-cheon" type="number" min="0" max="9" value="${suggestedCheon}" class="input-field money-num" ${preFACooldown > 0 ? 'disabled' : ''} />
                  <span class="fs-11 fw-700">천만</span>
                </div>
                <button class="btn btn-primary btn-xs" data-action="extend-prefa" data-id="${p.id}" ${preFACooldown > 0 ? 'disabled' : ''}>제안</button>
              </div>
            </div>
          ` : ''}

          ${isMyPlayer && !uiState?.inMatchScreen ? `
            <div class="row mt-10" style="flex-wrap:wrap">
              <button class="btn btn-danger btn-sm w-full" data-action="release-player" data-id="${p.id}">방출</button>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}
