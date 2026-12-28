import {
  POSITIONS,
  HERITAGE_NAMES,
  getScheduledTournament,
  getScheduledTournamentsForYear,
  generateKoreanName
} from '../data/constants.js';
import { createPlayer, calcOVR, isPitcher, createEmptyStats, appendOverseasSeasonHistory, rebuildOverseasHistoryRealistically } from './player.js';
import { simulateGame } from './simulator.js';
import { clamp } from './rng.js';

// #7 전세계 39개국 공식 기준 평균 오버롤, 대륙, 주력 리그 및 네이밍 풀
export const WORLD_COUNTRIES = [
  { name: '미국', flag: '🇺🇸', baseOvr: 125, region: 'AMERICAS', leagues: ['MLB', 'AAA'], style: 'EN' },
  { name: '도미니카', flag: '🇩🇴', baseOvr: 120, region: 'AMERICAS', leagues: ['MLB', 'LIDOM', 'AAA'], style: 'ES' },
  { name: '일본', flag: '🇯🇵', baseOvr: 115, region: 'ASIA', leagues: ['NPB', 'MLB'], style: 'JP' },
  { name: '베네수엘라', flag: '🇻🇪', baseOvr: 110, region: 'AMERICAS', leagues: ['MLB', 'LVBP', 'AAA'], style: 'ES' },
  { name: '쿠바', flag: '🇨🇺', baseOvr: 110, region: 'AMERICAS', leagues: ['MLB', 'NPB', 'LMP', 'AAA'], style: 'ES' },
  { name: '푸에르토리코', flag: '🇵🇷', baseOvr: 105, region: 'AMERICAS', leagues: ['MLB', 'LBPRC', 'AAA'], style: 'ES' },
  { name: '멕시코', flag: '🇲🇽', baseOvr: 105, region: 'AMERICAS', leagues: ['MLB', 'LMP', 'AAA'], style: 'ES' },
  { name: '캐나다', flag: '🇨🇦', baseOvr: 100, region: 'AMERICAS', leagues: ['MLB', 'AAA', 'AA'], style: 'EN' },
  { name: '파나마', flag: '🇵🇦', baseOvr: 95, region: 'AMERICAS', leagues: ['MLB', 'AAA', 'AA'], style: 'ES' },
  { name: '니카라과', flag: '🇳🇮', baseOvr: 95, region: 'AMERICAS', leagues: ['AAA', 'AA', 'MLB'], style: 'ES' },
  { name: '브라질', flag: '🇧🇷', baseOvr: 95, region: 'AMERICAS', leagues: ['NPB', 'AAA', 'AA'], style: 'PT' },
  { name: '네덜란드', flag: '🇳🇱', baseOvr: 92, region: 'EUROPE', leagues: ['MLB', 'AAA', 'AA'], style: 'EU' },
  { name: '이탈리아', flag: '🇮🇹', baseOvr: 92, region: 'EUROPE', leagues: ['MLB', 'AAA', 'AA'], style: 'IT' },
  { name: '이스라엘', flag: '🇮🇱', baseOvr: 90, region: 'EUROPE', leagues: ['MLB', 'AAA', 'AA'], style: 'EN' },
  { name: '콜롬비아', flag: '🇨🇴', baseOvr: 90, region: 'AMERICAS', leagues: ['MLB', 'AAA', 'AA'], style: 'ES' },
  { name: '나이지리아', flag: '🇳🇬', baseOvr: 85, region: 'AFRICA', leagues: ['AA', 'AAA', 'A'], style: 'AF' },
  { name: '우간다', flag: '🇺🇬', baseOvr: 85, region: 'AFRICA', leagues: ['AA', 'AAA', 'A'], style: 'AF' },
  { name: '스페인', flag: '🇪🇸', baseOvr: 85, region: 'EUROPE', leagues: ['AA', 'AAA', 'LVBP'], style: 'ES' },
  { name: '대만', flag: '🇹🇼', baseOvr: 83, region: 'ASIA', leagues: ['CPBL', 'NPB', 'AAA', 'AA'], style: 'TW' },
  { name: '호주', flag: '🇦🇺', baseOvr: 80, region: 'OCEANIA', leagues: ['ABL', 'AAA', 'AA', 'KBO'], style: 'EN' },
  { name: '페루', flag: '🇵🇪', baseOvr: 78, region: 'AMERICAS', leagues: ['AA', 'A', 'LMP'], style: 'ES' },
  { name: '칠레', flag: '🇨🇱', baseOvr: 78, region: 'AMERICAS', leagues: ['AA', 'A'], style: 'ES' },
  { name: '남아프리카공화국', flag: '🇿🇦', baseOvr: 78, region: 'AFRICA', leagues: ['A', 'AA', 'ABL'], style: 'EN' },
  { name: '독일', flag: '🇩🇪', baseOvr: 78, region: 'EUROPE', leagues: ['A', 'AA'], style: 'DE' },
  { name: '영국', flag: '🇬🇧', baseOvr: 78, region: 'EUROPE', leagues: ['AA', 'AAA', 'A'], style: 'EN' },
  { name: '엘살바도르', flag: '🇸🇻', baseOvr: 77, region: 'AMERICAS', leagues: ['A', 'AA'], style: 'ES' },
  { name: '파키스탄', flag: '🇵🇰', baseOvr: 76, region: 'ASIA', leagues: ['A', 'CPBL'], style: 'SA' },
  { name: '라오스', flag: '🇱🇦', baseOvr: 75, region: 'ASIA', leagues: ['A', 'ABL'], style: 'SEA' },
  { name: '베트남', flag: '🇻🇳', baseOvr: 75, region: 'ASIA', leagues: ['A', 'CPBL'], style: 'SEA' },
  { name: '아르헨티나', flag: '🇦🇷', baseOvr: 75, region: 'AMERICAS', leagues: ['A', 'AA'], style: 'ES' },
  { name: '벨기에', flag: '🇧🇪', baseOvr: 75, region: 'EUROPE', leagues: ['A', 'AA'], style: 'EU' },
  { name: '필리핀', flag: '🇵🇭', baseOvr: 73, region: 'ASIA', leagues: ['A', 'ABL'], style: 'SEA' },
  { name: '오스트리아', flag: '🇦🇹', baseOvr: 70, region: 'EUROPE', leagues: ['A'], style: 'DE' },
  { name: '중국', flag: '🇨🇳', baseOvr: 68, region: 'ASIA', leagues: ['A', 'CPBL'], style: 'CN' },
  { name: '체코', flag: '🇨🇿', baseOvr: 65, region: 'EUROPE', leagues: ['A', 'AA'], style: 'CZ' },
  { name: '싱가포르', flag: '🇸🇬', baseOvr: 65, region: 'ASIA', leagues: ['A'], style: 'SEA' },
  { name: '루마니아', flag: '🇷🇴', baseOvr: 65, region: 'EUROPE', leagues: ['A'], style: 'CZ' },
  { name: '불가리아', flag: '🇧🇬', baseOvr: 65, region: 'EUROPE', leagues: ['A'], style: 'CZ' },
  { name: '홍콩', flag: '🇭🇰', baseOvr: 60, region: 'ASIA', leagues: ['A'], style: 'CN' }
];

export const COUNTRY_META_MAP = new Map(WORLD_COUNTRIES.map((c) => [c.name, c]));
export const COUNTRY_POWER = Object.fromEntries(WORLD_COUNTRIES.map((c) => [c.name, c.baseOvr]));

// 각 프로·마이너·윈터 리그 현실 수준 (KBO ≈ AAA = 84 기준)
export const WORLD_LEAGUE_SPEC = {
  MLB:   { level: 115, games: 148, pitEnv: 0.00 },
  NPB:   { level: 96,  games: 132, pitEnv: -0.35 },
  LIDOM: { level: 86,  games: 46,  pitEnv: -0.15 },
  AAA:   { level: 84,  games: 124, pitEnv: 0.15 },
  KBO:   { level: 84,  games: 132, pitEnv: 0.10 },
  LVBP:  { level: 82,  games: 50,  pitEnv: 0.10 },
  LMP:   { level: 81,  games: 58,  pitEnv: 0.00 },
  LBPRC: { level: 80,  games: 42,  pitEnv: -0.05 },
  CPBL:  { level: 77,  games: 108, pitEnv: 0.12 },
  NPB2군: { level: 75, games: 105, pitEnv: -0.10 },
  AA:    { level: 74,  games: 116, pitEnv: 0.00 },
  ABL:   { level: 72,  games: 38,  pitEnv: 0.08 },
  A:     { level: 63,  games: 96,  pitEnv: 0.05 }
};

