import { gradeFromValue, isPitcher, calcBattingMetrics, calcPitchingMetrics } from '../engine/player.js';

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function fmtMoney(manwon) {
  const val = Math.round(manwon || 0);
  if (val >= 10000) {
    const uk = val / 10000;
    return `${uk % 1 === 0 ? uk.toFixed(0) : uk.toFixed(1)}억`;
  }
  return `${val.toLocaleString()}만`;
}

export function fmtMoneyExact(manwon) {
  const val = Math.round(manwon || 0);
  const uk = Math.floor(val / 10000);
  const rem = val % 10000;
  if (uk > 0 && rem > 0) return `${uk}억 ${rem.toLocaleString()}만`;
  if (uk > 0) return `${uk}억`;
  return `${val.toLocaleString()}만`;
}

export function fmtAvg(v) {
  if (!v || isNaN(v)) return '.000';
  const s = v.toFixed(3);
  return s.startsWith('0') ? s.slice(1) : s;
}

export function fmtEra(v) {
  if (v === undefined || v === null || isNaN(v)) return '0.00';
  return v.toFixed(2);
}

export function fmtWar(v) {
  const n = Number(v || 0);
  return n.toFixed(1);
}

// 유틸리티 포지션 출장 내역: 컴팩트 표기(G) + 1~3번째 포지션 1열(접두어 포함), 4번째 포지션부터 2열 (절대 단어 중간 줄바꿈 없음!)
export function renderPosBreakdownHtml(posBreakdown, prefix = '') {
  if (!posBreakdown) return '';
  const parts = String(posBreakdown)
    .split(' · ')
    .map((s) => s.trim().replace(/경기$/g, 'G'))
    .filter(Boolean);
  if (parts.length === 0) return '';
  const row1 = `<span style="display:block;white-space:nowrap">${esc(prefix)}${esc(parts.slice(0, 3).join(' · '))}</span>`;
  if (parts.length <= 3) return row1;
  const row2 = `<span style="display:block;white-space:nowrap">${esc(parts.slice(3).join(' · '))}</span>`;
  return `${row1}${row2}`;
}

export function sortPositionAwardsForDisplay(list) {
  const arr = Array.isArray(list) ? list.slice() : [];
  const rankOf = (pa) => {
    const key = String(pa?.key || '');
    const pos = pa?.pos || '';
    const isDefOrMlbGG = pa?.category === 'DEF' || key.startsWith('def_') || key.startsWith('mlb_gg_');
    if (isDefOrMlbGG) {
      const order = { C: 1, '1B': 2, '2B': 3, '3B': 4, SS: 5, LF: 6, CF: 7, RF: 8, UT: 9, P: 10, SP: 10, RP: 11 };
      return order[pos] ?? 99;
    }
    return 0;
  };
  const needsSort = arr.some((pa) => {
    const key = String(pa?.key || '');
    return pa?.category === 'DEF' || key.startsWith('def_') || key.startsWith('mlb_gg_');
  });
  if (!needsSort) return arr;
  return arr.sort((a, b) => rankOf(a) - rankOf(b));
}

// Pure S / A / B / C / D / E grade class (NO +/-!)
export function gradeClass(g) {
  const clean = String(g || 'C').replace(/[+-]/g, '');
  if (clean === 'S') return 'grade-S';
  if (clean === 'A') return 'grade-A';
  if (clean === 'B') return 'grade-B';
  if (clean === 'C') return 'grade-C';
  return 'grade-D';
}

export function renderGrade(val) {
  const g = gradeFromValue(val);
  return `<span class="grade-badge ${gradeClass(g)}">${g}</span>`;
}

// #20 선수 오버롤 상승(빨간 ▲) / 하락(파란 ▼) 화살표
export function renderOvrTrend(player) {
  const diff = Number(player?.ovrTrend || 0);
  if (diff > 0) return `<span class="ovr-up" title="오버롤 상승 (+${diff})">▲</span>`;
  if (diff < 0) return `<span class="ovr-down" title="오버롤 하락 (${diff})">▼</span>`;
  return '';
}

