// League constants, fictional KBO clubs, pitch arsenal, potential odds, salary cap, international tournaments

export const LEAGUE_TEAMS = [
  {
    id: 'BUS', city: '부산', name: '자이언츠', fullName: '롯데 자이언츠', short: '롯데',
    color: '#041e42', accent: '#d00f31', jerseyBg: '#f4f2ec', ballpark: '사직 야구장',
    parkHR: 0.99, parkHit: 1.02, market: 4, baseBudget: 1500000,
    desc: '구도 부산의 뜨거운 팬덤을 품은 명문. 우승을 향한 열망이 어느 구단보다 크다.'
  },
  {
    id: 'DAE', city: '대전', name: '이글스', fullName: '한화 이글스', short: '한화',
    color: '#f37321', accent: '#1e232a', jerseyBg: '#f7f5f0', ballpark: '대전 한화생명 볼파크',
    parkHR: 1.05, parkHit: 1.00, market: 3, baseBudget: 1420000,
    desc: '열정적인 충청 팬덤과 신구장 시대를 여는 구단. 과감한 투자와 육성으로 도약을 노린다.'
  },
  {
    id: 'SEO', city: '서울', name: '트윈스', fullName: 'LG 트윈스', short: 'LG',
    color: '#c30452', accent: '#1b1d24', jerseyBg: '#f6f6f6', ballpark: '잠실 야구장',
    parkHR: 0.88, parkHit: 0.99, market: 5, baseBudget: 1650000,
    desc: '수도권 최고 인기 구단. 투수 친화적 넓은 잠실 구장과 두터운 뎁스를 자랑한다.'
  },
  {
    id: 'DGU', city: '대구', name: '라이온즈', fullName: '삼성 라이온즈', short: '삼성',
    color: '#074ca1', accent: '#69b4ff', jerseyBg: '#f4f7fb', ballpark: '대구 라이온즈 파크',
    parkHR: 1.15, parkHit: 1.02, market: 4, baseBudget: 1540000,
    desc: '화려한 왕조의 전통을 지닌 영남 명문. 타자 친화적 팔각 구장에서 화끈한 타격을 펼친다.'
  },
  {
    id: 'HAN', city: '서울', name: '베어스', fullName: '두산 베어스', short: '두산',
    color: '#131230', accent: '#e42336', jerseyBg: '#f2f3f7', ballpark: '잠실 야구장',
    parkHR: 0.89, parkHit: 1.00, market: 5, baseBudget: 1580000,
    desc: '화수분 야구와 탄탄한 수비의 대명사. 끈질긴 가을야구 DNA를 품고 있다.'
  },
  {
    id: 'CHW', city: '창원', name: '다이노스', fullName: 'NC 다이노스', short: 'NC',
    color: '#315288', accent: '#c7a079', jerseyBg: '#f4f6f9', ballpark: '창원 NC 파크',
    parkHR: 1.04, parkHit: 1.00, market: 3, baseBudget: 1360000,
    desc: '데이터 기반 프런트와 젊은 패기로 무장한 경남의 강호.'
  },
  {
    id: 'SUW', city: '수원', name: '위즈', fullName: 'KT 위즈', short: 'KT',
    color: '#1c1c22', accent: '#eb1c24', jerseyBg: '#f5f5f5', ballpark: '수원 KT 위즈파크',
    parkHR: 1.02, parkHit: 1.01, market: 3, baseBudget: 1380000,
    desc: '탄탄한 선발 마운드와 안정적인 구단 운영이 돋보이는 수원 연고 구단.'
  },
  {
    id: 'INC', city: '인천', name: '랜더스', fullName: 'SSG 랜더스', short: 'SSG',
    color: '#ce0e2d', accent: '#ffc94b', jerseyBg: '#f7f5f2', ballpark: '인천 SSG 랜더스필드',
    parkHR: 1.16, parkHit: 1.01, market: 4, baseBudget: 1520000,
    desc: '홈런이 쏟아지는 타자 친화 구장. 호쾌한 장타력과 빅볼 야구가 트레이드마크.'
  },
  {
    id: 'WST', city: '서울', name: '히어로즈', fullName: '키움 히어로즈', short: '키움',
    color: '#570514', accent: '#e0899a', jerseyBg: '#f6f3f4', ballpark: '고척 스카이돔',
    parkHR: 0.96, parkHit: 1.02, market: 2, baseBudget: 1120000,
    desc: '스몰마켓의 한계를 날카로운 드래프트와 트레이드로 돌파하는 육성 명가.'
  },
  {
    id: 'GWJ', city: '광주', name: '타이거즈', fullName: '기아 타이거즈', short: '기아',
    color: '#ea0029', accent: '#1b1d24', jerseyBg: '#f7f4f4', ballpark: '광주 기아 챔피언스필드',
    parkHR: 1.03, parkHit: 1.01, market: 4, baseBudget: 1560000,
    desc: '최다 우승의 자부심을 지닌 호남 야구의 심장. 강력한 프랜차이즈 스타 군단.'
  }
];