const WORLD_NAME_POOLS = {
  EN: {
    first: ['라이언', '타일러', '브랜든', '코디', '트레버', '콜', '로건', '메이슨', '헌터', '저스틴', '카일', '개럿', '딜런', '네이트', '브라이스', '잭슨', '오스틴', '노아', '루카스', '에반', '조쉬', '이든', '칼렙', '블레이크'],
    last: ['밀러', '파커', '카터', '콜린스', '스튜어트', '하퍼', '터너', '워커', '벤슨', '헤이즈', '포터', '머피', '리드', '브룩스', '피어스', '그랜트', '깁슨', '포스터', '해리스', '클락', '로슨', '홀트', '바커', '크로스']
  },
  ES: {
    first: ['카를로스', '후안', '호세', '루이스', '라파엘', '페드로', '미겔', '디에고', '하비에르', '안드레스', '에두아르도', '로베르토', '세르히오', '마누엘', '프란시스코', '빅토르', '헤수스', '알베르토', '오스카', '가브리엘', '앙헬', '에밀리오', '라몬', '다비드'],
    last: ['페레스', '고메즈', '로페즈', '산체스', '토레스', '리베라', '플로레스', '모랄레스', '카스트로', '오르티즈', '델가도', '바르가스', '멘도사', '살라자르', '구즈만', '나바로', '레예스', '크루즈', '에레라', '메디나', '아길라르', '베가', '로하스', '솔리스']
  },
  JP: {
    first: ['유토', '하루토', '소라', '렌', '카이토', '다이스케', '켄타', '쇼타', '타쿠미', '료타', '유키', '코헤이', '히로토', '나오키', '슌스케', '마사토', '케이스케', '타츠야', '진', '아키라'],
    last: ['사토', '스즈키', '타카하시', '타나카', '와타나베', '이토', '나카무라', '코바야시', '야마모토', '요시다', '야마다', '사사키', '이노우에', '키무라', '하야시', '시미즈', '모리', '이케다', '하시모토', '후지타']
  },
  TW: {
    first: ['즈하오', '웨이팅', '위청', '보룽', '자하오', '관위', '청하오', '카이위', '밍제', '위제', '하오위', '신위', '즈웨이', '전위'],
    last: ['린', '천', '황', '장', '왕', '우', '류', '차이', '양', '쉬', '정', '궈', '랴오', '수']
  },
  CN: {
    first: ['하오란', '위안', '즈밍', '전하오', '차오', '페이', '쥔제', '보원', '카이', '루이', '펑', '레이'],
    last: ['왕', '리', '장', '류', '천', '양', '황', '자오', '저우', '우', '쉬', '쑨']
  },
  EU: {
    first: ['라르스', '브람', '다안', '요한', '루카', '마르코', '샘', '팀', '스벤', '니코', '얀', '토마스', '로빈', '바스'],
    last: ['반데르베르그', '드프리스', '얀센', '바커', '메이어', '스미트', '코스터', '보스', '헨드릭스', '데용', '페르메이르', '피터스']
  },
  IT: {
    first: ['마르코', '루카', '마테오', '로렌조', '안드레아', '다비데', '알레산드로', '페데리코', '니콜라', '파올로', '조반니', '시모네'],
    last: ['로시', '루소', '페라리', '에스포지토', '비안키', '로마노', '콜롬보', '리치', '마리노', '그레코', '콘티', '갈로']
  },
  DE: {
    first: ['루카스', '막스', '레온', '펠릭스', '파울', '요나스', '니클라스', '티모', '야닉', '모리츠', '토비아스', '플로리안'],
    last: ['뮐러', '슈미트', '슈나이더', '피셔', '베버', '마이어', '바그너', '베커', '호프만', '슐츠', '코흐', '리히터']
  },
  CZ: {
    first: ['마르틴', '야쿠브', '페트르', '토마시', '온드레이', '루카시', '필립', '마렉', '얀', '다비드', '미할', '이반'],
    last: ['노박', '스보보다', '노보트니', '드보르자크', '체르니', '프로하스카', '쿠체라', '베셀리', '호라크', '네메츠', '포포프', '페트로프']
  },
  PT: {
    first: ['가브리엘', '루카스', '마테우스', '펠리페', '하파엘', '브루노', '구스타보', '티아고', '페드루', '엔리케', '카이오', '안드레'],
    last: ['실바', '산토스', '올리베이라', '소우자', '페레이라', '코스타', '호드리게스', '알메이다', '나시멘토', '리마', '아라우조', '다실바']
  },
  AF: {
    first: ['사무엘', '엠마누엘', '데이비드', '다니엘', '조셉', '마이클', '이삭', '솔로몬', '모세', '피터', '케네스', '빅터'],
    last: ['오카포', '아데바요', '오콜로', '에제', '무사', '카토', '오켈로', '오피오', '바와', '멘사', '디아로', '코네']
  },
  SA: {
    first: ['알리', '하산', '우마르', '빌랄', '살만', '함자', '자이드', '임란', '파하드', '아흐메드', '사드', '타리크'],
    last: ['칸', '아흐마드', '말리크', '후세인', '샤', '라자', '이끄발', '타리크', '쿠레시', '아바스', '부트', '자파르']
  },
  SEA: {
    first: ['민', '남', '득', '호앙', '소마', '분', '마르코', '파올로', '미겔', '라파엘', '케빈', '제이슨', '탄', '리'],
    last: ['응우옌', '쩐', '레', '팜', '산토스', '레예스', '크루즈', '가르시아', '퐁', '찬', '림', '탄', '웡', '소완']
  }
};

function generateWorldPlayerName(rng, style, usedSet) {
  const pool = WORLD_NAME_POOLS[style] || WORLD_NAME_POOLS.EN;
  for (let i = 0; i < 40; i++) {
    const f = rng.pick(pool.first);
    const l = rng.pick(pool.last);
    const full = (style === 'JP' || style === 'TW' || style === 'CN') ? `${l} ${f}` : `${f} ${l}`;
    if (!usedSet || !usedSet.has(full)) {
      usedSet?.add(full);
      return full;
    }
  }
  return `${rng.pick(pool.first)} ${rng.pick(pool.last)}`;
}

function evalWorldPrevPerf(prevLine, pos) {
  if (!prevLine) return 'AVG';
  if (isPitcher(pos)) {
    const era = Number(prevLine.era ?? 4.00);
    if (era <= 2.15) return 'MONSTER';
    if (era <= 2.65) return 'ELITE';
    if (era <= 3.30) return 'GOOD';
    if (era >= 5.60) return 'COLLAPSE';
    if (era >= 5.05) return 'POOR';
    return 'AVG';
  }
  const ops = Number(prevLine.ops ?? 0.745);
  if (ops >= 0.960) return 'MONSTER';
  if (ops >= 0.890) return 'ELITE';
  if (ops >= 0.815) return 'GOOD';
  if (ops <= 0.600) return 'COLLAPSE';
  if (ops <= 0.650) return 'POOR';
  return 'AVG';
}

function pickInitialWorldLeague(countryMeta, ovr, age, rng, seasonYear = null, startYear = 2026) {
  const rawPref = countryMeta.leagues || ['A'];
  const forbidKbo = seasonYear !== null && Number(seasonYear) < Number(startYear || 2026);
  const pref = forbidKbo ? rawPref.filter((l) => l !== 'KBO') : rawPref;
  const safePref = pref.length ? pref : ['AAA', 'AA', 'A'];
  const name = countryMeta.name || '';

  if (name === '일본') {
    if (age <= 20 && ovr < 88) return 'NPB2군';
    return 'NPB';
  }
  if (name === '대만') {
    if (ovr >= 96 && age >= 24 && rng.chance(0.25)) return 'NPB';
    return 'CPBL';
  }
  if (name === '호주') {
    if (ovr >= 90 && age >= 24 && rng.chance(0.25)) return 'AAA';
    return 'ABL';
  }
  if (name === '미국' || name === '캐나다') {
    if (age <= 20 || ovr < 75) return 'A';
    if (age <= 22 || ovr < 88) return 'AA';
    if (ovr >= 106 && age >= 23) return 'MLB';
    return 'AAA';
  }
  const homeWinter = safePref.find((l) => ['LIDOM', 'LVBP', 'LMP', 'LBPRC'].includes(l));
  if (homeWinter) {
    if (ovr >= 106 && age >= 23 && rng.chance(0.75)) return 'MLB';
    if (name === '쿠바' && ovr >= 96 && ovr < 108 && rng.chance(0.28)) return 'NPB';
    if (ovr >= 88) return rng.chance(0.65) ? 'AAA' : homeWinter;
    if (ovr >= 78) return rng.chance(0.50) ? 'AA' : homeWinter;
    return homeWinter;
  }
  if (ovr >= 104 && safePref.includes('MLB') && age >= 23) return 'MLB';
  if (ovr >= 92 && safePref.includes('NPB')) return 'NPB';
  if (ovr >= 84 && safePref.includes('AAA')) return 'AAA';
  if (ovr >= 74 && safePref.includes('AA')) return 'AA';
  return safePref[safePref.length - 1] || 'A';
}

// 현실적인 해외 선수 리그 이동: 웬만한 특출난 성적(MONSTER/ELITE) 아니면 현재 리그에 쭉 잔류, 국가권 왕복 절대 금지!
function stepWorldPlayerLeague(countryMeta, {
  prevLeague = null,
  prevPrevLeague = null,
  prevLine = null,
  pos = 'SP',
  ovr = 85,
  age = 25,
  rng,
  seasonYear = null,
  startYear = 2026,
  history = []
} = {}) {
  const forbidKbo = seasonYear !== null && Number(seasonYear) < Number(startYear || 2026);
  const sanitize = (lg) => {
    if (!lg) return 'AAA';
    if (forbidKbo && lg === 'KBO') {
      return countryMeta.name === '호주' ? 'ABL' : countryMeta.name === '일본' ? 'NPB' : countryMeta.name === '대만' ? 'CPBL' : 'AAA';
    }
    return lg;
  };
  if (!prevLeague || (forbidKbo && prevLeague === 'KBO')) {
    return sanitize(pickInitialWorldLeague(countryMeta, ovr, age, rng, seasonYear, startYear));
  }

  const cur = sanitize(prevLeague);
  const recentMoved = Boolean(
    (prevPrevLeague && prevPrevLeague !== cur) ||
    ((history || []).length >= 3 && history[history.length - 3]?.league !== cur)
  );
  const prevLeagues = new Set((history || []).map((h) => h?.league).filter(Boolean));
  const isUs = (lg) => ['A', 'AA', 'AAA', 'MLB'].includes(lg);
  const isJp = (lg) => ['NPB', 'NPB2군'].includes(lg);
  // 미국<->일본 간 이미 왔다 갔거나 이미 떠난 권역으로 재왕복 금지!
  const canMoveTo = (target) => {
    if (!target || target === cur) return false;
    if (isUs(cur) && isJp(target) && (prevLeagues.has('NPB') || prevLeagues.has('NPB2군'))) return false;
    if (isJp(cur) && isUs(target) && (prevLeagues.has('MLB') || prevLeagues.has('AAA'))) return false;
    if (['CPBL', 'ABL', 'LIDOM', 'LVBP', 'LMP', 'LBPRC'].includes(cur) && prevLeagues.has(target)) return false;
    return true;
  };

  const perf = evalWorldPrevPerf(prevLine, pos);
  const name = countryMeta.name || '';
  const rawPref = countryMeta.leagues || ['A'];
  const pref = forbidKbo ? rawPref.filter((l) => l !== 'KBO') : rawPref;
  const homeWinter = pref.find((l) => ['LIDOM', 'LVBP', 'LMP', 'LBPRC'].includes(l)) || null;

  // 1) A -> AA (유망주 육성 승격)
  if (cur === 'A') {
    if (perf === 'MONSTER' || perf === 'ELITE' || (perf === 'GOOD' && ovr >= 74) || ovr >= 80) return 'AA';
    return 'A';
  }

  // 2) AA -> AAA (특출난 성적 시 승격, 그 외 잔류)
  if (cur === 'AA') {
    if ((perf === 'MONSTER' && ovr >= 80) || (perf === 'ELITE' && ovr >= 84 && rng.chance(0.75)) || (perf === 'GOOD' && ovr >= 90 && rng.chance(0.40))) {
      return 'AAA';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 65 && rng.chance(0.28)) return 'A';
    return 'AA';
  }

  // 3) AAA -> MLB (특출난 성적 시 콜업, 그 외 AAA 잔류!)
  if (cur === 'AAA') {
    if ((perf === 'MONSTER' && ovr >= 98 && rng.chance(0.70)) || (perf === 'ELITE' && ovr >= 104 && rng.chance(0.45))) {
      return 'MLB';
    }
    if (!recentMoved && canMoveTo('NPB') && pref.includes('NPB') && name !== '미국' && age >= 26 && age <= 31 && perf === 'ELITE' && ovr >= 92 && ovr < 102 && rng.chance(0.06)) {
      return 'NPB';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 75 && rng.chance(0.28)) {
      return 'AA';
    }
    return 'AAA';
  }

  // 4) MLB -> 웬만하면 MLB에 쭉 잔류! 심각한 부진+기량 붕괴 시에만 AAA 강등 (일본→미국→일본 왕복 금지!)
  if (cur === 'MLB') {
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 96 && rng.chance(0.35)) {
      return 'AAA';
    }
    if (!recentMoved && perf === 'POOR' && ovr < 88 && rng.chance(0.25)) {
      return 'AAA';
    }
    return 'MLB';
  }

  // 5) NPB2군 -> NPB 1군 승격
  if (cur === 'NPB2군') {
    if (perf === 'MONSTER' || perf === 'ELITE' || (perf === 'GOOD' && ovr >= 84 && rng.chance(0.60)) || ovr >= 92) return 'NPB';
    return 'NPB2군';
  }

  // 6) NPB -> 웬만하면 NPB에 쭉 잔류! 진짜 특출난 슈퍼스타 성적(MONSTER)일 때만 MLB 진출
  if (cur === 'NPB') {
    if (!recentMoved && canMoveTo('MLB') && perf === 'MONSTER' && ovr >= 114 && age <= 29 && rng.chance(0.28)) {
      return 'MLB';
    }
    if (!recentMoved && perf === 'COLLAPSE' && ovr < 80 && rng.chance(0.28)) {
      if (name === '일본') return 'NPB2군';
      if (name === '대만') return 'CPBL';
      return homeWinter || 'AAA';
    }
    return 'NPB';
  }

  // 7) 대만 CPBL -> 웬만하면 자국 리그 잔류, 특출난 성적(MONSTER) 시에만 상위 리그 진출
  if (cur === 'CPBL') {
    if (!recentMoved && perf === 'MONSTER' && ovr >= 90 && age <= 29 && rng.chance(0.22)) {
      const dest = rng.chance(0.70) ? 'NPB' : 'AAA';
      if (canMoveTo(dest)) return dest;
    }
    return 'CPBL';
  }

  // 8) 호주 ABL -> 웬만하면 잔류, 특출난 성적 시에만 AA/AAA 진출
  if (cur === 'ABL') {
    if (!recentMoved && perf === 'MONSTER' && ovr >= 85 && age <= 28 && rng.chance(0.22)) {
      const dest = ovr >= 90 ? 'AAA' : 'AA';
      if (canMoveTo(dest)) return dest;
    }
    return 'ABL';
  }

  // 9) 중남미 자국·윈터 리그 -> 웬만하면 잔류, 특출난 성적(MONSTER) 시에만 상위 진출
  if (['LIDOM', 'LVBP', 'LMP', 'LBPRC'].includes(cur)) {
    if (!recentMoved && perf === 'MONSTER' && ovr >= 106 && age <= 29 && rng.chance(0.25) && canMoveTo('MLB')) return 'MLB';
    if (!recentMoved && perf === 'MONSTER' && ovr >= 90 && age <= 28 && rng.chance(0.22) && canMoveTo('AAA')) return 'AAA';
    return cur;
  }

  return cur;
}