// Potential tier badge: pure S/A/B/C/D (or '?' when hidden in draft/foreign/undrafted!)
export function renderPotential(tier, hidden = false) {
  if (hidden) return `<span class="grade-badge grade-D" title="영입 전 포텐셜 비공개">?</span>`;
  const clean = String(tier || 'C').replace(/[+-]/g, '');
  return `<span class="grade-badge ${gradeClass(clean)}">${clean}</span>`;
}

// #12 통계·라인업·로테이션 표시용 축약 이름 (외국인/서구권 공백 이름은 라스트네임만 표시!)
export function fmtShortPlayerName(playerOrName, isForeignHint = false) {
  const isObj = playerOrName && typeof playerOrName === 'object';
  const raw = String(isObj ? (playerOrName.name || '') : (playerOrName || '')).trim();
  if (!raw || !raw.includes(' ')) return raw;
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return raw;
  const country = isObj ? (playerOrName.originCountry || '') : '';
  const isAsianOrder = country === '일본' || country === '대만' || country === '중국';
  const isForeign = isObj
    ? Boolean(playerOrName.isForeign || playerOrName.isAsiaQuarter || playerOrName.isWorld || playerOrName.isHeritage)
    : Boolean(isForeignHint);
  // 아시아쿼터(일본/대만)는 성이 앞('와타나베 렌' -> '와타나베'), 서구/라틴/호주/해외국대는 성이 뒤('마르코 킨테로' -> '킨테로')!
  if (isAsianOrder) return parts[0];
  if (isForeign || parts.length >= 2) return parts[parts.length - 1];
  return raw;
}

export function renderTeamLogo(team, size = 20) {
  if (!team) return `<span class="tag" style="padding:0 4px;font-size:9px">FA</span>`;
  return `<img class="team-logo-inline" src="./assets/logos/${esc(team.id)}.png?v=90" alt="${esc(team.short)}" title="${esc(team.fullName)}" style="width:${size}px;height:${size}px" loading="lazy" />`;
}

export function renderTeamBadge(team, small = false) {
  if (!team) return `<span class="team-badge ${small ? 'sm' : ''}" style="background:#334155">FA</span>`;
  const sz = small ? 22 : 34;
  return `<span class="team-logo-wrap ${small ? 'sm' : ''}" title="${esc(team.fullName)}"><img class="team-logo-img" src="./assets/logos/${esc(team.id)}.png?v=90" alt="${esc(team.short)}" width="${sz}" height="${sz}" /></span>`;
}

export function renderPosPill(pos) {
  const cls = isPitcher(pos) ? 'pitcher' : 'batter';
  return `<span class="pos-pill ${cls}">${esc(pos)}</span>`;
}

export function renderPlayerQuickStat(p) {
  if (isPitcher(p.pos)) {
    const m = calcPitchingMetrics(p.stats, p);
    if (p.stats.outs === 0) return '출장 없음';
    return `${p.stats.w}승 ${p.stats.l}패 ${p.stats.sv ? p.stats.sv + '세 ' : ''}ERA ${fmtEra(m.era)} · ${m.ipStr}이닝`;
  }
  const m = calcBattingMetrics(p.stats, p);
  if (p.stats.pa === 0) return '출장 없음';
  return `타율 ${fmtAvg(m.avg)} · ${p.stats.hr}홈런 · ${p.stats.rbi}타점 · OPS ${m.ops.toFixed(3)}`;
}

export function renderAttrBar(label, val, category = 'gray') {
  const num = Number(val || 0);
  const pct = Math.max(5, Math.min(100, num));
  // 카테고리별 고정 색상 계열(노-주황 / 파랑 / 초록 / 회색) + 능력치 수치에 따른 미세 명도·채도 6단계 구분!
  const lv = num >= 100 ? 'lv6'
    : num >= 90 ? 'lv5'
    : num >= 80 ? 'lv4'
    : num >= 70 ? 'lv3'
    : num >= 60 ? 'lv2'
    : 'lv1';
  const catCls = `cat-${category} ${lv}`;
  return `
    <div>
      <div class="attr-item-head">
        <span class="text-sub">${label}</span>
        <span class="num fw-700">${num}</span>
      </div>
      <div class="bar-track"><div class="bar-fill ${catCls}" style="width:${pct}%"></div></div>
    </div>
  `;
}