export const SIM_STYLES = [
  { id: 'FAST_TO_9', label: '8회까지 빠르게 · 9회부터 느리게', desc: '1~8회는 빠르게 넘기고, 승부처인 9회와 연장전은 하나하나 쫄깃하게 관전합니다.' },
  { id: 'FULL_SLOW', label: '풀로 느리게 보기', desc: '1회초부터 경기 종료까지 모든 이닝을 천천히 차분하게 관전합니다.' },
  { id: 'SCORING_SLOW', label: '득점 상황 직전에만 느리게', desc: '무득점 이닝은 빠르게 넘기고, 득점이 터지는 이닝과 9회 접전에서만 느리게 봅니다.' }
];

export const POSITIONS = {
  PITCHERS: ['SP', 'RP'],
  BATTERS: ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'],
  ALL: ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']
};

export const POS_KO = {
  SP: '선발', RP: '불펜', C: '포수', '1B': '1루수', '2B': '2루수',
  '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명'
};

// Exact Potential Tier Distribution (No +/- grades!)
// D: 35%, C: 40%, B: 20%, A: 4.99%, S: 0.01%
export const POTENTIAL_TIERS = {
  S: { label: 'S', prob: 0.0001, cap: Infinity, growthMult: 1.48, declineMult: 0.55, longevityBonus: 5 },
  A: { label: 'A', prob: 0.0499, cap: 99,       growthMult: 1.24, declineMult: 0.72, longevityBonus: 3 },
  B: { label: 'B', prob: 0.2000, cap: 89,       growthMult: 1.08, declineMult: 0.88, longevityBonus: 1 },
  C: { label: 'C', prob: 0.4000, cap: 79,       growthMult: 0.94, declineMult: 1.05, longevityBonus: 0 },
  D: { label: 'D', prob: 0.3500, cap: 69,       growthMult: 0.78, declineMult: 1.25, longevityBonus: -2 },
  E: { label: 'E', prob: 0.0000, cap: 59,       growthMult: 0.65, declineMult: 1.40, longevityBonus: -3 }
};

export function rollPotentialTier(rng) {
  const r = rng.next();
  if (r < 0.0001) return 'S';      // 0.01%
  if (r < 0.0500) return 'A';      // 4.99%
  if (r < 0.2500) return 'B';      // 20.0%
  if (r < 0.6500) return 'C';      // 40.0%
  return 'D';                      // 35.0%
}