function rebuildWorldPlayerHistoryRealistically(p, countryMeta, rng, startYear = 2026) {
  if (!p || !Array.isArray(p.history) || p.history.length === 0) return;
  const sorted = p.history.slice().sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
  const latestYr = Number(sorted[sorted.length - 1].year || startYear);
  const rebuilt = [];
  let prevLg = null;
  let prevPrevLg = null;
  let prevLine = null;
  for (const old of sorted) {
    const yr = Number(old.year || startYear);
    const histOvr = clamp(Number(old.ovr || p.ovr || 80), 45, 138);
    const ageAtYr = Math.max(18, (p.age || 25) - Math.max(0, latestYr - yr));
    const lg = stepWorldPlayerLeague(countryMeta, {
      prevLeague: prevLg,
      prevPrevLeague: prevPrevLg,
      prevLine,
      pos: p.pos,
      ovr: histOvr,
      age: ageAtYr,
      rng,
      seasonYear: yr,
      startYear,
      history: rebuilt
    });
    const line = simulateWorldPlayerSeasonLine(rng, p.pos, lg, histOvr, yr);
    rebuilt.push(line);
    prevPrevLg = prevLg;
    prevLg = lg;
    prevLine = line;
  }
  p.history = rebuilt;
  if (rebuilt.length) {
    p.league = rebuilt[rebuilt.length - 1].league;
    p.lastStatYear = Number(rebuilt[rebuilt.length - 1].year || p.lastStatYear || startYear);
  }
}

function simulateWorldPlayerSeasonLine(rng, pos, leagueCode, ovr, year) {
  const spec = WORLD_LEAGUE_SPEC[leagueCode] || WORLD_LEAGUE_SPEC.A;
  const rel = ovr - spec.level;
  if (isPitcher(pos)) {
    const isSP = pos === 'SP';
    const scale = spec.games / 144;
    const pg = isSP
      ? clamp(Math.round(rng.int(22, 31) * scale), 6, 33)
      : clamp(Math.round(rng.int(42, 66) * scale), 12, 72);
    const ipNum = isSP
      ? clamp(Math.round(pg * rng.float(5.2, 6.7)), 28, 215)
      : clamp(Math.round(pg * rng.float(0.85, 1.25)), 12, 85);
    const era = Number(clamp(4.05 - rel * 0.052 + spec.pitEnv + rng.gaussian(0, 0.52), 1.35, 6.60).toFixed(2));
    const w = isSP
      ? clamp(Math.round(pg * clamp(0.42 - (era - 3.6) * 0.085, 0.12, 0.72)), 1, 22)
      : clamp(Math.round(pg * rng.float(0.04, 0.14)), 0, 10);
    const l = isSP
      ? clamp(Math.round(pg * clamp(0.32 + (era - 3.6) * 0.075, 0.08, 0.65)), 1, 18)
      : clamp(Math.round(pg * rng.float(0.03, 0.11)), 0, 8);
    const sv = !isSP && era <= 3.60 && rng.chance(0.45) ? clamp(Math.round(pg * rng.float(0.32, 0.62)), 3, 45) : 0;
    const so = Math.max(8, Math.round(ipNum * clamp(0.82 + rel * 0.010 + rng.gaussian(0, 0.14), 0.45, 1.48)));
    return { year, league: leagueCode, ovr, pg, ip: ipNum, w, l, sv, era, so };
  }
  const g = clamp(Math.round(spec.games * rng.float(0.72, 0.96)), 24, spec.games);
  const ab = Math.round(g * rng.float(3.45, 4.05));
  const avg = Number(clamp(0.258 + rel * 0.0023 + rng.gaussian(0, 0.022), 0.185, 0.375).toFixed(3));
  const h = Math.min(ab, Math.max(0, Math.round(ab * avg)));
  const hrRate = clamp(0.022 + Math.max(-14, rel) * 0.0014 + rng.gaussian(0, 0.012), 0.002, 0.095);
  const hr = Math.min(h, Math.max(0, Math.round(ab * hrRate)));
  const rbi = Math.max(hr, Math.round(hr * rng.float(2.1, 3.0) + h * rng.float(0.18, 0.30)));
  const ops = Number(clamp(avg * 2.58 + (hr / Math.max(1, ab)) * 3.1 + rng.gaussian(0, 0.035), 0.530, 1.150).toFixed(3));
  return { year, league: leagueCode, ovr, g, ab, h, hr, rbi, avg, ops };
}

function createWorldNationalPlayer(league, countryMeta, pos, ageOverride = null, yearForHist = null) {
  const rng = league.rng;
  const age = ageOverride ?? rng.int(20, 33);
  const ovr = clamp(Math.round(countryMeta.baseOvr + rng.gaussian(0, 5.2)), 48, 138);
  const startYear = league.startYear || 2026;
  const curYear = yearForHist ?? league.year;
  const used = new Set((league.worldNationalPlayers?.[countryMeta.name] || []).map((x) => x.name));
  const name = generateWorldPlayerName(rng, countryMeta.style, used);

  // Build 1~5 prior career seasons with realistic step-by-step league progression!
  const priorYears = Math.min(5, Math.max(1, age - 19));
  const history = [];
  let prevLg = null;
  let prevPrevLg = null;
  let prevLine = null;
  for (let y = curYear - priorYears + 1; y <= curYear; y++) {
    const yrsAgo = curYear - y;
    const pastOvr = clamp(Math.round(ovr - yrsAgo * rng.float(-1.2, 2.0)), 45, 138);
    const pastAge = Math.max(18, age - yrsAgo);
    const pastLg = stepWorldPlayerLeague(countryMeta, {
      prevLeague: prevLg,
      prevPrevLeague: prevPrevLg,
      prevLine,
      pos,
      ovr: pastOvr,
      age: pastAge,
      rng,
      seasonYear: y,
      startYear,
      history
    });
    const line = simulateWorldPlayerSeasonLine(rng, pos, pastLg, pastOvr, y);
    history.push(line);
    prevPrevLg = prevLg;
    prevLg = pastLg;
    prevLine = line;
  }
  const latest = history[history.length - 1];
  return {
    id: league.nextId('WP'),
    country: countryMeta.name,
    flag: countryMeta.flag,
    name,
    pos,
    age,
    ovr,
    peakAge: rng.int(26, 31),
    league: latest?.league || 'AAA',
    lastStatYear: curYear,
    lastAgedYear: curYear,
    retired: false,
    history
  };
}

