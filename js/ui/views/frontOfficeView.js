import {
  OFFSEASON_PHASES,
  FOREIGN_LIMIT,
  ASIA_QUARTER_LIMIT,
  PLAYER_VALUES
} from '../../data/constants.js';
import { calcOVR, isPitcher, evaluateTradeValue, calcBattingMetrics, calcPitchingMetrics } from '../../engine/player.js';
import { buildManagerDepthChart } from '../../engine/manager.js';
import { isLarryBirdEligible, isSecondDraftAutoProtected, TRADE_PICK_VALUE } from '../../engine/offseason.js';
import {
  esc,
  fmtMoney,
  fmtMoneyExact,
  fmtAvg,
  fmtEra,
  fmtWar,
  renderPosBreakdownHtml,
  sortPositionAwardsForDisplay,
  renderPotential,
  renderPosPill,
  renderCaptainCheck,
  renderTeamBadge,
  renderTeamLogo,
  renderAttrBar,
  renderBaseballField
} from '../helpers.js';
import { renderPlayerPortrait } from '../portrait.js';

export function renderFrontOfficeView(league, uiState, simRuntime = { mode: 'IDLE' }) {
  const defaultSub = league.phase === 'OFFSEASON' ? 'offseason' : 'foreign';
  const sub = uiState.frontSub || defaultSub;

  const pendingActionCount =
    (league.pendingTrades || []).filter((n) => ['ACCEPTED', 'COUNTER'].includes(n.status)).length +
    (league.incomingTradeOffers || []).filter((o) => o.status === 'OPEN').length;

  const tabs = `
    <div class="seg-tabs">
      ${league.phase === 'OFFSEASON' ? `<button class="seg-btn ${sub === 'offseason' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="offseason">🔥 스토브리그</button>` : ''}
      <button class="seg-btn ${sub === 'foreign' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="foreign">외국인</button>
      <button class="seg-btn ${sub === 'trade' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="trade">트레이드${pendingActionCount ? ` (${pendingActionCount})` : ''}</button>
      <button class="seg-btn ${sub === 'upcomingFA' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="upcomingFA">FA 예정</button>
      <button class="seg-btn ${sub === 'manager' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="manager">감독실</button>
      <button class="seg-btn ${sub === 'finance' ? 'active' : ''}" data-action="set-ui" data-key="frontSub" data-val="finance">재정</button>
    </div>
  `;

  if (sub === 'offseason' && league.phase === 'OFFSEASON') return tabs + renderOffseasonHub(league, uiState, simRuntime);
  if (sub === 'trade') return tabs + renderTradeCenter(league, uiState);
  if (sub === 'upcomingFA') return tabs + renderUpcomingFAView(league, uiState);
  if (sub === 'manager') return tabs + renderManagerOffice(league, false, uiState);
  if (sub === 'finance') return tabs + renderFinanceView(league);
  return tabs + renderForeignScoutView(league);
}

// #5 프런트 'FA 예정' 탭: 이번 시즌 종료 후 FA 예정자 + 작년 FA 포기(재수) 선수 리스트
function renderUpcomingFAView(league, uiState) {
  const scope = uiState.upcomingFaScope || 'ALL';
  const role = uiState.upcomingFaRole || 'ALL';
  const all = league.getUpcomingFACandidates();
  let list = all;
  if (scope === 'MINE') list = list.filter((x) => x.isMyTeam);
  else if (scope === 'OTHER') list = list.filter((x) => !x.isMyTeam);
  else if (scope === 'DEFERRED') list = list.filter((x) => x.wasDeferred);
  if (role === 'B') list = list.filter((x) => !isPitcher(x.player.pos));
  else if (role === 'P') list = list.filter((x) => isPitcher(x.player.pos));

  const deferredCount = all.filter((x) => x.wasDeferred).length;

  return `
    <div class="card gold-border">
      <div class="card-head">
        <div class="card-title">📋 ${league.year} 시즌 후 FA 예정 & 재수 명단</div>
        <span class="tag gold">${all.length}명</span>
      </div>
      <div class="chip-row" style="margin-bottom:6px">
        <button class="chip ${scope === 'ALL' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaScope" data-val="ALL">전체 (${all.length})</button>
        <button class="chip ${scope === 'OTHER' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaScope" data-val="OTHER">타 구단</button>
        <button class="chip ${scope === 'MINE' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaScope" data-val="MINE">우리 구단</button>
        <button class="chip ${scope === 'DEFERRED' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaScope" data-val="DEFERRED">FA 재수 (${deferredCount})</button>
      </div>
      <div class="chip-row" style="margin-bottom:0">
        <button class="chip ${role === 'ALL' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaRole" data-val="ALL">전체</button>
        <button class="chip ${role === 'B' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaRole" data-val="B">타자</button>
        <button class="chip ${role === 'P' ? 'active' : ''}" data-action="set-ui" data-key="upcomingFaRole" data-val="P">투수</button>
      </div>
    </div>

    <div class="card" style="padding:8px">
      ${list.map(({ player: p, ovr, expectedGrade, wasDeferred, isMyTeam }) => {
        const team = league.getTeam(p.teamId);
        const pit = isPitcher(p.pos);
        const statTxt = pit
          ? (() => {
              const m = calcPitchingMetrics(p.stats, p);
              return p.stats.pg > 0 ? `${p.stats.w}승${p.stats.l}패 · ${m.ipStr}이닝 · ERA ${fmtEra(m.era)} · WAR ${fmtWar(p.stats.war)}` : '출장 기록 대기';
            })()
          : (() => {
              const m = calcBattingMetrics(p.stats, p);
              return p.stats.g > 0 ? `타율 ${fmtAvg(m.avg)} · ${p.stats.hr}홈런 · OPS ${m.ops.toFixed(3)} · WAR ${fmtWar(p.stats.war)}` : '출장 기록 대기';
            })();
        return `
          <div class="player-card-row ${isMyTeam ? 'selected' : ''}" data-action="open-player" data-id="${p.id}">
            <div class="row" style="min-width:0;flex:1;gap:6px">
              ${renderPlayerPortrait(p, team, { size: 36 })}
              ${renderPosPill(p.pos)}
              <div style="min-width:0">
                <div class="fw-700 row" style="gap:4px;flex-wrap:wrap">
                  ${renderTeamLogo(team, 15)}
                  <span class="link-name">${esc(p.name)}</span>
                  <span class="fs-11 text-dim">${p.age}세</span>
                  <span class="tag ${expectedGrade === 'A' ? 'gold' : expectedGrade === 'B' ? 'blue' : ''}">예상 ${expectedGrade}</span>
                  ${wasDeferred ? '<span class="tag blue">FA 재수</span>' : ''}
                </div>
                <div class="fs-11 text-sub">${statTxt}</div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div class="fs-12 fw-700 text-gold num">OVR ${ovr}</div>
              <div class="fs-10 text-dim">${fmtMoney(p.salary)}</div>
            </div>
          </div>
        `;
      }).join('') || '<div class="fs-12 text-dim" style="padding:8px">해당 조건의 FA 예정 선수가 없습니다.</div>'}
    </div>
  `;
}

// --- 외국인 (3명) + 아시아 쿼터 (1명) ---
function renderForeignScoutView(league) {
  const myTeamPlayers = league.getTeamPlayers(league.userTeamId);
  const userTeam = league.getTeam(league.userTeamId);
  const myForeigns = myTeamPlayers.filter((p) => p.isForeign);
  const myAsia = myTeamPlayers.filter((p) => p.isAsiaQuarter);
  const allImported = [...myForeigns, ...myAsia];
  const impPit = allImported.filter((p) => isPitcher(p.pos)).length;
  const impBat = allImported.length - impPit;
  const totalImportSlots = FOREIGN_LIMIT + ASIA_QUARTER_LIMIT;
  const foreignPool = (league.foreignPool || []).slice(0, 5);
  const asiaPool = (league.asiaQuarterPool || []).slice(0, 5);
  const remainRefresh = Math.max(0, 2 - (league.foreignRefreshUsed || 0));
  const cooldown = league.phase === 'REGULAR' ? (league.foreignSignCooldownDays || 0) : 0;
  const asiaCooldown = league.phase === 'REGULAR' ? (league.asiaSignCooldownDays || 0) : 0;

  return `
    <div class="card">
      <div class="card-head">
        <div class="card-title">🌎 보유 외국인 (${myForeigns.length}/${FOREIGN_LIMIT}) · 아시아쿼터 (${myAsia.length}/${ASIA_QUARTER_LIMIT})</div>
        <button class="btn btn-secondary btn-xs" ${remainRefresh <= 0 ? 'disabled' : ''} data-action="refresh-foreign-pool">리스트 갱신 (${remainRefresh}/2)</button>
      </div>
      ${cooldown > 0 ? `
        <div class="fs-11 text-red fw-700 mb-6" style="padding:6px 8px;border-radius:8px;background:rgba(235,87,94,0.12);border:1px solid rgba(235,87,94,0.3)">
          ⏳ 외국인 방출 쿨다운 중 — 앞으로 ${cooldown}일간 새 외국인 선수를 영입할 수 없습니다.
        </div>
      ` : ''}
      ${asiaCooldown > 0 ? `
        <div class="fs-11 text-red fw-700 mb-6" style="padding:6px 8px;border-radius:8px;background:rgba(235,87,94,0.12);border:1px solid rgba(235,87,94,0.3)">
          ⏳ 아시아 쿼터 방출 쿨다운 중 — 앞으로 ${asiaCooldown}일간 새 아시아 쿼터 선수를 영입할 수 없습니다.
        </div>
      ` : ''}
      ${allImported.map((p) => `
        <div class="player-card-row">
          <div class="row" data-action="open-player" data-id="${p.id}">
            ${renderPlayerPortrait(p, userTeam, { size: 38 })}
            ${renderPosPill(p.pos)}
            <div>
              <div class="fw-700">${esc(p.name)} (${p.age}세)</div>
              <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier, false)} · WAR ${fmtWar(p.stats.war)} · ${fmtMoney(p.salary)}</div>
            </div>
          </div>
          <button class="btn btn-danger btn-xs" data-action="release-player" data-id="${p.id}">방출</button>
        </div>
      `).join('') || '<div class="fs-12 text-dim">보유 중인 외국인/아시아쿼터 선수가 없습니다.</div>'}
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">✈️ 외국인 영입 (${foreignPool.length}/5)</div>
      </div>
      ${foreignPool.map((p) => {
        const candPit = isPitcher(p.pos);
        const roleBlocked = allImported.length >= totalImportSlots - 1 && ((candPit && impBat === 0) || (!candPit && impPit === 0));
        const blocked = myForeigns.length >= FOREIGN_LIMIT || cooldown > 0 || roleBlocked;
        return `
        <div class="player-card-row" style="cursor:default">
          <div class="row clickable" style="min-width:0;flex:1" data-action="open-player" data-id="${p.id}">
            ${renderPlayerPortrait(p, null, { size: 38 })}
            ${renderPosPill(p.pos)}
            <div style="min-width:0">
              <div class="fw-700"><span class="link-name">${esc(p.name)}</span> ${p.wasInKbo ? '<span class="tag gold">KBO 경력</span>' : ''} <span class="fs-11 text-sub">${p.age}세 · ${p.hands}</span></div>
              <div class="fs-11 text-gold">${esc(p.prevLeagueStats || '')}</div>
              <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier, true)} · ${fmtMoney(p.salary)}</div>
            </div>
          </div>
          <button class="btn btn-primary btn-xs" ${blocked ? 'disabled' : ''} data-action="sign-foreign" data-id="${p.id}">영입</button>
        </div>
      `;
      }).join('') || '<div class="fs-12 text-dim">후보 보충 대기 중입니다.</div>'}
    </div>

    <div class="card gold-border">
      <div class="card-head">
        <div class="card-title text-green">🌏 아시아 쿼터 (${asiaPool.length}/5)</div>
      </div>
      ${asiaPool.map((p) => {
        const candPit = isPitcher(p.pos);
        const aqRoleBlocked = allImported.length >= totalImportSlots - 1 && ((candPit && impBat === 0) || (!candPit && impPit === 0));
        const aqBlocked = myAsia.length >= ASIA_QUARTER_LIMIT || asiaCooldown > 0 || aqRoleBlocked;
        return `
        <div class="player-card-row" style="cursor:default">
          <div class="row clickable" style="min-width:0;flex:1" data-action="open-player" data-id="${p.id}">
            ${renderPlayerPortrait(p, null, { size: 38 })}
            ${renderPosPill(p.pos)}
            <div style="min-width:0">
              <div class="fw-700"><span class="link-name">${esc(p.name)}</span> ${p.wasInKbo ? '<span class="tag gold">KBO 경력</span>' : ''} <span class="fs-11 text-dim">${p.age}세</span></div>
              <div class="fs-11 text-gold">${esc(p.prevLeagueStats || '')}</div>
              <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier, true)} · ${fmtMoney(p.salary)}</div>
            </div>
          </div>
          <button class="btn btn-green btn-xs" ${aqBlocked ? 'disabled' : ''} data-action="sign-asia" data-id="${p.id}">계약</button>
        </div>
      `;
      }).join('') || '<div class="fs-12 text-dim">후보 보충 대기 중입니다.</div>'}
    </div>
  `;
}

// --- 원형 관심도 게이지 SVG (FA 영입 카드 우측 상단!) ---
function renderFAInterestCircle(pct) {
  const raw = (typeof pct === 'object' && pct !== null) ? pct.interest : pct;
  const num = Number(raw);
  const val = Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : 0;
  const r = 21;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - val / 100);
  const color = val >= 75 ? '#38c98a' : val >= 48 ? '#eab95b' : '#eb575e';
  return `
    <div class="fa-gauge-wrap" title="선수 계약 관심도">
      <svg viewBox="0 0 52 52" width="52" height="52">
        <circle cx="26" cy="26" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="4.5"/>
        <circle cx="26" cy="26" r="${r}" fill="none" stroke="${color}" stroke-width="4.5"
          stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
          transform="rotate(-90 26 26)"/>
        <text x="26" y="26" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="12" font-weight="800">${val}%</text>
      </svg>
      <div class="fa-gauge-lbl">관심도</div>
    </div>
  `;
}

// --- 스토브리그 9단계 허브 (전용 전체 화면에서도 재사용) ---
export function renderOffseasonHub(league, uiState, simRuntime) {
  const step = league.offseasonStep;
  const phaseInfo = OFFSEASON_PHASES[step];
  const off = league.offseason;
  const adminMode = !!league.settings?.adminMode;

  const header = `
    <div class="card gold-border">
      <div class="row-between mb-6">
        <strong class="text-gold">${league.year} 스토브리그 · ${step + 1}/${OFFSEASON_PHASES.length}</strong>
        <span class="tag gold">${esc(phaseInfo.label)}</span>
      </div>
      <div class="stepper">
        ${OFFSEASON_PHASES.map((_, i) => `<div class="step-seg ${i < step ? 'done' : i === step ? 'now' : ''}"></div>`).join('')}
      </div>
    </div>
  `;

  let body = '';
  let nextBtnLabel = step === OFFSEASON_PHASES.length - 1 ? `${league.year + 1} 시즌 개막하기 →` : `다음 단계 (${OFFSEASON_PHASES[step + 1].label}) →`;
  let disableNext = false;
  let hideNextBtn = false;
  let nextBlockReason = '';

  const inferPosFilter = (key) => {
    if (key === 'manager') return 'MGR';
    if (key === 'choiDongWon' || key === 'def_P' || key === 'mlb_gg_P') return 'P';
    if (key === 'gg_sp' || key === 'gg_SP') return 'SP';
    if (key === 'gg_rp' || key === 'gg_RP' || key === 'reliever') return 'RP';
    if (key === 'jangHyoJo' || key === 'platinum') return 'BAT';
    if (key.startsWith('gg_of') || key.startsWith('gg_OF') || key.startsWith('mlb_ss_OF')) return 'OF';
    const parts = key.split('_');
    const last = parts[parts.length - 1];
    if (['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'SP', 'RP'].includes(last)) return last;
    return 'ALL';
  };

  const renderCaptainCheckCard = (title = '© 팀 캡틴 지정') => {
    league.getTeamDepthChart(league.userTeamId);
    const caps = league.getTeamCaptains(league.userTeamId);
    const capTab = uiState.captainTab === 'P' ? 'P' : 'B';
    const userTeam = league.getTeam(league.userTeamId);
    // #1 1군 국내 선수만 캡틴 지정 가능
    const list = league.getTeamPlayers(league.userTeamId)
      .filter((p) => p.rosterLevel === 1 && !p.isForeign && !p.isAsiaQuarter && (capTab === 'P' ? isPitcher(p.pos) : !isPitcher(p.pos)))
      .sort((a, b) => (calcOVR(b) + (b.age >= 26 ? 5 : 0)) - (calcOVR(a) + (a.age >= 26 ? 5 : 0)));
    const capsComplete = Boolean(caps.batter && caps.pitcher);
    return `
      <div class="card ${capsComplete ? 'gold-border' : ''}" style="${!capsComplete ? 'border-color:rgba(235,87,94,0.5)' : ''}">
        <div class="card-head">
          <div class="card-title">${title}</div>
          <span class="tag ${capsComplete ? 'gold' : 'red'}">
            타자:${esc(caps.batter?.name || '미지정')} · 투수:${esc(caps.pitcher?.name || '미지정')}
          </span>
        </div>
        <div class="chip-row mb-6">
          <button class="chip ${capTab === 'B' ? 'active' : ''}" data-action="set-ui" data-key="captainTab" data-val="B">타자 (${caps.batter ? esc(caps.batter.name) : '미지정'})</button>
          <button class="chip ${capTab === 'P' ? 'active' : ''}" data-action="set-ui" data-key="captainTab" data-val="P">투수 (${caps.pitcher ? esc(caps.pitcher.name) : '미지정'})</button>
        </div>
        <div class="captain-list-scroll">
          ${list.slice(0, 32).map((p) => `
            <div class="row-between" style="padding:5px 4px;border-bottom:1px solid rgba(255,255,255,0.05)">
              <div class="row clickable" style="gap:6px;min-width:0;flex:1" data-action="open-player" data-id="${p.id}">
                ${renderPlayerPortrait(p, userTeam, { size: 28 })}
                ${renderPosPill(p.pos)}
                <span class="fw-700 fs-12">${esc(p.name)}${renderCaptainCheck(p, league, true)}</span>
                <span class="fs-11 text-dim">${p.age}세</span>
              </div>
              <span class="fs-11 text-gold fw-700 num">OVR ${calcOVR(p)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  };

  if (phaseInfo.id === 'AWARDS') {
    const aw = off.awards;
    const sel = aw.selected;
    const isManual = !!league.settings?.manualAwards && !aw.committed;
    const manualHof = !!league.settings?.manualHofRetired;
    const compStatus = league.getAwardCompletionStatus();
    const pendingHofCands = off.pendingHofCandidates || [];
    const hasPotentialHofRetiree = (league.players || []).some((p) => p.age >= 32 && ((p.career?.war || 0) >= 12 || (p.serviceYears || 0) >= 8 || (p.history?.length || 0) >= 8));
    const needHofConfirm = manualHof && off.archivedDone && pendingHofCands.length > 0 && !off.hofSelectionCommitted;
    const needFinalizeForHof = manualHof && isManual && compStatus.complete && !off.archivedDone && hasPotentialHofRetiree;
    if (isManual && !compStatus.complete) {
      disableNext = true;
      nextBlockReason = `미선정 수상 항목이 ${compStatus.total - compStatus.done}개 남아 있습니다. 모든 상의 수상자를 선정해야 다음 단계로 넘어갈 수 있습니다.`;
    } else if (needFinalizeForHof) {
      disableNext = true;
      nextBlockReason = '아래에서 시상식을 확정하고 은퇴 선수 명전·영구결번 심사를 진행해 주세요.';
    } else if (needHofConfirm) {
      disableNext = true;
      nextBlockReason = '명예의 전당 · 영구결번 직접 선정을 확정한 뒤 다음 단계로 넘어가세요.';
    }

    const renderAwardRow = (key, label) => {
      const cur = sel[key];
      const posFilter = inferPosFilter(key);
      const teamTag = cur?.teamId ? league.getTeam(cur.teamId)?.short : '';
      if (isManual) {
        return `
          <div class="player-card-row" style="cursor:default;padding:7px 9px">
            <div style="min-width:0;flex:1">
              <div class="fs-11 text-sub">${esc(label)}</div>
              ${cur
                ? `<div class="fs-12 fw-700">${cur.pos !== 'MGR' ? `<span class="link-name" data-action="open-player" data-id="${cur.id}">${esc(cur.name)}</span>` : `<span class="link-name clickable" data-action="open-manager" data-id="${cur.id || ''}" data-name="${esc(cur.name)}">${esc(cur.name)}</span>`} ${teamTag && cur.pos !== 'MGR' ? `<span class="fs-11 text-dim">${esc(teamTag)}</span>` : ''} <span class="fs-11 text-gold">${esc(cur.metric || '')}</span></div>`
                : `<div class="fs-12"><span class="tag red">미선정</span></div>`}
            </div>
            <button class="btn ${cur ? 'btn-secondary' : 'btn-primary'} btn-xs" data-action="open-award-picker" data-type="major" data-key="${key}" data-label="${esc(label)}" data-pos="${posFilter}">
              ${key === 'manager' ? (cur ? '감독 변경' : '감독 선택') : (cur ? '선수 변경' : '선수 선택')}
            </button>
          </div>
        `;
      }
      return `
        <div class="row-between fs-12 mb-6">
          <span class="text-sub">${label}</span>
          <span>${cur?.id && cur.pos !== 'MGR' ? `<b class="link-name" data-action="open-player" data-id="${cur.id}">${esc(cur.name)}</b>` : cur?.pos === 'MGR' && cur?.name ? `<b class="link-name clickable" data-action="open-manager" data-id="${cur.id || ''}" data-name="${esc(cur.name)}">${esc(cur.name)}</b>` : `<b>${esc(cur?.name || '-')}</b>`} <span class="fs-11 text-dim">${esc(cur?.metric || '')}</span></span>
        </div>
      `;
    };

    const posAwards = aw.positionAwards || [];
    const posAwardTab = uiState.awardPosTab || 'GG';
    const isMLB = aw.awardStyle === 'MLB';
    const tab2Key = isMLB ? 'SS' : 'DEF';
    const tab1Label = isMLB ? '골드글러브' : '골든글러브';
    const tab2Label = isMLB ? '실버슬러거' : '수비상';
    const activeTabKey = posAwardTab === tab2Key ? tab2Key : 'GG';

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
      const posFilter = pa.pos || inferPosFilter(pa.key);
      const tShort = cur?.teamId ? league.getTeam(cur.teamId)?.short : '';
      fieldSlots[slotPos] = {
        id: cur?.id || null,
        posLabel: pa.pos === 'OF' ? '외야수' : undefined,
        name: cur ? cur.name : (isManual ? '선정 +' : '-'),
        meta: cur ? (tShort || cur.metric || '') : '',
        actionAttrs: isManual
          ? `data-action="open-award-picker" data-type="pos" data-key="${pa.key}" data-label="${esc(pa.type)}" data-pos="${posFilter}"`
          : (cur?.id ? `data-action="open-player" data-id="${cur.id}"` : '')
      };
    }

    body = `
      <div class="card ${isManual && !compStatus.complete ? 'gold-border' : ''}">
        <div class="card-head">
          <div class="card-title">🏅 ${league.year} 시상식</div>
          ${isManual
            ? `<span class="tag ${compStatus.complete ? 'green' : 'gold'}">선정 ${compStatus.done}/${compStatus.total}</span>`
            : '<span class="tag">자동 선정</span>'}
        </div>
        ${isManual ? `
          <div class="row-between mb-6" style="gap:6px">
            <span class="fs-11 text-sub">구단 로스터에서 수상자를 선정하세요.</span>
            ${!compStatus.complete ? `<button class="btn btn-secondary btn-xs" data-action="autofill-awards">남은 항목 자동 선정</button>` : '<span class="tag green">전원 선정 완료</span>'}
          </div>
        ` : ''}
        ${renderAwardRow('mvp', '정규시즌 MVP')}
        ${renderAwardRow('roy', '신인왕')}
        ${isMLB ? `
          ${renderAwardRow('jangHyoJo', '장효조상')}
          ${renderAwardRow('choiDongWon', '최동원상')}
          ${renderAwardRow('reliever', '올해의 구원투수상')}
        ` : ''}
        ${aw.allowMip ? renderAwardRow('mip', '올해의 기량발전상') : ''}
        ${aw.allowComeback ? renderAwardRow('comeback', '올해의 재기상') : ''}
        ${renderAwardRow('manager', '올해의 감독상')}
        ${renderAwardRow('loveGG', '사랑의 골든글러브')}
        ${renderAwardRow('fairPlay', '페어플레이상')}
        ${isMLB ? renderAwardRow('platinum', '플래티넘 글러브') : ''}
        <div class="row-between fs-12 mt-6"><span class="text-sub">포스트시즌 MVP</span><b class="text-gold">${aw.psMvp?.id ? `<span class="link-name" data-action="open-player" data-id="${aw.psMvp.id}">${esc(aw.psMvp.name)}</span>` : esc(aw.psMvp?.name || '-')}</b></div>
        <div class="row-between fs-12 mt-6"><span class="text-sub">한국시리즈 MVP</span><b class="text-gold">${aw.ksMvp?.id ? `<span class="link-name" data-action="open-player" data-id="${aw.ksMvp.id}">${esc(aw.ksMvp.name)}</span>` : esc(aw.ksMvp?.name || '-')}</b></div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-title">🥇 포지션별 시상</div>
        </div>
        <div class="seg-tabs" style="margin-bottom:8px">
          <button class="seg-btn ${activeTabKey === 'GG' ? 'active' : ''}" data-action="set-ui" data-key="awardPosTab" data-val="GG">${tab1Label}</button>
          <button class="seg-btn ${activeTabKey === tab2Key ? 'active' : ''}" data-action="set-ui" data-key="awardPosTab" data-val="${tab2Key}">${tab2Label}</button>
        </div>

        ${renderBaseballField(fieldSlots, { compact: true })}

        <div class="award-grid-2 mt-10">
          ${tabAwards.map((pa) => {
            const cur = pa.selected;
            const posFilter = pa.pos || inferPosFilter(pa.key);
            const tShort = cur?.teamId ? league.getTeam(cur.teamId)?.short : '';
            if (isManual) {
              return `
                <div class="award-mini-card clickable" data-action="open-award-picker" data-type="pos" data-key="${pa.key}" data-label="${esc(pa.shortLabel ? `${pa.shortLabel} ${pa.type.replace(/^외야수\s*/, '')}` : pa.type)}" data-pos="${posFilter}">
                  <div style="min-width:0">
                    <div class="fs-11 text-sub">${esc(pa.shortLabel || pa.type.replace(/ 골든글러브| 골드글러브| 실버슬러거| 수비상/g, ''))}</div>
                    ${cur ? `<div class="fs-12 fw-700">${esc(cur.name)} <span class="fs-11 text-dim">${esc(tShort)}</span></div>` : '<span class="tag red">미선정</span>'}
                    ${cur?.posBreakdown ? `<div class="fs-10 text-blue" style="line-height:1.3">${renderPosBreakdownHtml(cur.posBreakdown)}</div>` : ''}
                  </div>
                  <span class="tag ${cur ? '' : 'gold'}">${cur ? '변경' : '선정'}</span>
                </div>
              `;
            }
            return `
              <div class="award-mini-card clickable" style="flex-direction:column;align-items:stretch;gap:3px" ${cur?.id ? `data-action="open-player" data-id="${cur.id}"` : ''}>
                <div class="row-between" style="gap:4px">
                  <span class="fs-10 text-sub" style="white-space:nowrap">${esc(pa.shortLabel || pa.type.replace(/ 골든글러브| 골드글러브| 실버슬러거| 수비상/g, ''))}</span>
                  ${tShort ? `<span class="fs-10 text-dim" style="white-space:nowrap">${esc(tShort)}</span>` : ''}
                </div>
                <div class="fs-12 fw-700" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cur?.name || '-')}</div>
                ${cur?.posBreakdown ? `<div class="fs-10 text-blue" style="line-height:1.3">${renderPosBreakdownHtml(cur.posBreakdown)}</div>` : ''}
                ${cur?.metric ? `<div class="fs-10 text-gold num award-mini-metric">${esc(cur.metric)}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      ${needFinalizeForHof ? `
        <div class="card gold-border">
          <div class="card-title text-gold mb-6">🏛️ 은퇴 선수 명예의 전당 · 영구결번 심사</div>
          <div class="fs-11 text-sub mb-6">시상식 선정을 완료했습니다. 아래 버튼을 눌러 은퇴 선수를 확인하고 명예의 전당·영구결번을 직접 선정하세요.</div>
          <button class="btn btn-primary w-full" data-action="finalize-awards-for-hof">시상식 확정 → 명전·영구결번 심사 열기</button>
        </div>
      ` : ''}

      ${needHofConfirm ? `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🏛️ 명예의 전당 · 영구결번 직접 선정</div>
            <span class="tag gold">은퇴 후보 ${pendingHofCands.length}명</span>
          </div>
          <div class="fs-11 text-sub mb-6">KBO 경력 종료 후 3년이 경과한 후보(국내·외국인) 중 명예의 전당 헌액 및 영구결번 대상을 직접 선택하세요.</div>
          ${pendingHofCands.map((c) => {
            const cTeam = c.primaryTeamId ? league.getTeam(c.primaryTeamId) : null;
            const pit = isPitcher(c.pos);
            const cLine = pit
              ? `${c.career?.w || 0}승 ${c.career?.sv || 0}세 · ${c.career?.pso || 0}K · WAR ${fmtWar(c.career?.war)}`
              : `${c.career?.h || 0}안타 · ${c.career?.hr || 0}홈런 · ${c.career?.rbi || 0}타점 · WAR ${fmtWar(c.career?.war)}`;
            return `
              <div class="player-card-row" style="cursor:default">
                <div class="row clickable" style="min-width:0;flex:1;gap:6px" data-action="open-player" data-id="${c.id}">
                  ${renderPlayerPortrait(c, cTeam, { size: 34 })}
                  ${renderPosPill(c.pos)}
                  <div style="min-width:0">
                    <div class="fw-700 fs-12 row" style="gap:4px;flex-wrap:wrap">
                      ${cTeam ? renderTeamLogo(cTeam, 14) : ''}
                      <span class="link-name">${esc(c.name)}</span>
                      <span class="fs-10 text-dim">${c.seasons}시즌</span>
                      ${c.isForeign ? '<span class="tag blue">외국인</span>' : c.isAsiaQuarter ? '<span class="tag green">아시아쿼터</span>' : ''}
                      ${c.recommendedHof ? '<span class="tag gold">추천</span>' : ''}
                    </div>
                    <div class="fs-11 text-sub num">${cLine}</div>
                  </div>
                </div>
                <div class="row" style="gap:4px;flex-shrink:0">
                  <button class="btn ${c.selectedHof ? 'btn-primary' : 'btn-secondary'} btn-xs" data-action="toggle-pending-hof" data-id="${c.id}" data-kind="hof">명전${c.selectedHof ? '✓' : ''}</button>
                  <button class="btn ${c.selectedRetNum ? 'btn-green' : 'btn-secondary'} btn-xs" data-action="toggle-pending-hof" data-id="${c.id}" data-kind="ret">결번${c.selectedRetNum ? '✓' : ''}</button>
                </div>
              </div>
            `;
          }).join('')}
          <button class="btn btn-primary w-full mt-10" data-action="confirm-manual-hof">명예의 전당 · 영구결번 선정 확정</button>
        </div>
      ` : ''}

      ${(off.hofInductees?.length > 0) ? `
        <div class="card gold-border">
          <div class="card-title text-gold mb-6">🏛️ 명예의 전당 헌액!</div>
          ${off.hofInductees.map((h) => `<div class="fs-12 mb-6 clickable" data-action="open-player" data-id="${h.id}"><strong class="link-name">${esc(h.name)}</strong> (${h.pos}) · 통산 WAR <b class="text-gold">${h.career.war.toFixed(1)}</b></div>`).join('')}
        </div>
      ` : ''}
    `;
  } else if (phaseInfo.id === 'NATIONAL_TEAM') {
    const nt = off.nationalTeam;
    const totalQ = nt?.queue?.length || 1;
    const curQNum = (nt?.queueIdx || 0) + 1;
    const nextInQueue = nt?.queue?.[curQNum] || null;

    const getSeasonSummaryLine = (p) => {
      if (p.isOverseasKorean) return `${esc(p.originLeague || '해외')} 활약`;
      const h = (p.history || []).find((x) => x.year === league.year && !x.isOverseas) || (p.history || [])[p.history.length - 1];
      const st = (h && !h.isOverseas) ? h : p.stats;
      if (!st) return '';
      if (isPitcher(p.pos)) {
        const ip = st.outs !== undefined ? `${Math.floor((st.outs || 0) / 3)}.${(st.outs || 0) % 3}` : (st.ip ?? '0.0');
        const era = st.era !== undefined ? Number(st.era).toFixed(2) : fmtEra(calcPitchingMetrics(st, p).era);
        return `${st.w || 0}승 ${st.l || 0}패 · ${ip}이닝 · ERA ${era} · ${st.pso || 0}K · WAR ${fmtWar(st.war)}`;
      }
      const avg = st.avg !== undefined ? fmtAvg(st.avg) : fmtAvg(calcBattingMetrics(st, p).avg);
      const ops = st.ops !== undefined ? Number(st.ops).toFixed(3) : calcBattingMetrics(st, p).ops.toFixed(3);
      return `타율 ${avg} · ${st.hr || 0}홈런 · OPS ${ops} · WAR ${fmtWar(st.war)}`;
    };

    if (!nt) {
      body = `<div class="card fs-12 text-sub">올해는 예정된 국제대회가 없습니다.</div>`;
    } else if (nt.phase === 'SELECT') {
      disableNext = true;
      hideNextBtn = true;
      const t = nt.tournament;
      const selSet = new Set(nt.selectedIds);
      const allById = new Map([...league.players.map((p) => [p.id, p]), ...(league.overseasKoreans || []).map((p) => [p.id, p])]);
      const candidates = nt.eligibleIds.map((id) => allById.get(id)).filter(Boolean);
      const selectedPlayers = [...selSet].map((id) => allById.get(id)).filter(Boolean);
      const wcUsed = selectedPlayers.filter((p) => t.maxAge && p.age > t.maxAge).length;

      const maxRoster = t.rosterSize || ({ WBC: 30, PREMIER_PRO: 28, APBC: 28, ASIAN_GAMES: 24, OLYMPICS: 24 }[t.id] || 28);
      const projDepth = buildManagerDepthChart(selectedPlayers, null, { unlimitedRoster: true });
      const lineupPreviewHtml = `
        <div class="card">
          <div class="card-head">
            <div class="card-title">📋 대표팀 라인업 & 로테이션</div>
            <span class="tag gold">투수 ${selectedPlayers.filter((p) => isPitcher(p.pos)).length} · 야수 ${selectedPlayers.filter((p) => !isPitcher(p.pos)).length}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div style="background:#0a111e;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
              <div class="fs-11 fw-700 text-blue mb-6">⚾ 선발 로테이션 & 불펜</div>
              ${projDepth.rotation.map((p, i) => `
                <div class="row-between fs-11 clickable" style="padding:2px 0" data-action="open-player" data-id="${p.id}">
                  <span><b class="text-blue">${i + 1}선발</b> <span class="link-name">${esc(p.name)}</span></span>
                  <span class="text-gold num">${calcOVR(p)}</span>
                </div>
              `).join('') || '<div class="fs-11 text-dim">투수 미선발</div>'}
              ${projDepth.bullpen.length ? `
                <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)">
                  ${projDepth.bullpen.map((p, idx) => {
                    const roleLbl = idx === 0 ? '마무리' : idx <= 2 ? '셋업' : '불펜';
                    return `
                      <div class="row-between fs-11 clickable" style="padding:2px 0" data-action="open-player" data-id="${p.id}">
                        <span><b class="text-sub">${roleLbl}</b> <span class="link-name">${esc(p.name)}</span></span>
                        <span class="text-gold num">${calcOVR(p)}</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : ''}
            </div>
            <div style="background:#0a111e;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
              <div class="fs-11 fw-700 text-gold mb-6">🏏 예상 타순 & 벤치</div>
              ${projDepth.lineup.map((s, i) => `
                <div class="row-between fs-11 clickable" style="padding:2px 0" data-action="open-player" data-id="${s.player.id}">
                  <span><b class="text-gold">${i + 1}</b> <span class="text-dim">${s.fieldPos}</span> <span class="link-name">${esc(s.player.name)}</span></span>
                  <span class="num">${calcOVR(s.player)}</span>
                </div>
              `).join('') || '<div class="fs-11 text-dim">야수 미선발</div>'}
              ${projDepth.bench?.length ? `
                <div class="fs-10 text-dim mt-6">벤치 타자: ${projDepth.bench.map((p) => `<span class="link-name" data-action="open-player" data-id="${p.id}">${esc(p.name)}(${p.pos})</span>`).join(', ')}</div>
              ` : ''}
            </div>
          </div>
        </div>
      `;

      body = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🇰🇷 ${league.year} ${esc(t.name)} 대표팀 선발</div>
            ${totalQ > 1 ? `<span class="tag blue">${curQNum}/${totalQ} 대회</span>` : ''}
          </div>
          <div class="fs-11 text-sub mb-6">
            ${esc(t.desc)}<br>
            예선 조 편성: <b>${esc(nt.blueprint?.poolLabel || '')}</b> (대한민국 · ${(nt.blueprint?.groupOpponents || []).join(' · ')})
            ${totalQ > 1 ? `<br><span class="text-gold">올해 예정 대회 (${totalQ}개): ${nt.queue.map((q) => esc(q.name)).join(' · ')}</span>` : ''}
          </div>
          <div class="row-between fs-12 mb-6">
            <span>선발 인원: <b>${selSet.size} / ${maxRoster}명</b></span>
            ${t.maxAge ? `<span>와일드카드: <b class="${wcUsed > t.wildcards ? 'text-red' : 'text-gold'}">${wcUsed}/${t.wildcards}명</b></span>` : '<span>연령 제한 없음</span>'}
          </div>
          <button class="btn btn-primary w-full" data-action="confirm-nt-roster">대표팀 명단 확정 → 대회 입장</button>
        </div>

        ${lineupPreviewHtml}

        <div class="card">
          <div class="card-head">
            <div class="card-title">소집 후보</div>
            <span class="fs-11 text-dim">총 ${candidates.length}명</span>
          </div>
          ${(() => {
            const ntF = uiState.ntCandFilter || 'ALL';
            const filterChips = [
              { id: 'ALL', lbl: '전체' },
              { id: 'SELECTED', lbl: `선발됨 (${selectedPlayers.length})` },
              { id: 'SP', lbl: '선발' },
              { id: 'RP', lbl: '불펜' },
              { id: 'C', lbl: '포수' },
              { id: 'IF', lbl: '내야' },
              { id: 'OF', lbl: '외야' }
            ];
            let shown = candidates.filter((p) => {
              if (ntF === 'SELECTED') return selSet.has(p.id);
              if (ntF === 'SP') return p.pos === 'SP';
              if (ntF === 'RP') return p.pos === 'RP';
              if (ntF === 'C') return p.pos === 'C';
              if (ntF === 'IF') return ['1B', '2B', '3B', 'SS'].includes(p.pos);
              if (ntF === 'OF') return ['LF', 'CF', 'RF'].includes(p.pos);
              return true;
            });
            // 선발된 선수가 오버롤이 낮더라도 항상 상단에서 확인·해제 가능하도록 우선 정렬!
            shown = [...shown].sort((a, b) => {
              const sa = selSet.has(a.id) ? 1 : 0;
              const sb = selSet.has(b.id) ? 1 : 0;
              if (sa !== sb) return sb - sa;
              return calcOVR(b) - calcOVR(a);
            });
            const renderList = ntF === 'ALL' ? shown.slice(0, 120) : shown;
            return `
              <div class="chip-row" style="margin-bottom:8px">
                ${filterChips.map((fc) => `<button class="chip ${ntF === fc.id ? 'active' : ''}" data-action="set-ui" data-key="ntCandFilter" data-val="${fc.id}">${fc.lbl}</button>`).join('')}
              </div>
              ${renderList.map((p) => {
                const isSel = selSet.has(p.id);
                const isWc = t.maxAge && p.age > t.maxAge;
                const team = p.teamId ? league.getTeam(p.teamId) : null;
                return `
                  <div class="player-card-row ${isSel ? 'selected' : ''}" style="cursor:default">
                    <div class="row clickable" style="min-width:0;flex:1;gap:6px" data-action="open-player" data-id="${p.id}">
                      ${renderPlayerPortrait(p, team, { size: 36, mode: isSel ? 'NATIONAL' : 'TEAM' })}
                      ${renderPosPill(p.pos)}
                      <div style="min-width:0">
                        <div class="fw-700 row" style="gap:4px;flex-wrap:wrap">
                          ${team ? renderTeamLogo(team, 14) : ''}
                          <span class="link-name">${esc(p.name)}</span> <span class="fs-11 text-dim">${p.age}세</span>
                          <span class="fs-11 text-gold num">OVR ${calcOVR(p)}</span>
                          ${p.isOverseasKorean ? `<span class="tag blue">${p.isHeritage ? '한국계' : '해외파'}</span>` : ''}
                          ${isWc ? '<span class="tag gold">WC</span>' : ''}
                        </div>
                        <div class="fs-11 text-sub">${getSeasonSummaryLine(p)}</div>
                      </div>
                    </div>
                    <button class="btn ${isSel ? 'btn-green' : 'btn-secondary'} btn-xs" data-action="toggle-nt-player" data-id="${p.id}">${isSel ? '선발됨' : '선택'}</button>
                  </div>
                `;
              }).join('') || '<div class="fs-12 text-dim" style="padding:10px;text-align:center">해당 조건의 소집 후보가 없습니다.</div>'}
            `;
          })()}
        </div>
      `;
    } else {
      const t = nt.tournament;
      const bp = nt.blueprint;
      const isLiveNT = simRuntime.mode === 'LIVE_NT' && simRuntime.liveNTMatch;
      if (!nt.allCompleted || isLiveNT) {
        disableNext = true;
        hideNextBtn = true;
      }

      const displayMatch = isLiveNT ? simRuntime.liveNTMatch : nt.lastMatch;
      let liveBox = '';
      if (displayMatch) {
        const halfs = isLiveNT
          ? displayMatch.halfInnings.slice(0, Math.min(simRuntime.liveHalfIdx + 1, displayMatch.halfInnings.length))
          : (displayMatch.halfInnings || []);
        const lastH = halfs[halfs.length - 1];
        const krS = isLiveNT ? (lastH?.awayScoreAfter || 0) : displayMatch.krScore;
        const oppS = isLiveNT ? (lastH?.homeScoreAfter || 0) : displayMatch.oppScore;
        const krInns = isLiveNT ? halfs.filter((h) => h.half === 'top').map((h) => h.runs) : displayMatch.krInnings;
        const oppInns = isLiveNT ? halfs.filter((h) => h.half === 'bottom').map((h) => h.runs) : displayMatch.oppInnings;
        const maxInn = Math.max(9, krInns.length, oppInns.length);

        const ntSide = uiState.intlBoxSide === 'opp' ? 'opp' : 'kr';
        const showOpp = !isLiveNT && ntSide === 'opp' && (displayMatch.oppBattersBox?.length > 0);
        const boxBats = showOpp ? (displayMatch.oppBattersBox || []) : (displayMatch.krBattersBox || []);
        const boxPits = showOpp ? (displayMatch.oppPitchersBox || []) : (displayMatch.krPitchersBox || []);

        liveBox = `
          <div class="card">
            <div class="card-head">
              <div class="card-title">${isLiveNT ? '<span class="tag red">LIVE</span>' : '<span class="tag">종료</span>'} ${esc(displayMatch.stage)} · 🇰🇷 대한민국 ${krS} : ${oppS} ${displayMatch.oppFlag || ''} ${esc(displayMatch.opponent)}</div>
              <span class="fs-11 text-dim">전력 ${displayMatch.krPower} vs ${displayMatch.oppPower}</span>
            </div>
            <div class="table-wrap">
              <table class="linescore">
                <thead><tr><th class="left">국가</th>${Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>R</th></tr></thead>
                <tbody>
                  <tr><td class="team-col">🇰🇷 한국</td>${Array.from({ length: maxInn }, (_, i) => `<td>${krInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${krS}</td></tr>
                  <tr><td class="team-col">${displayMatch.oppFlag || ''} ${esc(displayMatch.opponent)}</td>${Array.from({ length: maxInn }, (_, i) => `<td>${oppInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${oppS}</td></tr>
                </tbody>
              </table>
            </div>
            ${halfs.length > 0 ? `
              <div class="pbp-box mt-6">
                ${halfs.slice().reverse().slice(0, 4).map((h) => `
                  <div class="pbp-row">
                    <span class="tag ${h.runs > 0 ? 'gold' : ''}">${h.inning}회${h.half === 'top' ? '초' : '말'}</span>
                    <span class="fs-11 text-sub">${h.highlights.map((x) => esc(x)).join(' ')}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            ${!isLiveNT && (displayMatch.krBattersBox?.length > 0 || displayMatch.oppBattersBox?.length > 0) ? `
              <div class="seg-tabs mt-10" style="margin-bottom:6px">
                <button class="seg-btn ${ntSide === 'kr' ? 'active' : ''}" data-action="set-ui" data-key="intlBoxSide" data-val="kr">🇰🇷 한국</button>
                <button class="seg-btn ${ntSide === 'opp' ? 'active' : ''}" data-action="set-ui" data-key="intlBoxSide" data-val="opp">${displayMatch.oppFlag || ''} ${esc(displayMatch.opponent)}</button>
              </div>
              <div class="table-wrap mb-6">
                <table class="stat-table career-stat-table">
                  <thead><tr><th class="left">타자</th>${showOpp ? '<th>리그</th>' : ''}<th>포지션</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>득점</th><th>볼넷</th><th>삼진</th></tr></thead>
                  <tbody>
                    ${boxBats.map((b) => `
                      <tr class="${b.id ? 'clickable' : ''}" ${b.id ? `data-action="${b.isWorld ? 'open-world-player' : 'open-player'}" data-id="${b.id}"` : ''}>
                        <td class="left fw-700 link-name">${esc(b.name)}</td>
                        ${showOpp ? `<td><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(b.league || '-')}</span></td>` : ''}
                        <td>${b.pos}</td><td>${b.ab ?? 0}</td><td>${b.h ?? 0}</td><td>${b.hr ?? 0}</td><td>${b.rbi ?? 0}</td><td>${b.r ?? 0}</td><td>${b.bb ?? 0}</td><td>${b.so ?? 0}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
              <div class="table-wrap">
                <table class="stat-table career-stat-table">
                  <thead><tr><th class="left">투수</th>${showOpp ? '<th>리그</th>' : ''}<th>이닝</th><th>피안타</th><th>실점</th><th>볼넷</th><th>삼진</th></tr></thead>
                  <tbody>
                    ${boxPits.map((p) => `
                      <tr class="${p.id ? 'clickable' : ''}" ${p.id ? `data-action="${p.isWorld ? 'open-world-player' : 'open-player'}" data-id="${p.id}"` : ''}>
                        <td class="left fw-700 link-name">${esc(p.name)}</td>
                        ${showOpp ? `<td><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(p.league || '-')}</span></td>` : ''}
                        <td>${p.ip ?? '0.0'}</td><td>${p.h ?? 0}</td><td>${p.er ?? 0}</td><td>${p.bb ?? 0}</td><td>${p.so ?? 0}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
        `;
      }

      const nextStageDesc = nt.completed
        ? `최종 성적: ${nt.result?.placement}`
        : nt.koIdx < 0
          ? `다음 경기: ${bp.poolLabel} ${nt.groupIdx + 1}차전 vs ${bp.groupOpponents[nt.groupIdx]}`
          : `다음 경기: ${bp.knockoutStages[nt.koIdx].stage}`;

      body = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🇰🇷 ${league.year} ${esc(t.name)}</div>
            ${totalQ > 1 ? `<span class="tag blue">${curQNum}/${totalQ} 대회</span>` : ''}
          </div>
          <div class="fs-11 text-sub mb-6">
            ${esc(bp.poolLabel)}: 대한민국 · ${bp.groupOpponents.join(' · ')} (현재 예선 ${nt.groupW}승 ${nt.groupL}패)<br>
            <strong class="text-gold">${esc(nextStageDesc)}</strong>
          </div>
          ${!nt.completed ? `
            <div class="stack">
              <button class="btn btn-primary w-full" ${isLiveNT ? 'disabled' : ''} data-action="step-nt-match">
                ${isLiveNT ? '경기 진행 중...' : '▶ 다음 경기 입장'}
              </button>
              ${adminMode ? `<button class="btn btn-secondary btn-xs w-full" ${isLiveNT ? 'disabled' : ''} data-action="admin-finish-nt">⚡ 대회 즉시 완료</button>` : ''}
            </div>
          ` : `
            <div class="kpi-grid">
              <div class="kpi-box"><div class="kpi-label">최종 성적</div><div class="kpi-val gold" style="font-size:13px">${esc(nt.result?.placement)}</div></div>
              <div class="kpi-box"><div class="kpi-label">대표팀 OVR</div><div class="kpi-val num">${nt.result?.avgOvr}</div></div>
              <div class="kpi-box"><div class="kpi-label">대회 MVP</div><div class="kpi-val" style="font-size:12px">${esc(nt.result?.mvp?.name || '-')}</div></div>
            </div>
            ${nextInQueue ? `
              <button class="btn btn-primary w-full mt-10" data-action="next-nt-tournament">
                ▶ 올해 두 번째 대회 입장: ${esc(nextInQueue.name)}
              </button>
            ` : ''}
          `}
        </div>

        ${liveBox}

        ${nt.matches.length > 0 ? `
          <div class="card">
            <div class="card-title mb-6">📋 대회 경기 기록</div>
            ${nt.matches.map((m, mIdx) => `
              <div class="game-row clickable" data-action="open-nt-match" data-idx="${mIdx}">
                <span class="tag">${esc(m.stage)}</span>
                <span class="fw-700">한국 <span class="num ${m.won ? 'text-green' : 'text-red'}">${m.krScore} : ${m.oppScore}</span> ${m.oppFlag || ''} ${esc(m.opponent)}</span>
                <span class="fs-11 ${m.won ? 'text-green' : 'text-red'} fw-700">${m.won ? '승' : '패'}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `;
    }
  } else if (phaseInfo.id === 'GM_OFFERS') {
    const rev = off.gmReview;
    const postings = (rev?.postingRequests || []).filter((r) => !r.resolved && league.getPlayer(r.playerId)?.teamId === league.userTeamId);
    if (rev?.fired && !rev.acceptedTeamId) {
      disableNext = true;
      nextBlockReason = '해임 상태입니다. 새 구단의 단장 제의를 수락해야 진행할 수 있습니다.';
    } else if (postings.length > 0) {
      disableNext = true;
      nextBlockReason = `미처리된 해외 포스팅 요청(${postings.length}건)을 승인 또는 불허해야 합니다.`;
    }
    body = `
      <div class="card">
        <div class="card-title mb-6">🏢 구단주 시즌 평가</div>
        <div class="fs-12 mb-6">${esc(rev?.reviewMsg || '')}</div>
        <div class="kpi-grid">
          <div class="kpi-box"><div class="kpi-label">시즌 순위</div><div class="kpi-val num">${rev?.userRank}위</div></div>
          <div class="kpi-box"><div class="kpi-label">구단주 신뢰</div><div class="kpi-val num">${league.gm.trust} (${rev?.trustDelta >= 0 ? '+' : ''}${rev?.trustDelta})</div></div>
          <div class="kpi-box"><div class="kpi-label">단장 명성</div><div class="kpi-val num gold">${league.gm.reputation} (${rev?.repDelta >= 0 ? '+' : ''}${rev?.repDelta})</div></div>
        </div>
      </div>

      ${postings.length > 0 ? `
        <div class="card gold-border">
          <div class="card-title text-gold mb-6">✈️ 선수 해외 포스팅 승인 요청</div>
          ${postings.map((r) => `
            <div class="player-card-row" style="cursor:default">
              <div class="clickable" data-action="open-player" data-id="${r.playerId}">
                <div class="fw-700"><span class="link-name">${esc(r.name)}</span> (${r.pos}, ${r.age}세, OVR ${r.ovr})</div>
                <div class="fs-11 text-gold">${r.targetLeague} 도전 희망 · 포스팅 이적료 ${fmtMoney(r.postingFee)}</div>
              </div>
              <div class="row" style="gap:4px">
                <button class="btn btn-green btn-xs" data-action="resolve-posting" data-id="${r.playerId}" data-approve="1">승인</button>
                <button class="btn btn-danger btn-xs" data-action="resolve-posting" data-id="${r.playerId}" data-approve="0">불허</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${(rev?.aiPostingDepartures?.length > 0) ? `
        <div class="card gold-border">
          <div class="card-title text-gold mb-6">✈️ 국내 선수 포스팅 해외 진출 (${rev.aiPostingDepartures.length}명)</div>
          ${rev.aiPostingDepartures.map((d) => {
            const fromT = league.getTeam(d.teamId);
            return `
              <div class="row-between fs-12 mb-6" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
                <span class="row clickable" style="gap:5px" data-action="open-player" data-id="${d.playerId}">${renderTeamLogo(fromT, 14)} ${renderPosPill(d.pos)} <b class="link-name">${esc(d.name)}</b> <span class="fs-11 text-dim">${d.age}세 · OVR ${d.ovr}</span></span>
                <span class="tag blue">${esc(d.targetLeague)} 진출</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}

      ${(rev?.offers?.length > 0) ? `
        <div class="card gold-border">
          <div class="card-title text-gold mb-6">✉️ 타 구단 단장 스카웃 제의</div>
          ${rev.offers.map((o) => {
            const t = league.getTeam(o.teamId);
            return `
              <div class="player-card-row" style="cursor:default">
                <div class="row" style="min-width:0">
                  ${renderTeamBadge(t)}
                  <div style="min-width:0">
                    <div class="fw-700">${esc(t.fullName)} (${o.rank}위)</div>
                    <div class="fs-11 text-sub">예산 ${fmtMoney(o.budget)} · ${esc(o.pitch)}</div>
                  </div>
                </div>
                <button class="btn btn-primary btn-xs" data-action="accept-gm-offer" data-id="${t.id}">부임</button>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    `;
  } else if (phaseInfo.id === 'MANAGER_MARKET') {
    const curMgr = league.getTeamManager(league.userTeamId);
    if (!curMgr) {
      disableNext = true;
      nextBlockReason = '현재 감독이 공석입니다. 새 감독을 선임해야 다음 단계로 넘어갈 수 있습니다.';
    } else if ((curMgr.contractYears || 0) <= 0) {
      disableNext = true;
      nextBlockReason = `${curMgr.name} 감독의 계약이 만료되었습니다. 재계약 또는 계약 포기를 선택해야 다음 단계로 넘어갈 수 있습니다.`;
    }
    body = renderManagerOffice(league, true, uiState);
  } else if (phaseInfo.id === 'FOREIGN_SCOUT') {
    const deps = off.foreignDepartures || [];
    const domDeps = off.domesticFADepartures || [];
    const depCard = (deps.length > 0 || domDeps.length > 0) ? `
      ${domDeps.length > 0 ? `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">✈️ 국내 FA 해외 리그 진출 (${domDeps.length}명)</div>
          </div>
          ${domDeps.map((d) => {
            const fromT = league.getTeam(d.teamId);
            return `
              <div class="row-between fs-12 mb-6" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
                <span class="row clickable" style="gap:5px" data-action="open-player" data-id="${d.id}">${renderTeamLogo(fromT, 14)} ${renderPosPill(d.pos)} <b class="link-name">${esc(d.name)}</b> <span class="fs-11 text-dim">${d.age}세 · OVR ${d.ovr}</span></span>
                <span class="tag blue">${esc(d.targetLeague)} 진출</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
      ${deps.length > 0 ? `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">✈️ 외국인 해외 리그 진출 (${deps.length}명)</div>
          </div>
          ${deps.map((d) => {
            const fromT = league.getTeam(d.teamId);
            return `
              <div class="row-between fs-12 mb-6" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
                <span class="row clickable" style="gap:5px" data-action="open-player" data-id="${d.id}">${renderTeamLogo(fromT, 14)} ${renderPosPill(d.pos)} <b class="link-name">${esc(d.name)}</b> <span class="fs-11 text-dim">OVR ${d.ovr}</span></span>
                <span class="tag blue">${esc(d.targetLeague)} 진출</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    ` : '';
    const postReturns = (off.postingReturnOffers || []).filter((r) => !r.resolved);
    const postRetCard = postReturns.length > 0 ? `
      <div class="card gold-border">
        <div class="card-title text-gold mb-6">✈️ 포스팅 해외 진출 선수 원소속 복귀 요청</div>
        <div class="fs-11 text-sub mb-6">포스팅으로 해외에 진출했던 선수는 KBO 복귀 시 원소속 구단과 단독 계약합니다.</div>
        ${postReturns.map((r) => `
          <div class="player-card-row" style="cursor:default">
            <div class="row" style="min-width:0;flex:1;gap:6px">
              ${renderPosPill(r.pos)}
              <div style="min-width:0">
                <div class="fw-700">${esc(r.name)} <span class="fs-11 text-dim">${r.age}세 · OVR ${r.ovr} · ${esc(r.originLeague)}</span></div>
                <div class="fs-11 text-gold">${r.years}년 / 연 ${fmtMoney(r.salary)} (총액 ${fmtMoney(r.salary * r.years)})</div>
              </div>
            </div>
            <div class="row" style="gap:4px">
              <button class="btn btn-primary btn-xs" data-action="resolve-posting-return" data-id="${r.playerId}" data-accept="1">복귀 계약</button>
              <button class="btn btn-secondary btn-xs" data-action="resolve-posting-return" data-id="${r.playerId}" data-accept="0">보류권 포기</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : '';
    const clubOpts = (off.pendingClubOptions || []).filter((o) => !o.resolved);
    const clubOptCard = clubOpts.length > 0 ? `
      <div class="card gold-border">
        <div class="card-title text-gold mb-6">📝 +n 옵션 계약 결정</div>
        ${clubOpts.map((o) => `
          <div class="player-card-row" style="cursor:default">
            <div class="row clickable" style="min-width:0;flex:1;gap:6px" data-action="open-player" data-id="${o.playerId}">
              ${renderPosPill(o.pos)}
              <div style="min-width:0">
                <div class="fw-700"><span class="link-name">${esc(o.name)}</span> <span class="fs-11 text-dim">${o.age}세 · OVR ${o.ovr}</span></div>
                <div class="fs-11 text-gold">+${o.plusYears}년 ${o.owner === 'MUTUAL' ? '상호 옵션' : '구단 옵션'} · 연 ${fmtMoney(o.salary)}</div>
              </div>
            </div>
            <div class="row" style="gap:4px">
              <button class="btn btn-primary btn-xs" data-action="resolve-club-option" data-id="${o.playerId}" data-exec="1">실행</button>
              <button class="btn btn-secondary btn-xs" data-action="resolve-club-option" data-id="${o.playerId}" data-exec="0">거절</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : '';
    body = clubOptCard + postRetCard + depCard + renderForeignScoutView(league);
  } else if (phaseInfo.id === 'ROSTER_FINANCE') {
    if (!league.hasTeamCaptain(league.userTeamId)) {
      disableNext = true;
      nextBlockReason = '타자 캡틴과 투수 캡틴을 모두 지정해야 다음 단계로 넘어갈 수 있습니다.';
    }
    // 래리 버드 카드는 renderFinanceView 안에 딱 1칸만 표시 (중복 완전 제거!)
    body = renderCaptainCheckCard('© 팀 캡틴 지정') + renderFinanceView(league);
  } else if (phaseInfo.id === 'SECOND_DRAFT') {
    const sd = off.secondDraft;
    if (sd && !sd.completed) {
      disableNext = true;
      nextBlockReason = sd.stage === 'PROTECT' ? '35인 보호명단을 확정해야 합니다.' : '2차 드래프트가 완료(또는 자동 완료)되어야 다음 단계로 넘어갈 수 있습니다.';
    }
    if (sd?.stage === 'PROTECT') {
      const protSet = new Set(sd.userProtectedIds);
      const allMyDom = league.getTeamPlayers(league.userTeamId)
        .filter((p) => !p.isForeign && !p.isAsiaQuarter)
        .sort((a, b) => calcOVR(b) - calcOVR(a));
      const autoProtList = allMyDom.filter((p) => isSecondDraftAutoProtected(p, league.year));
      const myDom = allMyDom.filter((p) => !isSecondDraftAutoProtected(p, league.year));
      const userTeam = league.getTeam(league.userTeamId);

      body = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🛡️ 2차 드래프트 35인 보호명단 지정</div>
            <span class="tag gold">${protSet.size} / ${sd.protectLimit}명</span>
          </div>
          <div class="fs-11 text-sub mb-6">보호하지 않은 국내 선수는 타 구단의 2차 드래프트 지명 대상이 됩니다.${autoProtList.length > 0 ? ` · 당해 신인·FA ${autoProtList.length}명 자동 제외` : ''}</div>
          <button class="btn btn-primary w-full" data-action="confirm-sd-protect">35인 보호명단 확정 → 2차 드래프트 시작</button>
        </div>

        ${autoProtList.length > 0 ? `
          <div class="card">
            <div class="card-title mb-6 text-green">🔒 자동 보호 대상 · 35인 한도 외 (${autoProtList.length}명)</div>
            ${autoProtList.map((p) => {
              const isFa = p.faSignedYear === league.year;
              return `
              <div class="player-card-row selected" style="cursor:default">
                <div class="row">
                  ${renderPlayerPortrait(p, userTeam, { size: 32 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)} (${p.age}세)</div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)}</div>
                  </div>
                </div>
                <span class="tag green">${isFa ? 'FA 자동보호' : '신인 자동제외'}</span>
              </div>
            `;
            }).join('')}
          </div>
        ` : ''}

        <div class="card">
          ${myDom.map((p) => {
            const isP = protSet.has(p.id);
            return `
              <div class="player-card-row ${isP ? 'selected' : ''}" data-action="toggle-sd-protect" data-id="${p.id}">
                <div class="row">
                  ${renderPlayerPortrait(p, userTeam, { size: 32 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)} (${p.age}세)</div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)}</div>
                  </div>
                </div>
                <span class="tag ${isP ? 'green' : 'red'}">${isP ? '보호' : '노출'}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      const curTurnTeamId = sd && !sd.completed ? sd.order[sd.currentPickIndex] : null;
      const isStarted = !!sd?.started;
      const isMyTurn = isStarted && simRuntime.mode !== 'LIVE_DRAFT' && !simRuntime.draftPickCooling && curTurnTeamId === league.userTeamId;
      const avail = (sd?.poolIds || []).map((id) => league.getPlayer(id)).filter((p) => p && p.teamId !== league.userTeamId);
      const allSD = sd?.history || [];
      body = `
        <div class="card">
          <div class="card-head">
            <div class="card-title">🔄 ${league.year + 1} 2차 드래프트</div>
            ${sd?.completed ? '<span class="tag green">완료</span>' : `<span class="tag gold">${sd.currentRound}라운드</span>`}
          </div>
          ${!sd?.completed ? `
            ${!isStarted ? `
              <div class="fs-11 text-sub mb-6">35인 보호명단 확정이 완료되었습니다. 시작하기 버튼을 눌러 2차 드래프트를 개시하세요.</div>
              <button class="btn btn-primary w-full mb-6" data-action="start-draft-now" data-kind="SECOND">▶ 2차 드래프트 시작하기</button>
            ` : `
              <div class="row-between mb-6">
                <span class="fs-12">${isMyTurn ? '<strong class="text-gold">우리 구단 지명 차례!</strong>' : `<strong class="text-blue">⏳ ${esc(league.getTeam(curTurnTeamId)?.short || '')} 구단 지명 중...</strong>`}</span>
                <div class="row" style="gap:4px">
                  <button class="btn btn-secondary btn-xs" ${!isMyTurn ? 'disabled' : ''} data-action="pass-second-draft">지명 패스</button>
                  <button class="btn btn-secondary btn-xs" data-action="auto-second-draft">자동 완료</button>
                </div>
              </div>
            `}
            ${allSD.length > 0 ? `
              <div class="draft-log-scroll mb-6">
                ${allSD.map((h, i) => `<div class="fs-11 text-sub">${i + 1}. ${h.round}R · <b>${esc(league.getTeam(h.teamId)?.short)}</b> ← ${esc(h.name)}(${h.pos}, ${esc(league.getTeam(h.fromTeamId)?.short)})</div>`).join('')}
              </div>
            ` : ''}
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">포지션</th><th class="left">선수</th><th>나이</th><th>오버롤</th><th>잠재력</th><th></th></tr></thead>
                <tbody>
                  ${avail.slice(0, 28).map((p) => `
                    <tr>
                      <td class="left">${renderPosPill(p.pos)}</td>
                      <td class="left fw-700 clickable" data-action="open-player" data-id="${p.id}">${esc(p.name)} <span class="fs-11 text-dim">${esc(league.getTeam(p.teamId)?.short || '')}</span></td>
                      <td>${p.age}</td><td>${calcOVR(p)}</td><td>${renderPotential(p.potentialTier)}</td>
                      <td><button class="btn btn-primary btn-xs" ${!isMyTurn ? 'disabled' : ''} data-action="pick-second-draft" data-id="${p.id}">지명</button></td>
                    </tr>
                  `).join('') || '<tr><td colspan="6" class="left text-dim">지명 가능한 선수가 없습니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          ` : `
            <div class="fs-12 text-sub mb-6">2차 드래프트 전체 결과 (총 ${allSD.length}명 이적):</div>
            <div class="draft-log-scroll">
              ${allSD.map((h, i) => `
                <div class="row-between fs-11 mb-6">
                  <span>${i + 1}. <span class="tag">${h.round}R</span> <b>${esc(h.name)}</b> (${h.pos}, ${h.age}세)</span>
                  <span class="text-sub">${esc(league.getTeam(h.fromTeamId)?.short)} → <b class="text-gold">${esc(league.getTeam(h.teamId)?.short)}</b></span>
                </div>
              `).join('') || '<div class="fs-12 text-dim">지명된 선수가 없습니다.</div>'}
            </div>
          `}
        </div>
      `;
    }
  } else if (phaseInfo.id === 'DRAFT') {
    const d = off.draft;
    if (d && !d.completed) {
      disableNext = true;
      nextBlockReason = '신인 드래프트를 모두 완료(또는 남은 라운드 자동 지명)해야 다음 단계로 넘어갈 수 있습니다.';
    }
    const activeOrder = d ? (d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder)) : [];
    const curTurnTeamId = d && !d.completed ? activeOrder[d.currentPickIndex] : null;
    const isStarted = !!d?.started;
    const isMyTurn = isStarted && simRuntime.mode !== 'LIVE_DRAFT' && !simRuntime.draftPickCooling && curTurnTeamId === league.userTeamId;
    const overallPick = d ? (d.currentRound - 1) * 10 + d.currentPickIndex + 1 : 0;
    const totalRounds = d?.rounds || 5;
    const myDraftSchedule = [];
    if (d) {
      for (let r = 1; r <= totalRounds; r++) {
        const ord = d.roundOrders?.[r - 1] || (r === 1 ? d.round1Order : d.normalOrder);
        const baseOrd = r === 1 ? (d.baseRound1Order || d.normalOrder) : (d.baseNormalOrder || d.normalOrder);
        (ord || []).forEach((tid, idx) => {
          if (tid !== league.userTeamId) return;
          const ov = (r - 1) * 10 + idx + 1;
          const done = d.completed || r < d.currentRound || (r === d.currentRound && idx < d.currentPickIndex);
          const now = !d.completed && r === d.currentRound && idx === d.currentPickIndex;
          const origTid = baseOrd?.[idx];
          const fromShort = (origTid && origTid !== league.userTeamId) ? (league.getTeam(origTid)?.short || '') : '';
          myDraftSchedule.push({ round: r, idx: idx + 1, overall: ov, done, now, fromShort });
        });
      }
    }
    const nextMyPick = myDraftSchedule.find((x) => !x.done) || null;
    const undrafted = league.undraftedPool || [];
    const allDraftPicks = d?.history || [];

    body = `
      <div class="card">
        <div class="card-head">
          <div class="card-title">🎓 ${league.year + 1} 신인 드래프트 ${d?.classLabel ? `<span class="tag ${d.classLabel.includes('풍년') ? 'gold' : d.classLabel.includes('흉년') ? 'red' : ''}">${esc(d.classLabel)}</span>` : ''}</div>
          <div class="row" style="gap:6px">
            ${d?.completed ? '<span class="tag green">완료</span>' : `<span class="tag gold">${d.currentRound}/${totalRounds}R · #${overallPick}</span>`}
          </div>
        </div>
        ${myDraftSchedule.length > 0 ? `
          <div class="row mb-6" style="gap:4px;flex-wrap:wrap;align-items:center">
            <span class="fs-11 text-sub fw-700">내 지명권:</span>
            ${myDraftSchedule.map((pk) => `<span class="tag ${pk.now ? 'gold' : pk.done ? '' : 'blue'}" style="${pk.done ? 'opacity:0.45;text-decoration:line-through' : ''}">${pk.round}R #${pk.overall}${pk.fromShort ? `(${esc(pk.fromShort)})` : ''}</span>`).join('')}
          </div>
        ` : ''}
        ${d?.defectors?.length ? `<div class="fs-11 text-red mb-6">✈️ 해외 직행 이탈: ${d.defectors.map((x) => x.id ? `<span class="link-name clickable" data-action="open-player" data-id="${x.id}">${esc(x.name)}</span>(${x.pos}→${x.target})` : `${esc(x.name)}(${x.pos}→${x.target})`).join(', ')}</div>` : ''}
        ${d?.reincarnationSpawned ? '<div class="fs-11 text-gold mb-6">✨ 명예의 전당 전설의 환생 신인이 참가했습니다!</div>' : ''}

        ${!d?.completed ? `
          ${!isStarted ? `
            <button class="btn btn-primary w-full mb-6" data-action="start-draft-now" data-kind="ROOKIE">▶ 신인 드래프트 시작하기</button>
          ` : `
            <div class="row-between mb-6">
              <span class="fs-12">${isMyTurn
                ? `<strong class="text-gold">우리 구단 ${d.currentRound}라운드 지명 차례! (#${overallPick}순위)</strong>`
                : `<strong class="text-blue">⏳ ${esc(league.getTeam(curTurnTeamId)?.short || '')} 지명 중${nextMyPick ? ` · 내 차례 ${nextMyPick.round}R #${nextMyPick.overall}` : ''}</strong>`}</span>
              <button class="btn btn-secondary btn-xs" data-action="auto-draft">남은 라운드 자동 지명</button>
            </div>
          `}
          ${allDraftPicks.length > 0 ? `
            <div class="draft-log-scroll mb-6">
              ${allDraftPicks.map((h) => `<div class="fs-11 clickable ${h.teamId === league.userTeamId ? 'text-gold fw-700' : 'text-sub'}" data-action="open-player" data-id="${h.playerId}">${h.round}R #${h.pick} · <b>${esc(league.getTeam(h.teamId)?.short)}</b> ← <span class="link-name">${esc(h.playerName)}</span> (${h.pos}, ${h.age}세)</div>`).join('')}
            </div>
          ` : ''}
          ${d.pool.slice(0, 24).map((p) => `
            <div class="player-card-row" style="cursor:default">
              <div class="row" style="min-width:0;flex:1">
                ${renderPlayerPortrait(p, null, { size: 36 })}
                ${renderPosPill(p.pos)}
                <div style="min-width:0">
                  <div class="fw-700">${esc(p.name)} <span class="fs-11 text-dim">${p.age}세 · ${esc(p.schoolType || '고졸')} · ${p.hands}</span> ${p.isReincarnation ? '<span class="tag gold">환생</span>' : p.isUTurn ? '<span class="tag blue">유턴</span>' : ''}</div>
                  <div class="fs-11 text-gold">${esc(p.amateurStats || '아마추어 기록 집계 중')}</div>
                </div>
              </div>
              <button class="btn btn-primary btn-xs" ${!isMyTurn ? 'disabled' : ''} data-action="draft-pick" data-id="${p.id}">지명</button>
            </div>
          `).join('')}
        ` : `
          <div class="fs-12 text-sub mb-6">우리 구단 지명 결과:</div>
          ${d.history.filter((h) => h.teamId === league.userTeamId).map((h) => `
            <div class="row-between fs-12 mb-6 clickable" data-action="open-player" data-id="${h.playerId}">
              <span><span class="tag gold">${h.round}R #${h.pick}</span> <b class="link-name">${esc(h.playerName)}</b> (${h.pos}, ${h.age}세)</span>
              <span>오버롤 <b>${h.ovr}</b> · 잠재력 ${renderPotential(h.potentialTier, false)}</span>
            </div>
          `).join('')}
          <div class="fs-11 text-dim mt-10 mb-6">전체 지명 내역 (${allDraftPicks.length}명):</div>
          <div class="draft-log-scroll">
            ${allDraftPicks.map((h) => `<div class="fs-11 clickable ${h.teamId === league.userTeamId ? 'text-gold fw-700' : 'text-sub'}" data-action="open-player" data-id="${h.playerId}">${h.round}R #${h.pick} · <b>${esc(league.getTeam(h.teamId)?.short)}</b> ← <span class="link-name">${esc(h.playerName)}</span> (${h.pos}, ${h.age}세)</div>`).join('')}
          </div>
        `}
      </div>

      ${d?.completed && undrafted.length > 0 ? `
        <div class="card">
          <div class="card-head">
            <div class="card-title">🌱 미지명 육성선수 영입</div>
            <span class="tag">${undrafted.length}명 대기</span>
          </div>
          ${undrafted.slice(0, 12).map((p) => `
            <div class="player-card-row" style="cursor:default">
              <div class="row" style="min-width:0;flex:1">
                ${renderPlayerPortrait(p, null, { size: 34 })}
                ${renderPosPill(p.pos)}
                <div style="min-width:0">
                  <div class="fw-700">${esc(p.name)} (${p.age}세 · ${esc(p.schoolType || '고졸')})</div>
                  <div class="fs-11 text-gold">${esc(p.amateurStats || '')}</div>
                </div>
              </div>
              <button class="btn btn-secondary btn-xs" data-action="sign-undrafted" data-id="${p.id}">육성계약</button>
            </div>
          `).join('')}
        </div>
      ` : ''}
    `;
  } else if (phaseInfo.id === 'FA_MARKET') {
    const comp = off.pendingFAComp;
    const userComp = off.pendingUserCompPick;
    if (comp) {
      disableNext = true;
      nextBlockReason = `FA ${comp.faGrade}등급 보상선수 보호명단을 확정해야 합니다.`;
      const protSet = new Set(comp.protectedIds);
      const myDom = league.getTeamPlayers(league.userTeamId)
        .filter((p) => p.id !== comp.faPlayerId && !p.isForeign && !p.isAsiaQuarter)
        .sort((a, b) => calcOVR(b) - calcOVR(a));
      const userTeam = league.getTeam(league.userTeamId);

      body = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🛡️ FA ${comp.faGrade}등급 보호명단 (${protSet.size}/${comp.protectLimit}명)</div>
          </div>
          <div class="fs-11 text-sub mb-6">
            <b>${esc(comp.faName)}</b> 영입에 따라 <b>${esc(comp.prevTeamName)}</b>에 보호선수 ${comp.protectLimit}인 외 1명을 내줍니다.
          </div>
          <button class="btn btn-primary w-full" data-action="confirm-fa-protect">
            보호명단 확정 (${protSet.size}/${comp.protectLimit}명)
          </button>
        </div>

        <div class="card">
          ${myDom.map((p) => {
            const isP = protSet.has(p.id);
            return `
              <div class="player-card-row ${isP ? 'selected' : ''}" data-action="toggle-fa-protect" data-id="${p.id}">
                <div class="row">
                  ${renderPlayerPortrait(p, userTeam, { size: 32 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)} (${p.age}세)</div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)}</div>
                  </div>
                </div>
                <span class="tag ${isP ? 'green' : 'red'}">${isP ? '보호' : '지명가능'}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (userComp) {
      disableNext = true;
      nextBlockReason = `${userComp.signingTeamShort}의 보호 외 선수 중 FA 보상선수 1명을 지명하세요.`;
      const rivalTeam = league.getTeam(userComp.signingTeamId);
      const unprotPlayers = (userComp.unprotectedIds || [])
        .map((id) => league.getPlayer(id))
        .filter(Boolean)
        .sort((a, b) => calcOVR(b) - calcOVR(a));

      body = `
        <div class="card gold-border">
          <div class="card-head">
            <div class="card-title text-gold">🎯 FA ${userComp.faGrade}등급 보상선수 지명</div>
            <span class="tag green">${esc(userComp.signingTeamShort)} 보호 외 ${unprotPlayers.length}명</span>
          </div>
          <div class="fs-11 text-sub mb-6">
            우리 팀 FA <b class="link-name clickable" data-action="open-player" data-id="${userComp.faPlayerId}">${esc(userComp.faName)}</b> 선수가 <b>${esc(userComp.signingTeamName)}</b>으로 이적했습니다.
          </div>
          <button class="btn btn-secondary btn-sm w-full" data-action="claim-user-facomp" data-id="">보상선수 대신 추가 보상금 수령</button>
        </div>

        <div class="card">
          ${unprotPlayers.map((p) => `
            <div class="player-card-row" style="cursor:default">
              <div class="row clickable" style="min-width:0;flex:1" data-action="open-player" data-id="${p.id}">
                ${renderPlayerPortrait(p, rivalTeam, { size: 34 })}
                ${renderPosPill(p.pos)}
                <div>
                  <div class="fw-700"><span class="link-name">${esc(p.name)}</span> (${p.age}세)</div>
                  <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${fmtMoney(p.salary)}</div>
                </div>
              </div>
              <button class="btn btn-primary btn-xs" data-action="claim-user-facomp" data-id="${p.id}">보상 지명</button>
            </div>
          `).join('') || '<div class="fs-12 text-dim">지명 가능한 보호 외 선수가 없습니다.</div>'}
        </div>
      `;
    } else {
      const faPool = (off.faPool || []).slice().sort((a, b) => calcOVR(b) - calcOVR(a));
      const fm = off.faMarket || { round: 1, withdrawnTeams: [], log: [] };
      const withdrawnSet = new Set(fm.withdrawnTeams || []);
      const userWithdrawn = withdrawnSet.has(league.userTeamId);
      const faDone = league.isFAMarketComplete();
      if (!faDone) {
        disableNext = true;
        nextBlockReason = `모든 구단이 FA 시장에서 철수하거나 잔여 FA가 모두 계약되어야 다음 단계로 넘어갈 수 있습니다. (철수 ${withdrawnSet.size}/10팀)`;
      }

      const cap = league.getTeamCapStatus(league.userTeamId);
      const selectedFaId = uiState.selectedFaId || faPool[0]?.id || null;
      const selFa = faPool.find((p) => p.id === selectedFaId) || null;

      // Sync draft values for live Circular Interest Gauge (100% NaN-safe!)
      const safeNum = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
      const safeAskSal = Math.max(10000, safeNum(selFa?.askingSalary, Math.max(15000, safeNum(selFa?.salary, 30000))));
      const safeAskYrs = Math.max(1, Math.min(6, Math.round(safeNum(selFa?.askingYears, 4))));
      const defUk = selFa ? Math.floor(safeAskSal / 10000) : 5;
      const defCheon = selFa ? Math.min(9, Math.max(0, Math.round((safeAskSal % 10000) / 1000))) : 0;
      const rawDft = (selFa && uiState.faDraft?.playerId === selFa.id) ? uiState.faDraft : null;
      const dft = {
        playerId: selFa?.id || null,
        years: Math.max(1, Math.min(6, Math.round(safeNum(rawDft?.years, safeAskYrs)))),
        salUk: Math.max(0, Math.round(safeNum(rawDft?.salUk, defUk))),
        salCheon: Math.max(0, Math.min(9, Math.round(safeNum(rawDft?.salCheon, defCheon)))),
        optUk: Math.max(0, Math.round(safeNum(rawDft?.optUk, 0))),
        optCheon: Math.max(0, Math.min(9, Math.round(safeNum(rawDft?.optCheon, 0)))),
        optionCondition: rawDft?.optionCondition || 'GAMES',
        plusYears: Math.max(0, Math.min(2, Math.round(safeNum(rawDft?.plusYears, 0)))),
        plusOptionOwner: rawDft?.plusOptionOwner || 'PLAYER',
        noDemotion: !!rawDft?.noDemotion
      };

      const liveAnnual = Math.max(5000, dft.salUk * 10000 + dft.salCheon * 1000);
      const liveOpt = dft.optUk * 10000 + dft.optCheon * 1000;
      const interestPct = selFa
        ? league.getFAInterest(selFa, {
            years: dft.years,
            annualSalary: liveAnnual,
            optionBonus: liveOpt,
            noDemotion: dft.noDemotion,
            plusYears: dft.plusYears,
            plusOptionOwner: dft.plusOptionOwner
          })
        : 0;

      const offersUsed = fm.userOffersThisTurn || 0;
      const offersLeft = Math.max(0, 2 - offersUsed);
      const failedIds = new Set(fm.userFailedIdsThisTurn || []);
      const selFailedThisTurn = !!(selFa && failedIds.has(selFa.id));
      const isLiveFA = simRuntime.mode === 'LIVE_FA';
      const preFAReSignList = off.preFAReSignList || [];
      const canOfferNow = !userWithdrawn && !isLiveFA && offersLeft > 0 && !selFailedThisTurn && preFAReSignList.length === 0;
      const faSub = uiState.faSub === 'transfers' ? 'transfers' : uiState.faSub === 'finance' ? 'finance' : 'market';
      const transfers = fm.transfers || [];
      const compTransfers = fm.compTransfers || [];
      const deferredList = off.faDeferredList || [];
      const curAITeam = fm.currentAITeamId ? league.getTeam(fm.currentAITeamId) : null;

      const faSubTabs = `
        <div class="seg-tabs mb-6">
          <button class="seg-btn ${faSub === 'market' ? 'active' : ''}" data-action="set-ui" data-key="faSub" data-val="market">💼 FA 시장 (${faPool.length})</button>
          <button class="seg-btn ${faSub === 'transfers' ? 'active' : ''}" data-action="set-ui" data-key="faSub" data-val="transfers">📋 이적 현황 (${transfers.length + compTransfers.length})</button>
          <button class="seg-btn ${faSub === 'finance' ? 'active' : ''}" data-action="set-ui" data-key="faSub" data-val="finance">💰 재정</button>
        </div>
      `;

      if (faSub === 'finance') {
        body = `${faSubTabs}${renderFinanceView(league)}`;
      } else if (faSub === 'transfers') {
        body = `
          ${faSubTabs}
          <div class="card">
            <div class="card-head">
              <div class="card-title">✍️ FA 계약 · 이적 현황 (${transfers.length}건)</div>
            </div>
            ${transfers.map((tr) => {
              const fromT = tr.fromTeamId ? league.getTeam(tr.fromTeamId) : null;
              const toT = tr.toTeamId ? league.getTeam(tr.toTeamId) : null;
              return `
                <div class="player-card-row" data-action="open-player" data-id="${tr.playerId}">
                  <div class="row" style="gap:6px;min-width:0;flex:1">
                    <span class="tag ${tr.faGrade === 'A' ? 'gold' : tr.faGrade === 'B' ? 'blue' : ''}">${tr.faGrade || '자유'}</span>
                    ${renderPosPill(tr.pos)}
                    <div style="min-width:0">
                      <div class="fw-700 row" style="gap:4px">
                        <span class="link-name">${esc(tr.name)}</span>
                        <span class="tag ${tr.isReSign ? '' : 'green'}" style="font-size:9px;padding:0 4px">${tr.isReSign ? '잔류' : '이적'}</span>
                      </div>
                      <div class="fs-11 text-sub row" style="gap:4px">
                        ${fromT ? `${renderTeamLogo(fromT, 13)}<span>${esc(fromT.short)}</span>` : '<span>해외</span>'}
                        <span>→</span>
                        ${toT ? `${renderTeamLogo(toT, 13)}<b>${esc(toT.short)}</b>` : '-'}
                      </div>
                    </div>
                  </div>
                  <div style="text-align:right;flex-shrink:0">
                    <div class="fs-12 fw-700 text-gold num">${tr.years}년 ${(tr.totalVal / 10000).toFixed(1)}억</div>
                    <div class="fs-10 text-dim">${tr.round}R</div>
                  </div>
                </div>
              `;
            }).join('') || '<div class="fs-12 text-dim">아직 성사된 FA 계약이 없습니다.</div>'}
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title">🔄 FA 보상선수 이적 현황 (${compTransfers.length}건)</div>
            </div>
            ${compTransfers.map((ct) => {
              const fromT = ct.fromTeamId ? league.getTeam(ct.fromTeamId) : null;
              const toT = ct.toTeamId ? league.getTeam(ct.toTeamId) : null;
              return `
                <div class="player-card-row" data-action="open-player" data-id="${ct.playerId}">
                  <div class="row" style="gap:6px;min-width:0;flex:1">
                    ${renderPosPill(ct.pos)}
                    <div style="min-width:0">
                      <div class="fw-700 link-name">${esc(ct.name)} <span class="fs-10 text-dim">(${esc(ct.faName)} ${ct.faGrade}등급 보상)</span></div>
                      <div class="fs-11 text-sub row" style="gap:4px">
                        ${fromT ? `${renderTeamLogo(fromT, 13)}<span>${esc(fromT.short)}</span>` : '-'}
                        <span>→</span>
                        ${toT ? `${renderTeamLogo(toT, 13)}<b>${esc(toT.short)}</b>` : '-'}
                      </div>
                    </div>
                  </div>
                  <span class="fs-11 text-gold num">${ct.cash ? `+${(ct.cash / 10000).toFixed(1)}억` : ''}</span>
                </div>
              `;
            }).join('') || '<div class="fs-12 text-dim">아직 보상선수 이적이 없습니다.</div>'}
          </div>

          ${deferredList.length > 0 ? `
            <div class="card">
              <div class="card-head">
                <div class="card-title">⏸️ 이번 시즌 FA 신청 포기 (재수) (${deferredList.length}명)</div>
              </div>
              ${deferredList.map((d) => `
                <div class="row-between fs-12 mb-6 clickable" style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.05)" data-action="open-player" data-id="${d.id}">
                  <span class="row" style="gap:5px">${renderTeamLogo(league.getTeam(d.teamId), 14)} ${renderPosPill(d.pos)} <b class="link-name">${esc(d.name)}</b> <span class="fs-11 text-dim">${d.age}세</span></span>
                  <span class="fs-11 text-sub">${esc(d.reason)} (WAR ${d.prevWar})</span>
                </div>
              `).join('')}
            </div>
          ` : ''}
        `;
      } else if (preFAReSignList.length > 0) {
        disableNext = true;
        nextBlockReason = '소속팀 FA 예정 선수 사전 재계약 여부를 결정해 주세요.';
        body = `
          ${faSubTabs}
          <div class="card gold-border">
            <div class="card-head">
              <div class="card-title text-gold">✍️ 소속팀 FA 사전 재계약 (${preFAReSignList.length}명)</div>
              <button class="btn btn-secondary btn-xs" data-action="release-pre-fa" data-id="">전원 FA 공시</button>
            </div>
            ${preFAReSignList.map((p) => {
              const defSal = Math.round((p.askingSalary || 30000) * 1.15 / 1000) * 1000;
              const defU = Math.floor(defSal / 10000);
              const defC = Math.min(9, Math.max(0, Math.round((defSal % 10000) / 1000)));
              const defY = p.askingYears || 4;
              return `
                <div class="player-card-row" style="cursor:default;flex-direction:column;align-items:stretch;gap:6px">
                  <div class="row-between">
                    <div class="row clickable" style="gap:6px;min-width:0" data-action="open-player" data-id="${p.id}">
                      ${renderPlayerPortrait(p, league.getTeam(league.userTeamId), { size: 36 })}
                      ${renderPosPill(p.pos)}
                      <div style="min-width:0">
                        <div class="fw-700"><span class="link-name">${esc(p.name)}</span> <span class="fs-11 text-dim">${p.age}세 · OVR ${calcOVR(p)}</span> <span class="tag gold">FA ${p.faGrade}</span></div>
                        <div class="fs-11 text-gold">예상 시장가: ${defY}년 / 연 ${fmtMoney(p.askingSalary)}</div>
                      </div>
                    </div>
                  </div>
                  <div class="row" style="flex-wrap:wrap;gap:6px">
                    <select id="prefa-resign-y-${p.id}" class="chip">
                      ${[1, 2, 3, 4, 5, 6].map((y) => `<option value="${y}" ${y === defY ? 'selected' : ''}>${y}년</option>`).join('')}
                    </select>
                    <div class="money-inputs">
                      <input id="prefa-resign-u-${p.id}" type="number" min="0" max="50" value="${defU}" class="input-field money-num" />
                      <span class="fs-11 fw-700">억</span>
                      <input id="prefa-resign-c-${p.id}" type="number" min="0" max="9" value="${defC}" class="input-field money-num" />
                      <span class="fs-11 fw-700">천만</span>
                    </div>
                    <button class="btn btn-primary btn-xs" data-action="pre-fa-resign" data-id="${p.id}">재계약 제안</button>
                    <button class="btn btn-secondary btn-xs" data-action="release-pre-fa" data-id="${p.id}">FA 공시</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else {
        body = `
          ${faSubTabs}
          <div class="card">
            <div class="row-between">
              <div class="card-title">💼 FA 시장 (${fm.round}라운드)</div>
              <div class="row" style="gap:6px">
                ${!userWithdrawn ? `<span class="tag ${offersLeft > 0 ? 'gold' : 'red'}">제안 ${offersLeft}/2</span>` : ''}
              </div>
            </div>
            <div class="chip-row mt-6" style="gap:4px">
              ${(league.getFAPriorityOrder ? league.getFAPriorityOrder() : league.teams.map((x) => x.id)).map((tid, idx) => {
                const t = league.getTeam(tid);
                if (!t) return '';
                const out = withdrawnSet.has(t.id);
                const isTurnNow = isLiveFA && fm.currentAITeamId === t.id;
                const extCnt = league.getRecentExternalFACount ? league.getRecentExternalFACount(t.id, 3) : 0;
                return `<span class="tag ${isTurnNow ? 'blue' : out ? '' : (t.id === league.userTeamId ? 'gold' : 'green')}" style="opacity:${out ? 0.5 : 1}" title="최근 3년 외부FA ${extCnt}명">${idx + 1}.${esc(t.short)} ${isTurnNow ? '진행중' : out ? '철수' : '참여'}</span>`;
              }).join('')}
            </div>
            ${isLiveFA ? `
              <div class="row-between mt-6" style="padding:7px 9px;border-radius:8px;background:rgba(79,142,247,0.14);border:1px solid rgba(79,142,247,0.4)">
                <span class="fs-12 fw-700 text-blue">⏳ ${curAITeam ? `${esc(curAITeam.short)} 구단 FA 협상 진행 중...` : '타 구단 FA 진행 중...'}</span>
                <button class="btn btn-secondary btn-xs" data-action="fast-finish-fa-turn">이번 턴 즉시 완료</button>
              </div>
            ` : !faDone ? (userWithdrawn ? `
              <div class="row mt-6" style="gap:6px">
                <button class="btn btn-primary btn-xs w-full" data-action="step-ai-fa">▶ 남은 타 구단 FA 진행 계속하기</button>
              </div>
            ` : `
              <div class="row mt-6" style="gap:6px">
                <button class="btn ${offersLeft === 0 ? 'btn-primary' : 'btn-secondary'} btn-xs" style="flex:1" data-action="step-ai-fa">다음 턴 (타 구단 진행)</button>
                <button class="btn btn-danger btn-xs" style="flex:1" data-action="withdraw-fa">FA 시장 철수</button>
              </div>
            `) : '<div class="fs-12 text-green fw-700 mt-6">✅ 전 구단 FA 시장 마감 완료! 다음 단계로 이동하세요.</div>'}
            ${(fm.log?.length > 0) ? `
              <div class="draft-log-scroll mt-6" style="max-height:95px">
                ${fm.log.map((line) => `<div class="fs-11 text-sub">${esc(line)}</div>`).join('')}
              </div>
            ` : ''}
          </div>

          ${selFa && !userWithdrawn ? `
            <div class="card gold-border">
              <div class="row-between mb-6" style="align-items:center;gap:8px">
                <div class="row" style="min-width:0;flex:1;gap:7px">
                  ${renderPlayerPortrait(selFa, league.getTeam(selFa.prevTeamId), { size: 42 })}
                  ${renderPosPill(selFa.pos)}
                  <div style="min-width:0;flex:1">
                    <div class="fw-700 row" style="gap:4px;flex-wrap:wrap">
                      <span class="link-name" data-action="open-player" data-id="${selFa.id}">${esc(selFa.name)}</span>
                      <span class="fs-11 text-dim">${selFa.age}세</span>
                      <span class="tag ${selFa.faGrade ? 'gold' : ''}">${selFa.faGrade ? `FA ${selFa.faGrade}` : '등급 없음'}</span>
                      ${selFa.prevTeamId === league.userTeamId ? '<span class="tag green">원소속</span>' : ''}
                      ${selFa.returnedFromOverseas ? '<span class="tag blue">해외복귀</span>' : ''}
                    </div>
                    <div class="fs-11 text-sub">원소속: ${league.getTeam(selFa.prevTeamId)?.short || (selFa.isReleasedFA ? '무소속(방출)' : '해외')} · OVR ${calcOVR(selFa)} · <b>${esc(PLAYER_VALUES[selFa.valueType]?.label || '')}</b></div>
                    ${selFa.faGradeReason ? `<div class="fs-10 text-dim">${esc(selFa.faGradeReason)}</div>` : ''}
                    <div class="fs-11 text-gold">희망: ${selFa.askingYears}년 / 연 ${fmtMoney(selFa.askingSalary)}</div>
                  </div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:5px;flex-shrink:0">
                  <div id="fa-interest-gauge">${renderFAInterestCircle(interestPct)}</div>
                  <button class="btn btn-secondary btn-xs" data-action="open-player" data-id="${selFa.id}">상세</button>
                </div>
              </div>
              <div class="row mt-6" style="flex-wrap:wrap;gap:8px">
                <label class="fs-11 text-sub">기간
                  <select id="fa-years" class="chip" data-action="fa-draft-change" style="margin-left:3px">
                    ${[1, 2, 3, 4, 5, 6].map((y) => `<option value="${y}" ${y === Number(dft.years) ? 'selected' : ''}>${y}년</option>`).join('')}
                  </select>
                </label>
                <div class="money-inputs">
                  <span class="fs-11 text-sub">연봉</span>
                  <input id="fa-sal-uk" type="number" min="0" max="50" value="${dft.salUk}" data-action="fa-draft-change" class="input-field money-num" />
                  <span class="fs-11 fw-700">억</span>
                  <input id="fa-sal-cheon" type="number" min="0" max="9" value="${dft.salCheon}" data-action="fa-draft-change" class="input-field money-num" />
                  <span class="fs-11 fw-700">천만</span>
                </div>
              </div>
              <div class="row mt-6" style="flex-wrap:wrap;gap:8px">
                <div class="money-inputs">
                  <span class="fs-11 text-sub">옵션(연)</span>
                  <input id="fa-opt-uk" type="number" min="0" max="20" value="${dft.optUk}" data-action="fa-draft-change" class="input-field money-num" />
                  <span class="fs-11 fw-700">억</span>
                  <input id="fa-opt-cheon" type="number" min="0" max="9" value="${dft.optCheon}" data-action="fa-draft-change" class="input-field money-num" />
                  <span class="fs-11 fw-700">천만</span>
                </div>
                <label class="fs-11 text-sub">옵션조건
                  <select id="fa-opt-cond" class="chip" data-action="fa-draft-change" style="margin-left:3px">
                    <option value="GAMES" ${(dft.optionCondition || 'GAMES') === 'GAMES' ? 'selected' : ''}>출장 달성</option>
                    <option value="AWARD" ${dft.optionCondition === 'AWARD' ? 'selected' : ''}>수상/타이틀</option>
                  </select>
                </label>
                <label class="fs-11 text-sub">+n계약
                  <select id="fa-plus" class="chip" data-action="fa-draft-change" style="margin-left:3px">
                    <option value="0" ${Number(dft.plusYears) === 0 ? 'selected' : ''}>없음</option>
                    <option value="1" ${Number(dft.plusYears) === 1 ? 'selected' : ''}>+1년</option>
                    <option value="2" ${Number(dft.plusYears) === 2 ? 'selected' : ''}>+2년</option>
                  </select>
                </label>
                <label class="fs-11 text-sub">발동권
                  <select id="fa-plus-owner" class="chip" data-action="fa-draft-change" style="margin-left:3px">
                    <option value="PLAYER" ${dft.plusOptionOwner === 'PLAYER' ? 'selected' : ''}>선수 옵션</option>
                    <option value="MUTUAL" ${dft.plusOptionOwner === 'MUTUAL' ? 'selected' : ''}>상호 옵션</option>
                    <option value="CLUB" ${dft.plusOptionOwner === 'CLUB' ? 'selected' : ''}>구단 옵션</option>
                  </select>
                </label>
                <label class="fs-11 text-sub row" style="gap:4px">
                  <input id="fa-nodemotion" type="checkbox" ${dft.noDemotion ? 'checked' : ''} data-action="fa-draft-change" /> 2군거부권
                </label>
              </div>
              <button class="btn btn-primary btn-sm w-full mt-10" ${!canOfferNow ? 'disabled' : ''} data-action="bid-fa" data-id="${selFa.id}">
                ${isLiveFA ? '타 구단 FA 진행 중...' : selFailedThisTurn ? '이번 턴 거절됨 (다음 턴 재도전 가능)' : offersLeft <= 0 ? '이번 턴 제안 완료 (2/2)' : `계약 제안 (잔여 ${offersLeft}/2)`}
              </button>
            </div>
          ` : ''}

          <div class="card" style="padding:8px">
            <div class="table-wrap">
              <table class="stat-table">
                <thead><tr><th class="left">등급</th><th class="left">선수</th><th>원소속</th><th>나이</th><th>오버롤</th><th>잠재력</th><th>희망조건</th></tr></thead>
                <tbody>
                  ${faPool.map((p) => `
                    <tr class="clickable ${p.id === selectedFaId ? 'highlight-user' : ''}" data-action="select-fa" data-id="${p.id}">
                      <td class="left"><span class="tag ${p.faGrade === 'A' ? 'gold' : p.faGrade === 'B' ? 'blue' : ''}">${p.faGrade || '없음'}</span></td>
                      <td class="left fw-700">${esc(p.name)} <span class="text-dim fs-11">${p.pos}</span>${p.returnedFromOverseas ? ' <span class="tag blue" style="font-size:9px;padding:0 4px">복귀</span>' : ''}</td>
                      <td>${esc(league.getTeam(p.prevTeamId)?.short || (p.isReleasedFA ? '무소속' : '해외'))}</td>
                      <td>${p.age}</td><td class="fw-700">${calcOVR(p)}</td><td>${renderPotential(p.potentialTier)}</td>
                      <td>${p.askingYears}년/${fmtMoney(p.askingSalary)}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="7" class="left text-dim">남은 FA 선수가 없습니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
    }
  } else if (phaseInfo.id === 'SPRING_CAMP') {
    const reps = off.springReport || [];
    const showAll = !!uiState.springShowAll;
    const displayReps = showAll ? reps : reps.slice(0, 10);
    let springCaptainCard = '';
    if (!league.hasTeamCaptain(league.userTeamId)) {
      disableNext = true;
      nextBlockReason = '팀 캡틴을 지정해야 새 시즌을 개막할 수 있습니다.';
      springCaptainCard = renderCaptainCheckCard('© 팀 캡틴 지정 필수');
    }
    body = `
      ${springCaptainCard}
      <div class="card">
        <div class="card-head">
          <div class="card-title">🌴 ${league.year + 1} 스프링캠프 육성 리포트</div>
          ${reps.length > 10 ? `
            <button class="btn btn-secondary btn-xs" data-action="toggle-spring-all">
              ${showAll ? 'TOP 10만 보기' : `모두 보기 (${reps.length}명)`}
            </button>
          ` : ''}
        </div>
        ${displayReps.map((r) => `
          <div class="row-between fs-12 mb-6" style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
            <span>${renderPosPill(r.pos)} <b>${esc(r.name)}</b> (${r.age}세)</span>
            <span>
              <span class="num text-sub">${r.oldOvr} → <b>${r.newOvr}</b></span>
              <span class="tag ${r.diff > 0 ? 'green' : 'red'}">${r.diff > 0 ? '+' : ''}${r.diff} ${r.label}</span>
            </span>
          </div>
        `).join('') || '<div class="fs-12 text-dim">큰 능력치 변동은 없었습니다.</div>'}
      </div>
    `;
  }

  return `
    ${header}
    ${body}
    ${hideNextBtn ? '' : `
      ${disableNext && nextBlockReason ? `<div class="fs-11 text-red mb-6" style="text-align:center;font-weight:700">🔒 ${esc(nextBlockReason)}</div>` : ''}
      <button class="btn btn-primary w-full mt-6" ${disableNext ? 'disabled' : ''} data-action="next-offseason-step">${esc(nextBtnLabel)}</button>
    `}
  `;
}

// --- 감독실 ---
function renderManagerOffice(league, inOffseason = false, uiState = {}) {
  const cur = league.getTeamManager(league.userTeamId);
  const freeMgrs = league.managers.filter((m) => !m.teamId).sort((a, b) => (b.tactics + b.dev + b.bullpen) - (a.tactics + a.dev + a.bullpen));
  const showAllMgr = !!uiState?.mgrShowAll;
  const displayMgrs = showAllMgr ? freeMgrs : freeMgrs.slice(0, 10);
  const severance = cur && cur.contractYears > 0 ? cur.salary * cur.contractYears : 0;

  return `
    <div class="card ${cur ? '' : 'gold-border'}">
      <div class="card-head">
        <div class="card-title">🧢 현재 현장 감독</div>
        ${cur ? `<span class="tag gold">${esc(cur.styleName)}</span>` : '<span class="tag red">공석 (선임 가능)</span>'}
      </div>
      ${cur ? `
        <div class="row-between mb-6" style="gap:8px;align-items:flex-start">
          <div style="min-width:0;flex:1">
            <div class="row" style="gap:5px;flex-wrap:wrap">
              <strong class="link-name clickable" style="font-size:16px" data-action="open-manager" data-id="${cur.id}">${esc(cur.name)} 감독</strong>
              <span class="fs-11 text-sub">${cur.age}세</span>
              ${cur.isFormerPlayer ? '<span class="tag gold">KBO 선수 출신</span>' : ''}
              ${cur.isFormerPlayer && (cur.careerW + cur.careerL === 0) ? '<span class="tag green">신인 감독</span>' : ''}
            </div>
            ${cur.playerCareerSummary ? `<div class="fs-11 text-gold mt-6">${esc(cur.playerCareerSummary)}</div>` : ''}
            <div class="fs-11 text-sub">${esc(cur.styleDesc)}</div>
          </div>
          <div class="text-sub fs-11" style="text-align:right;flex-shrink:0;white-space:nowrap">연봉 ${fmtMoney(cur.salary)}<br>${(cur.contractYears || 0) <= 0 ? '<span class="text-red fw-700">계약 만료 (0년)</span>' : `계약 ${cur.contractYears}년 남음`}</div>
        </div>
        <div class="attr-grid">
          ${renderAttrBar('경기 작전', cur.tactics)}
          ${renderAttrBar('유망주 육성', cur.dev)}
          ${renderAttrBar('불펜 관리', cur.bullpen)}
          ${renderAttrBar('타격 조련', cur.battingFocus)}
          ${renderAttrBar('투수 조련', cur.pitchingFocus)}
          ${renderAttrBar('유망주 기용성향', cur.youthBias)}
        </div>
        <div class="row-between fs-11 text-sub mt-10" style="gap:6px;flex-wrap:wrap">
          <span>통산: ${cur.careerW}승 ${cur.careerL}패 · 우승 ${cur.championships}회</span>
          <div class="row" style="gap:6px">
            ${(cur.contractYears || 0) <= 0 ? '<button class="btn btn-primary btn-xs" data-action="renew-manager">재계약 (3년)</button>' : ''}
            <button class="btn btn-danger btn-xs" data-action="fire-manager">
              ${severance > 0 ? '계약 파기' : '계약 포기'}
            </button>
          </div>
        </div>
      ` : '<div class="fs-12 text-green">현재 감독이 공석입니다. 아래 후보 중 1명을 선임할 수 있습니다.</div>'}
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">📋 선임 가능 감독 후보 (${freeMgrs.length}명)</div>
        ${freeMgrs.length > 10
          ? `<button class="btn btn-secondary btn-xs" data-action="toggle-mgr-all">${showAllMgr ? '10명만 보기' : `전체 보기 (${freeMgrs.length}명)`}</button>`
          : `<span class="card-sub">${cur ? '기존 계약 해지 후 선임 가능' : '3년 계약'}</span>`}
      </div>
      ${cur ? '<div class="fs-11 text-red mb-6">⚠️ 기존 감독과의 계약이 유지 중입니다. 중도 파기(위약금·신뢰도 페널티) 또는 계약 만료 후에만 새 감독을 선임할 수 있습니다.</div>' : ''}
      ${displayMgrs.map((m) => `
        <div class="player-card-row" style="cursor:default">
          <div style="min-width:0;flex:1">
            <div class="row" style="flex-wrap:wrap;gap:4px">
              <strong class="link-name clickable" data-action="open-manager" data-id="${m.id}">${esc(m.name)}</strong>
              <span class="tag blue">${esc(m.styleName)}</span>
              ${m.isFormerPlayer ? '<span class="tag gold">KBO 선수 출신</span>' : ''}
              ${m.isFormerPlayer && (m.careerW + m.careerL === 0) ? '<span class="tag green">신인 감독</span>' : ''}
              <span class="fs-11 text-dim">${m.age}세</span>
            </div>
            ${m.playerCareerSummary ? `<div class="fs-11 text-gold mt-6">${esc(m.playerCareerSummary)}</div>` : ''}
            <div class="fs-11 text-sub mt-6 num">작전 ${m.tactics} · 육성 ${m.dev} · 불펜 ${m.bullpen} · 성향 ${m.youthBias} · ${fmtMoney(m.salary)}</div>
          </div>
          <button class="btn btn-primary btn-xs" ${cur ? 'disabled' : ''} data-action="hire-manager" data-id="${m.id}">선임</button>
        </div>
      `).join('')}
    </div>
  `;
}

// --- 트레이드 센터 (괄호 문구 제거!) ---
function renderTradeCenter(league, uiState) {
  const rivals = league.teams.filter((t) => t.id !== league.userTeamId);
  const partnerId = (uiState.tradePartnerId && rivals.some((t) => t.id === uiState.tradePartnerId))
    ? uiState.tradePartnerId
    : rivals[0].id;
  const thirdTeamId = (uiState.tradeThirdTeamId && uiState.tradeThirdTeamId !== partnerId && rivals.some((t) => t.id === uiState.tradeThirdTeamId))
    ? uiState.tradeThirdTeamId
    : '';

  // #36 캡틴·외국인·타팀 이적 선수가 선택 목록에 고착되는 버그 자동 정화!
  const isValidTradeId = (id, teamId) => {
    const p = league.getPlayer(id);
    if (!p || p.teamId !== teamId) return false;
    if (p.isForeign || p.isAsiaQuarter) return false;
    if (league.isPlayerCaptain?.(p.id, teamId)) return false;
    return true;
  };
  uiState.tradeUserIds = (uiState.tradeUserIds || []).filter((id) => isValidTradeId(id, league.userTeamId));
  uiState.tradePartnerIds = (uiState.tradePartnerIds || []).filter((id) => isValidTradeId(id, partnerId));
  uiState.tradeThirdIds = thirdTeamId ? (uiState.tradeThirdIds || []).filter((id) => isValidTradeId(id, thirdTeamId)) : [];

  const userSel = new Set(uiState.tradeUserIds);
  const partnerSel = new Set(uiState.tradePartnerIds);
  const thirdSel = new Set(uiState.tradeThirdIds);
  uiState.tradeUserPicks = (uiState.tradeUserPicks || []).filter((pk) => !league.hasOwnDraftPick || league.hasOwnDraftPick(league.userTeamId, pk));
  uiState.tradePartnerPicks = (uiState.tradePartnerPicks || []).filter((pk) => !league.hasOwnDraftPick || league.hasOwnDraftPick(partnerId, pk));
  const userPicks = new Set(uiState.tradeUserPicks);
  const partnerPicks = new Set(uiState.tradePartnerPicks);
  const cashVal = Number(uiState.tradeCash || 0);
  const tradeDeadline = league.getTradeDeadlineDay ? league.getTradeDeadlineDay() : 100;
  const isDeadlineDay = league.phase === 'REGULAR' && league.currentDay >= tradeDeadline;
  const isPastTradeDeadline = (league.phase === 'REGULAR' && league.currentDay > tradeDeadline) || league.phase === 'POSTSEASON';

  const activeNegs = (league.pendingTrades || []).filter((n) => n.status !== 'COMPLETED').slice(0, 6);
  const hasActiveTradeReq = !uiState.counteringNegId && (league.pendingTrades || []).some((n) => ['PENDING', 'ACCEPTED', 'COUNTER'].includes(n.status));
  const incomingOffers = (league.incomingTradeOffers || []).filter((o) => o.status === 'OPEN');
  const userPlayers = league.getTeamPlayers(league.userTeamId).sort((a, b) => calcOVR(b) - calcOVR(a));
  const partnerPlayers = league.getTeamPlayers(partnerId).sort((a, b) => calcOVR(b) - calcOVR(a));
  const thirdPlayers = thirdTeamId ? league.getTeamPlayers(thirdTeamId).sort((a, b) => calcOVR(b) - calcOVR(a)) : [];

  const standings = league.getStandings();
  const partnerRank = standings.findIndex((t) => t.id === partnerId) + 1;
  const partnerWindow = partnerRank <= 4 ? 'CONTEND' : partnerRank >= 8 ? 'REBUILD' : 'BALANCED';
  const partnerWindowLabel = partnerWindow === 'CONTEND' ? '윈나우' : partnerWindow === 'REBUILD' ? '리빌딩' : '전력균형';

  const uPlayerVal = [...userSel].reduce((s, id) => s + (league.getPlayer(id) ? evaluateTradeValue(league.getPlayer(id), partnerWindow) : 0), 0);
  const uPickVal = [...userPicks].reduce((s, pk) => s + (TRADE_PICK_VALUE[pk] || 0), 0);
  const uCashVal = Math.round(Math.max(0, cashVal) / 1000);
  const uVal = uPlayerVal + uPickVal + uCashVal;

  const pPlayerVal = [...partnerSel, ...thirdSel].reduce((s, id) => s + (league.getPlayer(id) ? evaluateTradeValue(league.getPlayer(id), partnerWindow) : 0), 0);
  const pPickVal = [...partnerPicks].reduce((s, pk) => s + (TRADE_PICK_VALUE[pk] || 0), 0);
  const pCashVal = Math.round(Math.max(0, -cashVal) / 1000);
  const pVal = pPlayerVal + pPickVal + pCashVal;

  const renderTradePlayerRow = (p, teamId, isSelected, actionName) => {
    const isForeignBlock = Boolean(p.isForeign || p.isAsiaQuarter);
    const isCapBlock = Boolean(league.isPlayerCaptain?.(p.id, teamId));
    const blocked = isForeignBlock || isCapBlock;
    const blockLabel = isCapBlock ? '주장 불가' : (p.isAsiaQuarter ? '아시아쿼터 불가' : '외국인 불가');
    return `
      <div class="player-card-row ${isSelected ? 'selected' : ''}" style="cursor:default;${blocked ? 'opacity:0.55' : ''}">
        <div class="row clickable" style="gap:6px;flex:1;min-width:0" data-action="open-player" data-id="${p.id}">
          ${renderPlayerPortrait(p, league.getTeam(teamId), { size: 32 })}
          ${renderPosPill(p.pos)}
          <div style="min-width:0">
            <div class="fw-700"><span class="link-name">${esc(p.name)}</span> <span class="fs-11 text-dim">${p.age}세</span> ${p.tradeRequested ? '<span class="tag red">요청</span>' : ''} ${blocked ? `<span class="tag red">${blockLabel}</span>` : ''}</div>
            <div class="fs-11 num text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${fmtMoney(p.salary)}</div>
          </div>
        </div>
        <button type="button" class="trade-check-btn ${isSelected ? 'checked' : ''}" ${blocked ? 'disabled' : `data-action="${actionName}" data-id="${p.id}"`} title="${blocked ? blockLabel : '트레이드 선택'}">✓</button>
      </div>
    `;
  };

  const tradeSub = uiState.tradeSub || 'make';
  const allTrades = league.tradeHistory || [];
  const tradeSubBar = `
    <div class="seg-tabs">
      <button class="seg-btn ${tradeSub === 'make' ? 'active' : ''}" data-action="set-ui" data-key="tradeSub" data-val="make">트레이드 진행</button>
      <button class="seg-btn ${tradeSub === 'history' ? 'active' : ''}" data-action="set-ui" data-key="tradeSub" data-val="history">역대 트레이드 (${allTrades.length})</button>
    </div>
  `;

  if (tradeSub === 'history') {
    const selTeam = uiState.tradeHistTeamId || 'ALL';
    const filteredTrades = selTeam === 'ALL'
      ? allTrades
      : allTrades.filter((tr) => (tr.teamIds || []).includes(selTeam));
    const countByTeam = (tid) => allTrades.filter((tr) => (tr.teamIds || []).includes(tid)).length;
    const tradeLimit = uiState.tradeHistLimit === 'ALL' ? filteredTrades.length : Math.max(10, Number(uiState.tradeHistLimit || 10));
    const shownTrades = filteredTrades.slice(0, tradeLimit);
    const remainCount = Math.max(0, filteredTrades.length - shownTrades.length);

    return `
      ${tradeSubBar}
      <div class="card">
        <div class="card-head">
          <div class="card-title">📜 역대 트레이드 기록</div>
          <span class="tag gold">${filteredTrades.length}건</span>
        </div>
        <div class="chip-row">
          <button class="chip ${selTeam === 'ALL' ? 'active' : ''}" data-action="set-ui" data-key="tradeHistTeamId" data-val="ALL">총 트레이드 (${allTrades.length})</button>
          ${league.teams.map((t) => `
            <button class="chip ${selTeam === t.id ? 'active' : ''}" data-action="set-ui" data-key="tradeHistTeamId" data-val="${t.id}">
              ${renderTeamLogo(t, 13)} ${esc(t.short)} ${countByTeam(t.id)}
            </button>
          `).join('')}
        </div>
        ${shownTrades.length > 0 ? shownTrades.map((tr) => {
          const involvesUser = (tr.teamIds || []).includes(league.userTeamId);
          const phaseTxt = tr.phase === 'REGULAR' ? `${tr.day}경기차` : tr.phase === 'POSTSEASON' ? '가을야구' : '스토브리그';
          return `
            <div class="player-card-row" style="cursor:default;flex-direction:column;align-items:stretch;gap:5px">
              <div class="row-between">
                <span class="fs-11 fw-700 text-sub">${tr.year}년 · ${phaseTxt}</span>
                <div class="row" style="gap:4px">
                  ${(tr.sides || []).length >= 3 ? '<span class="tag gold">삼각</span>' : ''}
                  <span class="tag ${involvesUser ? 'gold' : 'blue'}">${involvesUser ? '우리 구단' : '타 구단'}</span>
                </div>
              </div>
              <div class="stack" style="gap:4px">
                ${(tr.sides || []).map((sd) => {
                  const tm = league.getTeam(sd.teamId);
                  const items = [];
                  for (const rp of sd.received || []) {
                    items.push(`<span class="link-name" data-action="open-player" data-id="${rp.id}"><b>${esc(rp.name)}</b>(${rp.pos}, OVR ${rp.ovr || '-'})</span>`);
                  }
                  for (const pk of sd.picks || []) {
                    const drafted = league.resolveTradePickPlayer ? league.resolveTradePickPlayer(tr, sd, pk) : (sd.pickPlayers?.[pk] || null);
                    if (drafted?.id) {
                      items.push(`<span class="link-name text-gold fw-700" data-action="open-player" data-id="${drafted.id}" title="${esc(drafted.name || '')}${drafted.pos ? `(${drafted.pos})` : ''} 지명">${esc(pk)} 지명권</span>`);
                    } else {
                      items.push(`<span class="text-gold fw-700">${esc(pk)} 지명권</span>`);
                    }
                  }
                  if (sd.cash > 0) items.push(`<span class="text-green fw-700">현금 ${fmtMoney(sd.cash)}</span>`);
                  return `
                    <div class="fs-11" style="background:#0a111e;border:1px solid var(--border);border-radius:7px;padding:5px 8px">
                      <span class="row" style="display:inline-flex;gap:4px;vertical-align:middle">${renderTeamLogo(tm, 14)}<b class="${sd.teamId === league.userTeamId ? 'text-gold' : ''}">${esc(tm?.short || sd.teamShort || '')}</b></span>
                      <span class="text-dim"> 영입: </span>
                      ${items.length ? items.join(', ') : '<span class="text-dim">-</span>'}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }).join('') : '<div class="fs-12 text-dim">아직 성사된 트레이드 기록이 없습니다.</div>'}
        ${filteredTrades.length > 10 ? `
          <div class="row mt-10" style="gap:6px">
            ${remainCount > 0 ? `
              <button class="btn btn-secondary btn-xs" style="flex:1" data-action="trade-hist-more">10개 더 보기 (${Math.min(10, remainCount)}건)</button>
              <button class="btn btn-primary btn-xs" style="flex:1" data-action="trade-hist-all">전체 보기 (${filteredTrades.length}건)</button>
            ` : `
              <button class="btn btn-secondary btn-xs w-full" data-action="trade-hist-reset">최근 10개만 보기</button>
            `}
          </div>
        ` : ''}
      </div>
    `;
  }

  return `
    ${tradeSubBar}
    ${incomingOffers.length > 0 ? `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title text-gold">📩 타 구단 트레이드 제안 (${incomingOffers.length})</div>
          <span class="tag gold">답변 대기</span>
        </div>
        ${incomingOffers.map((o) => {
          const pTeam = league.getTeam(o.partnerId);
          const askPlayers = (o.userPlayerIds || []).map((id) => league.getPlayer(id)).filter(Boolean);
          const givePlayers = (o.partnerPlayerIds || []).map((id) => league.getPlayer(id)).filter(Boolean);
          return `
            <div class="player-card-row" style="cursor:default;flex-direction:column;align-items:stretch">
              <div class="row-between">
                <strong class="row" style="gap:5px">${renderTeamLogo(pTeam, 16)}<span>${esc(pTeam?.fullName || '')} 제안</span></strong>
                <span class="tag blue">${o.daysLeft || 1}일 남음</span>
              </div>
              <div class="fs-11 text-sub mt-6">${esc(o.message)}</div>
              <div class="fs-11 mt-6" style="background:#0a111e;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                <div><span class="text-red fw-700">요구 (보냄):</span> ${askPlayers.map((p) => `<span class="link-name" data-action="open-player" data-id="${p.id}"><b>${esc(p.name)}</b>(${p.pos}, ${p.age}세, OVR ${calcOVR(p)})</span>`).join(', ')}</div>
                <div class="mt-6"><span class="text-green fw-700">제시 (받음):</span> ${givePlayers.map((p) => `<span class="link-name" data-action="open-player" data-id="${p.id}"><b>${esc(p.name)}</b>(${p.pos}, ${p.age}세, OVR ${calcOVR(p)}, 잠재 ${p.potentialTier})</span>`).join(', ')}${o.partnerPicks?.length ? ` + ${o.partnerPicks.join(',')} 지명권` : ''}</div>
              </div>
              <div class="row mt-6" style="justify-content:flex-end;gap:5px">
                <button class="btn btn-green btn-xs" data-action="accept-incoming-trade" data-id="${o.id}">수락</button>
                ${!isDeadlineDay ? `<button class="btn btn-primary btn-xs" data-action="counter-incoming-trade" data-id="${o.id}">카운터</button>` : ''}
                <button class="btn btn-danger btn-xs" data-action="reject-incoming-trade" data-id="${o.id}">거절</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    ${activeNegs.length > 0 ? `
      <div class="card gold-border">
        <div class="card-title mb-6">📨 진행 중인 트레이드 협상함 (${activeNegs.length})</div>
        ${activeNegs.map((n) => {
          const pName = league.getTeam(n.partnerId)?.short || '';
          const statusTag = n.status === 'PENDING' ? `<span class="tag blue">검토 중 (${n.daysLeft}일 남음)</span>`
            : n.status === 'ACCEPTED' ? '<span class="tag green">수락됨!</span>'
            : n.status === 'COUNTER' ? `<span class="tag gold">역제안 (${n.counterCount || 1}차)</span>`
            : '<span class="tag red">결렬됨</span>';
          const co = n.counterOffer;
          const coBtnLabel = co?.type === 'PICK'
            ? `역제안 수락 (+${co.addPick} 지명권)`
            : co?.type === 'PLAYER'
              ? `역제안 수락 (+${esc(co.addPlayerName)})`
              : `역제안 수락 (+${fmtMoney(co?.addCash ?? n.counterCashAdd)})`;
          return `
            <div class="player-card-row" style="cursor:default;flex-direction:column;align-items:stretch">
              <div class="row-between"><strong>${esc(pName)}${n.thirdTeamId ? `·${esc(league.getTeam(n.thirdTeamId)?.short)}` : ''} 협상</strong>${statusTag}</div>
              <div class="fs-11 text-sub">${esc(n.responseMsg)}</div>
              <div class="row mt-6" style="justify-content:flex-end;flex-wrap:wrap;gap:4px">
                ${n.status === 'ACCEPTED' ? `<button class="btn btn-green btn-xs" data-action="finalize-trade" data-id="${n.id}" data-counter="0">최종 체결</button>` : ''}
                ${n.status === 'COUNTER' ? `
                  <button class="btn btn-primary btn-xs" data-action="finalize-trade" data-id="${n.id}" data-counter="1">${coBtnLabel}</button>
                  ${!isDeadlineDay ? `<button class="btn btn-secondary btn-xs" data-action="load-counter-trade" data-id="${n.id}">수정 역제안</button>` : ''}
                ` : ''}
                <button class="btn btn-secondary btn-xs" data-action="cancel-trade" data-id="${n.id}">${n.status === 'REJECTED' ? '닫기' : '협상 철회'}</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    <div class="card">
      <div class="card-head">
        <div class="card-title">🔁 트레이드 협상 제안</div>
        <span class="tag ${partnerWindow === 'CONTEND' ? 'gold' : partnerWindow === 'REBUILD' ? 'blue' : ''}">${esc(league.getTeam(partnerId)?.short || '')}: ${partnerWindowLabel}</span>
      </div>
      ${uiState.counteringNegId ? `
        <div class="row-between mb-6" style="padding:6px 8px;border-radius:8px;background:rgba(234,185,91,0.12);border:1px solid rgba(234,185,91,0.4)">
          <span class="fs-11 text-gold fw-700">✏️ 역제안 수정 중 — 아래 조건을 조정해 재제안하세요</span>
          <button class="btn btn-secondary btn-xs" data-action="cancel-counter-edit">취소</button>
        </div>
      ` : ''}
      <div class="row mb-6">
        <select class="chip" style="flex:1" data-action="change-trade-partner">
          ${rivals.map((t) => `<option value="${t.id}" ${t.id === partnerId ? 'selected' : ''}>상대1: ${esc(t.fullName)}</option>`).join('')}
        </select>
        <select class="chip" style="flex:1" data-action="change-trade-third">
          <option value="">삼각 트레이드 없음</option>
          ${rivals.filter((t) => t.id !== partnerId).map((t) => `<option value="${t.id}" ${t.id === thirdTeamId ? 'selected' : ''}>상대2: ${esc(t.fullName)}</option>`).join('')}
        </select>
      </div>

      <div class="row-between fs-11 mb-6">
        <span>우리 지명권 추가:</span>
        <div class="row" style="gap:4px">
          ${['1R', '2R', '3R'].map((pk) => {
            const owned = !league.hasOwnDraftPick || league.hasOwnDraftPick(league.userTeamId, pk);
            return owned
              ? `<button class="chip ${userPicks.has(pk) ? 'active' : ''}" data-action="toggle-trade-upick" data-val="${pk}">${pk}</button>`
              : `<button class="chip" disabled style="opacity:0.35;text-decoration:line-through;cursor:not-allowed">${pk}</button>`;
          }).join('')}
        </div>
      </div>
      ${(() => {
        const acquired = [];
        for (const [origTid, pkMap] of Object.entries(league.draftPickOwnership || {})) {
          if (origTid === league.userTeamId || !pkMap) continue;
          const origShort = league.getTeam(origTid)?.short || origTid;
          for (const pk of ['1R', '2R', '3R']) {
            if (pkMap[pk] === league.userTeamId) acquired.push(`${origShort} ${pk}`);
          }
        }
        return acquired.length > 0
          ? `<div class="fs-11 text-gold mb-6">획득한 타구단 지명권: <b>${esc(acquired.join(', '))}</b></div>`
          : '';
      })()}
      <div class="row-between fs-11 mb-6">
        <span>상대 지명권 요청:</span>
        <div class="row" style="gap:4px">
          ${['1R', '2R', '3R'].map((pk) => {
            const owned = !league.hasOwnDraftPick || league.hasOwnDraftPick(partnerId, pk);
            return owned
              ? `<button class="chip ${partnerPicks.has(pk) ? 'active' : ''}" data-action="toggle-trade-ppick" data-val="${pk}">${pk}</button>`
              : `<button class="chip" disabled style="opacity:0.35;text-decoration:line-through;cursor:not-allowed">${pk}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="row-between fs-11 mb-6" style="flex-wrap:wrap;gap:6px">
        <span>현금 포함:</span>
        <div class="money-inputs">
          <select id="trade-cash-dir" class="chip" data-action="input-trade-cash" style="padding:3px 7px">
            <option value="send" ${cashVal >= 0 ? 'selected' : ''}>현금 보냄</option>
            <option value="recv" ${cashVal < 0 ? 'selected' : ''}>현금 받음</option>
          </select>
          <input id="trade-cash-uk" type="number" min="0" max="30" value="${Math.floor(Math.abs(cashVal) / 10000)}" data-action="input-trade-cash" class="input-field money-num" />
          <span class="fs-11 fw-700">억</span>
          <input id="trade-cash-cheon" type="number" min="0" max="9" value="${Math.min(9, Math.round((Math.abs(cashVal) % 10000) / 1000))}" data-action="input-trade-cash" class="input-field money-num" />
          <span class="fs-11 fw-700">천만</span>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:1fr 1fr">
        <div class="kpi-box">
          <div class="kpi-label">보내는 총 가치 (${userSel.size}명)</div>
          <div class="kpi-val num">${uVal} <span class="fs-11 text-dim">총점</span></div>
          <div class="fs-11 text-dim">선수 ${uPlayerVal} + 픽 ${uPickVal} + 현금 ${uCashVal}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">받는 총 가치 (${partnerSel.size + thirdSel.size}명)</div>
          <div class="kpi-val num gold">${pVal} <span class="fs-11 text-dim">총점</span></div>
          <div class="fs-11 text-dim">선수 ${pPlayerVal} + 픽 ${pPickVal} + 현금 ${pCashVal}</div>
        </div>
      </div>
      <button class="btn btn-primary w-full mt-10" ${(isPastTradeDeadline || hasActiveTradeReq) ? 'disabled' : ''} data-action="submit-trade">
        ${isPastTradeDeadline ? '트레이드 마감' : uiState.counteringNegId ? '수정 역제안 보내기' : hasActiveTradeReq ? '진행 중인 트레이드 협상 있음' : '협상 제안'}
      </button>
    </div>

    ${(() => {
      const rTab = (uiState.tradeRosterTab === 'third' && !thirdTeamId) ? 'partner' : (uiState.tradeRosterTab || 'user');
      const rFilter = uiState.tradeRosterFilter || 'ALL';
      const applyFilter = (arr) => arr.filter((p) => {
        if (rFilter === 'L1') return p.rosterLevel === 1;
        if (rFilter === 'L2') return p.rosterLevel !== 1;
        if (rFilter === 'P') return isPitcher(p.pos);
        if (rFilter === 'B') return !isPitcher(p.pos);
        return true;
      });
      const activeTeamId = rTab === 'user' ? league.userTeamId : rTab === 'partner' ? partnerId : thirdTeamId;
      const activePlayers = applyFilter(rTab === 'user' ? userPlayers : rTab === 'partner' ? partnerPlayers : thirdPlayers);
      const activeSel = rTab === 'user' ? userSel : rTab === 'partner' ? partnerSel : thirdSel;
      const activeAction = rTab === 'user' ? 'toggle-trade-user' : rTab === 'partner' ? 'toggle-trade-partner' : 'toggle-trade-third';
      const myTeamShort = league.getTeam(league.userTeamId)?.short || '우리팀';
      const pTeamShort = league.getTeam(partnerId)?.short || '상대팀';
      const t3Short = thirdTeamId ? (league.getTeam(thirdTeamId)?.short || '상대2') : '';
      const selSummaryChips = [
        ...[...userSel].map((id) => {
          const p = league.getPlayer(id);
          return p ? `<button class="tag red" data-action="toggle-trade-user" data-id="${id}">보냄: ${esc(p.name)} ✕</button>` : '';
        }),
        ...[...partnerSel].map((id) => {
          const p = league.getPlayer(id);
          return p ? `<button class="tag green" data-action="toggle-trade-partner" data-id="${id}">받음: ${esc(p.name)} ✕</button>` : '';
        }),
        ...[...thirdSel].map((id) => {
          const p = league.getPlayer(id);
          return p ? `<button class="tag blue" data-action="toggle-trade-third" data-id="${id}">받음: ${esc(p.name)} ✕</button>` : '';
        })
      ].filter(Boolean).join('');

      return `
        <div class="card">
          ${selSummaryChips ? `<div class="chip-row mb-6" style="gap:4px">${selSummaryChips}</div>` : ''}
          <div class="seg-tabs mb-6">
            <button class="seg-btn ${rTab === 'user' ? 'active' : ''}" data-action="set-ui" data-key="tradeRosterTab" data-val="user">${esc(myTeamShort)} 로스터 (${userSel.size})</button>
            <button class="seg-btn ${rTab === 'partner' ? 'active' : ''}" data-action="set-ui" data-key="tradeRosterTab" data-val="partner">${esc(pTeamShort)} 로스터 (${partnerSel.size})</button>
            ${thirdTeamId ? `<button class="seg-btn ${rTab === 'third' ? 'active' : ''}" data-action="set-ui" data-key="tradeRosterTab" data-val="third">${esc(t3Short)} (${thirdSel.size})</button>` : ''}
          </div>
          <div class="chip-row mb-6">
            ${[['ALL', '전체'], ['L1', '1군'], ['L2', '2군'], ['P', '투수'], ['B', '타자']].map(([k, lbl]) => `
              <button class="chip ${rFilter === k ? 'active' : ''}" data-action="set-ui" data-key="tradeRosterFilter" data-val="${k}">${lbl}</button>
            `).join('')}
          </div>
          ${activePlayers.map((p) => renderTradePlayerRow(p, activeTeamId, activeSel.has(p.id), activeAction)).join('') || '<div class="fs-12 text-dim">해당 조건의 선수가 없습니다.</div>'}
        </div>
      `;
    })()}
  `;
}

// --- 재정 & 샐러리캡 ---
function renderFinanceView(league) {
  const t = league.getTeam(league.userTeamId);
  const players = league.getTeamPlayers(league.userTeamId).sort((a, b) => b.salary - a.salary);
  const cap = league.getTeamCapStatus(league.userTeamId);
  const salBench = league.getSalaryBenchmark();
  const capPct = Math.min(100, Math.round((cap.capPayroll / Math.max(1, cap.ceiling)) * 100));
  const lbEligible = players.filter((p) => isLarryBirdEligible(p, league.userTeamId));

  return `
    <div class="card ${cap.overAmount > 0 ? 'gold-border' : ''}">
      <div class="card-head">
        <div class="card-title">💰 샐러리캡 & 구단 재정 (${league.year})</div>
        ${cap.consecutiveViolations > 0 ? `<span class="tag red">${cap.consecutiveViolations}회 연속 위반</span>` : '<span class="tag green">정상 준수</span>'}
      </div>

      <div class="kpi-grid">
        <div class="kpi-box"><div class="kpi-label">캡 하한선</div><div class="kpi-val num" style="font-size:12px">${fmtMoneyExact(cap.floor)}</div></div>
        <div class="kpi-box"><div class="kpi-label">적용 팀 연봉</div><div class="kpi-val num ${cap.overAmount > 0 ? 'red' : 'gold'}" style="font-size:12px">${fmtMoneyExact(cap.capPayroll)}</div></div>
        <div class="kpi-box"><div class="kpi-label">캡 상한선</div><div class="kpi-val num" style="font-size:12px">${fmtMoneyExact(cap.ceiling)}</div></div>
      </div>

      <div class="mt-10">
        <div class="row-between fs-11 mb-6">
          <span class="text-sub">샐러리캡 소진율</span>
          <span class="num fw-700 ${cap.overAmount > 0 ? 'text-red' : ''}">${capPct}%</span>
        </div>
        <div class="bar-track"><div class="bar-fill ${cap.overAmount > 0 ? 'red' : capPct > 88 ? 'gold' : 'green'}" style="width:${capPct}%"></div></div>
      </div>

      <div class="fs-11 text-dim mt-10">
        구단 보유 예산: <b class="text-gold">${fmtMoney(t.budget)}</b> · 홈구장: ${esc(t.ballpark)}
      </div>
      <div class="fs-11 text-dim mt-6">
        리그 국내 평균: <b>${fmtMoney(salBench.domAvg)}</b> · 상위 5% 평균: <b>${fmtMoney(salBench.top5PctAvg)}</b> · 대형 연봉 기준: <b class="text-gold">${fmtMoney(salBench.bigContractLine)}</b>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">🦅 래리 버드 룰</div>
        <span class="tag gold">${cap.larryBirdPlayer ? esc(cap.larryBirdPlayer.name) : '미지정'}</span>
      </div>
      <div class="fs-11 text-sub mb-6">우리 구단 창단 원클럽 멤버 또는 7시즌 이상 뛴 원클럽맨 1명의 연봉이 샐러리캡 계산에서 50% 감면됩니다.</div>
      ${lbEligible.slice(0, 6).map((p) => {
        const isSet = cap.larryBirdPlayer?.id === p.id;
        return `
          <div class="player-card-row" style="cursor:default">
            <div class="row clickable" style="flex:1;min-width:0;gap:6px" data-action="open-player" data-id="${p.id}">${renderPosPill(p.pos)} <b class="link-name">${esc(p.name)}</b> <span class="fs-11 text-dim">${p.isInauguralMember ? '창단 원클럽' : `원클럽 ${p.oneClubYears}년`} · ${fmtMoney(p.salary)}</span></div>
            <button class="btn ${isSet ? 'btn-green' : 'btn-secondary'} btn-xs" ${isSet ? 'disabled' : ''} data-action="set-larry-bird" data-id="${p.id}">${isSet ? '적용 중' : '지정'}</button>
          </div>
        `;
      }).join('') || '<div class="fs-11 text-dim">적용 가능한 원클럽맨이 없습니다.</div>'}
    </div>

    <div class="card" style="padding:8px">
      <div class="card-title" style="padding:5px 6px 8px">고액 연봉자 TOP 20</div>
      <div class="table-wrap">
        <table class="stat-table">
          <thead><tr><th class="left">포지션</th><th class="left">선수</th><th>나이</th><th>잔여</th><th>연봉</th><th>WAR</th></tr></thead>
          <tbody>
            ${players.slice(0, 20).map((p) => {
              const isExempt = p.isForeign || p.isAsiaQuarter;
              const isLb = cap.larryBirdPlayer?.id === p.id;
              return `
              <tr class="clickable" data-action="open-player" data-id="${p.id}">
                <td class="left">${renderPosPill(p.pos)}</td>
                <td class="left fw-700">${esc(p.name)} ${isExempt ? '<span class="tag blue" style="font-size:9px;padding:0 4px">캡 제외</span>' : isLb ? '<span class="tag gold" style="font-size:9px;padding:0 4px">50%</span>' : ''}</td>
                <td>${p.age}</td><td>${p.contractYears}년</td>
                <td class="fw-700">${fmtMoney(p.salary)}</td>
                <td class="text-gold">${fmtWar(p.stats.war)}</td>
              </tr>
            `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export { renderFAInterestCircle };
