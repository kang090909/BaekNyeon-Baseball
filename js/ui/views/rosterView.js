import {
  calcOVR,
  isPitcher,
  calcBattingMetrics,
  calcPitchingMetrics
} from '../../engine/player.js';
import {
  esc,
  fmtMoney,
  fmtAvg,
  fmtEra,
  fmtWar,
  fmtShortPlayerName,
  renderOvrTrend,
  renderPotential,
  renderPosPill,
  renderCaptainCheck
} from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

const POT_RANK = { S: 5, A: 4, B: 3, C: 2, D: 1, E: 0 };

function renderHandTag(p) {
  const h = p?.hands || '';
  if (!h) return '';
  const code = isPitcher(p.pos)
    ? (h.startsWith('좌') ? 'L' : 'R')
    : (h.includes('양') ? 'S' : h.includes('좌타') ? 'L' : 'R');
  const style = code === 'L'
    ? 'color:#7dd3fc;background:rgba(56,189,248,0.14)'
    : code === 'S'
      ? 'color:#fde68a;background:rgba(234,185,91,0.16)'
      : 'color:var(--text-sub);background:rgba(255,255,255,0.08)';
  return `<span class="arena-hand-tag" style="${style}">${code}</span>`;
}

function classifyInjuryTier(p) {
  if (p.injuryTier === '3일' || p.injuryTier === '15일' || p.injuryTier === '60일' || p.injuryTier === '한시즌') {
    return p.injuryTier;
  }
  const d = p.injuryDays || 0;
  if (d <= 5) return '3일';
  if (d <= 25) return '15일';
  if (d <= 90) return '60일';
  return '한시즌';
}