function ensureCountryRosterUpToYear(league, countryName, targetYear) {
  const roster = league.worldNationalPlayers?.[countryName];
  const meta = COUNTRY_META_MAP.get(countryName);
  if (!meta || !Array.isArray(roster)) return;
  const rng = league.rng;
  const startYr = league.startYear || 2026;
  const yrTarget = Number(targetYear || league.year || 2026);

  for (const p of roster) {
    if (!p || p.retired) continue;
    p.history = p.history || [];
    const lastHistYr = p.history.length ? Math.max(...p.history.map((h) => Number(h.year || 0))) : (yrTarget - 1);
    const startSimYr = Math.max(lastHistYr + 1, p.lastStatYear ? (p.lastStatYear + 1) : (lastHistYr + 1));
    if (startSimYr > yrTarget) continue;
    for (let y = startSimYr; y <= yrTarget; y++) {
      if ((p.lastAgedYear || lastHistYr) < y) {
        p.age += 1;
        p.lastAgedYear = y;
      }
      const drift = p.age <= (p.peakAge || 28)
        ? rng.gaussian(1.1, 2.2)
        : p.age >= 33
          ? rng.gaussian(-2.4, 2.2)
          : rng.gaussian(-0.2, 1.9);
      const pull = (meta.baseOvr - p.ovr) * 0.08;
      p.ovr = clamp(Math.round(p.ovr + drift + pull), 45, 138);
      const prevLine = p.history.length ? p.history[p.history.length - 1] : null;
      const prevPrevLine = p.history.length >= 2 ? p.history[p.history.length - 2] : null;
      p.league = stepWorldPlayerLeague(meta, {
        prevLeague: prevLine?.league || p.league || null,
        prevPrevLeague: prevPrevLine?.league || null,
        prevLine,
        pos: p.pos,
        ovr: p.ovr,
        age: p.age,
        rng,
        seasonYear: y,
        startYear: startYr,
        history: p.history
      });
      if (!p.history.some((h) => Number(h.year) === y)) {
        p.history.push(simulateWorldPlayerSeasonLine(rng, p.pos, p.league, p.ovr, y));
        if (p.history.length > 12) p.history.shift();
      }
      p.lastStatYear = y;
    }
  }
}

export function ensureOverseasKoreanHistoryUpToYear(league, targetYear) {
  const yrTarget = Number(targetYear || league.year || 2026);
  const startYr = league.startYear || 2026;
  const rng = league.rng;
  for (const p of league.overseasKoreans || []) {
    if (!p) continue;
    p.history = p.history || [];
    // 기록이 아예 비어 있는 해외파 한국 선수는 나이에 맞춰 과거 해외 시즌부터 자연스럽게 생성!
    if (p.history.length === 0) {
      const priorCnt = clamp(Math.min(6, Math.max(1, (p.age || 24) - 19)), 1, 6);
      for (let i = 0; i < priorCnt; i++) {
        const sy = yrTarget - (priorCnt - 1) + i;
        appendOverseasSeasonHistory(p, sy, rng, i, priorCnt, startYr);
      }
      p.history.sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
      continue;
    }
    const lastHistYr = Math.max(...p.history.map((h) => Number(h.year || 0)));
    if (lastHistYr >= yrTarget) continue;
    const totalMissing = yrTarget - lastHistYr;
    for (let i = 0; i < totalMissing; i++) {
      const y = lastHistYr + 1 + i;
      if (!p.history.some((h) => Number(h.year) === y)) {
        appendOverseasSeasonHistory(p, y, rng, i, totalMissing, startYr);
      }
    }
    p.history.sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
  }
}

export function ensureOverseasForeignerHistoryUpToYear(league, targetYear) {
  const yrTarget = Number(targetYear || league.year || 2026);
  const startYr = league.startYear || 2026;
  const rng = league.rng;
  for (const f of league.overseasForeigners || []) {
    if (!f || f.retired) continue;
    f.history = f.history || [];
    const lastHistYr = f.history.length ? Math.max(...f.history.map((h) => Number(h.year || 0))) : (f.leftKboYear || yrTarget);
    if (lastHistYr >= yrTarget) continue;
    const totalMissing = yrTarget - lastHistYr;
    for (let i = 0; i < totalMissing; i++) {
      const y = lastHistYr + 1 + i;
      if (!f.history.some((h) => Number(h.year) === y)) {
        appendOverseasSeasonHistory(f, y, rng, i, totalMissing, startYr);
      }
    }
    f.history.sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
  }
}

export function updateOverseasForeignersOffseason(league) {
  league.overseasForeigners = league.overseasForeigners || [];
  ensureOverseasForeignerHistoryUpToYear(league, league.year);
  const stillPlaying = [];
  for (const f of league.overseasForeigners) {
    if (!f) continue;
    if (f.retired) {
      league.recordCareerArchive?.(f);
      continue;
    }
    f.age += 1;
    for (const k of Object.keys(f.ratings || {})) {
      const drift = f.age <= 29 ? league.rng.gaussian(0.3, 1.8) : f.age >= 33 ? league.rng.gaussian(-2.4, 2.0) : league.rng.gaussian(-0.7, 1.6);
      f.ratings[k] = clamp(Math.round((f.ratings[k] || 60) + drift), 28, 99);
    }
    const ovr = calcOVR(f);
    const retProb = f.age >= 41 ? 1.0
      : f.age >= 39 ? 0.65
      : f.age >= 37 ? 0.38
      : f.age >= 35 ? (ovr < 66 ? 0.35 : 0.16)
      : (ovr < 56 ? 0.45 : 0);
    if (retProb > 0 && league.rng.chance(retProb)) {
      f.retired = true;
      f.retiredYear = league.year;
      f.teamId = null;
      f.stats = createEmptyStats(league.year, null);
      league.recordCareerArchive?.(f);
    } else {
      stillPlaying.push(f);
    }
  }
  league.overseasForeigners = stillPlaying;
}

export function backfillAllOverseasHistories(league, targetYear = null) {
  const defaultEndYr = (league.phase === 'OFFSEASON' || league.phase === 'POSTSEASON' || (league.currentDay || 0) >= (league.seasonGames || 144))
    ? (league.year || 2026)
    : Math.max(league.startYear || 2026, (league.year || 2026) - 1);
  const endYr = Number(targetYear ?? defaultEndYr);
  const startYr = league.startYear || 2026;

  // 기존 세이브의 무분별한 해외 리그 왕복 기록을 현실적인 정착/특출난 승격 커리어로 일괄 보정 (1회 마이그레이션)
  if (!league.overseasCareerLogicVersion || league.overseasCareerLogicVersion < 3) {
    for (const [countryName, roster] of Object.entries(league.worldNationalPlayers || {})) {
      const meta = COUNTRY_META_MAP.get(countryName);
      if (!meta || !Array.isArray(roster)) continue;
      for (const wp of roster) rebuildWorldPlayerHistoryRealistically(wp, meta, league.rng, startYr);
    }
    for (const wp of Object.values(league.retiredWorldPlayers || {})) {
      const meta = COUNTRY_META_MAP.get(wp?.country);
      if (meta) rebuildWorldPlayerHistoryRealistically(wp, meta, league.rng, startYr);
    }
    for (const p of [
      ...(league.players || []),
      ...(league.foreignPool || []),
      ...(league.asiaQuarterPool || []),
      ...(league.overseasKoreans || []),
      ...(league.careerArchive || [])
    ]) {
      if (!p || (!p.isForeign && !p.isAsiaQuarter && !p.isOverseasKorean)) continue;
      rebuildOverseasHistoryRealistically(p, league.rng, startYr);
    }
    league.overseasCareerLogicVersion = 3;
  }

  for (const countryName of Object.keys(league.worldNationalPlayers || {})) {
    ensureCountryRosterUpToYear(league, countryName, endYr);
  }
  ensureOverseasKoreanHistoryUpToYear(league, endYr);
  ensureOverseasForeignerHistoryUpToYear(league, endYr);
}

export function getOrCreateCountryRoster(league, countryName) {
  league.worldNationalPlayers = league.worldNationalPlayers || {};
  league.retiredWorldPlayers = league.retiredWorldPlayers || {};
  const meta = COUNTRY_META_MAP.get(countryName) || { name: countryName, flag: '🌐', baseOvr: 75, region: 'AMERICAS', leagues: ['AA', 'A'], style: 'EN' };

  if (!league.worldNationalPlayers[countryName] || league.worldNationalPlayers[countryName].length < 14) {
    const existing = league.worldNationalPlayers[countryName] || [];
    const needPositions = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'SP', 'SP', 'SP', 'SP', 'RP', 'RP', 'RP'];
    league.worldNationalPlayers[countryName] = existing;
    for (let i = existing.length; i < needPositions.length; i++) {
      existing.push(createWorldNationalPlayer(league, meta, needPositions[i]));
    }
  }
  // 매 시즌 국제대회 진입 시 해외 국가대표 선수들의 최신 연도(league.year) 해외 성적을 자동 반영!
  ensureCountryRosterUpToYear(league, countryName, league.year);
  return league.worldNationalPlayers[countryName];
}

export function getWorldPlayerById(league, worldPlayerId) {
  if (!worldPlayerId) return null;
  for (const list of Object.values(league.worldNationalPlayers || {})) {
    const found = list.find((p) => p.id === worldPlayerId);
    if (found) return found;
  }
  return league.retiredWorldPlayers?.[worldPlayerId] || null;
}

// 매년 오프시즌: 해외 국가대표 선수들 최신 시즌 성적 반영, 은퇴 및 세대교체 진행!
export function advanceWorldNationalRosters(league) {
  league.worldNationalPlayers = league.worldNationalPlayers || {};
  league.retiredWorldPlayers = league.retiredWorldPlayers || {};
  const rng = league.rng;
  const simYear = league.year;

  for (const [countryName, roster] of Object.entries(league.worldNationalPlayers)) {
    const meta = COUNTRY_META_MAP.get(countryName);
    if (!meta || !Array.isArray(roster)) continue;
    ensureCountryRosterUpToYear(league, countryName, simYear);
    const nextRoster = [];
    const retiredPositions = [];

    for (const p of roster) {
      const shouldRet = p.age >= 39 || (p.age >= 35 && rng.chance(0.40)) || (p.age >= 33 && p.ovr < meta.baseOvr - 10 && rng.chance(0.45));
      if (shouldRet) {
        p.retired = true;
        p.retiredYear = simYear;
        // 은퇴한 해외 선수도 과거 국제대회 박스스코어에서 클릭 시 열람 가능하도록 아카이브 보관 (최대 250명)
        league.retiredWorldPlayers[p.id] = p;
        retiredPositions.push(p.pos);
      } else {
        nextRoster.push(p);
      }
    }

    // 은퇴 자리에 해당 국가 신예 데뷔!
    for (const pos of retiredPositions) {
      nextRoster.push(createWorldNationalPlayer(league, meta, pos, rng.int(19, 23), simYear));
    }
    league.worldNationalPlayers[countryName] = nextRoster;
  }

  // Keep retired archive bounded for compact saves
  const retKeys = Object.keys(league.retiredWorldPlayers);
  if (retKeys.length > 260) {
    for (const k of retKeys.slice(0, retKeys.length - 240)) {
      delete league.retiredWorldPlayers[k];
    }
  }
}

function pickUnique(rng, list, count, excludeSet = new Set()) {
  const cand = list.filter((x) => !excludeSet.has(x));
  return rng.shuffle(cand).slice(0, count);
}

