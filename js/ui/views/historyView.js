import { isPitcher, calcBattingMetrics, calcPitchingMetrics } from '../../engine/player.js';
import { createBingoPuzzle, searchBingoPlayers, getBingoRarityTotal } from '../../engine/bingo.js';
import { esc, fmtAvg, fmtEra, fmtMoney, fmtShortPlayerName, renderPosPill, renderTeamBadge, renderTeamLogo, renderBaseballField } from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

export function renderBingoSearchResultsHtml(league, puzzle, query, cellIdx) {
  const q = String(query || '').trim();
  if (!q) {
    return '<div class="fs-11 text-dim" style="padding:10px;text-align:center">선수 이름을 입력하세요.</div>';
  }
  const results = searchBingoPlayers(league, q, puzzle?.usedPlayerIds || []);
  if (!results.length) {
    return '<div class="fs-11 text-dim" style="padding:10px;text-align:center">일치하는 선수가 없습니다.</div>';
  }
  return results.map((p) => `
      <div class="row-between" style="padding:7px 9px;border-bottom:1px solid rgba(255,255,255,0.06)">
        <div class="row" style="gap:8px;min-width:0;flex:1">
          ${renderPlayerPortrait({ id: p.id, name: p.name, age: p.age, isForeign: p.isForeign, isAsiaQuarter: p.isAsiaQuarter }, null, { size: 30, mode: 'BLIND' })}
          <div style="min-width:0">
            <div class="fs-12 fw-700">${esc(p.name)}</div>
            <div class="fs-10 text-dim">${esc(p.yearsLabel)}</div>
          </div>
        </div>
        <button class="btn ${p.alreadyUsed ? 'btn-secondary' : 'btn-primary'} btn-xs" ${p.alreadyUsed ? 'disabled' : ''} data-action="bingo-pick-player" data-idx="${cellIdx}" data-id="${p.id}">
          ${p.alreadyUsed ? '사용됨' : '선택'}
        </button>
      </div>
    `).join('');
}

