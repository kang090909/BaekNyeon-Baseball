import { ALL_STAR_DIVISIONS } from '../../data/constants.js';
import { isPitcher, calcBattingMetrics, calcPitchingMetrics, getPitcherVeloRpm } from '../../engine/player.js';
import { esc, fmtAvg, fmtEra, fmtWar, fmtShortPlayerName, renderTeamBadge, renderTeamLogo, renderBaseballField, renderPosPill, renderPotential } from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

export function renderLeagueView(league, uiState) {
  const rawSub = uiState.leagueSub || 'leaderboard';
  const sub = rawSub === 'standings' ? 'leaderboard' : rawSub;

  const tabs = `
    <div class="seg-tabs">
      <button class="seg-btn ${sub === 'leaderboard' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="leaderboard">리더보드</button>
      <button class="seg-btn ${sub === 'awards' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="awards">시상</button>
      <button class="seg-btn ${sub === 'allstar' ? 'active' : ''}" data-action="set-ui" data-key="leagueSub" data-val="allstar">올스타</button>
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
            <button class="btn btn-secondary btn-xs" style="padding:2px 6px;font-size:10px" data-action="open-club" data-id="${selTeam.id}">역대기록</button>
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
            return `
              <div class="lb-leader-card" ${c.id ? `data-action="open-player" data-id="${c.id}"` : ''}>
                <div class="lb-leader-head">${esc(c.label)}</div>
                <div class="lb-leader-body">
                  ${pObj ? renderPlayerPortrait(pObj, pTeam, { size: 36 }) : ''}
                  <div class="lb-leader-info">
                    <div class="lb-leader-name">${esc(fmtShortPlayerName(pObj || c))}</div>
                    <div class="lb-leader-val num">${esc(c.mainVal)}</div>
                    <div class="lb-leader-sub">${esc(c.teamShort)} ${esc(c.subVal)}</div>
                  </div>
                </div>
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

    const tabAwards = posAwards.filter((pa) => {
      if (pa.category) return pa.category === activeTabKey;
      if (activeTabKey === 'SS') return pa.key?.startsWith('mlb_ss_');
      if (activeTabKey === 'DEF') return pa.key?.startsWith('def_');
      return pa.key?.startsWith('gg_') || pa.key?.startsWith('mlb_gg_');
    });

    const fieldSlots = {};
    for (const pa of tabAwards) {
      const slotPos = pa.fieldSlot || ((pa.pos === 'SP' || pa.pos === 'P') ? 'P' : pa.pos);
      if (!slotPos || slotPos === 'RP') continue;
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

    const titleRows = [
      { key: 'avg', label: '타율왕' },
      { key: 'hr', label: '홈런왕' },
      { key: 'rbi', label: '타점왕' },
      { key: 'w', label: '다승왕' },
      { key: 'era', label: '평균자책점' },
      { key: 'so', label: '탈삼진왕' },
      { key: 'sv', label: '세이브왕' }
    ].filter((r) => snap.titles?.[r.key]);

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
              <div class="award-mini-card clickable" ${cur?.id ? `data-action="open-player" data-id="${cur.id}"` : ''}>
                <div style="min-width:0">
                  <div class="fs-11 text-sub">${esc(posTitle)}</div>
                  <div class="fs-12 fw-700 row" style="gap:4px">
                    ${tObj ? renderTeamLogo(tObj, 14) : ''}
                    <span>${esc(cur ? fmtShortPlayerName(pRef || cur) : '-')}</span>
                    ${tObj ? `<span class="fs-10 text-dim">${esc(tObj.short)}</span>` : ''}
                  </div>
                </div>
                <span class="fs-11 text-gold num">${esc(cur?.metric || '')}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      ${titleRows.length ? `
        <div class="card">
          <div class="card-head">
            <div class="card-title">👑 ${snap.year} 부문별 타이틀</div>
          </div>
          <div class="award-grid-2">
            ${titleRows.map((r) => {
              const t = snap.titles[r.key];
              const pRef = t?.id ? league.getPlayer(t.id) : null;
              const tObj = t?.teamId ? league.getTeam(t.teamId) : null;
              return `
                <div class="award-mini-card clickable" ${t?.id ? `data-action="open-player" data-id="${t.id}"` : ''}>
                  <div style="min-width:0">
                    <div class="fs-11 text-sub">${esc(r.label)}</div>
                    <div class="fs-12 fw-700 row" style="gap:4px">
                      ${tObj ? renderTeamLogo(tObj, 14) : ''}
                      <span>${esc(t ? fmtShortPlayerName(pRef || t) : '-')}</span>
                    </div>
                  </div>
                  <span class="fs-11 text-gold num">${esc(t?.val || '')}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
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

    return `${tabs}${summaryCard}${subSeg}${detailHtml}`;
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

  // --- 투수 기록 (요청 순서: 경기 선발 승 패 이닝 홀드 세이브 탈삼진 ERA 순!) ---
  if (sub === 'pitchers') {
    const sort = uiState.pitSort || 'war';
    const minOuts = Math.max(9, Math.floor((league.currentDay || 1) * 2.5));
    const cols = [
      { key: 'pg', lbl: '경기' }, { key: 'gs', lbl: '선발' }, { key: 'w', lbl: '승' },
      { key: 'l', lbl: '패' }, { key: 'outs', lbl: '이닝' }, { key: 'hld', lbl: '홀드' },
      { key: 'sv', lbl: '세이브' }, { key: 'pso', lbl: '탈삼진' }, { key: 'era', lbl: 'ERA' },
      { key: 'qs', lbl: 'QS' }, { key: 'velo', lbl: '구속' }, { key: 'war', lbl: 'WAR' }
    ];
    const getVal = (row, k) => {
      if (k === 'era') return row.m.era;
      if (k === 'velo') return row.v?.avgVelo || 0;
      return row.p.stats[k] || 0;
    };
    const pitchers = league.players
      .filter((p) => p.teamId && isPitcher(p.pos) && p.stats.outs >= (sort === 'era' ? minOuts : 3))
      .map((p) => ({ p, m: calcPitchingMetrics(p.stats, p), v: getPitcherVeloRpm(p) }))
      .sort((a, b) => sort === 'era' ? getVal(a, sort) - getVal(b, sort) : getVal(b, sort) - getVal(a, sort))
      .slice(0, 40);

    const fmtCell = (row, k) => {
      if (k === 'outs') return row.m.ipStr;
      if (k === 'era') return fmtEra(row.m.era);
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
                  const arrow = active ? (c.key === 'era' ? ' ▲' : ' ▼') : '';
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