// #7 대회별 현실 참가 기준 & 예선 통과제 반영 대진표 생성!
export function getTournamentBlueprint(tournamentId, league = null) {
  const rng = league?.rng || {
    shuffle: (a) => [...a].sort(() => Math.random() - 0.5),
    pick: (a) => a[Math.floor(Math.random() * a.length)],
    chance: (p) => Math.random() < p
  };

  if (tournamentId === 'WBC') {
    // 20개국 본선 (상위 15 자동진출 + 나머지 24개국 중 예선 통과 4개국 + 대한민국)
    const autoTop = WORLD_COUNTRIES.slice(0, 15).map((c) => c.name);
    const qualPool = WORLD_COUNTRIES.slice(15).map((c) => c.name);
    // 아시아/오세아니아 대표 대만·호주는 예선 강호로 높은 확률 통과, 나머지 중 깜짝 통과국 포함!
    const qualWinners = [];
    for (const mustLikely of ['대만', '호주']) {
      if (rng.chance(0.88)) qualWinners.push(mustLikely);
    }
    const otherQualCands = qualPool.filter((n) => !qualWinners.includes(n));
    qualWinners.push(...pickUnique(rng, otherQualCands, Math.max(0, 4 - qualWinners.length)));
    const qualified = [...autoTop, ...qualWinners];
    const missed = WORLD_COUNTRIES.map((c) => c.name).filter((n) => !qualified.includes(n));

    // 한국 도쿄 라운드 조: 일본 + (대만/호주 중 본선 진출국) + 예선통과 아시아/유럽 1~2팀
    const bPool = ['일본'];
    if (qualified.includes('대만')) bPool.push('대만');
    if (qualified.includes('호주')) bPool.push('호주');
    const extras = pickUnique(rng, qualWinners.filter((n) => !bPool.includes(n)), 4 - bPool.length);
    bPool.push(...extras);
    while (bPool.length < 4) {
      const fb = pickUnique(rng, qualified, 1, new Set(bPool))[0];
      if (!fb) break;
      bPool.push(fb);
    }
    // 한국 조 순서는 약팀→강팀 순으로 재미있게 배치
    bPool.sort((a, b) => (COUNTRY_POWER[a] || 70) - (COUNTRY_POWER[b] || 70));

    const otherStrong = qualified.filter((n) => !bPool.includes(n));
    return {
      poolLabel: 'B조 (도쿄 라운드)',
      groupOpponents: bPool,
      qualifiedCount: qualified.length + 1,
      missedSample: missed.slice(0, 8),
      needGroupWins: 3,
      knockoutStages: [
        { stage: '8강전', pool: otherStrong.slice(0, 8) },
        { stage: '4강 준결승', pool: otherStrong.slice(0, 6) },
        { stage: '결승전', pool: ['미국', '도미니카', '일본', '베네수엘라', '쿠바'] }
      ],
      powerShift: 0
    };
  }

  if (tournamentId === 'PREMIER_PRO') {
    // 세계 상위 12개국 한정 (대한민국 포함 12개국 → 나머지 28개국 불참!)
    const top11 = WORLD_COUNTRIES.slice(0, 11).map((c) => c.name);
    // 가끔 대만·호주·네덜란드·이탈리아가 상위 12위권 진입 반영
    const topPool = [...top11];
    if (rng.chance(0.75)) topPool[topPool.length - 1] = '대만';
    if (rng.chance(0.55)) topPool[topPool.length - 2] = '네덜란드';
    const bGroup = ['일본'];
    if (topPool.includes('대만')) bGroup.push('대만');
    const fill = pickUnique(rng, topPool.filter((n) => !bGroup.includes(n)), 4 - bGroup.length);
    bGroup.push(...fill);
    bGroup.sort((a, b) => (COUNTRY_POWER[a] || 70) - (COUNTRY_POWER[b] || 70));
    const koPool = topPool.filter((n) => !bGroup.includes(n));
    return {
      poolLabel: 'B조 예선 (상위 12개국)',
      groupOpponents: bGroup,
      qualifiedCount: 12,
      needGroupWins: 3,
      knockoutStages: [
        { stage: '슈퍼라운드', pool: koPool.slice(0, 5) },
        { stage: '결승전', pool: ['미국', '도미니카', '일본', '베네수엘라', '쿠바'] }
      ],
      powerShift: -2 // MLB 40인 로스터 일부 불참
    };
  }

  if (tournamentId === 'OLYMPICS') {
    // 대륙 예선 통과 6개국 정예 (나머지 34개국 불참!)
    const americas = pickUnique(rng, ['미국', '도미니카', '베네수엘라', '멕시코', '쿠바', '푸에르토리코', '캐나다'], 2);
    const euroOcean = pickUnique(rng, ['이스라엘', '네덜란드', '이탈리아', '호주', '스페인'], 1);
    const asia2 = rng.chance(0.75) ? ['일본', '대만'] : ['일본', '호주'];
    const opps = [...new Set([...asia2, ...americas, ...euroOcean])].slice(0, 4);
    opps.sort((a, b) => (COUNTRY_POWER[a] || 70) - (COUNTRY_POWER[b] || 70));
    return {
      poolLabel: '올림픽 본선 (6개국 정예)',
      groupOpponents: opps,
      qualifiedCount: 6,
      needGroupWins: 2,
      knockoutStages: [
        { stage: '4강 준결승', pool: [...americas, '일본'] },
        { stage: '결승전', pool: [...americas, '일본'] }
      ],
      powerShift: -3
    };
  }

  if (tournamentId === 'ASIAN_GAMES') {
    // 아시아 국가 전용! (일본, 대만, 중국, 필리핀, 파키스탄, 라오스, 베트남, 싱가포르, 홍콩 + 대한민국)
    const asiaMinor = ['필리핀', '파키스탄', '라오스', '베트남', '싱가포르', '홍콩'];
    const pick1 = pickUnique(rng, asiaMinor, 1);
    const groupOpps = [...pick1, '중국', '대만', '일본'];
    return {
      poolLabel: '아시안게임',
      groupOpponents: groupOpps,
      qualifiedCount: 10,
      needGroupWins: 3,
      knockoutStages: [
        { stage: '결승전', pool: ['대만', '일본'] }
      ],
      powerShift: -9 // U-25 대표팀 편성
    };
  }

  // APBC: 아시아 국가 + 호주만 참가하는 U-24 국제대회
  const asiaExtra = pickUnique(rng, ['중국', '필리핀', '싱가포르'], 1);
  const apbcOpps = ['호주', '대만', '일본'];
  if (asiaExtra.length && rng.chance(0.35)) apbcOpps.unshift(asiaExtra[0]);
  return {
    poolLabel: 'APBC (아시아·호주 U-24)',
    groupOpponents: apbcOpps,
    qualifiedCount: apbcOpps.length + 1,
    needGroupWins: Math.max(2, apbcOpps.length - 1),
    knockoutStages: [
      { stage: '결승전', pool: ['일본', '대만', '호주'] }
    ],
    powerShift: -10
  };
}

export function createInitialOverseasKoreans(rng, nextIdFn, year, usedNames = null) {
  const list = [];
  const krPositions = ['SP', 'SP', 'SS', 'CF', 'OF'];
  for (let i = 0; i < 5; i++) {
    const pos = krPositions[i] === 'OF' ? rng.pick(['LF', 'RF']) : krPositions[i];
    list.push(createPlayer({
      rng, id: nextIdFn('OK'), pos, age: rng.int(23, 31),
      tier: 'OVERSEAS_KR', year, teamId: null,
      isOverseasKorean: true, isHeritage: false,
      originLeague: rng.chance(0.75) ? 'MLB' : 'NPB',
      originCountry: '한국',
      customName: generateKoreanName(rng, usedNames),
      entryPath: '해외 리그 직행',
      usedNames
    }));
  }
  const hNames = rng.shuffle(HERITAGE_NAMES).slice(0, 5);
  const hPos = ['SP', 'RP', '2B', '3B', 'RF'];
  for (let i = 0; i < 5; i++) {
    list.push(createPlayer({
      rng, id: nextIdFn('OK'), pos: hPos[i], age: rng.int(24, 32),
      tier: 'OVERSEAS_KR', year, teamId: null,
      isOverseasKorean: true, isHeritage: true,
      originLeague: rng.chance(0.7) ? 'MLB' : 'AAA',
      originCountry: '한국계',
      customName: hNames[i],
      entryPath: '한국계 해외 선수',
      usedNames
    }));
  }
  return list;
}

