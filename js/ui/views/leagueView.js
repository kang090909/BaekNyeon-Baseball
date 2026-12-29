import { isPitcher, calcBattingMetrics, calcPitchingMetrics, getPitcherVeloRpm } from '../../engine/player.js';
import { esc, fmtAvg, fmtEra, fmtWar, fmtShortPlayerName, renderTeamBadge, renderTeamLogo, renderBaseballField, renderPosPill, renderPotential, renderPosBreakdownHtml, sortPositionAwardsForDisplay } from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

export function renderLeagueView(league, uiState) {
  const rawSub = uiState.leagueSub || 'leaderboard';
  const sub = rawSub === 'standings' ? 'leaderboard' : rawSub;

  const tabs = `
    <div class="seg-tabs">
      <button class="seg-btn ${sub === 'leaderboard' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="leaderboard">리더보드</button>
      <button class="seg-btn ${sub === 'awards' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="awards">시상</button>
      <button class="seg-btn ${sub === 'prospects' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="prospects">유망주</button>
      <button class="seg-btn ${sub === 'batters' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="batters">타자</button>
      <button class="seg-btn ${sub === 'pitchers' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="pitchers">투수</button>
    </div>
  `;

  // --- 리더보드 & 시즌기록 (순위표 + 챔피언 / 하단 통합 박스: 좌 로테이션·불펜·마무리 + 우 라인업 / 필드베스트 / 12 포토 리더) ---
  if (sub === 'leaderboard') {
    const years = [league.year, ...(league.leagueHistory || []).map((h) => h.year)]
      .filter((v, i, a) => a.indexOf(v) === i);
    const selectedYr = Number(uiState.lbYear || league.year);
    const snap = league.getSeasonLeaderboardSnapshot(selectedYr);
    const selTeamId = uiState.lbTeamId || league.userTeamId;
    const selTeam = league.getTeam(selTeamId) || league.teams[0];
    const teamLineup = snap.teamLineups?.[selTeamId] || { batters: [], rotation: [], bullpen: [], closer: null };
    const champTeam = snap.championId ? league.getTeam(snap.championId) : null;
    const runnerTeam = snap.runnerUpId ? league.getTeam(snap.runnerUpId) : null;

    const fieldSlots = {};
    for (const [pos, obj] of Object.entries(snap.fieldWinners || {})) {
      if (obj) {
        let statMeta = obj.statLine || '';
        if (!statMeta && obj.id) {
          const pRef = league.getPlayer(obj.id);
          if (pRef) {
            if (isPitcher(pRef.pos)) {
              const pm = calcPitchingMetrics(pRef.stats, pRef);
              statMeta = `${pm.era.toFixed(2)} ${pRef.stats.w || 0}승`;
            } else {
              const bm = calcBattingMetrics(pRef.stats, pRef);
              statMeta = `${fmtAvg(bm.avg)} ${pRef.stats.hr || 0}HR`;
            }
          }
        }
        fieldSlots[pos] = {
          id: obj.id,
          name: fmtShortPlayerName(obj.id ? (league.getPlayer(obj.id) || obj) : obj),
          team: obj.teamId ? league.getTeam(obj.teamId) : null,
          meta: statMeta || obj.teamShort
        };
      }
    }

    return `
      ${tabs}
      <div class="card gold-border" style="padding:9px 11px">
        <div class="row-between">
          <div class="row" style="gap:8px">
            <select class="chip active" data-action="change-ui" data-key="lbYear">
              ${years.map((y) => `<option value="${y}" ${y === snap.year ? 'selected' : ''}>${y} 시즌</option>`).join('')}
            </select>
            <strong class="fs-12">리더보드 & 시즌기록</strong>
          </div>
          <span class="tag ${snap.isLive ? 'blue' : 'gold'}">${snap.isLive ? '진행 중' : '종료'}</span>
        </div>
      </div>

      <!-- 상단 2열: 슬림 순위표 + 시즌 챔피언 -->
      <div class="lb-top-split">
        <div class="card" style="padding:6px;margin-bottom:0">
          <div class="fs-11 text-sub fw-700 mb-6" style="padding:0 2px">순위표</div>
          <div class="table-wrap">
            <table class="stat-table" style="font-size:10px">
              <thead><tr><th class="left">#</th><th class="left">팀</th><th>승</th><th>패</th><th>승률</th></tr></thead>
              <tbody>
                ${(snap.standings || []).map((st) => `
                  <tr class="clickable ${st.id === selTeamId ? 'highlight-user' : ''}" data-action="set-ui" data-key="lbTeamId" data-val="${st.id}">
                    <td class="left fw-700" style="padding:4px 2px">${st.rank}</td>
                    <td class="left fw-700" style="padding:4px 2px"><div class="row" style="gap:4px">${renderTeamLogo(league.getTeam(st.id), 15)}<span>${esc(st.short)}</span></div></td>
                    <td style="padding:4px 2px">${st.w}</td><td style="padding:4px 2px">${st.l}</td>
                    <td style="padding:4px 2px">${Number(st.pct).toFixed(3)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="lb-champ-box">
          <div>
            <div class="fs-11 text-gold fw-700">${snap.year}시즌 챔피언</div>
            <div class="mt-10">
              ${champTeam ? `
                <div class="clickable" data-action="open-club" data-id="${champTeam.id}" style="display:flex;flex-direction:column;align-items:center;gap:6px">
                  ${renderTeamBadge(champTeam)}
                  <strong class="text-gold link-name" style="font-size:14px">${esc(champTeam.fullName)}</strong>
                </div>
              ` : '<div class="fw-700 text-dim" style="font-size:24px;padding:16px 0">TBD</div>'}
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:8px;margin-top:8px">
            <div class="fs-11 text-dim">준우승</div>
            <div class="fs-12 fw-700 mt-6">${runnerTeam ? `<span class="link-name" data-action="open-club" data-id="${runnerTeam.id}">${esc(runnerTeam.fullName)}</span>` : 'TBD'}</div>
          </div>
        </div>
      </div>

      <!-- 구단 순위 아래 통합 박스: 좌 1~5선발·불펜(7)·마무리(1) / 우 타자 라인업(1~9) -->
      <div class="card" style="padding:8px">
        <div class="row-between mb-6">
          <div class="row" style="gap:6px">
            ${renderTeamBadge(selTeam, true)}
            <span class="fs-12 fw-700 text-gold link-name" data-action="open-club" data-id="${selTeam.id}">${esc(selTeam.fullName)}</span>
            <span class="fs-11 text-dim">${snap.year} 로스터</span>
          </div>
          <div class="row" style="gap:4px">
            <select class="chip" style="padding:2px 6px;font-size:10px" data-action="change-ui" data-key="lbTeamId">
              ${league.teams.map((t) => `<option value="${t.id}" ${t.id === selTeamId ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="lb-team-dual">
          <!-- 왼쪽: 1~5선발 / 불펜 7명 / 마무리 1명 -->
          <div style="min-width:0">
            <div class="fs-11 fw-700 text-blue mb-6">⚾ 선발 · 불펜 · 마무리</div>
            <table class="stat-table" style="font-size:10px">
              <tbody>
                ${(teamLineup.rotation || []).slice(0, 5).map((sp, i) => `
                  <tr class="clickable" data-action="open-player" data-id="${sp.id}">
                    <td class="left text-blue fw-700" style="padding:3px 2px">${i + 1}SP</td>
                    <td class="left fw-700" style="padding:3px 2px">${esc(fmtShortPlayerName(league.getPlayer(sp.id) || sp))}</td>
                    <td style="padding:3px 2px">${esc(sp.line)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="3" class="left text-dim">선발 기록 없음</td></tr>'}
                ${(teamLineup.bullpen || []).slice(0, 3).map((rp, i) => `
                  <tr class="clickable" data-action="open-player" data-id="${rp.id}">
                    <td class="left text-sub" style="padding:3px 2px">RP${i + 1}</td>
                    <td class="left fw-700" style="padding:3px 2px">${esc(fmtShortPlayerName(league.getPlayer(rp.id) || rp))}</td>
                    <td style="padding:3px 2px">${esc(rp.line)}</td>
                  </tr>
                `).join('')}
                ${teamLineup.closer ? `
                  <tr class="clickable highlight-user" data-action="open-player" data-id="${teamLineup.closer.id}">
                    <td class="left text-gold fw-700" style="padding:3px 2px">CP</td>
                    <td class="left fw-700 text-gold" style="padding:3px 2px">${esc(fmtShortPlayerName(league.getPlayer(teamLineup.closer.id) || teamLineup.closer))}</td>
                    <td style="padding:3px 2px">${esc(teamLineup.closer.line)}</td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>

          <!-- 오른쪽: 타자 라인업 (1~9) -->
          <div style="min-width:0">
            <div class="fs-11 fw-700 text-gold mb-6">🏏 선발 타자 라인업</div>
            <table class="stat-table" style="font-size:10px">
              <tbody>
                ${(teamLineup.batters || []).map((b, i) => `
                  <tr class="clickable" data-action="open-player" data-id="${b.id}">
                    <td class="left text-dim" style="padding:3px 2px">${i + 1} ${b.pos}</td>
                    <td class="left fw-700" style="padding:3px 2px">${esc(fmtShortPlayerName(league.getPlayer(b.id) || b))}</td>
                    <td style="padding:3px 2px">${esc(b.line)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="3" class="left text-dim">라인업 기록 없음</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 포지션별 베스트 다이아몬드 (포지션명 생략 · 소속팀 로고 + 이름 + 일반 성적!) -->
      <div class="card" style="padding:8px">
        <div class="fs-11 fw-700 text-gold mb-6">${snap.isLive ? '포지션별 현재 1위' : '골든글러브 베스트'}</div>
        ${renderBaseballField(fieldSlots, { compact: true, hidePosLabel: true })}
      </div>

      <!-- 하단 3열: 포토 타이틀 리더보드 (12개 부문) -->
      <div class="card" style="padding:9px">
        <div class="card-title mb-6">👑 ${snap.year} 부문별 리더</div>
        <div class="lb-leader-grid">
          ${(snap.leaderCards || []).map((c) => {
            const pObj = c.id ? (league.getPlayer(c.id) || { id: c.id, name: c.name, age: c.age || 26 }) : null;
            const pTeam = c.teamId ? league.getTeam(c.teamId) : null;
            const runners = Array.isArray(c.runnersUp) ? c.runnersUp.slice(0, 4) : [];
            return `
              <div class="lb-leader-card">
                <div class="lb-leader-head">${esc(c.label)}</div>
                <div class="lb-leader-body ${c.id ? 'clickable' : ''}" ${c.id ? `data-action="open-player" data-id="${c.id}"` : ''}>
                  ${pObj ? renderPlayerPortrait(pObj, pTeam, { size: 36 }) : ''}
                  <div class="lb-leader-info">
                    <div class="lb-leader-name">${esc(fmtShortPlayerName(pObj || c))}</div>
                    <div class="lb-leader-val num">${esc(c.mainVal)}</div>
                    <div class="lb-leader-sub">${esc(c.teamShort)} ${esc(c.subVal)}</div>
                  </div>
                </div>
                ${runners.length ? `
                  <div class="lb-leader-runners">
                    ${runners.map((r) => {
                      const rObj = r.id ? (league.getPlayer(r.id) || r) : r;
                      return `
                        <div class="lb-runner-row ${r.id ? 'clickable' : ''}" ${r.id ? `data-action="open-player" data-id="${r.id}"` : ''}>
                          <span class="lb-runner-name"><span class="text-dim">${esc(r.teamShort || '')}</span> ${esc(fmtShortPlayerName(rObj))}</span>
                          <span class="lb-runner-val num">${esc(r.val || '')}</span>
                        </div>
                      `;
                    }).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // --- 역대 시즌 시상식 전체 보기 (MVP, 신인왕, 사랑의 골든글러브, 플래티넘 글러브, 골든글러브/수비상/실버슬러거, 타이틀 등) ---
  if (sub === 'awards') {
    const reqYr = uiState.leagueAwardYear || uiState.lbYear || null;
    const snap = league.getSeasonAwardsSnapshot(reqYr);
    if (!snap) {
      return `
        ${tabs}
        <div class="card">
          <div class="card-head">
            <div class="card-title">🏅 역대 시상식</div>
          </div>
          <div class="fs-12 text-sub" style="padding:18px 4px;text-align:center">
            아직 완료된 시즌 시상식이 없습니다.<br>
            시즌 종료 후 시상식이 확정되면 모든 수상 내역을 이곳에서 확인할 수 있습니다.
          </div>
        </div>
      `;
    }

    const isMLB = snap.awardStyle === 'MLB';
    const renderMajorRow = (label, entry, isMgr = false, highlightGold = false) => {
      const teamObj = entry?.teamId ? league.getTeam(entry.teamId) : null;
      const teamShort = teamObj?.short || '';
      const playerObj = (!isMgr && entry?.id) ? league.getPlayer(entry.id) : null;
      const displayName = entry?.name ? (isMgr ? entry.name : fmtShortPlayerName(playerObj || entry)) : '-';
      return `
        <div class="row-between fs-12" style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.05);gap:8px">
          <span class="text-sub" style="flex-shrink:0">${esc(label)}</span>
          <div class="row" style="gap:5px;min-width:0;justify-content:flex-end">
            ${teamObj ? renderTeamLogo(teamObj, 15) : ''}
            ${entry?.id && !isMgr
              ? `<b class="link-name ${highlightGold ? 'text-gold' : ''}" data-action="open-player" data-id="${entry.id}">${esc(displayName)}</b>`
              : (isMgr && entry?.name
                ? `<b class="link-name clickable ${highlightGold ? 'text-gold' : ''}" data-action="open-manager" data-id="${entry.id || ''}" data-name="${esc(entry.name)}">${esc(entry.name)}</b>`
                : `<b class="${highlightGold ? 'text-gold' : 'text-dim'}">${esc(displayName)}</b>`)}
            ${teamShort && !isMgr ? `<span class="fs-10 text-dim">${esc(teamShort)}</span>` : ''}
            ${entry?.metric ? `<span class="fs-11 text-gold num">${esc(entry.metric)}</span>` : ''}
          </div>
        </div>
      `;
    };

    const posAwards = snap.positionAwards || [];
    const tab2Key = isMLB ? 'SS' : 'DEF';
    const tab1Label = isMLB ? '골드글러브' : '골든글러브';
    const tab2Label = isMLB ? '실버슬러거' : '수비상';
    const activeTabKey = uiState.leagueAwardPosTab === tab2Key ? tab2Key : 'GG';

    const tabAwards = sortPositionAwardsForDisplay(posAwards.filter((pa) => {
      if (pa.category) return pa.category === activeTabKey;
      if (activeTabKey === 'SS') return pa.key?.startsWith('mlb_ss_');
      if (activeTabKey === 'DEF') return pa.key?.startsWith('def_');
      return pa.key?.startsWith('gg_') || pa.key?.startsWith('mlb_gg_');
    }));

    const fieldSlots = {};
    for (const pa of tabAwards) {
      const slotPos = pa.fieldSlot || ((pa.pos === 'SP' || pa.pos === 'P') ? 'P' : pa.pos);
      if (!slotPos || slotPos === 'RP' || slotPos === 'UT') continue;
      const cur = pa.selected;
      const pRef = cur?.id ? league.getPlayer(cur.id) : null;
      const tObj = cur?.teamId ? league.getTeam(cur.teamId) : null;
      fieldSlots[slotPos] = {
        id: cur?.id || null,
        posLabel: pa.pos === 'OF' ? '외야수' : undefined,
        name: cur ? fmtShortPlayerName(pRef || cur) : '-',
        team: tObj,
        meta: cur ? (tObj?.short || cur.metric || '') : '',
        actionAttrs: cur?.id ? `data-action="open-player" data-id="${cur.id}"` : ''
      };
    }

    return `
      ${tabs}
      <div class="card gold-border" style="padding:9px 11px">
        <div class="row-between">
          <div class="row" style="gap:8px">
            <select class="chip active" data-action="change-ui" data-key="leagueAwardYear">
              ${snap.availYears.map((y) => `<option value="${y}" ${y === snap.year ? 'selected' : ''}>${y} 시즌</option>`).join('')}
            </select>
            <strong class="fs-12">시즌 시상식</strong>
          </div>
          <span class="tag gold">${isMLB ? 'MLB 시상' : 'KBO 시상'}</span>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-title">🏅 ${snap.year} 주요 개인상</div>
        </div>
        ${renderMajorRow('정규시즌 MVP', snap.mvp, false, true)}
        ${renderMajorRow('신인왕', snap.roy)}
        ${snap.mip ? renderMajorRow('올해의 기량발전상', snap.mip) : ''}
        ${snap.comeback ? renderMajorRow('올해의 재기상', snap.comeback) : ''}
        ${renderMajorRow('올해의 감독상', snap.managerAward, true)}
        ${renderMajorRow('사랑의 골든글러브', snap.loveGG)}
        ${renderMajorRow('페어플레이상', snap.fairPlay)}
        ${(isMLB || snap.choiDongWon) ? renderMajorRow('최동원상', snap.choiDongWon) : ''}
        ${(isMLB || snap.jangHyoJo) ? renderMajorRow('장효조상', snap.jangHyoJo) : ''}
        ${(isMLB || snap.reliever) ? renderMajorRow('올해의 구원투수상', snap.reliever) : ''}
        ${(isMLB || snap.platinum) ? renderMajorRow('플래티넘 글러브', snap.platinum) : ''}
        ${renderMajorRow('포스트시즌 MVP', snap.psMvp, false, true)}
        ${renderMajorRow('한국시리즈 MVP', snap.ksMvp, false, true)}
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-title">🥇 ${snap.year} 포지션별 시상</div>
        </div>
        <div class="seg-tabs" style="margin-bottom:8px">
          <button class="seg-btn ${activeTabKey === 'GG' ? 'active' : ''}" data-action="set-ui" data-key="leagueAwardPosTab" data-val="GG">${tab1Label}</button>
          <button class="seg-btn ${activeTabKey === tab2Key ? 'active' : ''}" data-action="set-ui" data-key="leagueAwardPosTab" data-val="${tab2Key}">${tab2Label}</button>
        </div>

        ${renderBaseballField(fieldSlots, { compact: true })}

        <div class="award-grid-2 mt-10">
          ${tabAwards.map((pa) => {
            const cur = pa.selected;
            const pRef = cur?.id ? league.getPlayer(cur.id) : null;
            const tObj = cur?.teamId ? league.getTeam(cur.teamId) : null;
            const posTitle = pa.shortLabel || pa.type.replace(/ 골든글러브| 골드글러브| 실버슬러거| 수비상/g, '');
            return `
              <div class="award-mini-card clickable" style="flex-direction:column;align-items:stretch;gap:3px" ${cur?.id ? `data-action="open-player" data-id="${cur.id}"` : ''}>
                <div class="row-between" style="gap:4px">
                  <span class="fs-10 text-sub" style="white-space:nowrap">${esc(posTitle)}</span>
                  ${tObj ? `<span class="fs-10 text-dim" style="white-space:nowrap">${esc(tObj.short)}</span>` : ''}
                </div>
                <div class="fs-12 fw-700 row" style="gap:4px;min-width:0;white-space:nowrap;overflow:hidden">
                  ${tObj ? renderTeamLogo(tObj, 14) : ''}
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(cur ? fmtShortPlayerName(pRef || cur) : '-')}</span>
                </div>
                ${cur?.posBreakdown ? `<div class="fs-10 text-blue" style="line-height:1.3">${renderPosBreakdownHtml(cur.posBreakdown)}</div>` : ''}
                ${cur?.metric ? `<div class="fs-10 text-gold num" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cur.metric)}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // --- 유망주 TOP 15 (전체 유망주 / 구단별 유망주) ---
  if (sub === 'prospects') {
    const scope = uiState.prospectScope || 'ALL';
    const list = league.getTopProspects(scope, 15);
    return `
      ${tabs}
      <div class="card gold-border" style="padding:9px 11px">
        <div class="row-between">
          <div class="card-title text-gold">🌱 ${scope === 'ALL' ? '리그 전체' : esc(league.getTeam(scope)?.fullName || '')} 유망주 TOP 15</div>
          <select class="chip active" data-action="change-ui" data-key="prospectScope">
            <option value="ALL" ${scope === 'ALL' ? 'selected' : ''}>전체 유망주</option>
            ${league.teams.map((t) => `<option value="${t.id}" ${scope === t.id ? 'selected' : ''}>${esc(t.short)}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="card" style="padding:8px">
        <div class="table-wrap">
          <table class="stat-table">
            <thead>
              <tr><th class="left">#</th><th class="left">선수</th><th>구단</th><th>나이</th><th>오버롤</th><th>잠재력</th><th class="left">입단</th></tr>
            </thead>
            <tbody>
              ${list.map((row, idx) => {
                const p = row.player;
                const pTeam = league.getTeam(p.teamId);
                return `
                  <tr class="clickable ${p.teamId === league.userTeamId ? 'highlight-user' : ''}" data-action="open-player" data-id="${p.id}">
                    <td class="left fw-700 ${idx < 3 ? 'text-gold' : 'text-dim'}">${idx + 1}</td>
                    <td class="left">
                      <div class="row" style="gap:6px">
                        ${renderPlayerPortrait(p, pTeam, { size: 32 })}
                        ${renderPosPill(p.pos)}
                        <span class="fw-700 link-name">${esc(p.name)}</span>
                      </div>
                    </td>
                    <td><span class="clickable" data-action="open-club" data-id="${p.teamId}">${renderTeamLogo(pTeam, 20)}</span></td>
                    <td>${p.age}</td>
                    <td class="fw-700">${row.ovr}</td>
                    <td>${renderPotential(p.potentialTier)}</td>
                    <td class="left fs-11 text-sub">${esc(p.entryPath || '-')}</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="7" class="left text-dim">조건에 맞는 유망주가 없습니다.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // --- 타자 기록 (가로 스크롤 + 열 헤더 클릭 정렬!) ---
  if (sub === 'batters') {
    const sort = uiState.batSort || 'war';
    const minPA = Math.max(10, Math.floor((league.currentDay || 1) * 2.4));
    const cols = [
      { key: 'g', lbl: '경기' }, { key: 'pa', lbl: '타석' }, { key: 'h', lbl: '안타' },
      { key: 'd2', lbl: '2루타' }, { key: 'd3', lbl: '3루타' }, { key: 'hr', lbl: '홈런' },
      { key: 'rbi', lbl: '타점' }, { key: 'r', lbl: '득점' }, { key: 'sb', lbl: '도루' },
      { key: 'bb', lbl: '볼넷' }, { key: 'so', lbl: '삼진' }, { key: 'avg', lbl: '타율' },
      { key: 'ops', lbl: 'OPS' }, { key: 'wrcPlus', lbl: 'wRC+' }, { key: 'dWar', lbl: 'dWAR' },
      { key: 'war', lbl: 'WAR' }
    ];
    const getVal = (row, k) => {
      if (k === 'avg') return row.m.avg;
      if (k === 'ops') return row.m.ops;
      if (k === 'wrcPlus') return row.m.wrcPlus;
      return row.p.stats[k] || 0;
    };
    const batters = league.players
      .filter((p) => p.teamId && !isPitcher(p.pos) && p.stats.pa >= (['avg', 'ops', 'wrcPlus'].includes(sort) ? minPA : 1))
      .map((p) => ({ p, m: calcBattingMetrics(p.stats, p) }))
      .sort((a, b) => getVal(b, sort) - getVal(a, sort))
      .slice(0, 40);

    const fmtCell = (row, k) => {
      if (k === 'avg') return fmtAvg(row.m.avg);
      if (k === 'ops') return row.m.ops.toFixed(3);
      if (k === 'wrcPlus') return row.m.wrcPlus;
      if (k === 'war' || k === 'dWar') return fmtWar(row.p.stats[k]);
      return row.p.stats[k] || 0;
    };

    return `
      ${tabs}
      <div class="card" style="padding:8px">
        <div class="row-between" style="padding:2px 4px 6px">
          <span class="fs-12 fw-700">⚾ 타자 기록</span>
        </div>
        <div class="table-wrap">
          <table class="stat-table top100-table">
            <thead>
              <tr>
                <th class="left">#</th><th class="left top100-name-td">선수</th><th>팀</th>
                ${cols.map((c) => `<th class="sortable-th ${sort === c.key ? 'active' : ''}" data-action="set-ui" data-key="batSort" data-val="${c.key}">${c.lbl}${sort === c.key ? ' ▼' : ''}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${batters.map((row, idx) => `
                <tr class="clickable ${row.p.teamId === league.userTeamId ? 'highlight-user' : ''}" data-action="open-player" data-id="${row.p.id}">
                  <td class="left text-dim">${idx + 1}</td>
                  <td class="left fw-700 link-name top100-name-td">${esc(fmtShortPlayerName(row.p))} <span class="fs-11 text-dim">${row.p.pos}</span></td>
                  <td>${renderTeamLogo(league.getTeam(row.p.teamId), 20)}</td>
                  ${cols.map((c) => `<td class="${sort === c.key ? 'text-gold fw-700' : ''}">${fmtCell(row, c.key)}</td>`).join('')}
                </tr>
              `).join('') || `<tr><td colspan="${cols.length + 3}" class="left text-dim">시즌 진행 후 기록이 집계됩니다.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // --- 투수 기록 (경기 선발 승 패 이닝 탈삼진 ERA WHIP 세이브 홀드 QS 구속 WAR 순!) ---
  if (sub === 'pitchers') {
    const sort = uiState.pitSort || 'war';
    const minOuts = Math.max(9, Math.floor((league.currentDay || 1) * 2.5));
    const lowerBetter = sort === 'era' || sort === 'whip';
    const cols = [
      { key: 'pg', lbl: '경기' }, { key: 'gs', lbl: '선발' }, { key: 'w', lbl: '승' },
      { key: 'l', lbl: '패' }, { key: 'outs', lbl: '이닝' }, { key: 'pso', lbl: '탈삼진' },
      { key: 'era', lbl: 'ERA' }, { key: 'whip', lbl: 'WHIP' },
      { key: 'sv', lbl: '세이브' }, { key: 'hld', lbl: '홀드' },
      { key: 'qs', lbl: 'QS' }, { key: 'velo', lbl: '구속' }, { key: 'war', lbl: 'WAR' }
    ];
    const getVal = (row, k) => {
      if (k === 'era') return row.m.era;
      if (k === 'whip') return row.m.whip;
      if (k === 'velo') return row.v?.avgVelo || 0;
      return row.p.stats[k] || 0;
    };
    const pitchers = league.players
      .filter((p) => p.teamId && isPitcher(p.pos) && p.stats.outs >= (lowerBetter ? minOuts : 3))
      .map((p) => ({ p, m: calcPitchingMetrics(p.stats, p), v: getPitcherVeloRpm(p) }))
      .sort((a, b) => lowerBetter ? getVal(a, sort) - getVal(b, sort) : getVal(b, sort) - getVal(a, sort))
      .slice(0, 40);

    const fmtCell = (row, k) => {
      if (k === 'outs') return row.m.ipStr;
      if (k === 'era') return fmtEra(row.m.era);
      if (k === 'whip') return Number(row.m.whip || 0).toFixed(2);
      if (k === 'velo') return row.v ? row.v.avgVelo : '-';
      if (k === 'war') return fmtWar(row.p.stats.war);
      return row.p.stats[k] || 0;
    };

    return `
      ${tabs}
      <div class="card" style="padding:8px">
        <div class="row-between" style="padding:2px 4px 6px">
          <span class="fs-12 fw-700">🔥 투수 기록</span>
        </div>
        <div class="table-wrap">
          <table class="stat-table top100-table">
            <thead>
              <tr>
                <th class="left">#</th><th class="left top100-name-td">선수</th><th>팀</th>
                ${cols.map((c) => {
                  const active = sort === c.key;
                  const arrow = active ? ((c.key === 'era' || c.key === 'whip') ? ' ▲' : ' ▼') : '';
                  return `<th class="sortable-th ${active ? 'active' : ''}" data-action="set-ui" data-key="pitSort" data-val="${c.key}">${c.lbl}${arrow}</th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${pitchers.map((row, idx) => `
                <tr class="clickable ${row.p.teamId === league.userTeamId ? 'highlight-user' : ''}" data-action="open-player" data-id="${row.p.id}">
                  <td class="left text-dim">${idx + 1}</td>
                  <td class="left fw-700 link-name top100-name-td">${esc(fmtShortPlayerName(row.p))} <span class="fs-11 text-dim">${row.p.pos}</span></td>
                  <td>${renderTeamLogo(league.getTeam(row.p.teamId), 20)}</td>
                  ${cols.map((c) => `<td class="${sort === c.key ? 'text-gold fw-700' : ''}">${fmtCell(row, c.key)}</td>`).join('')}
                </tr>
              `).join('') || `<tr><td colspan="${cols.length + 3}" class="left text-dim">시즌 진행 후 기록이 집계됩니다.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  return renderLeagueView(league, { ...uiState, leagueSub: 'leaderboard' });
}