export function renderRosterView(league, uiState) {
  const sub = uiState.rosterSub || 'lineup';
  const roleFilter = uiState.rosterRole || 'all';
  const sortBy = uiState.rosterSort || 'ovr';
  const viewTeamId = uiState.rosterTeamId || league.userTeamId;

  const teamPlayers = league.getTeamPlayers(viewTeamId);
  const viewTeam = league.getTeam(viewTeamId);
  const mgr = league.getTeamManager(viewTeamId);
  const depth = league.getTeamDepthChart(viewTeamId);
  const injuredList = teamPlayers.filter((p) => p.injuryDays > 0);
  const farmList = teamPlayers.filter((p) => p.rosterLevel === 2 && p.injuryDays <= 0);
  const lbId = league.larryBirdByTeam?.[viewTeamId];
  const captains = league.getTeamCaptains(viewTeamId);
  const batCap = captains.batter;
  const pitCap = captains.pitcher;
  const capEff = league.getTeamCaptainEffect(viewTeamId);
  const isMyView = viewTeamId === league.userTeamId;

  const teamPickerHtml = `
    <div class="row-between mb-6" style="padding:0 2px;justify-content:flex-end">
      <select class="chip" data-action="change-ui" data-key="rosterTeamId">
        ${league.teams.map((t) => `<option value="${t.id}" ${t.id === viewTeamId ? 'selected' : ''}>${esc(t.fullName)}${t.id === league.userTeamId ? ' (내 구단)' : ''}</option>`).join('')}
      </select>
    </div>
  `;

  // 요청 순서: 1군 / 2군 / 전체로스터 / 부상명단
  const tabsHtml = `
    ${teamPickerHtml}
    <div class="seg-tabs">
      <button class="seg-btn ${sub === 'lineup' ? 'active' : ''}" data-action="set-ui" data-key="rosterSub" data-val="lineup">1군 (${depth.activeCount})</button>
      <button class="seg-btn ${sub === 'farm' ? 'active' : ''}" data-action="set-ui" data-key="rosterSub" data-val="farm">2군 (${farmList.length})</button>
      <button class="seg-btn ${sub === 'all' ? 'active' : ''}" data-action="set-ui" data-key="rosterSub" data-val="all">전체 (${teamPlayers.length})</button>
      <button class="seg-btn ${sub === 'injured' ? 'active' : ''}" data-action="set-ui" data-key="rosterSub" data-val="injured">부상 명단 (${injuredList.length})</button>
    </div>
  `;

  const captainBannerHtml = `
    <div class="card ${captains.list.length ? 'gold-border' : ''}" style="padding:8px 10px${!captains.list.length && isMyView ? ';border-color:rgba(235,87,94,0.5)' : ''}">
      <div class="row-between mb-6" style="gap:6px">
        <span class="fs-12 fw-700 text-gold">© 팀 캡틴</span>
        ${!captains.list.length && isMyView ? '<span class="fs-11 text-sub">국내 선수 이름 옆 C를 눌러 지정</span>' : ''}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <div class="row" style="gap:6px;background:#0b1322;border:1px solid var(--border);border-radius:8px;padding:5px 7px;min-width:0" ${batCap ? `data-action="open-player" data-id="${batCap.id}"` : ''}>
          ${batCap ? renderPlayerPortrait(batCap, viewTeam, { size: 28 }) : ''}
          <div style="min-width:0;flex:1">
            <div class="fs-10 text-sub">타자 캡틴</div>
            <div class="fs-12 fw-700" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              ${batCap ? `<span class="link-name">${esc(batCap.name)}</span> <span class="fs-10 text-dim">${batCap.age}세</span>` : '<span class="text-dim">미지정</span>'}
            </div>
          </div>
        </div>
        <div class="row" style="gap:6px;background:#0b1322;border:1px solid var(--border);border-radius:8px;padding:5px 7px;min-width:0" ${pitCap ? `data-action="open-player" data-id="${pitCap.id}"` : ''}>
          ${pitCap ? renderPlayerPortrait(pitCap, viewTeam, { size: 28 }) : ''}
          <div style="min-width:0;flex:1">
            <div class="fs-10 text-sub">투수 캡틴</div>
            <div class="fs-12 fw-700" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              ${pitCap ? `<span class="link-name">${esc(pitCap.name)}</span> <span class="fs-10 text-dim">${pitCap.age}세</span>` : '<span class="text-dim">미지정</span>'}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // --- 1군 라인업 (요청 순서: 로테이션 -> 불펜 -> 타순 -> 벤치야수) ---
  if (sub === 'lineup') {
    const rotRows = depth.rotation.map((p, idx) => {
      const m = calcPitchingMetrics(p.stats, p);
      return `
        <tr class="clickable" data-action="open-player" data-id="${p.id}">
          <td class="left fw-700 text-blue">${idx + 1}선발</td>
          <td class="left">
            <div class="row" style="gap:6px">
              ${renderPlayerPortrait(p, viewTeam, { size: 30 })}
              <span class="fw-700">${esc(fmtShortPlayerName(p))}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)} ${p.isForeign ? '<span class="tag blue">외</span>' : p.isAsiaQuarter ? '<span class="tag green">아</span>' : ''}</span>
            </div>
          </td>
          <td>${p.age}</td>
          <td>${calcOVR(p)}${renderOvrTrend(p)}</td>
          <td>${p.stats.pg || 0}</td>
          <td>${p.stats.w}-${p.stats.l}</td>
          <td>${m.ipStr}</td>
          <td>${p.stats.pso || 0}</td>
          <td>${fmtEra(m.era)}</td>
          <td class="text-gold">${fmtWar(p.stats.war)}</td>
        </tr>
      `;
    }).join('');

    const bpRows = depth.bullpen.map((p, idx) => {
      const m = calcPitchingMetrics(p.stats, p);
      // 마무리 1 / 필승조 2 / 추격조 3 / 패배조 2
      const role = idx === 0 ? '마무리' : idx <= 2 ? '필승조' : idx <= 5 ? '추격조' : '패배조';
      const roleCls = idx === 0 ? 'gold' : idx <= 2 ? 'blue' : idx <= 5 ? 'green' : '';
      return `
        <tr class="clickable" data-action="open-player" data-id="${p.id}">
          <td class="left"><span class="tag ${roleCls}">${role}</span></td>
          <td class="left">
            <div class="row" style="gap:6px">
              ${renderPlayerPortrait(p, viewTeam, { size: 30 })}
              <span class="fw-700">${esc(fmtShortPlayerName(p))}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)} ${p.isForeign ? '<span class="tag blue">외</span>' : p.isAsiaQuarter ? '<span class="tag green">아</span>' : ''}</span>
            </div>
          </td>
          <td>${p.age}</td>
          <td>${calcOVR(p)}${renderOvrTrend(p)}</td>
          <td>${p.stats.pg || 0}</td>
          <td>${p.stats.hld}홀/${p.stats.sv}세</td>
          <td>${fmtEra(m.era)}</td>
          <td class="text-gold">${fmtWar(p.stats.war)}</td>
        </tr>
      `;
    }).join('');

    const lineupRows = depth.lineup.map((slot, idx) => {
      const p = slot.player;
      const m = calcBattingMetrics(p.stats, p);
      return `
        <tr class="clickable" data-action="open-player" data-id="${p.id}">
          <td class="left fw-700 text-gold">${idx + 1}</td>
          <td class="left"><span class="tag">${slot.fieldPos}</span></td>
          <td class="left">
            <div class="row" style="gap:6px">
              ${renderPlayerPortrait(p, viewTeam, { size: 30 })}
              <span class="fw-700">${esc(fmtShortPlayerName(p))}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)} ${p.isForeign ? '<span class="tag blue">외</span>' : p.isAsiaQuarter ? '<span class="tag green">아</span>' : ''}</span>
            </div>
          </td>
          <td>${p.age}</td>
          <td>${calcOVR(p)}</td>
          <td>${fmtAvg(m.avg)}</td>
          <td>${p.stats.hr}</td>
          <td>${m.ops.toFixed(3)}</td>
          <td class="text-gold">${fmtWar(p.stats.war)}</td>
        </tr>
      `;
    }).join('');

    const benchRows = depth.bench.map((p) => `
      <tr class="clickable" data-action="open-player" data-id="${p.id}">
        <td class="left">${renderPosPill(p.pos)}</td>
        <td class="left">
          <div class="row" style="gap:6px">
            ${renderPlayerPortrait(p, viewTeam, { size: 30 })}
            <span class="fw-700">${esc(fmtShortPlayerName(p))}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)}</span>
          </div>
        </td>
        <td>${p.age}</td>
        <td>${calcOVR(p)}</td>
        <td>${renderPotential(p.potentialTier)}</td>
        <td>${fmtMoney(p.salary)}</td>
      </tr>
    `).join('');

    return `
      ${tabsHtml}
      ${captainBannerHtml}
      <div class="pc-roster-split">
        <div class="pc-roster-col">
          <div class="card">
            <div class="card-head">
              <div class="card-title">⚾ 5인 선발 로테이션</div>
              ${mgr
                ? `<span class="tag gold clickable link-name" data-action="open-manager" data-id="${mgr.id}">${esc(mgr.name)} 감독</span>`
                : '<span class="tag gold">AI</span>'}
            </div>
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">보직</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>경기</th><th>승-패</th><th>이닝</th><th>삼진</th><th>ERA</th><th>WAR</th></tr></thead>
                <tbody>${rotRows}</tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-title mb-6">🔥 1군 불펜 (${depth.bullpen.length}명)</div>
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">보직</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>경기</th><th>홀/세</th><th>ERA</th><th>WAR</th></tr></thead>
                <tbody>${bpRows}</tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="pc-roster-col">
          <div class="card">
            <div class="card-head">
              <div class="card-title">📋 1군 선발 타순</div>
              <span class="tag">${mgr ? esc(mgr.styleName) : '기본'}</span>
            </div>
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">#</th><th class="left">수비</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>타율</th><th>홈런</th><th>OPS</th><th>WAR</th></tr></thead>
                <tbody>${lineupRows}</tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="card-title mb-6">🪑 1군 벤치 야수 (${depth.bench.length}명)</div>
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">포지션</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>잠재력</th><th>연봉</th></tr></thead>
                <tbody>${benchRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // --- 2군 (퓨처스 선수단) ---
  if (sub === 'farm') {
    const sortFn = (a, b) => {
      if (sortBy === 'age') return a.age - b.age;
      if (sortBy === 'pot') return (POT_RANK[b.potentialTier] || 0) - (POT_RANK[a.potentialTier] || 0) || calcOVR(b) - calcOVR(a);
      return calcOVR(b) - calcOVR(a);
    };
    let filteredFarm = farmList.slice();
    if (roleFilter === 'P') filteredFarm = filteredFarm.filter((p) => isPitcher(p.pos));
    if (roleFilter === 'B') filteredFarm = filteredFarm.filter((p) => !isPitcher(p.pos));
    filteredFarm.sort(sortFn);

    return `
      ${tabsHtml}
      <div class="chip-row">
        <button class="chip ${roleFilter === 'all' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="all">2군 전체 (${farmList.length})</button>
        <button class="chip ${roleFilter === 'P' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="P">투수</button>
        <button class="chip ${roleFilter === 'B' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="B">타자</button>
        <span style="flex:1"></span>
        <select class="chip" data-action="change-ui" data-key="rosterSort" style="outline:none">
          <option value="pot" ${sortBy === 'pot' ? 'selected' : ''}>잠재력순</option>
          <option value="ovr" ${sortBy === 'ovr' ? 'selected' : ''}>오버롤순</option>
          <option value="age" ${sortBy === 'age' ? 'selected' : ''}>어린순</option>
        </select>
      </div>

      <div class="card" style="padding:8px">
        <div class="card-title" style="padding:4px 6px 8px">🌱 2군 퓨처스 선수단 (${filteredFarm.length}명)</div>
        <div class="table-wrap">
          <table class="stat-table">
            <thead><tr><th class="left">포지션</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>잠재력</th><th>연봉</th></tr></thead>
            <tbody>
              ${filteredFarm.map((p) => `
                <tr class="clickable" data-action="open-player" data-id="${p.id}">
                  <td class="left">${renderPosPill(p.pos)}</td>
                  <td class="left">
                    <div class="row" style="gap:6px">
                      ${renderPlayerPortrait(p, viewTeam, { size: 30 })}
                      <span class="fw-700">${esc(p.name)}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)} ${p.isDevelopmentPlayer ? '<span class="tag">육</span>' : p.age <= 22 ? '<span class="tag green">유망</span>' : ''}</span>
                    </div>
                  </td>
                  <td>${p.age}</td>
                  <td>${calcOVR(p)}</td>
                  <td>${renderPotential(p.potentialTier)}</td>
                  <td>${fmtMoney(p.salary)}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" class="left text-dim">해당 조건의 2군 선수가 없습니다.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // --- 부상 명단 ---
  if (sub === 'injured') {
    const tiers = [
      { key: '3일', label: '🩹 3일 부상자 명단', tagClass: 'gold' },
      { key: '15일', label: '🏥 15일 부상자 명단', tagClass: 'blue' },
      { key: '60일', label: '🚑 60일 부상자 명단', tagClass: 'red' },
      { key: '한시즌', label: '🚨 시즌 아웃', tagClass: 'red' }
    ];

    const grouped = { '3일': [], '15일': [], '60일': [], '한시즌': [] };
    for (const p of injuredList) {
      grouped[classifyInjuryTier(p)].push(p);
    }

    return `
      ${tabsHtml}
      ${tiers.map((t) => {
        const list = grouped[t.key].sort((a, b) => a.injuryDays - b.injuryDays);
        return `
          <div class="card" style="${list.length ? 'border-color:rgba(235,87,94,0.3)' : ''}">
            <div class="card-head">
              <div class="card-title">${t.label}</div>
              <span class="tag ${list.length ? t.tagClass : ''}">${list.length}명</span>
            </div>
            ${list.map((p) => `
              <div class="player-card-row" data-action="open-player" data-id="${p.id}">
                <div class="row">
                  ${renderPlayerPortrait(p, viewTeam, { size: 36 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)} (${p.age}세 · 오버롤 ${calcOVR(p)})</div>
                    <div class="fs-11 text-red">${esc(p.injuryNote || '부상 회복 중')}</div>
                  </div>
                </div>
                <span class="tag ${t.tagClass}">${t.key === '한시즌' ? '시즌 아웃' : `복귀 ${p.injuryDays}일`}</span>
              </div>
            `).join('') || '<div class="fs-12 text-dim">해당 명단에 등록된 선수가 없습니다.</div>'}
          </div>
        `;
      }).join('')}
    `;
  }

  // --- 전체 로스터 ---
  let list = teamPlayers.slice();
  if (roleFilter === 'P') list = list.filter((p) => isPitcher(p.pos));
  if (roleFilter === 'B') list = list.filter((p) => !isPitcher(p.pos));

  list.sort((a, b) => {
    if (sortBy === 'war') return (b.stats.war || 0) - (a.stats.war || 0);
    if (sortBy === 'age') return a.age - b.age;
    if (sortBy === 'pot') return (POT_RANK[b.potentialTier] || 0) - (POT_RANK[a.potentialTier] || 0) || calcOVR(b) - calcOVR(a);
    if (sortBy === 'salary') return b.salary - a.salary;
    return calcOVR(b) - calcOVR(a);
  });

  const pCount = teamPlayers.filter((p) => isPitcher(p.pos)).length;
  const bCount = teamPlayers.length - pCount;

  const rows = list.map((p) => {
    const ovr = calcOVR(p);
    const statLine = isPitcher(p.pos)
      ? (p.stats.outs > 0 ? `ERA ${fmtEra(calcPitchingMetrics(p.stats, p).era)}` : '-')
      : (p.stats.pa > 0 ? `OPS ${calcBattingMetrics(p.stats, p).ops.toFixed(3)}` : '-');
    return `
      <tr class="clickable" data-action="open-player" data-id="${p.id}">
        <td class="left">${renderPosPill(p.pos)}</td>
        <td class="left">
          <div class="row" style="gap:7px">
            ${renderPlayerPortrait(p, viewTeam, { size: 34 })}
            <div>
              <div class="fw-700">
                ${esc(p.name)}${renderHandTag(p)}${renderCaptainCheck(p, league, isMyView)}
                ${p.isForeign ? '<span class="tag blue">외</span>' : ''}
                ${p.isAsiaQuarter ? '<span class="tag green">아</span>' : ''}
                ${p.id === lbId ? '<span class="tag gold">LB</span>' : ''}
                ${p.tradeRequested ? '<span class="tag red">이적요청</span>' : ''}
                ${p.injuryDays > 0 ? `<span class="tag red">${classifyInjuryTier(p)}</span>` : ''}
              </div>
              <div class="fs-11 text-dim">${p.rosterLevel === 1 ? '<span class="text-green">1군</span>' : '2군'} · ${fmtMoney(p.salary)}</div>
            </div>
          </div>
        </td>
        <td>${p.age}</td>
        <td class="fw-700">${ovr}${renderOvrTrend(p)}</td>
        <td>${renderPotential(p.potentialTier)}</td>
        <td>${statLine}</td>
        <td class="text-gold fw-700">${fmtWar(p.stats.war)}</td>
      </tr>
    `;
  }).join('');

  return `
    ${tabsHtml}
    ${captainBannerHtml}
    <div class="chip-row">
      <button class="chip ${roleFilter === 'all' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="all">전체 (${teamPlayers.length})</button>
      <button class="chip ${roleFilter === 'P' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="P">투수 (${pCount})</button>
      <button class="chip ${roleFilter === 'B' ? 'active' : ''}" data-action="set-ui" data-key="rosterRole" data-val="B">타자 (${bCount})</button>
      <span style="flex:1"></span>
      <select class="chip" data-action="change-ui" data-key="rosterSort" style="outline:none">
        <option value="ovr" ${sortBy === 'ovr' ? 'selected' : ''}>오버롤순</option>
        <option value="war" ${sortBy === 'war' ? 'selected' : ''}>WAR순</option>
        <option value="pot" ${sortBy === 'pot' ? 'selected' : ''}>잠재력순</option>
        <option value="age" ${sortBy === 'age' ? 'selected' : ''}>어린순</option>
        <option value="salary" ${sortBy === 'salary' ? 'selected' : ''}>연봉순</option>
      </select>
    </div>

    <div class="card" style="padding:8px">
      <div class="table-wrap">
        <table class="stat-table">
          <thead>
            <tr><th class="left">포지션</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>잠재력</th><th>주요기록</th><th>WAR</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="7" class="left text-dim">해당 조건의 선수가 없습니다.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