export function updateOverseasKoreansOffseason(league) {
  // 해외 국가대표 영속 선수단 + 해외 진출 외국인 선수도 매년 함께 성장/성적 누적/은퇴!
  advanceWorldNationalRosters(league);
  updateOverseasForeignersOffseason(league);
  // 누락된 과거 연도부터 올해(league.year)까지 해외파 성적 일괄 보충!
  ensureOverseasKoreanHistoryUpToYear(league, league.year);

  const uTurnCandidates = [];
  const nextPool = [];

  for (const p of league.overseasKoreans || []) {
    p.age += 1;
    for (const k of Object.keys(p.ratings)) {
      const drift = p.age <= 27 ? league.rng.gaussian(1.1, 2.0) : p.age >= 32 ? league.rng.gaussian(-2.0, 2.0) : league.rng.gaussian(0, 1.5);
      p.ratings[k] = Math.max(30, Math.min(99, Math.round(p.ratings[k] + drift)));
    }
    const ovr = calcOVR(p);

    // #1 신인 드래프트 해외 직행 유망주 2단계 복귀: 복귀 결정 후 3년 유예가 끝나야 KBO 신인 드래프트 참가!
    if (p.pendingUTurn) {
      const targetDraftYear = p.eligibleDraftYear || (league.year + 1);
      if ((league.year + 1) >= targetDraftYear) {
        p.isOverseasKorean = false;
        p.isAmateurDefector = false;
        p.pendingUTurn = false;
        p.isUTurn = true;
        p.schoolType = '해외유턴';
        uTurnCandidates.push(p);
        league.addNews(
          `[해외 유턴 참가] 3년 유예를 마친 ${p.name}(${p.pos}, ${p.age}세)이 ${league.year + 1}년 KBO 신인 드래프트에 참가합니다!`,
          'accent'
        );
        continue;
      }
      // 아직 3년 유예 기간 중 -> 풀에서 절대 삭제하지 않고 유지
      nextPool.push(p);
      continue;
    }

    // 해외 직행 유망주가 해외에서 부진·방출·노쇠 등으로 KBO 복귀를 결정 -> 결정 시점부터 3년 뒤 신인 드래프트 참가 예정!
    const yearsAbroad = p.defectedYear ? ((league.year + 1) - p.defectedYear) : Math.max(0, p.age - 18);
    if (p.isAmateurDefector && yearsAbroad >= 1 && (ovr < 70 || p.age >= 25) && p.age <= 32) {
      const returnProb = ovr < 64 ? 0.42 : ovr < 70 ? 0.28 : 0.22;
      if (league.rng.chance(returnProb)) {
        p.pendingUTurn = true;
        p.returnDeclaredYear = league.year;
        p.eligibleDraftYear = league.year + 3;
        const reasonTxt = ovr < 64 ? '해외 방출·부진으로' : p.age >= 26 ? '해외 생활을 정리하고' : '성적 부진으로';
        league.addNews(
          `[해외 유턴 결정] ${p.originLeague}에 직행했던 ${p.name}(${p.pos}, ${p.age}세)이 ${reasonTxt} KBO 복귀를 결정했습니다. 3년 유예 후 ${p.eligibleDraftYear}년 신인 드래프트 참가 예정!`,
          'accent'
        );
        nextPool.push(p);
        continue;
      }
    }

    // #38 KBO 경험이 없는 순수 해외파 한국인(한국계 제외)도 해외에서 하락/노쇠 후 KBO 진출 시 신인 드래프트 참가!
    if (!p.isAmateurDefector && !p.postedFromKboYear && !p.leftVia && !p.isHeritage && (ovr < 74 || p.age >= 29) && p.age <= 34) {
      if (league.rng.chance(0.14)) {
        p.isOverseasKorean = false;
        p.isUTurn = true;
        p.schoolType = '해외유턴';
        uTurnCandidates.push(p);
        league.addNews(`[해외파 드래프트 참가] ${p.originLeague}에서 활약하던 ${p.name}(${p.pos}, ${p.age}세)이 KBO 신인 드래프트에 참가합니다!`, 'accent');
        continue;
      }
    }
    if (p.age <= 39 && (ovr >= 56 || p.postedFromKboYear || p.leftVia)) {
      nextPool.push(p);
    } else if (p.postedFromKboYear || p.leftVia || (p.career?.pa || 0) > 0 || (p.career?.outs || 0) > 0) {
      // KBO 경력이 있는 해외파 선수가 해외에서 은퇴 시 커리어 아카이브 보존 (TOP 100 & 명전 3년 후 자격 유지!)
      p.retired = true;
      p.retiredYear = league.year;
      p.teamId = null;
      p.stats = createEmptyStats(league.year, null);
      league.recordCareerArchive?.(p);
    }
  }

  const used = league.getUsedNameSet();
  while (nextPool.length < 9) {
    const isHer = league.rng.chance(0.5);
    const pos = league.rng.chance(0.42) ? league.rng.pick(['SP', 'RP']) : league.rng.pick(POSITIONS.BATTERS);
    const hCand = HERITAGE_NAMES.find((n) => !used.has(n));
    const nm = (isHer && hCand) ? hCand : generateKoreanName(league.rng, used);
    used.add(nm);
    nextPool.push(createPlayer({
      rng: league.rng, id: league.nextId('OK'), pos, age: league.rng.int(22, 29),
      tier: 'OVERSEAS_KR', year: league.year + 1, teamId: null,
      isOverseasKorean: true, isHeritage: isHer && !!hCand,
      originLeague: league.rng.chance(0.7) ? 'MLB' : 'NPB',
      originCountry: (isHer && !!hCand) ? '한국계' : '한국',
      customName: nm,
      entryPath: isHer ? '한국계 해외 선수' : '해외 리그 활약',
      usedNames: used
    }));
  }

  league.overseasKoreans = nextPool;
  return uTurnCandidates;
}

export function getEligibleNationalPool(league, tournament) {
  const domestic = league.players.filter((p) => p.teamId && !p.isForeign && !p.isAsiaQuarter);
  ensureOverseasKoreanHistoryUpToYear(league, league.year);
  const overseas = (league.overseasKoreans || []).filter((p) => !p.pendingUTurn);
  const all = [...domestic, ...overseas];

  if (!tournament.maxAge) {
    return all.map((p) => ({ player: p, isWildcard: false }));
  }

  return all
    .filter((p) => {
      if (p.age <= tournament.maxAge) return true;
      if (tournament.wildcards > 0) {
        if (!tournament.wildcardMaxAge || p.age <= tournament.wildcardMaxAge) return true;
      }
      return false;
    })
    .map((p) => ({
      player: p,
      isWildcard: p.age > tournament.maxAge
    }));
}

export function getTournamentRosterLimit(tournament) {
  if (tournament?.rosterSize) return tournament.rosterSize;
  const byId = { WBC: 30, PREMIER_PRO: 28, APBC: 28, ASIAN_GAMES: 24, OLYMPICS: 24 };
  return byId[tournament?.id] || 28;
}

const NT_FIELD_POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const NT_POS_KO = { C: '포수(C)', '1B': '1루수(1B)', '2B': '2루수(2B)', '3B': '3루수(3B)', SS: '유격수(SS)', LF: '좌익수(LF)', CF: '중견수(CF)', RF: '우익수(RF)' };

function canPlayFieldPos(player, pos) {
  return Boolean(player && (player.pos === pos || (player.secondaryPositions || []).includes(pos)));
}

function isCatcherCapable(player) {
  return canPlayFieldPos(player, 'C');
}

// 이분 매칭(증가 경로)으로 야수 엔트리가 8개 수비 포지션 전원을 주·부포지션으로 동시 커버 가능한지 검사
export function findUncoveredFieldPositions(batters) {
  const list = (batters || []).filter((p) => p && !isPitcher(p.pos));
  const matchPlayerToPos = new Map(); // playerIdx -> pos
  const matchPosToPlayer = new Map(); // pos -> playerIdx

  const tryAugment = (pos, visited) => {
    for (let i = 0; i < list.length; i++) {
      if (visited.has(i) || !canPlayFieldPos(list[i], pos)) continue;
      visited.add(i);
      const prevPos = matchPlayerToPos.get(i);
      if (!prevPos || tryAugment(prevPos, visited)) {
        matchPlayerToPos.set(i, pos);
        matchPosToPlayer.set(pos, i);
        return true;
      }
    }
    return false;
  };

  const uncovered = [];
  for (const pos of NT_FIELD_POSITIONS) {
    if (!tryAugment(pos, new Set())) uncovered.push(pos);
  }
  return uncovered;
}

export function validateNationalRoster(selectedEntries, tournament) {
  const maxSize = getTournamentRosterLimit(tournament);
  if (selectedEntries.length < 14 || selectedEntries.length > maxSize) {
    return { ok: false, msg: `${tournament?.name || '대표팀'} 엔트리는 14~${maxSize}명 사이로 구성해야 합니다. (현재 ${selectedEntries.length}명)` };
  }
  const pitchers = selectedEntries.filter((e) => isPitcher(e.player.pos)).length;
  const batters = selectedEntries.length - pitchers;
  if (pitchers < 6 || batters < 8) {
    return { ok: false, msg: `투수 최소 6명, 야수 최소 8명이 필요합니다. (현재 투수 ${pitchers} / 야수 ${batters})` };
  }
  const batterPlayers = selectedEntries.map((e) => e.player).filter((p) => !isPitcher(p.pos));
  const uncovered = findUncoveredFieldPositions(batterPlayers);
  if (uncovered.length > 0) {
    const names = uncovered.map((p) => NT_POS_KO[p] || p).join(', ');
    return { ok: false, msg: `국가대표 명단에서 ${names} 포지션을 소화할 선수가 부족합니다. (주·부포지션 기준)` };
  }
  if (tournament.maxAge) {
    const wcs = selectedEntries.filter((e) => e.isWildcard);
    if (wcs.length > tournament.wildcards) {
      return { ok: false, msg: `와일드카드는 최대 ${tournament.wildcards}명까지만 선발할 수 있습니다. (현재 ${wcs.length}명)` };
    }
  }
  return { ok: true, msg: '유효한 국가대표 명단입니다.' };
}

export function autoSelectNationalRoster(league, tournament) {
  const pool = getEligibleNationalPool(league, tournament);
  const scoreEntry = (e) => calcOVR(e.player) + (e.player.stats?.war || 0) * 1.4;
  pool.sort((a, b) => scoreEntry(b) - scoreEntry(a));

  const targetSize = getTournamentRosterLimit(tournament);
  const targetPitchers = targetSize >= 30 ? 15 : targetSize >= 28 ? 14 : 11;
  const targetBatters = targetSize - targetPitchers;
  const maxWc = tournament.maxAge ? (tournament.wildcards || 0) : 999;

  const picked = [];
  const pickedIds = new Set();
  let wcUsed = 0;
  let pitchers = 0;
  let batters = 0;

  const tryPick = (e) => {
    if (!e || pickedIds.has(e.player.id) || picked.length >= targetSize) return false;
    if (e.isWildcard && wcUsed >= maxWc) return false;
    const isP = isPitcher(e.player.pos);
    if (isP && pitchers >= targetPitchers) return false;
    if (!isP && batters >= targetBatters) return false;
    picked.push(e);
    pickedIds.add(e.player.id);
    if (e.isWildcard) wcUsed += 1;
    if (isP) pitchers += 1;
    else batters += 1;
    return true;
  };

  // 1) 포수 최소 2명 우선 확보 (주포지션 C 최우선, 부족 시 부포지션 C 보충 — 포수 아닌 선수가 포수 보는 현상 원천 차단!)
  let catchersPicked = 0;
  for (const e of pool) {
    if (catchersPicked >= 2) break;
    if (e.player.pos === 'C' && tryPick(e)) catchersPicked += 1;
  }
  if (catchersPicked < 2) {
    for (const e of pool) {
      if (catchersPicked >= 2) break;
      if ((e.player.secondaryPositions || []).includes('C') && tryPick(e)) catchersPicked += 1;
    }
  }

  // 2) 주전 수비 포지션(1B·2B·3B·SS·LF·CF·RF) 최소 1명씩 균형 확보 (주포지션 우선 -> 부포지션)
  for (const pos of ['SS', '2B', '3B', '1B', 'CF', 'LF', 'RF']) {
    let found = false;
    for (const e of pool) {
      if (e.player.pos === pos && tryPick(e)) { found = true; break; }
    }
    if (!found) {
      for (const e of pool) {
        if ((e.player.secondaryPositions || []).includes(pos) && tryPick(e)) break;
      }
    }
  }

  // 3) 잔여 투수·야수 슬롯은 기량 순으로 채움
  for (const e of pool) {
    if (picked.length >= targetSize) break;
    tryPick(e);
  }
  return picked;
}