// Pitcher Pitch Arsenal with exact rarity 1 (most common) .. 5 (ultra rare)
export const PITCH_CATALOG = [
  // Fastballs
  { id: 'FOUR_SEAM', name: '포심', category: 'FB', rarity: 1, veloMod: 0, rpmMod: 0 },
  { id: 'TWO_SEAM', name: '투심', category: 'FB', rarity: 2, veloMod: -2, rpmMod: -110 },
  { id: 'SINKER', name: '싱커', category: 'FB', rarity: 1, veloMod: -2.5, rpmMod: -140 },
  { id: 'CUTTER', name: '커터', category: 'FB', rarity: 2, veloMod: -5, rpmMod: 80 },
  { id: 'SPLITTER', name: '스플리터', category: 'FB', rarity: 3, veloMod: -11, rpmMod: -750 },
  { id: 'SPLINKER', name: '스플린터-싱커', category: 'FB', rarity: 4, veloMod: -8, rpmMod: -520 },
  // Breaking balls
  { id: 'SLIDER', name: '슬라이더', category: 'BRK', rarity: 2, veloMod: -12, rpmMod: 180 },
  { id: 'SWEEPER', name: '스위퍼', category: 'BRK', rarity: 3, veloMod: -15, rpmMod: 320 },
  { id: 'CURVE', name: '커브', category: 'BRK', rarity: 2, veloMod: -22, rpmMod: 250 },
  { id: 'KNUCKLE_CURVE', name: '너클 커브', category: 'BRK', rarity: 4, veloMod: -20, rpmMod: 290 },
  { id: 'POWER_CURVE', name: '파워 커브', category: 'BRK', rarity: 4, veloMod: -17, rpmMod: 310 },
  { id: 'CURVE_12_6', name: '12-6 커브', category: 'BRK', rarity: 4, veloMod: -23, rpmMod: 340 },
  { id: 'SLURVE', name: '슬러브', category: 'BRK', rarity: 4, veloMod: -16, rpmMod: 220 },
  // Offspeed
  { id: 'CHANGEUP', name: '체인지업', category: 'OFF', rarity: 1, veloMod: -14, rpmMod: -480 },
  { id: 'CIRCLE_CH', name: '서클 체인지업', category: 'OFF', rarity: 4, veloMod: -15, rpmMod: -520 },
  { id: 'VULCAN_CH', name: '벌칸 체인지업', category: 'OFF', rarity: 4, veloMod: -13, rpmMod: -560 },
  { id: 'KICK_CH', name: '킥 체인지업', category: 'OFF', rarity: 4, veloMod: -12, rpmMod: -610 },
  { id: 'FORKBALL', name: '포크볼', category: 'OFF', rarity: 2, veloMod: -13, rpmMod: -780 },
  { id: 'KNUCKLEBALL', name: '너클볼', category: 'OFF', rarity: 5, veloMod: -36, rpmMod: -1600 },
  { id: 'SCREWBALL', name: '스크류볼', category: 'OFF', rarity: 5, veloMod: -18, rpmMod: 140 },
  { id: 'EEPHUS', name: '아리랑볼(이퓨스)', category: 'OFF', rarity: 5, veloMod: -55, rpmMod: -950 },
  { id: 'PALMBALL', name: '팜볼', category: 'OFF', rarity: 5, veloMod: -19, rpmMod: -820 }
];

export const PITCH_RARITY_WEIGHT = { 1: 42, 2: 24, 3: 11, 4: 4, 5: 0.9 };

export const PLAYER_VALUES = {
  WIN: { id: 'WIN', label: '승리 지향', desc: '우승권 강팀에서 뛰는 것을 최우선으로 여깁니다.' },
  LOYALTY: { id: 'LOYALTY', label: '팀 애정', desc: '친정팀과 팬들에 대한 의리와 잔류를 중시합니다.' },
  OPPORTUNITY: { id: 'OPPORTUNITY', label: '출장 기회', desc: '약팀이라도 주전으로 뛸 수 있는 기회를 원합니다.' }
};

// KBO Salary Cap & Larry Bird Rule (unit: 만원)
export const SALARY_CAP_BASE_FLOOR = 606538;    // 60억 6,538만원
export const SALARY_CAP_BASE_CEILING = 1587294; // 158억 7,294만원
export const SALARY_CAP_ANNUAL_GROWTH = 1.001;  // 매년 0.1% 상승
export const LARRY_BIRD_MIN_YEARS = 7;          // 한 팀 7시즌 이상 원클럽맨 1명 연봉 50% 감면

export function getSalaryCapForYear(year, startYear = 2026) {
  const n = Math.max(0, year - startYear);
  const mult = Math.pow(SALARY_CAP_ANNUAL_GROWTH, n);
  return {
    floor: Math.round(SALARY_CAP_BASE_FLOOR * mult),
    ceiling: Math.round(SALARY_CAP_BASE_CEILING * mult)
  };
}

