import { OFFSEASON_PHASES, SEASON_GAMES } from '../../data/constants.js';
import { esc, fmtMoney, renderTeamBadge } from '../helpers.js';
import { buildNewsPlayerLinker } from './matchView.js';

export function renderHomeView(league) {
  const userTeam = league.getTeam(league.userTeamId);
  const standings = league.getStandings();
  const userSt = standings.find((s) => s.id === league.userTeamId);
  const mgr = league.getTeamManager(league.userTeamId);
  const payroll = league.getTeamPayroll(league.userTeamId);
  const payrollPct = Math.min(100, Math.round((payroll / Math.max(1, userTeam.budget)) * 100));
  const elapsedYears = league.year - league.startYear + 1;

  // Control Deck based on current phase
  let controlCard = '';
  if (league.phase === 'REGULAR') {
    const remain = SEASON_GAMES - league.currentDay;
    controlCard = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title">⚾ 정규시즌 진행</div>
          <span class="card-sub num">${league.currentDay} / ${SEASON_GAMES}경기 (잔여 ${remain})</span>
        </div>
        <div class="sim-grid">
          <button class="sim-btn" data-action="sim-days" data-days="1">
            <span>1일</span><small>오늘 경기</small>
          </button>
          <button class="sim-btn" data-action="sim-days" data-days="7">
            <span>1주</span><small>7경기</small>
          </button>
          <button class="sim-btn" data-action="sim-days" data-days="30">
            <span>1개월</span><small>30경기</small>
          </button>
          <button class="sim-btn accent" data-action="sim-days" data-days="144">
            <span>시즌 종료</span><small>가을야구까지</small>
          </button>
        </div>
      </div>
    `;
  } else if (league.phase === 'POSTSEASON') {
    const ps = league.lastPostseason;
    const renderSeriesLine = (label, ser) => {
      const h = league.getTeam(ser.highId);
      const l = league.getTeam(ser.lowId);
      const w = league.getTeam(ser.winnerId);
      return `
        <div class="game-row ${ser.highId === league.userTeamId || ser.lowId === league.userTeamId ? 'my-game' : ''}">
          <span class="tag">${label}</span>
          <span class="fw-700">${esc(h.short)} <span class="num text-gold">${ser.highW}:${ser.lowW}</span> ${esc(l.short)}</span>
          <span class="fs-11 text-green fw-700">${esc(w.short)} 승</span>
        </div>
      `;
    };
    const champ = league.getTeam(ps.championId);
    controlCard = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title">🏆 ${league.year} 포스트시즌 결과</div>
          <span class="tag gold">우승: ${esc(champ.short)}</span>
        </div>
        ${renderSeriesLine('와일드카드', ps.wc)}
        ${renderSeriesLine('준플레이오프', ps.semi)}
        ${renderSeriesLine('플레이오프', ps.po)}
        ${renderSeriesLine('한국시리즈', ps.ks)}
        <div class="fs-12 text-sub mt-6">
          한국시리즈 MVP: <strong class="text-gold">${esc(ps.ksMvp?.name || '-')}</strong> (${ps.ksMvp?.pos || ''})
        </div>
        <button class="btn btn-primary w-full mt-10" data-action="begin-offseason">
          시상식 및 스토브리그 돌입 →
        </button>
      </div>
    `;
  } else {
    const curStep = OFFSEASON_PHASES[league.offseasonStep];
    controlCard = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title">🔥 스토브리그 진행 중</div>
          <span class="tag gold">${league.offseasonStep + 1} / ${OFFSEASON_PHASES.length}단계</span>
        </div>
        <div class="stepper">
          ${OFFSEASON_PHASES.map((st, idx) => `<div class="step-seg ${idx < league.offseasonStep ? 'done' : idx === league.offseasonStep ? 'now' : ''}"></div>`).join('')}
        </div>
        <div class="fs-12 mb-6">현재 단계: <strong class="text-gold">${esc(curStep?.label || '')}</strong></div>
        <div class="row">
          <button class="btn btn-primary w-full" data-action="go-tab" data-tab="front" data-sub="offseason">
            스토브리그 업무 처리하러 가기 →
          </button>
        </div>
      </div>
    `;
  }

  // My team's latest game linescore
  const myGame = (league.lastDayGames || []).find(
    (g) => g.homeId === league.userTeamId || g.awayId === league.userTeamId
  );
  let latestGameHtml = '';
  if (myGame) {
    const away = league.getTeam(myGame.awayId);
    const home = league.getTeam(myGame.homeId);
    const maxInn = Math.max(9, myGame.awayInnings.length, myGame.homeInnings.length);
    const innHeaders = Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('');
    const awayCells = Array.from({ length: maxInn }, (_, i) => `<td>${myGame.awayInnings[i] ?? '-'}</td>`).join('');
    const homeCells = Array.from({ length: maxInn }, (_, i) => `<td>${myGame.homeInnings[i] ?? '-'}</td>`).join('');
    const hrList = myGame.homers?.length
      ? `<div class="fs-11 text-sub mt-6">홈런: ${myGame.homers.map((h) => `${esc(h.name)}(${league.getTeam(h.teamId)?.short})`).join(', ')}</div>`
      : '';
    latestGameHtml = `
      <div class="card">
        <div class="card-head">
          <div class="card-title">최근 경기 박스스코어</div>
          <span class="card-sub">${esc(myGame.dateLabel || '')} · 선발 ${esc(myGame.awayStarter)} vs ${esc(myGame.homeStarter)}</span>
        </div>
        <div class="table-wrap">
          <table class="linescore">
            <thead><tr><th class="left">팀</th>${innHeaders}<th>R</th><th>H</th></tr></thead>
            <tbody>
              <tr><td class="team-col">${esc(away.short)}</td>${awayCells}<td class="total-col">${myGame.awayScore}</td><td>${myGame.awayHits}</td></tr>
              <tr><td class="team-col">${esc(home.short)}</td>${homeCells}<td class="total-col">${myGame.homeScore}</td><td>${myGame.homeHits}</td></tr>
            </tbody>
          </table>
        </div>
        ${hrList}
      </div>
    `;
  }

  // Recent 10 dots
  const recentDots = (userSt?.recent || []).map((r) => {
    const cls = r === 'W' ? 'green' : r === 'L' ? 'red' : '';
    return `<span class="tag ${cls}">${r === 'W' ? '승' : r === 'L' ? '패' : '무'}</span>`;
  }).join(' ');

  return `
    ${controlCard}

    <div class="card">
      <div class="card-head">
        <div class="row">
          ${renderTeamBadge(userTeam)}
          <div>
            <div class="fw-700">${esc(userTeam.fullName)} · ${userSt?.rank || '-'}위</div>
            <div class="fs-11 text-sub num">${userSt.w}승 ${userSt.l}패 ${userSt.d}무 (승률 ${userSt.pct.toFixed(3)} · 승차 ${userSt.gb.toFixed(1)})</div>
          </div>
        </div>
        <span class="tag ${elapsedYears >= 100 ? 'gold' : 'blue'}">${elapsedYears}년차</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">구단주 신뢰</div>
          <div class="kpi-val num ${league.gm.trust >= 70 ? 'green' : league.gm.trust <= 30 ? 'red' : ''}">${league.gm.trust}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">단장 명성</div>
          <div class="kpi-val num gold">${league.gm.reputation}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">통산 우승</div>
          <div class="kpi-val num">${league.gm.championships}회</div>
        </div>
      </div>

      <div class="mt-10">
        <div class="row-between fs-11 mb-6">
          <span class="text-sub">연봉 총액 / 구단 예산</span>
          <span class="num fw-700 ${payroll > userTeam.budget ? 'text-red' : ''}">${fmtMoney(payroll)} / ${fmtMoney(userTeam.budget)} (${payrollPct}%)</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${payroll > userTeam.budget ? 'red' : payrollPct > 85 ? 'gold' : 'green'}" style="width:${payrollPct}%"></div>
        </div>
      </div>

      <div class="row-between mt-10 fs-12">
        <span class="text-sub">현장 감독: ${mgr ? `<strong class="link-name clickable" style="color:var(--text-main)" data-action="open-manager" data-id="${mgr.id}">${esc(mgr.name)} (${esc(mgr.styleName)})</strong>` : '<strong style="color:var(--text-main)">공석!</strong>'}</span>
        <button class="btn btn-secondary btn-xs" data-action="go-tab" data-tab="front" data-sub="manager">감독실</button>
      </div>

      ${recentDots ? `<div class="mt-10 fs-11 text-sub">최근 10경기: ${recentDots}</div>` : ''}
    </div>

    ${latestGameHtml}

    <div class="card">
      <div class="card-head">
        <div class="card-title">📰 구단 & 리그 소식</div>
        <span class="card-sub">최신 순</span>
      </div>
      ${(() => {
        const linkNews = buildNewsPlayerLinker(league);
        return league.news.slice(0, 12).map((n) => `
          <div class="news-item ${n.type}">
            <div class="news-meta">${n.year}년 · ${n.phase === 'REGULAR' ? `${n.day}일차` : n.phase === 'POSTSEASON' ? '가을야구' : '스토브리그'}</div>
            <div>${linkNews(n.text)}</div>
          </div>
        `).join('') || '<div class="fs-12 text-dim">아직 등록된 소식이 없습니다.</div>';
      })()}
    </div>
  `;
}
