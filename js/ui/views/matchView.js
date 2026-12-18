import { ALL_STAR_DIVISIONS, OFFSEASON_PHASES, SIM_STYLES } from '../../data/constants.js';
import { calcOVR, calcBattingMetrics, calcPitchingMetrics } from '../../engine/player.js';
import { esc, fmtAvg, fmtEra, fmtWar, fmtShortPlayerName, renderTeamBadge, renderTeamLogo, renderPosPill } from '../helpers.js';
import { renderPlayerPortrait, renderMysteryPortrait } from '../portrait.js';

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildNewsPlayerLinker(league) {
  const nameToId = new Map();
  const teamWords = new Set();
  for (const t of league.teams || []) {
    if (t.short) teamWords.add(t.short);
    if (t.fullName) teamWords.add(t.fullName);
  }
  const register = (p, allowShortLast = false) => {
    if (!p || !p.id || !p.name) return;
    const nm = String(p.name).trim();
    if (nm.length >= 2 && !teamWords.has(nm) && !nameToId.has(nm)) {
      nameToId.set(nm, p.id);
    }
    if (allowShortLast && (p.isForeign || p.isAsiaQuarter) && nm.includes(' ')) {
      const parts = nm.split(/\s+/);
      const last = parts[parts.length - 1];
      if (last && last.length >= 2 && !teamWords.has(last) && !nameToId.has(last)) {
        nameToId.set(last, p.id);
      }
    }
  };
  for (const p of league.players || []) register(p, false);
  for (const p of league.overseasKoreans || []) register(p, false);
  for (const p of league.foreignPool || []) register(p, false);
  for (const p of league.asiaQuarterPool || []) register(p, false);
  for (const p of league.offseason?.faPool || []) register(p, false);
  for (const p of league.retiredPlayers || []) register(p, false);
  for (const p of league.hof || []) register(p, false);
  if (league.careerArchive) {
    for (const p of Object.values(league.careerArchive)) register(p, false);
  }
  // 2차 패스: 외국인 성(last name)이 뉴스에 쓰였을 때도 클릭 가능하도록 등록
  for (const p of league.players || []) register(p, true);
  for (const p of league.foreignPool || []) register(p, true);
  for (const p of league.asiaQuarterPool || []) register(p, true);

  const names = Array.from(nameToId.keys()).sort((a, b) => b.length - a.length);
  if (!names.length) return (text) => esc(text);
  const re = new RegExp(names.map(escapeRegExp).join('|'), 'g');
  const isWordBefore = /[가-힣A-Za-z]/;
  const isLatin = /[A-Za-z]/;
  const isHangul = /[가-힣]/;
  const krParticleStart = /[이가은는을를의와과도만에로으랑하되]/;

  return (rawText) => {
    const str = String(rawText ?? '');
    if (!str) return '';
    re.lastIndex = 0;
    let out = '';
    let lastIdx = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      const matched = m[0];
      const start = m.index;
      const end = start + matched.length;
      const prev = start > 0 ? str[start - 1] : '';
      const next = end < str.length ? str[end] : '';
      let valid = true;
      if (prev && isWordBefore.test(prev)) valid = false;
      if (valid && isLatin.test(matched[matched.length - 1]) && next && isLatin.test(next)) valid = false;
      if (valid && matched.length === 2 && isHangul.test(matched) && next && isHangul.test(next) && !krParticleStart.test(next)) valid = false;
      if (!valid) continue;
      const pid = nameToId.get(matched);
      if (!pid) continue;
      out += esc(str.slice(lastIdx, start));
      out += `<span class="link-name clickable" data-action="open-player" data-id="${esc(pid)}">${esc(matched)}</span>`;
      lastIdx = end;
    }
    out += esc(str.slice(lastIdx));
    return out;
  };
}

function renderStrikeZone(ev, atBatPitches = []) {
  if (!ev) return '';
  const px = ev.px ?? 50;
  const py = ev.py ?? 50;
  const ballColor = ev.call === 'BALL' ? '#38c98a'
    : ev.call === 'SCORE' || ev.call === 'INPLAY' ? '#eab95b'
    : ev.call === 'FOUL' ? '#cbd5e1'
    : '#eb575e';

  const prevDots = atBatPitches.slice(0, -1).map((p) => {
    const c = p.call === 'BALL' ? '#38c98a' : p.call === 'FOUL' ? '#94a3b8' : '#eb575e';
    return `<circle cx="${p.px ?? 50}" cy="${p.py ?? 50}" r="4.5" fill="${c}" opacity="0.38" stroke="#fff" stroke-width="0.6"/>`;
  }).join('');

  return `
    <div class="strike-zone-wrap" style="flex-direction:column" aria-label="스트라이크 존">
      <div class="fs-10 text-gold fw-700 num" style="text-align:center;margin-bottom:2px;white-space:nowrap">${ev.velo}km ${esc(ev.pitchName)}</div>
      <svg viewBox="0 0 100 106" width="76" height="80" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="2" width="96" height="94" rx="8" fill="#09101d" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
        <rect x="22" y="18" width="56" height="60" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.5)" stroke-width="1.3"/>
        <line x1="40.7" y1="18" x2="40.7" y2="78" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
        <line x1="59.3" y1="18" x2="59.3" y2="78" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
        <line x1="22" y1="38" x2="78" y2="38" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
        <line x1="22" y1="58" x2="78" y2="58" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
        <polygon points="35,91 65,91 65,96 50,102 35,96" fill="rgba(255,255,255,0.28)"/>
        ${prevDots}
        <circle cx="${px}" cy="${py}" r="8" fill="${ballColor}" opacity="0.24"/>
        <circle cx="${px}" cy="${py}" r="5" fill="${ballColor}" stroke="#ffffff" stroke-width="1.2"/>
        <text x="${px}" y="${py + 2.4}" text-anchor="middle" font-size="6.6" font-weight="800" fill="#0b1019">${ev.pitchNum || ''}</text>
      </svg>
    </div>
  `;
}

function renderMatchTeamIcon(team, size = 15) {
  if (!team) return '';
  if (team.isNational) return `<span style="font-size:${size}px;line-height:1">${team.flag || '🌐'}</span>`;
  if (team.id === 'DREAM' || team.id === 'NANUM') {
    return `<span style="display:inline-flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:4px;background:${team.color || '#2563eb'};color:#fff;font-size:${Math.max(9, Math.round(size * 0.65))}px;font-weight:900">★</span>`;
  }
  return renderTeamLogo(team, size);
}