// International National Team Tournaments (5 tiers)
export const INTERNATIONAL_TOURNAMENTS = [
  {
    id: 'WBC',
    name: 'WBC',
    rosterSize: 30,
    prestige: 1,
    cadence: 4,
    offset: 0, // 2026, 2030, 2034...
    maxAge: null,
    wildcards: 0,
    wildcardMaxAge: null,
    region: 'WORLD',
    rivals: ['미국', '일본', '도미니카', '베네수엘라', '푸에르토리코', '멕시코', '쿠바'],
    desc: '최고 권위의 세계 야구 축제. 전 세계 최정예 메이저리거들이 총출동합니다.'
  },
  {
    id: 'PREMIER_PRO',
    name: '프리미어 프로',
    rosterSize: 28,
    prestige: 2,
    cadence: 4,
    offset: 1, // 2027, 2031, 2035...
    maxAge: null,
    wildcards: 0,
    wildcardMaxAge: null,
    region: 'WORLD',
    rivals: ['일본', '미국', '대만', '멕시코', '베네수엘라', '네덜란드', '호주'],
    desc: '두 번째로 높은 위상의 국제대회. 각국 프로 리그 엘리트 선수들이 격돌합니다.'
  },
  {
    id: 'OLYMPICS',
    name: '올림픽 야구',
    rosterSize: 24,
    prestige: 3,
    cadence: 4,
    offset: 2, // 2028, 2032, 2036...
    maxAge: null,
    wildcards: 0,
    wildcardMaxAge: null,
    region: 'WORLD',
    rivals: ['일본', '미국', '도미니카', '멕시코', '이스라엘'],
    desc: '세 번째 위상의 4년 주기 올림픽 정식 종목. 금메달의 영광을 노립니다.'
  },
  {
    id: 'ASIAN_GAMES',
    name: '아시안 게임',
    rosterSize: 24,
    prestige: 4,
    cadence: 4,
    offset: 0, // 2026, 2030... (held in autumn alongside WBC year or shifted: let's put offset 3 -> 2029, 2033 so every year has crisp international flavor, or offset 0 & 3 -> let's use offset 3 so tournaments don't collide!)
    maxAge: 25,
    wildcards: 3,
    wildcardMaxAge: null, // 나이 무관 와일드카드 3명
    region: 'ASIA',
    rivals: ['일본', '대만', '중국', '태국', '필리핀'],
    desc: '아시아 국가 대항전. 25세 이하 선수 + 나이 무관 와일드카드 3명 선발.'
  },
  {
    id: 'APBC',
    name: 'APBC',
    rosterSize: 28,
    prestige: 5,
    cadence: 3,
    offset: 2, // every 3 years
    maxAge: 24,
    wildcards: 3,
    wildcardMaxAge: 29, // 29세 이하 최대 3명
    region: 'ASIA_OCEANIA',
    rivals: ['일본', '대만', '호주', '중국', '필리핀'],
    desc: '아시아 국가와 호주가 참가하는 24세 이하 유망주 국제대회.'
  }
];
// 현실 국제대회 주기: WBC(4년: 2026,2030..), 아시안게임(4년: 2026,2030..), 프리미어프로(4년: 2027,2031..), 올림픽(4년: 2028,2032..), APBC(3년: 2027,2030,2033..)
// 한 해에 2개까지 진행하고, 3개 이상 겹치면 초과 대회는 자동으로 다음 해로 이월!
INTERNATIONAL_TOURNAMENTS[0].offset = 0; // WBC: 2026, 2030, 2034...
INTERNATIONAL_TOURNAMENTS[1].offset = 1; // 프리미어 프로: 2027, 2031, 2035...
INTERNATIONAL_TOURNAMENTS[2].offset = 2; // 올림픽: 2028, 2032, 2036...
INTERNATIONAL_TOURNAMENTS[3].offset = 0; // 아시안 게임: 2026, 2030, 2034...
INTERNATIONAL_TOURNAMENTS[4].cadence = 3;
INTERNATIONAL_TOURNAMENTS[4].offset = 1; // APBC: 2027, 2030(->2031 이월), 2033...

export function getScheduledTournamentsForYear(year, startYear = 2026, deferredIds = []) {
  const diff = year - startYear;
  if (diff < 0) return { scheduled: [], nextDeferredIds: [] };

  const byId = new Map(INTERNATIONAL_TOURNAMENTS.map((t) => [t.id, t]));
  const due = [];
  const seen = new Set();

  // 1) 이전 해에서 이월된 대회를 우선 반영
  for (const id of deferredIds || []) {
    const t = byId.get(id);
    if (t && !seen.has(t.id)) {
      due.push({ ...t, isDeferred: true });
      seen.add(t.id);
    }
  }

  // 2) 올해 정기 주기 도래 대회 수집
  for (const t of INTERNATIONAL_TOURNAMENTS) {
    const cad = t.cadence || 4;
    const off = t.offset || 0;
    if (diff >= off && (diff - off) % cad === 0 && !seen.has(t.id)) {
      due.push({ ...t, isDeferred: false });
      seen.add(t.id);
    }
  }

  // 위상(prestige) 높은 순(이월 대회 우선) 정렬 → 연 최대 2개 진행, 나머지는 다음 해로 자동 이월!
  due.sort((a, b) => (a.prestige - b.prestige) || (b.isDeferred ? 1 : 0) - (a.isDeferred ? 1 : 0));
  const scheduled = due.slice(0, 2);
  const nextDeferredIds = due.slice(2).map((t) => t.id);
  return { scheduled, nextDeferredIds };
}