export function renderHistoryView(league, uiState) {
  const sub = uiState.historySub || 'hof';

  // 5번 기록: 명예의 전당 / 역대 우승 / TOP 100 / 빙고 / 단장
  const tabs = `
    <div class="seg-tabs">
      <button class="seg-btn ${sub === 'hof' ? 'active' : ''}" data-action="set-ui" data-key="historySub" data-val="hof">명예의 전당</button>
      <button class="seg-btn ${sub === 'champions' ? 'active' : ''}" data-action="set-ui" data-key="historySub" data-val="champions">역대 우승</button>
      <button class="seg-btn ${sub === 'seasons' ? 'active' : ''}" data-action="set-ui" data-key="historySub" data-val="seasons">TOP 100</button>
      <button class="seg-btn ${sub === 'bingo' ? 'active' : ''}" data-action="set-ui" data-key="historySub" data-val="bingo">빙고</button>
      <button class="seg-btn ${sub === 'gm' ? 'active' : ''}" data-action="set-ui" data-key="historySub" data-val="gm">단장</button>
    </div>
  `;

  if (sub === 'hof') {
    const retiredNums = league.retiredNumbers || [];
    const allHof = league.hof || [];
    const hofScope = uiState.hofScope || 'ALL';
    const hofPos = uiState.hofPos || 'ALL';
    const hofSort = uiState.hofSort || 'DATE';
    const filteredHof = allHof
      .filter((h) => (hofScope === 'ALL' || h.primaryTeamId === hofScope) && (hofPos === 'ALL' || h.pos === hofPos))
      .slice()
      .sort((a, b) => {
        if (hofSort === 'WAR') return (b.career?.war || 0) - (a.career?.war || 0);
        return (b.hofYear || b.retiredYear || 0) - (a.hofYear || a.retiredYear || 0) || (b.career?.war || 0) - (a.career?.war || 0);
      });
    const filteredRetNums = retiredNums
      .filter((r) => hofScope === 'ALL' || r.teamId === hofScope)
      .slice()
      .reverse();

    // 포지션별 헌액 인원 집계
    const posOrder = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const posCounts = posOrder.map((pos) => ({
      pos,
      count: allHof.filter((h) => h.pos === pos && (hofScope === 'ALL' || h.primaryTeamId === hofScope)).length
    }));

    return `
      ${tabs}
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title text-gold">🏛️ 명예의 전당</div>
          <span class="tag gold">${filteredHof.length}명 헌액${allHof.length !== filteredHof.length ? ` / 전체 ${allHof.length}명` : ''}</span>
        </div>
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <select class="chip" data-action="change-ui" data-key="hofScope">
            <option value="ALL" ${hofScope === 'ALL' ? 'selected' : ''}>전체 구단</option>
            ${league.teams.map((t) => `<option value="${t.id}" ${hofScope === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
          </select>
          <div class="chip-row" style="margin-bottom:0">
            <button class="chip ${hofSort === 'DATE' ? 'active' : ''}" data-action="set-ui" data-key="hofSort" data-val="DATE">헌액일순</button>
            <button class="chip ${hofSort === 'WAR' ? 'active' : ''}" data-action="set-ui" data-key="hofSort" data-val="WAR">WAR순</button>
          </div>
        </div>
        <div class="mt-10">
          <div class="fs-11 text-sub mb-6">포지션별 헌액 현황</div>
          <div class="hof-stat-grid">
            <button class="hof-stat-pill ${hofPos === 'ALL' ? 'active' : ''}" data-action="set-ui" data-key="hofPos" data-val="ALL">전체</button>
            ${posCounts.map(({ pos, count }) => `
              <button class="hof-stat-pill ${hofPos === pos ? 'active' : ''}" data-action="set-ui" data-key="hofPos" data-val="${pos}">
                <span>${pos}</span><span class="${count > 0 ? 'text-gold' : 'text-dim'}">${count}</span>
              </button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="pc-card-grid-2">
        ${filteredHof.map((h) => {
          const team = league.getTeam(h.primaryTeamId);
          const pitcher = isPitcher(h.pos);
          const line = pitcher
            ? `${h.career.w}승 ${h.career.l}패 ${h.career.sv}세 · ERA ${fmtEra(calcPitchingMetrics(h.career).era)} · ${h.career.pso}K`
            : `타율 ${fmtAvg(calcBattingMetrics(h.career).avg)} · ${h.career.h}안타 · ${h.career.hr}홈런 · ${h.career.rbi}타점`;
          return `
            <div class="card clickable" data-action="open-player" data-id="${h.id}">
              <div class="row-between mb-6">
                <div class="row">
                  ${renderPlayerPortrait(league.getPlayer(h.id) || { id: h.id, name: h.name, age: 38, isForeign: h.isForeign, isAsiaQuarter: h.isAsiaQuarter, originCountry: h.originCountry, ethnicity: h.ethnicity }, team, { size: 42 })}
                  <div>
                    <strong class="text-gold">${esc(h.name)}</strong> <span class="tag">${h.pos}</span> ${h.reincarnated ? '<span class="tag gold">환생</span>' : ''}
                    <div class="fs-11 text-dim">${h.debutYear}~${h.retiredYear} · ${team ? esc(team.short) : ''} · 올스타 ${h.allStarCount || 0}회</div>
                  </div>
                </div>
                <div class="num fw-700 text-gold">WAR ${h.career.war.toFixed(1)}</div>
              </div>
              <div class="fs-12 text-sub num">${line}</div>
            </div>
          `;
        }).join('') || '<div class="card fs-12 text-dim">조건에 맞는 명예의 전당 헌액자가 없습니다.</div>'}
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">🔢 구단별 영구결번 (${filteredRetNums.length}명)</div></div>
        ${filteredRetNums.map((r) => `
          <div class="row-between fs-12 mb-6 clickable" data-action="open-player" data-id="${r.playerId}" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
            <span>${renderTeamBadge(league.getTeam(r.teamId), true)} <b class="text-gold">#${r.number}</b> <b class="link-name">${esc(r.name)}</b> (${r.pos})</span>
            <span class="fs-11 text-sub">${r.years} · WAR ${r.war}</span>
          </div>
        `).join('') || '<div class="fs-12 text-dim">아직 영구결번으로 지정된 선수가 없습니다.</div>'}
      </div>
    `;
  }

  if (sub === 'champions') {
    const teamTotals = [...league.teams].sort((a, b) => b.championships - a.championships);
    const intl = league.internationalHistory || [];
    const ksShowAll = !!uiState.ksShowAll;
    const intlShowAll = !!uiState.intlShowAll;
    const ksRows = ksShowAll ? league.leagueHistory : league.leagueHistory.slice(0, 10);
    const intlRows = intlShowAll ? intl : intl.slice(0, 10);
    return `
      ${tabs}
      <div class="card">
        <div class="card-title mb-6">👑 구단별 통산 우승</div>
        <div class="chip-row" style="margin-bottom:0">
          ${teamTotals.map((t) => `<span class="tag clickable ${t.championships > 0 ? 'gold' : ''}" data-action="open-club" data-id="${t.id}">${esc(t.short)} ${t.championships}회</span>`).join('')}
        </div>
      </div>

      <div class="card" style="padding:8px">
        <div class="card-head" style="padding:5px 6px 8px;margin-bottom:0">
          <div class="card-title">📜 역대 한국시리즈 타임라인 (${league.leagueHistory.length}시즌)</div>
          ${league.leagueHistory.length > 10
            ? `<button class="btn btn-secondary btn-xs" data-action="toggle-ks-all">${ksShowAll ? '10개만 보기' : `전체 보기 (${league.leagueHistory.length})`}</button>`
            : ''}
        </div>
        <div class="table-wrap">
          <table class="stat-table">
            <thead><tr><th class="left">연도</th><th class="left">우승</th><th class="left">우승 감독</th><th class="left">준우승</th><th class="left">MVP</th><th class="left">신인왕</th><th>내 순위</th></tr></thead>
            <tbody>
              ${ksRows.map((h) => {
                const ruTeam = league.getTeam(h.runnerUpId);
                const mvpTid = h.mvp?.teamId || (h.mvp?.id ? league.getPlayer(h.mvp.id)?.teamId : null);
                const royTid = h.roy?.teamId || (h.roy?.id ? league.getPlayer(h.roy.id)?.teamId : null);
                const mvpTeam = mvpTid ? league.getTeam(mvpTid) : null;
                const royTeam = royTid ? league.getTeam(royTid) : null;
                return `
                  <tr class="${h.championId === h.userTeamId ? 'highlight-user' : ''}">
                    <td class="left fw-700 clickable" data-action="inspect-season" data-year="${h.year}">${h.year}</td>
                    <td class="left fw-700 text-gold"><span class="row link-name" style="gap:4px" data-action="open-club" data-id="${h.championId}">${renderTeamLogo(league.getTeam(h.championId), 16)}<span>${esc(league.getTeam(h.championId)?.short || '-')}</span></span></td>
                    <td class="left text-sub">${h.championManagerName ? `<span class="link-name clickable" data-action="open-manager" data-id="${esc(h.championManagerId || '')}" data-name="${esc(h.championManagerName)}">${esc(h.championManagerName)}</span>` : '-'}</td>
                    <td class="left text-sub"><span class="link-name" data-action="open-club" data-id="${h.runnerUpId}">${esc(ruTeam?.short || '-')}</span></td>
                    <td class="left">${h.mvp?.id ? `<span class="row link-name" style="gap:4px" data-action="open-player" data-id="${h.mvp.id}">${mvpTeam ? renderTeamLogo(mvpTeam, 15) : ''}<span>${esc(h.mvp.name)}</span></span>` : esc(h.mvp?.name || '-')}</td>
                    <td class="left">${h.roy?.id ? `<span class="row link-name" style="gap:4px" data-action="open-player" data-id="${h.roy.id}">${royTeam ? renderTeamLogo(royTeam, 15) : ''}<span>${esc(h.roy.name)}</span></span>` : esc(h.roy?.name || '-')}</td>
                    <td>${h.userRank}위</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="7" class="left text-dim">첫 시즌 완주 후 기록됩니다.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-title">🇰🇷 국가대표 국제대회 역대 성적 (${intl.length}회)</div>
          ${intl.length > 10
            ? `<button class="btn btn-secondary btn-xs" data-action="toggle-intl-all">${intlShowAll ? '10개만 보기' : `전체 보기 (${intl.length})`}</button>`
            : ''}
        </div>
        ${intlRows.map((r, idx) => {
          const pl = r.placement || '';
          const medalCls = (pl.includes('금메달') || pl.includes('우승'))
            ? 'medal-gold fw-700'
            : (pl.includes('은메달') || pl.includes('준우승'))
              ? 'medal-silver fw-700'
              : (pl.includes('동메달') || pl.includes('3위'))
                ? 'medal-bronze fw-700'
                : 'text-sub';
          return `
          <div class="row-between fs-12 mb-6 clickable" data-action="open-intl" data-idx="${idx}" style="padding:6px 4px;border-bottom:1px solid rgba(255,255,255,0.05)">
            <span><b>${r.year}</b> <span class="link-name">${esc(r.tournamentName)}</span></span>
            <span class="${medalCls}">${esc(pl)} ›</span>
          </div>
          `;
        }).join('') || '<div class="fs-12 text-dim">아직 참가한 국제대회 기록이 없습니다.</div>'}
      </div>
    `;
  }

  if (sub === 'seasons') {
    const rawRecTab = uiState.recSub || 'top100';
    const recTab = rawRecTab === 'archive' ? 'misc' : rawRecTab;
    const recTabs = `
      <div class="chip-row">
        <button class="chip ${recTab === 'top100' ? 'active' : ''}" data-action="set-ui" data-key="recSub" data-val="top100">TOP 100</button>
        <button class="chip ${recTab === 'misc' ? 'active' : ''}" data-action="set-ui" data-key="recSub" data-val="misc">기타 기록</button>
        <button class="chip ${recTab === 'bestTeam' ? 'active' : ''}" data-action="set-ui" data-key="recSub" data-val="bestTeam">구단 베스트9</button>
        <button class="chip ${recTab === 'special' ? 'active' : ''}" data-action="set-ui" data-key="recSub" data-val="special">노히트/사이클/연봉</button>
      </div>
    `;

    let inner = '';
    if (recTab === 'top100') {
      const mode = uiState.topMode || 'season';
      const role = uiState.topRole || 'B';
      const defaultSort = role === 'P' ? 'w' : 'h';
      // 전체 타자/투수 커리어 세부 스탯 전부 노출!
      const batCols = [
        { key: 'g', lbl: '경기' }, { key: 'pa', lbl: '타석' }, { key: 'ab', lbl: '타수' },
        { key: 'h', lbl: '안타' }, { key: 'd2', lbl: '2루타' }, { key: 'd3', lbl: '3루타' },
        { key: 'hr', lbl: '홈런' }, { key: 'rbi', lbl: '타점' }, { key: 'r', lbl: '득점' },
        { key: 'sb', lbl: '도루' }, { key: 'bb', lbl: '볼넷' }, { key: 'so', lbl: '삼진' },
        { key: 'avg', lbl: '타율' }, { key: 'obp', lbl: '출루율' }, { key: 'slg', lbl: '장타율' },
        { key: 'ops', lbl: 'OPS' }, { key: 'wrcPlus', lbl: 'wRC+' }, { key: 'fpct', lbl: '수비율' },
        { key: 'ast', lbl: '보살' }, { key: 'bWar', lbl: 'bWAR' }, { key: 'dWar', lbl: 'dWAR' },
        { key: 'war', lbl: 'WAR' }
      ];
      // 투수 열 순서: 경기 선발 승 패 이닝 탈삼진 ERA WHIP 세이브 홀드 ...
      const pitCols = [
        { key: 'pg', lbl: '경기' }, { key: 'gs', lbl: '선발' }, { key: 'w', lbl: '승' },
        { key: 'l', lbl: '패' }, { key: 'outs', lbl: '이닝' }, { key: 'pso', lbl: '탈삼진' },
        { key: 'era', lbl: 'ERA' }, { key: 'whip', lbl: 'WHIP' },
        { key: 'sv', lbl: '세이브' }, { key: 'hld', lbl: '홀드' },
        { key: 'qs', lbl: 'QS' }, { key: 'qsp', lbl: 'QS+' }, { key: 'cg', lbl: '완투' },
        { key: 'sho', lbl: '완봉' }, { key: 'phbp', lbl: '사구' }, { key: 'ph', lbl: '피안타' },
        { key: 'phr', lbl: '피홈런' }, { key: 'wp', lbl: '폭투' }, { key: 'irsPct', lbl: '승계%' },
        { key: 'dWar', lbl: 'dWAR' }, { key: 'war', lbl: 'WAR' }
      ];
      const cols = role === 'P' ? pitCols : batCols;
      const validKeys = new Set(cols.map((c) => c.key));
      const sortKey = validKeys.has(uiState.topSort) ? uiState.topSort : defaultSort;
      const scope = uiState.topScope || 'ALL';
      const clubMode = uiState.topClubMode || 'ALL_CAREER';

      const rows = league.getTop100Records({ mode, role, sortKey, scopeTeamId: scope, clubStatMode: clubMode });
      const fmtCell = (r, key) => {
        if (key === 'avg' || key === 'obp' || key === 'slg') return fmtAvg(r[key] || 0);
        if (key === 'ops' || key === 'fpct') return Number(r[key] ?? (key === 'fpct' ? 1 : 0)).toFixed(3);
        if (key === 'era') return fmtEra(r.era || 0);
        if (key === 'whip') return Number(r.whip || 0).toFixed(2);
        if (key === 'war' || key === 'bWar' || key === 'dWar') return Number(r[key] || 0).toFixed(1);
        if (key === 'irsPct') return `${Math.min(100, Math.max(0, Math.round(r.irsPct || 0)))}%`;
        if (key === 'outs') return `${Math.floor((r.outs || 0) / 3)}.${(r.outs || 0) % 3}`;
        return Math.round(r[key] || 0).toLocaleString();
      };

      inner = `
        <div class="card">
          <div class="card-head">
            <div class="card-title">📊 역대 TOP 100</div>
          </div>
          <div class="seg-tabs" style="margin-bottom:8px">
            <button class="seg-btn ${role === 'B' ? 'active' : ''}" data-action="set-top-role" data-val="B">타자 TOP 100</button>
            <button class="seg-btn ${role === 'P' ? 'active' : ''}" data-action="set-top-role" data-val="P">투수 TOP 100</button>
          </div>
          <div class="row mb-6" style="flex-wrap:wrap">
            <select class="chip" data-action="change-ui" data-key="topMode">
              <option value="season" ${mode === 'season' ? 'selected' : ''}>단일 시즌 TOP 100</option>
              <option value="career" ${mode === 'career' ? 'selected' : ''}>통산 TOP 100</option>
            </select>
            <select class="chip" data-action="change-ui" data-key="topScope">
              <option value="ALL" ${scope === 'ALL' ? 'selected' : ''}>전체 구단 통합</option>
              ${league.teams.map((t) => `<option value="${t.id}" ${scope === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
            </select>
          </div>
          ${mode === 'career' && scope !== 'ALL' ? `
            <div class="chip-row" style="margin-bottom:8px">
              <button class="chip ${clubMode === 'ALL_CAREER' ? 'active' : ''}" data-action="set-ui" data-key="topClubMode" data-val="ALL_CAREER">1시즌 소속 시 합산</button>
              <button class="chip ${clubMode === 'CLUB_ONLY' ? 'active' : ''}" data-action="set-ui" data-key="topClubMode" data-val="CLUB_ONLY">해당 구단 기록만 집계</button>
            </div>
          ` : ''}
          <div class="table-wrap">
            <table class="stat-table top100-table">
              <thead>
                <tr>
                  <th class="left">#</th>
                  <th class="left top100-name-td">선수</th>
                  <th>포지션</th>
                  <th>구단</th>
                  <th>연도</th>
                  ${cols.map((c) => {
                    const active = sortKey === c.key;
                    const arrow = active ? ((c.key === 'era' || c.key === 'whip') ? ' ▲' : ' ▼') : '';
                    return `<th class="sortable-th ${active ? 'active' : ''}" data-action="sort-top100" data-key="${c.key}">${c.lbl}${arrow}</th>`;
                  }).join('')}
                </tr>
              </thead>
              <tbody>
                ${rows.map((r, i) => `
                  <tr class="${r.playerId ? 'clickable' : ''} ${r.isCurrentSeason ? 'current-season-row' : ''}" ${r.playerId ? `data-action="open-player" data-id="${r.playerId}"` : ''}>
                    <td class="left text-dim">${i + 1}</td>
                    <td class="left fw-700 link-name top100-name-td" title="${esc(r.name)}">
                      ${esc(fmtShortPlayerName(r.playerId ? (league.getPlayer(r.playerId) || r) : r))}
                      ${r.isCurrentSeason ? '<span class="tag green" style="padding:0 4px;font-size:9px;margin-left:3px">진행중</span>' : ''}
                    </td>
                    <td>${r.pos}</td>
                    <td>${(() => {
                      const tObj = (r.teamId ? league.getTeam(r.teamId) : null) || league.teams.find((x) => x.short === r.teamShort) || null;
                      return tObj ? renderTeamLogo(tObj, 20) : esc(r.teamShort);
                    })()}</td>
                    <td class="${r.isCurrentSeason ? 'text-green fw-700' : ''}">${r.year}</td>
                    ${cols.map((c) => `<td class="${sortKey === c.key ? 'text-gold fw-700' : ''}">${fmtCell(r, c.key)}</td>`).join('')}
                  </tr>
                `).join('') || `<tr><td colspan="${cols.length + 5}" class="left text-dim">시즌이 진행되면 TOP 100 기록이 집계됩니다.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (recTab === 'misc') {
      const mr = league.miscRecords || {};
      const fmtOuts = (v) => {
        const inn = Math.floor((v || 0) / 3);
        const rem = (v || 0) % 3;
        return rem ? `${inn}.${rem}이닝` : `${inn}이닝`;
      };
      const playerSpecs = [
        { key: 'singleGameRbi', label: '한경기 최다 타점', fmt: (v) => `${v}타점` },
        { key: 'singleGameSo', label: '한경기 최다 탈삼진', fmt: (v) => `${v}K` },
        { key: 'streakSpWin', label: '연속 경기 선발승', fmt: (v) => `${v}연승` },
        { key: 'streakGames', label: '연속 경기 출장', fmt: (v) => `${v}경기` },
        { key: 'streakOnBase', label: '연속 경기 출루', fmt: (v) => `${v}경기` },
        { key: 'streakHit', label: '연속 경기 안타', fmt: (v) => `${v}경기` },
        { key: 'streakHr', label: '연속 경기 홈런', fmt: (v) => `${v}경기` },
        { key: 'streakPaOnBase', label: '연타석 출루', fmt: (v) => `${v}타석` },
        { key: 'streakPaHit', label: '연타석 안타', fmt: (v) => `${v}타석` },
        { key: 'streakPaHr', label: '연타석 홈런', fmt: (v) => `${v}타석` },
        { key: 'streakK', label: '연속 타자 탈삼진', fmt: (v) => `${v}타자` },
        { key: 'streakScorelessIp', label: '연속 이닝 무실점', fmt: fmtOuts },
        { key: 'streakSave', label: '연속 세이브 성공', fmt: (v) => `${v}세이브` }
      ];
      const teamSpecs = [
        { key: 'teamSeasonMaxW', label: '단일시즌 최다승', fmt: (v) => `${v}승` },
        { key: 'teamMaxWinStreak', label: '팀 최다 연승', fmt: (v) => `${v}연승` },
        { key: 'teamGameMaxR', label: '팀 한경기 최다 득점', fmt: (v) => `${v}득점` },
        { key: 'teamSeasonMaxL', label: '단일시즌 최다패', fmt: (v) => `${v}패`, neg: true },
        { key: 'teamMaxLoseStreak', label: '팀 최다 연패', fmt: (v) => `${v}연패`, neg: true },
        { key: 'teamGameMaxRA', label: '팀 한경기 최다 실점', fmt: (v) => `${v}실점`, neg: true },
        { key: 'teamSeasonMaxAvg', label: '단일시즌 최고 팀타율', fmt: (v) => fmtAvg(v) },
        { key: 'teamSeasonMinEra', label: '단일시즌 최저 팀ERA', fmt: (v) => fmtEra(v) },
        { key: 'teamSeasonMaxHr', label: '단일시즌 최다 팀홈런', fmt: (v) => `${v}홈런` },
        { key: 'teamSeasonMinAvg', label: '단일시즌 최저 팀타율', fmt: (v) => fmtAvg(v), neg: true },
        { key: 'teamSeasonMaxEra', label: '단일시즌 최고 팀ERA', fmt: (v) => fmtEra(v), neg: true },
        { key: 'teamSeasonMaxErr', label: '단일시즌 최다 실책', fmt: (v) => `${v}실책`, neg: true }
      ];

      const renderPlayerRecRow = (sp) => {
        const rec = mr[sp.key];
        const tObj = rec?.teamId ? league.getTeam(rec.teamId) : null;
        const pRef = rec?.playerId ? league.getPlayer(rec.playerId) : null;
        const dispName = rec ? fmtShortPlayerName(pRef || rec) : '-';
        return `
          <div class="row-between fs-12 ${rec?.playerId ? 'clickable' : ''}" ${rec?.playerId ? `data-action="open-player" data-id="${rec.playerId}"` : ''} style="padding:7px 2px;border-bottom:1px solid rgba(255,255,255,0.05);gap:8px">
            <span class="text-sub" style="flex-shrink:0">${esc(sp.label)}</span>
            ${rec ? `
              <div class="row" style="gap:5px;min-width:0;justify-content:flex-end">
                ${tObj ? renderTeamLogo(tObj, 15) : ''}
                <span class="fw-700 link-name" style="white-space:nowrap">${esc(dispName)}</span>
                <span class="fs-10 text-dim" style="white-space:nowrap">${rec.year}</span>
                <span class="fw-700 text-gold num" style="white-space:nowrap">${esc(sp.fmt(rec.val))}</span>
              </div>
            ` : '<span class="text-dim">-</span>'}
          </div>
        `;
      };

      const renderTeamRecRow = (sp) => {
        const rec = mr[sp.key];
        const tObj = rec?.teamId ? league.getTeam(rec.teamId) : null;
        return `
          <div class="row-between fs-12 ${rec?.teamId ? 'clickable' : ''}" ${rec?.teamId ? `data-action="open-club" data-id="${rec.teamId}"` : ''} style="padding:7px 2px;border-bottom:1px solid rgba(255,255,255,0.05);gap:8px">
            <span class="text-sub" style="flex-shrink:0">${esc(sp.label)}</span>
            ${rec ? `
              <div class="row" style="gap:5px;min-width:0;justify-content:flex-end">
                ${tObj ? renderTeamLogo(tObj, 15) : ''}
                <span class="fw-700 link-name" style="white-space:nowrap">${esc(tObj?.short || rec.teamShort || '-')}</span>
                <span class="fs-10 text-dim" style="white-space:nowrap">${rec.year}</span>
                <span class="fw-700 ${sp.neg ? 'text-red' : 'text-gold'} num" style="white-space:nowrap">${esc(sp.fmt(rec.val))}</span>
              </div>
            ` : '<span class="text-dim">-</span>'}
          </div>
        `;
      };

      inner = `
        <div class="card">
          <div class="card-head">
            <div class="card-title">🏅 개인 기타 기록</div>
          </div>
          ${playerSpecs.map(renderPlayerRecRow).join('')}
        </div>
        <div class="card">
          <div class="card-head">
            <div class="card-title">🏟️ 팀 기타 기록</div>
          </div>
          ${teamSpecs.map(renderTeamRecRow).join('')}
        </div>
      `;
    } else if (recTab === 'bestTeam') {
      const tid = uiState.bestTeamId || league.userTeamId;
      const bestMode = uiState.bestMode || 'alltime';
      const bestSeason = league.teamBestSeason?.[tid];
      const bestAll = league.teamBestAllTime?.[tid];

      const buildFieldSlots = (arrOrObj, spList) => {
        const slots = {};
        const items = Array.isArray(arrOrObj) ? arrOrObj : Object.values(arrOrObj || {});
        for (const x of items) {
          if (x?.pos) slots[x.pos] = { id: x.id, name: fmtShortPlayerName(league.getPlayer(x.id) || x), meta: `WAR ${x.war}` };
        }
        if (spList?.[0]) slots.P = { id: spList[0].id, name: fmtShortPlayerName(league.getPlayer(spList[0].id) || spList[0]), meta: `1선발 · ${spList[0].war}` };
        return slots;
      };

      const activeData = bestMode === 'season' ? bestSeason : bestAll;
      const activeSlots = bestMode === 'season'
        ? (bestSeason ? buildFieldSlots(bestSeason.lineup, bestSeason.rotation) : null)
        : (bestAll ? buildFieldSlots(bestAll.batters, bestAll.sp) : null);
      const activeRot = bestMode === 'season' ? (bestSeason?.rotation || []) : (bestAll?.sp || []);

      inner = `
        <div class="card">
          <div class="card-head">
            <div class="card-title">⭐ 구단 최고 라인업</div>
            <select class="chip" data-action="change-ui" data-key="bestTeamId">
              ${league.teams.map((t) => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
            </select>
          </div>
          <div class="seg-tabs" style="margin-bottom:8px">
            <button class="seg-btn ${bestMode === 'alltime' ? 'active' : ''}" data-action="set-ui" data-key="bestMode" data-val="alltime">역대 통산 베스트</button>
            <button class="seg-btn ${bestMode === 'season' ? 'active' : ''}" data-action="set-ui" data-key="bestMode" data-val="season">최고 단일 시즌</button>
          </div>
          ${activeData && activeSlots ? `
            ${bestMode === 'season' ? `<div class="fs-12 fw-700 text-gold mb-6">${bestSeason.year} 시즌 · ${bestSeason.record} · 합산 WAR ${bestSeason.totalWar}</div>` : ''}
            ${renderBaseballField(activeSlots)}
            <div class="fs-11 fw-700 text-sub mt-10 mb-6">⚾ 선발 로테이션</div>
            <div class="rot-grid">
              ${activeRot.slice(0, 5).map((sp, i) => `
                <div class="rot-pill" ${sp.id ? `data-action="open-player" data-id="${sp.id}"` : ''}>
                  <div class="rp-ord">${i + 1}선발</div>
                  <div class="rp-name">${esc(fmtShortPlayerName(league.getPlayer(sp.id) || sp))}</div>
                  <div class="rp-war">WAR ${sp.war}</div>
                </div>
              `).join('')}
            </div>
          ` : '<div class="fs-12 text-dim">첫 시즌 완료 후 집계됩니다.</div>'}
        </div>
      `;
    } else {
      const nh = league.noHitters || [];
      const cy = league.cycles || [];
      const maxSal = league.maxContracts?.maxSalary || [];
      const maxTot = league.maxContracts?.maxTotal || [];
      inner = `
        <div class="card">
          <div class="card-title mb-6">🎯 노히트노런 달성자 (${nh.length}회)</div>
          ${nh.slice(0, 15).map((x) => `<div class="fs-12 mb-6 clickable" data-action="open-player" data-id="${x.playerId}"><b>${x.year} ${esc(x.dateLabel)}</b> · ${esc(league.getTeam(x.teamId)?.short)} <b class="text-gold link-name">${esc(x.name)}</b> (vs ${esc(league.getTeam(x.oppId)?.short)}, ${x.so}K${x.isPerfect ? ' · 퍼펙트!' : ''})</div>`).join('') || '<div class="fs-12 text-dim">아직 노히트노런 달성자가 없습니다.</div>'}
        </div>
        <div class="card">
          <div class="card-title mb-6">🚲 사이클링 히트 달성자 (${cy.length}회)</div>
          ${cy.slice(0, 15).map((x) => `<div class="fs-12 mb-6 clickable" data-action="open-player" data-id="${x.playerId}"><b>${x.year} ${esc(x.dateLabel)}</b> · ${esc(league.getTeam(x.teamId)?.short)} <b class="text-gold link-name">${esc(x.name)}</b> (${x.pos}, vs ${esc(league.getTeam(x.oppId)?.short)})</div>`).join('') || '<div class="fs-12 text-dim">아직 사이클링 히트 달성자가 없습니다.</div>'}
        </div>
        <div class="card">
          <div class="card-title mb-6">💵 역대 최고 연봉 & 계약 총액 TOP 5</div>
          <div class="fs-11 text-sub mb-6">최고 연봉:</div>
          ${maxSal.slice(0, 5).map((x, i) => `<div class="row-between fs-12 mb-6 clickable" data-action="open-player" data-id="${x.playerId}"><span>${i + 1}. <b class="link-name">${esc(x.name)}</b> (${esc(x.teamShort)}, ${x.year})</span><span class="text-gold fw-700">${fmtMoney(x.val)}</span></div>`).join('') || '<div class="fs-12 text-dim mb-6">아직 기록이 없습니다.</div>'}
          <div class="fs-11 text-sub mt-10 mb-6">최고 계약 총액:</div>
          ${maxTot.slice(0, 5).map((x, i) => `<div class="row-between fs-12 mb-6 clickable" data-action="open-player" data-id="${x.playerId}"><span>${i + 1}. <b class="link-name">${esc(x.name)}</b> (${esc(x.teamShort)}, ${x.year})</span><span class="text-green fw-700">${fmtMoney(x.val)}</span></div>`).join('') || '<div class="fs-12 text-dim">아직 다년 계약 기록이 없습니다.</div>'}
        </div>
      `;
    }

    return `${tabs}${recTabs}${inner}`;
  }

  if (sub === 'bingo') {
    if (!uiState.bingoPuzzle) {
      uiState.bingoPuzzle = createBingoPuzzle(league);
      uiState.bingoCellIdx = null;
      uiState.bingoQuery = '';
    }
    const puzzle = uiState.bingoPuzzle;
    if (!puzzle) {
      return `
        ${tabs}
        <div class="card">
          <div class="card-title mb-6">🧩 KBO BINGO</div>
          <div class="fs-12 text-dim">빙고판을 생성할 선수 데이터가 아직 부족합니다. 리그를 조금 더 진행해 주세요.</div>
        </div>
      `;
    }

    const renderHead = (crit) => {
      if (crit.kind === 'team' && crit.teamId) {
        const t = league.getTeam(crit.teamId);
        return `
          <div class="bingo-head-cell">
            ${t ? renderTeamLogo(t, 28) : ''}
            <span>${esc(crit.label)}</span>
          </div>
        `;
      }
      return `
        <div class="bingo-head-cell">
          <span class="${crit.kind === 'award' ? 'text-gold' : crit.kind === 'stat' ? 'text-blue' : ''}">${esc(crit.label)}</span>
          ${crit.sub ? `<span class="fs-10 text-dim" style="font-weight:600">${esc(crit.sub)}</span>` : ''}
        </div>
      `;
    };

    const selIdx = (!puzzle.completed && Number.isInteger(uiState.bingoCellIdx) && !puzzle.cells[uiState.bingoCellIdx]?.solved)
      ? uiState.bingoCellIdx
      : null;
    const selCell = selIdx !== null ? puzzle.cells[selIdx] : null;
    const rarityTotal = getBingoRarityTotal(puzzle);

    return `
      ${tabs}
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title text-gold">🧩 KBO BINGO</div>
          <div class="row" style="gap:5px">
            <span class="tag ${puzzle.completed ? 'green' : 'gold'}">${puzzle.solvedCount}/9 정답</span>
            <button class="btn btn-secondary btn-xs" data-action="new-bingo-puzzle">새 빙고판</button>
          </div>
        </div>
        <div class="row-between fs-11 text-sub mb-6">
          <span>가로·세로 조건을 모두 만족하는 선수를 맞혀보세요.</span>
          <span class="fw-700 ${puzzle.guessesLeft <= 2 ? 'text-red' : 'text-gold'} num">기회 ${puzzle.guessesLeft}/9</span>
        </div>

        ${puzzle.lastFeedback ? `
          <div class="fs-11 fw-700 mb-6" style="padding:6px 9px;border-radius:8px;background:${puzzle.lastFeedback.ok ? 'rgba(56,201,138,0.14)' : 'rgba(235,87,94,0.14)'};color:${puzzle.lastFeedback.ok ? '#6ee0ac' : '#ffb4b9'}">
            ${esc(puzzle.lastFeedback.msg)}
          </div>
        ` : ''}

        <div class="bingo-grid">
          <div class="bingo-corner">
            <span>KBO</span>
            <span class="text-gold">BINGO</span>
            ${puzzle.completed ? `<span class="fs-10 text-sub" style="margin-top:2px">점수 ${rarityTotal}</span>` : ''}
          </div>
          ${puzzle.cols.map((c) => renderHead(c)).join('')}

          ${puzzle.rows.map((r, rIdx) => `
            ${renderHead(r)}
            ${[0, 1, 2].map((cIdx) => {
              const idx = rIdx * 3 + cIdx;
              const cell = puzzle.cells[idx];
              if (cell.solved) {
                const fullP = league.getPlayer(cell.pickedId);
                const pTeam = league.getTeam(fullP?.teamId || cell.pickedTeamId || fullP?.primaryTeamId);
                const portraitObj = fullP || {
                  id: cell.pickedId, name: cell.pickedName, age: cell.pickedAge || 30,
                  isForeign: !!cell.pickedIsForeign, isAsiaQuarter: !!cell.pickedIsAsiaQuarter
                };
                return `
                  <div class="bingo-cell solved" data-action="open-player" data-id="${cell.pickedId}">
                    ${renderPlayerPortrait(portraitObj, pTeam, { size: 36, mode: 'TEAM' })}
                    <div class="bingo-cell-name">${esc(cell.pickedName)}</div>
                    <div class="bingo-cell-rarity num">${cell.rarity}%</div>
                  </div>
                `;
              }
              if (puzzle.completed && puzzle.revealAnswers) {
                const sampleId = cell.validIds[0];
                const sampleP = sampleId ? league.getPlayer(sampleId) : null;
                return `
                  <div class="bingo-cell missed" ${sampleId ? `data-action="open-player" data-id="${sampleId}"` : ''}>
                    <div class="fs-10 text-red fw-700">예시 정답</div>
                    <div class="bingo-cell-name">${esc(sampleP?.name || '-')}</div>
                    <div class="fs-10 text-dim">총 ${cell.validIds.length}명</div>
                  </div>
                `;
              }
              return `
                <div class="bingo-cell ${selIdx === idx ? 'selected' : ''} ${puzzle.completed ? 'missed' : ''}"
                  ${puzzle.completed ? '' : `data-action="select-bingo-cell" data-idx="${idx}"`}>
                  <div class="fs-11 ${selIdx === idx ? 'text-gold fw-700' : 'text-dim'}">${puzzle.completed ? '미달성' : (selIdx === idx ? '입력 중' : '+ 선택')}</div>
                  ${puzzle.completed ? `<div class="fs-10 text-dim">가능 ${cell.validIds.length}명</div>` : ''}
                </div>
              `;
            }).join('')}
          `).join('')}
        </div>

        ${puzzle.completed ? `
          <div class="row-between mt-10" style="gap:6px">
            <button class="btn btn-secondary btn-sm" style="flex:1" data-action="toggle-bingo-answers">
              ${puzzle.revealAnswers ? '정답 숨기기' : '예시 정답 보기'}
            </button>
            <button class="btn btn-primary btn-sm" style="flex:1" data-action="new-bingo-puzzle">
              🔄 새 빙고판 도전
            </button>
          </div>
        ` : ''}
      </div>

      ${selCell ? `
        <div class="card">
          <div class="card-head">
            <div class="card-title">🔎 ${esc(puzzle.rows[selCell.row].label)} × ${esc(puzzle.cols[selCell.col].label)}</div>
            <span class="tag gold">가능 선수 ${selCell.validIds.length}명</span>
          </div>
          <input id="bingo-search-input" type="text" class="input-field" placeholder="선수 이름을 검색해 선택하세요..." value="${esc(uiState.bingoQuery || '')}" autocomplete="off" />
          <div id="bingo-search-results" class="bingo-search-results">
            ${renderBingoSearchResultsHtml(league, puzzle, uiState.bingoQuery || '', selIdx)}
          </div>
        </div>
      ` : (!puzzle.completed ? `
        <div class="card fs-12 text-sub" style="text-align:center">
          위 3×3 빙고판에서 빈 칸을 터치해 선수를 입력하세요.
        </div>
      ` : '')}
    `;
  }

  // 단장 전용 카테고리 (설정은 우측 상단 ⚙️ 아이콘 모달로 분리!)
  const elapsed = league.year - league.startYear + 1;
  const pct = (league.gm.careerW + league.gm.careerL) > 0
    ? (league.gm.careerW / (league.gm.careerW + league.gm.careerL)).toFixed(3)
    : '.000';

  return `
    ${tabs}
    <div class="card gold-border">
      <div class="card-head">
        <div class="card-title">👔 ${esc(league.gm.name)} 단장 (제${league.gm.generation}대 · ${league.gm.age}세)</div>
        <span class="tag gold">리그 ${elapsed}년차</span>
      </div>
      <div class="kpi-grid">
        <div class="kpi-box"><div class="kpi-label">통산 전적</div><div class="kpi-val num" style="font-size:13px">${league.gm.careerW}승 ${league.gm.careerL}패</div></div>
        <div class="kpi-box"><div class="kpi-label">통산 승률</div><div class="kpi-val num">${pct}</div></div>
        <div class="kpi-box"><div class="kpi-label">통산 우승</div><div class="kpi-val num gold">${league.gm.championships}회</div></div>
      </div>
      <div class="kpi-grid mt-6" style="grid-template-columns:1fr 1fr">
        <div class="kpi-box"><div class="kpi-label">구단주 신뢰도</div><div class="kpi-val num">${league.gm.trust} / 100</div></div>
        <div class="kpi-box"><div class="kpi-label">단장 명성</div><div class="kpi-val num gold">${league.gm.reputation} / 100</div></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title mb-6">🏢 단장 재임 이력 & 리그 정보</div>
      <div class="fs-12 text-sub mb-6">
        리그 규칙: <b>${league.seasonGames || 144}경기</b> · 시상식: <b>${league.awardStyle === 'MLB' ? 'MLB 스타일' : 'KBO 스타일'}</b> · 관리 시즌: <b>${league.gm.seasonsManaged}시즌</b>
      </div>
      ${league.gm.teamHistory.map((h) => `
        <div class="row-between fs-12 mb-6 clickable" data-action="open-club" data-id="${h.teamId}" style="padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
          <span class="row">${renderTeamBadge(league.getTeam(h.teamId), true)} <b class="link-name">${esc(league.getTeam(h.teamId)?.fullName || '')}</b></span>
          <span class="text-sub">${h.fromYear}년 ~ ${h.toYear ? `${h.toYear}년` : '현재'}</span>
        </div>
      `).join('')}
    </div>
  `;
}
