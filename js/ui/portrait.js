// Semi-Realistic Painted Baseball Portrait Renderer (v27)
// 160 painted portraits (144 KR/Asian + 16 Foreign) + Mystery '?' Portrait + Unified KBO Club Uniform Collar Overlay

import {
  FOREIGN_EN_FIRST,
  FOREIGN_EN_LAST,
  FOREIGN_BLACK_FIRST,
  FOREIGN_BLACK_LAST,
  FOREIGN_ES_FIRST,
  FOREIGN_ES_LAST,
  ASIA_QUARTER_NAMES
} from '../data/constants.js';

const PORTRAIT_VER = 'v=65';

function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'P0');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeHashRng(seedStr) {
  let s = hashString(seedStr) || 987654321;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 100% Fixed Signature Club Uniform Colors & Collar Styling
const TEAM_UNIFORMS = {
  BUS: { jersey: '#f4f2ec', jerseyEnd: '#dfe2e8', sleeve: '#041e42', stripe: '#041e42', piping: '#d00f31', undershirt: '#041e42', accent: '#d00f31', bg: '#0b2d5c', label: '롯데' },
  DAE: { jersey: '#f7f5f0', jerseyEnd: '#e3e0da', sleeve: '#f37321', stripe: null,      piping: '#f37321', undershirt: '#1e232a', accent: '#f37321', bg: '#c45815', label: '한화' },
  SEO: { jersey: '#f6f6f6', jerseyEnd: '#e0e2e6', sleeve: '#f6f6f6', stripe: '#1e2028', piping: '#c30452', undershirt: '#181a20', accent: '#c30452', bg: '#8f073d', label: 'LG' },
  DGU: { jersey: '#f4f7fb', jerseyEnd: '#dce4ef', sleeve: '#074ca1', stripe: null,      piping: '#074ca1', undershirt: '#074ca1', accent: '#3d8ef7', bg: '#074ca1', label: '삼성' },
  HAN: { jersey: '#f3f4f8', jerseyEnd: '#dde0e8', sleeve: '#131230', stripe: null,      piping: '#e42336', undershirt: '#131230', accent: '#e42336', bg: '#1e1d4a', label: '두산' },
  CHW: { jersey: '#f4f6f9', jerseyEnd: '#dde2ea', sleeve: '#315288', stripe: null,      piping: '#c7a079', undershirt: '#1c3358', accent: '#c7a079', bg: '#264373', label: 'NC' },
  SUW: { jersey: '#202229', jerseyEnd: '#111318', sleeve: '#16181e', stripe: null,      piping: '#eb1c24', undershirt: '#0d0e12', accent: '#eb1c24', bg: '#3b1519', label: 'KT' },
  INC: { jersey: '#f7f5f2', jerseyEnd: '#e4dfd9', sleeve: '#ce0e2d', stripe: null,      piping: '#ce0e2d', undershirt: '#191b22', accent: '#ffc94b', bg: '#9e0b23', label: 'SSG' },
  WST: { jersey: '#f6f3f4', jerseyEnd: '#e2dcde', sleeve: '#570514', stripe: null,      piping: '#570514', undershirt: '#3d040e', accent: '#d87084', bg: '#570514', label: '키움' },
  GWJ: { jersey: '#f7f4f4', jerseyEnd: '#e4dddd', sleeve: '#ea0029', stripe: null,      piping: '#181c26', undershirt: '#181c26', accent: '#ea0029', bg: '#a80420', label: '기아' },
  NATIONAL: { jersey: '#f2f6fc', jerseyEnd: '#dce5f2', sleeve: '#0b2b6b', stripe: null, piping: '#d82636', undershirt: '#0b2b6b', accent: '#d82636', bg: '#0b2b6b', label: 'KR' },
  FA:       { jersey: '#cfd6e0', jerseyEnd: '#b4becb', sleeve: '#435066', stripe: null, piping: '#6c7c96', undershirt: '#1b2230', accent: '#8fa3be', bg: '#283344', label: 'FA' },
  BLIND:    { jersey: '#273142', jerseyEnd: '#1b2331', sleeve: '#273142', stripe: null, piping: '#475569', undershirt: '#121824', accent: '#64748b', bg: '#182130', label: 'BL' }
};

const ELDER_EXTRA_NUMS = new Set([133, 137]);

// 235 active-age Korean & East Asian portraits (46 base + 189 expanded unique faces)
const KR_ACTIVE_PORTRAITS = [
  'kr_y_01.jpg', 'kr_y_02.jpg', 'kr_y_03.jpg', 'kr_y_04.jpg',
  'kr_y_05.jpg', 'kr_y_06.jpg', 'kr_y_07.jpg', 'kr_y_08.jpg',
  'kr_y_09.jpg', 'kr_y_10.jpg', 'kr_y_11.jpg', 'kr_y_12.jpg',
  'kr_y_13.jpg', 'kr_y_14.jpg', 'kr_y_15.jpg', 'kr_y_16.jpg',
  'kr_p_01.jpg', 'kr_p_02.jpg', 'kr_p_03.jpg', 'kr_p_04.jpg',
  'kr_p_05.jpg', 'kr_p_06.jpg', 'kr_p_07.jpg', 'kr_p_08.jpg',
  'kr_p_09.jpg', 'kr_p_10.jpg', 'kr_p_11.jpg', 'kr_p_12.jpg',
  'kr_p_13.jpg', 'kr_p_14.jpg', 'kr_p_15.jpg', 'kr_p_16.jpg',
  'kr_v_01.jpg', 'kr_v_02.jpg', 'kr_v_03.jpg', 'kr_v_04.jpg',
  'kr_v_05.jpg', 'kr_v_06.jpg', 'kr_v_07.jpg', 'kr_v_08.jpg',
  'kr_v_09.jpg', 'kr_v_11.jpg', 'kr_v_12.jpg', 'kr_v_14.jpg',
  'kr_v_15.jpg', 'kr_v_16.jpg',
  ...Array.from({ length: 191 }, (_, i) => 49 + i)
    .filter((n) => !ELDER_EXTRA_NUMS.has(n))
    .map((n) => `kr_${String(n).padStart(3, '0')}.jpg`)
];

// 4 distinguished silver-templed portraits for elder veterans / HOF legends
const KR_VETERAN_ELDER_PORTRAITS = ['kr_v_10.jpg', 'kr_v_13.jpg', 'kr_133.jpg', 'kr_137.jpg'];

// 42 Caucasian / North American / Australian portraits
const FOREIGN_WHITE_PORTRAITS = [
  'for_en_01.jpg', 'for_en_03.jpg', 'for_en_04.jpg', 'for_en_06.jpg', 'for_en_07.jpg',
  ...Array.from({ length: 37 }, (_, i) => `for_w_${String(i + 1).padStart(2, '0')}.jpg`)
];

// 42 Black / African-American / Afro-Latino portraits
const FOREIGN_BLACK_PORTRAITS = [
  'for_en_02.jpg', 'for_en_05.jpg', 'for_en_08.jpg', 'for_es_03.jpg', 'for_es_06.jpg',
  ...Array.from({ length: 37 }, (_, i) => `for_b_${String(i + 1).padStart(2, '0')}.jpg`)
];

// 42 Latin American / Hispanic portraits (distinct Latin features only)
const FOREIGN_LATIN_PORTRAITS = [
  'for_es_01.jpg', 'for_es_04.jpg', 'for_es_05.jpg', 'for_es_07.jpg',
  ...Array.from({ length: 38 }, (_, i) => `for_l_${String(i + 1).padStart(2, '0')}.jpg`)
];

const LATIN_COUNTRIES = new Set(['도미니카', '베네수엘라', '쿠바', '푸에르토리코', '멕시코', '콜롬비아', '파나마', '니카라과']);
const WHITE_FIRST_SET = new Set(FOREIGN_EN_FIRST);
const WHITE_LAST_SET = new Set(FOREIGN_EN_LAST);
const BLACK_FIRST_SET = new Set(FOREIGN_BLACK_FIRST);
const BLACK_LAST_SET = new Set(FOREIGN_BLACK_LAST);
const LATIN_FIRST_SET = new Set(FOREIGN_ES_FIRST);
const LATIN_LAST_SET = new Set(FOREIGN_ES_LAST);
const AUS_NAME_SET = new Set((ASIA_QUARTER_NAMES.find((g) => g.country === '호주')?.names) || []);
const EAST_ASIA_AQ_SET = new Set(
  ASIA_QUARTER_NAMES.filter((g) => g.country !== '호주').flatMap((g) => g.names)
);
const HERITAGE_LAST_SET = new Set(['박', '김', '이', '최', '정', '한', '윤', '조', '강', '임', '송', '권']);

function resolvePlayerEthnicity(player, r) {
  const explicit = player?.ethnicity;
  if (explicit === 'BLACK' || explicit === 'WHITE' || explicit === 'LATIN' || explicit === 'ASIAN') {
    return explicit;
  }
  const name = String(player?.name || '').trim();
  const country = player?.originCountry || '한국';
  if (country === '호주' || AUS_NAME_SET.has(name)) return 'WHITE';
  if (country === '일본' || country === '대만' || EAST_ASIA_AQ_SET.has(name)) return 'ASIAN';

  const parts = name.split(/\s+/);
  const first = parts[0] || '';
  const last = parts[parts.length - 1] || '';

  if (BLACK_FIRST_SET.has(first) || BLACK_LAST_SET.has(last)) return 'BLACK';
  if (LATIN_FIRST_SET.has(first) || LATIN_LAST_SET.has(last) || LATIN_COUNTRIES.has(country)) {
    return r() < 0.24 ? 'BLACK' : 'LATIN';
  }
  if (WHITE_FIRST_SET.has(first) || WHITE_LAST_SET.has(last)) return 'WHITE';

  // Legacy/archived foreign player fallback: space-separated Western name (excluding Korean heritage surnames)
  if (player?.isForeign && !player?.isAsiaQuarter) {
    return r() < 0.34 ? 'BLACK' : 'WHITE';
  }
  if (parts.length >= 2 && !HERITAGE_LAST_SET.has(last) && !player?.isAsiaQuarter && !player?.isOverseasKorean) {
    return r() < 0.30 ? 'BLACK' : 'WHITE';
  }
  return 'ASIAN';
}

function selectPortraitFile(player, r) {
  const eth = resolvePlayerEthnicity(player, r);
  const age = Number(player?.age || 25);

  if (eth === 'WHITE') {
    return FOREIGN_WHITE_PORTRAITS[Math.floor(r() * FOREIGN_WHITE_PORTRAITS.length)];
  }
  if (eth === 'BLACK') {
    return FOREIGN_BLACK_PORTRAITS[Math.floor(r() * FOREIGN_BLACK_PORTRAITS.length)];
  }
  if (eth === 'LATIN') {
    return FOREIGN_LATIN_PORTRAITS[Math.floor(r() * FOREIGN_LATIN_PORTRAITS.length)];
  }

  // 평생 동일 얼굴 고정 (기존 37세 미만 선수들의 해시 순서 유지를 위해 r() 1회 소모 유지)
  r();
  return KR_ACTIVE_PORTRAITS[Math.floor(r() * KR_ACTIVE_PORTRAITS.length)];
}

export function renderMysteryPortrait({ size = 42, rounded = true } = {}) {
  const radiusStyle = rounded ? 'border-radius:10px;' : 'border-radius:50%;';
  return `
    <span class="player-portrait mystery-portrait" style="width:${size}px;height:${size}px;${radiusStyle}" aria-label="미공개 선수">
      <svg viewBox="0 0 100 100" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="mp_bg" cx="50%" cy="34%" r="72%">
            <stop offset="0%" stop-color="#2a394d"/>
            <stop offset="100%" stop-color="#111824"/>
          </radialGradient>
        </defs>
        <rect width="100" height="100" fill="url(#mp_bg)"/>
        <circle cx="50" cy="40" r="19" fill="#0d1420" opacity="0.55"/>
        <path d="M 16 102 C 20 77, 34 68, 50 68 C 66 68, 80 77, 84 102 Z" fill="#0d1420" opacity="0.55"/>
        <text x="50" y="64" text-anchor="middle" font-family="Pretendard, Malgun Gothic, -apple-system, sans-serif" font-size="50" font-weight="900" fill="#eab95b">?</text>
      </svg>
    </span>
  `;
}

export function renderPlayerPortrait(player, team = null, { size = 40, mode = 'TEAM', rounded = true } = {}) {
  const pid = player?.id || player?.name || 'P1';
  const r = makeHashRng(pid);

  let uni = TEAM_UNIFORMS.FA;
  if (mode === 'BLIND') uni = TEAM_UNIFORMS.BLIND;
  else if (mode === 'NATIONAL') uni = TEAM_UNIFORMS.NATIONAL;
  else if (team && TEAM_UNIFORMS[team.id]) uni = TEAM_UNIFORMS[team.id];
  else if (team) {
    uni = {
      jersey: team.jerseyBg || '#f2f4f8',
      jerseyEnd: '#d8dee8',
      sleeve: team.color || '#1e3a5f',
      stripe: null,
      piping: team.accent || '#eab95b',
      undershirt: '#151c2a',
      accent: team.accent || '#eab95b',
      bg: team.color || '#1e3a5f',
      label: (team.short || team.id || '').slice(0, 2)
    };
  }

  const file = selectPortraitFile(player, r);
  const flipX = r() < 0.5;
  const bright = (0.96 + r() * 0.08).toFixed(2);
  const sat = (0.95 + r() * 0.10).toFixed(2);
  const radiusStyle = rounded ? 'border-radius:10px;' : 'border-radius:50%;';
  const uid = hashString(`${pid}_${uni.label}_${mode}`).toString(36);

  // Subtle horizontal mirror + slight upward framing so the team jersey collar sits cleanly below the chin
  const imgTransform = flipX ? 'scaleX(-1) translateY(-5%)' : 'translateY(-5%)';
  const imgFilter = `brightness(${bright}) saturate(${sat})`;

  const pinstripes = uni.stripe ? `
    <g stroke="${uni.stripe}" stroke-width="1.0" opacity="0.45">
      <line x1="16" y1="84" x2="16" y2="101"/>
      <line x1="25" y1="83" x2="25" y2="101"/>
      <line x1="34" y1="85" x2="34" y2="101"/>
      <line x1="66" y1="85" x2="66" y2="101"/>
      <line x1="75" y1="83" x2="75" y2="101"/>
      <line x1="84" y1="84" x2="84" y2="101"/>
    </g>
  ` : '';

  return `
    <span class="player-portrait painted-portrait" style="width:${size}px;height:${size}px;${radiusStyle}border-color:${uni.accent}55;">
      <img
        class="portrait-img"
        src="./assets/portraits/${file}?${PORTRAIT_VER}"
        alt=""
        loading="eager"
        decoding="sync"
        style="transform:${imgTransform};filter:${imgFilter};"
      />
      <svg class="portrait-uni-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="pu_bg_${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${uni.bg}" stop-opacity="0.30"/>
            <stop offset="44%" stop-color="${uni.bg}" stop-opacity="0"/>
            <stop offset="100%" stop-color="#05080f" stop-opacity="0.22"/>
          </linearGradient>
          <!-- 3D Cylindrical Studio Lit Jersey Gradient -->
          <linearGradient id="pu_jr_${uid}" x1="0" y1="0" x2="1" y2="0.18">
            <stop offset="0%" stop-color="${uni.jerseyEnd}"/>
            <stop offset="28%" stop-color="${uni.jersey}"/>
            <stop offset="50%" stop-color="${uni.jersey}"/>
            <stop offset="76%" stop-color="${uni.jerseyEnd}"/>
            <stop offset="100%" stop-color="${uni.jerseyEnd}"/>
          </linearGradient>
          <!-- Realistic studio lighting & shoulder ambient occlusion -->
          <linearGradient id="pu_shade_${uid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#000000" stop-opacity="0.42"/>
            <stop offset="24%" stop-color="#ffffff" stop-opacity="0.10"/>
            <stop offset="48%" stop-color="#ffffff" stop-opacity="0.18"/>
            <stop offset="74%" stop-color="#000000" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0.46"/>
          </linearGradient>
          <linearGradient id="pu_vshade_${uid}" x1="0" y1="0.82" x2="0" y2="1">
            <stop offset="0%" stop-color="#000000" stop-opacity="0.24"/>
            <stop offset="28%" stop-color="#ffffff" stop-opacity="0.06"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0.34"/>
          </linearGradient>
          <!-- Subtle sports mesh textile weave -->
          <pattern id="pu_tex_${uid}" width="3" height="3" patternUnits="userSpaceOnUse">
            <rect width="1.5" height="1.5" fill="#ffffff" fill-opacity="0.06"/>
            <rect x="1.5" y="1.5" width="1.5" height="1.5" fill="#000000" fill-opacity="0.09"/>
          </pattern>
          <clipPath id="pu_clip_${uid}">
            <path d="M -2 102 C 3 90, 17 85.5, 34 84.5 L 50 96.5 L 66 84.5 C 83 85.5, 97 90, 102 102 Z"/>
          </clipPath>
        </defs>
        <!-- Subtle team studio color atmosphere -->
        <rect width="100" height="100" fill="url(#pu_bg_${uid})"/>

        <!-- Soft neck-to-collar cast shadow for natural photo blending -->
        <path d="M 30 85.5 L 50 98.5 L 70 85.5" fill="none" stroke="#000000" stroke-width="4.2" opacity="0.28"/>

        <!-- Undershirt V-neck with subtle shadow depth -->
        <path d="M 33.5 84.8 L 50 97.5 L 66.5 84.8 L 60.5 84.5 L 50 93.2 L 39.5 84.5 Z" fill="${uni.undershirt}"/>
        <path d="M 37 85 L 50 95 L 63 85" fill="none" stroke="#000000" stroke-width="1.6" opacity="0.32"/>

        <!-- Realistic textured 3D club jersey shoulders & placket -->
        <g clip-path="url(#pu_clip_${uid})">
          <path d="M -2 102 C 3 90, 17 85.5, 34 84.5 L 50 96.5 L 66 84.5 C 83 85.5, 97 90, 102 102 Z" fill="url(#pu_jr_${uid})"/>
          ${pinstripes}
          ${uni.sleeve !== uni.jersey ? `
            <path d="M -2 102 C 3 90, 14 86, 26 85 L 19 102 Z" fill="${uni.sleeve}"/>
            <path d="M 102 102 C 97 90, 86 86, 74 85 L 81 102 Z" fill="${uni.sleeve}"/>
          ` : ''}
          <!-- Mesh fabric weave + 3D shoulder cylindrical shading + realistic cloth folds -->
          <rect x="0" y="83" width="100" height="20" fill="url(#pu_tex_${uid})"/>
          <rect x="0" y="83" width="100" height="20" fill="url(#pu_shade_${uid})"/>
          <rect x="0" y="83" width="100" height="20" fill="url(#pu_vshade_${uid})"/>
          <path d="M 18 89 Q 24 95 21 101" fill="none" stroke="#000000" stroke-width="1.4" opacity="0.16"/>
          <path d="M 82 89 Q 76 95 79 101" fill="none" stroke="#000000" stroke-width="1.4" opacity="0.16"/>
          <path d="M 27 87 Q 33 93 36 101" fill="none" stroke="#ffffff" stroke-width="1.0" opacity="0.14"/>
          <path d="M 73 87 Q 67 93 64 101" fill="none" stroke="#ffffff" stroke-width="1.0" opacity="0.10"/>
          <!-- Button placket seam shadow -->
          <line x1="51.2" y1="96.5" x2="51.2" y2="101" stroke="#000000" stroke-width="1.0" opacity="0.28"/>
        </g>

        <!-- Stitched signature team collar piping with subtle specular edge -->
        <path d="M 33.2 84.8 L 50 97.0 L 66.8 84.8" fill="none" stroke="#000000" stroke-width="3.0" stroke-linejoin="round" opacity="0.28"/>
        <path d="M 33.4 84.6 L 50 96.7 L 66.6 84.6" fill="none" stroke="${uni.piping}" stroke-width="2.1" stroke-linejoin="round"/>
        <path d="M 34.4 84.6 L 50 95.8 L 65.6 84.6" fill="none" stroke="#ffffff" stroke-width="0.55" opacity="0.34"/>
        <line x1="50" y1="96.8" x2="50" y2="101" stroke="${uni.piping}" stroke-width="1.5" opacity="0.9"/>
      </svg>
    </span>
  `;
}