export function getScheduledTournament(year, startYear = 2026) {
  const { scheduled } = getScheduledTournamentsForYear(year, startYear, []);
  return scheduled[0] || null;
}

export const KOREAN_SURNAMES = [
  '김', '김', '김', '김', '김', '이', '이', '이', '이', '박', '박', '박',
  '최', '최', '정', '정', '강', '조', '윤', '장', '임', '한',
  '오', '서', '신', '권', '황', '안', '송', '류', '전', '홍',
  '고', '문', '양', '손', '배', '백', '허', '유', '남', '심',
  '노', '하', '곽', '성', '차', '주', '우', '구', '민', '진',
  '엄', '채', '원', '천', '방', '현', '변', '염', '여'
];

export const KOREAN_GIVEN_NAMES = [
  '민수', '지훈', '현우', '도현', '준혁', '성민', '재원', '태현', '승우', '건우',
  '시우', '영훈', '동현', '하준', '경민', '진우', '상혁', '호준', '찬영', '규민',
  '형준', '은성', '주원', '원준', '범수', '윤호', '정우', '서준', '예준', '유찬',
  '지호', '승현', '재민', '민재', '우진', '현준', '성훈', '동욱', '기훈', '태훈',
  '재혁', '준영', '민혁', '성현', '지성', '동훈', '상우', '영민', '진호', '현석',
  '재호', '태우', '승호', '준호', '민호', '성우', '도윤', '시현', '건희', '하늘',
  '선우', '연우', '지환', '우빈', '태양', '찬우', '민준', '서진', '재현', '승민',
  '동규', '상현', '영준', '진혁', '현수', '재훈', '태민', '승준', '준서', '민규',
  '성진', '도훈', '시원', '건호', '경훈', '진성', '상훈', '호영', '찬호', '규현',
  '형우', '은우', '주영', '원석', '범진', '윤성', '정민', '서현', '예성', '유진',
  '지민', '승원', '재윤', '민성', '우성', '현민', '성호', '동하', '기태', '태성',
  '재성', '준수', '민우', '성수', '지우', '동원', '상민', '영재', '진수', '현성',
  '재영', '태준', '승훈', '준희', '민기', '성빈', '도영', '시윤', '건영', '경수',
  '진영', '상준', '호진', '찬희', '규빈', '형민', '은호', '주환', '원빈', '범석',
  '윤재', '정훈', '서우', '예찬', '유성', '지혁', '승재', '재우', '민석', '우혁',
  '현호', '성준', '동우', '기범', '태영', '재빈', '준성', '민철', '성찬', '지훈',
  '동혁', '상원', '영호', '진규', '현태', '재석', '태규', '승규', '준기', '민형',
  '성태', '도진', '시훈', '건민', '경태', '진원', '상철', '호성', '찬민', '규성',
  '형석', '은석', '주현', '원태', '범규', '윤석', '정현', '서빈', '예훈', '유현',
  '지안', '승찬', '재형', '민찬', '우찬', '현빈', '성원', '동민', '기현', '태환'
];

// Strictly separated fictional English & Spanish foreign name pools (NO real player names, NO mixing!)
export const FOREIGN_EN_FIRST = [
  '콜린', '개럿', '네이선', '로건', '트레버', '카터', '딜런', '이안',
  '브래드', '제러드', '오웬', '메이슨', '헌터', '블레이크', '코디', '데릭',
  '에반', '그랜트', '헤이든', '노아', '파커', '퀸튼', '스펜서', '태너',
  '웨슬리', '잭슨', '케일럽', '리암', '마일스', '놀란', '리드', '와이엇'
];