function buildSingleTournamentState(league, tournament) {
  const eligible = getEligibleNationalPool(league, tournament);
  eligible.sort((a, b) => calcOVR(b.player) - calcOVR(a.player));
  const autoPicked = autoSelectNationalRoster(league, tournament);
  const bp = getTournamentBlueprint(tournament.id, league);
  for (const cn of bp.groupOpponents || []) {
    getOrCreateCountryRoster(league, cn);
  }
  // 수동 선발 시에도 8개 전 포지션 후보가 항상 노출되도록 상위 90명 + 포지션별 최상위 6명(포수 10명) + 자동선발 인원 보장
  const eligIdSet = new Set(eligible.slice(0, 90).map((e) => e.player.id));
  for (const e of autoPicked) eligIdSet.add(e.player.id);
  for (const pos of NT_FIELD_POSITIONS) {
    const need = pos === 'C' ? 10 : 6;
    let added = 0;
    for (const e of eligible) {
      if (added >= need) break;
      if (canPlayFieldPos(e.player, pos)) {
        eligIdSet.add(e.player.id);
        added += 1;
      }
    }
  }
  return {
    tournament,
    blueprint: bp,
    phase: league.settings?.manualNationalTeam ? 'SELECT' : 'PLAYING',
    eligibleIds: [...eligIdSet],
    selectedIds: autoPicked.map((e) => e.player.id),
    groupIdx: 0,
    groupW: 0,
    groupL: 0,
    koIdx: -1,
    matches: [],
    lastMatch: null,
    completed: false,
    result: null
  };
}

export function prepareNationalTeamPhase(league) {
  league.deferredTournaments = league.deferredTournaments || [];
  const { scheduled, nextDeferredIds } = getScheduledTournamentsForYear(
    league.year,
    league.startYear,
    league.deferredTournaments
  );
  league.deferredTournaments = nextDeferredIds;
  if (!scheduled.length) return null;

  const firstState = buildSingleTournamentState(league, scheduled[0]);
  return {
    year: league.year,
    queue: scheduled,
    queueIdx: 0,
    deferredNextYear: nextDeferredIds,
    completedResults: [],
    allCompleted: false,
    ...firstState
  };
}

// 1년에 2개 대회가 잡힌 경우, 1번째 대회 종료 후 2번째 대회로 전환!
export function advanceToNextNationalTournament(league, ntState) {
  if (!ntState || !ntState.completed) return false;
  const nextIdx = (ntState.queueIdx || 0) + 1;
  if (!ntState.queue || nextIdx >= ntState.queue.length) {
    ntState.allCompleted = true;
    return false;
  }
  if (ntState.result && !(ntState.completedResults || []).some((r) => r.tournamentId === ntState.result.tournamentId)) {
    ntState.completedResults = ntState.completedResults || [];
    ntState.completedResults.push(ntState.result);
  }
  const nextState = buildSingleTournamentState(league, ntState.queue[nextIdx]);
  ntState.queueIdx = nextIdx;
  Object.assign(ntState, nextState);
  return true;
}

function buildBatterBoxscore(rng, lineup, totalRuns, isWorld = false) {
  let remRbi = totalRuns;
  let remRuns = totalRuns;
  const rows = lineup.map((p, idx) => {
    const ab = rng.int(3, 5);
    const h = clamp(Math.round(rng.float(0, 2.3) + (totalRuns >= 5 ? 0.4 : 0)), 0, ab);
    const hr = h > 0 && remRbi > 0 && rng.chance(0.18) ? 1 : 0;
    const rbi = (h > 0 && remRbi > 0) ? Math.min(remRbi, hr ? rng.int(1, 2) : (rng.chance(0.45) ? 1 : 0)) : 0;
    remRbi = Math.max(0, remRbi - rbi);
    const bb = rng.chance(0.22) ? 1 : 0;
    const baseR = hr > 0 && remRuns > 0 ? Math.min(remRuns, hr) : 0;
    remRuns = Math.max(0, remRuns - baseR);
    const outsMade = Math.max(0, ab - h);
    const so = outsMade > 0 ? Math.min(outsMade, rng.chance(0.55) ? rng.int(1, Math.min(2, outsMade)) : 0) : 0;
    return {
      order: idx + 1,
      id: p.id,
      isWorld,
      name: p.name,
      pos: p.pos,
      league: p.league || null,
      ovr: isWorld ? p.ovr : calcOVR(p),
      ab, h, hr, rbi, r: baseR, bb, so
    };
  });
  if (remRbi > 0 && rows[3]) rows[3].rbi += remRbi;
  let rGuard = 0;
  while (remRuns > 0 && rows.length > 0 && rGuard < 30) {
    rGuard += 1;
    const onBase = rows.filter((b) => (b.h + b.bb) > b.r);
    const target = onBase.length ? rng.pick(onBase) : rng.pick(rows);
    target.r += 1;
    remRuns -= 1;
  }
  return rows;
}

function buildPitcherBoxscore(rng, usedPitchers, totalInnings, runsAllowed, teamWon, scoreDiff, isWorld = false) {
  let remOuts = totalInnings * 3;
  let remEr = runsAllowed;
  return usedPitchers.map((p, idx) => {
    const isLast = idx === usedPitchers.length - 1;
    const outs = isLast ? Math.max(3, remOuts) : Math.min(remOuts - 3, idx === 0 ? rng.int(12, 18) : rng.int(3, 6));
    remOuts = Math.max(0, remOuts - outs);
    const er = isLast ? remEr : Math.min(remEr, rng.int(0, Math.max(1, Math.ceil(remEr * 0.6))));
    remEr = Math.max(0, remEr - er);
    const ip = `${Math.floor(outs / 3)}.${outs % 3}`;
    const decision = idx === 0 ? (teamWon ? '승' : '패') : (isLast && teamWon && scoreDiff <= 3 ? '세' : '');
    return {
      id: p.id,
      isWorld,
      name: p.name,
      league: p.league || null,
      ovr: isWorld ? p.ovr : calcOVR(p),
      decision,
      ip,
      h: Math.max(er, rng.int(1, 5)),
      er,
      bb: rng.int(0, 2),
      so: Math.max(0, Math.round((outs / 3) * rng.float(0.6, 1.4)))
    };
  });
}

function synthesizeSimWorldPlayer(wp, powerShift, year) {
  // 1구 1구 KBO 동일 시뮬레이터에 투입할 해외 국가대표 선수 객체 생성 (원본 wp 불변 유지)
  const eff = clamp(Math.round((wp.ovr || 75) + (powerShift || 0)), 45, 138);
  const seed = String(wp.id || wp.name).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const jitter = (k) => (((seed * (k + 13)) % 9) - 4);
  const v = (k) => clamp(eff + jitter(k), 35, 138);
  const pit = isPitcher(wp.pos);
  return {
    id: wp.id,
    isWorld: true,
    league: wp.league || '-',
    country: wp.country,
    flag: wp.flag || '🌐',
    name: wp.name,
    pos: wp.pos,
    age: wp.age,
    hands: (seed % 4 === 0) ? '좌투좌타' : '우투우타',
    injuryDays: 0,
    fatigue: 0,
    rosterLevel: 1,
    stats: createEmptyStats(year, 'NT_OPP'),
    ratings: pit
      ? {
          velocity: v(1), stuff: v(2), control: v(3), mental: v(4), stamina: wp.pos === 'SP' ? clamp(eff + 4, 55, 99) : clamp(eff - 12, 38, 82),
          fastball: v(5), breaking: v(6), fielding: v(7), reflex: v(8), pickoff: v(9), matchup: v(10), health: 75
        }
      : {
          contact: v(1), power: v(2), eye: v(3), mental: v(4), speed: v(5), baserunning: v(6),
          throw: v(7), fielding: v(8), reflex: v(9), matchup: v(10), health: 75
        },
    pitches: pit ? (() => {
      const fb = (seed % 5 === 0) ? { id: 'SINKER', name: '싱커', category: 'FB', rating: v(11) } : { id: 'FOUR_SEAM', name: '포심', category: 'FB', rating: v(11) };
      const brk1 = (seed % 3 === 0) ? { id: 'SWEEPER', name: '스위퍼', category: 'BRK', rating: v(12) } : { id: 'SLIDER', name: '슬라이더', category: 'BRK', rating: v(12) };
      const off1 = (seed % 3 === 1) ? { id: 'SPLITTER', name: '스플리터', category: 'FB', rating: v(13) }
        : (seed % 3 === 2) ? { id: 'FORKBALL', name: '포크볼', category: 'OFF', rating: v(13) }
        : { id: 'CHANGEUP', name: '체인지업', category: 'OFF', rating: v(13) };
      const list = [fb, brk1, off1];
      if (wp.pos === 'SP' || seed % 2 === 0) {
        list.push((seed % 2 === 0)
          ? { id: 'CURVE', name: '커브', category: 'BRK', rating: v(14) }
          : { id: 'CUTTER', name: '커터', category: 'FB', rating: v(14) });
      }
      if (wp.pos === 'SP' && seed % 2 === 1) {
        list.push({ id: 'TWO_SEAM', name: '투심', category: 'FB', rating: v(15) });
      }
      return list;
    })() : []
  };
}