// viewBox 200x180 & width/height 100% 1:1 정밀 좌표:
// 홈(100,158)=88%, 마운드(100,118)=66%, 2루(100,78)=43%, 1루(146,118)=73%/66%, 3루(54,118)=27%/66%
const FIELD_COORDS = {
  LF: { x: 17, y: 24, lbl: '좌익수' },
  CF: { x: 50, y: 12, lbl: '중견수' },
  RF: { x: 83, y: 24, lbl: '우익수' },
  SS: { x: 33, y: 45, lbl: '유격수' },
  '2B': { x: 67, y: 45, lbl: '2루수' },
  '3B': { x: 16, y: 68, lbl: '3루수' },
  '1B': { x: 84, y: 68, lbl: '1루수' },
  P:  { x: 50, y: 63, lbl: '투수' },
  C:  { x: 50, y: 89, lbl: '포수' }
};

export function renderBaseballField(slots = {}, { compact = false, hidePosLabel = false } = {}) {
  const nodes = Object.entries(FIELD_COORDS).map(([pos, c]) => {
    const item = slots[pos] || null;
    const attrs = item?.actionAttrs || (item?.id ? `data-action="open-player" data-id="${item.id}"` : '');
    const logoHtml = item?.team ? renderTeamLogo(item.team, 13) : '';
    return `
      <div class="field-slot ${hidePosLabel ? 'compact-stat' : ''}" style="left:${c.x}%;top:${c.y}%" title="${esc(item?.name || '-')}" ${attrs}>
        ${!hidePosLabel ? `<span class="fs-pos">${esc(item?.posLabel || c.lbl)}</span>` : ''}
        <span class="fs-name-row">${logoHtml}<span class="fs-name">${esc(item?.name || '-')}</span></span>
        ${item?.meta ? `<span class="fs-meta num">${esc(item.meta)}</span>` : ''}
      </div>
    `;
  }).join('');

  return `
    <div class="field-board ${compact ? 'compact' : ''}">
      <svg class="field-diamond-lines" width="100%" height="100%" viewBox="0 0 200 180" preserveAspectRatio="none">
        <path d="M 100 164 L 4 68 Q 100 -14 196 68 Z" fill="rgba(56,201,138,0.12)" stroke="rgba(255,255,255,0.20)" stroke-width="1"/>
        <polygon points="100,158 146,118 100,78 54,118" fill="rgba(180,130,85,0.18)" stroke="rgba(255,255,255,0.26)" stroke-width="1"/>
        <circle cx="100" cy="118" r="7" fill="rgba(180,130,85,0.32)"/>
      </svg>
      ${nodes}
    </div>
  `;
}

// 선수 이름 옆 C 체크마크 토글 (1군 국내 선수 전용 · 내 구단 클릭 지정/해제, 타 구단 지정 선수 표시)
export function renderCaptainCheck(player, league, interactive = true) {
  if (!player || !league || player.isForeign || player.isAsiaQuarter) return '';
  const isCap = league.isPlayerCaptain?.(player.id, player.teamId);
  const roleLabel = isPitcher(player.pos) ? '투수' : '타자';
  if (interactive && player.teamId === league.userTeamId && (player.rosterLevel === 1 || isCap)) {
    return `<button type="button" class="cap-check ${isCap ? 'active' : ''}" data-action="toggle-captain" data-id="${player.id}" title="${isCap ? `${roleLabel} 캡틴 해제` : `${roleLabel} 캡틴 지정`}">${isCap ? 'C✓' : 'C'}</button>`;
  }
  if (isCap) {
    return `<span class="cap-check active readonly" title="${roleLabel} 캡틴">C✓</span>`;
  }
  return '';
}