export const FOREIGN_EN_LAST = [
  '브래들리', '헨더슨', '포터', '휘태커', '홀트', '던컨', '깁슨', '머피',
  '맥컬리', '애덤스', '베넷', '컬린', '도널드슨', '엘리엇', '플레처', '그레이엄',
  '하워드', '젠킨스', '케네디', '로슨', '미첼', '노턴', '오스본', '팔머',
  '레이놀즈', '스튜어트', '터너', '워렌', '왓슨', '설리번', '바커', '챔버스'
];

export const FOREIGN_BLACK_FIRST = [
  '마커스', '디온', '자말', '타이론', '안드레', '트레본', '다넬', '말릭',
  '제롬', '켄드릭', '자비어', '도노반', '테런스', '세드릭', '대리우스', '라샤드',
  '드웨인', '테렐', '자레드', '카림', '샤킬', '아이제이아', '트레이', '말콤'
];

export const FOREIGN_BLACK_LAST = [
  '워싱턴', '로빈슨', '제퍼슨', '뱅크스', '시몬스', '콜먼', '프리먼', '브라이언트',
  '그리핀', '해리스', '브룩스', '프라이스', '리처드슨', '부커', '포드', '그린',
  '제임스', '존슨', '데이비스', '윌리엄스', '토마스', '브라운', '워커', '잭슨'
];

export const FOREIGN_ES_FIRST = [
  '디에고', '마테오', '세바스티안', '에밀리오', '라파엘', '하비에르', '산티아고', '옥타비오',
  '가브리엘', '아드리안', '안드레스', '브루노', '세사르', '다미안', '에스테반', '펠리페',
  '곤살로', '헥토르', '이그나시오', '호아킨', '레오나르도', '마르코', '니콜라스', '오스카르',
  '파블로', '로드리고', '살바도르', '토마스', '발렌틴', '비센테', '알폰소', '엔리케'
];

export const FOREIGN_ES_LAST = [
  '알바레스', '모랄레스', '델가도', '바르가스', '멘도사', '카스티요', '에레라', '살라자르',
  '나바로', '아길라르', '베니테스', '카브레라', '도밍게스', '에스피노사', '푸엔테스', '게레로',
  '이바라', '히메네스', '레온', '말도나도', '누녜스', '오르테가', '파체코', '킨테로',
  '리오스', '산도발', '토레스', '우리베', '발데스', '사모라', '코르테스', '메디나'
];

export const ASIA_QUARTER_NAMES = [
  { country: '일본', league: 'NPB', names: ['다나카 켄토', '사토 류지', '스즈키 히로토', '야마모토 쇼', '다카하시 유타', '와타나베 렌', '이토 다이키', '고바야시 케이', '나카무라 슌', '요시다 아오이', '마쓰모토 리쿠', '이노우에 소라', '기무라 유키', '하야시 다쿠야', '시미즈 하루토', '아베 겐지'] },
  { country: '대만', league: 'CPBL', names: ['왕청하오', '린즈웨이', '천위안', '구하오런', '쉬보위', '장밍제', '황위천', '우즈하오', '류청위', '차이보안', '양즈위', '궈위하오'] },
  { country: '호주', league: 'ABL', names: ['캘럼 브룩스', '해리슨 콜', '라클란 파크스', '네이선 웰스', '오스카 핀치', '리암 맥도널드', '제이크 서머스', '샘 캘러한'] }
];

export const HERITAGE_NAMES = [
  '조셉 박', '크리스토퍼 김', '에단 리', '노아 최', '루카스 정',
  '다니엘 한', '매튜 윤', '앤드류 조', '라이언 강', '케빈 임', '제이든 송', '타일러 권'
];

export const MANAGER_STYLES = [
  { id: 'DEV', name: '육성 중심', desc: '유망주 출장 기회를 늘리고 성장 효율을 극대화합니다.' },
  { id: 'WINNOW', name: '윈나우', desc: '즉시전력 베테랑 위주 기용, 단기 승률 극대화에 강합니다.' },
  { id: 'SMALLBALL', name: '스몰볼', desc: '수비·주루·불펜 운용으로 1점 차 접전을 지배합니다.' },
  { id: 'BIGBALL', name: '빅볼', desc: '장타력과 공격적 타순으로 다득점 경기를 유도합니다.' },
  { id: 'PITCHING', name: '투수 조련', desc: '투수진 육성과 이닝 관리, 투구 수 조절에 탁월합니다.' },
  { id: 'ANALYTICS', name: '세이버메트릭스', desc: 'OPS와 출루율·WAR 기반의 합리적 라인업을 구성합니다.' }
];