// Simulate ONE international game using the EXACT SAME KBO pitch-by-pitch simulateGame engine!
export function stepNationalTeamMatch(league, ntState, captureDetails = true) {
  if (!ntState || ntState.completed) return null;
  ntState.phase = 'PLAYING';

  const t = ntState.tournament;
  const bp = ntState.blueprint || getTournamentBlueprint(t.id, league);
  const allById = new Map([
    ...league.players.map((p) => [p.id, p]),
    ...(league.overseasKoreans || []).map((p) => [p.id, p])
  ]);
  const roster = ntState.selectedIds.map((id) => allById.get(id)).filter(Boolean);
  // 기존 세이브의 진행 중 대회에서 소화 불가 포지션이 있다면(포수 포함 8개 전 포지션), 적격 선수를 자동 보충해 비포지션 출전 차단!
  const missingPosList = findUncoveredFieldPositions(roster.filter((p) => !isPitcher(p.pos)));
  if (missingPosList.length > 0) {
    const eligPool = getEligibleNationalPool(league, t);
    const selSet = new Set(ntState.selectedIds || []);
    for (const missPos of missingPosList) {
      if (!findUncoveredFieldPositions(roster.filter((p) => !isPitcher(p.pos))).includes(missPos)) continue;
      const bestCand = eligPool
        .filter((e) => !selSet.has(e.player.id) && e.player.pos === missPos && (!e.isWildcard || (t.wildcards || 0) > 0))
        .sort((a, b) => calcOVR(b.player) - calcOVR(a.player))[0]
        || eligPool
          .filter((e) => !selSet.has(e.player.id) && canPlayFieldPos(e.player, missPos))
          .sort((a, b) => calcOVR(b.player) - calcOVR(a.player))[0];
      if (!bestCand) continue;
      // 기존 야수 중 빼도 나머지 커버가 유지되는 최저 오버롤 선수를 교체
      const curBatters = roster.filter((p) => !isPitcher(p.pos)).sort((a, b) => calcOVR(a) - calcOVR(b));
      const baseUncov = findUncoveredFieldPositions(curBatters).length;
      const swapOut = curBatters.find((b) => {
        const testBatters = curBatters.filter((x) => x.id !== b.id).concat(bestCand.player);
        return findUncoveredFieldPositions(testBatters).length < baseUncov;
      });
      if (swapOut) {
        const rIdx = roster.indexOf(swapOut);
        if (rIdx >= 0) roster[rIdx] = bestCand.player;
        const sIdx = ntState.selectedIds.indexOf(swapOut.id);
        if (sIdx >= 0) ntState.selectedIds[sIdx] = bestCand.player.id;
        selSet.delete(swapOut.id);
        selSet.add(bestCand.player.id);
      } else {
        roster.push(bestCand.player);
        ntState.selectedIds.push(bestCand.player.id);
        selSet.add(bestCand.player.id);
      }
    }
  }
  const krPower = roster.length ? roster.reduce((s, p) => s + calcOVR(p), 0) / roster.length : 72;

  let stageLabel = '';
  let oppName = '';
  let isKnockout = false;

  if (ntState.koIdx < 0) {
    oppName = bp.groupOpponents[ntState.groupIdx];
    stageLabel = `${bp.poolLabel} ${ntState.groupIdx + 1}차전`;
  } else {
    isKnockout = true;
    const koStage = bp.knockoutStages[ntState.koIdx];
    stageLabel = koStage.stage;
    oppName = league.rng.pick(koStage.pool);
  }

  const oppMeta = COUNTRY_META_MAP.get(oppName);
  const oppFlag = oppMeta?.flag || '🌐';
  const oppRoster = getOrCreateCountryRoster(league, oppName);
  const liveOppAvg = oppRoster.length
    ? oppRoster.reduce((s, p) => s + (p.ovr || 75), 0) / oppRoster.length
    : (COUNTRY_POWER[oppName] || 80);
  const baseOppPower = Math.max(52, liveOppAvg + (bp.powerShift || 0));

  const krTeamInfo = {
    id: 'NT_KR', short: '한국', fullName: '대한민국', color: '#0b2b6b', accent: '#d82636',
    parkHR: 1.0, parkHit: 1.0, flag: '🇰🇷', isNational: true
  };
  const oppTeamInfo = {
    id: `NT_${oppName}`, short: oppName, fullName: oppName, color: '#334155', accent: '#94a3b8',
    parkHR: 1.0, parkHit: 1.0, flag: oppFlag, isNational: true
  };

  // KBO 본체 선수 스탯·피로·부상에 영향 없도록 경량 사본 투입!
  const krSimPlayers = roster.map((p) => ({
    ...p,
    injuryDays: 0,
    fatigue: 0,
    rosterLevel: 1,
    stats: createEmptyStats(league.year, 'NT_KR')
  }));
  const oppSimPlayers = oppRoster.map((wp) => synthesizeSimWorldPlayer(wp, bp.powerShift || 0, league.year));
  const oppMetaById = new Map(oppRoster.map((wp) => [wp.id, wp]));

  const sim = simulateGame({
    homeTeam: oppTeamInfo,
    awayTeam: krTeamInfo,
    homePlayers: oppSimPlayers,
    awayPlayers: krSimPlayers,
    homeManager: null,
    awayManager: null,
    rotationIndex: ntState.matches.length,
    rng: league.rng,
    isPostseason: true,
    recordStats: false,
    captureDetails,
    captureBoxscore: true
  });

  // 무승부/승부치기 없음: simulateGame 자체가 승부 날 때까지 일반 연장전 진행!
  const krScore = sim.awayScore;
  const oppScore = sim.homeScore;
  const won = krScore > oppScore;

  // 상대국 타자/투수 박스스코어 및 수비진에 해외 선수 식별(isWorld + 소속 리그) 부착!
  const decorateOpp = (arr) => (arr || []).map((row) => {
    const wp = oppMetaById.get(row.id);
    return { ...row, isWorld: true, league: wp?.league || '-', ovr: wp?.ovr || null };
  });
  const oppBattersBox = decorateOpp(sim.homeBatters);
  const oppPitchersBox = decorateOpp(sim.homePitchers);
  const krBattersBox = sim.awayBatters || [];
  const krPitchersBox = sim.awayPitchers || [];
  const homeFielders = sim.homeFielders
    ? Object.fromEntries(Object.entries(sim.homeFielders).map(([k, v]) => [k, { ...v, isWorld: true }]))
    : null;

  const matchObj = {
    isNationalGame: true,
    dateLabel: `${league.year} ${t.name} · ${stageLabel}`,
    stage: stageLabel,
    opponent: oppName,
    oppFlag,
    oppPower: Number(baseOppPower.toFixed(1)),
    krPower: Number(krPower.toFixed(1)),
    // 표준 KBO 경기장(renderDedicatedMatchScreen) 호환 필드
    awayId: krTeamInfo.id,
    homeId: oppTeamInfo.id,
    awayTeamInfo: krTeamInfo,
    homeTeamInfo: oppTeamInfo,
    awayScore: krScore,
    homeScore: oppScore,
    awayHits: sim.awayHits,
    homeHits: sim.homeHits,
    awayInnings: sim.awayInnings,
    homeInnings: sim.homeInnings,
    awayBatters: krBattersBox,
    homeBatters: oppBattersBox,
    awayPitchers: krPitchersBox,
    homePitchers: oppPitchersBox,
    awayFielders: sim.awayFielders,
    homeFielders,
    pitchEvents: sim.pitchEvents || [],
    halfInnings: sim.halfInnings || [],
    // 국제대회 히스토리 호환 필드
    krScore, oppScore, won,
    krInnings: sim.awayInnings, oppInnings: sim.homeInnings,
    krBattersBox, krPitchersBox,
    oppBattersBox, oppPitchersBox
  };

  ntState.matches.push(matchObj);
  ntState.lastMatch = matchObj;

  if (!isKnockout) {
    if (won) ntState.groupW += 1;
    else ntState.groupL += 1;
    ntState.groupIdx += 1;

    if (ntState.groupIdx >= bp.groupOpponents.length) {
      if (ntState.groupW >= bp.needGroupWins) {
        ntState.koIdx = 0;
      } else {
        finalizeNationalTournament(league, ntState, `${bp.poolLabel} 탈락 (${ntState.groupW}승 ${ntState.groupL}패)`, '', roster, krPower);
      }
    }
  } else {
    if (!won) {
      const stageName = bp.knockoutStages[ntState.koIdx].stage;
      const placement = stageName.includes('결승') && !stageName.includes('준결승')
        ? '준우승 🥈'
        : stageName.includes('4강') || stageName.includes('슈퍼')
          ? '4강 (동메달) 🥉'
          : `${stageName} 탈락`;
      finalizeNationalTournament(league, ntState, placement, placement.includes('준우승') ? '은메달' : placement.includes('동메달') ? '동메달' : '', roster, krPower);
    } else if (ntState.koIdx >= bp.knockoutStages.length - 1) {
      finalizeNationalTournament(league, ntState, '우승 🏆', '금메달', roster, krPower);
    } else {
      ntState.koIdx += 1;
    }
  }

  return matchObj;
}

function finalizeNationalTournament(league, ntState, placement, medal, roster, krPower) {
  ntState.completed = true;
  ntState.phase = 'DONE';
  const t = ntState.tournament;

  for (const p of roster) {
    p.nationalTeamCaps = p.nationalTeamCaps || [];
    const cleanTName = String(t.name || '').replace(/\s*\([^)]*\)/g, '').trim();
    p.nationalTeamCaps.push(`${league.year} ${cleanTName}${medal ? ` (${medal})` : ''}`);
    if (medal === '금메달') {
      p.affection = Math.min(100, (p.affection || 60) + 5);
      p.ratings.mental = Math.min(99, (p.ratings.mental || 60) + 1);
    }
  }

  const mvpPlayer = roster.slice().sort((a, b) => calcOVR(b) - calcOVR(a))[0];
  const result = {
    year: league.year,
    tournamentId: t.id,
    tournamentName: t.name,
    placement,
    medal,
    avgOvr: Number(krPower.toFixed(1)),
    rosterCount: roster.length,
    mvp: mvpPlayer ? { id: mvpPlayer.id, name: mvpPlayer.name, pos: mvpPlayer.pos } : null,
    roster: roster.map((p) => ({
      id: p.id, name: p.name, pos: p.pos, age: p.age, ovr: calcOVR(p),
      teamId: p.teamId || null,
      teamShort: p.teamId ? (league.getTeam(p.teamId)?.short || '-') : (p.originLeague || '해외'),
      isOverseasKorean: !!p.isOverseasKorean
    })),
    matches: ntState.matches.map((m) => ({
      stage: m.stage, opponent: m.opponent, oppFlag: m.oppFlag || '🌐',
      krScore: m.krScore, oppScore: m.oppScore, won: m.won,
      krInnings: m.krInnings || [], oppInnings: m.oppInnings || [],
      krBattersBox: m.krBattersBox || [], krPitchersBox: m.krPitchersBox || [],
      oppBattersBox: m.oppBattersBox || [], oppPitchersBox: m.oppPitchersBox || []
    }))
  };

  ntState.result = result;
  ntState.completedResults = ntState.completedResults || [];
  if (!ntState.completedResults.some((r) => r.tournamentId === result.tournamentId)) {
    ntState.completedResults.push(result);
  }
  const hasMoreInQueue = ntState.queue && (ntState.queueIdx || 0) + 1 < ntState.queue.length;
  ntState.allCompleted = !hasMoreInQueue;
  league.internationalHistory = league.internationalHistory || [];
  league.internationalHistory.unshift(result);
  league.addNews(`[국가대표] ${league.year} ${t.name} 최종 성적: 대한민국 ${placement} (대표팀 평균 OVR ${result.avgOvr})`, medal === '금메달' ? 'gold' : 'accent');
}

export function finishNationalTournamentInstant(league, ntState) {
  let guard = 0;
  while (ntState && !ntState.completed && guard < 12) {
    guard += 1;
    stepNationalTeamMatch(league, ntState, false);
  }
  return ntState?.result || null;
}

export function finishAllNationalTournamentsInstant(league, ntState) {
  if (!ntState) return null;
  let qGuard = 0;
  while (qGuard < 3) {
    qGuard += 1;
    finishNationalTournamentInstant(league, ntState);
    if (!advanceToNextNationalTournament(league, ntState)) break;
  }
  return ntState?.result || null;
}