// 정밀 기하학 야구장 (#7 외야는 잔디 안쪽, 투수는 마운드 중앙, 클릭 시 선수 프로필 오픈!)
function renderArenaField(displayGame, curPitch) {
  const [b1, b2, b3] = curPitch?.bases || [false, false, false];
  const isDefOppWorld = !!(displayGame.isNationalGame && curPitch?.half === 'top');
  const defFielders = curPitch?.half === 'top' ? displayGame.homeFielders : displayGame.awayFielders;

  // viewBox 200x180 정밀 좌표: 1루(73%,65.5%) / 3루(27%,65.5%) 베이스 점등과 절대 겹치지 않게 수비수 배지 배치!
  const fCoords = {
    LF: [22, 31],
    CF: [50, 19],
    RF: [78, 31],
    SS: [35, 45],
    '2B': [65, 45],
    '3B': [18, 68],
    '1B': [82, 68],
    P: [50, 67],
    C: [50, 91]
  };

  const labels = Object.entries(fCoords).map(([pos, [x, y]]) => {
    const fObj = pos === 'P'
      ? { id: curPitch?.pitcherId || null, name: curPitch?.pitcherName || '', isWorld: isDefOppWorld }
      : (defFielders?.[pos] || { id: null, name: '', isWorld: isDefOppWorld });
    const openAct = (fObj.isWorld || isDefOppWorld) ? 'open-world-player' : 'open-player';
    const clickAttr = fObj.id ? `data-action="${openAct}" data-id="${fObj.id}"` : '';
    return `
      <div class="arena-fielder ${fObj.id ? 'clickable' : ''}" style="left:${x}%;top:${y}%" ${clickAttr}>
        <span class="af-pos">${pos}</span>
        <span class="af-nm">${esc(fmtShortPlayerName(fObj))}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="arena-field">
      <svg class="field-diamond-lines" width="100%" height="100%" viewBox="0 0 200 180" preserveAspectRatio="none">
        <!-- 외야 잔디 아크 (경기장 전체를 넓게 감쌈) -->
        <path d="M 100 164 L 4 68 Q 100 -14 196 68 Z" fill="rgba(56,201,138,0.14)" stroke="rgba(255,255,255,0.22)" stroke-width="1.2"/>
        <!-- 파울 라인 -->
        <line x1="100" y1="158" x2="8" y2="68" stroke="rgba(255,255,255,0.18)" stroke-width="0.9"/>
        <line x1="100" y1="158" x2="192" y2="68" stroke="rgba(255,255,255,0.18)" stroke-width="0.9"/>
        <!-- 내야 흙 다이아몬드 -->
        <polygon points="100,158 146,118 100,78 54,118" fill="rgba(180,130,85,0.20)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
        <!-- 투수 마운드 (2루 78과 홈 158의 정확히 중간 118) -->
        <circle cx="100" cy="118" r="7" fill="rgba(196,148,96,0.38)" stroke="rgba(255,255,255,0.28)" stroke-width="0.8"/>
        <!-- 홈플레이트 -->
        <polygon points="96,156 104,156 104,160 100,163 96,160" fill="rgba(255,255,255,0.75)"/>
        <!-- 1루 / 2루 / 3루 베이스 (주자 출루 시 골드 점등) -->
        <rect x="141" y="113" width="10" height="10" transform="rotate(45 146 118)" fill="${b1 ? '#eab95b' : 'rgba(255,255,255,0.28)'}" stroke="#fff" stroke-width="0.9"/>
        <rect x="95" y="73" width="10" height="10" transform="rotate(45 100 78)" fill="${b2 ? '#eab95b' : 'rgba(255,255,255,0.28)'}" stroke="#fff" stroke-width="0.9"/>
        <rect x="49" y="113" width="10" height="10" transform="rotate(45 54 118)" fill="${b3 ? '#eab95b' : 'rgba(255,255,255,0.28)'}" stroke="#fff" stroke-width="0.9"/>
      </svg>
      ${labels}
    </div>
  `;
}

function collectCurrentAtBatPitches(allPitches, curPitchIdx) {
  if (!allPitches.length) return [];
  const cur = allPitches[curPitchIdx];
  if (!cur) return [];
  const out = [];
  for (let i = curPitchIdx; i >= 0; i--) {
    const p = allPitches[i];
    if (p.inning !== cur.inning || p.half !== cur.half || p.batterName !== cur.batterName) break;
    if (i < curPitchIdx && p.isPAEnd) break;
    out.unshift(p);
  }
  return out;
}

export function renderBoxscoreCard(league, game, boxSide = null) {
  if (!game) return '';
  const away = game.awayTeamInfo || league.getTeam(game.awayId);
  const home = game.homeTeamInfo || league.getTeam(game.homeId);
  const isNT = !!game.isNationalGame;
  const side = boxSide || (isNT ? 'away' : (game.homeId === league.userTeamId ? 'home' : 'away'));
  const batters = side === 'home' ? game.homeBatters : game.awayBatters;
  const pitchers = side === 'home' ? game.homePitchers : game.awayPitchers;
  const showLeagueCol = isNT && side === 'home';
  const awayInn = game.awayInnings || [];
  const homeInn = game.homeInnings || [];
  const maxInn = Math.max(9, awayInn.length, homeInn.length);
  const awayClubAttr = away?.isNational ? '' : `class="team-col clickable link-name" data-action="open-club" data-id="${away.id}"`;
  const homeClubAttr = home?.isNational ? '' : `class="team-col clickable link-name" data-action="open-club" data-id="${home.id}"`;

  return `
    <div class="table-wrap mb-6">
      <table class="linescore">
        <thead><tr><th class="left">팀</th>${Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>R</th><th>H</th></tr></thead>
        <tbody>
          <tr><td ${awayClubAttr || 'class="team-col"'}><span class="row" style="gap:4px">${renderMatchTeamIcon(away, 15)}<span>${esc(away.short)}</span></span></td>${Array.from({ length: maxInn }, (_, i) => `<td>${awayInn[i] ?? '-'}</td>`).join('')}<td class="total-col">${game.awayScore}</td><td>${game.awayHits}</td></tr>
          <tr><td ${homeClubAttr || 'class="team-col"'}><span class="row" style="gap:4px">${renderMatchTeamIcon(home, 15)}<span>${esc(home.short)}</span></span></td>${Array.from({ length: maxInn }, (_, i) => `<td>${homeInn[i] ?? '-'}</td>`).join('')}<td class="total-col">${game.homeScore}</td><td>${game.homeHits}</td></tr>
        </tbody>
      </table>
    </div>
    <div class="seg-tabs" style="margin-bottom:8px">
      <button class="seg-btn ${side === 'away' ? 'active' : ''}" data-action="set-ui" data-key="boxSide" data-val="away"><span class="row" style="gap:4px;justify-content:center">${renderMatchTeamIcon(away, 15)}<span>${esc(away.short)} (${game.awayScore})</span></span></button>
      <button class="seg-btn ${side === 'home' ? 'active' : ''}" data-action="set-ui" data-key="boxSide" data-val="home"><span class="row" style="gap:4px;justify-content:center">${renderMatchTeamIcon(home, 15)}<span>${esc(home.short)} (${game.homeScore})</span></span></button>
    </div>
    <div class="table-wrap mb-6">
      <table class="stat-table">
        <thead><tr><th class="left">타자</th>${showLeagueCol ? '<th>리그</th>' : ''}<th>포지션</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>득점</th><th>볼넷</th><th>삼진</th></tr></thead>
        <tbody>
          ${(batters || []).map((b) => `
            <tr class="clickable" data-action="${b.isWorld ? 'open-world-player' : 'open-player'}" data-id="${b.id}">
              <td class="left fw-700 link-name">${b.order}. ${esc(fmtShortPlayerName(b))}</td>
              ${showLeagueCol ? `<td><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(b.league || '-')}</span></td>` : ''}
              <td>${b.pos}</td><td>${b.ab}</td><td class="${b.h > 0 ? 'text-gold fw-700' : ''}">${b.h}</td>
              <td class="${b.hr > 0 ? 'text-green fw-700' : ''}">${b.hr}</td><td>${b.rbi}</td><td>${b.r ?? 0}</td><td>${b.bb}</td><td>${b.so}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <div class="table-wrap">
      <table class="stat-table">
        <thead><tr><th class="left">투수</th>${showLeagueCol ? '<th>리그</th>' : ''}<th>이닝</th><th>피안타</th><th>자책</th><th>볼넷</th><th>삼진</th><th>결과</th></tr></thead>
        <tbody>
          ${(pitchers || []).map((p) => `
            <tr class="clickable" data-action="${p.isWorld ? 'open-world-player' : 'open-player'}" data-id="${p.id}">
              <td class="left fw-700 link-name">${esc(fmtShortPlayerName(p))}</td>
              ${showLeagueCol ? `<td><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(p.league || '-')}</span></td>` : ''}
              <td>${p.ip}</td><td>${p.h}</td><td>${p.er}</td><td>${p.bb}</td><td>${p.so}</td>
              <td>${p.decision ? `<span class="tag ${p.decision === '승' || p.decision === '세' ? 'gold' : p.decision === '홀' ? 'blue' : 'red'}">${p.decision}</span>` : '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// --- 전용 경기장 전체 화면 (참고 사진 구조 100% 반영 + 모든 선수/팀 클릭 가능!) ---
export function renderDedicatedMatchScreen(league, uiState, simRuntime) {
  const isLiveGame = simRuntime.mode === 'LIVE_GAME' && simRuntime.liveGame;
  const displayGame = isLiveGame ? simRuntime.liveGame : (uiState.lastScreenGame || league.lastUserGame);
  const simStyle = league.settings?.simStyle || 'FAST_TO_9';
  const batchLeft = simRuntime.batchRemaining || 0;
  const batchCancelling = !!simRuntime.batchCancelAfterCurrent;

  if (!displayGame) {
    return `
      <div class="card">
        <div class="fs-12 text-dim mb-10">진행 중인 경기 정보가 없습니다.</div>
        <button class="btn btn-primary w-full" data-action="exit-match-screen">경기장 나가기</button>
      </div>
    `;
  }

  const isNT = !!displayGame.isNationalGame;
  const isASG = !!displayGame.isAllStarGame;
  const away = displayGame.awayTeamInfo || league.getTeam(displayGame.awayId);
  const home = displayGame.homeTeamInfo || league.getTeam(displayGame.homeId);
  const allPitches = displayGame.pitchEvents || [];
  const curPitchIdx = isLiveGame ? Math.min(simRuntime.livePitchIdx, Math.max(0, allPitches.length - 1)) : Math.max(0, allPitches.length - 1);
  const curPitch = allPitches[curPitchIdx] || null;

  let visAwayInn = displayGame.awayInnings || [];
  let visHomeInn = displayGame.homeInnings || [];
  let visAwayScore = displayGame.awayScore;
  let visHomeScore = displayGame.homeScore;
  let visAwayHits = displayGame.awayHits;
  let visHomeHits = displayGame.homeHits;

  if (isLiveGame && curPitch) {
    visAwayScore = curPitch.awayScore;
    visHomeScore = curPitch.homeScore;
    visAwayHits = curPitch.awayHits;
    visHomeHits = curPitch.homeHits;
    visAwayInn = (displayGame.awayInnings || []).slice(0, curPitch.inning);
    visHomeInn = (displayGame.homeInnings || []).slice(0, curPitch.half === 'bottom' ? curPitch.inning : Math.max(0, curPitch.inning - 1));
  }

  const maxInn = Math.max(9, visAwayInn.length, visHomeInn.length);
  const innHeaders = Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('');
  const awayCells = Array.from({ length: maxInn }, (_, i) => `<td>${visAwayInn[i] !== undefined ? visAwayInn[i] : '-'}</td>`).join('');
  const homeCells = Array.from({ length: maxInn }, (_, i) => `<td>${visHomeInn[i] !== undefined ? visHomeInn[i] : '-'}</td>`).join('');

  const dots = (n, max, cls) =>
    Array.from({ length: max }, (_, i) => `<span class="bso-dot ${i < n ? cls : ''}"></span>`).join('');

  const lookupAnyPlayer = (id) => {
    if (!id) return { obj: null, isWorld: false };
    const kbo = league.getPlayer(id) || (league.overseasKoreans || []).find((p) => p.id === id);
    if (kbo) return { obj: kbo, isWorld: false };
    if (isNT && league.getWorldPlayer) {
      const wp = league.getWorldPlayer(id);
      if (wp) return { obj: wp, isWorld: true };
    }
    return { obj: null, isWorld: false };
  };

  const batLookup = lookupAnyPlayer(curPitch?.batterId);
  const pitLookup = lookupAnyPlayer(curPitch?.pitcherId);
  const batterObj = batLookup.obj;
  const pitcherObj = pitLookup.obj;
  const batTeam = isASG ? (batterObj?.teamId ? league.getTeam(batterObj.teamId) : away) : (curPitch ? (curPitch.half === 'top' ? away : home) : away);
  const pitTeam = isASG ? (pitcherObj?.teamId ? league.getTeam(pitcherObj.teamId) : home) : (curPitch ? (curPitch.half === 'top' ? home : away) : home);
  const batMetrics = (!batLookup.isWorld && batterObj?.stats) ? calcBattingMetrics(batterObj.stats, batterObj) : null;
  const pitMetrics = (!pitLookup.isWorld && pitcherObj?.stats) ? calcPitchingMetrics(pitcherObj.stats, pitcherObj) : null;

  const isAwayHighlight = isNT ? true : isASG ? false : (away.id === league.userTeamId);
  const isHomeHighlight = isNT ? false : isASG ? false : (home.id === league.userTeamId);
  const awayClubClick = (away?.isNational || isASG) ? '' : `data-action="open-club" data-id="${away.id}"`;
  const homeClubClick = (home?.isNational || isASG) ? '' : `data-action="open-club" data-id="${home.id}"`;

  // 경기 중 라인업은 항상 1~9번 9명만 표시! (대타는 실제로 타석에 등장한 시점에만 해당 타순에 교체 표시)
  const enteredBatterIds = new Set();
  let curAwayPitcherId = null;
  let curAwayPitcherName = null;
  let curHomePitcherId = null;
  let curHomePitcherName = null;
  if (isLiveGame && allPitches.length > 0) {
    for (let i = 0; i <= curPitchIdx; i++) {
      const ev = allPitches[i];
      if (!ev) continue;
      if (ev.batterId) enteredBatterIds.add(ev.batterId);
      if (ev.half === 'bottom' && ev.pitcherId) { curAwayPitcherId = ev.pitcherId; curAwayPitcherName = ev.pitcherName; }
      if (ev.half === 'top' && ev.pitcherId) { curHomePitcherId = ev.pitcherId; curHomePitcherName = ev.pitcherName; }
    }
  }
  const resolveLivePitcher = (curId, curName, pitcherList) => {
    const firstP = (pitcherList || [])[0] || null;
    const pid = curId || firstP?.id || null;
    const foundBox = (pitcherList || []).find((x) => x.id === pid) || firstP;
    if (!pid && !foundBox) return null;
    const lk = lookupAnyPlayer(pid);
    const pObj = lk.obj;
    const hStr = foundBox?.hands || pObj?.hands || '';
    const hand = hStr.startsWith('좌') ? 'L' : hStr.startsWith('우') ? 'R' : '';
    return {
      id: pid || foundBox?.id || '',
      name: curName || foundBox?.name || pObj?.name || '-',
      isForeign: pObj?.isForeign,
      isAsiaQuarter: pObj?.isAsiaQuarter,
      isWorld: !!(foundBox?.isWorld || lk.isWorld),
      hand
    };
  };
  const liveAwayPitcher = isLiveGame ? resolveLivePitcher(curAwayPitcherId, curAwayPitcherName, displayGame.awayPitchers) : null;
  const liveHomePitcher = isLiveGame ? resolveLivePitcher(curHomePitcherId, curHomePitcherName, displayGame.homePitchers) : null;
  const buildLiveNine = (batters) => {
    const list = batters || [];
    const starters = list.filter((b) => !b.isSub && b.pos !== '대타').slice(0, 9);
    const nine = (starters.length ? starters : list.slice(0, 9)).map((b) => ({ ...b }));
    for (const sub of list) {
      if (!sub.isSub && sub.pos !== '대타') continue;
      if (!enteredBatterIds.has(sub.id)) continue;
      const idx = nine.findIndex((x) => x.order === sub.order);
      if (idx >= 0) nine[idx] = { ...sub, pos: (sub.pos && sub.pos !== '대타') ? sub.pos : nine[idx].pos };
    }
    return nine;
  };
  const liveAwayNine = isLiveGame ? buildLiveNine(displayGame.awayBatters) : [];
  const liveHomeNine = isLiveGame ? buildLiveNine(displayGame.homeBatters) : [];

  const ntState = isNT ? league.offseason?.nationalTeam : null;
  const canPlayNextNT = !isLiveGame && isNT && ntState && !ntState.completed;
  const canPlayNextRegular = !isLiveGame && !isNT && !isASG && batchLeft <= 0 && league.phase === 'REGULAR';
  const canPlayNextPS = !isLiveGame && !isNT && !isASG && batchLeft <= 0 && league.phase === 'POSTSEASON' && league.postseasonState?.stage !== 'DONE';

  return `
    <!-- 1. 맨 위: 각 팀 이닝 점수표 (#5) -->
    <div class="card" style="padding:7px 8px;margin-bottom:8px">
      <div class="table-wrap">
        <table class="linescore">
          <thead><tr><th class="left">팀</th>${innHeaders}<th>R</th><th>H</th></tr></thead>
          <tbody>
            <tr><td class="team-col ${awayClubClick ? 'clickable link-name' : ''}" ${awayClubClick}><span class="row" style="gap:4px">${renderMatchTeamIcon(away, 15)}<span>${esc(away.short)}</span></span></td>${awayCells}<td class="total-col">${visAwayScore}</td><td>${visAwayHits}</td></tr>
            <tr><td class="team-col ${homeClubClick ? 'clickable link-name' : ''}" ${homeClubClick}><span class="row" style="gap:4px">${renderMatchTeamIcon(home, 15)}<span>${esc(home.short)}</span></span></td>${homeCells}<td class="total-col">${visHomeScore}</td><td>${visHomeHits}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 2. 상단 통합 경기장 패널 + 하단 라인업/매치업 (데스크톱 2열, 모바일 수직) -->
    <div class="pc-arena-layout ${isLiveGame ? 'is-live' : 'is-final'}">
      <div class="pc-arena-primary">
        <div class="card gold-border" style="padding:8px">
          <div class="arena-top-grid">
            ${renderArenaField(displayGame, curPitch)}
            <div class="arena-right-col">
              ${curPitch ? renderStrikeZone(curPitch, collectCurrentAtBatPitches(allPitches, curPitchIdx)) : ''}
              <div class="arena-mini-score">
                <div class="arena-score-strip">
                  <div class="arena-score-pair">
                    <div class="arena-team-score ${awayClubClick ? 'clickable' : ''}" ${awayClubClick}>
                      <span class="ats-lbl">${esc(away.short)}</span>
                      <span class="ats-num num">${visAwayScore}</span>
                    </div>
                    <span class="arena-inn-arrow text-gold">${isLiveGame && curPitch ? (curPitch.half === 'top' ? `▲${curPitch.inning}` : `▼${curPitch.inning}`) : 'F'}</span>
                    <div class="arena-team-score ${homeClubClick ? 'clickable' : ''}" ${homeClubClick}>
                      <span class="ats-lbl">${esc(home.short)}</span>
                      <span class="ats-num num">${visHomeScore}</span>
                    </div>
                  </div>
                  <div class="bso-box" style="gap:2px">
                    <div class="bso-row"><span class="bso-lbl">B</span>${dots(Math.min(3, curPitch?.balls || 0), 3, 'ball')}</div>
                    <div class="bso-row"><span class="bso-lbl">S</span>${dots(Math.min(2, curPitch?.strikes || 0), 2, 'strike')}</div>
                    <div class="bso-row"><span class="bso-lbl">O</span>${dots(Math.min(2, curPitch?.outs || 0), 2, 'out')}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 중단: 깔끔한 중앙 정렬 1구 1구 실황 중계 -->
          <div class="arena-pbp-bar mt-6">
            ${curPitch ? `
              <div class="fs-11 text-gold fw-700">[${curPitch.inning}회${curPitch.half === 'top' ? '초' : '말'}] ${curPitch.inningPitchNum || curPitch.pitchNum}구 · ${curPitch.batterOrder ? `${curPitch.batterOrder}번 ` : ''}${esc(curPitch.batterName)} vs ${esc(curPitch.pitcherName)}</div>
              <div class="fs-12 fw-700 mt-6">${esc(curPitch.text)}</div>
            ` : '<div class="fs-12 text-dim">경기 준비 중...</div>'}
          </div>
        </div>
      </div>

      <!-- 3. 하단: 양팀 라인업 + 중앙 타자 vs 투수 포트레이트 (종료 시 박스스코어) -->
      <div class="pc-arena-secondary">
        <div class="card" style="padding:8px">
          ${isLiveGame ? `
        <div class="arena-matchup-grid">
          <!-- 원정 타순 (타순 · 이름 · 투타 · 포지션 + 내 구단/한국 대표팀 배경 강조!) -->
          <div class="arena-lineup-col ${isAwayHighlight ? 'my-team-col' : ''}">
            <div class="row fs-11 fw-700 ${isAwayHighlight ? 'text-gold' : 'text-sub'} mb-6 ${awayClubClick ? 'clickable link-name' : ''}" style="gap:4px" ${awayClubClick}>
              ${renderMatchTeamIcon(away, 15)}<span>${esc(away.short)}</span>
            </div>
            ${liveAwayNine.map((b) => {
              const pRef = b.isWorld ? null : league.getPlayer(b.id);
              const hStr = b.hands || pRef?.hands || '';
              const batTag = hStr.includes('양') ? 'S' : hStr.includes('좌타') ? 'L' : hStr ? 'R' : '';
              return `
              <div class="arena-lu-row clickable ${curPitch?.half === 'top' && curPitch?.batterId === b.id ? 'active' : ''}" data-action="${b.isWorld ? 'open-world-player' : 'open-player'}" data-id="${b.id}">
                <span class="text-dim">${b.order}</span>
                <span class="lu-nm">${esc(fmtShortPlayerName(b))}${batTag ? `<span class="lu-hand">${batTag}</span>` : ''}</span>
                <span class="lu-pos">${b.pos}</span>
              </div>
            `; }).join('')}
            ${liveAwayPitcher ? `
              <div class="arena-lu-row clickable ${curPitch?.half === 'bottom' && curPitch?.pitcherId === liveAwayPitcher.id ? 'active' : ''}" style="border-top:1px solid rgba(255,255,255,0.08);margin-top:3px;padding-top:4px" data-action="${liveAwayPitcher.isWorld ? 'open-world-player' : 'open-player'}" data-id="${liveAwayPitcher.id}">
                <span class="text-dim">·</span>
                <span class="lu-nm">${esc(fmtShortPlayerName(liveAwayPitcher))}${liveAwayPitcher.hand ? `<span class="lu-hand">${liveAwayPitcher.hand}</span>` : ''}</span>
                <span class="lu-pos">P</span>
              </div>
            ` : ''}
          </div>

          <!-- 중앙 타자(오늘 타석 기록) vs 투수(이닝·실점·자책·피안타·삼진·투구수·체력바) -->
          <div class="arena-vs-col">
            <div class="arena-vs-card ${batterObj ? 'clickable' : ''}" ${batterObj ? `data-action="${batLookup.isWorld ? 'open-world-player' : 'open-player'}" data-id="${batterObj.id}"` : ''}>
              ${batterObj ? (batLookup.isWorld ? renderMysteryPortrait({ size: 42 }) : renderPlayerPortrait(batterObj, batTeam, { size: 42, mode: isNT ? 'NATIONAL' : 'TEAM' })) : ''}
              ${(() => {
                const bh = batterObj?.hands || '';
                const bHandLabel = bh.includes('양') ? '양타' : bh.includes('좌타') ? '좌타' : bh ? '우타' : '';
                return `<div class="fs-11 text-gold fw-700 link-name">${esc(curPitch?.batterName || '-')}${bHandLabel ? `<span class="arena-hand-tag">${bHandLabel}</span>` : ''}</div>`;
              })()}
              <div class="fs-10 text-sub num">오버롤 ${batterObj ? (batLookup.isWorld ? batterObj.ovr : calcOVR(batterObj)) : '-'} · ${batLookup.isWorld ? `${esc(batterObj.league || '-')}` : (batMetrics ? `${fmtAvg(batMetrics.avg)} ${batterObj.stats.hr}HR` : '')}</div>
              <div class="arena-pa-list">
                ${(curPitch?.batterPAs?.length > 0)
                  ? curPitch.batterPAs.map((res, idx) => {
                      const cls = res === '홈런' ? 'hr' : ['안타', '2루타', '3루타'].includes(res) ? 'hit' : ['볼넷', '사구'].includes(res) ? 'walk' : '';
                      return `<span class="arena-pa-chip ${cls}">${idx + 1}타석 ${esc(res)}</span>`;
                    }).join('')
                  : '<span class="arena-pa-chip">오늘 첫 타석</span>'}
              </div>
            </div>
            <div class="arena-vs-card ${pitcherObj ? 'clickable' : ''}" ${pitcherObj ? `data-action="${pitLookup.isWorld ? 'open-world-player' : 'open-player'}" data-id="${pitcherObj.id}"` : ''}>
              ${pitcherObj ? (pitLookup.isWorld ? renderMysteryPortrait({ size: 42 }) : renderPlayerPortrait(pitcherObj, pitTeam, { size: 42, mode: isNT ? 'NATIONAL' : 'TEAM' })) : ''}
              ${(() => {
                const ph = pitcherObj?.hands || '';
                const pHandLabel = ph.startsWith('좌') ? '좌투' : ph.startsWith('우') ? '우투' : (ph ? ph.slice(0, 2) : '');
                return `<div class="fs-11 text-blue fw-700 link-name">${esc(curPitch?.pitcherName || '-')}${pHandLabel ? `<span class="arena-hand-tag">${pHandLabel}</span>` : ''}</div>`;
              })()}
              <div class="fs-10 text-sub num">오버롤 ${pitcherObj ? (pitLookup.isWorld ? pitcherObj.ovr : calcOVR(pitcherObj)) : '-'} · ${pitLookup.isWorld ? `${esc(pitcherObj.league || '-')}` : (pitMetrics ? `ERA ${fmtEra(pitMetrics.era)}` : '')}</div>
              ${(() => {
                const pl = curPitch?.pitcherLive || { outs: 0, ra: 0, er: 0, h: 0, so: 0, pitches: 0, staminaPct: 100 };
                const ip = `${Math.floor((pl.outs || 0) / 3)}.${(pl.outs || 0) % 3}`;
                const stPct = Math.max(0, Math.min(100, pl.staminaPct ?? 100));
                const barCls = stPct >= 55 ? 'green' : stPct >= 28 ? 'gold' : 'red';
                return `
                  <div class="arena-pit-stats num">
                    <b>${ip}</b>이닝 · <b>${pl.ra}</b>실(<b>${pl.er}</b>자) · <b>${pl.h}</b>안타 · <b>${pl.so}</b>K · <b>${pl.pitches}</b>구
                  </div>
                  <div class="arena-stamina-wrap">
                    <div class="arena-stamina-head"><span>체력</span><span class="num fw-700">${stPct}%</span></div>
                    <div class="bar-track" style="height:5px"><div class="bar-fill ${barCls}" style="width:${stPct}%"></div></div>
                  </div>
                `;
              })()}
            </div>
          </div>

          <!-- 홈 타순 (포지션 · 이름 · 투타 · 타순 + 내 구단 배경 강조!) -->
          <div class="arena-lineup-col right ${isHomeHighlight ? 'my-team-col' : ''}">
            <div class="row fs-11 fw-700 ${isHomeHighlight ? 'text-gold' : 'text-sub'} mb-6 ${homeClubClick ? 'clickable link-name' : ''}" style="gap:4px;justify-content:flex-end" ${homeClubClick}>
              <span>${esc(home.short)}</span>${renderMatchTeamIcon(home, 15)}
            </div>
            ${liveHomeNine.map((b) => {
              const pRef = b.isWorld ? null : league.getPlayer(b.id);
              const hStr = b.hands || pRef?.hands || '';
              const batTag = hStr.includes('양') ? 'S' : hStr.includes('좌타') ? 'L' : hStr ? 'R' : '';
              return `
              <div class="arena-lu-row clickable ${curPitch?.half === 'bottom' && curPitch?.batterId === b.id ? 'active' : ''}" data-action="${b.isWorld ? 'open-world-player' : 'open-player'}" data-id="${b.id}">
                <span class="lu-pos">${b.pos}</span>
                <span class="lu-nm">${batTag ? `<span class="lu-hand">${batTag}</span>` : ''}${esc(fmtShortPlayerName(b))}</span>
                <span class="text-dim">${b.order}</span>
              </div>
            `; }).join('')}
            ${liveHomePitcher ? `
              <div class="arena-lu-row clickable ${curPitch?.half === 'top' && curPitch?.pitcherId === liveHomePitcher.id ? 'active' : ''}" style="border-top:1px solid rgba(255,255,255,0.08);margin-top:3px;padding-top:4px" data-action="${liveHomePitcher.isWorld ? 'open-world-player' : 'open-player'}" data-id="${liveHomePitcher.id}">
                <span class="lu-pos">P</span>
                <span class="lu-nm">${liveHomePitcher.hand ? `<span class="lu-hand">${liveHomePitcher.hand}</span>` : ''}${esc(fmtShortPlayerName(liveHomePitcher))}</span>
                <span class="text-dim">·</span>
              </div>
            ` : ''}
          </div>
        </div>
      ` : renderBoxscoreCard(league, displayGame, uiState.boxSide)}
        </div>
      </div>
    </div>

    <!-- 3. 최하단 컨트롤 바 (참고 사진과 동일한 2열 깔끔한 배치!) -->
    <div class="card" style="padding:8px">
      ${isLiveGame ? `
        <div class="arena-ctrl-grid">
          ${batchLeft > 1 ? `
            <button class="btn ${batchCancelling ? 'btn-secondary' : 'btn-danger'} btn-sm" ${batchCancelling ? 'disabled' : ''} data-action="cancel-batch-after-game">
              ${batchCancelling ? '이번 경기 후 중단' : `이후 자동진행 취소 (${batchLeft}G)`}
            </button>
          ` : `
            <button class="btn btn-secondary btn-sm" disabled>실황 중계 진행 중</button>
          `}
          <button class="btn btn-primary btn-sm" data-action="skip-to-9th" ${(curPitch?.inning || 1) >= 9 || simRuntime.fastSkipTo9 ? 'disabled' : ''}>${simRuntime.fastSkipTo9 ? '8회까지 고속 진행 중...' : '8회까지 SKIP'}</button>
        </div>
        <div class="chip-row mt-6" style="margin-bottom:0;justify-content:center">
          ${SIM_STYLES.map((s) => {
            const shortLbl = s.id === 'FAST_TO_9' ? '8회빠름/9회느림' : s.id === 'FULL_SLOW' ? '풀 느리게' : '득점직전 느리게';
            return `<button class="chip ${simStyle === s.id ? 'active' : ''}" data-action="set-sim-style" data-val="${s.id}">${shortLbl}</button>`;
          }).join('')}
        </div>
      ` : `
        <div class="stack">
          ${canPlayNextNT ? `<button class="btn btn-primary w-full" data-action="step-nt-match">▶ 다음 국제대회 경기</button>` : ''}
          ${canPlayNextRegular ? `<button class="btn btn-primary w-full" data-action="start-live-game">▶ 다음 경기</button>` : ''}
          ${canPlayNextPS ? `<button class="btn btn-primary w-full" data-action="start-live-postseason">▶ 다음 경기</button>` : ''}
          <button class="btn btn-green w-full" data-action="exit-match-screen">${isNT ? '🏟️ 대회 화면으로 돌아가기' : '🏟️ 경기장 나가기'}</button>
        </div>
      `}
    </div>
  `;
}

// --- 정규/가을야구 메인 경기 탭 (#10 경기 입장 | 최근경기 서브탭 + #5 매치업 구단 클릭!) ---
export function renderMatchView(league, uiState, simRuntime) {
  const sub = uiState.matchSub || 'play';
  const adminMode = !!league.settings?.adminMode;
  const isBusy = simRuntime.mode !== 'IDLE';
  const simStyle = league.settings?.simStyle || 'FAST_TO_9';

  const subTabs = `
    <div class="seg-tabs">
      <button class="seg-btn ${sub === 'play' ? 'active' : ''}" data-action="set-ui" data-key="matchSub" data-val="play">경기 입장</button>
      <button class="seg-btn ${sub === 'recent' ? 'active' : ''}" data-action="set-ui" data-key="matchSub" data-val="recent">최근경기</button>
      <button class="seg-btn ${sub === 'allstar' ? 'active' : ''}" data-action="set-ui" data-key="matchSub" data-val="allstar">올스타</button>
    </div>
  `;

  if (sub === 'recent') {
    const games = league.lastDayGames || [];
    const hasPostseason = games.some((g) => g.isPostseasonGame);
    return `
      ${subTabs}
      <div class="card">
        <div class="card-head">
          <div class="card-title">🏟️ 최근 경기 결과</div>
          <span class="card-sub">${hasPostseason ? `포스트시즌 (${games.length}경기)` : (games[0]?.dateLabel || '진행 전')}</span>
        </div>
        <div class="pc-games-grid">
          ${games.map((g, idx) => {
            const a = league.getTeam(g.awayId);
            const h = league.getTeam(g.homeId);
            const isMine = g.awayId === league.userTeamId || g.homeId === league.userTeamId;
            return `
              <div class="game-row clickable ${isMine ? 'my-game' : ''}" data-action="open-game-box" data-idx="${idx}" style="${g.isPostseasonGame ? 'flex-direction:column;align-items:stretch;gap:6px' : ''}">
                ${g.isPostseasonGame ? `<div class="row-between fs-10"><span class="tag gold">${esc(g.dateLabel || '포스트시즌')}</span><span class="text-dim">박스스코어 보기 →</span></div>` : ''}
                <div class="row-between" style="width:100%">
                  <div class="row" style="gap:6px">
                    ${renderTeamBadge(a, true)}
                    <span class="${g.awayScore > g.homeScore ? 'fw-700' : 'text-sub'}">${esc(a.short)}</span>
                  </div>
                  <div class="num fw-700" style="font-size:15px">
                    <span class="${g.awayScore > g.homeScore ? 'text-gold' : ''}">${g.awayScore}</span>
                    <span class="text-dim"> : </span>
                    <span class="${g.homeScore > g.awayScore ? 'text-gold' : ''}">${g.homeScore}</span>
                  </div>
                  <div class="row" style="gap:6px">
                    <span class="${g.homeScore > g.awayScore ? 'fw-700' : 'text-sub'}">${esc(h.short)}</span>
                    ${renderTeamBadge(h, true)}
                  </div>
                </div>
              </div>
            `;
          }).join('') || '<div class="fs-12 text-dim">아직 치러진 경기가 없습니다.</div>'}
        </div>
      </div>
    `;
  }

  // --- 올스타전 (드림 vs 나눔 명단 · 경기 결과 · 미스터 올스타 · 역대 기록) ---
  if (sub === 'allstar') {
    const hist = league.allStarHistory || [];
    const curRec = hist.find((h) => h.year === league.year) || null;
    const defaultSel = curRec ? String(curRec.year) : (league.phase === 'REGULAR' && !league.allStarDone ? 'PREVIEW' : (hist[0] ? String(hist[0].year) : 'PREVIEW'));
    const selVal = uiState.allStarYear || defaultSel;
    const isPreview = selVal === 'PREVIEW' || (!hist.some((h) => String(h.year) === String(selVal)));
    const rec = isPreview ? null : hist.find((h) => String(h.year) === String(selVal));
    const preview = isPreview ? league.getAllStarPreview() : null;
    const side = uiState.allStarSide || 'DREAM';
    const activeSide = (isPreview && side === 'BOX') ? 'DREAM' : side;

    const dreamClubLogos = ALL_STAR_DIVISIONS.DREAM.teamIds.map((id) => renderTeamLogo(league.getTeam(id), 16)).join('');
    const nanumClubLogos = ALL_STAR_DIVISIONS.NANUM.teamIds.map((id) => renderTeamLogo(league.getTeam(id), 16)).join('');

    const renderRosterRow = (item) => {
      const tObj = league.getTeam(item.teamId);
      const liveP = league.getPlayer(item.id);
      const isMine = item.teamId === league.userTeamId;
      return `
        <div class="player-card-row ${isMine ? 'selected' : ''}" data-action="open-player" data-id="${item.id}">
          <div class="row" style="gap:6px;min-width:0;flex:1">
            ${renderPlayerPortrait(liveP || item, tObj, { size: 34 })}
            ${renderPosPill(item.slotLabel || item.pos)}
            <div style="min-width:0">
              <div class="fw-700 fs-12 row" style="gap:4px">
                ${tObj ? renderTeamLogo(tObj, 15) : ''}
                <span class="link-name">${esc(item.name)}</span>
                <span class="fs-10 text-dim">${item.age}세</span>
              </div>
              <div class="fs-11 text-sub num">${esc(item.statLine || '')}</div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div class="fs-11 fw-700 text-gold num">WAR ${fmtWar(item.war)}</div>
            <div class="fs-10 text-dim num">OVR ${item.ovr}</div>
          </div>
        </div>
      `;
    };

    const yearOptions = [
      ...(!league.allStarDone && league.phase === 'REGULAR' ? [`<option value="PREVIEW" ${isPreview ? 'selected' : ''}>${league.year} 올스타 예상</option>`] : []),
      ...hist.map((h) => `<option value="${h.year}" ${!isPreview && String(h.year) === String(selVal) ? 'selected' : ''}>${h.year} 올스타전</option>`)
    ];
    if (yearOptions.length === 0) {
      yearOptions.push(`<option value="PREVIEW" selected>${league.year} 올스타 예상</option>`);
    }

    let summaryCard = '';
    if (rec) {
      const dInns = rec.dreamInnings || [];
      const nInns = rec.nanumInnings || [];
      const maxInn = Math.max(9, dInns.length, nInns.length);
      const mvpTeam = rec.mvp?.teamId ? league.getTeam(rec.mvp.teamId) : null;
      const mvpPlayer = rec.mvp?.id ? league.getPlayer(rec.mvp.id) : null;
      const canWatchLive = rec.year === league.year && Boolean(league.currentAllStarGame?.pitchEvents?.length);

      summaryCard = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">⭐ ${rec.year} KBO 올스타전</div>
            <select class="chip active" data-action="change-ui" data-key="allStarYear">${yearOptions.join('')}</select>
          </div>
          <div class="row-between mb-6" style="padding:8px 10px;border-radius:10px;background:#0b1322;border:1px solid var(--border)">
            <div style="text-align:left">
              <div class="fw-700" style="color:#60a5fa;font-size:13px">★ 드림 올스타</div>
              <div class="row mt-6" style="gap:3px">${dreamClubLogos}</div>
            </div>
            <div class="num fw-700" style="font-size:20px;text-align:center">
              <span class="${rec.winner === 'DREAM' ? 'text-gold' : ''}">${rec.dreamScore}</span>
              <span class="text-dim"> : </span>
              <span class="${rec.winner === 'NANUM' ? 'text-gold' : ''}">${rec.nanumScore}</span>
              <div class="fs-10 ${rec.winner === 'DREAM' ? 'text-blue' : 'text-red'}">${rec.winner === 'DREAM' ? '드림 승리' : '나눔 승리'}</div>
            </div>
            <div style="text-align:right">
              <div class="fw-700" style="color:#f87171;font-size:13px">나눔 올스타 ★</div>
              <div class="row mt-6" style="gap:3px;justify-content:flex-end">${nanumClubLogos}</div>
            </div>
          </div>
          <div class="table-wrap mb-6">
            <table class="linescore">
              <thead><tr><th class="left">팀</th>${Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>R</th><th>H</th></tr></thead>
              <tbody>
                <tr><td class="team-col" style="color:#60a5fa">드림</td>${Array.from({ length: maxInn }, (_, i) => `<td>${dInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${rec.dreamScore}</td><td>${rec.dreamHits ?? 0}</td></tr>
                <tr><td class="team-col" style="color:#f87171">나눔</td>${Array.from({ length: maxInn }, (_, i) => `<td>${nInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${rec.nanumScore}</td><td>${rec.nanumHits ?? 0}</td></tr>
              </tbody>
            </table>
          </div>
          ${rec.mvp ? `
            <div class="player-card-row selected" style="margin-bottom:${canWatchLive ? '8px' : '0'}" data-action="open-player" data-id="${rec.mvp.id}">
              <div class="row" style="gap:8px;min-width:0;flex:1">
                ${renderPlayerPortrait(mvpPlayer || rec.mvp, mvpTeam, { size: 40 })}
                <div style="min-width:0">
                  <div class="fs-10 text-gold fw-700">🏆 미스터 올스타</div>
                  <div class="fw-700 fs-13 row" style="gap:4px">
                    ${mvpTeam ? renderTeamLogo(mvpTeam, 15) : ''}
                    <span class="link-name">${esc(rec.mvp.name)}</span>
                    <span class="tag">${rec.mvp.pos}</span>
                  </div>
                  <div class="fs-11 text-sub">${esc(rec.mvp.line || '')}</div>
                </div>
              </div>
              <span class="tag gold">MVP</span>
            </div>
          ` : ''}
          ${canWatchLive ? `
            <button class="btn btn-primary btn-sm w-full" data-action="watch-allstar-game">▶ 올스타전 실황 중계 보기</button>
          ` : ''}
        </div>
      `;
    } else {
      summaryCard = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">⭐ ${league.year} KBO 올스타전</div>
            <select class="chip active" data-action="change-ui" data-key="allStarYear">${yearOptions.join('')}</select>
          </div>
          <div class="fs-12 text-sub mb-6">
            정규시즌 <b>${preview.targetDay}경기차</b> 종료 시 드림 올스타 vs 나눔 올스타전이 열립니다.
          </div>
          <div class="row-between fs-11">
            <span class="row" style="gap:3px"><b style="color:#60a5fa">드림</b> ${dreamClubLogos}</span>
            <span class="row" style="gap:3px"><b style="color:#f87171">나눔</b> ${nanumClubLogos}</span>
          </div>
        </div>
      `;
    }

    const subSeg = `
      <div class="seg-tabs">
        <button class="seg-btn ${activeSide === 'DREAM' ? 'active' : ''}" data-action="set-ui" data-key="allStarSide" data-val="DREAM">★ 드림 올스타</button>
        <button class="seg-btn ${activeSide === 'NANUM' ? 'active' : ''}" data-action="set-ui" data-key="allStarSide" data-val="NANUM">★ 나눔 올스타</button>
        ${rec ? `<button class="seg-btn ${activeSide === 'BOX' ? 'active' : ''}" data-action="set-ui" data-key="allStarSide" data-val="BOX">박스스코어</button>` : ''}
      </div>
    `;

    let detailHtml = '';
    if (activeSide === 'BOX' && rec) {
      const renderSideBox = (label, color, bats, pits) => `
        <div class="card" style="padding:8px">
          <div class="card-title mb-6" style="color:${color}">${label}</div>
          <div class="table-wrap mb-6">
            <table class="stat-table career-stat-table">
              <thead><tr><th class="left">타자</th><th>포지션</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>득점</th><th>볼넷</th><th>삼진</th></tr></thead>
              <tbody>
                ${(bats || []).map((b) => `
                  <tr class="clickable" data-action="open-player" data-id="${b.id}">
                    <td class="left fw-700 link-name">${esc(b.name)}</td>
                    <td>${b.pos}</td><td>${b.ab ?? 0}</td><td>${b.h ?? 0}</td><td>${b.hr ?? 0}</td><td>${b.rbi ?? 0}</td><td>${b.r ?? 0}</td><td>${b.bb ?? 0}</td><td>${b.so ?? 0}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="table-wrap">
            <table class="stat-table career-stat-table">
              <thead><tr><th class="left">투수</th><th>이닝</th><th>피안타</th><th>실점</th><th>자책</th><th>볼넷</th><th>삼진</th></tr></thead>
              <tbody>
                ${(pits || []).map((pt) => `
                  <tr class="clickable" data-action="open-player" data-id="${pt.id}">
                    <td class="left fw-700 link-name">${esc(pt.name)}</td>
                    <td>${pt.ip ?? '0.0'}</td><td>${pt.h ?? 0}</td><td>${pt.ra ?? pt.er ?? 0}</td><td>${pt.er ?? 0}</td><td>${pt.bb ?? 0}</td><td>${pt.so ?? 0}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      detailHtml =
        renderSideBox('★ 드림 올스타 기록', '#60a5fa', rec.awayBatters, rec.awayPitchers) +
        renderSideBox('★ 나눔 올스타 기록', '#f87171', rec.homeBatters, rec.homePitchers);
    } else {
      const isDream = activeSide === 'DREAM';
      const best12 = isPreview
        ? (isDream ? preview.dream.best12 : preview.nanum.best12)
        : (isDream ? (rec.dreamBest12 || []) : (rec.nanumBest12 || []));
      const coaches = isPreview
        ? (isDream ? preview.dream.coaches : preview.nanum.coaches)
        : (isDream ? (rec.dreamCoaches || []) : (rec.nanumCoaches || []));
      const divColor = isDream ? '#60a5fa' : '#f87171';
      const divTitle = isDream ? '드림 올스타' : '나눔 올스타';
      const logos = isDream ? dreamClubLogos : nanumClubLogos;

      detailHtml = `
        <div class="card">
          <div class="card-head">
            <div class="card-title" style="color:${divColor}">🏅 ${divTitle} 베스트 12${isPreview ? ' 예상' : ''}</div>
            <div class="row" style="gap:3px">${logos}</div>
          </div>
          ${best12.map(renderRosterRow).join('') || '<div class="fs-12 text-dim">선발 대상이 없습니다.</div>'}
        </div>
        <div class="card">
          <div class="card-head">
            <div class="card-title">📋 ${divTitle} 감독 추천 선수 (${coaches.length}명)</div>
          </div>
          ${coaches.map(renderRosterRow).join('') || '<div class="fs-12 text-dim">추천 선수가 없습니다.</div>'}
        </div>
      `;
    }

    return `${subTabs}${summaryCard}${subSeg}${detailHtml}`;
  }

  let controlCard = '';
  const needCaptain = !league.hasTeamCaptain(league.userTeamId);
  const captainLockHtml = needCaptain ? `
    <div class="mb-6" style="background:rgba(235,87,94,0.12);border:1px solid rgba(235,87,94,0.45);border-radius:10px;padding:8px 10px">
      <div class="row-between" style="gap:8px;flex-wrap:wrap">
        <div class="fs-11 text-red fw-700">🔒 선수단에서 선수 이름 옆 C를 눌러 캡틴을 지정해야 경기를 진행할 수 있습니다.</div>
        <button class="btn btn-secondary btn-xs" data-action="goto-roster-captain">선수단에서 지정 →</button>
      </div>
    </div>
  ` : '';

  if (league.phase === 'REGULAR') {
    const totalGames = league.seasonGames || 144;
    const remain = Math.max(1, totalGames - league.currentDay);
    const nextMatch = league.getNextUserMatchup();
    const awayNext = nextMatch ? league.getTeam(nextMatch.awayId) : null;
    const homeNext = nextMatch ? league.getTeam(nextMatch.homeId) : null;
    const batchN = Math.min(remain, Math.max(1, Number(uiState.matchAutoGames || 1)));

    controlCard = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title">🏟️ ${league.year} 정규시즌</div>
          <span class="card-sub num">${league.currentDay} / ${totalGames}경기</span>
        </div>

        ${nextMatch ? `
          <div class="matchup-preview">
            <div class="matchup-side clickable" data-action="open-club" data-id="${awayNext.id}">
              ${renderTeamBadge(awayNext, true)}
              <div>
                <div class="fw-700 link-name">${esc(awayNext.short)} <span class="fs-11 text-dim">원정</span></div>
                <div class="fs-11 text-sub">선발 ${esc(nextMatch.awayStarter)}</div>
              </div>
            </div>
            <div class="text-gold fw-700" style="font-size:13px">VS</div>
            <div class="matchup-side right clickable" data-action="open-club" data-id="${homeNext.id}">
              ${renderTeamBadge(homeNext, true)}
              <div>
                <div class="fw-700 link-name"><span class="fs-11 text-dim">홈</span> ${esc(homeNext.short)}</div>
                <div class="fs-11 text-sub">선발 ${esc(nextMatch.homeStarter)}</div>
              </div>
            </div>
          </div>
        ` : ''}

        ${captainLockHtml}

        <button class="btn btn-primary w-full" style="padding:12px" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="enter-match-batch">
          ${batchN > 1 ? `▶ ${batchN}경기 자동 진행 입장` : '▶ 경기 입장'}
        </button>

        <div class="mt-10" style="background:#0b1322;border:1px solid var(--border);border-radius:10px;padding:8px 10px">
          <div class="row-between mb-6">
            <span class="fs-11 text-sub fw-700">자동 진행 경기 수</span>
            <div class="row" style="gap:4px">
              <input id="match-games-input" type="number" min="1" max="${remain}" value="${batchN}" data-action="input-match-games" class="input-field money-num" style="width:52px" />
              <span class="fs-11 text-dim">/ ${remain}경기</span>
            </div>
          </div>
          <div class="chip-row" style="margin-bottom:0">
            ${[
              ...(remain > 5 ? [{ val: 5, lbl: '5경기' }] : []),
              ...(remain > 10 ? [{ val: 10, lbl: '10경기' }] : []),
              { val: remain, lbl: '잔여 경기' }
            ].map((opt) => `
              <button class="chip ${batchN === opt.val ? 'active' : ''}" data-action="set-match-games" data-val="${opt.val}">${opt.lbl}</button>
            `).join('')}
          </div>
        </div>

        <div class="chip-row mt-6" style="margin-bottom:0">
          ${SIM_STYLES.map((s) => {
            const shortLbl = s.id === 'FAST_TO_9' ? '8회빠름/9회느림' : s.id === 'FULL_SLOW' ? '풀 느리게' : '득점직전 느리게';
            return `<button class="chip ${simStyle === s.id ? 'active' : ''}" data-action="set-sim-style" data-val="${s.id}">${shortLbl}</button>`;
          }).join('')}
        </div>

        ${adminMode ? `
          <div class="admin-strip mt-10">
            <div class="fs-11 text-gold fw-700 mb-6">🛠️ 관리자 즉시 스킵</div>
            <div class="sim-grid" style="grid-template-columns:repeat(3,1fr)">
              <button class="btn btn-secondary btn-xs" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="admin-skip-days" data-days="7">⚡ 7일</button>
              <button class="btn btn-secondary btn-xs" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="admin-skip-days" data-days="30">⚡ 30일</button>
              <button class="btn btn-primary btn-xs" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="admin-skip-days" data-days="200">⚡ 시즌 끝</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } else if (league.phase === 'POSTSEASON') {
    const ps = league.postseasonState;
    const renderSeriesRow = (ser, title) => {
      if (!ser) return `<div class="row-between fs-12 text-dim mb-6"><span>${title}</span><span>대기 중</span></div>`;
      const h = league.getTeam(ser.highId);
      const l = league.getTeam(ser.lowId);
      return `
        <div class="row-between fs-12 mb-6" style="padding:5px 8px;border-radius:8px;background:#0d1523">
          <span class="fw-700">${title}</span>
          <span>
            <b class="${ser.winnerId === h.id ? 'text-gold' : ''}">${esc(h.short)} ${ser.highW}</b>
            <span class="text-dim"> : </span>
            <b class="${ser.winnerId === l.id ? 'text-gold' : ''}">${ser.lowW} ${esc(l.short)}</b>
          </span>
        </div>
      `;
    };
    const done = ps?.stage === 'DONE';
    const curStageLabel = ps?.stage === 'WC' ? '와일드카드' : ps?.stage === 'SEMI' ? '준플레이오프' : ps?.stage === 'PO' ? '플레이오프' : '한국시리즈';
    controlCard = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title">🏆 ${league.year} 포스트시즌</div>
          <span class="tag gold">${done ? `우승: ${esc(league.getTeam(ps.championId).short)}` : `${curStageLabel}`}</span>
        </div>
        ${renderSeriesRow(ps?.wc, '와일드카드')}
        ${renderSeriesRow(ps?.semi, '준플레이오프')}
        ${renderSeriesRow(ps?.po, '플레이오프')}
        ${renderSeriesRow(ps?.ks, '한국시리즈')}
        ${done ? `
          <div class="fs-12 text-sub mt-6">한국시리즈 MVP: <strong class="text-gold">${esc(ps.ksMvp?.name || '-')}</strong></div>
          <button class="btn btn-primary w-full mt-10" data-action="begin-offseason">시상식 및 스토브리그 돌입 →</button>
        ` : `
          <div class="stack mt-10">
            ${captainLockHtml}
            <button class="btn btn-primary w-full" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="start-live-postseason">▶ ${curStageLabel} 경기 입장</button>
            ${adminMode ? `<button class="btn btn-secondary btn-sm w-full" ${(isBusy || needCaptain) ? 'disabled' : ''} data-action="admin-skip-postseason">⚡ 포스트시즌 즉시 완료</button>` : ''}
          </div>
        `}
      </div>
    `;
  } else {
    const curStep = OFFSEASON_PHASES[league.offseasonStep];
    controlCard = `
      <div class="card gold-border">
        <div class="card-title">🔥 스토브리그 · ${esc(curStep?.label || '')}</div>
      </div>
    `;
  }

  const lastG = league.lastUserGame;
  const expandBox = !!uiState.expandLastBox;
  const lastBoxHtml = lastG ? `
    <div class="card" style="padding:10px 12px">
      <div class="row-between clickable" data-action="toggle-last-box">
        <div class="row" style="gap:6px">
          <span class="tag">직전 경기</span>
          <strong class="fs-12">${esc(league.getTeam(lastG.awayId)?.short)} ${lastG.awayScore} : ${lastG.homeScore} ${esc(league.getTeam(lastG.homeId)?.short)}</strong>
          <span class="fs-11 text-dim">${esc(lastG.dateLabel || '')}</span>
        </div>
        <span class="fs-12 text-gold fw-700">${expandBox ? '▲ 접기' : '▼ 박스스코어'}</span>
      </div>
      ${expandBox ? `<div class="mt-10">${renderBoxscoreCard(league, lastG, uiState.boxSide)}</div>` : ''}
    </div>
  ` : '';

  return `
    ${subTabs}
    <div class="pc-match-grid">
      <div class="pc-match-left">
        ${controlCard}
        ${lastBoxHtml}
      </div>
      <div class="pc-match-right">
        <div class="card pc-news-card">
          <div class="card-head">
            <div class="card-title">📰 구단 & 리그 소식 (${league.news.length})</div>
            ${league.news.length > 10
              ? `<button class="btn btn-secondary btn-xs" data-action="toggle-news-all">${uiState.newsShowAll ? '10개만 보기' : `전체 보기 (${league.news.length})`}</button>`
              : ''}
          </div>
          ${(() => {
            const linkNews = buildNewsPlayerLinker(league);
            return (uiState.newsShowAll ? league.news : league.news.slice(0, 10)).map((n) => `
              <div class="news-item ${n.type}">
                <div class="news-meta">${n.year}년 · ${n.phase === 'REGULAR' ? `${n.day}경기차` : n.phase === 'POSTSEASON' ? '가을야구' : '스토브리그'}</div>
                <div>${linkNews(n.text)}</div>
              </div>
            `).join('') || '<div class="fs-12 text-dim">아직 등록된 소식이 없습니다.</div>';
          })()}
        </div>
      </div>
    </div>
  `;
}