export const OFFSEASON_PHASES = [
  { id: 'AWARDS', label: '시상식 & 은퇴' },
  { id: 'NATIONAL_TEAM', label: '국가대표 대회' },
  { id: 'GM_OFFERS', label: '구단 평가 & 포스팅' },
  { id: 'MANAGER_MARKET', label: '감독 선임' },
  { id: 'FOREIGN_SCOUT', label: '외국인 영입' },
  { id: 'ROSTER_FINANCE', label: '캡틴 · 래리버드 · 재정' },
  { id: 'FA_MARKET', label: 'FA 시장' },
  { id: 'SECOND_DRAFT', label: '2차 드래프트' },
  { id: 'DRAFT', label: '신인 드래프트 & 육성' },
  { id: 'SPRING_CAMP', label: '스프링캠프' }
];

export const SEASON_GAME_OPTIONS = [128, 144, 162];
export const SEASON_GAMES = 144;
export const ALL_STAR_DIVISIONS = {
  DREAM: { id: 'DREAM', name: '드림 올스타', short: '드림', color: '#2563eb', teamIds: ['DGU', 'HAN', 'BUS', 'INC', 'SUW'] },
  NANUM: { id: 'NANUM', name: '나눔 올스타', short: '나눔', color: '#dc2626', teamIds: ['SEO', 'GWJ', 'DAE', 'CHW', 'WST'] }
};
export const ROSTER_ACTIVE_LIMIT = 28;
export const ROSTER_TARGET_SIZE = 68;
export const ROSTER_MAX_LIMIT = 68;
export const FOREIGN_LIMIT = 3;
export const ASIA_QUARTER_LIMIT = 1;
export const FA_SERVICE_YEARS = 8;

export function generateKoreanName(rng, usedNames = null) {
  for (let i = 0; i < 60; i++) {
    const name = rng.pick(KOREAN_SURNAMES) + rng.pick(KOREAN_GIVEN_NAMES);
    if (!usedNames || !usedNames.has(name)) {
      if (usedNames) usedNames.add(name);
      return name;
    }
  }
  const fallback = rng.pick(KOREAN_SURNAMES) + rng.pick(KOREAN_GIVEN_NAMES);
  if (usedNames) usedNames.add(fallback);
  return fallback;
}

export function generateForeignName(rng, country = '미국', usedNames = null, ethnicity = null) {
  const isSpanish = ethnicity === 'LATIN' || (!ethnicity && ['도미니카', '베네수엘라', '쿠바'].includes(country));
  const isBlackUS = ethnicity === 'BLACK' && !['도미니카', '베네수엘라', '쿠바'].includes(country);
  const firsts = isSpanish ? FOREIGN_ES_FIRST : isBlackUS ? FOREIGN_BLACK_FIRST : FOREIGN_EN_FIRST;
  const lasts = isSpanish ? FOREIGN_ES_LAST : isBlackUS ? FOREIGN_BLACK_LAST : FOREIGN_EN_LAST;
  for (let i = 0; i < 60; i++) {
    const name = `${rng.pick(firsts)} ${rng.pick(lasts)}`;
    if (!usedNames || !usedNames.has(name)) {
      if (usedNames) usedNames.add(name);
      return name;
    }
  }
  const fallback = `${rng.pick(firsts)} ${rng.pick(lasts)}`;
  if (usedNames) usedNames.add(fallback);
  return fallback;
}

export function generateAsiaQuarterMeta(rng, usedNames = null) {
  for (let i = 0; i < 30; i++) {
    const grp = rng.pick(ASIA_QUARTER_NAMES);
    const name = rng.pick(grp.names);
    if (!usedNames || !usedNames.has(name)) {
      if (usedNames) usedNames.add(name);
      return { name, country: grp.country, originLeague: grp.league };
    }
  }
  const grp = rng.pick(ASIA_QUARTER_NAMES);
  const name = rng.pick(grp.names);
  return { name, country: grp.country, originLeague: grp.league };
}
