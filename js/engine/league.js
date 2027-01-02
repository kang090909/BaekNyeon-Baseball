import {
  LEAGUE_TEAMS,
  ALL_STAR_DIVISIONS,
  POSITIONS,
  OFFSEASON_PHASES,
  FOREIGN_LIMIT,
  ASIA_QUARTER_LIMIT,
  FA_SERVICE_YEARS,
  ROSTER_TARGET_SIZE,
  ROSTER_MAX_LIMIT,
  LARRY_BIRD_MIN_YEARS,
  rollPotentialTier
} from '../data/constants.js';
import { RNG, clamp } from './rng.js';
import { saveToIDB, loadFromIDB, clearIDB } from './storage.js';
import {
  createPlayer,
  createEmptyStats,
  calcOVR,
  isPitcher,
  calcBattingMetrics,
  calcPitchingMetrics,
  getPitcherVeloRpm,
  estimateFairSalary,
  estimateOverseasSalary,
  computeLeagueSalaryBenchmark,
  pickForeignAge,
  normalizePitchArsenal,
  generatePlayerPhysique,
  generateSecondaryPositions,
  capturePeakRatings,
  freezeRetiredPeakSnapshot
} from './player.js';
import { createManager, buildManagerDepthChart } from './manager.js';
import { generateSchedule, simulateGame } from './simulator.js';
import {
  createInitialOverseasKoreans,
  backfillAllOverseasHistories,
  prepareNationalTeamPhase,
  advanceToNextNationalTournament,
  validateNationalRoster,
  stepNationalTeamMatch,
  finishNationalTournamentInstant,
  finishAllNationalTournamentsInstant,
  getEligibleNationalPool,
  getWorldPlayerById
} from './international.js';
import {
  buildAwardNominees,
  commitAwardsToPlayers,
  auditAndBackfillHistoricalUtilityAwards,
  backfillHistoricalMipAwards,
  isRoyEligiblePlayer,
  evaluateBatterAwardPositions,
  formatPositionAwardMetric,
  archiveSeasonAndRetirements,
  generateGMReviewAndOffers,
  approvePostingTransfer,
  prepareManagerMarket,
  prepareRosterAndForeignPhase,
  generateForeignScoutPool,
  generateAsiaQuarterPool,
  prepareSecondDraft,
  confirmSecondDraftProtection,
  advanceSecondDraftToUser,
  stepSingleSecondDraftAI,
  executeSecondDraftPick,
  prepareRookieDraft,
  advanceDraftToUserTurn,
  stepSingleRookieDraftAI,
  finalizeDraftPick,
  processAIUndraftedSignings,
  attemptPreFAExtension,
  attemptUserPreFAReSign,
  releasePreFAReSignToMarket,
  getTradeDeadlineDay,
  computeFAInterest,
  bidOnFreeAgent,
  resolveFACompensationPick,
  ensureFAMarketState,
  isFAMarketDone,
  prepareAIFARoundQueue,
  stepSingleAIFATeam,
  stepAIFreeAgencyTurn,
  withdrawUserFromFA,
  claimUserFACompensation,
  resolveRemainingFreeAgents,
  runSpringCamp,
  isLarryBirdEligible,
  calculateTeamCapStatus,
  submitTradeNegotiation,
  processPendingTradesDaily,
  finalizeAcceptedTrade,
  commitManualHofAndRetired,
  getRecent3YrAvgSalary,
  computeKBOFAGrade,
  isSecondDraftAutoProtected,
  processAIToAITrades,
  generateIncomingAITradeOffer,
  resolveIncomingAITradeOffer
} from './offseason.js';

const SAVE_KEY = 'baeknyeon_baseball_save_v2';

export class League {
  constructor(state = null) {
    if (state) {
      Object.assign(this, state);
      this.rng = new RNG(state.rngState || Date.now());
      this._ensureMigrations();
    } else {
      this.rng = new RNG(Date.now());
    }
  }

  _ensureMigrations() {
    if (!this.seasonGames) this.seasonGames = 144;
    if (!this.awardStyle) this.awardStyle = 'KBO';
    if (!this.settings) this.settings = { adminMode: false, manualAwards: false, manualNationalTeam: false, manualHofRetired: false, noFiring: false, confirmRelease: true, fastOtherPostseason: true, simStyle: 'FAST_TO_9' };
    if (this.settings.manualAwards === undefined) this.settings.manualAwards = false;
    if (this.settings.manualNationalTeam === undefined) this.settings.manualNationalTeam = false;
    if (this.settings.manualHofRetired === undefined) this.settings.manualHofRetired = false;
    if (this.settings.noFiring === undefined) this.settings.noFiring = false;
    if (this.settings.confirmRelease === undefined) this.settings.confirmRelease = true;
    if (this.settings.fastOtherPostseason === undefined) this.settings.fastOtherPostseason = true;
    if (!this.settings.simStyle) this.settings.simStyle = 'FAST_TO_9';
    // Sync team branding (names, colors, ballparks) with latest club catalog
    const brandMap = new Map(LEAGUE_TEAMS.map((t) => [t.id, t]));
    for (const t of this.teams || []) {
      const ref = brandMap.get(t.id);
      if (ref) {
        t.city = ref.city; t.name = ref.name; t.fullName = ref.fullName; t.short = ref.short;
        t.color = ref.color; t.accent = ref.accent; t.jerseyBg = ref.jerseyBg; t.ballpark = ref.ballpark; t.desc = ref.desc;
      }
    }
    if (!this.foreignPool || this.foreignPool.length === 0) this.foreignPool = generateForeignScoutPool(this);
    if (this.foreignPool.length > 5) this.foreignPool = this.foreignPool.slice(0, 5);
    if (!this.asiaQuarterPool || this.asiaQuarterPool.length === 0) this.asiaQuarterPool = generateAsiaQuarterPool(this);
    if (this.asiaQuarterPool.length > 5) this.asiaQuarterPool = this.asiaQuarterPool.slice(0, 5);
    if (this.foreignRefreshUsed === undefined) this.foreignRefreshUsed = 0;
    // 기존 세이브에 '전 대구' / '토비 맥과이어' 표기 자동 교정
    for (const p of [...(this.foreignPool || []), ...(this.asiaQuarterPool || []), ...(this.players || [])]) {
      if (p.prevKboTeamShort === '대구') p.prevKboTeamShort = '삼성';
      if (typeof p.prevLeagueStats === 'string' && p.prevLeagueStats.includes('전 대구')) {
        p.prevLeagueStats = p.prevLeagueStats.replaceAll('전 대구', '전 삼성');
      }
      if (p.name === '토비 맥과이어') p.name = '리암 맥도널드';
    }
    if (this.foreignSignCooldownDays === undefined) this.foreignSignCooldownDays = 0;
    if (this.asiaSignCooldownDays === undefined) this.asiaSignCooldownDays = 0;
    if (!this.teamSeasonHistory) this.teamSeasonHistory = {};
    if (!this.seasonMilestonesAnnounced) this.seasonMilestonesAnnounced = {};
    if (!this.overseasKoreans) this.overseasKoreans = createInitialOverseasKoreans(this.rng, (p) => this.nextId(p), this.year);
    if (!this.overseasForeigners) this.overseasForeigners = [];
    if (!this.hofEvaluatedIds) this.hofEvaluatedIds = [];
    // 구 세이브의 해외 진출 외국인(players에 retired=true로 남아있던 선수)을 overseasForeigners로 이전해 해외 성적 누적/자연 은퇴 지원!
    const movedForeignIds = new Set();
    for (const p of this.players || []) {
      if (p && (p.isForeign || p.isAsiaQuarter) && p.leftForHigherLeague && !p.teamId) {
        movedForeignIds.add(p.id);
        p.originLeague = p.originLeague || p.leftForHigherLeague;
        p.stats = createEmptyStats(this.year, null);
        if ((p.age || 30) <= 37) {
          p.retired = false;
          if (!this.overseasForeigners.some((x) => x.id === p.id)) this.overseasForeigners.push(p);
        } else {
          p.retired = true;
          this.recordCareerArchive?.(p);
        }
      }
    }
    if (movedForeignIds.size > 0) {
      this.players = this.players.filter((p) => !movedForeignIds.has(p.id));
    }
    if (!this.worldNationalPlayers) this.worldNationalPlayers = {};
    if (!this.retiredWorldPlayers) this.retiredWorldPlayers = {};
    if (!this.deferredTournaments) this.deferredTournaments = [];
    if (!this.internationalHistory) this.internationalHistory = [];
    if (!this.allStarHistory) this.allStarHistory = [];
    if (this.currentAllStarGame === undefined) this.currentAllStarGame = null;
    const stripTournamentParen = (txt) => {
      if (typeof txt !== 'string') return txt;
      return txt
        .replace(/\s*\(월드 베이스볼 클래식\)/g, '')
        .replace(/\s*\(Premier Pro\)/g, '')
        .replace(/\s*\(아시아 프로야구 챔피언십\)/g, '')
        .replace(/\s*\(아시아 국가 전용\)/g, '')
        .trim();
    };
    for (const ih of this.internationalHistory) {
      if (ih?.tournamentName) ih.tournamentName = stripTournamentParen(ih.tournamentName);
    }
    for (const p of [...(this.players || []), ...(this.careerArchive || [])]) {
      if (Array.isArray(p?.nationalTeamCaps)) {
        p.nationalTeamCaps = p.nationalTeamCaps.map((cap) => stripTournamentParen(cap));
      }
    }
    if (!this.pendingTrades) this.pendingTrades = [];
    if (!this.incomingTradeOffers) this.incomingTradeOffers = [];
    if (!this.tradeHistory) this.tradeHistory = [];
    if (!this.draftPickOwnership || typeof this.draftPickOwnership !== 'object') this.draftPickOwnership = {};
    this.reconcileDraftPickOwnership();
    if (this.phase === 'OFFSEASON' && this.offseason?.draft && !this.offseason.draft.completed) {
      this.syncActiveRookieDraftOrders();
    }
    if (!this.capViolations) this.capViolations = {};
    if (!this.larryBirdByTeam) this.larryBirdByTeam = {};
    if (!this.captainsByTeam) this.captainsByTeam = {};
    if (!this.noHitters) this.noHitters = [];
    if (!this.cycles) this.cycles = [];
    if (!this.miscRecords) this.miscRecords = {};
    if (!this.liveStreaks) this.liveStreaks = { batters: {}, pitchers: {}, teams: {} };
    if (!this.liveStreaks.batters) this.liveStreaks.batters = {};
    if (!this.liveStreaks.pitchers) this.liveStreaks.pitchers = {};
    if (!this.liveStreaks.teams) this.liveStreaks.teams = {};
    this._syncSeasonTeamMiscRecordsFromHistory();
    if (!this.retiredNumbers) this.retiredNumbers = [];
    if (!this.undraftedPool) this.undraftedPool = [];
    if (!this.seasonRecordsArchive) this.seasonRecordsArchive = [];
    if (!this.careerArchive) this.careerArchive = [];
    if (!this.maxContracts) this.maxContracts = { maxSalary: [], maxTotal: [] };
    if (!this.teamBestSeason) this.teamBestSeason = {};
    if (!this.teamBestAllTime) this.teamBestAllTime = {};
    if (!this.retiredManagerCandidates) this.retiredManagerCandidates = [];
    if (!this.externalFaHistory) this.externalFaHistory = [];
    if (!this.prevSeasonStandingsOrder) this.prevSeasonStandingsOrder = [];
    // 2026 KBO 개막 이전(2025 이하) 해외 국가대표·외국인 선수의 KBO 경력 원천 제거 (기존 세이브 호환 정리)
    const kboOpenYear = this.startYear || 2026;
    const sanitizeWorldRoster = (list) => {
      for (const wp of list || []) {
        if (!wp) continue;
        const fallbackLg = wp.country === '호주' ? 'ABL' : wp.country === '일본' ? 'NPB' : wp.country === '대만' ? 'CPBL' : 'AAA';
        if (Array.isArray(wp.history)) {
          for (const h of wp.history) {
            if (h && Number(h.year) < kboOpenYear && h.league === 'KBO') h.league = fallbackLg;
          }
        }
        if (wp.league === 'KBO' && (this.year || 2026) < kboOpenYear) wp.league = fallbackLg;
      }
    };
    for (const list of Object.values(this.worldNationalPlayers || {})) sanitizeWorldRoster(list);
    sanitizeWorldRoster(Object.values(this.retiredWorldPlayers || {}));
    for (const p of [...(this.players || []), ...(this.foreignPool || []), ...(this.asiaQuarterPool || []), ...(this.overseasKoreans || []), ...(this.careerArchive || [])]) {
      if (!p || (!p.isForeign && !p.isAsiaQuarter && !p.isOverseasKorean)) continue;
      const fallbackLg = p.originCountry === '일본' ? 'NPB' : p.originCountry === '대만' ? 'CPBL' : p.originCountry === '호주' ? 'ABL' : 'AAA';
      if (Array.isArray(p.history)) {
        for (const h of p.history) {
          if (h && Number(h.year) < kboOpenYear && (h.teamShort === 'KBO' || (!h.isOverseas && !h.teamId))) {
            h.isOverseas = true;
            h.teamId = null;
            h.teamShort = fallbackLg;
          }
        }
      }
    }

    // 기존 세이브에서 누락된 해외 국가대표·해외파 선수들의 과거 연도별 성적 자동 보충!
    backfillAllOverseasHistories(this);

    // 기존 세이브 은퇴 선수: 본인 최대 오버롤 당시 세부 능력치·구속·구종으로 고정
    for (const rp of [...(this.careerArchive || []), ...(this.hof || [])]) {
      if (rp) freezeRetiredPeakSnapshot(rp);
    }
    for (const ap of this.players || []) {
      if (ap && !ap.peakRatings) capturePeakRatings(ap);
    }
    // 기존 세이브 해외 국가대표 MLB 평균 오버롤 105 기준 1회 보정
    if (!this.mlbOvrScaleV2 && this.worldNationalPlayers) {
      for (const list of Object.values(this.worldNationalPlayers)) {
        for (const wp of list || []) {
          if (!wp) continue;
          if (wp.ovr > 112 || wp.league === 'MLB') {
            wp.ovr = clamp(Math.round(wp.ovr - 10), 48, 120);
          }
          for (const h of wp.history || []) {
            if (h && (h.ovr > 112 || h.league === 'MLB')) {
              h.ovr = clamp(Math.round(h.ovr - 10), 45, 120);
            }
          }
        }
      }
      this.mlbOvrScaleV2 = true;
    }

    // 기존 세이브의 과거 시즌 유틸리티 상 소급 선정·엄격 감사 및 시상 지표 통일!
    if ((this.awardUtilityMigrationVersion || 0) < 3) {
      auditAndBackfillHistoricalUtilityAwards(this);
    }
    // 기존 세이브의 과거 시즌 기량발전상(MIP) 자동 소급 선정 (신인왕 자격자 제외)
    backfillHistoricalMipAwards(this);

    // 기존 세이브의 승계주자실점률(irs > ir / >100%) 및 중복 연도 히스토리·최고연봉/총액 버그 자동 정화!
    const sanitizePitchBucket = (st) => {
      if (!st || typeof st !== 'object') return;
      if (typeof st.ir === 'number' && typeof st.irs === 'number' && st.irs > st.ir) {
        st.irs = Math.max(0, st.ir);
      }
      if (typeof st.irsPct === 'number' && (st.irsPct > 100 || st.irsPct < 0 || !Number.isFinite(st.irsPct))) {
        const ir = Math.max(0, Number(st.ir || 0));
        const irs = Math.min(ir, Math.max(0, Number(st.irs || 0)));
        st.irsPct = ir > 0 ? Number(((irs / ir) * 100).toFixed(1)) : Math.min(100, Math.max(0, Math.round(st.irsPct) % 100));
      }
    };
    const dedupeHistory = (p) => {
      if (!p || !Array.isArray(p.history) || p.history.length < 2) return;
      const seen = new Set();
      const cleaned = [];
      for (const h of p.history) {
        if (!h) continue;
        sanitizePitchBucket(h);
        const key = `${Number(h.year || 0)}_${h.isOverseas ? 'OV' : 'KBO'}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push(h);
      }
      p.history = cleaned;
    };
    for (const p of [...(this.players || []), ...(this.careerArchive || []), ...(this.overseasKoreans || []), ...(this.overseasForeigners || []), ...(this.hof || [])]) {
      if (!p) continue;
      sanitizePitchBucket(p.stats);
      sanitizePitchBucket(p.career);
      dedupeHistory(p);
      // 해외파·은퇴 선수의 잔여 KBO stats가 커리어에 2중 노출되지 않도록 초기화
      if ((p.retired || p.isOverseasKorean || p.leftForHigherLeague) && !p.teamId && p.stats) {
        p.stats = createEmptyStats(this.year, null);
      }
      // 기존 세이브에서 KBO -> MLB/NPB 진출 후에도 직전 KBO 연봉이 그대로 남아 있던 해외파/해외진출 선수 연봉 현실화 보정!
      if ((p.isOverseasKorean || p.leftForHigherLeague) && !p.teamId && !p.retired) {
        const kboRows = (p.history || []).filter((h) => h && !h.isOverseas);
        const lastKboSal = kboRows.length ? Number(kboRows[kboRows.length - 1].salary || 0) : 0;
        const curLg = String(p.originLeague || p.leftForHigherLeague || 'MLB').toUpperCase();
        const curOvr = calcOVR(p);
        for (const h of p.history || []) {
          if (!h || !h.isOverseas) continue;
          const hLg = String(h.teamShort || curLg).toUpperCase();
          const minExpect = hLg === 'MLB' ? 100000 : hLg === 'NPB' ? 45000 : 0;
          const looksStuck = (lastKboSal > 0 && Math.abs((Number(h.salary) || 0) - lastKboSal) < 500 && (hLg === 'MLB' || hLg === 'NPB'))
            || (minExpect > 0 && (Number(h.salary) || 0) < minExpect);
          if (looksStuck) {
            h.salary = estimateOverseasSalary(hLg, Number(h.ovr) || curOvr, p.age || 28, this.rng, Number(h.year) || this.year, this.startYear || 2026);
          }
        }
        const ovRows = (p.history || []).filter((h) => h && h.isOverseas);
        const latestOvSal = ovRows.length ? Number(ovRows[ovRows.length - 1].salary || 0) : 0;
        const minCurExpect = curLg === 'MLB' ? 100000 : curLg === 'NPB' ? 45000 : 0;
        const curLooksStuck = (lastKboSal > 0 && Math.abs((Number(p.salary) || 0) - lastKboSal) < 500 && (curLg === 'MLB' || curLg === 'NPB'))
          || (minCurExpect > 0 && (Number(p.salary) || 0) < minCurExpect);
        if (curLooksStuck) {
          p.salary = latestOvSal >= minCurExpect
            ? latestOvSal
            : estimateOverseasSalary(curLg, curOvr, p.age || 28, this.rng, this.year, this.startYear || 2026);
        }
        if (p.contractDeal && (p.postedFromKboYear || p.leftVia)) {
          p.contractDeal = null;
          p.pendingExtension = null;
          p.contractOption = null;
        }
      }
    }
    for (const sr of this.seasonRecordsArchive || []) {
      sanitizePitchBucket(sr);
      if (sr && sr.isPitcher && sr.whip === undefined) {
        const ip = (sr.outs || 0) / 3;
        sr.whip = ip > 0 ? Number((((sr.pbb || 0) + (sr.ph || 0)) / ip).toFixed(2)) : 0;
      }
    }
    this.sanitizeMaxContracts();

    // 아무 기록에도 남지 않은 은퇴 선수 데이터 정리 (한 번이라도 기록된 선수는 영구 보존)
    this.pruneUnrecordedRetiredArchive();

    // Ensure players have upgraded rating & potential fields
    for (const p of [...(this.players || []), ...(this.inauguralDraft?.pool || [])]) {
      if (p.isInauguralMember || (p.entryPath && (p.entryPath.includes('창단 드래프트') || p.entryPath.startsWith('창단 멤버')))) {
        p.entryPath = '창단 멤버';
        if (this.startYear && (!p.draftYear || p.draftYear < this.startYear)) {
          p.draftYear = this.startYear;
        }
      }
      for (const pt of p.pitches || []) {
        if (pt && (pt.id === 'EEPHUS' || String(pt.name || '').includes('아리랑볼'))) pt.name = '이퓨스';
      }
      if (!p.potentialTier) p.potentialTier = rollPotentialTier(this.rng);
      if (!p.peakPotentialTier) p.peakPotentialTier = p.potentialTier;
      if ((p.faCount || 0) > 0 && !p.lastFaYear) {
        p.lastFaYear = p.faSignedYear || Math.max(this.startYear || 2026, (this.year || 2026) - 1);
      }
      const curOvr = calcOVR(p);
      const maxHistOvr = (p.history || []).filter((h) => !h.isOverseas).reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
      p.peakOvr = Math.max(p.peakOvr || 0, curOvr, maxHistOvr);
      if (p.agingOnsetOffset === undefined) p.agingOnsetOffset = this.rng.pick([-2, -1, -1, 0, 0, 0, 0, 1, 1, 2]);
      if (!p.agingRateMult) p.agingRateMult = Number(this.rng.float(0.74, 1.32).toFixed(2));
      if (p.ratings.health === undefined) p.ratings.health = p.durability || 62;
      if (p.ratings.mental === undefined) p.ratings.mental = 58;
      if (p.ratings.matchup === undefined) p.ratings.matchup = 52;
      if (isPitcher(p.pos)) {
        if (p.ratings.velocity === undefined) p.ratings.velocity = p.ratings.stuff || 60;
        if (p.ratings.fastball === undefined) p.ratings.fastball = p.ratings.stuff || 60;
        if (p.ratings.breaking === undefined) p.ratings.breaking = p.ratings.movement || 60;
        if (p.ratings.fielding === undefined) p.ratings.fielding = 54;
        if (p.ratings.reflex === undefined) p.ratings.reflex = 54;
        if (p.ratings.pickoff === undefined) p.ratings.pickoff = 54;
        // #2 기존 세이브 불펜투수 체력도 현실적인 20~40대 범위로 보정
        if (p.pos === 'RP' && (p.ratings.stamina || 0) > 48) {
          p.ratings.stamina = Math.max(22, Math.min(46, Math.round(24 + ((p.ratings.stamina - 25) / 50) * 20)));
        }
        normalizePitchArsenal(this.rng, p);
      } else {
        if (p.ratings.baserunning === undefined) p.ratings.baserunning = p.ratings.speed || 55;
        if (p.ratings.throw === undefined) p.ratings.throw = p.ratings.defense || 55;
        if (p.ratings.arm === undefined) {
          const armAdj = { C: 3, RF: 4, '3B': 3, SS: 2, CF: 2, LF: 0, '2B': -2, '1B': -4 }[p.pos] || 0;
          p.ratings.arm = Math.max(25, Math.min(99, (p.ratings.throw || 55) + armAdj + this.rng.int(-3, 3)));
        }
        if (p.ratings.fielding === undefined) p.ratings.fielding = p.ratings.defense || 55;
        if (p.ratings.reflex === undefined) p.ratings.reflex = p.ratings.defense || 55;
      }
      if (!p.heightCm || !p.weightKg) {
        const phy = generatePlayerPhysique(this.rng, p);
        p.heightCm = phy.heightCm;
        p.weightKg = phy.weightKg;
      }
      if (!Array.isArray(p.secondaryPositions)) {
        p.secondaryPositions = generateSecondaryPositions(this.rng, p.pos);
      }
      if (!p.posGamesPlayed || typeof p.posGamesPlayed !== 'object') {
        p.posGamesPlayed = {};
      }
    }
    for (const p of [...(this.foreignPool || []), ...(this.asiaQuarterPool || []), ...(this.undraftedPool || []), ...(this.overseasKoreans || [])]) {
      if (!p) continue;
      if (!isPitcher(p.pos) && p.ratings && p.ratings.arm === undefined) {
        p.ratings.arm = Math.max(25, Math.min(99, (p.ratings.throw || 55) + this.rng.int(-3, 3)));
      }
      if (!p.heightCm || !p.weightKg) {
        const phy = generatePlayerPhysique(this.rng, p);
        p.heightCm = phy.heightCm;
        p.weightKg = phy.weightKg;
      }
      if (!Array.isArray(p.secondaryPositions)) {
        p.secondaryPositions = generateSecondaryPositions(this.rng, p.pos);
      }
      if (!p.posGamesPlayed || typeof p.posGamesPlayed !== 'object') {
        p.posGamesPlayed = {};
      }
    }
    for (const a of this.careerArchive || []) {
      if (!a) continue;
      if (!isPitcher(a.pos) && a.ratings && a.ratings.arm === undefined) {
        a.ratings.arm = a.ratings.throw || 55;
      }
      if (!a.heightCm || !a.weightKg) {
        const phy = generatePlayerPhysique(this.rng, a);
        a.heightCm = phy.heightCm;
        a.weightKg = phy.weightKg;
      }
    }

    if (this.phase !== 'INAUGURAL_DRAFT') {
      for (const t of this.teams || []) {
        if (this.getTeamPlayers(t.id).length < 55) {
          this._padTeamTo68(t.id);
          buildManagerDepthChart(this.getTeamPlayers(t.id), this.getTeamManager(t.id));
        }
      }
    }
  }

  static createNew({
    userTeamId = 'BUS',
    gmName = '김단장',
    startYear = 2026,
    seasonGames = 144,
    awardStyle = 'KBO',
    simStyle = 'FAST_TO_9',
    inauguralDraft = true,
    seed = Date.now()
  } = {}) {
    const league = new League();
    league.rng = new RNG(seed);
    league._idSeq = 1;
    league.startYear = startYear;
    league.year = startYear;
    league.seasonGames = [128, 144, 162].includes(Number(seasonGames)) ? Number(seasonGames) : 144;
    league.awardStyle = awardStyle === 'MLB' ? 'MLB' : 'KBO';
    league.userTeamId = userTeamId;
    league.phase = 'REGULAR';
    league.offseasonStep = 0;
    league.offseason = {};
    league.allStarDone = false;
    league.settings = {
      adminMode: false,
      manualAwards: false,
      manualNationalTeam: false,
      manualHofRetired: false,
      noFiring: false,
      confirmRelease: true,
      fastOtherPostseason: true,
      simStyle: ['FAST_TO_9', 'FULL_SLOW', 'SCORING_SLOW'].includes(simStyle) ? simStyle : 'FAST_TO_9'
    };

    league.gm = {
      name: gmName, age: 38, generation: 1,
      trust: 65, reputation: 50,
      seasonsManaged: 0, championships: 0,
      careerW: 0, careerL: 0, careerD: 0,
      teamHistory: [{ teamId: userTeamId, fromYear: startYear, toYear: null }]
    };

    league.teams = LEAGUE_TEAMS.map((t) => ({
      ...t, budget: t.baseBudget,
      w: 0, l: 0, d: 0, rs: 0, ra: 0, recent: [], streak: 0,
      championships: 0, playoffApps: 0
    }));

    league.managers = [];
    for (const t of league.teams) {
      const tier = league.rng.chance(0.25) ? 'ELITE' : league.rng.chance(0.5) ? 'GOOD' : 'NORMAL';
      league.managers.push(createManager({ rng: league.rng, id: league.nextId('M'), teamId: t.id, tier }));
    }
    for (let i = 0; i < 8; i++) {
      const tier = league.rng.chance(0.2) ? 'ELITE' : 'NORMAL';
      league.managers.push(createManager({ rng: league.rng, id: league.nextId('M'), teamId: null, tier }));
    }

    league.players = [];
    if (inauguralDraft) {
      league._initInauguralDraft();
    } else {
      for (const t of league.teams) {
        league._generateInitialTeamRoster(t.id);
      }
    }

    league.foreignRefreshUsed = 0;
    league.foreignSignCooldownDays = 0;
    league.asiaSignCooldownDays = 0;
    league.teamSeasonHistory = {};
    league.draftPickOwnership = {};
    league.overseasCareerLogicVersion = 3;
    league.awardUtilityMigrationVersion = 3;
    league.miscRecords = {};
    league.liveStreaks = { batters: {}, pitchers: {}, teams: {} };
    league.seasonMilestonesAnnounced = {};
    league.foreignPool = generateForeignScoutPool(league);
    league.asiaQuarterPool = generateAsiaQuarterPool(league);
    league.overseasKoreans = createInitialOverseasKoreans(league.rng, (p) => league.nextId(p), startYear, league.getUsedNameSet());
    league.overseasForeigners = [];
    league.hofEvaluatedIds = [];
    league.internationalHistory = [];
    league.allStarHistory = [];
    league.currentAllStarGame = null;
    league.pendingTrades = [];
    league.incomingTradeOffers = [];
    league.tradeHistory = [];
    league.capViolations = {};
    league.larryBirdByTeam = {};
    league.captainsByTeam = {};
    league.undraftedPool = [];

    league.news = [];
    league.leagueHistory = [];
    league.hof = [];
    league.retiredNumbers = [];
    league.noHitters = [];
    league.cycles = [];
    league.seasonRecordsArchive = []; // compact entries for Top 100 single-season queries!
    league.careerArchive = [];        // retired player career summaries for Top 100 all-time queries!
    league.maxContracts = { maxSalary: [], maxTotal: [] };
    league.teamBestSeason = {};
    league.retiredManagerCandidates = [];
    league.teamBestAllTime = {};
    league.records = {
      season: { avg: null, h: null, hr: null, rbi: null, sb: null, ops: null, batWar: null, w: null, era: null, pso: null, sv: null, hld: null, pitWar: null },
      career: { h: null, hr: null, rbi: null, sb: null, batWar: null, w: null, pso: null, sv: null, hld: null, pitWar: null }
    };
    league.lastDayGames = [];
    league.lastUserGame = null;
    league.lastPostseason = null;
    league.postseasonState = null;
    league.centuryMilestoneReached = false;

    if (inauguralDraft) {
      league.phase = 'INAUGURAL_DRAFT';
      league.addNews(`[창단 드래프트] ${startYear}년 국내 선수 창단 드래프트(59R)가 준비되었습니다! 시작하기를 눌러 드래프트를 개시하세요.`, 'gold');
    } else {
      league.startRegularSeason();
      league.addNews(`[개막] ${startYear}년 백년 리그(${league.seasonGames}G · ${league.awardStyle} 시상식) 개막! ${league.getTeam(userTeamId).fullName} ${gmName} 단장 취임.`, 'gold');
    }
    return league;
  }

  nextId(prefix) {
    this._idSeq += 1;
    return `${prefix}${this._idSeq}`;
  }

  getUsedNameSet() {
    const set = new Set();
    for (const p of this.players || []) if (p.name) set.add(p.name);
    for (const p of this.overseasKoreans || []) if (p.name) set.add(p.name);
    for (const h of this.hof || []) if (h.name) set.add(h.name);
    for (const p of this.foreignPool || []) if (p.name) set.add(p.name);
    for (const p of this.asiaQuarterPool || []) if (p.name) set.add(p.name);
    return set;
  }

  _makeInitialEntryPath(teamId, age, tier, isForeign, isAsiaQuarter) {
    const short = this.getTeam(teamId)?.short || '';
    if (isForeign) return `${this.year} 외국인 영입 (${short})`;
    if (isAsiaQuarter) return `${this.year} 아시아 쿼터 입단 (${short})`;
    return '창단 멤버';
  }

  _generateInitialTeamRoster(teamId, includeForeign = true) {
    const used = this.getUsedNameSet();
    const foreignSpec = includeForeign ? [
      // Foreign 3 + Asia Quarter 1
      { pos: 'SP', tier: 'FOREIGN', age: [26, 31], isForeign: true },
      { pos: 'SP', tier: 'FOREIGN', age: [26, 31], isForeign: true },
      { pos: this.rng.pick(['1B', '3B', 'LF', 'CF', 'RF']), tier: 'FOREIGN', age: [26, 31], isForeign: true },
      { pos: this.rng.pick(['SP', 'RP', '2B', 'SS', 'CF']), tier: 'ASIA', age: [24, 30], isAsiaQuarter: true }
    ] : [];
    const spec = [
      ...foreignSpec,
      // Domestic Rotation & Starters
      { pos: 'SP', tier: 'STAR', age: [24, 32] },
      { pos: 'SP', tier: 'REGULAR', age: [23, 31] },
      { pos: 'SP', tier: 'REGULAR', age: [22, 29] },
      { pos: 'SP', tier: 'PROSPECT', age: [19, 22] },
      { pos: 'SP', tier: 'BACKUP', age: [24, 30] },
      // Bullpen
      { pos: 'RP', tier: 'STAR', age: [25, 33] },
      { pos: 'RP', tier: 'REGULAR', age: [24, 32] },
      { pos: 'RP', tier: 'REGULAR', age: [23, 30] },
      { pos: 'RP', tier: 'REGULAR', age: [22, 31] },
      { pos: 'RP', tier: 'BACKUP', age: [22, 29] },
      { pos: 'RP', tier: 'BACKUP', age: [23, 32] },
      { pos: 'RP', tier: 'BACKUP', age: [21, 27] },
      { pos: 'RP', tier: 'PROSPECT', age: [19, 22] },
      { pos: 'RP', tier: 'PROSPECT', age: [19, 23] },
      // Starting 8 Fielders
      ...POSITIONS.BATTERS.map((pos, idx) => ({
        pos, tier: idx === 0 ? 'SUPERSTAR' : idx <= 2 ? 'STAR' : 'REGULAR', age: [23, 33]
      })),
      // Core Bench & Prospects
      { pos: 'C', tier: 'BACKUP', age: [24, 32] },
      { pos: 'C', tier: 'PROSPECT', age: [19, 22] },
      { pos: '1B', tier: 'BACKUP', age: [24, 33] },
      { pos: '2B', tier: 'BACKUP', age: [23, 30] },
      { pos: '3B', tier: 'PROSPECT', age: [19, 23] },
      { pos: 'SS', tier: 'PROSPECT', age: [19, 22] },
      { pos: 'LF', tier: 'BACKUP', age: [24, 31] },
      { pos: 'CF', tier: 'PROSPECT', age: [19, 22] },
      { pos: 'RF', tier: 'BACKUP', age: [23, 30] },
      { pos: this.rng.pick(POSITIONS.BATTERS), tier: 'PROSPECT', age: [18, 21] }
    ];

    const batterSpecs = spec.filter((s) => !isPitcher(s.pos) && !s.isForeign && !s.isAsiaQuarter && ['SUPERSTAR', 'STAR', 'REGULAR'].includes(s.tier));
    const tiers = this.rng.shuffle(batterSpecs.map((s) => s.tier));
    batterSpecs.forEach((s, i) => { s.tier = tiers[i]; });

    for (const s of spec) {
      const age = this.rng.int(s.age[0], s.age[1]);
      const pl = createPlayer({
        rng: this.rng, id: this.nextId('P'), pos: s.pos,
        age, tier: s.tier,
        year: this.year, teamId, isForeign: !!s.isForeign, isAsiaQuarter: !!s.isAsiaQuarter,
        entryPath: this._makeInitialEntryPath(teamId, age, s.tier, !!s.isForeign, !!s.isAsiaQuarter),
        usedNames: used
      });
      if (!pl.isForeign && !pl.isAsiaQuarter) {
        // 창단 직후 연차를 0~6년으로 자연스럽게 분산 (특정 해에 FA가 한꺼번에 몰리지 않도록!)
        pl.serviceYears = clamp(Math.floor((age - 19) * 0.36) + this.rng.int(-1, 1), 0, 6);
        pl.contractYears = this.rng.int(1, 3);
        pl.isInauguralMember = true;
        pl.inauguralTeamId = teamId;
      }
      this.players.push(pl);
    }
    this._padTeamTo68(teamId, includeForeign ? ROSTER_TARGET_SIZE : ROSTER_TARGET_SIZE - 4);
  }

  // #4 초기 창단 선수 현실적 연봉 책정: 일반 8,000만원~3억, 에이스/간판 최대 7억
  _assignInauguralSalary(p) {
    if (!p || p.isForeign || p.isAsiaQuarter) return;
    const ovr = calcOVR(p);
    let sal = 8000;
    if (ovr >= 74) {
      // 최상위 스타/에이스: 3.5억 ~ 최대 7억
      sal = 35000 + (ovr - 74) * 5000 + this.rng.int(-2000, 3000);
      sal = Math.min(70000, Math.max(32000, sal));
    } else if (ovr >= 66) {
      // 1군 주전급: 1.5억 ~ 3억
      sal = 15000 + (ovr - 66) * 1900 + this.rng.int(-1500, 1500);
      sal = Math.min(30000, Math.max(13000, sal));
    } else if (ovr >= 58) {
      // 1~2군 백업/유망주: 9,000만 ~ 1.6억
      sal = 9000 + (ovr - 58) * 850 + this.rng.int(-1000, 1000);
      sal = Math.min(17000, Math.max(8000, sal));
    } else {
      sal = 8000 + this.rng.int(0, 2500);
    }
    p.salary = Math.round(sal / 500) * 500;
  }

  _padTeamTo68(teamId, targetSize = ROSTER_TARGET_SIZE) {
    const used = this.getUsedNameSet();
    const farmTemplate = [
      'SP', 'SP', 'SP', 'SP', 'SP', 'SP',
      'RP', 'RP', 'RP', 'RP', 'RP', 'RP', 'RP', 'RP', 'RP', 'RP',
      'C', 'C', 'C', '1B', '1B', '2B', '2B', '3B', '3B', 'SS', 'SS',
      'LF', 'LF', 'CF', 'CF', 'RF', 'RF'
    ];
    let idx = 0;
    while (this.getTeamPlayers(teamId).length < targetSize) {
      const pos = farmTemplate[idx % farmTemplate.length];
      idx += 1;
      const isProspect = this.rng.chance(0.58);
      const age = isProspect ? this.rng.int(18, 23) : this.rng.int(24, 33);
      const tier = isProspect ? 'PROSPECT' : 'BACKUP';
      const p = createPlayer({
        rng: this.rng, id: this.nextId('P'), pos,
        age, tier, year: this.year, teamId,
        entryPath: this._makeInitialEntryPath(teamId, age, tier, false, false),
        usedNames: used
      });
      p.serviceYears = clamp(Math.floor((age - 19) * 0.25) + this.rng.int(-1, 1), 0, 4);
      p.draftYear = this.year;
      p.entryPath = '창단 멤버';
      p.isInauguralMember = true;
      p.inauguralTeamId = teamId;
      p.rosterLevel = 2;
      this._assignInauguralSalary(p);
      this.players.push(p);
    }
  }

  _initInauguralDraft() {
    // 창단 드래프트는 순수 국내 선수만 (59R + 첫 신인드래프트 5R + 외국인 3 + 아시아쿼터 1 = 정확히 68명!)
    const domesticRounds = ROSTER_TARGET_SIZE - FOREIGN_LIMIT - ASIA_QUARTER_LIMIT - 5; // 59 rounds
    const tempPool = [];
    for (const t of this.teams) {
      this._generateInitialTeamRoster(t.id, false);
    }
    for (const p of this.players) {
      p.teamId = null;
    if (!p.isForeign && !p.isAsiaQuarter) {
      // 시즌 중 방출된 국내 선수는 무소속으로 전환되어 오프시즌 무등급 FA 시장에 등록!
      p.releasedInSeason = true;
      p.prevTeamId = releaseTeamId;
      p.prevSalary = p.salary;
      p.contractYears = 0;
      p.contractDeal = null;
      p.pendingExtension = null;
      p.contractOption = null;
      if (this.captainsByTeam?.[releaseTeamId]) {
        const cap = this.captainsByTeam[releaseTeamId];
        if (cap.batterId === p.id) cap.batterId = null;
        if (cap.pitcherId === p.id) cap.pitcherId = null;
      }
      if (this.larryBirdByTeam?.[releaseTeamId] === p.id) delete this.larryBirdByTeam[releaseTeamId];
    }
      p.draftTeamId = null;
      p.inauguralTeamId = null;
      p.isInauguralMember = true;
      p.draftYear = this.year;
      p.entryPath = '창단 멤버';
      p.teamsPlayed = [];
      p.teamCareers = {};
      p.oneClubYears = 0;
      p.serviceYears = clamp(Math.floor((p.age - 19) * 0.36) + this.rng.int(-1, 1), 0, 6);
      p.contractYears = this.rng.int(1, 3);
      p.rosterLevel = 1;
      this._assignInauguralSalary(p);
      tempPool.push(p);
    }
    this.players = [];
    tempPool.sort((a, b) => calcOVR(b) - calcOVR(a));

    const order = this.rng.shuffle(this.teams.map((t) => t.id));
    this.phase = 'INAUGURAL_DRAFT';
    this.inauguralDraft = {
      started: false,
      totalRounds: domesticRounds, // 59 domestic rounds (snake: 1R 정순, 2R 역순, ...)
      currentRound: 1,
      currentPickIndex: 0,
      order,
      pool: tempPool,
      history: [],
      completed: false
    };
  }

  // 팀 내 가장 약한 포지션 탐지 (아시아쿼터 보강용: 주로 야수/선발, 불펜은 드물게)
  _findWeakestAQPosition(teamId) {
    const roster = this.getTeamPlayers(teamId).filter((p) => !p.isForeign && !p.isAsiaQuarter);
    const candidates = ['SP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'RP'];
    let weakestPos = 'SP';
    let weakestScore = Infinity;
    for (const pos of candidates) {
      const list = roster.filter((p) => p.pos === pos).sort((a, b) => calcOVR(b) - calcOVR(a));
      const topScore = pos === 'SP'
        ? ((list[2] ? calcOVR(list[2]) : 50) + (list[3] ? calcOVR(list[3]) : 48)) / 2
        : pos === 'RP'
          ? ((list[0] ? calcOVR(list[0]) : 50) + (list[1] ? calcOVR(list[1]) : 48)) / 2 + 5 // 불펜은 웬만하면 후순위
          : (list[0] ? calcOVR(list[0]) : 45);
      if (topScore < weakestScore) {
        weakestScore = topScore;
        weakestPos = pos;
      }
    }
    return weakestPos;
  }

  _assignAIForeignsAfterInaugural() {
    const used = this.getUsedNameSet();
    const avgOvr = this.getLeagueAvgOvr ? this.getLeagueAvgOvr() : 66;
    const salBench = this.getSalaryBenchmark();
    const fBatPos = ['1B', '3B', 'LF', 'CF', 'RF'];
    for (const t of this.teams) {
      if (t.id === this.userTeamId) continue; // 유저 구단은 프런트 -> 외국인스카웃에서 직접 영입!
      const twoSP = this.rng.chance(0.72);
      const spNeed = twoSP ? 2 : 1;
      const batNeed = 3 - spNeed;
      for (let i = 0; i < spNeed; i++) {
        this.players.push(createPlayer({
          rng: this.rng, id: this.nextId('P'), pos: 'SP',
          age: pickForeignAge(this.rng), tier: 'FOREIGN', year: this.year, teamId: t.id, isForeign: true,
          entryPath: `${this.year} 외국인 영입 (${t.short})`, usedNames: used, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
        }));
      }
      for (let i = 0; i < batNeed; i++) {
        this.players.push(createPlayer({
          rng: this.rng, id: this.nextId('P'), pos: this.rng.pick(fBatPos),
          age: pickForeignAge(this.rng), tier: 'FOREIGN', year: this.year, teamId: t.id, isForeign: true,
          entryPath: `${this.year} 외국인 영입 (${t.short})`, usedNames: used, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
        }));
      }
      const aqPos = this._findWeakestAQPosition(t.id);
      this.players.push(createPlayer({
        rng: this.rng, id: this.nextId('AQ'), pos: aqPos,
        age: pickForeignAge(this.rng), tier: 'ASIA', year: this.year, teamId: t.id, isAsiaQuarter: true,
        entryPath: `${this.year} 아시아 쿼터 입단 (${t.short})`, usedNames: used, leagueAvgOvr: avgOvr, salaryBenchmark: salBench
      }));
    }
  }

  _getInauguralTurnTeamId() {
    const d = this.inauguralDraft;
    if (!d || d.completed) return null;
    // Snake draft: odd rounds 0..9, even rounds 9..0
    const idx = (d.currentRound % 2 === 1) ? d.currentPickIndex : (d.order.length - 1 - d.currentPickIndex);
    return d.order[idx];
  }

  _aiPickFromInauguralPool(teamId) {
    const d = this.inauguralDraft;
    const myPlayers = this.getTeamPlayers(teamId);
    const fCount = myPlayers.filter((p) => p.isForeign).length;
    const aqCount = myPlayers.filter((p) => p.isAsiaQuarter).length;
    const posCounts = {};
    for (const p of myPlayers) posCounts[p.pos] = (posCounts[p.pos] || 0) + 1;

    // Desired minimums across 68-man roster
    const needMap = { SP: 14, RP: 18, C: 5, '1B': 4, '2B': 4, '3B': 4, SS: 4, LF: 5, CF: 5, RF: 5 };

    let bestIdx = -1;
    let bestScore = -1e9;
    const scanLimit = Math.min(d.pool.length, 45);
    for (let i = 0; i < scanLimit; i++) {
      const p = d.pool[i];
      if (p.isForeign && fCount >= FOREIGN_LIMIT) continue;
      if (p.isAsiaQuarter && aqCount >= ASIA_QUARTER_LIMIT) continue;
      const cur = posCounts[p.pos] || 0;
      const target = needMap[p.pos] || 4;
      const needBonus = cur === 0 ? 22 : cur < target ? (target - cur) * 2.5 : -14;
      const sc = calcOVR(p) + needBonus;
      if (sc > bestScore) { bestScore = sc; bestIdx = i; }
    }
    if (bestIdx === -1) bestIdx = 0;
    return d.pool.splice(bestIdx, 1)[0];
  }

  _commitInauguralPick(teamId, player) {
    const d = this.inauguralDraft;
    const overall = (d.currentRound - 1) * 10 + d.currentPickIndex + 1;
    player.teamId = teamId;
    player.draftTeamId = teamId;
    player.inauguralTeamId = teamId;
    player.isInauguralMember = true;
    player.draftYear = this.year;
    player.teamsPlayed = [teamId];
    player.entryPath = '창단 멤버';
    player.stats = createEmptyStats(this.year, teamId);
    this.players.push(player);

    d.history.push({
      round: d.currentRound,
      pick: overall,
      teamId,
      playerId: player.id,
      name: player.name,
      pos: player.pos,
      age: player.age,
      ovr: calcOVR(player)
    });

    d.currentPickIndex += 1;
    if (d.currentPickIndex >= d.order.length) {
      d.currentPickIndex = 0;
      d.currentRound += 1;
      if (d.currentRound > d.totalRounds || d.pool.length === 0) {
        d.completed = true;
        this.inauguralDraft = null;
        this._initInauguralRookieDraft();
      }
    }
  }

  // 창단 멤버 드래프트 직후 → 첫 시즌 신인 드래프트 (5라운드, 신인왕 후보!)
  _initInauguralRookieDraft() {
    this.offseason = this.offseason || {};
    prepareRookieDraft(this);
    const d = this.offseason.draft;
    d.order = this.rng.shuffle(this.teams.map((t) => t.id));
    d.baseRound1Order = [...d.order];
    d.baseNormalOrder = [...d.order];
    d.round1Order = [...d.order];
    d.normalOrder = [...d.order];
    d.roundOrders = [d.order.slice(), d.order.slice(), d.order.slice(), d.order.slice(), d.order.slice()];
    for (const p of d.pool) {
      p.isTrueRookie = true;
      p.isInauguralMember = false;
      p.draftYear = this.year;
    }
    d.started = false;
    this.phase = 'INAUGURAL_ROOKIE_DRAFT';
    this.inauguralRookieDraft = d;
    this.addNews(`[${this.year} 신인 드래프트] 창단 멤버 지명 완료! 이제 첫 시즌 신인왕 후보를 뽑는 신인 드래프트(5R)를 시작합니다.`, 'gold');
  }

  _finishInauguralRookieDraft() {
    this.inauguralRookieDraft = null;
    this.offseason = {};
    this._assignAIForeignsAfterInaugural();
    // #29 창단/신인 드래프트 종료 후 첫 창단 감독은 유저가 직접 선임!
    const curUserMgr = this.getTeamManager(this.userTeamId);
    if (curUserMgr) curUserMgr.teamId = null;
    while (this.managers.filter((m) => !m.teamId).length < 14) {
      const r = this.rng.next();
      const tier = r < 0.20 ? 'ELITE' : r < 0.58 ? 'GOOD' : 'NORMAL';
      this.managers.push(createManager({ rng: this.rng, id: this.nextId('M'), teamId: null, tier }));
    }
    this.phase = 'INAUGURAL_MANAGER';
    this.addNews(`[창단 감독 선임] 창단·신인 드래프트 완료! ${this.getTeam(this.userTeamId).fullName}의 초대 감독을 선임하세요.`, 'gold');
  }

  stepInauguralRookieAI() {
    const d = this.inauguralRookieDraft;
    if (!d || d.completed) {
      if (this.phase === 'INAUGURAL_ROOKIE_DRAFT') this._finishInauguralRookieDraft();
      return null;
    }
    const tid = d.order[d.currentPickIndex];
    if (tid === this.userTeamId) return { isUserTurn: true };
    if (d.pool.length === 0) { d.completed = true; this._finishInauguralRookieDraft(); return null; }
    const pickIdx = Math.min(d.pool.length - 1, this.rng.int(0, Math.min(3, d.pool.length - 1)));
    const chosen = d.pool.splice(pickIdx, 1)[0];
    chosen.isTrueRookie = true;
    chosen.isInauguralMember = false;
    this.offseason.draft = d;
    finalizeDraftPick(this, tid, chosen);
    chosen.draftYear = this.year;
    chosen.entryPath = `${this.year} 신인 ${chosen.draftRound}라운드 지명 (${this.getTeam(tid)?.short || ''})`;
    if (d.completed) this._finishInauguralRookieDraft();
    return { teamShort: this.getTeam(tid)?.short || '', playerName: chosen.name, pos: chosen.pos };
  }

  userInauguralRookiePick(playerId) {
    const d = this.inauguralRookieDraft;
    if (this.phase !== 'INAUGURAL_ROOKIE_DRAFT' || !d || d.completed) return { ok: false, msg: '진행 중인 신인 드래프트가 없습니다.' };
    if (d.order[d.currentPickIndex] !== this.userTeamId) return { ok: false, msg: '우리 구단 지명 차례가 아닙니다.' };
    const idx = d.pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '이미 지명된 선수입니다.' };
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: d.pool[idx].name,
        playerPos: d.pool[idx].pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 지명을 포기하세요.`
      };
    }
    const chosen = d.pool.splice(idx, 1)[0];
    chosen.isTrueRookie = true;
    chosen.isInauguralMember = false;
    this.offseason.draft = d;
    finalizeDraftPick(this, this.userTeamId, chosen);
    chosen.draftYear = this.year;
    chosen.entryPath = `${this.year} 신인 ${chosen.draftRound}라운드 지명 (${this.getTeam(this.userTeamId)?.short || ''})`;
    if (d.completed) this._finishInauguralRookieDraft();
    return { ok: true, player: chosen };
  }

  autoCompleteInauguralRookieDraft() {
    const d = this.inauguralRookieDraft;
    if (!d) return;
    this.offseason.draft = d;
    while (!d.completed && d.pool.length > 0) {
      const tid = d.order[d.currentPickIndex];
      const pickIdx = tid === this.userTeamId ? 0 : Math.min(d.pool.length - 1, this.rng.int(0, Math.min(3, d.pool.length - 1)));
      const chosen = d.pool.splice(pickIdx, 1)[0];
      chosen.isTrueRookie = true;
      chosen.isInauguralMember = false;
      finalizeDraftPick(this, tid, chosen);
      chosen.draftYear = this.year;
      chosen.entryPath = `${this.year} 신인 ${chosen.draftRound}라운드 지명 (${this.getTeam(tid)?.short || ''})`;
    }
    d.completed = true;
    this._finishInauguralRookieDraft();
  }

  advanceInauguralDraftToUser() {
    while (this.phase === 'INAUGURAL_DRAFT' && this.inauguralDraft && !this.inauguralDraft.completed) {
      const tid = this._getInauguralTurnTeamId();
      if (tid === this.userTeamId) break;
      const chosen = this._aiPickFromInauguralPool(tid);
      if (!chosen) break;
      this._commitInauguralPick(tid, chosen);
    }
  }

  // #1 창단 드래프트 턴제: AI 1구단씩 천천히 지명!
  stepInauguralDraftAI() {
    const d = this.inauguralDraft;
    if (this.phase !== 'INAUGURAL_DRAFT' || !d || d.completed) return null;
    const tid = this._getInauguralTurnTeamId();
    if (tid === this.userTeamId) return { isUserTurn: true };
    const chosen = this._aiPickFromInauguralPool(tid);
    if (!chosen) return null;
    this._commitInauguralPick(tid, chosen);
    return { teamShort: this.getTeam(tid)?.short || '', playerName: chosen.name, pos: chosen.pos };
  }

  userInauguralPick(playerId) {
    const d = this.inauguralDraft;
    if (this.phase !== 'INAUGURAL_DRAFT' || !d || d.completed) return { ok: false, msg: '진행 중인 창단 드래프트가 없습니다.' };
    if (this._getInauguralTurnTeamId() !== this.userTeamId) return { ok: false, msg: '우리 구단 지명 차례가 아닙니다.' };
    const idx = d.pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '이미 지명된 선수입니다.' };
    const cand = d.pool[idx];
    const myPlayers = this.getTeamPlayers(this.userTeamId);
    if (cand.isForeign && myPlayers.filter((p) => p.isForeign).length >= FOREIGN_LIMIT) {
      return { ok: false, msg: `외국인 선수는 최대 ${FOREIGN_LIMIT}명까지만 지명할 수 있습니다.` };
    }
    if (cand.isAsiaQuarter && myPlayers.filter((p) => p.isAsiaQuarter).length >= ASIA_QUARTER_LIMIT) {
      return { ok: false, msg: `아시아 쿼터 선수는 최대 ${ASIA_QUARTER_LIMIT}명까지만 지명할 수 있습니다.` };
    }
    const chosen = d.pool.splice(idx, 1)[0];
    this._commitInauguralPick(this.userTeamId, chosen);
    return { ok: true, player: chosen };
  }

  skipInauguralDraftRounds(roundCount = 999) {
    if (this.phase !== 'INAUGURAL_DRAFT' || !this.inauguralDraft) return;
    const startRound = this.inauguralDraft.currentRound;
    const targetRound = startRound + roundCount;
    while (this.phase === 'INAUGURAL_DRAFT' && this.inauguralDraft && !this.inauguralDraft.completed) {
      if (this.inauguralDraft.currentRound >= targetRound && this._getInauguralTurnTeamId() === this.userTeamId) {
        break;
      }
      const tid = this._getInauguralTurnTeamId();
      const chosen = this._aiPickFromInauguralPool(tid);
      if (!chosen) break;
      this._commitInauguralPick(tid, chosen);
    }
  }

  getTeam(teamId) { return this.teams.find((t) => t.id === teamId) || null; }
  getPlayer(playerId) {
    const active = this.players.find((p) => p.id === playerId)
      || (this.foreignPool || []).find((p) => p.id === playerId)
      || (this.asiaQuarterPool || []).find((p) => p.id === playerId)
      || (this.undraftedPool || []).find((p) => p.id === playerId)
      || (this.overseasKoreans || []).find((p) => p.id === playerId)
      || (this.overseasForeigners || []).find((p) => p.id === playerId)
      || (this.inauguralDraft?.pool || []).find((p) => p.id === playerId);
    if (active) return active;

    // Lookup retired players in HOF or careerArchive so clicking ANY record or retired manager opens their FULL profile!
    const hofObj = (this.hof || []).find((h) => h.id === playerId);
    const archObj = (this.careerArchive || []).find((a) => a.id === playerId);
    if (hofObj || archObj) {
      const src = archObj || hofObj;
      const mergedHist = (archObj?.history && archObj.history.length > 0)
        ? archObj.history
        : (hofObj?.history || []);
      const primaryTeamId = hofObj?.primaryTeamId || archObj?.primaryTeamId || this.getBestPrimaryTeamId(src);
      const histPeak = mergedHist.filter((h) => !h.isOverseas).reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
      const peakOvr = Math.max(archObj?.peakOvr || 0, hofObj?.peakOvr || 0, histPeak, 65);
      const peakPot = archObj?.peakPotentialTier || archObj?.potentialTier || hofObj?.peakPotentialTier || (hofObj ? 'A' : 'B');
      const retYear = archObj?.retiredYear || hofObj?.retiredYear || null;
      const debYear = archObj?.draftYear || hofObj?.debutYear || (mergedHist[0]?.year || this.startYear);
      return {
        id: src.id,
        name: src.name,
        pos: src.pos,
        age: archObj?.age || (retYear && debYear ? (retYear - debYear + 19) : 38),
        hands: archObj?.hands || hofObj?.hands || '우투우타',
        heightCm: archObj?.heightCm || hofObj?.heightCm || null,
        weightKg: archObj?.weightKg || hofObj?.weightKg || null,
        isForeign: Boolean(archObj?.isForeign ?? hofObj?.isForeign),
        isAsiaQuarter: Boolean(archObj?.isAsiaQuarter ?? hofObj?.isAsiaQuarter),
        originCountry: archObj?.originCountry || hofObj?.originCountry || '한국',
        originLeague: archObj?.originLeague || null,
        leftForHigherLeague: archObj?.leftForHigherLeague || null,
        lastKboYear: archObj?.lastKboYear || retYear || null,
        ethnicity: archObj?.ethnicity || hofObj?.ethnicity || null,
        teamId: null,
        primaryTeamId,
        isRetiredProfile: true,
        retired: true,
        retiredYear: retYear,
        hofYear: hofObj?.hofYear || archObj?.hofYear || null,
        draftYear: debYear,
        entryPath: archObj?.entryPath || ((this.retiredNumbers || []).some((r) => r.playerId === src.id)
          ? `${debYear}년 데뷔 · ${retYear}년 은퇴 (영구결번)`
          : (hofObj ? `${debYear}년 데뷔 · ${retYear}년 은퇴 (명예의 전당)` : `${debYear}년 데뷔 · ${retYear || ''}년 은퇴`)),
        ratings: archObj?.ratings || { contact: 60, power: 60, mental: 75, eye: 60, speed: 55, baserunning: 55, throw: 60, arm: 60, fielding: 60, reflex: 60, matchup: 60, health: 70, velocity: 60, stuff: 60, control: 60, stamina: 60, fastball: 60, breaking: 60, pickoff: 60 },
        pitches: archObj?.pitches || [],
        potentialTier: peakPot,
        peakPotentialTier: peakPot,
        peakOvr,
        valueType: archObj?.valueType || 'LOYALTY',
        affection: null,
        salary: 0,
        contractYears: 0,
        serviceYears: archObj?.serviceYears || Math.max(1, mergedHist.length),
        oneClubYears: archObj?.oneClubYears ?? 0,
        rosterLevel: 2,
        stats: createEmptyStats(this.year, null),
        career: src.career || hofObj?.career || {},
        history: mergedHist,
        awards: archObj?.awards?.length ? archObj.awards : (hofObj?.awards || []),
        allStarYears: archObj?.allStarYears?.length ? archObj.allStarYears : (hofObj?.allStarYears?.length ? hofObj.allStarYears : new Array(hofObj?.allStarCount || 0).fill(0)),
        nationalTeamCaps: archObj?.nationalTeamCaps || [],
        milestones: archObj?.milestones || []
      };
    }
    return null;
  }
  getWorldPlayer(worldPlayerId) {
    return getWorldPlayerById(this, worldPlayerId);
  }

  trimTeamToRosterLimit(teamId, protectId = null) {
    if (!teamId) return 0;
    let trimmed = 0;
    while (this.getTeamPlayers(teamId).length > ROSTER_MAX_LIMIT) {
      const cands = this.getTeamPlayers(teamId)
        .filter((p) => p.id !== protectId && !p.isForeign && !p.isAsiaQuarter && !this.isPlayerCaptain?.(p.id, teamId))
        .sort((a, b) => (a.rosterLevel === 2 ? -1 : 1) - (b.rosterLevel === 2 ? -1 : 1) || calcOVR(a) - calcOVR(b));
      const cut = cands[0];
      if (!cut) break;
      cut.prevTeamId = teamId;
      cut.teamId = null;
      cut.releasedInSeason = true;
      cut.contractYears = 0;
      cut.contractDeal = null;
      cut.pendingExtension = null;
      cut.contractOption = null;
      trimmed += 1;
    }
    return trimmed;
  }

  getTeamPlayers(teamId) { return this.players.filter((p) => p.teamId === teamId); }
  getTeamManager(teamId) { return this.managers.find((m) => m.teamId === teamId) || null; }
  getManagerById(managerId) {
    if (!managerId) return null;
    return (this.managers || []).find((m) => m.id === managerId)
      || (this.retiredManagers || []).find((m) => m.id === managerId)
      || null;
  }
  getManagerHistory(managerId) {
    const m = this.getManagerById(managerId);
    if (!m) return [];
    const past = Array.isArray(m.history) ? [...m.history] : [];
    // 기존 세이브 호환: teamSeasonHistory에서 해당 감독 기록 보충
    if (past.length === 0 && this.teamSeasonHistory) {
      for (const [tid, list] of Object.entries(this.teamSeasonHistory)) {
        const tObj = this.getTeam(tid);
        for (const r of list || []) {
          if (r.managerId === m.id || (!r.managerId && r.managerName === m.name)) {
            if (!past.some((x) => x.year === r.year)) {
              past.push({
                year: r.year, teamId: tid, teamShort: tObj?.short || tid,
                rank: r.rank, w: r.w, l: r.l, d: r.d || 0, pct: r.pct || 0,
                regChamp: !!r.regChamp, ksChamp: !!r.ksChamp,
                resultLabel: r.ksChamp ? '우승' : r.regChamp ? '정규1위' : `${r.rank || '-'}위`,
                teamAvg: r.teamAvg || 0, teamEra: r.teamEra || 0, teamHr: r.teamHr || 0
              });
            }
          }
        }
      }
      past.sort((a, b) => b.year - a.year);
    }
    if (m.teamId && (this.currentDay > 0 || this.phase === 'POSTSEASON') && !past.some((x) => x.year === this.year)) {
      const st = this.getStandings().find((s) => s.id === m.teamId);
      const tObj = this.getTeam(m.teamId);
      if (st) {
        past.unshift({
          year: this.year, teamId: m.teamId, teamShort: tObj?.short || m.teamId,
          rank: st.rank, w: st.w, l: st.l, d: st.d || 0, pct: Number((st.pct || 0).toFixed(3)),
          regChamp: false, ksChamp: false, resultLabel: `${st.rank}위 (진행 중)`,
          isCurrent: true
        });
      }
    }
    return past;
  }
  getTeamPayroll(teamId) {
    const pSum = this.getTeamPlayers(teamId).reduce((s, p) => s + (p.salary || 0), 0);
    const mgr = this.getTeamManager(teamId);
    return pSum + (mgr ? mgr.salary : 0);
  }
  getTeamCapStatus(teamId) { return calculateTeamCapStatus(this, teamId); }
  getSalaryBenchmark() { return computeLeagueSalaryBenchmark(this); }
  getTeamDepthChart(teamId) { return buildManagerDepthChart(this.getTeamPlayers(teamId), this.getTeamManager(teamId)); }

  addNews(text, type = 'normal') {
    this.news.unshift({ year: this.year, day: this.currentDay || 0, phase: this.phase, text, type });
    if (this.news.length > 500) this.news.length = 500;
  }

  getStandings() {
    const sorted = [...this.teams].sort((a, b) => {
      const pctA = (a.w + a.l) > 0 ? a.w / (a.w + a.l) : 0.5;
      const pctB = (b.w + b.l) > 0 ? b.w / (b.w + b.l) : 0.5;
      if (Math.abs(pctB - pctA) > 0.00001) return pctB - pctA;
      return (b.rs - b.ra) - (a.rs - a.ra);
    });
    const leader = sorted[0];
    return sorted.map((t, idx) => {
      const games = t.w + t.l + t.d;
      const pct = (t.w + t.l) > 0 ? t.w / (t.w + t.l) : 0;
      const gb = idx === 0 ? 0 : ((leader.w - t.w) + (t.l - leader.l)) / 2;
      return { ...t, rank: idx + 1, games, pct, gb };
    });
  }

  getNextUserMatchup() {
    if (this.phase === 'REGULAR' && this.currentDay < this.schedule.length) {
      const dayObj = this.schedule[this.currentDay];
      const g = dayObj.games.find((x) => x.homeId === this.userTeamId || x.awayId === this.userTeamId);
      if (!g) return null;
      const hDepth = this.getTeamDepthChart(g.homeId);
      const aDepth = this.getTeamDepthChart(g.awayId);
      const hSP = hDepth.rotation[this.rotationIndex % Math.max(1, hDepth.rotation.length)];
      const aSP = aDepth.rotation[this.rotationIndex % Math.max(1, aDepth.rotation.length)];
      return {
        dateLabel: dayObj.dateLabel, dayNumber: dayObj.dayNumber,
        homeId: g.homeId, awayId: g.awayId,
        homeStarter: hSP?.name || '-', awayStarter: aSP?.name || '-'
      };
    }
    return null;
  }

  startRegularSeason() {
    this.phase = 'REGULAR';
    this.currentDay = 0;
    this.rotationIndex = 0;
    this.allStarDone = false;
    this.currentAllStarGame = null;
    this.lastDayGames = [];
    this.lastUserGame = null;
    this.lastPostseason = null;
    this.postseasonState = null;

    for (const t of this.teams) {
      t.w = 0; t.l = 0; t.d = 0; t.rs = 0; t.ra = 0; t.recent = []; t.streak = 0;
    }
    for (const p of this.players) {
      if (p.pendingExtension && p.pendingExtension.startYear <= this.year) {
        const ext = p.pendingExtension;
        p.salary = ext.annualSalary;
        p.contractYears = ext.years;
        p.preFAExtendedYear = ext.signedYear || (this.year - 1);
        p.contractDeal = {
          type: 'PRE_FA',
          signedYear: ext.signedYear || (this.year - 1),
          startYear: ext.startYear,
          totalYears: ext.years,
          annualSalary: ext.annualSalary,
          totalValue: ext.annualSalary * ext.years
        };
        p.pendingExtension = null;
      }
      p.stats = createEmptyStats(this.year, p.teamId);
      p.fatigue = 0; p.injuryDays = 0; p.injuryNote = '';
      p.lastStartDay = -10;
      if (p.teamId && !p.isForeign && !p.isAsiaQuarter) {
        this.recordContractHigh(p, p.salary, p.salary * Math.max(1, p.contractYears), { isNewDeal: false });
      }
    }
    this.schedule = generateSchedule(this.teams.map((t) => t.id), this.rng, this.seasonGames);
    // #17 시즌별 타고투저 / 투고타저 환경 미세 변동 (극단적이지 않게 적정 수준!)
    const envRoll = this.rng.next();
    if (envRoll < 0.22) {
      this.seasonRunEnv = Number(this.rng.float(1.03, 1.06).toFixed(3));
      this.seasonEnvLabel = '타고투저';
    } else if (envRoll < 0.44) {
      this.seasonRunEnv = Number(this.rng.float(0.94, 0.97).toFixed(3));
      this.seasonEnvLabel = '투고타저';
    } else {
      this.seasonRunEnv = Number(this.rng.float(0.985, 1.015).toFixed(3));
      this.seasonEnvLabel = '균형';
    }
    this.foreignRefreshUsed = 0;
    this.foreignSignCooldownDays = 0;
    this.asiaSignCooldownDays = 0;
    this.seasonMilestonesAnnounced = {};
    if (!this.foreignPool || this.foreignPool.length < 3) this.foreignPool = generateForeignScoutPool(this);
    if (!this.asiaQuarterPool || this.asiaQuarterPool.length < 3) this.asiaQuarterPool = generateAsiaQuarterPool(this);

    for (const t of this.teams) {
      buildManagerDepthChart(this.getTeamPlayers(t.id), this.getTeamManager(t.id));
      if (t.id !== this.userTeamId) this.getTeamCaptains(t.id);
    }
    this.incomingTradeOffers = [];

    const elapsed = this.year - this.startYear + 1;
    if (elapsed === 100 && !this.centuryMilestoneReached) {
      this.centuryMilestoneReached = true;
      this.addNews(`[백년 달성!] ${this.year}년, 리그 창설 100번째 시즌이 개막했습니다!`, 'gold');
    }
  }

  _buildAllStarDivisionSquad(divKey) {
    const div = ALL_STAR_DIVISIONS[divKey];
    const teamSet = new Set(div.teamIds);
    const pool = this.players.filter((p) => p.teamId && teamSet.has(p.teamId));
    const chosenIds = new Set();
    const best12 = [];
    const coaches = [];
    const rawPlayers = [];

    const fmtStat = (p) => {
      if (isPitcher(p.pos)) {
        const m = calcPitchingMetrics(p.stats, p);
        return `${p.stats.w}승${p.stats.l}패 ${p.stats.sv ? `${p.stats.sv}세 ` : p.stats.hld ? `${p.stats.hld}홀 ` : ''}ERA ${m.era.toFixed(2)}`;
      }
      const m = calcBattingMetrics(p.stats, p);
      return `${m.avg.toFixed(3)} ${p.stats.hr}HR ${p.stats.rbi}타점`;
    };

    const toSnap = (p, slotLabel, isBest12) => ({
      id: p.id,
      name: p.name,
      pos: p.pos,
      slotLabel,
      teamId: p.teamId,
      teamShort: this.getTeam(p.teamId)?.short || '',
      age: p.age,
      ovr: calcOVR(p),
      war: Number((p.stats?.war || 0).toFixed(1)),
      statLine: fmtStat(p),
      best12: isBest12,
      isForeign: Boolean(p.isForeign),
      isAsiaQuarter: Boolean(p.isAsiaQuarter),
      originCountry: p.originCountry || '한국',
      ethnicity: p.ethnicity || null
    });

    const rankScore = (p) => (p.stats?.war || 0) * 10 + calcOVR(p) * 0.12;
    const pickBest = (arr, scoreFn = rankScore) => {
      const avail = arr.filter((p) => !chosenIds.has(p.id)).sort((a, b) => scoreFn(b) - scoreFn(a));
      return avail[0] || null;
    };
    const addEntry = (p, slotLabel, isBest12) => {
      if (!p || chosenIds.has(p.id)) return false;
      chosenIds.add(p.id);
      rawPlayers.push(p);
      const snap = toSnap(p, slotLabel, isBest12);
      if (isBest12) best12.push(snap);
      else coaches.push(snap);
      return true;
    };

    // 베스트 12: 선발1, 중간1, 마무리1, 포수~우익수 8, 지명타자 1
    addEntry(pickBest(pool.filter((p) => p.pos === 'SP')), 'SP', true);
    addEntry(pickBest(pool.filter((p) => p.pos === 'RP'), (p) => (p.stats?.sv || 0) * 3 + (p.stats?.war || 0) * 8 + calcOVR(p) * 0.1), 'CP', true);
    addEntry(pickBest(pool.filter((p) => p.pos === 'RP'), (p) => (p.stats?.hld || 0) * 3 + (p.stats?.war || 0) * 8 + calcOVR(p) * 0.1), 'RP', true);
    for (const pos of ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']) {
      addEntry(pickBest(pool.filter((p) => p.pos === pos)), pos, true);
    }
    addEntry(pickBest(pool.filter((p) => !isPitcher(p.pos))), 'DH', true);

    // 감독 추천: 5개 구단 최소 1명 보장 후 투수 6명(SP3+RP3) + 야수 6명 보충
    const representedTeams = new Set(rawPlayers.map((p) => p.teamId));
    for (const tid of div.teamIds) {
      if (!representedTeams.has(tid)) {
        const rep = pickBest(pool.filter((p) => p.teamId === tid));
        if (rep) {
          addEntry(rep, rep.pos, false);
          representedTeams.add(tid);
        }
      }
    }
    let spCount = rawPlayers.filter((p) => p.pos === 'SP').length;
    let rpCount = rawPlayers.filter((p) => p.pos === 'RP').length;
    let batCount = rawPlayers.filter((p) => !isPitcher(p.pos)).length;

    while (spCount < 4) {
      const sp = pickBest(pool.filter((p) => p.pos === 'SP'));
      if (!sp) break;
      addEntry(sp, 'SP', false);
      spCount += 1;
    }
    while (rpCount < 5) {
      const rp = pickBest(pool.filter((p) => p.pos === 'RP'));
      if (!rp) break;
      addEntry(rp, 'RP', false);
      rpCount += 1;
    }
    // 백업 포수 1명 우선 확보
    if (rawPlayers.filter((p) => p.pos === 'C').length < 2) {
      const c2 = pickBest(pool.filter((p) => p.pos === 'C'));
      if (c2) { addEntry(c2, 'C', false); batCount += 1; }
    }
    while (batCount < 15) {
      const b = pickBest(pool.filter((p) => !isPitcher(p.pos)));
      if (!b) break;
      addEntry(b, b.pos, false);
      batCount += 1;
    }

    return { best12, coaches, players: rawPlayers };
  }

  getAllStarPreview() {
    return {
      year: this.year,
      isPreview: true,
      targetDay: Math.floor((this.seasonGames || 144) / 2),
      dream: this._buildAllStarDivisionSquad('DREAM'),
      nanum: this._buildAllStarDivisionSquad('NANUM')
    };
  }

  selectAllStars() {
    const dream = this._buildAllStarDivisionSquad('DREAM');
    const nanum = this._buildAllStarDivisionSquad('NANUM');
    const allChosen = [...dream.players, ...nanum.players];

    let myCount = 0;
    for (const p of allChosen) {
      p.allStarYears = p.allStarYears || [];
      if (!p.allStarYears.includes(this.year)) p.allStarYears.push(this.year);
      if (p.teamId === this.userTeamId) myCount += 1;
    }

    // 실제 드림 올스타 vs 나눔 올스타 경기 시뮬레이션 (정규시즌 스탯/체력 영향 없음)
    const dreamTeamInfo = { id: 'DREAM', short: '드림', fullName: '드림 올스타', parkHR: 1.03, color: ALL_STAR_DIVISIONS.DREAM.color };
    const nanumTeamInfo = { id: 'NANUM', short: '나눔', fullName: '나눔 올스타', parkHR: 1.03, color: ALL_STAR_DIVISIONS.NANUM.color };
    const cloneFresh = (list) => list.map((p) => ({ ...p, fatigue: 0, injuryDays: 0 }));

    const sim = simulateGame({
      homeTeam: nanumTeamInfo,
      awayTeam: dreamTeamInfo,
      homePlayers: cloneFresh(nanum.players),
      awayPlayers: cloneFresh(dream.players),
      homeManager: null,
      awayManager: null,
      runEnv: 1.04,
      rotationIndex: 0,
      rng: this.rng,
      isPostseason: true,
      recordStats: false,
      captureDetails: true,
      captureBoxscore: true
    });

    if (sim.isDraw) {
      if (this.rng.chance(0.5)) { sim.awayScore += 1; sim.winnerId = 'DREAM'; }
      else { sim.homeScore += 1; sim.winnerId = 'NANUM'; }
      sim.isDraw = false;
    }

    const winner = sim.winnerId === 'DREAM' ? 'DREAM' : 'NANUM';
    const winBats = winner === 'DREAM' ? (sim.awayBatters || []) : (sim.homeBatters || []);
    const winPits = winner === 'DREAM' ? (sim.awayPitchers || []) : (sim.homePitchers || []);
    let mvpCand = null;
    let mvpBestScore = -1e9;
    for (const b of winBats) {
      const sc = (b.hr || 0) * 4.5 + (b.rbi || 0) * 2.2 + (b.h || 0) * 1.6 + (b.r || 0) * 0.9 + (b.bb || 0) * 0.5;
      if (sc > mvpBestScore) {
        mvpBestScore = sc;
        const pObj = this.getPlayer(b.id);
        mvpCand = {
          id: b.id, name: b.name, pos: b.pos,
          teamId: pObj?.teamId || null,
          teamShort: pObj?.teamId ? (this.getTeam(pObj.teamId)?.short || '') : '',
          side: winner,
          line: `${b.ab || 0}타수 ${b.h || 0}안타${b.hr ? ` ${b.hr}홈런` : ''}${b.rbi ? ` ${b.rbi}타점` : ''}`
        };
      }
    }
    for (const pt of winPits) {
      const ipParts = String(pt.ip || '0.0').split('.');
      const outs = Number(ipParts[0] || 0) * 3 + Number(ipParts[1] || 0);
      const sc = outs * 0.75 + (pt.so || 0) * 1.4 - (pt.er || 0) * 3.0;
      if (sc > mvpBestScore) {
        mvpBestScore = sc;
        const pObj = this.getPlayer(pt.id);
        mvpCand = {
          id: pt.id, name: pt.name, pos: pObj?.pos || 'P',
          teamId: pObj?.teamId || null,
          teamShort: pObj?.teamId ? (this.getTeam(pObj.teamId)?.short || '') : '',
          side: winner,
          line: `${pt.ip || '0.0'}이닝 ${pt.so || 0}K ${pt.er || 0}자책`
        };
      }
    }
    if (mvpCand?.id) {
      const mvpPlayer = this.getPlayer(mvpCand.id);
      if (mvpPlayer) {
        const badge = `${this.year} 올스타전 MVP`;
        if (!mvpPlayer.awards.includes(badge)) mvpPlayer.awards.push(badge);
      }
    }

    const record = {
      year: this.year,
      dreamScore: sim.awayScore,
      nanumScore: sim.homeScore,
      dreamHits: sim.awayHits,
      nanumHits: sim.homeHits,
      dreamInnings: sim.awayInnings || [],
      nanumInnings: sim.homeInnings || [],
      winner,
      mvp: mvpCand,
      dreamBest12: dream.best12,
      dreamCoaches: dream.coaches,
      nanumBest12: nanum.best12,
      nanumCoaches: nanum.coaches,
      awayBatters: sim.awayBatters || [],
      homeBatters: sim.homeBatters || [],
      awayPitchers: sim.awayPitchers || [],
      homePitchers: sim.homePitchers || []
    };

    this.allStarHistory = this.allStarHistory || [];
    this.allStarHistory = this.allStarHistory.filter((x) => x.year !== this.year);
    this.allStarHistory.unshift(record);

    this.currentAllStarGame = {
      ...sim,
      isAllStarGame: true,
      dateLabel: `${this.year} KBO 올스타전`,
      awayId: 'DREAM',
      homeId: 'NANUM',
      awayTeamInfo: dreamTeamInfo,
      homeTeamInfo: nanumTeamInfo
    };

    this.allStarDone = true;
    const winName = winner === 'DREAM' ? '드림 올스타' : '나눔 올스타';
    this.addNews(
      `[올스타전] ${this.year} KBO 올스타전 드림 ${sim.awayScore} : ${sim.homeScore} 나눔 (${winName} 승리${mvpCand ? ` · 미스터 올스타 ${mvpCand.name}` : ''} · 우리 구단 ${myCount}명 발탁)`,
      'gold'
    );
  }

  simulateOneDay(captureUserDetails = true) {
    if (this.phase !== 'REGULAR') return null;
    if (this.currentDay >= this.schedule.length) {
      this.initPostseason();
      return null;
    }

    // Advance asynchronous MLB The Show style trade negotiations + foreign cooldown + 40-day scout refill + AI trades!
    processPendingTradesDaily(this);
    if (this.currentDay >= 15 && this.currentDay % 12 === 0) {
      processAIToAITrades(this);
    }
    if (this.currentDay >= 14 && this.currentDay % 17 === 0) {
      generateIncomingAITradeOffer(this);
    }
    if ((this.foreignSignCooldownDays || 0) > 0) {
      this.foreignSignCooldownDays = Math.max(0, this.foreignSignCooldownDays - 1);
    }
    if ((this.asiaSignCooldownDays || 0) > 0) {
      this.asiaSignCooldownDays = Math.max(0, this.asiaSignCooldownDays - 1);
    }
    // 40일마다 외국인/아시아쿼터 리스트 갱신 횟수 1회 충전 (최대 2/2)
    if (this.currentDay > 0 && this.currentDay % 40 === 0) {
      if ((this.foreignRefreshUsed || 0) > 0) {
        this.foreignRefreshUsed = Math.max(0, this.foreignRefreshUsed - 1);
        const rem = Math.max(0, 2 - this.foreignRefreshUsed);
        this.addNews(`[외국인 스카우트] 리스트 갱신 횟수가 1회 충전되었습니다. (잔여 ${rem}/2회)`, 'accent');
      }
    }

    // Mid-season All-Star selection
    if (!this.allStarDone && this.currentDay >= Math.floor(this.seasonGames / 2)) {
      this.selectAllStars();
    }

    for (const p of this.players) {
      if ((p.preFACooldownGames || 0) > 0) {
        p.preFACooldownGames = Math.max(0, p.preFACooldownGames - 1);
      }
      if (p.fatigue > 0) {
        const hlth = p.ratings?.health || 60;
        const recov = p.pos === 'SP'
          ? 16 + Math.max(-3, (hlth - 60) * 0.08)
          : isPitcher(p.pos)
            ? 20 + Math.max(-4, (hlth - 60) * 0.10)
            : (hlth >= 99 ? 14.5 : clamp(10.2 + (hlth - 45) * 0.085, 7.6, 14.0));
        p.fatigue = Math.max(0, p.fatigue - Math.max(6, recov));
      }
      if (p.injuryDays > 0) {
        p.injuryDays = Math.max(0, p.injuryDays - 1);
        if (p.injuryDays === 0) p.injuryNote = '';
      } else if (p.teamId && !isPitcher(p.pos) && (p.fatigue || 0) < 60) {
        // 현실 야구 감독 로테이션 휴식 (건강·포지션 수비부담·나이에 따라 차등 -> 144G 풀출장 ~47회/10년, 162G ~37회/10년)
        const hlth = p.ratings?.health || 60;
        const baseRest = hlth >= 99 ? 0.0018 : hlth >= 90 ? 0.0045 : hlth >= 80 ? 0.0095 : hlth >= 70 ? 0.018 : 0.028;
        const posMult = { C: 2.5, SS: 1.30, CF: 1.22, '2B': 1.12, '3B': 0.98, RF: 0.88, LF: 0.88, '1B': 0.72 }[p.pos] || 1.0;
        const ageMult = p.age >= 36 ? 2.0 : p.age >= 32 ? 1.32 : p.age <= 24 ? 0.88 : 1.0;
        if (this.rng.chance(clamp(baseRest * posMult * ageMult, 0.001, 0.14))) {
          p.fatigue = Math.max(p.fatigue || 0, 66);
        }
      }
    }

    const dayObj = this.schedule[this.currentDay];
    const results = [];
    let userGameDetail = null;

    for (const g of dayObj.games) {
      const isUserGame = g.homeId === this.userTeamId || g.awayId === this.userTeamId;
      const homeTeam = this.getTeam(g.homeId);
      const awayTeam = this.getTeam(g.awayId);
      const res = simulateGame({
        homeTeam, awayTeam,
        homePlayers: this.getTeamPlayers(g.homeId),
        awayPlayers: this.getTeamPlayers(g.awayId),
        homeManager: this.getTeamManager(g.homeId),
        awayManager: this.getTeamManager(g.awayId),
        homeCaptainEffect: this.getTeamCaptainEffect(g.homeId),
        awayCaptainEffect: this.getTeamCaptainEffect(g.awayId),
        runEnv: this.seasonRunEnv || 1.0,
        rotationIndex: this.rotationIndex,
        rng: this.rng,
        isPostseason: false,
        recordStats: true,
        captureDetails: captureUserDetails && isUserGame,
        captureBoxscore: true
      });

      // Record historic No-Hitters & Cycles!
      for (const nh of res.noHitters || []) {
        const entry = { year: this.year, dateLabel: dayObj.dateLabel, ...nh };
        this.noHitters.unshift(entry);
        const label = nh.isPerfect ? '퍼펙트 게임' : '노히트노런';
        const p = this.getPlayer(nh.playerId);
        if (p) p.awards.push(`${this.year} ${label}`);
        this.addNews(`[역사적 대기록] ${this.getTeam(nh.teamId)?.short} ${nh.name}, ${this.getTeam(nh.oppId)?.short}전 ${label} 달성! (${nh.so}K)`, 'gold');
      }
      for (const cy of res.cycles || []) {
        const entry = { year: this.year, dateLabel: dayObj.dateLabel, ...cy };
        this.cycles.unshift(entry);
        const p = this.getPlayer(cy.playerId);
        if (p) p.awards.push(`${this.year} 사이클링 히트`);
        this.addNews(`[대기록] ${this.getTeam(cy.teamId)?.short} ${cy.name}, ${this.getTeam(cy.oppId)?.short}전 사이클링 히트 달성!`, 'gold');
      }

      g.played = true; g.homeScore = res.homeScore; g.awayScore = res.awayScore;
      const fullRes = { ...res, dateLabel: dayObj.dateLabel, dayNumber: dayObj.dayNumber };
      if (isUserGame) userGameDetail = fullRes;

      results.push({
        homeId: fullRes.homeId, awayId: fullRes.awayId,
        homeScore: fullRes.homeScore, awayScore: fullRes.awayScore,
        homeHits: fullRes.homeHits, awayHits: fullRes.awayHits,
        homeInnings: fullRes.homeInnings, awayInnings: fullRes.awayInnings,
        winnerId: fullRes.winnerId, isDraw: fullRes.isDraw,
        homeStarter: fullRes.homeStarter, awayStarter: fullRes.awayStarter,
        homers: fullRes.homers, dateLabel: fullRes.dateLabel,
        homeBatters: fullRes.homeBatters, awayBatters: fullRes.awayBatters,
        homePitchers: fullRes.homePitchers, awayPitchers: fullRes.awayPitchers
      });

      homeTeam.rs += res.homeScore; homeTeam.ra += res.awayScore;
      awayTeam.rs += res.awayScore; awayTeam.ra += res.homeScore;
      const hm = this.getTeamManager(g.homeId);
      const am = this.getTeamManager(g.awayId);

      const recordTeamOutcome = (team, mgr, outcome) => {
        if (outcome === 'W') {
          team.w += 1; if (mgr) mgr.careerW += 1;
          team.streak = team.streak > 0 ? team.streak + 1 : 1;
          if (team.id === this.userTeamId) this.gm.careerW += 1;
        } else if (outcome === 'L') {
          team.l += 1; if (mgr) mgr.careerL += 1;
          team.streak = team.streak < 0 ? team.streak - 1 : -1;
          if (team.id === this.userTeamId) this.gm.careerL += 1;
        } else {
          team.d += 1; if (mgr) mgr.careerD += 1;
          team.streak = 0;
          if (team.id === this.userTeamId) this.gm.careerD += 1;
        }
        team.recent.push(outcome);
        if (team.recent.length > 10) team.recent.shift();
      };

      if (res.isDraw) { recordTeamOutcome(homeTeam, hm, 'D'); recordTeamOutcome(awayTeam, am, 'D'); }
      else if (res.winnerId === homeTeam.id) { recordTeamOutcome(homeTeam, hm, 'W'); recordTeamOutcome(awayTeam, am, 'L'); }
      else { recordTeamOutcome(homeTeam, hm, 'L'); recordTeamOutcome(awayTeam, am, 'W'); }

      this._recordGameMiscRecords(res, dayObj, homeTeam, awayTeam);
    }

    this.lastDayGames = results;
    if (userGameDetail) this.lastUserGame = userGameDetail;
    this.currentDay += 1;
    this.rotationIndex += 1;

    this._checkDailyNewsMilestones();

    if (this.currentDay >= this.schedule.length) {
      this.initPostseason();
    }
    return userGameDetail || results[0];
  }

  _recordGameMiscRecords(res, dayObj, homeTeam, awayTeam) {
    this.miscRecords = this.miscRecords || {};
    this.liveStreaks = this.liveStreaks || { batters: {}, pitchers: {}, teams: {} };
    if (!this.liveStreaks.batters) this.liveStreaks.batters = {};
    if (!this.liveStreaks.pitchers) this.liveStreaks.pitchers = {};
    if (!this.liveStreaks.teams) this.liveStreaks.teams = {};

    const yr = this.year;
    const dl = dayObj?.dateLabel || '';
    const updMax = (key, val, payload) => {
      if (!(val > 0)) return;
      const cur = this.miscRecords[key];
      if (!cur || val > cur.val) {
        this.miscRecords[key] = { val, year: yr, dateLabel: dl, ...payload };
      }
    };

    // 팀 한경기 최다 득점 / 최다 실점
    updMax('teamGameMaxR', res.homeScore, { teamId: homeTeam.id, teamShort: homeTeam.short, detail: `vs ${awayTeam.short}` });
    updMax('teamGameMaxR', res.awayScore, { teamId: awayTeam.id, teamShort: awayTeam.short, detail: `vs ${homeTeam.short}` });
    updMax('teamGameMaxRA', res.awayScore, { teamId: homeTeam.id, teamShort: homeTeam.short, detail: `vs ${awayTeam.short}` });
    updMax('teamGameMaxRA', res.homeScore, { teamId: awayTeam.id, teamShort: awayTeam.short, detail: `vs ${homeTeam.short}` });

    // 팀 최다 연승 / 연패 (시즌 간 연속 유지)
    const updTeamStreak = (team, outcome) => {
      let ts = this.liveStreaks.teams[team.id];
      if (!ts) { ts = { win: 0, lose: 0 }; this.liveStreaks.teams[team.id] = ts; }
      if (outcome === 'W') {
        ts.win += 1; ts.lose = 0;
        updMax('teamMaxWinStreak', ts.win, { teamId: team.id, teamShort: team.short, detail: '' });
      } else if (outcome === 'L') {
        ts.lose += 1; ts.win = 0;
        updMax('teamMaxLoseStreak', ts.lose, { teamId: team.id, teamShort: team.short, detail: '' });
      } else {
        ts.win = 0; ts.lose = 0;
      }
    };
    if (res.isDraw) { updTeamStreak(homeTeam, 'D'); updTeamStreak(awayTeam, 'D'); }
    else if (res.winnerId === homeTeam.id) { updTeamStreak(homeTeam, 'W'); updTeamStreak(awayTeam, 'L'); }
    else { updTeamStreak(homeTeam, 'L'); updTeamStreak(awayTeam, 'W'); }

    const ev = res.gameRecordEvents;
    if (!ev) return;

    const playedBatSet = new Set(ev.playedBatterIds || []);
    // 연속 경기 출장: 양 팀 타자 중 출전자는 +1, 미출전자는 0 리셋
    for (const tid of [homeTeam.id, awayTeam.id]) {
      const tShort = this.getTeam(tid)?.short || '';
      for (const p of this.getTeamPlayers(tid)) {
        if (isPitcher(p.pos)) continue;
        let bs = this.liveStreaks.batters[p.id];
        if (playedBatSet.has(p.id)) {
          if (!bs) { bs = { g: 0, onBase: 0, hit: 0, hr: 0, paOnBase: 0, paHit: 0, paHr: 0 }; this.liveStreaks.batters[p.id] = bs; }
          bs.g += 1;
          updMax('streakGames', bs.g, { playerId: p.id, name: p.name, pos: p.pos, teamId: tid, teamShort: tShort, detail: '' });
        } else if (bs && bs.g > 0) {
          bs.g = 0;
        }
      }
    }

    // 타자 한경기 최다 타점 + 연속 경기 출루/안타/홈런 + 연타석 출루/안타/홈런
    for (const b of ev.batters || []) {
      const tShort = this.getTeam(b.teamId)?.short || '';
      const oppShort = this.getTeam(b.oppId)?.short || '';
      const meta = { playerId: b.id, name: b.name, pos: b.pos, teamId: b.teamId, teamShort: tShort, detail: '' };
      if (b.rbi > 0) {
        updMax('singleGameRbi', b.rbi, { ...meta, detail: `vs ${oppShort}` });
      }
      let bs = this.liveStreaks.batters[b.id];
      if (!bs) { bs = { g: 1, onBase: 0, hit: 0, hr: 0, paOnBase: 0, paHit: 0, paHr: 0 }; this.liveStreaks.batters[b.id] = bs; }
      if (b.paSeq && b.paSeq.length > 0) {
        bs.onBase = b.hadOnBase ? (bs.onBase + 1) : 0;
        bs.hit = b.hadHit ? (bs.hit + 1) : 0;
        bs.hr = b.hadHr ? (bs.hr + 1) : 0;
        if (bs.onBase > 0) updMax('streakOnBase', bs.onBase, meta);
        if (bs.hit > 0) updMax('streakHit', bs.hit, meta);
        if (bs.hr > 0) updMax('streakHr', bs.hr, meta);
        for (const pa of b.paSeq) {
          bs.paOnBase = pa.isOnBase ? (bs.paOnBase + 1) : 0;
          bs.paHit = pa.isHit ? (bs.paHit + 1) : 0;
          bs.paHr = pa.isHr ? (bs.paHr + 1) : 0;
          if (bs.paOnBase > 0) updMax('streakPaOnBase', bs.paOnBase, meta);
          if (bs.paHit > 0) updMax('streakPaHit', bs.paHit, meta);
          if (bs.paHr > 0) updMax('streakPaHr', bs.paHr, meta);
        }
      }
    }

    // 투수 한경기 최다 탈삼진 + 연속 경기 선발승 + 연속 타자 탈삼진 + 연속 이닝 무실점 + 연속 세이브 성공
    for (const pt of ev.pitchers || []) {
      const tShort = this.getTeam(pt.teamId)?.short || '';
      const oppShort = this.getTeam(pt.oppId)?.short || '';
      const meta = { playerId: pt.id, name: pt.name, pos: pt.pos, teamId: pt.teamId, teamShort: tShort, detail: '' };
      if (pt.so > 0) {
        updMax('singleGameSo', pt.so, { ...meta, detail: `vs ${oppShort}` });
      }
      let ps = this.liveStreaks.pitchers[pt.id];
      if (!ps) { ps = { spWin: 0, k: 0, scorelessOuts: 0, save: 0 }; this.liveStreaks.pitchers[pt.id] = ps; }
      if (pt.isStarter) {
        ps.spWin = pt.decision === '승' ? (ps.spWin + 1) : 0;
        if (ps.spWin > 0) updMax('streakSpWin', ps.spWin, meta);
      }
      for (const isK of pt.kSeq || []) {
        ps.k = isK ? (ps.k + 1) : 0;
        if (ps.k > 0) updMax('streakK', ps.k, meta);
      }
      for (const oe of pt.outEvents || []) {
        if (oe.raDelta > 0) ps.scorelessOuts = 0;
        if (oe.outsDelta > 0) {
          ps.scorelessOuts += oe.outsDelta;
          updMax('streakScorelessIp', ps.scorelessOuts, meta);
        }
      }
      if (pt.decision === '세') {
        ps.save += 1;
        updMax('streakSave', ps.save, meta);
      } else if (pt.blownSave) {
        ps.save = 0;
      }
    }
  }

  _syncSeasonTeamMiscRecordsFromHistory() {
    this.miscRecords = this.miscRecords || {};
    const hist = this.teamSeasonHistory || {};
    const updMax = (key, val, teamId, row, detail = '') => {
      if (!(val > 0)) return;
      const cur = this.miscRecords[key];
      if (!cur || val > cur.val) {
        this.miscRecords[key] = {
          val, teamId, teamShort: this.getTeam(teamId)?.short || teamId,
          year: row.year, dateLabel: '', detail
        };
      }
    };
    const updMin = (key, val, teamId, row, detail = '') => {
      if (!(val > 0)) return;
      const cur = this.miscRecords[key];
      if (!cur || val < cur.val) {
        this.miscRecords[key] = {
          val, teamId, teamShort: this.getTeam(teamId)?.short || teamId,
          year: row.year, dateLabel: '', detail
        };
      }
    };
    for (const [tid, rows] of Object.entries(hist)) {
      for (const r of rows || []) {
        if (!r || !r.year) continue;
        const wl = `${r.w || 0}승 ${r.l || 0}패`;
        updMax('teamSeasonMaxW', Number(r.w || 0), tid, r, wl);
        updMax('teamSeasonMaxL', Number(r.l || 0), tid, r, wl);
        updMax('teamSeasonMaxAvg', Number(r.teamAvg || 0), tid, r, '');
        updMin('teamSeasonMinEra', Number(r.teamEra || 0), tid, r, '');
        updMax('teamSeasonMaxHr', Number(r.teamHr || 0), tid, r, '');
        updMin('teamSeasonMinAvg', Number(r.teamAvg || 0), tid, r, '');
        updMax('teamSeasonMaxEra', Number(r.teamEra || 0), tid, r, '');
        updMax('teamSeasonMaxErr', Number(r.teamErr || 0), tid, r, '');
      }
    }
  }

  _checkDailyNewsMilestones() {
    this.seasonMilestonesAnnounced = this.seasonMilestonesAnnounced || {};
    const ann = this.seasonMilestonesAnnounced;
    const active = this.players.filter((p) => p.teamId);

    const checkOnce = (key, msg, type = 'gold') => {
      if (ann[key]) return;
      ann[key] = true;
      this.addNews(msg, type);
    };

    for (const p of active) {
      const tShort = this.getTeam(p.teamId)?.short || '';
      const st = p.stats;
      if (!isPitcher(p.pos)) {
        if (st.hr >= 30) checkOnce(`hr30_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 30홈런 달성!`);
        if (st.rbi >= 100) checkOnce(`rbi100_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 100타점 달성!`);
        if (st.r >= 100) checkOnce(`r100_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 100득점 달성!`);
        if (st.sb >= 30) checkOnce(`sb30_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 30도루 달성!`);
        if (st.h >= 200) checkOnce(`h200_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 200안타 돌파!`);
      } else {
        if (st.w >= 15) checkOnce(`w15_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 15승 달성!`);
        if (st.pso >= 200) checkOnce(`so200_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 200탈삼진 돌파!`);
        if (st.sv >= 30) checkOnce(`sv30_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 30세이브 달성!`);
        if (st.hld >= 30) checkOnce(`hld30_${p.id}`, `[시즌 대기록] ${tShort} ${p.name}, 시즌 30홀드 달성!`);
      }
    }

    // 40경기 이상 진행 시 20경기 간격으로 부문별 선두 알림!
    if (this.currentDay >= 40 && this.currentDay % 20 === 0) {
      const bats = active.filter((p) => !isPitcher(p.pos));
      const pits = active.filter((p) => isPitcher(p.pos));
      const topHr = [...bats].sort((a, b) => b.stats.hr - a.stats.hr)[0];
      const topH = [...bats].sort((a, b) => b.stats.h - a.stats.h)[0];
      const topW = [...pits].sort((a, b) => b.stats.w - a.stats.w)[0];
      const topSo = [...pits].sort((a, b) => b.stats.pso - a.stats.pso)[0];
      if (topHr) this.addNews(`[부문 선두 · ${this.currentDay}G] 홈런 ${this.getTeam(topHr.teamId)?.short} ${topHr.name}(${topHr.stats.hr}개) · 안타 ${this.getTeam(topH?.teamId)?.short} ${topH?.name}(${topH?.stats.h}개) 선두!`, 'accent');
      if (topW) this.addNews(`[부문 선두 · ${this.currentDay}G] 다승 ${this.getTeam(topW.teamId)?.short} ${topW.name}(${topW.stats.w}승) · 탈삼진 ${this.getTeam(topSo?.teamId)?.short} ${topSo?.name}(${topSo?.stats.pso}K) 선두!`, 'accent');
    }

    // #1 & #2 시즌 후반부 해외 진출 선수(포스팅/FA/드래프트 직행 유망주) KBO 복귀 의사 예고 소식!
    const returnCheckDay = Math.max(20, Math.round((this.seasonGames || 144) * 0.78));
    if (this.currentDay >= returnCheckDay && !ann.overseasReturnCheck) {
      ann.overseasReturnCheck = true;
      for (const ok of this.overseasKoreans || []) {
        const okOvr = calcOVR(ok);
        // 1) 포스팅/FA 해외 진출 선수 -> 이번 오프시즌 KBO 복귀 예정 예고
        if (ok.postedFromKboYear && !ok.plannedReturnYear) {
          const yrsOut = this.year - ok.postedFromKboYear;
          if (yrsOut >= 2 && (okOvr < 74 || ok.age >= 31) && this.rng.chance(okOvr < 70 || ok.age >= 33 ? 0.42 : 0.25)) {
            ok.plannedReturnYear = this.year;
            const via = ok.leftVia || 'POSTING';
            const origTid = ok.originKboTeamId || ok.prevTeamId || null;
            const origShort = origTid ? (this.getTeam(origTid)?.short || '원소속팀') : '원소속팀';
            if (via === 'POSTING' && origTid) {
              this.addNews(
                `[해외파 복귀 예정] ${ok.originLeague}에서 뛰고 있는 ${ok.name}(${ok.pos}, ${ok.age}세)이 이번 오프시즌 원소속팀(${origShort})으로 KBO 복귀할 예정입니다!`,
                'gold'
              );
            } else {
              this.addNews(
                `[해외파 복귀 예정] ${ok.originLeague}에서 뛰고 있는 ${ok.name}(${ok.pos}, ${ok.age}세)이 이번 오프시즌 KBO FA 시장으로 복귀할 예정입니다! (전 구단 계약 가능)`,
                'gold'
              );
            }
          }
        }
        // 2) 신인 드래프트 해외 직행 유망주 -> 복귀 결정 시 3년 뒤 신인 드래프트 참가 예정!
        if (ok.isAmateurDefector && !ok.pendingUTurn) {
          const yrsAbroad = ok.defectedYear ? (this.year - ok.defectedYear) : Math.max(0, ok.age - 18);
          if (yrsAbroad >= 1 && (okOvr < 70 || ok.age >= 25) && ok.age <= 32) {
            const prob = okOvr < 64 ? 0.35 : okOvr < 70 ? 0.22 : 0.16;
            if (this.rng.chance(prob)) {
              ok.pendingUTurn = true;
              ok.returnDeclaredYear = this.year;
              ok.eligibleDraftYear = this.year + 3;
              const reasonTxt = okOvr < 64 ? '해외 방출·부진으로' : ok.age >= 26 ? '해외 생활을 정리하고' : '성적 부진으로';
              this.addNews(
                `[해외 유턴 결정] ${ok.originLeague}에 직행했던 ${ok.name}(${ok.pos}, ${ok.age}세)이 ${reasonTxt} KBO 복귀를 결정했습니다. 3년 유예 후 ${ok.eligibleDraftYear}년 신인 드래프트 참가 예정!`,
                'accent'
              );
            }
          }
        }
      }
    }
  }

  simulateDaysInstant(count) {
    for (let i = 0; i < count; i++) {
      if (this.phase !== 'REGULAR') break;
      const isLast = i === count - 1 || this.currentDay === this.schedule.length - 1;
      this.simulateOneDay(isLast);
    }
  }

  initPostseason() {
    this.phase = 'POSTSEASON';
    const standings = this.getStandings();
    const top5 = standings.slice(0, 5);
    for (const s of top5) {
      const t = this.getTeam(s.id);
      if (t) t.playoffApps += 1;
    }

    this.postseasonState = {
      top5Ids: top5.map((t) => t.id),
      stage: 'WC',
      wc: { label: '와일드카드 결정전', highId: top5[3].id, lowId: top5[4].id, highW: 1, lowW: 0, winsNeeded: 2, winnerId: null, loserId: null, games: [] },
      semi: null, po: null, ks: null, lastGame: null,
      championId: null, runnerUpId: null, psMvp: null, ksMvp: null
    };
    this.postseasonRecentGames = [];
    this.addNews(`[가을야구 개막] ${this.year} 포스트시즌 진출 5개 구단 확정! (1위 ${top5[0].short} 한국시리즈 직행)`, 'gold');
  }

  stepPostseasonGame(captureDetails = true) {
    const ps = this.postseasonState;
    if (!ps || ps.stage === 'DONE') return null;

    const serKey = ps.stage.toLowerCase();
    const ser = ps[serKey];
    if (!ser) return null;

    const gameNum = ser.games.length + 1;
    const highHome = ser.games.length % 2 === 0;
    const hId = highHome ? ser.highId : ser.lowId;
    const aId = highHome ? ser.lowId : ser.highId;

    for (const p of [...this.getTeamPlayers(hId), ...this.getTeamPlayers(aId)]) {
      p.fatigue = Math.max(0, (p.fatigue || 0) - 35);
    }

    const res = simulateGame({
      homeTeam: this.getTeam(hId), awayTeam: this.getTeam(aId),
      homePlayers: this.getTeamPlayers(hId), awayPlayers: this.getTeamPlayers(aId),
      homeManager: this.getTeamManager(hId), awayManager: this.getTeamManager(aId),
      homeCaptainEffect: this.getTeamCaptainEffect(hId), awayCaptainEffect: this.getTeamCaptainEffect(aId),
      runEnv: this.seasonRunEnv || 1.0,
      rotationIndex: ser.games.length, rng: this.rng,
      isPostseason: true, recordStats: false, captureDetails
    });

    if (res.isDraw) {
      if (this.rng.chance(0.5)) { res.homeScore += 1; res.winnerId = hId; }
      else { res.awayScore += 1; res.winnerId = aId; }
      res.isDraw = false;
    }

    if (res.winnerId === ser.highId) ser.highW += 1;
    else ser.lowW += 1;

    const gameObj = { ...res, dateLabel: `${ser.label} ${gameNum}차전`, isPostseasonGame: true };
    ser.games.push({ gameNum, homeId: res.homeId, awayId: res.awayId, homeScore: res.homeScore, awayScore: res.awayScore, winnerId: res.winnerId });
    ps.lastGame = gameObj;
    this.lastUserGame = gameObj;
    // #8 최근경기 카테고리에 포스트시즌 경기도 표시 (박스스코어 클릭 가능!)
    this.postseasonRecentGames = this.postseasonRecentGames || [];
    this.postseasonRecentGames.unshift(gameObj);
    if (this.postseasonRecentGames.length > 25) this.postseasonRecentGames.length = 25;
    this.lastDayGames = [...this.postseasonRecentGames];

    if (ser.highW >= ser.winsNeeded || ser.lowW >= ser.winsNeeded) {
      ser.winnerId = ser.highW >= ser.winsNeeded ? ser.highId : ser.lowId;
      ser.loserId = ser.highW >= ser.winsNeeded ? ser.lowId : ser.highId;

      if (ps.stage === 'WC') {
        ps.stage = 'SEMI';
        ps.semi = { label: '준플레이오프', highId: ps.top5Ids[2], lowId: ser.winnerId, highW: 0, lowW: 0, winsNeeded: 3, winnerId: null, loserId: null, games: [] };
      } else if (ps.stage === 'SEMI') {
        ps.stage = 'PO';
        ps.po = { label: '플레이오프', highId: ps.top5Ids[1], lowId: ser.winnerId, highW: 0, lowW: 0, winsNeeded: 3, winnerId: null, loserId: null, games: [] };
      } else if (ps.stage === 'PO') {
        // Postseason MVP (PO/WC/Semi standout)
        const poPlayers = this.getTeamPlayers(ser.winnerId).sort((a, b) => (b.stats.war || 0) - (a.stats.war || 0));
        const psMvp = poPlayers[this.rng.int(0, Math.min(2, poPlayers.length - 1))] || poPlayers[0];
        if (psMvp) {
          psMvp.awards.push(`${this.year} 포스트시즌 MVP`);
          ps.psMvp = { id: psMvp.id, name: psMvp.name, pos: psMvp.pos, teamId: ser.winnerId };
        }
        ps.stage = 'KS';
        ps.ks = { label: '한국시리즈', highId: ps.top5Ids[0], lowId: ser.winnerId, highW: 0, lowW: 0, winsNeeded: 4, winnerId: null, loserId: null, games: [] };
      } else if (ps.stage === 'KS') {
        ps.stage = 'DONE';
        ps.championId = ser.winnerId;
        ps.runnerUpId = ser.loserId;
        const champTeam = this.getTeam(ser.winnerId);
        champTeam.championships += 1;
        const champMgr = this.getTeamManager(ser.winnerId);
        if (champMgr) champMgr.championships += 1;

        const champPlayers = this.getTeamPlayers(ser.winnerId).sort((a, b) => (b.stats.war || 0) - (a.stats.war || 0));
        const ksMvp = champPlayers[this.rng.int(0, Math.min(2, champPlayers.length - 1))] || champPlayers[0];
        if (ksMvp) ksMvp.awards.push(`${this.year} 한국시리즈 MVP`);
        ps.ksMvp = ksMvp ? { id: ksMvp.id, name: ksMvp.name, pos: ksMvp.pos, teamId: ser.winnerId } : null;

        this.lastPostseason = {
          regularFirstId: ps.top5Ids[0], wc: ps.wc, semi: ps.semi, po: ps.po, ks: ps.ks,
          championId: ps.championId, runnerUpId: ps.runnerUpId, psMvp: ps.psMvp, ksMvp: ps.ksMvp
        };
        this.addNews(
          `[한국시리즈 우승] ${champTeam.fullName}, ${this.getTeam(ser.loserId).fullName}을 꺾고 ${this.year}년 우승! (KS MVP: ${ksMvp?.name || '-'})`,
          'gold'
        );
      }
    }
    return gameObj;
  }

  finishPostseasonInstant() {
    while (this.phase === 'POSTSEASON' && this.postseasonState && this.postseasonState.stage !== 'DONE') {
      this.stepPostseasonGame(true);
    }
  }

  beginOffseason() {
    if (this.phase === 'POSTSEASON' && this.postseasonState?.stage !== 'DONE') {
      this.finishPostseasonInstant();
    }
    this.phase = 'OFFSEASON';
    this.offseasonStep = 0;
    // 시즌 종료 후 미결 트레이드 제안/역제안 일괄 정리 (선수 은퇴·FA·이적 시 유령 제안 방지)
    this.pendingTrades = [];
    this.incomingTradeOffers = [];

    const awards = buildAwardNominees(this);
    // If automatic awards mode, commit right away; if manualAwards ON, let user pick in AWARDS step!
    if (!this.settings?.manualAwards) {
      commitAwardsToPlayers(this, awards);
    }

    this.offseason = {
      awards,
      archivedDone: false,
      retired: [],
      hofInductees: [],
      nationalTeam: null,
      gmReview: null,
      faPool: [],
      foreignPool: this.foreignPool,
      secondDraft: null,
      draft: null,
      springReport: []
    };

    if (!this.settings?.manualAwards) {
      this._finalizeAwardsAndArchive();
    }
  }

  _finalizeAwardsAndArchive() {
    if (this.offseason.archivedDone) return;
    commitAwardsToPlayers(this, this.offseason.awards);

    const prevRecords = JSON.parse(JSON.stringify(this.records || { season: {}, career: {} }));
    const standings = this.getStandings();
    const userSt = standings.find((s) => s.id === this.userTeamId);
    const aw = this.offseason.awards;

    // Snapshot all 10 teams' season lineups/rotations, club season stats & 12 leader cards BEFORE archiving!
    const teamLineups = this._buildAllTeamsLineupSnapshot();
    const leaderCards = this._buildLeaderCardsSnapshot(aw);
    // #18 시즌 각 부문 타이틀홀더를 선수 기록(awards)에 자동 등재!
    const titleMap = {
      '타율 1위': '타격왕',
      '홈런 1위': '홈런왕',
      '타점 1위': '타점왕',
      '최다안타': '최다안타왕',
      '도루 1위': '도루왕',
      '다승 1위': '다승왕',
      '평균자책': '평균자책점왕',
      '탈삼진': '탈삼진왕',
      '세이브': '세이브왕'
    };
    for (const lc of leaderCards || []) {
      const titleName = titleMap[lc?.label];
      if (!lc?.id || !titleName) continue;
      const tp = this.getPlayer(lc.id);
      if (tp) {
        const badge = `${this.year} ${titleName}`;
        if (!tp.awards.includes(badge)) tp.awards.push(badge);
      }
    }
    const hldLeader = this.players
      .filter((p) => p.teamId && isPitcher(p.pos) && (p.stats.hld || 0) > 0)
      .sort((a, b) => (b.stats.hld || 0) - (a.stats.hld || 0))[0];
    if (hldLeader) {
      const hBadge = `${this.year} 홀드왕`;
      if (!hldLeader.awards.includes(hBadge)) hldLeader.awards.push(hBadge);
    }
    const posAwardsSnap = (aw.positionAwards || []).map((pa) => ({
      key: pa.key, pos: pa.pos, fieldSlot: pa.fieldSlot || null, shortLabel: pa.shortLabel || null,
      category: pa.category, type: pa.type,
      selected: pa.selected || null
    }));
    const champId = this.lastPostseason?.championId || standings[0].id;
    const champMgr = this.getTeamManager(champId);
    const regFirstId = standings[0].id;

    // 직전 시즌 정규시즌 최종 순위 스냅샷 보존 (신인 드래프트 역순 & FA 순위 타이브레이커용)
    this.prevSeasonStandingsOrder = standings.map((t) => t.id);

    // Record per-club historical season stats + manager career history (#7)!
    this.teamSeasonHistory = this.teamSeasonHistory || {};
    const runnerUpId = this.lastPostseason?.runnerUpId || null;
    const top5Set = new Set(this.lastPostseason?.top5Ids || standings.slice(0, 5).map((s) => s.id));
    for (const st of standings) {
      if (!this.teamSeasonHistory[st.id]) this.teamSeasonHistory[st.id] = [];
      const clubRow = this._buildClubSeasonRow(st.id, st, st.id === regFirstId, st.id === champId);
      this.teamSeasonHistory[st.id].unshift(clubRow);

      const mgr = this.getTeamManager(st.id);
      if (mgr) {
        mgr.history = mgr.history || [];
        const tObj = this.getTeam(st.id);
        const resultLabel = st.id === champId ? '한국시리즈 우승'
          : st.id === runnerUpId ? '한국시리즈 준우승'
          : st.id === regFirstId ? '정규 1위'
          : top5Set.has(st.id) ? `가을야구 (${st.rank}위)`
          : `정규 ${st.rank}위`;
        if (!mgr.history.some((h) => h.year === this.year)) {
          mgr.history.unshift({
            year: this.year,
            teamId: st.id,
            teamShort: tObj?.short || st.id,
            rank: st.rank,
            w: st.w, l: st.l, d: st.d || 0,
            pct: Number((st.pct || 0).toFixed(3)),
            regChamp: st.id === regFirstId,
            ksChamp: st.id === champId,
            resultLabel,
            teamAvg: clubRow.teamAvg,
            teamEra: clubRow.teamEra,
            teamHr: clubRow.teamHr
          });
        }
      }
    }

    const ret = archiveSeasonAndRetirements(this);
    this.offseason.retired = ret.retiredThisYear;
    this.offseason.hofInductees = ret.hofInductees;
    this.offseason.archivedDone = true;
    this._syncSeasonTeamMiscRecordsFromHistory();
    // 은퇴 선수는 진행 중 스트릭 캐시에서 정리
    if (this.liveStreaks) {
      const activeIds = new Set((this.players || []).map((p) => p.id));
      for (const id of Object.keys(this.liveStreaks.batters || {})) {
        if (!activeIds.has(id)) delete this.liveStreaks.batters[id];
      }
      for (const id of Object.keys(this.liveStreaks.pitchers || {})) {
        if (!activeIds.has(id)) delete this.liveStreaks.pitchers[id];
      }
    }

    // Announce All-Time TOP 10 single-season achievements once league has 3+ seasons!
    if ((this.leagueHistory?.length || 0) >= 2) {
      const checks = [
        { role: 'B', key: 'h', lbl: '단일시즌 최다안타' },
        { role: 'B', key: 'hr', lbl: '단일시즌 최다홈런' },
        { role: 'B', key: 'rbi', lbl: '단일시즌 최다타점' },
        { role: 'P', key: 'pso', lbl: '단일시즌 최다탈삼진' },
        { role: 'P', key: 'w', lbl: '단일시즌 최다승' }
      ];
      for (const c of checks) {
        const top10 = this.getTop100Records({ mode: 'season', role: c.role, sortKey: c.key }).slice(0, 10);
        const curEntryIdx = top10.findIndex((r) => r.year === this.year);
        if (curEntryIdx >= 0) {
          const r = top10[curEntryIdx];
          this.addNews(`[역대 TOP 10] ${r.teamShort} ${r.name}, ${c.lbl} 역대 ${curEntryIdx + 1}위 달성! (${r[c.key]})`, 'gold');
        }
      }
    }

    // Award ONLY genuine final All-Time League #1 Records (once per record per season, never intermediate loop passers!)
    if ((this.leagueHistory?.length || 0) >= 2) {
      const recordLabels = {
        season: {
          avg: '단일시즌 최고 타율 신기록',
          h: '단일시즌 최다 안타 신기록',
          hr: '단일시즌 최다 홈런 신기록',
          rbi: '단일시즌 최다 타점 신기록',
          sb: '단일시즌 최다 도루 신기록',
          ops: '단일시즌 최고 OPS 신기록',
          batWar: '단일시즌 타자 최고 WAR 신기록',
          w: '단일시즌 최다승 신기록',
          era: '단일시즌 최저 ERA 신기록',
          pso: '단일시즌 최다 탈삼진 신기록',
          sv: '단일시즌 최다 세이브 신기록',
          hld: '단일시즌 최다 홀드 신기록',
          pitWar: '단일시즌 투수 최고 WAR 신기록'
        },
        career: {
          h: '역대 통산 안타 1위 신기록',
          hr: '역대 통산 홈런 1위 신기록',
          rbi: '역대 통산 타점 1위 신기록',
          sb: '역대 통산 도루 1위 신기록',
          batWar: '역대 타자 통산 WAR 1위 신기록',
          w: '역대 통산 다승 1위 신기록',
          pso: '역대 통산 탈삼진 1위 신기록',
          sv: '역대 통산 세이브 1위 신기록',
          hld: '역대 통산 홀드 1위 신기록',
          pitWar: '역대 투수 통산 WAR 1위 신기록'
        }
      };
      for (const bucket of ['season', 'career']) {
        for (const [key, label] of Object.entries(recordLabels[bucket])) {
          const oldRec = prevRecords?.[bucket]?.[key];
          const newRec = this.records?.[bucket]?.[key];
          if (!oldRec || !newRec || newRec.year !== this.year) continue;
          if (bucket === 'career' && oldRec.playerId === newRec.playerId) continue;
          if (oldRec.val === newRec.val) continue;
          const holder = this.getPlayer(newRec.playerId);
          if (holder) {
            const badge = `${this.year} ${label}`;
            if (!holder.milestones.includes(badge)) holder.milestones.push(badge);
          }
          this.addNews(`[역대 1위 신기록] ${newRec.teamShort} ${newRec.name}, ${label} 경신!`, 'gold');
        }
      }
    }

    this.leagueHistory.unshift({
      year: this.year,
      awardStyle: aw.awardStyle || this.awardStyle || 'KBO',
      championId: this.lastPostseason?.championId || standings[0].id,
      championManagerId: champMgr?.id || null,
      championManagerName: champMgr?.name || '-',
      runnerUpId: this.lastPostseason?.runnerUpId || standings[1].id,
      regularFirstId: standings[0].id,
      mvp: aw.selected.mvp,
      roy: aw.selected.roy,
      mip: aw.selected.mip || null,
      comeback: aw.selected.comeback,
      managerAward: aw.selected.manager,
      loveGG: aw.selected.loveGG || null,
      fairPlay: aw.selected.fairPlay || null,
      choiDongWon: aw.selected.choiDongWon || null,
      jangHyoJo: aw.selected.jangHyoJo || null,
      reliever: aw.selected.reliever || null,
      platinum: aw.selected.platinum || null,
      psMvp: aw.psMvp,
      ksMvp: aw.ksMvp,
      titles: aw.titles,
      positionAwards: posAwardsSnap,
      leaderCards,
      teamLineups,
      standings: standings.map((s) => ({
        id: s.id, short: s.short, rank: s.rank,
        w: s.w, l: s.l, d: s.d, pct: Number(s.pct.toFixed(3)), gb: Number(s.gb.toFixed(1))
      })),
      userTeamId: this.userTeamId,
      userRank: userSt?.rank || 10,
      userRecord: userSt ? `${userSt.w}승 ${userSt.l}패 ${userSt.d}무` : '-'
    });

    // 역대 리더보드·시상·명전·TOP 100·국대 등 어디에도 기록되지 않은 은퇴 선수 데이터만 깔끔히 삭제!
    this.pruneUnrecordedRetiredArchive();
  }

  _buildClubSeasonRow(teamId, st, regChamp = false, ksChamp = false) {
    const players = this.getTeamPlayers(teamId);
    const mgr = this.getTeamManager(teamId);
    let ab = 0, h = 0, d2 = 0, d3 = 0, hr = 0, r = 0, sb = 0, bb = 0, hbp = 0, sf = 0, err = 0;
    let outs = 0, er = 0, pso = 0, sv = 0, payroll = 0;
    for (const p of players) {
      payroll += (p.salary || 0);
      const s = p.stats || {};
      if (!isPitcher(p.pos)) {
        ab += s.ab || 0; h += s.h || 0; d2 += s.d2 || 0; d3 += s.d3 || 0; hr += s.hr || 0;
        r += s.r || 0; sb += s.sb || 0; bb += s.bb || 0; hbp += s.hbp || 0; sf += s.sf || 0; err += s.err || 0;
      } else {
        outs += s.outs || 0; er += s.er || 0; pso += s.pso || 0; sv += s.sv || 0;
      }
    }
    const teamAvg = ab > 0 ? Number((h / ab).toFixed(3)) : 0;
    const obp = (ab + bb + hbp + sf) > 0 ? (h + bb + hbp) / (ab + bb + hbp + sf) : 0;
    const slg = ab > 0 ? (h + d2 + d3 * 2 + hr * 3) / ab : 0;
    const teamOps = Number((obp + slg).toFixed(3));
    const teamEra = outs > 0 ? Number(((er * 27) / outs).toFixed(2)) : 0;
    return {
      year: this.year,
      managerId: mgr?.id || null,
      managerName: mgr?.name || '-',
      rank: st?.rank || '-',
      w: st?.w || 0, l: st?.l || 0, d: st?.d || 0,
      pct: Number((st?.pct || 0).toFixed(3)),
      regChamp, ksChamp,
      teamAvg, teamR: r, teamHr: hr, teamSb: sb, teamOps, teamErr: err,
      teamEra, teamSo: pso, teamSv: sv, teamPayroll: payroll
    };
  }

  getClubHistory(teamId) {
    const past = this.teamSeasonHistory?.[teamId] || [];
    const hasCur = past.some((x) => x.year === this.year);
    if (!hasCur && (this.currentDay > 0 || this.phase === 'POSTSEASON')) {
      const st = this.getStandings().find((s) => s.id === teamId);
      return [this._buildClubSeasonRow(teamId, st, false, false), ...past];
    }
    return past;
  }

  _buildAllTeamsLineupSnapshot() {
    const out = {};
    for (const t of this.teams) {
      const depth = this.getTeamDepthChart(t.id);
      const batters = depth.lineup.map((s) => {
        const p = s.player;
        const m = calcBattingMetrics(p.stats, p);
        return {
          id: p.id, name: p.name, pos: s.fieldPos, age: p.age,
          line: `${m.avg.toFixed(3)} ${p.stats.hr}HR ${p.stats.rbi}타점`,
          war: Number((p.stats.war || 0).toFixed(1))
        };
      });
      const rotation = depth.rotation.slice(0, 5).map((p) => {
        const m = calcPitchingMetrics(p.stats, p);
        return {
          id: p.id, name: p.name, pos: 'SP', age: p.age,
          line: `${p.stats.w}승${p.stats.l}패 ${m.era.toFixed(2)}`,
          war: Number((p.stats.war || 0).toFixed(1))
        };
      });
      const closerP = depth.closer || depth.bullpen[0] || null;
      const bullpen = depth.bullpen.filter((p) => !closerP || p.id !== closerP.id).slice(0, 7).map((p) => {
        const m = calcPitchingMetrics(p.stats, p);
        return {
          id: p.id, name: p.name, pos: 'RP', age: p.age,
          line: `${p.stats.hld}홀 ${m.era.toFixed(2)}`,
          war: Number((p.stats.war || 0).toFixed(1))
        };
      });
      const closer = closerP ? {
        id: closerP.id, name: closerP.name, pos: 'CP', age: closerP.age,
        line: `${closerP.stats.sv}세 ${calcPitchingMetrics(closerP.stats, closerP).era.toFixed(2)}`,
        war: Number((closerP.stats.war || 0).toFixed(1))
      } : null;
      out[t.id] = { batters, rotation, bullpen, closer };
    }
    return out;
  }

  _buildLeaderCardsSnapshot(awardsObj = null) {
    const active = this.players.filter((p) => p.teamId);
    const bats = active.filter((p) => !isPitcher(p.pos));
    const pits = active.filter((p) => isPitcher(p.pos));
    // #4 실제 경기를 뛴 선수만 부문별 리더 후보로 인정 (0경기 상태에서는 미출전 선수 표시 금지!)
    const playedBats = bats.filter((p) => (p.stats.g || 0) > 0 || (p.stats.pa || 0) > 0);
    const playedPits = pits.filter((p) => (p.stats.pg || 0) > 0 || (p.stats.outs || 0) > 0);
    const playedAll = [...playedBats, ...playedPits];

    const minPA = Math.max(10, Math.floor((this.currentDay || 1) * 2.2));
    const minOuts = Math.max(9, Math.floor((this.currentDay || 1) * 2.2));
    const qBats = playedBats.filter((p) => p.stats.pa >= minPA);
    const qPits = playedPits.filter((p) => p.stats.outs >= minOuts);

    const toRunner = (p, valStr) => ({
      id: p.id, name: p.name, pos: p.pos,
      isForeign: !!p.isForeign, isAsiaQuarter: !!p.isAsiaQuarter,
      teamId: p.teamId, teamShort: this.getTeam(p.teamId)?.short || '',
      val: valStr
    });
    const card = (label, list, fmtMain, fmtRunner, subFn) => {
      const p = list[0] || null;
      if (!p) return { label, id: null, name: '-', pos: '', age: 0, teamId: null, teamShort: '', mainVal: '-', subVal: '', runnersUp: [] };
      return {
        label, id: p.id, name: p.name, pos: p.pos, age: p.age,
        teamId: p.teamId, teamShort: this.getTeam(p.teamId)?.short || '',
        mainVal: fmtMain(p),
        subVal: subFn(p),
        runnersUp: list.slice(1, 5).map((r) => toRunner(r, fmtRunner(r)))
      };
    };

    const top5By = (arr, fn) => [...arr].sort((a, b) => fn(b) - fn(a)).slice(0, 5);
    const top5Pos = (arr, fn) => [...arr].filter((p) => fn(p) > 0).sort((a, b) => fn(b) - fn(a)).slice(0, 5);

    const avgPool = qBats.length ? qBats : playedBats.filter((p) => (p.stats.ab || 0) > 0);
    const avgTop = top5By(avgPool, (p) => calcBattingMetrics(p.stats, p).avg);
    const hTop = top5Pos(playedBats, (p) => p.stats.h || 0);
    const hrTop = top5Pos(playedBats, (p) => p.stats.hr || 0);
    const rbiTop = top5Pos(playedBats, (p) => p.stats.rbi || 0);
    const rTop = top5Pos(playedBats, (p) => p.stats.r || 0);
    const sbTop = top5Pos(playedBats, (p) => p.stats.sb || 0);
    const wTop = top5Pos(playedPits, (p) => p.stats.w || 0);
    const eraTop = [...(qPits.length ? qPits : playedPits)].filter((p) => p.stats.outs > 0).sort((a, b) => calcPitchingMetrics(a.stats, a).era - calcPitchingMetrics(b.stats, b).era).slice(0, 5);
    const soTop = top5Pos(playedPits, (p) => p.stats.pso || 0);
    const svTop = top5Pos(playedPits, (p) => p.stats.sv || 0);
    const hldTop = top5Pos(playedPits, (p) => p.stats.hld || 0);
    const warTop = playedAll.length ? top5By(playedAll, (p) => p.stats.war || 0) : [];

    const batLine = (p) => p ? `${calcBattingMetrics(p.stats, p).avg.toFixed(3)} · ${p.stats.hr}HR` : '';
    const pitLine = (p) => p ? `${p.stats.w}승${p.stats.l}패 · ${calcPitchingMetrics(p.stats, p).era.toFixed(2)}` : '';

    return [
      card('타율 1위', avgTop, (p) => calcBattingMetrics(p.stats, p).avg.toFixed(3), (p) => calcBattingMetrics(p.stats, p).avg.toFixed(3), (p) => `${p.stats.h}안타 ${p.stats.hr}HR`),
      card('최다안타', hTop, (p) => `${p.stats.h}안타`, (p) => `${p.stats.h}`, batLine),
      card('홈런 1위', hrTop, (p) => `${p.stats.hr}홈런`, (p) => `${p.stats.hr}`, batLine),
      card('타점 1위', rbiTop, (p) => `${p.stats.rbi}타점`, (p) => `${p.stats.rbi}`, batLine),
      card('득점 1위', rTop, (p) => `${p.stats.r}득점`, (p) => `${p.stats.r}`, batLine),
      card('도루 1위', sbTop, (p) => `${p.stats.sb}도루`, (p) => `${p.stats.sb}`, batLine),
      card('다승 1위', wTop, (p) => `${p.stats.w}승`, (p) => `${p.stats.w}승`, pitLine),
      card('평균자책', eraTop, (p) => calcPitchingMetrics(p.stats, p).era.toFixed(2), (p) => calcPitchingMetrics(p.stats, p).era.toFixed(2), pitLine),
      card('탈삼진', soTop, (p) => `${p.stats.pso}K`, (p) => `${p.stats.pso}K`, pitLine),
      card('세이브', svTop, (p) => `${p.stats.sv}세이브`, (p) => `${p.stats.sv}세`, pitLine),
      card('홀드', hldTop, (p) => `${p.stats.hld}홀드`, (p) => `${p.stats.hld}홀`, pitLine),
      card('최고 WAR', warTop, (p) => `WAR ${(p.stats.war || 0).toFixed(1)}`, (p) => `${(p.stats.war || 0).toFixed(1)}`, (p) => (isPitcher(p.pos) ? pitLine(p) : batLine(p)))
    ];
  }

  getSeasonLeaderboardSnapshot(targetYear = null) {
    const yr = Number(targetYear || this.year);
    if (yr === this.year && !this.offseason?.archivedDone) {
      const standings = this.getStandings();
      const active = this.players.filter((p) => p.teamId);
      const bats = active.filter((p) => !isPitcher(p.pos) && ((p.stats.g || 0) > 0 || (p.stats.pa || 0) > 0));
      const pits = active.filter((p) => isPitcher(p.pos) && ((p.stats.pg || 0) > 0 || (p.stats.outs || 0) > 0));
      const fieldWinners = {};
      const topBy = (arr, fn) => [...arr].sort((a, b) => fn(b) - fn(a))[0] || null;
      const toSlot = (p) => {
        if (!p) return null;
        let statLine = '';
        if (isPitcher(p.pos)) {
          const m = calcPitchingMetrics(p.stats, p);
          statLine = `${m.era.toFixed(2)} ${p.stats.w || 0}승`;
        } else {
          const m = calcBattingMetrics(p.stats, p);
          const avgStr = m.avg >= 1 ? '1.000' : m.avg.toFixed(3).replace(/^0/, '');
          statLine = `${avgStr} ${p.stats.hr || 0}HR`;
        }
        return { id: p.id, name: p.name, teamId: p.teamId, teamShort: this.getTeam(p.teamId)?.short || '', pos: p.pos, statLine };
      };
      fieldWinners.P = toSlot(topBy(pits, (p) => p.stats.war || 0));
      for (const pos of ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']) {
        fieldWinners[pos] = toSlot(topBy(bats.filter((p) => p.pos === pos), (p) => p.stats.war || 0));
      }
      return {
        year: this.year,
        isLive: true,
        championId: this.postseasonState?.stage === 'DONE' ? this.postseasonState.championId : null,
        runnerUpId: this.postseasonState?.stage === 'DONE' ? this.postseasonState.runnerUpId : null,
        standings,
        teamLineups: this._buildAllTeamsLineupSnapshot(),
        fieldWinners,
        leaderCards: this._buildLeaderCardsSnapshot(this.offseason?.awards || null)
      };
    }

    const hist = this.leagueHistory.find((h) => h.year === yr) || this.leagueHistory[0];
    if (!hist) return this.getSeasonLeaderboardSnapshot(this.year);
    const fieldWinners = {};
    for (const pa of hist.positionAwards || []) {
      const w = pa.selected;
      if (!w) continue;
      if ((pa.category === 'GG' || pa.key?.startsWith('gg_') || pa.key?.startsWith('mlb_gg_'))) {
        const slotPos = pa.fieldSlot
          || (pa.key?.endsWith('OF1') ? 'LF' : pa.key?.endsWith('OF2') ? 'CF' : pa.key?.endsWith('OF3') ? 'RF' : null)
          || ((pa.pos === 'SP' || pa.pos === 'P') ? 'P' : pa.pos);
        if (slotPos && !fieldWinners[slotPos]) {
          fieldWinners[slotPos] = { id: w.id, name: w.name, teamId: w.teamId, teamShort: this.getTeam(w.teamId)?.short || '', pos: w.pos };
        }
      }
    }
    let leaderCards = hist.leaderCards || [];
    const needRebuildRunners = leaderCards.some((c) => c.label === 'MVP' || c.label === '신인왕' || !Array.isArray(c.runnersUp));
    if (needRebuildRunners) {
      const byLbl = new Map(leaderCards.map((c) => [c.label, c]));
      const yrRowsBat = [];
      const yrRowsPit = [];
      const seenIds = new Set();
      for (const pool of [this.players || [], this.careerArchive || [], this.hof || []]) {
        for (const p of pool) {
          if (!p?.id || seenIds.has(p.id)) continue;
          seenIds.add(p.id);
          const row = (p.history || []).find((h) => h.year === hist.year && !h.isOverseas);
          if (!row) continue;
          const item = { p, row, teamId: row.teamId || p.teamId || null, teamShort: row.teamShort || this.getTeam(row.teamId)?.short || '' };
          if (isPitcher(p.pos)) yrRowsPit.push(item);
          else yrRowsBat.push(item);
        }
      }
      const yrRowsAll = [...yrRowsBat, ...yrRowsPit];
      const regPA = Math.floor((this.seasonGames || 144) * 3.1);
      const regOuts = (this.seasonGames || 144) * 3;
      const qBatRows = yrRowsBat.filter((x) => (x.row.pa || 0) >= regPA);
      const qPitRows = yrRowsPit.filter((x) => (x.row.outs || 0) >= regOuts);
      const mkBackfill = (label, arr, sortFn, fmtMain, fmtRun, subFn) => {
        const sorted = [...arr].sort(sortFn).slice(0, 5);
        const existing = byLbl.get(label);
        if (sorted.length === 0) {
          return existing ? { ...existing, runnersUp: existing.runnersUp || [] } : { label, id: null, name: '-', pos: '', age: 0, teamId: null, teamShort: '', mainVal: '-', subVal: '', runnersUp: [] };
        }
        const top = sorted[0];
        const base = (existing && existing.id) ? existing : {
          label, id: top.p.id, name: top.p.name, pos: top.p.pos, age: top.row.age || top.p.age || 26,
          teamId: top.teamId, teamShort: top.teamShort, mainVal: fmtMain(top), subVal: subFn(top)
        };
        const runners = sorted.filter((x) => x.p.id !== base.id).slice(0, 4).map((x) => ({
          id: x.p.id, name: x.p.name, pos: x.p.pos, isForeign: !!x.p.isForeign, isAsiaQuarter: !!x.p.isAsiaQuarter,
          teamId: x.teamId, teamShort: x.teamShort, val: fmtRun(x)
        }));
        return { ...base, runnersUp: Array.isArray(existing?.runnersUp) && existing.runnersUp.length ? existing.runnersUp : runners };
      };
      const bSub = (x) => `${Number(x.row.avg || 0).toFixed(3)} · ${x.row.hr || 0}HR`;
      const pSub = (x) => `${x.row.w || 0}승${x.row.l || 0}패 · ${Number(x.row.era || 0).toFixed(2)}`;
      leaderCards = [
        mkBackfill('타율 1위', qBatRows.length ? qBatRows : yrRowsBat.filter((x) => (x.row.ab || 0) > 0), (a, b) => (b.row.avg || 0) - (a.row.avg || 0), (x) => Number(x.row.avg || 0).toFixed(3), (x) => Number(x.row.avg || 0).toFixed(3), (x) => `${x.row.h || 0}안타 ${x.row.hr || 0}HR`),
        mkBackfill('최다안타', yrRowsBat.filter((x) => (x.row.h || 0) > 0), (a, b) => (b.row.h || 0) - (a.row.h || 0), (x) => `${x.row.h}안타`, (x) => `${x.row.h}`, bSub),
        mkBackfill('홈런 1위', yrRowsBat.filter((x) => (x.row.hr || 0) > 0), (a, b) => (b.row.hr || 0) - (a.row.hr || 0), (x) => `${x.row.hr}홈런`, (x) => `${x.row.hr}`, bSub),
        mkBackfill('타점 1위', yrRowsBat.filter((x) => (x.row.rbi || 0) > 0), (a, b) => (b.row.rbi || 0) - (a.row.rbi || 0), (x) => `${x.row.rbi}타점`, (x) => `${x.row.rbi}`, bSub),
        mkBackfill('득점 1위', yrRowsBat.filter((x) => (x.row.r || 0) > 0), (a, b) => (b.row.r || 0) - (a.row.r || 0), (x) => `${x.row.r}득점`, (x) => `${x.row.r}`, bSub),
        mkBackfill('도루 1위', yrRowsBat.filter((x) => (x.row.sb || 0) > 0), (a, b) => (b.row.sb || 0) - (a.row.sb || 0), (x) => `${x.row.sb}도루`, (x) => `${x.row.sb}`, bSub),
        mkBackfill('다승 1위', yrRowsPit.filter((x) => (x.row.w || 0) > 0), (a, b) => (b.row.w || 0) - (a.row.w || 0), (x) => `${x.row.w}승`, (x) => `${x.row.w}승`, pSub),
        mkBackfill('평균자책', (qPitRows.length ? qPitRows : yrRowsPit).filter((x) => (x.row.outs || 0) > 0), (a, b) => (a.row.era ?? 99) - (b.row.era ?? 99), (x) => Number(x.row.era || 0).toFixed(2), (x) => Number(x.row.era || 0).toFixed(2), pSub),
        mkBackfill('탈삼진', yrRowsPit.filter((x) => (x.row.pso || 0) > 0), (a, b) => (b.row.pso || 0) - (a.row.pso || 0), (x) => `${x.row.pso}K`, (x) => `${x.row.pso}K`, pSub),
        mkBackfill('세이브', yrRowsPit.filter((x) => (x.row.sv || 0) > 0), (a, b) => (b.row.sv || 0) - (a.row.sv || 0), (x) => `${x.row.sv}세이브`, (x) => `${x.row.sv}세`, pSub),
        mkBackfill('홀드', yrRowsPit.filter((x) => (x.row.hld || 0) > 0), (a, b) => (b.row.hld || 0) - (a.row.hld || 0), (x) => `${x.row.hld}홀드`, (x) => `${x.row.hld}홀`, pSub),
        mkBackfill('최고 WAR', yrRowsAll, (a, b) => (b.row.war || 0) - (a.row.war || 0), (x) => `WAR ${Number(x.row.war || 0).toFixed(1)}`, (x) => `${Number(x.row.war || 0).toFixed(1)}`, (x) => (isPitcher(x.p.pos) ? pSub(x) : bSub(x)))
      ];
    }
    return {
      year: hist.year,
      isLive: false,
      championId: hist.championId,
      runnerUpId: hist.runnerUpId,
      standings: hist.standings || [],
      teamLineups: hist.teamLineups || {},
      fieldWinners,
      leaderCards
    };
  }

  getSeasonAwardsSnapshot(targetYear = null) {
    const availYears = [];
    const liveAw = this.offseason?.awards;
    const hasLiveAw = !!(liveAw && !this.offseason?.archivedDone && (liveAw.committed || liveAw.selected?.mvp));
    if (hasLiveAw) availYears.push(this.year);
    for (const h of this.leagueHistory || []) {
      if (h?.year && !availYears.includes(h.year)) availYears.push(h.year);
    }
    if (availYears.length === 0) return null;

    const reqYr = targetYear ? Number(targetYear) : null;
    const yr = (reqYr && availYears.includes(reqYr)) ? reqYr : availYears[0];

    const normalizePosAwards = (list) => (list || []).map((pa) => ({
      ...pa,
      fieldSlot: pa.fieldSlot
        || (pa.key?.endsWith('OF1') ? 'LF' : pa.key?.endsWith('OF2') ? 'CF' : pa.key?.endsWith('OF3') ? 'RF' : null)
        || ((pa.pos === 'SP' || pa.pos === 'P') ? 'P' : pa.pos),
      shortLabel: pa.shortLabel
        || (pa.key?.endsWith('OF1') ? '외야수 1' : pa.key?.endsWith('OF2') ? '외야수 2' : pa.key?.endsWith('OF3') ? '외야수 3' : null)
    }));

    if (hasLiveAw && yr === this.year) {
      const sel = liveAw.selected || {};
      return {
        year: this.year,
        availYears,
        awardStyle: liveAw.awardStyle || this.awardStyle || 'KBO',
        mvp: sel.mvp || null,
        roy: sel.roy || null,
        mip: sel.mip || null,
        comeback: sel.comeback || null,
        managerAward: sel.manager || null,
        loveGG: sel.loveGG || null,
        fairPlay: sel.fairPlay || null,
        choiDongWon: sel.choiDongWon || null,
        jangHyoJo: sel.jangHyoJo || null,
        reliever: sel.reliever || null,
        platinum: sel.platinum || null,
        psMvp: liveAw.psMvp || null,
        ksMvp: liveAw.ksMvp || null,
        titles: liveAw.titles || null,
        positionAwards: normalizePosAwards(liveAw.positionAwards)
      };
    }

    const hist = (this.leagueHistory || []).find((h) => h.year === yr);
    if (!hist) return null;

    // 기존 세이브 호환: leagueHistory에 별도 필드가 없던 이전 시즌은 선수 수상 이력에서 자동 복원
    const findAwardWinnerFromArchive = (label) => {
      const badge = `${yr} ${label}`;
      const pools = [this.players || [], this.careerArchive || [], this.hof || []];
      for (const pool of pools) {
        for (const p of pool) {
          if (Array.isArray(p?.awards) && p.awards.includes(badge)) {
            const seasonRow = (p.history || []).find((h) => h.year === yr && !h.isOverseas);
            return {
              id: p.id,
              name: p.name,
              pos: p.pos,
              teamId: seasonRow?.teamId || p.primaryTeamId || p.teamId || null,
              metric: ''
            };
          }
        }
      }
      return null;
    };

    const mip = hist.mip !== undefined ? hist.mip : (findAwardWinnerFromArchive('올해의 기량발전상') || findAwardWinnerFromArchive('기량발전상'));
    const loveGG = hist.loveGG !== undefined ? hist.loveGG : findAwardWinnerFromArchive('사랑의 골든글러브');
    const fairPlay = hist.fairPlay !== undefined ? hist.fairPlay : findAwardWinnerFromArchive('페어플레이상');
    const choiDongWon = hist.choiDongWon !== undefined ? hist.choiDongWon : findAwardWinnerFromArchive('최동원상');
    const jangHyoJo = hist.jangHyoJo !== undefined ? hist.jangHyoJo : findAwardWinnerFromArchive('장효조상');
    const reliever = hist.reliever !== undefined ? hist.reliever : findAwardWinnerFromArchive('올해의 구원투수상');
    const platinum = hist.platinum !== undefined ? hist.platinum : findAwardWinnerFromArchive('플래티넘 글러브');

    const posList = normalizePosAwards(hist.positionAwards);
    const inferredStyle = hist.awardStyle
      || (posList.some((pa) => pa.key?.startsWith('mlb_')) || choiDongWon || jangHyoJo || reliever || platinum ? 'MLB' : 'KBO');

    return {
      year: hist.year,
      availYears,
      awardStyle: inferredStyle,
      mvp: hist.mvp || null,
      roy: hist.roy || null,
      mip,
      comeback: hist.comeback || null,
      managerAward: hist.managerAward || null,
      loveGG,
      fairPlay,
      choiDongWon,
      jangHyoJo,
      reliever,
      platinum,
      psMvp: hist.psMvp || null,
      ksMvp: hist.ksMvp || null,
      titles: hist.titles || null,
      positionAwards: posList
    };
  }

  getRequiredAwardKeys() {
    const aw = this.offseason?.awards;
    if (!aw) return [];
    const base = ['mvp', 'roy'];
    if (aw.awardStyle === 'MLB') base.push('jangHyoJo', 'choiDongWon', 'reliever');
    if (aw.allowMip) base.push('mip');
    if (aw.allowComeback) base.push('comeback');
    base.push('manager', 'loveGG', 'fairPlay');
    if (aw.awardStyle === 'MLB') base.push('platinum');
    return base;
  }

  getAwardCompletionStatus() {
    const aw = this.offseason?.awards;
    if (!aw) return { done: 0, total: 0, complete: true };
    const reqKeys = this.getRequiredAwardKeys();
    let done = 0;
    let total = reqKeys.length + (aw.positionAwards?.length || 0);
    for (const k of reqKeys) if (aw.selected?.[k]) done += 1;
    for (const pa of aw.positionAwards || []) if (pa.selected) done += 1;
    return { done, total, complete: done >= total };
  }

  assignAwardByPlayer(targetType, targetKey, playerId) {
    const aw = this.offseason?.awards;
    if (!aw || aw.committed) return { ok: false, msg: '이미 시상식이 확정되었습니다.' };
    if (targetType === 'major' && targetKey === 'manager') {
      const m = this.managers.find((x) => x.id === playerId);
      if (!m) return { ok: false, msg: '감독을 찾을 수 없습니다.' };
      const st = this.getStandings().find((s) => s.id === m.teamId);
      aw.selected.manager = { id: m.id, name: `${m.name} (${st?.short || ''})`, teamId: m.teamId, pos: 'MGR', metric: st ? `${st.rank}위 · ${st.w}승 ${st.l}패` : '' };
      return { ok: true, msg: `올해의 감독상에 ${m.name} 감독을 선정했습니다.` };
    }
    const p = this.getPlayer(playerId);
    if (!p) return { ok: false, msg: '선수를 찾을 수 없습니다.' };
    let metric = isPitcher(p.pos)
      ? `ERA ${calcPitchingMetrics(p.stats, p).era.toFixed(2)} · WAR ${(p.stats.war || 0).toFixed(1)}`
      : `OPS ${calcBattingMetrics(p.stats, p).ops.toFixed(3)} · WAR ${(p.stats.war || 0).toFixed(1)}`;
    if (targetType === 'major' && (targetKey === 'mip' || targetKey === 'comeback')) {
      const awardTitle = targetKey === 'mip' ? '올해의 기량발전상' : '올해의 재기상';
      if (p.isForeign || p.isAsiaQuarter || isRoyEligiblePlayer(p)) {
        return { ok: false, msg: `외국인·아시아쿼터·신인왕 후보 자격자는 ${awardTitle} 후보가 될 수 없습니다.` };
      }
      const priorKbo = (p.history || []).filter((h) => h && !h.isOverseas && Number(h.year) < this.year).sort((a, b) => Number(a.year) - Number(b.year));
      if (targetKey === 'mip' && priorKbo.length > 0) {
        const prevPeakWar = priorKbo.reduce((mx, h) => Math.max(mx, Number(h.war || 0)), 0);
        const curWar = Number(p.stats.war || 0);
        const diff = curWar - prevPeakWar;
        metric = `WAR ${curWar.toFixed(1)} (${diff >= 0 ? '+' : ''}${diff.toFixed(1)})`;
      } else if (targetKey === 'comeback' && priorKbo.length > 0) {
        const lastYrRow = priorKbo.find((h) => Number(h.year) === this.year - 1) || null;
        const lastYrWar = lastYrRow ? Number(lastYrRow.war || 0) : 0;
        const earlierRows = priorKbo.filter((h) => Number(h.year) <= this.year - 2);
        const pastPeakWar = earlierRows.reduce((mx, h) => Math.max(mx, Number(h.war || 0)), 0);
        const reb = Number(p.stats.war || 0) - lastYrWar;
        metric = `전년비 WAR ${reb >= 0 ? '+' : ''}${reb.toFixed(1)}${pastPeakWar > 0 ? ` (커하 ${pastPeakWar.toFixed(1)} 회복)` : ''}`;
      }
    } else if (targetType === 'major' && targetKey === 'platinum') {
      metric = formatPositionAwardMetric(p, p.stats, 'DEF', 'KBO');
    } else if (targetType === 'major' && targetKey === 'jangHyoJo' && !isPitcher(p.pos)) {
      metric = formatPositionAwardMetric(p, p.stats, 'SS', 'MLB');
    }
    const card = { id: p.id, name: p.name, teamId: p.teamId, pos: p.pos, war: p.stats.war || 0, metric };

    if (targetType === 'major') {
      aw.selected[targetKey] = card;
      return { ok: true, msg: `${p.name} 선수를 수상자로 선정했습니다.` };
    }
    const pa = (aw.positionAwards || []).find((x) => x.key === targetKey);
    if (!pa) return { ok: false, msg: '해당 상 항목을 찾을 수 없습니다.' };
    card.metric = formatPositionAwardMetric(p, p.stats, pa.category, aw.awardStyle || this.awardStyle || 'KBO');
    if (pa.pos === 'UT') {
      const ev = evaluateBatterAwardPositions(p, this.seasonGames || 144);
      card.posBreakdown = ev.posBreakdown || `${p.pos} ${p.stats?.g || 0}경기`;
      card.posGames = { ...ev.fieldMap };
    }
    // 외야수 통합 3명 부문(KBO 골든글러브 · MLB 실버슬러거)은 동일 선수 중복 수상 방지!
    if (pa.pos === 'OF') {
      const dup = (aw.positionAwards || []).find((x) => x.key !== pa.key && x.category === pa.category && x.pos === 'OF' && x.selected?.id === p.id);
      if (dup) return { ok: false, msg: `${p.name} 선수는 이미 같은 부문 외야수 수상자로 선정되어 있습니다.` };
    }
    pa.selected = card;
    return { ok: true, msg: `${pa.type} 수상자로 ${p.name}(${this.getTeam(p.teamId)?.short || ''}) 선수를 선정했습니다!` };
  }

  autoFillRemainingAwards() {
    const aw = this.offseason?.awards;
    if (!aw || aw.committed) return;
    for (const k of this.getRequiredAwardKeys()) {
      if (!aw.selected[k]) aw.selected[k] = aw.autoDefaults?.[k] || aw.nominees?.[k]?.[0] || null;
    }
    for (const pa of aw.positionAwards || []) {
      if (!pa.selected) pa.selected = pa.autoDefault || pa.nominees?.[0] || null;
    }
  }

  pickManualAward(awardKey, candidateId) {
    const aw = this.offseason?.awards;
    if (!aw || aw.committed) return;
    const list = aw.nominees?.[awardKey] || [];
    const found = list.find((c) => c.id === candidateId);
    if (found) aw.selected[awardKey] = found;
  }

  pickManualPosAward(posKey, candidateId) {
    const aw = this.offseason?.awards;
    if (!aw || aw.committed) return;
    const pa = (aw.positionAwards || []).find((x) => x.key === posKey);
    if (!pa) return;
    const found = (pa.nominees || []).find((c) => c.id === candidateId);
    if (found) pa.selected = found;
  }

  nextOffseasonStep() {
    if (this.phase !== 'OFFSEASON') return;
    const currentPhaseId = OFFSEASON_PHASES[this.offseasonStep]?.id;

    if (currentPhaseId === 'AWARDS' && !this.offseason.archivedDone) {
      this.autoFillRemainingAwards();
      this._finalizeAwardsAndArchive();
    }
    if (currentPhaseId === 'AWARDS' && this.offseason.archivedDone && !this.offseason.hofSelectionCommitted) {
      commitManualHofAndRetired(this);
    }
    if (currentPhaseId === 'NATIONAL_TEAM' && this.offseason.nationalTeam && !this.offseason.nationalTeam.allCompleted) {
      finishAllNationalTournamentsInstant(this, this.offseason.nationalTeam);
    }
    if (currentPhaseId === 'FOREIGN_SCOUT') {
      if (this.offseason.postingReturnOffers?.length) {
        for (const req of this.offseason.postingReturnOffers) {
          if (!req.resolved) this.resolvePostingReturnOffer(req.playerId, false);
        }
      }
      if (this.offseason.pendingClubOptions?.length) {
        for (const opt of this.offseason.pendingClubOptions) {
          if (!opt.resolved) this.resolveClubOption(opt.playerId, false);
        }
      }
    }
    if (currentPhaseId === 'SECOND_DRAFT' && this.offseason.secondDraft && !this.offseason.secondDraft.completed) {
      if (this.offseason.secondDraft.stage === 'PROTECT') confirmSecondDraftProtection(this);
      this.autoCompleteSecondDraft();
    }
    if (currentPhaseId === 'DRAFT' && this.offseason.draft && !this.offseason.draft.completed) {
      this.autoCompleteDraft();
    }
    if (currentPhaseId === 'DRAFT' && this.offseason.draft && !this.offseason.draft.ownershipCleared) {
      this.resetDraftPickOwnership();
      this.offseason.draft.ownershipCleared = true;
    }
    if (currentPhaseId === 'DRAFT' && (this.undraftedPool?.length || 0) > 0) {
      processAIUndraftedSignings(this);
    }
    if (currentPhaseId === 'FA_MARKET') {
      if (this.offseason.preFAReSignList?.length) releasePreFAReSignToMarket(this, null);
      if (this.offseason.pendingFAComp) resolveFACompensationPick(this);
      resolveRemainingFreeAgents(this);
    }

    this.offseasonStep += 1;

    if (this.offseasonStep >= OFFSEASON_PHASES.length) {
      const prevYear = this.year;
      this.year += 1;
      // #2 & #5 새 연도 개막 시 이전 정규/포스트시즌 소식은 정리하고, 방금 마친 스토브리그(해외 진출/복귀·FA·드래프트) 소식은 유지!
      this.news = (this.news || []).filter((n) => n.phase === 'OFFSEASON' && n.year === prevYear);
      this.gm.age += 1;
      if (this.gm.age >= 80) {
        this.gm.generation += 1;
        this.gm.age = 36;
        this.addNews(`[가문의 계승] ${this.gm.name} 단장의 뜻을 이어 제${this.gm.generation}대 단장이 부임했습니다!`, 'gold');
      }
      this.offseason = {};
      this.startRegularSeason();
      return;
    }

    const nextId = OFFSEASON_PHASES[this.offseasonStep].id;
    if (nextId === 'NATIONAL_TEAM') {
      this.offseason.nationalTeam = prepareNationalTeamPhase(this);
    } else if (nextId === 'GM_OFFERS') {
      this.offseason.gmReview = generateGMReviewAndOffers(this);
    } else if (nextId === 'MANAGER_MARKET') {
      prepareManagerMarket(this);
    } else if (nextId === 'FOREIGN_SCOUT') {
      prepareRosterAndForeignPhase(this);
    } else if (nextId === 'ROSTER_FINANCE') {
      // 6단계: 팀 캡틴 · 래리버드 · 샐러리캡 및 고액연봉자 점검 (1군 기준 동기화)
      this.getTeamDepthChart(this.userTeamId);
    } else if (nextId === 'SECOND_DRAFT') {
      prepareSecondDraft(this);
    } else if (nextId === 'DRAFT') {
      prepareRookieDraft(this);
    } else if (nextId === 'FA_MARKET') {
      this.offseason.faMarket = null;
      ensureFAMarketState(this);
    } else if (nextId === 'SPRING_CAMP') {
      runSpringCamp(this);
    }
  }

  // --- GM Actions ---
  toggleNationalPlayer(playerId) {
    const nt = this.offseason?.nationalTeam;
    if (!nt || nt.completed) return { ok: false, msg: '이미 종료된 대회입니다.' };
    const idx = nt.selectedIds.indexOf(playerId);
    if (idx >= 0) {
      nt.selectedIds.splice(idx, 1);
      return { ok: true, msg: '대표팀 명단에서 제외했습니다.' };
    }
    const maxRoster = nt.tournament?.rosterSize || ({ WBC: 30, PREMIER_PRO: 28, APBC: 28, ASIAN_GAMES: 24, OLYMPICS: 24 }[nt.tournament?.id] || 28);
    if (nt.selectedIds.length >= maxRoster) return { ok: false, msg: `${nt.tournament?.name || '대표팀'}은 최대 ${maxRoster}명까지 선발 가능합니다.` };
    nt.selectedIds.push(playerId);
    return { ok: true, msg: '대표팀 명단에 추가했습니다.' };
  }

  confirmNationalRoster() {
    const nt = this.offseason?.nationalTeam;
    if (!nt || nt.completed) return { ok: false, msg: '진행할 대회가 없습니다.' };
    const pool = getEligibleNationalPool(this, nt.tournament);
    const byId = new Map(pool.map((e) => [e.player.id, e]));
    const selectedEntries = nt.selectedIds.map((id) => byId.get(id)).filter(Boolean);
    const check = validateNationalRoster(selectedEntries, nt.tournament);
    if (!check.ok) return check;
    nt.phase = 'PLAYING';
    return { ok: true, msg: '국가대표 명단이 확정되었습니다! 이제 한 경기씩 진행하세요.' };
  }

  stepNationalMatch() {
    const nt = this.offseason?.nationalTeam;
    if (!nt || nt.completed) return null;
    return stepNationalTeamMatch(this, nt);
  }

  finishNationalInstant() {
    const nt = this.offseason?.nationalTeam;
    if (!nt || nt.completed) return null;
    return finishNationalTournamentInstant(this, nt);
  }

  advanceNextNationalTournament() {
    const nt = this.offseason?.nationalTeam;
    if (!nt) return false;
    return advanceToNextNationalTournament(this, nt);
  }

  resolvePostingRequest(playerId, approve) {
    const reqs = this.offseason?.gmReview?.postingRequests || [];
    const req = reqs.find((r) => r.playerId === playerId && !r.resolved);
    if (!req) return { ok: false, msg: '처리할 포스팅 요청이 없습니다.' };
    const p = this.getPlayer(playerId);
    // #2 타 구단 단장 이적 후 전 소속팀 선수의 포스팅을 처리/수익 편취하는 버그 완전 차단!
    if (!p || p.teamId !== this.userTeamId) {
      req.resolved = true;
      return { ok: false, msg: '현재 소속 구단 선수가 아니므로 포스팅을 처리할 수 없습니다.' };
    }
    req.resolved = true;
    if (approve) {
      approvePostingTransfer(this, p, req.targetLeague, req.postingFee);
      return { ok: true, msg: `${p.name}의 ${req.targetLeague} 포스팅을 승인했습니다! (이적료 ${(req.postingFee / 10000).toFixed(0)}억 수입)` };
    }
    p.affection = Math.max(10, (p.affection || 60) - 18);
    return { ok: true, msg: `${req.name}의 해외 포스팅 요청을 거절했습니다. (선수 애정도 소폭 하락)` };
  }

  setLarryBirdPlayer(playerId) {
    const p = this.getPlayer(playerId);
    if (!p || p.isRetiredProfile || p.retiredYear || p.retired) return { ok: false, msg: '은퇴한 선수는 지정할 수 없습니다.' };
    if (p.teamId !== this.userTeamId) return { ok: false, msg: '우리 구단 선수가 아닙니다.' };
    if (!isLarryBirdEligible(p, this.userTeamId)) {
      return { ok: false, msg: `래리 버드 룰은 타 구단 이력이 없는 순수 원클럽맨 중 우리 구단 창단 멤버 또는 ${LARRY_BIRD_MIN_YEARS}년 이상 소속 선수만 지정 가능합니다.` };
    }
    this.larryBirdByTeam[this.userTeamId] = p.id;
    return { ok: true, msg: `${p.name} 선수를 래리 버드 예외 선수로 지정했습니다!` };
  }

  // --- 팀 캡틴(주장) 시스템: 1군 국내 투수·타자 최대 각 1명씩 (C 체크마크 토글, 타 구단 자동 선임) ---
  _normalizeCaptainSlot(teamId) {
    this.captainsByTeam = this.captainsByTeam || {};
    let raw = this.captainsByTeam[teamId];
    if (typeof raw === 'string') {
      const oldP = this.getPlayer(raw);
      raw = {
        batterId: oldP && !isPitcher(oldP.pos) ? raw : null,
        pitcherId: oldP && isPitcher(oldP.pos) ? raw : null
      };
      this.captainsByTeam[teamId] = raw;
    } else if (!raw || typeof raw !== 'object') {
      raw = { batterId: null, pitcherId: null };
      this.captainsByTeam[teamId] = raw;
    }
    // Validate membership, role, 1군 전용(#1) & domestic-only rule
    const notifyCaptainVacated = (p, roleLabel) => {
      if (teamId !== this.userTeamId) return;
      const reason = !p ? '은퇴·이탈' : p.teamId !== teamId ? '이적·FA·방출' : p.rosterLevel !== 1 ? '2군 이동' : '자격 변경';
      this.addNews(`[주장 해제] ${roleLabel} 주장 ${p?.name || '선수'}이(가) ${reason}으로 주장직에서 해제되었습니다. 1군 국내 선수 중 새 주장을 지정해 주세요.`, 'warn');
    };
    if (raw.batterId) {
      const bp = this.getPlayer(raw.batterId);
      if (!bp || bp.teamId !== teamId || isPitcher(bp.pos) || bp.isForeign || bp.isAsiaQuarter || bp.rosterLevel !== 1) {
        raw.batterId = null;
        notifyCaptainVacated(bp, '타자');
      }
    }
    if (raw.pitcherId) {
      const pp = this.getPlayer(raw.pitcherId);
      if (!pp || pp.teamId !== teamId || !isPitcher(pp.pos) || pp.isForeign || pp.isAsiaQuarter || pp.rosterLevel !== 1) {
        raw.pitcherId = null;
        notifyCaptainVacated(pp, '투수');
      }
    }
    return raw;
  }

  getTeamCaptains(teamId) {
    const slot = this._normalizeCaptainSlot(teamId);
    if (teamId !== this.userTeamId) {
      const allDom = this.getTeamPlayers(teamId).filter((p) => !p.isForeign && !p.isAsiaQuarter);
      const firstDom = allDom.filter((p) => p.rosterLevel === 1);
      const roster = firstDom.length >= 10 ? firstDom : allDom;
      const rankCaptain = (a, b) => (
        (calcOVR(b) + (b.oneClubYears || 0) * 1.6 + b.age * 0.45)
        - (calcOVR(a) + (a.oneClubYears || 0) * 1.6 + a.age * 0.45)
      );
      if (!slot.batterId) {
        const domBat = roster.filter((p) => !isPitcher(p.pos) && p.age >= 26).sort(rankCaptain);
        const anyBat = domBat.length ? domBat : roster.filter((p) => !isPitcher(p.pos)).sort(rankCaptain);
        if (anyBat[0]) slot.batterId = anyBat[0].id;
      }
      if (!slot.pitcherId) {
        const domPit = roster.filter((p) => isPitcher(p.pos) && p.age >= 26).sort(rankCaptain);
        const anyPit = domPit.length ? domPit : roster.filter((p) => isPitcher(p.pos)).sort(rankCaptain);
        if (anyPit[0]) slot.pitcherId = anyPit[0].id;
      }
    }
    const batter = slot.batterId ? this.getPlayer(slot.batterId) : null;
    const pitcher = slot.pitcherId ? this.getPlayer(slot.pitcherId) : null;
    const list = [batter, pitcher].filter(Boolean);
    return { batter, pitcher, list };
  }

  getTeamCaptain(teamId) {
    const c = this.getTeamCaptains(teamId);
    return c.batter || c.pitcher || null;
  }

  hasTeamCaptain(teamId) {
    const c = this.getTeamCaptains(teamId);
    return Boolean(c.batter && c.pitcher);
  }

  isPlayerCaptain(playerId, teamId) {
    if (!playerId || !teamId) return false;
    const c = this.getTeamCaptains(teamId);
    return c.batter?.id === playerId || c.pitcher?.id === playerId;
  }

  toggleTeamCaptain(playerId) {
    const p = this.getPlayer(playerId);
    if (!p || p.isRetiredProfile || p.retiredYear || p.retired) return { ok: false, msg: '은퇴한 선수는 캡틴으로 지정할 수 없습니다.' };
    if (p.teamId !== this.userTeamId) return { ok: false, msg: '우리 구단 선수만 캡틴으로 지정할 수 있습니다.' };
    if (p.isForeign || p.isAsiaQuarter) return { ok: false, msg: '외국인 및 아시아쿼터 선수는 팀 캡틴으로 지정할 수 없습니다.' };
    if (p.rosterLevel !== 1) return { ok: false, msg: '1군 선수만 팀 캡틴으로 지정할 수 있습니다.' };
    const slot = this._normalizeCaptainSlot(this.userTeamId);
    const isPit = isPitcher(p.pos);
    const key = isPit ? 'pitcherId' : 'batterId';
    const roleLabel = isPit ? '투수' : '타자';

    if (slot[key] === p.id) {
      slot[key] = null;
      return { ok: true, active: false, msg: `${p.name} 선수의 ${roleLabel} 캡틴 지정을 해제했습니다.` };
    }
    slot[key] = p.id;
    this.addNews(`[주장 선임] ${this.getTeam(this.userTeamId).fullName}, ${p.name}(${p.pos}, ${p.age}세) 선수를 ${roleLabel} 캡틴으로 선임했습니다.`, 'gold');
    return { ok: true, active: true, msg: `${p.name}(${p.age}세) 선수를 ${roleLabel} 캡틴으로 지정했습니다.` };
  }

  setTeamCaptain(playerId) {
    return this.toggleTeamCaptain(playerId);
  }

  getTeamCaptainEffect(teamId) {
    const { batter, pitcher, list } = this.getTeamCaptains(teamId);
    if (!list.length) return null;

    const evalOne = (cap) => {
      const isYoung = cap.age <= 25;
      const ovr = calcOVR(cap);
      const mental = cap.ratings?.mental || 60;
      const curWar = cap.stats?.war || 0;
      const played = isPitcher(cap.pos) ? (cap.stats?.pg || 0) : (cap.stats?.g || 0);
      const prevWar = (cap.history && cap.history.length > 0) ? (cap.history[cap.history.length - 1].war || 0) : 0;
      const perfWar = played >= 15 ? curWar : (prevWar || (ovr - 62) * 0.12);

      let teamBonus = 0.2 + (perfWar * 0.22) + ((mental - 60) * 0.015);
      let prospectBoost = 0.25 + (perfWar * 0.14) + ((mental - 60) * 0.01);
      if (perfWar < 0) {
        teamBonus = Math.max(-0.6, perfWar * 0.25);
        prospectBoost = Math.max(-0.2, perfWar * 0.12);
      }
      teamBonus = Number(Math.max(-0.6, Math.min(1.25, teamBonus)).toFixed(2));
      prospectBoost = Number(Math.max(-0.2, Math.min(0.9, prospectBoost)).toFixed(2));
      const youngPenalty = isYoung ? Number((-1.4 - Math.max(0, 25 - cap.age) * 0.35).toFixed(2)) : 0;
      return { cap, isYoung, teamBonus, prospectBoost, youngPenalty };
    };

    const batEff = batter ? evalOne(batter) : null;
    const pitEff = pitcher ? evalOne(pitcher) : null;
    const synergy = (batEff && pitEff) ? 0.12 : 0;

    const batTeamBonus = Number(Math.max(-0.6, Math.min(1.35, (batEff ? batEff.teamBonus : (pitEff.teamBonus * 0.55)) + synergy)).toFixed(2));
    const pitTeamBonus = Number(Math.max(-0.6, Math.min(1.35, (pitEff ? pitEff.teamBonus : (batEff.teamBonus * 0.55)) + synergy)).toFixed(2));
    const teamBonus = Number(((batTeamBonus + pitTeamBonus) / 2).toFixed(2));
    const prospectBoost = Number(Math.max(-0.2, Math.min(1.0, (
      ((batEff?.prospectBoost || 0) + (pitEff?.prospectBoost || 0)) / (batEff && pitEff ? 1.65 : 1)
    ))).toFixed(2));

    const youngPenaltyById = {};
    if (batEff?.isYoung) youngPenaltyById[batter.id] = batEff.youngPenalty;
    if (pitEff?.isYoung) youngPenaltyById[pitcher.id] = pitEff.youngPenalty;
    const isYoungCaptain = Object.keys(youngPenaltyById).length > 0;

    let statusLabel = teamBonus >= 0.7 ? '최상 리더십' : teamBonus >= 0.25 ? '긍정 영향' : teamBonus >= 0 ? '무난함' : '슬럼프 여파';
    if (isYoungCaptain) statusLabel += ' · 젊은 주장 부담';
    return {
      captainId: (batter || pitcher).id,
      captainName: list.map((c) => c.name).join(' · '),
      batterCaptainId: batter?.id || null,
      pitcherCaptainId: pitcher?.id || null,
      isYoungCaptain,
      youngPenaltyById,
      teamBonus,
      batTeamBonus,
      pitTeamBonus,
      prospectBoost,
      youngPenalty: batEff?.youngPenalty || pitEff?.youngPenalty || 0,
      statusLabel
    };
  }

  getLeagueAvgOvr() {
    const active = (this.players || []).filter((p) => p.teamId);
    if (!active.length) return 65;
    return Number((active.reduce((s, p) => s + calcOVR(p), 0) / active.length).toFixed(1));
  }

  getTopProspects(teamId = 'ALL', limit = 15) {
    const potScore = { S: 42, A: 30, B: 20, C: 10, D: 3, E: 0 };
    return this.players
      .filter((p) => {
        // #3 국내 유망주 TOP 15: 창단 멤버 제외 + 1군 150타석 또는 65이닝(195아웃) 이상 경험자 제외!
        if (!p.teamId || p.isForeign || p.isAsiaQuarter || p.isInauguralMember) return false;
        if (teamId !== 'ALL' && p.teamId !== teamId) return false;
        if (isPitcher(p.pos)) {
          const totalOuts = (p.career?.outs || 0) + (p.stats?.outs || 0);
          if (totalOuts >= 195) return false;
        } else {
          const totalPa = (p.career?.pa || 0) + (p.stats?.pa || 0);
          if (totalPa >= 150) return false;
        }
        return p.age <= 24 && (p.serviceYears <= 3 || p.rosterLevel === 2 || p.isTrueRookie);
      })
      .map((p) => {
        const ovr = calcOVR(p);
        const score = (potScore[p.potentialTier] || 0) + ovr * 1.15 + (25 - p.age) * 1.8;
        return { player: p, ovr, score };
      })
      .sort((a, b) => b.score - a.score || b.ovr - a.ovr)
      .slice(0, limit);
  }

  acceptGMOffer(teamId) {
    const oldTeamId = this.userTeamId;
    // #2 타 구단 단장 이적 시, 전 소속팀에 남아있던 미처리 포스팅 요청은 AI 전 구단 판단으로 즉시 정리!
    if (this.offseason?.gmReview?.postingRequests?.length) {
      for (const req of this.offseason.gmReview.postingRequests) {
        if (req.resolved) continue;
        req.resolved = true;
        const p = this.getPlayer(req.playerId);
        if (p && p.teamId === oldTeamId && this.rng.chance(0.06)) {
          approvePostingTransfer(this, p, req.targetLeague, req.postingFee);
        }
      }
      this.offseason.gmReview.postingRequests = [];
    }
    const prevHist = this.gm.teamHistory[this.gm.teamHistory.length - 1];
    if (prevHist) prevHist.toYear = this.year;
    this.userTeamId = teamId;
    this.gm.trust = 70;
    this.gm.teamHistory.push({ teamId, fromYear: this.year + 1, toYear: null });
    this.addNews(`[단장 이적] ${this.gm.name} 단장이 ${this.getTeam(teamId).fullName} 신임 단장으로 취임했습니다!`, 'gold');
    if (this.offseason.gmReview) {
      this.offseason.gmReview.fired = false;
      this.offseason.gmReview.offers = [];
      this.offseason.gmReview.acceptedTeamId = teamId;
    }
  }

  hireManager(managerId) {
    const oldMgr = this.getTeamManager(this.userTeamId);
    if (oldMgr) {
      if ((oldMgr.contractYears || 0) <= 0) {
        return { ok: false, msg: `${oldMgr.name} 감독의 계약이 만료되었습니다. 재계약 또는 계약 포기를 먼저 선택해 주세요.` };
      }
      return { ok: false, msg: `현재 ${oldMgr.name} 감독과 계약(잔여 ${oldMgr.contractYears}년) 중입니다. 계약을 먼저 파기해야 새 감독을 선임할 수 있습니다.` };
    }
    const newMgr = this.managers.find((m) => m.id === managerId && !m.teamId);
    if (!newMgr) return { ok: false, msg: '선임 가능한 감독이 아닙니다.' };
    newMgr.teamId = this.userTeamId;
    newMgr.contractYears = 3;
    this.addNews(`[감독 선임] ${this.getTeam(this.userTeamId).fullName}, ${newMgr.name} 감독(${newMgr.styleName})과 3년 계약!`, 'accent');
    if (this.phase === 'INAUGURAL_MANAGER') {
      this.startRegularSeason();
      this.addNews(`[${this.year} 개막] ${newMgr.name} 초대 감독 체제로 정규시즌이 개막했습니다!`, 'gold');
      return { ok: true, startedSeason: true, msg: `${newMgr.name} 초대 감독을 선임하고 ${this.year} 시즌을 개막합니다!` };
    }
    return { ok: true, msg: `${newMgr.name} 감독을 선임했습니다.` };
  }

  renewCurrentManager() {
    const cur = this.getTeamManager(this.userTeamId);
    if (!cur) return { ok: false, msg: '현재 선임된 감독이 없습니다.' };
    if ((cur.contractYears || 0) > 0) {
      return { ok: false, msg: `${cur.name} 감독은 아직 계약 기간(${cur.contractYears}년)이 남아 있습니다.` };
    }
    const team = this.getTeam(this.userTeamId);
    cur.contractYears = 3;
    if ((cur.championships || 0) > 0) {
      cur.salary = Math.min(100000, Math.round(((cur.salary || 35000) * 1.05) / 1000) * 1000);
    }
    this.addNews(`[감독 재계약] ${team.fullName}, ${cur.name} 감독과 3년 재계약 체결! (연봉 ${(cur.salary / 10000).toFixed(1)}억)`, 'accent');
    return { ok: true, msg: `${cur.name} 감독과 3년 재계약을 체결했습니다!` };
  }

  fireCurrentManager() {
    const oldMgr = this.getTeamManager(this.userTeamId);
    if (!oldMgr) return { ok: false, msg: '현재 선임된 감독이 없습니다.' };
    const team = this.getTeam(this.userTeamId);
    let penaltyNote = '';
    const wasExpired = (oldMgr.contractYears || 0) <= 0;
    if (oldMgr.contractYears > 0) {
      const severance = oldMgr.salary * oldMgr.contractYears;
      team.budget = Math.max(600000, team.budget - severance);
      this.gm.trust = Math.max(5, this.gm.trust - 10);
      this.gm.reputation = Math.max(10, this.gm.reputation - 5);
      penaltyNote = ` (중도 계약 파기 페널티: 위약금 ${(severance / 10000).toFixed(1)}억, 신뢰도 -10, 명성 -5)`;
    }
    oldMgr.teamId = null;
    this.addNews(
      wasExpired
        ? `[감독 계약 만료] ${team.fullName}, ${oldMgr.name} 감독과 재계약하지 않고 결별했습니다.`
        : `[감독 계약 파기] ${team.fullName}, ${oldMgr.name} 감독과 결별.${penaltyNote}`,
      'warn'
    );
    return { ok: true, msg: wasExpired ? `${oldMgr.name} 감독과 계약을 종료했습니다.` : `${oldMgr.name} 감독 계약을 해지했습니다.${penaltyNote}` };
  }

  releasePlayer(playerId) {
    const p = this.getPlayer(playerId);
    if (!p || p.isRetiredProfile || p.retiredYear || p.retired) return { ok: false, msg: '은퇴한 선수는 방출할 수 없습니다.' };
    if (p.teamId !== this.userTeamId) return { ok: false, msg: '우리 구단 선수가 아닙니다.' };
    if (this.getTeamPlayers(this.userTeamId).length <= 28) return { ok: false, msg: '최소 선수단 인원(28명) 미만으로는 방출할 수 없습니다.' };
    const releaseTeamId = this.userTeamId;
    const releaseTeamShort = this.getTeam(releaseTeamId)?.short || '';
    // #19 정규시즌 중 방출된 외국인/아시아쿼터가 KBO 출전 기록이 있으면 history에 즉시 보존!
    if ((p.isForeign || p.isAsiaQuarter) && ((p.stats?.g || 0) > 0 || (p.stats?.pg || 0) > 0)) {
      const already = (p.history || []).some((h) => h.year === this.year && !h.isOverseas);
      if (!already) {
        const pitcher = isPitcher(p.pos);
        const bm = !pitcher ? calcBattingMetrics(p.stats, p) : null;
        const pm = pitcher ? calcPitchingMetrics(p.stats, p) : null;
        const vr = pitcher ? getPitcherVeloRpm(p) : null;
        p.history = p.history || [];
        p.history.push({
          year: this.year, teamId: releaseTeamId, teamShort: releaseTeamShort, isOverseas: false,
          age: p.age, ovr: calcOVR(p), salary: p.salary,
          ...p.stats,
          avg: bm ? Number(bm.avg.toFixed(3)) : 0, obp: bm ? Number(bm.obp.toFixed(3)) : 0,
          slg: bm ? Number(bm.slg.toFixed(3)) : 0, ops: bm ? Number(bm.ops.toFixed(3)) : 0,
          wrcPlus: bm ? bm.wrcPlus : 0, fpct: bm ? Number(bm.fpct.toFixed(3)) : 1,
          era: pm ? Number(pm.era.toFixed(2)) : 0, irsPct: pm ? pm.irsPct : 0,
          avgVelo: vr?.avgVelo || 0, maxVelo: vr?.maxVelo || 0, avgRpm: vr?.avgRpm || 0, maxRpm: vr?.maxRpm || 0
        });
      }
    }
    p.teamId = null;
    if (!p.isForeign && !p.isAsiaQuarter) {
      // 시즌 중 방출된 국내 선수는 무소속으로 전환되어 오프시즌 무등급 FA 시장에 등록!
      p.releasedInSeason = true;
      p.prevTeamId = releaseTeamId;
      p.prevSalary = p.salary;
      p.contractYears = 0;
      p.contractDeal = null;
      p.pendingExtension = null;
      p.contractOption = null;
      if (this.captainsByTeam?.[releaseTeamId]) {
        const cap = this.captainsByTeam[releaseTeamId];
        if (cap.batterId === p.id) cap.batterId = null;
        if (cap.pitcherId === p.id) cap.pitcherId = null;
      }
      if (this.larryBirdByTeam?.[releaseTeamId] === p.id) delete this.larryBirdByTeam[releaseTeamId];
    }
    let extra = '';
    if (p.isForeign || p.isAsiaQuarter) {
      const hasKboHist = (p.history || []).some((h) => !h.isOverseas);
      if (hasKboHist) {
        p.wasInKbo = true;
        p.prevKboTeamShort = releaseTeamShort;
      }
    }
    if (this.phase === 'REGULAR' && p.isForeign) {
      this.foreignSignCooldownDays = 14; // 정규시즌(개막전 포함) 중 외국인 방출 시 14일간 영입 불가
      extra = ` (향후 ${this.foreignSignCooldownDays}일간 새 외국인 영입 불가)`;
    } else if (this.phase === 'REGULAR' && p.isAsiaQuarter) {
      this.asiaSignCooldownDays = 7; // 정규시즌(개막전 포함) 중 아시아쿼터 방출 시 7일간 영입 불가
      extra = ` (향후 ${this.asiaSignCooldownDays}일간 새 아시아쿼터 영입 불가)`;
    }
    this.addNews(`[방출] ${this.getTeam(this.userTeamId).short}, ${p.name}(${p.pos}) 방출.`, 'normal');
    return { ok: true, msg: `${p.name} 선수를 방출했습니다.${extra}` };
  }

  refreshForeignScoutPool() {
    const used = this.foreignRefreshUsed || 0;
    if (used >= 2) {
      return { ok: false, msg: '외국인 스카우트 리스트 갱신은 최대 2회까지만 가능합니다.' };
    }
    this.foreignRefreshUsed = used + 1;
    this.foreignPool = generateForeignScoutPool(this);
    this.asiaQuarterPool = generateAsiaQuarterPool(this);
    if (this.offseason) this.offseason.foreignPool = this.foreignPool;
    return { ok: true, msg: `스카우트 리스트를 갱신했습니다. (남은 갱신 ${2 - this.foreignRefreshUsed}/2회)` };
  }

  signForeignPlayer(playerId) {
    if (this.phase === 'REGULAR' && (this.foreignSignCooldownDays || 0) > 0) {
      return { ok: false, msg: `외국인 방출 쿨다운 중입니다. (${this.foreignSignCooldownDays}일 후 영입 가능)` };
    }
    const pool = this.foreignPool || [];
    const idx = pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '영입 가능한 외국인 선수가 아닙니다.' };
    const curForeigns = this.getTeamPlayers(this.userTeamId).filter((p) => p.isForeign);
    if (curForeigns.length >= FOREIGN_LIMIT) {
      return { ok: false, msg: `외국인 선수는 최대 ${FOREIGN_LIMIT}명까지만 보유 가능합니다. 기존 외국인 방출 후 영입하세요.` };
    }
    // #3 외국인 4명(외국인 3 + 아시아쿼터 1) 전체 기준: 최소 타자 1명 + 최소 투수 1명 필수!
    const candIsPit = isPitcher(pool[idx].pos);
    const allImported = this.getTeamPlayers(this.userTeamId).filter((p) => p.isForeign || p.isAsiaQuarter);
    const totalImportSlots = FOREIGN_LIMIT + ASIA_QUARTER_LIMIT; // 4
    const curImpPit = allImported.filter((p) => isPitcher(p.pos)).length;
    const curImpBat = allImported.length - curImpPit;
    if (allImported.length >= totalImportSlots - 1) {
      if (candIsPit && curImpBat === 0) {
        return { ok: false, msg: '외국인 4명 중 최소 타자 1명이 필요합니다.' };
      }
      if (!candIsPit && curImpPit === 0) {
        return { ok: false, msg: '외국인 4명 중 최소 투수 1명이 필요합니다.' };
      }
    }
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: pool[idx].name,
        playerPos: pool[idx].pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 영입을 포기하세요.`
      };
    }
    const fp = pool.splice(idx, 1)[0];
    fp.teamId = this.userTeamId; fp.contractYears = 1;
    fp.stats = createEmptyStats(this.year, this.userTeamId);
    if (!this.players.some((x) => x.id === fp.id)) this.players.push(fp);
    this.addNews(`[외국인 영입] ${this.getTeam(this.userTeamId).fullName}, ${fp.name}(${fp.pos}) 영입!`, 'accent');
    return { ok: true, msg: `${fp.name} 영입 완료! (잠재력 ${fp.potentialTier} 확인됨)` };
  }

  signAsiaQuarterPlayer(playerId) {
    if (this.phase === 'REGULAR' && (this.asiaSignCooldownDays || 0) > 0) {
      return { ok: false, msg: `아시아 쿼터 방출 쿨다운 중입니다. (${this.asiaSignCooldownDays}일 후 영입 가능)` };
    }
    const pool = this.asiaQuarterPool || [];
    const idx = pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '영입 가능한 아시아 쿼터 선수가 아닙니다.' };
    const curAQ = this.getTeamPlayers(this.userTeamId).filter((p) => p.isAsiaQuarter);
    if (curAQ.length >= ASIA_QUARTER_LIMIT) {
      return { ok: false, msg: `아시아 쿼터 선수는 최대 ${ASIA_QUARTER_LIMIT}명까지만 보유 가능합니다.` };
    }
    const candIsPit = isPitcher(pool[idx].pos);
    const allImported = this.getTeamPlayers(this.userTeamId).filter((p) => p.isForeign || p.isAsiaQuarter);
    const totalImportSlots = FOREIGN_LIMIT + ASIA_QUARTER_LIMIT;
    const curImpPit = allImported.filter((p) => isPitcher(p.pos)).length;
    const curImpBat = allImported.length - curImpPit;
    if (allImported.length >= totalImportSlots - 1) {
      if (candIsPit && curImpBat === 0) {
        return { ok: false, msg: '외국인 4명 중 최소 타자 1명이 필요합니다.' };
      }
      if (!candIsPit && curImpPit === 0) {
        return { ok: false, msg: '외국인 4명 중 최소 투수 1명이 필요합니다.' };
      }
    }
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: pool[idx].name,
        playerPos: pool[idx].pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 영입을 포기하세요.`
      };
    }
    const aq = pool.splice(idx, 1)[0];
    aq.teamId = this.userTeamId; aq.contractYears = 1;
    aq.stats = createEmptyStats(this.year, this.userTeamId);
    if (!this.players.some((x) => x.id === aq.id)) this.players.push(aq);
    this.addNews(`[아시아 쿼터] ${this.getTeam(this.userTeamId).fullName}, ${aq.originCountry} 출신 ${aq.name}(${aq.pos}) 계약!`, 'accent');
    return { ok: true, msg: `${aq.name}(${aq.originCountry}) 영입 완료! (잠재력 ${aq.potentialTier} 확인됨)` };
  }

  signUndraftedPlayer(playerId) {
    const pool = this.undraftedPool || [];
    const idx = pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '이미 영입된 육성선수입니다.' };
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: pool[idx].name,
        playerPos: pool[idx].pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 영입을 포기하세요.`
      };
    }
    const dp = pool.splice(idx, 1)[0];
    dp.teamId = this.userTeamId; dp.isDevelopmentPlayer = true; dp.rosterLevel = 2;
    dp.salary = 3000; dp.contractYears = 1;
    dp.entryPath = `${this.year + 1} 육성선수 입단 (${this.getTeam(this.userTeamId)?.short || ''})`;
    dp.stats = createEmptyStats(this.year + 1, this.userTeamId);
    this.players.push(dp);
    this.addNews(`[육성선수 영입] ${this.getTeam(this.userTeamId).short}, 미지명 신인 ${dp.name}(${dp.pos}) 육성선수 계약!`, 'normal');
    return { ok: true, msg: `${dp.name} 육성선수 계약 완료! (OVR ${calcOVR(dp)} / 잠재력 ${dp.potentialTier} 확인됨)` };
  }

  toggleSecondDraftProtect(playerId) {
    const sd = this.offseason?.secondDraft;
    if (!sd || sd.stage !== 'PROTECT') return { ok: false, msg: '보호명단 설정 단계가 아닙니다.' };
    const p = this.getPlayer(playerId);
    if (p && isSecondDraftAutoProtected(p, this.year)) {
      return { ok: false, msg: p.faSignedYear === this.year ? '올해 FA 영입 선수는 자동 보호됩니다.' : '당해 신인 드래프트 지명 신인은 자동 제외(보호)됩니다.' };
    }
    const idx = sd.userProtectedIds.indexOf(playerId);
    if (idx >= 0) { sd.userProtectedIds.splice(idx, 1); return { ok: true }; }
    if (sd.userProtectedIds.length >= sd.protectLimit) return { ok: false, msg: `최대 ${sd.protectLimit}명까지만 보호할 수 있습니다.` };
    sd.userProtectedIds.push(playerId);
    return { ok: true };
  }

  confirmSecondDraftProtect() {
    confirmSecondDraftProtection(this, false);
    return { ok: true, msg: '35인 보호명단 확정! 2차 드래프트를 시작합니다.' };
  }

  stepSecondDraftAI() {
    return stepSingleSecondDraftAI(this);
  }

  stepRookieDraftAI() {
    return stepSingleRookieDraftAI(this);
  }

  stepAIFreeAgency(count = 2) {
    return stepAIFreeAgencyTurn(this, count);
  }

  claimUserFAComp(playerId = null) {
    return claimUserFACompensation(this, playerId);
  }

  toggleFACompProtect(playerId) {
    const comp = this.offseason?.pendingFAComp;
    if (!comp) return { ok: false, msg: '진행 중인 FA 보상 보호명단이 없습니다.' };
    const idx = comp.protectedIds.indexOf(playerId);
    if (idx >= 0) { comp.protectedIds.splice(idx, 1); return { ok: true }; }
    if (comp.protectedIds.length >= comp.protectLimit) return { ok: false, msg: `최대 ${comp.protectLimit}명까지만 보호할 수 있습니다.` };
    comp.protectedIds.push(playerId);
    return { ok: true };
  }

  confirmFACompProtect() {
    return resolveFACompensationPick(this);
  }

  userSecondDraftPick(playerId) {
    const sd = this.offseason.secondDraft;
    if (!sd || sd.completed) return { ok: false, msg: '2차 드래프트가 종료되었습니다.' };
    if (sd.order[sd.currentPickIndex] !== this.userTeamId) return { ok: false, msg: '우리 구단 차례가 아닙니다.' };
    const p = this.getPlayer(playerId);
    if (!p || !sd.poolIds.includes(playerId)) return { ok: false, msg: '지명 불가 선수입니다.' };
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: p.name,
        playerPos: p.pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 지명을 포기하세요.`
      };
    }
    executeSecondDraftPick(this, this.userTeamId, p);
    return { ok: true, msg: `2차 드래프트에서 ${p.name}(${p.pos}) 지명!` };
  }

  passSecondDraftPick() {
    const sd = this.offseason.secondDraft;
    if (!sd || sd.completed) return;
    sd.currentPickIndex += 1;
    if (sd.currentPickIndex >= sd.order.length) {
      sd.currentPickIndex = 0; sd.currentRound += 1;
      if (sd.currentRound > sd.rounds) sd.completed = true;
    }
  }

  autoCompleteSecondDraft() {
    const sd = this.offseason.secondDraft;
    if (!sd) return;
    while (!sd.completed) {
      const tid = sd.order[sd.currentPickIndex];
      const avail = sd.poolIds.map((id) => this.getPlayer(id)).filter((p) => p && p.teamId !== tid);
      if (avail.length === 0 || (sd.currentRound >= 2 && this.rng.chance(0.5))) {
        sd.currentPickIndex += 1;
        if (sd.currentPickIndex >= sd.order.length) {
          sd.currentPickIndex = 0; sd.currentRound += 1;
          if (sd.currentRound > sd.rounds) sd.completed = true;
        }
      } else {
        executeSecondDraftPick(this, tid, avail[0]);
        if (tid === this.userTeamId) this.trimTeamToRosterLimit(tid, avail[0].id);
      }
    }
  }

  userDraftPick(playerId) {
    const d = this.offseason.draft;
    if (!d || d.completed) return { ok: false, msg: '진행 중인 드래프트가 없습니다.' };
    const activeOrder = d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder);
    d.order = activeOrder;
    if (d.order[d.currentPickIndex] !== this.userTeamId) return { ok: false, msg: '우리 구단 차례가 아닙니다.' };
    const idx = d.pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, msg: '이미 지명된 선수입니다.' };
    const myCount = this.getTeamPlayers(this.userTeamId).length;
    if (myCount >= ROSTER_MAX_LIMIT) {
      return {
        ok: false,
        needsTrim: true,
        needed: myCount + 1 - ROSTER_MAX_LIMIT,
        playerName: d.pool[idx].name,
        playerPos: d.pool[idx].pos,
        msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 지명을 포기하세요.`
      };
    }
    const chosen = d.pool.splice(idx, 1)[0];
    finalizeDraftPick(this, this.userTeamId, chosen);
    return { ok: true, player: chosen };
  }

  autoCompleteDraft() {
    const d = this.offseason.draft;
    if (!d) return;
    while (!d.completed && d.pool.length > 0) {
      const activeOrder = d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder);
      d.order = activeOrder;
      const teamId = activeOrder[d.currentPickIndex];
      const pickIdx = teamId === this.userTeamId ? 0 : Math.min(d.pool.length - 1, this.rng.int(0, Math.min(3, d.pool.length - 1)));
      const chosen = d.pool.splice(pickIdx, 1)[0];
      finalizeDraftPick(this, teamId, chosen);
      if (teamId === this.userTeamId) this.trimTeamToRosterLimit(teamId, chosen.id);
    }
    d.completed = true;
    if (this.phase === 'OFFSEASON' && !d.ownershipCleared) {
      this.resetDraftPickOwnership();
      d.ownershipCleared = true;
    }
  }

  // 드래프트 지명권 보유 여부 및 양도 관리 (1R / 2R / 3R 중복 트레이드 방지 + 실제 드래프트 실시간 반영!)
  getDraftPickOwner(origTeamId, pk) {
    if (!origTeamId || !pk) return origTeamId;
    return this.draftPickOwnership?.[origTeamId]?.[pk] || origTeamId;
  }

  hasOwnDraftPick(teamId, pk) {
    if (!teamId || !pk) return false;
    if (this.getDraftPickOwner(teamId, pk) !== teamId) return false;
    // 신인 드래프트 진행 중 이미 지명이 끝난 슬롯은 중복 트레이드 불가
    const d = this.phase === 'OFFSEASON' ? this.offseason?.draft : null;
    if (d && !d.completed) {
      const pkRound = pk === '1R' ? 1 : pk === '2R' ? 2 : pk === '3R' ? 3 : 0;
      if (pkRound > 0) {
        const baseOrd = pkRound === 1
          ? (d.baseRound1Order || d.normalOrder || [])
          : (d.baseNormalOrder || d.normalOrder || []);
        const origIdx = baseOrd.indexOf(teamId);
        if (d.currentRound > pkRound || (d.currentRound === pkRound && origIdx >= 0 && origIdx < (d.currentPickIndex || 0))) {
          return false;
        }
      }
    }
    return true;
  }

  transferDraftPick(origTeamId, pk, newOwnerTeamId) {
    if (!origTeamId || !pk || !newOwnerTeamId) return;
    this.draftPickOwnership = this.draftPickOwnership || {};
    this.draftPickOwnership[origTeamId] = this.draftPickOwnership[origTeamId] || {};
    this.draftPickOwnership[origTeamId][pk] = newOwnerTeamId;
    // 신인 드래프트 대기/진행 중 체결된 트레이드 지명권도 현재 드래프트 순번에 즉시 반영!
    if (this.phase === 'OFFSEASON' && this.offseason?.draft && !this.offseason.draft.completed) {
      this.syncActiveRookieDraftOrders();
    }
  }

  resetDraftPickOwnership() {
    this.draftPickOwnership = {};
  }

  // tradeHistory 기반으로 현재 드래프트 주기의 양도 지명권 자동 복원 (기존 세이브·구버전 트레이드 호환)
  reconcileDraftPickOwnership() {
    if (this.phase === 'OFFSEASON' && this.offseason?.draft?.completed) return;
    const targetDraftYear = (this.year || 2026) + 1;
    const validPicks = new Set(['1R', '2R', '3R']);
    const reconstructed = {};
    const chronological = [...(this.tradeHistory || [])].reverse();
    for (const tr of chronological) {
      if (!tr || !Array.isArray(tr.sides) || tr.sides.length < 2) continue;
      const matchesCycle = tr.draftTargetYear
        ? tr.draftTargetYear === targetDraftYear
        : tr.year === this.year;
      if (!matchesCycle) continue;
      const s0 = tr.sides[0];
      const s1 = tr.sides[1];
      if (!s0?.teamId || !s1?.teamId) continue;
      for (const pk of s0.picks || []) {
        if (!validPicks.has(pk)) continue;
        reconstructed[s1.teamId] = reconstructed[s1.teamId] || {};
        reconstructed[s1.teamId][pk] = s0.teamId;
      }
      for (const pk of s1.picks || []) {
        if (!validPicks.has(pk)) continue;
        reconstructed[s0.teamId] = reconstructed[s0.teamId] || {};
        reconstructed[s0.teamId][pk] = s1.teamId;
      }
    }
    for (const [origTid, pkMap] of Object.entries(this.draftPickOwnership || {})) {
      if (!pkMap || typeof pkMap !== 'object') continue;
      reconstructed[origTid] = reconstructed[origTid] || {};
      for (const [pk, ownerTid] of Object.entries(pkMap)) {
        if (validPicks.has(pk) && ownerTid) {
          reconstructed[origTid][pk] = ownerTid;
        }
      }
    }
    this.draftPickOwnership = reconstructed;
  }

  // 대기/진행 중인 신인 드래프트의 미지명 슬롯을 최신 지명권 소유권에 맞춰 실시간 재동기화
  syncActiveRookieDraftOrders() {
    const d = this.phase === 'OFFSEASON' ? this.offseason?.draft : null;
    if (!d || d.completed) return;
    const teamCount = this.teams?.length || 10;
    const baseNormalOrder = (Array.isArray(d.baseNormalOrder) && d.baseNormalOrder.length === teamCount)
      ? d.baseNormalOrder.slice()
      : (Array.isArray(d.normalOrder) && d.normalOrder.length === teamCount)
        ? d.normalOrder.slice()
        : ((this.prevSeasonStandingsOrder && this.prevSeasonStandingsOrder.length === teamCount)
            ? this.prevSeasonStandingsOrder.slice().reverse()
            : this.getStandings().map((t) => t.id).reverse());

    let baseRound1Order;
    if (Array.isArray(d.baseRound1Order) && d.baseRound1Order.length === teamCount) {
      baseRound1Order = d.baseRound1Order.slice();
    } else {
      baseRound1Order = baseNormalOrder.slice();
      const penalties = this.draftPickPenalties || {};
      for (const [tid, drop] of Object.entries(penalties)) {
        const idx = baseRound1Order.indexOf(tid);
        if (idx >= 0) {
          baseRound1Order.splice(idx, 1);
          const newIdx = Math.min(baseRound1Order.length, idx + drop);
          baseRound1Order.splice(newIdx, 0, tid);
        }
      }
    }

    const mapOwner = (arr, pk) => arr.map((tid) => this.getDraftPickOwner(tid, pk));
    const computedOrders = [
      mapOwner(baseRound1Order, '1R'),
      mapOwner(baseNormalOrder, '2R'),
      mapOwner(baseNormalOrder, '3R'),
      baseNormalOrder.slice(),
      baseNormalOrder.slice()
    ];

    const doneSlots = Math.max(
      d.history?.length || 0,
      ((d.currentRound || 1) - 1) * teamCount + (d.currentPickIndex || 0)
    );
    const mergedRoundOrders = computedOrders.map((roundArr, rIdx) =>
      roundArr.map((mappedTid, pIdx) => {
        const slot = rIdx * teamCount + pIdx;
        if (slot < doneSlots) {
          return d.history?.[slot]?.teamId || d.roundOrders?.[rIdx]?.[pIdx] || mappedTid;
        }
        return mappedTid;
      })
    );

    d.baseRound1Order = baseRound1Order;
    d.baseNormalOrder = baseNormalOrder;
    d.normalOrder = baseNormalOrder;
    d.roundOrders = mergedRoundOrders;
    d.round1Order = mergedRoundOrders[0];
    d.order = mergedRoundOrders[(d.currentRound || 1) - 1] || mergedRoundOrders[0];
    d.tradedPicksSynced = true;
  }

  extendPreFAPlayer(playerId, years, annualSalary) { return attemptPreFAExtension(this, playerId, years, annualSalary); }
  getFAInterest(player, opts) { return computeFAInterest(this, player, opts).interest; }
  bidFA(playerId, opts) { return bidOnFreeAgent(this, playerId, opts); }
  isFAMarketComplete() { return isFAMarketDone(this); }
  withdrawFromFA() { return withdrawUserFromFA(this); }
  attemptPreFAReSign(playerId, opts) { return attemptUserPreFAReSign(this, playerId, opts); }
  releasePreFAToMarket(playerId = null) { return releasePreFAReSignToMarket(this, playerId); }
  getTradeDeadlineDay() { return getTradeDeadlineDay(this); }
  isUserInCurrentPostseasonSeries() {
    const ps = this.postseasonState;
    if (!ps || ps.stage === 'DONE') return false;
    const ser = ps.stage === 'WC' ? ps.wc
      : ps.stage === 'SEMI' ? ps.semi
      : ps.stage === 'PO' ? ps.po
      : ps.stage === 'KS' ? ps.ks
      : (ps.series || null);
    if (!ser) return false;
    return ser.highId === this.userTeamId || ser.lowId === this.userTeamId;
  }
  resolveClubOption(playerId, exercise) {
    const list = this.offseason?.pendingClubOptions || [];
    const req = list.find((r) => r.playerId === playerId && !r.resolved);
    if (!req) return { ok: false, msg: '처리할 옵션 계약이 없습니다.' };
    req.resolved = true;
    const p = this.getPlayer(playerId);
    if (!p) return { ok: false, msg: '선수를 찾을 수 없습니다.' };
    const team = this.getTeam(this.userTeamId);
    if (exercise) {
      p.contractYears = req.plusYears;
      p.salary = req.salary;
      p.contractOption = null;
      this.addNews(`[옵션 실행] ${team?.short || ''}, ${p.name}의 +${req.plusYears}년 ${req.owner === 'MUTUAL' ? '상호' : '구단'} 옵션 실행! (연 ${(req.salary / 10000).toFixed(1)}억)`, 'gold');
      return { ok: true, msg: `${p.name} 선수의 +${req.plusYears}년 옵션을 실행했습니다.` };
    }
    p.contractOption = null;
    const salBench = this.getSalaryBenchmark();
    if (!p.isForeign && !p.isAsiaQuarter && p.serviceYears >= FA_SERVICE_YEARS) {
      p.prevTeamId = p.teamId;
      p.prevSalary = p.salary;
      p.teamId = null;
    if (!p.isForeign && !p.isAsiaQuarter) {
      // 시즌 중 방출된 국내 선수는 무소속으로 전환되어 오프시즌 무등급 FA 시장에 등록!
      p.releasedInSeason = true;
      p.prevTeamId = releaseTeamId;
      p.prevSalary = p.salary;
      p.contractYears = 0;
      p.contractDeal = null;
      p.pendingExtension = null;
      p.contractOption = null;
      if (this.captainsByTeam?.[releaseTeamId]) {
        const cap = this.captainsByTeam[releaseTeamId];
        if (cap.batterId === p.id) cap.batterId = null;
        if (cap.pitcherId === p.id) cap.pitcherId = null;
      }
      if (this.larryBirdByTeam?.[releaseTeamId] === p.id) delete this.larryBirdByTeam[releaseTeamId];
    }
      p.faCount = (p.faCount || 0) + 1;
      p.lastFaYear = this.year;
      p.faGrade = p.age >= 35 || p.faCount >= 3 ? 'C' : p.faCount === 2 ? 'B' : 'A';
      p.faGradeReason = '옵션 미실행 FA';
      p.askingSalary = Math.max(8000, Math.round(estimateFairSalary(p, { isFAMarket: true, benchmark: salBench }) * 0.98 / 1000) * 1000);
      p.askingYears = p.age <= 32 ? 3 : 2;
      this.offseason.preFAReSignList = this.offseason.preFAReSignList || [];
      if (!this.offseason.preFAReSignList.some((x) => x.id === p.id)) {
        this.offseason.preFAReSignList.push(p);
      }
      this.addNews(`[옵션 거절] ${team?.short || ''}, ${p.name}의 +${req.plusYears}년 옵션을 거절했습니다. (FA 자격 취득)`, 'normal');
      return { ok: true, msg: `${p.name} 선수의 +${req.plusYears}년 옵션을 거절했습니다. (FA 전환)` };
    }
    p.contractYears = 1;
    p.salary = estimateFairSalary(p, { benchmark: salBench });
    this.addNews(`[옵션 거절] ${team?.short || ''}, ${p.name}의 +${req.plusYears}년 옵션을 실행하지 않았습니다.`, 'normal');
    return { ok: true, msg: `${p.name} 선수의 +${req.plusYears}년 옵션을 거절했습니다.` };
  }

  prepareAIFAQueue() { return prepareAIFARoundQueue(this); }
  stepSingleAIFA() { return stepSingleAIFATeam(this); }
  passFATurn() { return stepAIFreeAgencyTurn(this); }

  // #5 & #24 프런트 'FA 예정' 탭: 실제 KBO FA 등급 기준(최근 3년 평균 연봉 순위 + 만 35세 신규 C + 재자격 상한 B + 3회차 C)
  getUpcomingFACandidates() {
    const allDom = this.players
      .filter((p) => p.teamId && !p.isForeign && !p.isAsiaQuarter)
      .map((p) => ({ p, avgSal3: getRecent3YrAvgSalary(p) }))
      .sort((a, b) => b.avgSal3 - a.avgSal3 || (b.p.salary || 0) - (a.p.salary || 0));
    const lgRank = new Map();
    allDom.forEach(({ p }, idx) => lgRank.set(p.id, idx + 1));
    const tmRank = new Map();
    for (const t of this.teams) {
      allDom.filter(({ p }) => p.teamId === t.id).forEach(({ p }, idx) => tmRank.set(p.id, idx + 1));
    }

    const list = [];
    for (const { p } of allDom) {
      // 비FA 다년 연장계약이 확정된 선수는 FA 예정에서 제외!
      if (p.pendingExtension) continue;
      // 실제 KBO 4년 FA 재자격 쿨타임 적용
      const faCooldownOk = (p.faCount || 0) === 0 || (this.year - (p.lastFaYear || p.faSignedYear || 0)) >= 4;
      if (!faCooldownOk) continue;

      const wasDeferred = p.deferredFAYear === this.year - 1 || p.deferredFAYear === this.year;
      // 정규시즌 중에는 아직 serviceYears++ 전이므로 (FA_SERVICE_YEARS - 1) 이상 + 잔여 계약 1년 이하
      const eligibleAfterSeason = p.serviceYears >= (FA_SERVICE_YEARS - 1) && p.contractYears <= 1;
      if (!wasDeferred && !eligibleAfterSeason) continue;

      const ovr = calcOVR(p);
      const curWar = p.stats?.war || 0;
      const curPlayed = isPitcher(p.pos) ? (p.stats?.pg || 0) : (p.stats?.g || 0);
      if (ovr < 63 && curWar < 0.6 && curPlayed < (isPitcher(p.pos) ? 18 : 55)) continue;

      const tR = tmRank.get(p.id) || 30;
      const lR = lgRank.get(p.id) || 150;
      const nextAge = p.age + 1;
      const nextFaCount = (p.faCount || 0) + 1;
      const gradeRes = computeKBOFAGrade(tR, lR, nextAge, nextFaCount, p.prevFaGrade || p.faGrade || null);

      list.push({
        player: p,
        ovr,
        expectedGrade: gradeRes.grade,
        gradeReason: gradeRes.reason,
        wasDeferred,
        isMyTeam: p.teamId === this.userTeamId
      });
    }
    list.sort((a, b) => b.ovr - a.ovr || (b.player.stats?.war || 0) - (a.player.stats?.war || 0));
    return list;
  }

  // #16 명예의 전당 / 영구결번 직접 선정 액션
  finalizeAwardsForHofReview() {
    if (!this.offseason?.archivedDone) {
      this._finalizeAwardsAndArchive();
    }
  }

  togglePendingHof(playerId, kind = 'hof') {
    const cands = this.offseason?.pendingHofCandidates || [];
    const c = cands.find((x) => x.id === playerId);
    if (!c || this.offseason?.hofSelectionCommitted) return { ok: false, msg: '변경할 수 없습니다.' };
    if (kind === 'ret') {
      c.selectedRetNum = !c.selectedRetNum;
    } else {
      c.selectedHof = !c.selectedHof;
    }
    return { ok: true };
  }

  confirmManualHofSelection() {
    const res = commitManualHofAndRetired(this);
    return { ok: true, msg: `명예의 전당 ${res.hofCount}명 · 영구결번 ${res.retCount}명 선정을 확정했습니다!` };
  }

  // #18 포스팅 해외 진출 선수 원소속 복귀 승인/포기
  resolvePostingReturnOffer(playerId, accept) {
    const list = this.offseason?.postingReturnOffers || [];
    const req = list.find((r) => r.playerId === playerId && !r.resolved);
    if (!req) return { ok: false, msg: '처리할 복귀 요청이 없습니다.' };
    const p = req.player;
    if (accept) {
      const myCount = this.getTeamPlayers(this.userTeamId).length;
      if (myCount >= ROSTER_MAX_LIMIT) {
        return {
          ok: false, needsTrim: true, needed: myCount + 1 - ROSTER_MAX_LIMIT,
          playerName: p.name, playerPos: p.pos,
          msg: `로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)에 도달했습니다. 방출할 선수를 선택하거나 복귀를 포기하세요.`
        };
      }
      req.resolved = true;
      p.teamId = this.userTeamId;
      p.isOverseasKorean = false;
      p.salary = req.salary;
      p.contractYears = req.years;
      p.stats = createEmptyStats(this.year + 1, this.userTeamId);
      const retTot = req.salary * req.years;
      p.contractDeal = { type: 'FA', signedYear: this.year, startYear: this.year + 1, totalYears: req.years, annualSalary: req.salary, totalValue: retTot };
      if (!this.players.some((x) => x.id === p.id)) this.players.push(p);
      this.recordContractHigh(p, req.salary, retTot, { isNewDeal: true, years: req.years });
      this.addNews(`[포스팅 원소속 복귀] ${this.getTeam(this.userTeamId).fullName}, ${p.name}(${p.pos})과 ${req.years}년 총액 ${(retTot / 10000).toFixed(1)}억 원 복귀 계약!`, 'gold');
      return { ok: true, msg: `${p.name} 선수가 원소속팀으로 복귀 계약을 체결했습니다!` };
    }
    req.resolved = true;
    // 보류권 포기 시 자유 FA 시장 합류
    p.teamId = null;
    if (!p.isForeign && !p.isAsiaQuarter) {
      // 시즌 중 방출된 국내 선수는 무소속으로 전환되어 오프시즌 무등급 FA 시장에 등록!
      p.releasedInSeason = true;
      p.prevTeamId = releaseTeamId;
      p.prevSalary = p.salary;
      p.contractYears = 0;
      p.contractDeal = null;
      p.pendingExtension = null;
      p.contractOption = null;
      if (this.captainsByTeam?.[releaseTeamId]) {
        const cap = this.captainsByTeam[releaseTeamId];
        if (cap.batterId === p.id) cap.batterId = null;
        if (cap.pitcherId === p.id) cap.pitcherId = null;
      }
      if (this.larryBirdByTeam?.[releaseTeamId] === p.id) delete this.larryBirdByTeam[releaseTeamId];
    }
    p.prevTeamId = null;
    p.faGrade = 'C';
    p.faGradeReason = '포스팅 보류권 포기 · 자유 FA';
    if (!this.players.some((x) => x.id === p.id)) this.players.push(p);
    this.offseason.faPool = this.offseason.faPool || [];
    this.offseason.faPool.push(p);
    return { ok: true, msg: `${p.name} 선수의 보류권을 포기했습니다. (FA 시장 합류)` };
  }

  // #21 타 구단 역트레이드 제안 응답
  respondIncomingTradeOffer(offerId, accept) {
    return resolveIncomingAITradeOffer(this, offerId, accept);
  }
  startTradeNegotiation(opts) { return submitTradeNegotiation(this, opts); }
  completeTradeNegotiation(negId, acceptCounter = false) {
    const neg = (this.pendingTrades || []).find((n) => n.id === negId);
    if (neg && ['ACCEPTED', 'COUNTER'].includes(neg.status)) {
      const co = acceptCounter ? neg.counterOffer : null;
      const outIds = [...(neg.userPlayerIds || [])];
      if (acceptCounter && co?.type === 'PLAYER' && co.addPlayerId && !outIds.includes(co.addPlayerId)) {
        outIds.push(co.addPlayerId);
      }
      const inCount = (neg.partnerPlayerIds?.length || 0) + (neg.thirdPlayerIds?.length || 0);
      const netAdd = inCount - outIds.length;
      const myCount = this.getTeamPlayers(this.userTeamId).length;
      if (netAdd > 0 && myCount + netAdd > ROSTER_MAX_LIMIT) {
        return {
          ok: false,
          needsTrim: true,
          needed: myCount + netAdd - ROSTER_MAX_LIMIT,
          playerName: `${this.getTeam(neg.partnerId)?.short || ''} 트레이드 영입`,
          playerPos: 'TR',
          msg: `트레이드 체결 시 로스터가 최대 정원(${ROSTER_MAX_LIMIT}명)을 초과합니다. 먼저 방출할 선수를 선택하거나 체결을 포기하세요.`
        };
      }
    }
    return finalizeAcceptedTrade(this, negId, acceptCounter);
  }
  cancelTradeNegotiation(negId) {
    this.pendingTrades = (this.pendingTrades || []).filter((n) => n.id !== negId);
  }

  // Admin-mode instant full season skip
  fastForwardFullSeason() {
    if (this.phase === 'REGULAR') this.simulateDaysInstant(this.seasonGames);
    if (this.phase === 'POSTSEASON') {
      this.finishPostseasonInstant();
      this.beginOffseason();
    }
    while (this.phase === 'OFFSEASON') {
      const stepId = OFFSEASON_PHASES[this.offseasonStep]?.id;
      if (stepId === 'GM_OFFERS' && this.offseason.gmReview?.fired && this.offseason.gmReview.offers.length > 0) {
        this.acceptGMOffer(this.offseason.gmReview.offers[0].teamId);
      }
      if (stepId === 'MANAGER_MARKET') {
        const curMgr = this.getTeamManager(this.userTeamId);
        if (!curMgr) {
          const freeMgrs = this.managers.filter((m) => !m.teamId).sort((a, b) => (b.tactics + b.dev) - (a.tactics + a.dev));
          if (freeMgrs[0]) this.hireManager(freeMgrs[0].id);
        } else if ((curMgr.contractYears || 0) <= 0) {
          this.renewCurrentManager();
        }
      }
      if (stepId === 'FOREIGN_SCOUT') {
        // 포스팅 해외파 복귀 요청 자동 처리 (로스터 여유 시 원소속 복귀 계약, 정원 초과 시 FA 합류 -> 선수 증발 방지!)
        for (const req of this.offseason.postingReturnOffers || []) {
          if (req.resolved) continue;
          const res = this.resolvePostingReturnOffer(req.playerId, true);
          if (!res.ok) this.resolvePostingReturnOffer(req.playerId, false);
        }
        const curF = this.getTeamPlayers(this.userTeamId).filter((p) => p.isForeign);
        const salBench = this.getSalaryBenchmark();
        for (const f of curF) { f.salary = estimateFairSalary(f, { benchmark: salBench }); f.contractYears = 1; }
        for (const cand of [...(this.foreignPool || [])]) {
          if (this.getTeamPlayers(this.userTeamId).filter((p) => p.isForeign).length >= FOREIGN_LIMIT) break;
          this.signForeignPlayer(cand.id);
        }
        if (this.getTeamPlayers(this.userTeamId).filter((p) => p.isAsiaQuarter).length < 1 && (this.asiaQuarterPool?.length || 0) > 0) {
          this.signAsiaQuarterPlayer(this.asiaQuarterPool[0].id);
        }
      }
      if (stepId === 'ROSTER_FINANCE' || stepId === 'SPRING_CAMP') {
        // 고속 스킵 중 주장이 은퇴/FA로 공석이 되었을 때 1군 국내 최고 선수로 자동 임시 선임
        this.getTeamDepthChart(this.userTeamId);
        const caps = this.getTeamCaptains(this.userTeamId);
        const dom1 = this.getTeamPlayers(this.userTeamId)
          .filter((p) => !p.isForeign && !p.isAsiaQuarter && p.rosterLevel === 1)
          .sort((a, b) => calcOVR(b) - calcOVR(a));
        if (!caps.batter) {
          const b = dom1.find((p) => !isPitcher(p.pos));
          if (b) this.setTeamCaptain(b.id);
        }
        if (!caps.pitcher) {
          const pt = dom1.find((p) => isPitcher(p.pos));
          if (pt) this.setTeamCaptain(pt.id);
        }
      }
      this.nextOffseasonStep();
    }
  }

  // --- Records, Max Contracts & Top 100 Query Engine ---
  // 역대 트레이드에서 교환된 지명권(1R/2R/3R)으로 실제 지명된 선수 조회 (신규 직접 기록 + 기존 세이브 소급 매칭)
  resolveTradePickPlayer(tr, sd, pk) {
    if (!tr || !sd || !pk) return null;
    if (sd.pickPlayers?.[pk]?.id) {
      const saved = sd.pickPlayers[pk];
      if (this.getPlayer(saved.id)) return saved;
    }
    const roundNum = pk === '1R' ? 1 : pk === '2R' ? 2 : pk === '3R' ? 3 : 0;
    if (!roundNum || !sd.teamId) return null;
    const targetYear = tr.draftTargetYear || ((tr.year || 2026) + 1);
    const draftOccurred = this.year >= targetYear
      || (this.phase === 'OFFSEASON' && (this.year + 1) === targetYear && (this.offseason?.draft?.history?.length || 0) > 0);
    if (!draftOccurred) return null;

    const sides = tr.sides || [];
    const origTeamId = sides[0] === sd ? sides[1]?.teamId : (sides[1] === sd ? sides[0]?.teamId : null);
    const allPool = [...(this.players || []), ...(this.careerArchive || [])];
    const teamShort = this.getTeam(sd.teamId)?.short || sd.teamShort || '';
    const matches = allPool.filter((p) => {
      if (!p || Number(p.draftYear) !== targetYear) return false;
      const rOk = Number(p.draftRound) === roundNum || String(p.entryPath || '').includes(`${roundNum}라운드`);
      if (!rOk) return false;
      if (p.draftTeamId) return p.draftTeamId === sd.teamId;
      return teamShort && String(p.entryPath || '').includes(`(${teamShort})`);
    });
    if (matches.length === 0) return null;

    let chosen = null;
    if (origTeamId) {
      chosen = matches.find((p) => p.draftOrigTeamId === origTeamId) || null;
    }
    if (!chosen && matches.length === 1) {
      chosen = matches[0];
    } else if (!chosen && matches.length > 1) {
      // 같은 라운드에 여러 픽(자기 픽 + 트레이드 픽)을 뽑은 기존 세이브: 트레이드 순번 기준 안정적 매칭
      const getPickNo = (p) => {
        const m = String(p.entryPath || '').match(/(\d+)순위/);
        return m ? Number(m[1]) : 999;
      };
      const sorted = matches.slice().sort((a, b) => getPickNo(a) - getPickNo(b));
      const sameRoundTrades = (this.tradeHistory || []).filter((other) => {
        const oYr = other?.draftTargetYear || ((other?.year || 2026) + 1);
        if (oYr !== targetYear) return false;
        return (other.sides || []).some((os) => os?.teamId === sd.teamId && (os.picks || []).includes(pk));
      });
      const idxInTrades = Math.max(0, sameRoundTrades.indexOf(tr));
      // 자기 픽을 보유 중이면 0번이 아닌 뒤쪽 슬롯 또는 순번 매칭
      const pickIdx = Math.min(sorted.length - 1, idxInTrades);
      chosen = sorted[pickIdx] || sorted[0];
    }
    if (!chosen) return null;
    return { id: chosen.id, name: chosen.name, pos: chosen.pos, draftYear: targetYear, round: roundNum };
  }

  recordTradeHistory({ isAIOnly = false, sides = [] } = {}) {
    this.tradeHistory = this.tradeHistory || [];
    const teamIds = [...new Set(sides.map((s) => s.teamId).filter(Boolean))];
    const draftTargetYear = (this.phase === 'OFFSEASON' && this.offseason?.draft?.completed)
      ? (this.year + 2)
      : (this.year + 1);
    this.tradeHistory.unshift({
      id: this.nextId('TRH'),
      year: this.year,
      day: this.currentDay || 0,
      phase: this.phase,
      draftTargetYear,
      isAIOnly: Boolean(isAIOnly),
      teamIds,
      sides
    });
    if (this.tradeHistory.length > 600) this.tradeHistory.length = 600;
  }

  recordContractHigh(p, annualSalary, totalValue, { isNewDeal = false, years = 0 } = {}) {
    if (!p || p.isForeign || p.isAsiaQuarter) return; // 외국인·아시아쿼터는 역대 최고 연봉/총액 후보 제외!
    if (!annualSalary || annualSalary < 10000) return;
    const tShort = this.getTeam(p.teamId)?.short || '';
    if (!tShort) return; // 소속 구단이 없는(방출/무소속) 상태 기록 차단!
    this.maxContracts = this.maxContracts || { maxSalary: [], maxTotal: [] };

    // 1) 역대 최고 연봉: 동일 선수는 커리어 최고 연봉 1건만 유지 (동일 금액은 최초 달성 연도 유지 -> TOP 5 중복 없이 표시!)
    const salArr = this.maxContracts.maxSalary;
    const prevSal = salArr.find((x) => x.playerId === p.id);
    if (prevSal) {
      if (annualSalary > (prevSal.val || 0) + 499) {
        prevSal.val = annualSalary;
        prevSal.year = this.year;
        prevSal.teamShort = tShort;
        prevSal.name = p.name;
        prevSal.pos = p.pos;
      } else if (Math.abs((prevSal.val || 0) - annualSalary) < 500) {
        if (!prevSal.teamShort) prevSal.teamShort = tShort;
        if (this.year < (prevSal.year || 9999)) prevSal.year = this.year;
      }
    } else {
      salArr.push({ playerId: p.id, name: p.name, pos: p.pos, teamShort: tShort, year: this.year, val: annualSalary });
    }
    salArr.sort((a, b) => (b.val || 0) - (a.val || 0) || (a.year || 0) - (b.year || 0));
    if (salArr.length > 30) salArr.length = 30;

    // 2) 역대 최고 계약 총액: 신규 계약 체결(isNewDeal) 시에만 기록 (매년 시즌 개막 시 잔여 계약금 반복 등록 원천 차단!)
    // 동일 선수라도 다른 연도에 실제로 새 대형 계약을 다시 체결한 경우(동일 금액·감액 포함)는 모두 별도 기록으로 보존!
    if (isNewDeal && totalValue >= 10000) {
      const totArr = this.maxContracts.maxTotal;
      const dealYears = Math.max(1, Number(years) || Number(p.contractDeal?.totalYears) || Number(p.pendingExtension?.years) || Number(p.contractYears) || 1);
      const sameYear = totArr.find((x) => x.playerId === p.id && x.year === this.year);
      if (sameYear) {
        if (totalValue > (sameYear.val || 0)) {
          sameYear.val = totalValue;
          sameYear.teamShort = tShort;
          sameYear.years = Math.max(sameYear.years || 1, dealYears);
        }
        if (!sameYear.teamShort) sameYear.teamShort = tShort;
        sameYear.isNewDeal = true;
      } else {
        totArr.push({ playerId: p.id, name: p.name, pos: p.pos, teamShort: tShort, year: this.year, val: totalValue, years: dealYears, isNewDeal: true });
      }
      totArr.sort((a, b) => (b.val || 0) - (a.val || 0) || (a.year || 0) - (b.year || 0));
      if (totArr.length > 30) totArr.length = 30;
    }
  }

  // 기존 세이브의 역대 최고 연봉/총액 데이터 정화 + 국내 선수 전체 연봉 기록 백필 + 동일 계약 잔여기간 중복 제거!
  sanitizeMaxContracts() {
    this.maxContracts = this.maxContracts || { maxSalary: [], maxTotal: [] };

    const allDom = [];
    const seenPid = new Set();
    for (const list of [this.players, this.retiredPlayers, this.overseasKoreans]) {
      for (const p of list || []) {
        if (!p || !p.id || seenPid.has(p.id)) continue;
        seenPid.add(p.id);
        if (p.isForeign || p.isAsiaQuarter) continue;
        allDom.push(p);
      }
    }

    const resolveTeamShort = (p, year, rawShort) => {
      const s = String(rawShort || '').trim();
      if (s) return s;
      if (!p) return '';
      const histMatch = (p.history || []).find((h) => Number(h.year) === Number(year) && !h.isOverseas && h.teamId)
        || (p.history || []).find((h) => Number(h.year) === Number(year) + 1 && !h.isOverseas && h.teamId);
      const tid = histMatch?.teamId || p.teamId || p.primaryTeamId;
      return tid ? (this.getTeam(tid)?.short || '') : '';
    };

    const getKboSalaryAt = (p, yr) => {
      if (!p) return 0;
      const h = (p.history || []).find((x) => Number(x.year) === Number(yr) && !x.isOverseas);
      if (h && Number(h.salary) > 0) return Number(h.salary);
      if (Number(yr) === Number(this.year) && p.teamId && !p.retired && Number(p.salary) > 0) return Number(p.salary);
      return 0;
    };

    // 1) 역대 최고 연봉: 기존 국내 기록 + 전체 국내 선수 KBO 커리어/현재 연봉 스캔 (선수당 커리어 최고 1건, 항상 풀 TOP 5 보장!)
    const salMap = new Map();
    const putSal = (playerId, name, pos, teamShort, year, val) => {
      if (!playerId || !teamShort || !(val >= 10000)) return;
      const prev = salMap.get(playerId);
      if (!prev) {
        salMap.set(playerId, { playerId, name, pos, teamShort, year, val });
      } else if (val > (prev.val || 0) + 499) {
        salMap.set(playerId, { playerId, name: name || prev.name, pos: pos || prev.pos, teamShort, year, val });
      } else if (Math.abs((prev.val || 0) - val) < 500 && year < (prev.year || 9999)) {
        prev.year = year;
        prev.teamShort = teamShort || prev.teamShort;
      }
    };

    for (const item of this.maxContracts.maxSalary || []) {
      if (!item || !item.playerId || !(item.val >= 10000)) continue;
      const p = this.getPlayer(item.playerId);
      if (p && (p.isForeign || p.isAsiaQuarter)) continue;
      if (!p && /\s/.test(String(item.name || '').trim())) continue;
      const tShort = resolveTeamShort(p, item.year, item.teamShort);
      if (!tShort) continue;
      putSal(item.playerId, p?.name || item.name, p?.pos || item.pos, tShort, item.year, item.val);
    }

    for (const p of allDom) {
      for (const h of p.history || []) {
        if (!h || h.isOverseas || !(Number(h.salary) >= 10000)) continue;
        const tShort = resolveTeamShort(p, h.year, h.teamId ? (this.getTeam(h.teamId)?.short || '') : '');
        if (tShort) putSal(p.id, p.name, p.pos, tShort, Number(h.year), Number(h.salary));
      }
      if (p.teamId && !p.retired && Number(p.salary) >= 10000) {
        const tShort = this.getTeam(p.teamId)?.short || '';
        if (tShort) putSal(p.id, p.name, p.pos, tShort, this.year, Number(p.salary));
      }
      if (p.contractDeal && Number(p.contractDeal.annualSalary) >= 10000) {
        const yr = Number(p.contractDeal.signedYear) || this.year;
        const tShort = resolveTeamShort(p, yr, '');
        if (tShort) putSal(p.id, p.name, p.pos, tShort, yr, Number(p.contractDeal.annualSalary));
      }
      if (p.pendingExtension && Number(p.pendingExtension.annualSalary) >= 10000) {
        const yr = Number(p.pendingExtension.signedYear) || this.year;
        const tShort = resolveTeamShort(p, yr, '');
        if (tShort) putSal(p.id, p.name, p.pos, tShort, yr, Number(p.pendingExtension.annualSalary));
      }
    }

    this.maxContracts.maxSalary = [...salMap.values()]
      .sort((a, b) => (b.val || 0) - (a.val || 0) || (a.year || 0) - (b.year || 0))
      .slice(0, 30);

    // 2) 역대 최고 계약 총액: 외국인/빈구단 제거 + 동일 다년계약 잔여연차(예: 2032 5년 71.5억 -> 2034 잔여 4년 57.2억) 중복 완벽 제거!
    const rawTot = [];
    for (const item of this.maxContracts.maxTotal || []) {
      if (!item || !item.playerId || !(item.val >= 10000)) continue;
      const p = this.getPlayer(item.playerId);
      if (p && (p.isForeign || p.isAsiaQuarter)) continue;
      if (!p && /\s/.test(String(item.name || '').trim())) continue;
      const tShort = resolveTeamShort(p, item.year, item.teamShort);
      if (!tShort) continue;
      rawTot.push({
        playerId: item.playerId,
        name: p?.name || item.name,
        pos: p?.pos || item.pos,
        teamShort: tShort,
        year: Number(item.year) || this.year,
        val: Number(item.val),
        years: Number(item.years) || 0,
        isNewDeal: Boolean(item.isNewDeal)
      });
    }

    // 현재 유효한 다년계약/연장계약 메타데이터도 누락 없이 보강
    for (const p of allDom) {
      if (p.contractDeal && Number(p.contractDeal.totalYears) >= 2 && Number(p.contractDeal.totalValue) >= 10000) {
        const yr = Number(p.contractDeal.signedYear) || this.year;
        const tShort = resolveTeamShort(p, yr, '');
        if (tShort) {
          rawTot.push({
            playerId: p.id, name: p.name, pos: p.pos, teamShort: tShort,
            year: yr, val: Number(p.contractDeal.totalValue), years: Number(p.contractDeal.totalYears), isNewDeal: true
          });
        }
      }
      if (p.pendingExtension && Number(p.pendingExtension.years) >= 2 && Number(p.pendingExtension.annualSalary) >= 10000) {
        const yr = Number(p.pendingExtension.signedYear) || this.year;
        const tShort = resolveTeamShort(p, yr, '');
        if (tShort) {
          rawTot.push({
            playerId: p.id, name: p.name, pos: p.pos, teamShort: tShort,
            year: yr, val: Number(p.pendingExtension.annualSalary) * Number(p.pendingExtension.years), years: Number(p.pendingExtension.years), isNewDeal: true
          });
        }
      }
    }

    const byPlayer = new Map();
    for (const item of rawTot) {
      if (!byPlayer.has(item.playerId)) byPlayer.set(item.playerId, []);
      byPlayer.get(item.playerId).push(item);
    }

    const isSameContractEcho = (prev, cur, p) => {
      if (cur.year === prev.year) return true;
      const dy = cur.year - prev.year;
      if (dy <= 0) return false;

      // 실제 신규 체결(isNewDeal)로 기록된 서로 다른 연도의 계약은 금액이 같거나 작더라도 별도 계약으로 100% 보존!
      if (cur.isNewDeal) return false;

      // 이하: 구버전(isNewDeal 플래그 없는) 세이브에서 시즌 개막 시 중복 적재된 잔여 연차 기록만 정화
      if (Math.abs(cur.val - prev.val) < 500 && dy <= 6) return true;

      if (cur.val <= prev.val + 500) {
        // (a) 히스토리 연봉이 동일하면 같은 다년계약의 잔여 연차 기록
        const salCur = getKboSalaryAt(p, cur.year);
        const salPrev0 = getKboSalaryAt(p, prev.year);
        const salPrev1 = getKboSalaryAt(p, prev.year + 1);
        if (salCur > 0 && dy <= 8 && ((salPrev0 > 0 && Math.abs(salCur - salPrev0) < 500) || (salPrev1 > 0 && Math.abs(salCur - salPrev1) < 500))) {
          return true;
        }
        // (b) 기존 총액의 (k2 / k1) 비례 잔여 금액 패턴 감지 (예: 5년 71.5억 -> 잔여 4년 57.2억)
        for (let k1 = 2; k1 <= 10; k1++) {
          for (let k2 = 1; k2 < k1; k2++) {
            const expected = prev.val * (k2 / k1);
            if (Math.abs(cur.val - expected) <= Math.max(1500, prev.val * 0.02) && dy <= (k1 - k2) + 2) {
              return true;
            }
          }
        }
        // (c) 계약 기간(prev.years) 내 비신규 기록 차단
        if (prev.years >= 2 && dy <= prev.years) return true;
        // (d) 구버전 6년 이내 감액 기록: 실제 새 연봉 인상/변동 근거가 없으면 동일 계약 잔여분으로 판정
        if (dy <= 6) {
          const salCurNext = getKboSalaryAt(p, cur.year + 1);
          const hasDistinctNewDealSalary = salPrev1 > 0 && salCurNext > 0 && Math.abs(salCurNext - salPrev1) >= 1000 && Math.abs(salCurNext - salPrev0) >= 1000;
          if (!hasDistinctNewDealSalary) return true;
        }
      }
      return false;
    };

    const cleanedTot = [];
    for (const [pid, items] of byPlayer.entries()) {
      const p = this.getPlayer(pid);
      items.sort((a, b) => a.year - b.year || b.val - a.val);
      const kept = [];
      for (const cur of items) {
        const match = kept.find((prev) => isSameContractEcho(prev, cur, p));
        if (match) {
          if (cur.year === match.year && cur.val > match.val) {
            match.val = cur.val;
            match.years = Math.max(match.years || 0, cur.years || 0);
            match.isNewDeal = match.isNewDeal || cur.isNewDeal;
          } else if (cur.isNewDeal && !match.isNewDeal && Math.abs(cur.val - match.val) < 500) {
            match.isNewDeal = true;
            match.years = Math.max(match.years || 0, cur.years || 0);
          }
          continue;
        }
        kept.push(cur);
      }
      cleanedTot.push(...kept);
    }

    this.maxContracts.maxTotal = cleanedTot
      .sort((a, b) => (b.val || 0) - (a.val || 0) || (a.year || 0) - (b.year || 0))
      .slice(0, 30);
  }

  // #17 최근 3년간 외부 FA 영입 횟수 추적 및 FA 우선순위 산출
  recordExternalFASigning(teamId, playerId) {
    if (!teamId) return;
    this.externalFaHistory = this.externalFaHistory || [];
    this.externalFaHistory.push({ year: this.year, teamId, playerId });
    this.externalFaHistory = this.externalFaHistory.filter((e) => e.year >= this.year - 5);
  }

  getRecentExternalFACount(teamId, windowYears = 3) {
    const minYr = this.year - (windowYears - 1);
    return (this.externalFaHistory || []).filter((e) => e.teamId === teamId && e.year >= minYr).length;
  }

  getFAPriorityOrder() {
    const prevOrder = this.prevSeasonStandingsOrder?.length === this.teams.length
      ? this.prevSeasonStandingsOrder
      : this.getStandings().map((t) => t.id);
    const reverseRank = new Map();
    prevOrder.slice().reverse().forEach((tid, idx) => reverseRank.set(tid, idx));
    return [...this.teams]
      .sort((a, b) => {
        const diff = this.getRecentExternalFACount(a.id, 3) - this.getRecentExternalFACount(b.id, 3);
        if (diff !== 0) return diff;
        return (reverseRank.get(a.id) ?? 99) - (reverseRank.get(b.id) ?? 99);
      })
      .map((t) => t.id);
  }

  // #9 여러 구단을 뛴 선수의 대표 구단 산출 (가장 오래 뛴 팀 또는 짧아도 크게 활약한 팀)
  getBestPrimaryTeamId(obj) {
    if (!obj) return null;
    const tc = obj.teamCareers || {};
    const hist = (obj.history || []).filter((h) => !h.isOverseas && h.teamId);
    const teamIds = new Set([
      ...(obj.teamsPlayed || []),
      ...Object.keys(tc),
      ...hist.map((h) => h.teamId)
    ].filter(Boolean));
    if (teamIds.size === 0) return obj.primaryTeamId || obj.teamId || null;

    let bestId = null;
    let bestScore = -Infinity;
    for (const tid of teamIds) {
      const st = tc[tid] || {};
      const seasons = hist.filter((h) => h.teamId === tid).length;
      const games = (st.g || 0) + (st.pg || 0);
      const war = Number(st.war || 0);
      const score = seasons * 2.8 + war * 1.45 + games * 0.015;
      if (score > bestScore) {
        bestScore = score;
        bestId = tid;
      }
    }
    return bestId || obj.primaryTeamId || obj.teamsPlayed?.[0] || null;
  }

  // 역대 리더보드 라인업/시상/골든글러브/명전/영구결번/TOP 100/구단베스트/대기록/국대로스터/출신감독 등
  // 어디든 한 번이라도 기록된 모든 선수 ID를 전수 수집
  collectAllRecordedPlayerIds() {
    const ids = new Set();
    const add = (id) => { if (id) ids.add(id); };

    // 1) 명예의 전당 & 영구결번
    for (const h of this.hof || []) add(h?.id);
    for (const r of this.retiredNumbers || []) add(r?.playerId);

    // 2) 역대 시즌 아카이브 (MVP, 신인왕, 재기상, PS/KS MVP, 타이틀, 골든글러브/수비상, 포토리더, 10개 구단 라인업/로테이션/불펜/마무리)
    for (const h of this.leagueHistory || []) {
      add(h?.mvp?.id);
      add(h?.roy?.id);
      add(h?.mip?.id);
      add(h?.comeback?.id);
      add(h?.loveGG?.id);
      add(h?.fairPlay?.id);
      add(h?.choiDongWon?.id);
      add(h?.jangHyoJo?.id);
      add(h?.reliever?.id);
      add(h?.platinum?.id);
      add(h?.psMvp?.id);
      add(h?.ksMvp?.id);
      if (h?.titles && typeof h.titles === 'object') {
        for (const t of Object.values(h.titles)) add(t?.id);
      }
      for (const pa of h?.positionAwards || []) {
        add(pa?.selected?.id);
        add(pa?.id);
      }
      for (const lc of h?.leaderCards || []) {
        add(lc?.id);
        for (const r of lc?.runnersUp || []) add(r?.id);
      }
      if (h?.teamLineups && typeof h.teamLineups === 'object') {
        for (const tl of Object.values(h.teamLineups)) {
          for (const b of tl?.batters || []) add(b?.id);
          for (const sp of tl?.rotation || []) add(sp?.id);
          for (const rp of tl?.bullpen || []) add(rp?.id);
          add(tl?.closer?.id);
        }
      }
    }

    // 3) 단일시즌 TOP 100 아카이브 & 역대 1위 기록
    for (const r of this.seasonRecordsArchive || []) add(r?.playerId);
    for (const bucket of ['season', 'career']) {
      for (const rec of Object.values(this.records?.[bucket] || {})) add(rec?.playerId);
    }

    // 4) 노히트노런 / 사이클링히트 / 기타 대기록 / 역대 최고 연봉·총액 계약 / 역대 트레이드 기록
    for (const e of this.noHitters || []) add(e?.playerId);
    for (const e of this.cycles || []) add(e?.playerId);
    for (const r of Object.values(this.miscRecords || {})) add(r?.playerId);
    for (const c of this.maxContracts?.maxSalary || []) add(c?.playerId);
    for (const c of this.maxContracts?.maxTotal || []) add(c?.playerId);
    for (const tr of this.tradeHistory || []) {
      for (const sd of tr?.sides || []) {
        for (const rp of sd?.received || []) add(rp?.id);
        for (const pp of Object.values(sd?.pickPlayers || {})) add(pp?.id);
      }
    }

    // 5) 구단별 최고 시즌 & 올타임 베스트 라인업/로테이션
    for (const tb of Object.values(this.teamBestSeason || {})) {
      for (const b of tb?.lineup || []) add(b?.id);
      for (const sp of tb?.rotation || []) add(sp?.id);
    }
    for (const ta of Object.values(this.teamBestAllTime || {})) {
      for (const b of Object.values(ta?.batters || {})) add(b?.id);
      for (const sp of ta?.sp || []) add(sp?.id);
    }

    // 6) 국가대표 국제대회 & 올스타전 역대 로스터 · MVP
    for (const asg of this.allStarHistory || []) {
      add(asg?.mvp?.id);
      for (const x of [...(asg?.dreamBest12 || []), ...(asg?.dreamCoaches || []), ...(asg?.nanumBest12 || []), ...(asg?.nanumCoaches || [])]) {
        add(x?.id);
      }
    }
    for (const ih of this.internationalHistory || []) {
      add(ih?.mvp?.id);
      for (const rp of ih?.roster || []) add(rp?.id);
      for (const m of ih?.matches || []) {
        for (const b of m?.awayBatters || []) if (!b?.isWorld) add(b?.id);
        for (const p of m?.awayPitchers || []) if (!p?.isWorld) add(p?.id);
      }
    }

    // 7) KBO 선수 출신 감독 & 신인 감독 데뷔 대기 후보
    for (const m of this.managers || []) add(m?.formerPlayerId);
    for (const c of this.retiredManagerCandidates || []) add(c?.playerId);

    // 8) 현재 스토브리그 시상식/국대/명전 심사 대기(3년 유예 기간) 참조 선수 보호
    if (this.offseason?.awards?.selected) {
      for (const s of Object.values(this.offseason.awards.selected)) add(s?.id);
    }
    for (const pa of this.offseason?.awards?.positionAwards || []) add(pa?.selected?.id);
    for (const c of this.offseason?.pendingHofCandidates || []) add(c?.id);
    for (const id of this.offseason?.nationalTeam?.rosterIds || []) add(id);
    const evalHofSet = new Set(this.hofEvaluatedIds || []);
    for (const a of this.careerArchive || []) {
      if (!a?.id || evalHofSet.has(a.id)) continue;
      const kboLen = (a.history || []).filter((h) => !h.isOverseas).length;
      if ((a.career?.war || 0) >= 10 || kboLen >= 4) add(a.id);
    }

    // 9) 통산 TOP 100 (현역+은퇴 통합 기준, 실제 TOP 100 화면에 노출되는 은퇴 선수만 보존)
    const arch = this.careerArchive || [];
    if (arch.length > 0) {
      const combined = [
        ...(this.players || []).map((p) => ({ id: p.id, pos: p.pos, career: p.career || {}, active: true })),
        ...arch.map((a) => ({ id: a.id, pos: a.pos, career: a.career || {}, active: false }))
      ];
      const batAll = combined.filter((x) => !isPitcher(x.pos) && (x.career.pa || 0) > 0);
      const pitAll = combined.filter((x) => isPitcher(x.pos) && (x.career.outs || 0) > 0);
      const addTop = (arr, fn, minPositive = true, limit = 100) => {
        const cand = minPositive ? arr.filter((x) => fn(x) > 0) : arr;
        const sorted = cand.slice().sort((a, b) => fn(b) - fn(a));
        for (let i = 0; i < Math.min(limit, sorted.length); i++) {
          if (!sorted[i].active) add(sorted[i].id);
        }
      };
      for (const k of ['war', 'h', 'hr', 'rbi', 'r', 'sb', 'd2', 'd3', 'bb', 'g', 'pa']) {
        addTop(batAll, (x) => x.career[k] || 0, true);
      }
      const qualBat = batAll.filter((x) => (x.career.ab || 0) >= 800);
      addTop(qualBat, (x) => calcBattingMetrics(x.career).avg, true);
      addTop(qualBat, (x) => calcBattingMetrics(x.career).ops, true);

      for (const k of ['war', 'w', 'sv', 'hld', 'pso', 'outs', 'qs', 'cg', 'sho', 'pg']) {
        addTop(pitAll, (x) => x.career[k] || 0, true);
      }
      const qualPit = pitAll.filter((x) => (x.career.outs || 0) >= 600);
      addTop(qualPit, (x) => -calcPitchingMetrics(x.career).era, false);
    }

    return ids;
  }

  // 아무 기록에도 남지 않은 은퇴 선수 데이터만 삭제, 한 번이라도 기록된 선수는 전체 기록 영구 보존!
  // 해외 국가대표 은퇴 선수(retiredWorldPlayers)도 국제대회 역대 기록에 남지 않은 인원은 함께 정리 (100년 장기 세이브 경량화)
  pruneUnrecordedRetiredArchive() {
    let removed = 0;
    if (Array.isArray(this.careerArchive) && this.careerArchive.length > 0) {
      const recordedIds = this.collectAllRecordedPlayerIds();
      const before = this.careerArchive.length;
      this.careerArchive = this.careerArchive.filter((a) => a && recordedIds.has(a.id));
      removed += (before - this.careerArchive.length);
    }
    if (this.retiredWorldPlayers && typeof this.retiredWorldPlayers === 'object') {
      const worldRecorded = new Set();
      for (const ih of this.internationalHistory || []) {
        if (ih?.mvp?.id) worldRecorded.add(ih.mvp.id);
        for (const m of ih?.matches || []) {
          for (const b of [...(m?.homeBatters || []), ...(m?.awayBatters || [])]) if (b?.id) worldRecorded.add(b.id);
          for (const pt of [...(m?.homePitchers || []), ...(m?.awayPitchers || [])]) if (pt?.id) worldRecorded.add(pt.id);
        }
      }
      for (const id of Object.keys(this.retiredWorldPlayers)) {
        if (!worldRecorded.has(id)) {
          delete this.retiredWorldPlayers[id];
          removed += 1;
        }
      }
    }
    return removed;
  }

  recordCareerArchive(p) {
    const kboHist = (p.history || []).filter((h) => !h.isOverseas);
    if (kboHist.length === 0 && (p.career?.g || 0) <= 0 && (p.career?.pg || 0) <= 0) return;
    this.careerArchive = this.careerArchive || [];
    const primaryTeamId = this.getBestPrimaryTeamId(p);
    const histPeak = kboHist.reduce((mx, h) => Math.max(mx, Number(h.ovr || 0)), 0);
    const peakOvr = Math.max(p.peakOvr || 0, histPeak, calcOVR(p));
    const existingIdx = this.careerArchive.findIndex((a) => a.id === p.id);
    const keepHistory = ((p.isForeign || p.isAsiaQuarter) && (p.leftForHigherLeague || p.leftKboYear))
      ? (p.history || []).map((h) => ({ ...h }))
      : kboHist.map((h) => ({ ...h }));
    const lastKboYear = kboHist.length ? Math.max(...kboHist.map((h) => Number(h.year || 0))) : (p.lastKboYear || p.retiredYear || this.year);
    const entry = {
      id: p.id, name: p.name, pos: p.pos,
      age: p.age,
      hands: p.hands,
      heightCm: p.heightCm || null,
      weightKg: p.weightKg || null,
      isForeign: Boolean(p.isForeign),
      isAsiaQuarter: Boolean(p.isAsiaQuarter),
      originCountry: p.originCountry || '한국',
      originLeague: p.originLeague || null,
      leftForHigherLeague: p.leftForHigherLeague || null,
      lastKboYear,
      ethnicity: p.ethnicity || null,
      draftYear: p.draftYear,
      draftRound: p.draftRound || null,
      draftTeamId: p.draftTeamId || null,
      draftOrigTeamId: p.draftOrigTeamId || null,
      retiredYear: p.retiredYear || this.year,
      hofYear: p.hofYear || null,
      entryPath: p.entryPath,
      primaryTeamId,
      teamsPlayed: p.teamsPlayed || [],
      career: { ...p.career },
      teamCareers: p.teamCareers || {},
      history: keepHistory,
      ratings: { ...(p.peakRatings || p.ratings || {}) },
      pitches: (p.peakPitches || p.pitches || []).map((pt) => ({ ...pt })),
      peakRatings: { ...(p.peakRatings || p.ratings || {}) },
      peakPitches: (p.peakPitches || p.pitches || []).map((pt) => ({ ...pt })),
      peakOvr,
      peakPotentialTier: p.peakPotentialTier || p.potentialTier || 'B',
      potentialTier: p.peakPotentialTier || p.potentialTier || 'B',
      valueType: p.valueType || 'LOYALTY',
      serviceYears: p.serviceYears || kboHist.length,
      oneClubYears: p.oneClubYears || 0,
      awards: [...(p.awards || [])],
      allStarYears: [...(p.allStarYears || [])],
      nationalTeamCaps: [...(p.nationalTeamCaps || [])],
      milestones: [...(p.milestones || [])]
    };
    if (existingIdx >= 0) this.careerArchive[existingIdx] = entry;
    else this.careerArchive.push(entry);
  }

  updateRecordsWithPlayer(p, st) {
    const year = this.year;
    const teamId = p.teamId || st.teamId;
    const teamShort = this.getTeam(teamId)?.short || '';
    const pitcher = isPitcher(p.pos);

    const trySet = (bucket, key, val, isLowerBetter = false) => {
      const cur = this.records[bucket][key];
      const better = !cur || (isLowerBetter ? val < cur.val : val > cur.val);
      if (better) {
        this.records[bucket][key] = {
          playerId: p.id, name: p.name, pos: p.pos, teamShort, year,
          val: Number(val.toFixed ? val.toFixed(3) : val)
        };
      }
    };

    if (!pitcher) {
      const m = calcBattingMetrics(st, p);
      if (st.pa >= Math.round(this.seasonGames * 2.5)) {
        trySet('season', 'avg', m.avg);
        trySet('season', 'ops', m.ops);
      }
      if (st.h > 0) trySet('season', 'h', st.h);
      if (st.hr > 0) trySet('season', 'hr', st.hr);
      if (st.rbi > 0) trySet('season', 'rbi', st.rbi);
      if (st.sb > 0) trySet('season', 'sb', st.sb);
      if (st.war > 0) trySet('season', 'batWar', st.war);
      if (p.career.h > 0) trySet('career', 'h', p.career.h);
      if (p.career.hr > 0) trySet('career', 'hr', p.career.hr);
      if (p.career.rbi > 0) trySet('career', 'rbi', p.career.rbi);
      if (p.career.sb > 0) trySet('career', 'sb', p.career.sb);
      if (p.career.war > 0) trySet('career', 'batWar', p.career.war);

      // Push full batting season stats into seasonRecordsArchive for full-column sortable TOP 100!
      if (st.war >= 1.5 || st.hr >= 12 || st.h >= 110 || st.pa >= 320) {
        this.seasonRecordsArchive.push({
          year, teamId, teamShort, playerId: p.id, name: p.name, pos: p.pos, isPitcher: false,
          g: st.g, pa: st.pa, ab: st.ab, h: st.h, d2: st.d2, d3: st.d3, hr: st.hr,
          rbi: st.rbi, r: st.r, sb: st.sb, bb: st.bb, so: st.so,
          avg: Number(m.avg.toFixed(3)), obp: Number(m.obp.toFixed(3)), slg: Number(m.slg.toFixed(3)),
          ops: Number(m.ops.toFixed(3)), wrcPlus: m.wrcPlus,
          fpct: Number(m.fpct.toFixed(3)), ast: st.ast || 0,
          war: st.war, bWar: st.bWar, dWar: st.dWar
        });
      }
    } else {
      const m = calcPitchingMetrics(st, p);
      const vr = getPitcherVeloRpm(p);
      if (st.w > 0) trySet('season', 'w', st.w);
      if (st.outs >= Math.round(this.seasonGames * 2.4)) trySet('season', 'era', m.era, true);
      if (st.pso > 0) trySet('season', 'pso', st.pso);
      if (st.sv > 0) trySet('season', 'sv', st.sv);
      if (st.hld > 0) trySet('season', 'hld', st.hld);
      if (st.war > 0) trySet('season', 'pitWar', st.war);
      if (p.career.w > 0) trySet('career', 'w', p.career.w);
      if (p.career.pso > 0) trySet('career', 'pso', p.career.pso);
      if (p.career.sv > 0) trySet('career', 'sv', p.career.sv);
      if (p.career.hld > 0) trySet('career', 'hld', p.career.hld);
      if (p.career.war > 0) trySet('career', 'pitWar', p.career.war);

      if (st.war >= 1.5 || st.w >= 8 || st.sv >= 15 || st.pso >= 100 || st.outs >= 240) {
        this.seasonRecordsArchive.push({
          year, teamId, teamShort, playerId: p.id, name: p.name, pos: p.pos, isPitcher: true,
          pg: st.pg, gs: st.gs, outs: st.outs, w: st.w, l: st.l, sv: st.sv, hld: st.hld,
          pso: st.pso, qs: st.qs || 0, qsp: st.qsp || 0, cg: st.cg || 0, sho: st.sho || 0,
          phbp: st.phbp || 0, ph: st.ph || 0, phr: st.phr || 0, pbb: st.pbb || 0, wp: st.wp || 0,
          irsPct: m.irsPct, avgVelo: vr?.avgVelo || 0, avgRpm: vr?.avgRpm || 0,
          era: Number(m.era.toFixed(2)), whip: Number(m.whip.toFixed(2)), dWar: st.dWar || 0, war: st.war
        });
      }
    }

    // Cap archive size to ~1200 best historical seasons so storage stays fast over 100 years
    if (this.seasonRecordsArchive.length > 1300) {
      this.seasonRecordsArchive.sort((a, b) => (b.war || 0) - (a.war || 0));
      this.seasonRecordsArchive.length = 1100;
    }
  }

  // Full-column sortable TOP 100 Single-Season or Career Records (includes live current season highlighted!)
  getTop100Records({ mode = 'season', role = 'B', sortKey = 'hr', scopeTeamId = 'ALL', clubStatMode = 'ALL_CAREER' }) {
    const wantPitcher = role === 'P';
    const lowerBetter = sortKey === 'era' || sortKey === 'whip';

    if (mode === 'season') {
      let rows = (this.seasonRecordsArchive || []).filter((r) => r.isPitcher === wantPitcher).map((r) => {
        if (!wantPitcher || r.whip !== undefined) return r;
        const ip = (r.outs || 0) / 3;
        return { ...r, whip: ip > 0 ? Number((((r.pbb || 0) + (r.ph || 0)) / ip).toFixed(2)) : 0 };
      });
      // Include live current season stats (highlighted!) if not yet archived
      if (!this.offseason?.archivedDone && this.currentDay >= 10) {
        for (const p of this.players) {
          if (!p.teamId || isPitcher(p.pos) !== wantPitcher) continue;
          const st = p.stats;
          const tShort = this.getTeam(p.teamId)?.short || '';
          if (!wantPitcher && st.pa >= 40) {
            const m = calcBattingMetrics(st, p);
            rows.push({
              year: this.year, isCurrentSeason: true, teamId: p.teamId, teamShort: tShort, playerId: p.id, name: p.name, pos: p.pos, isPitcher: false,
              g: st.g, pa: st.pa, ab: st.ab, h: st.h, d2: st.d2, d3: st.d3, hr: st.hr,
              rbi: st.rbi, r: st.r, sb: st.sb, bb: st.bb, so: st.so,
              avg: Number(m.avg.toFixed(3)), obp: Number(m.obp.toFixed(3)), slg: Number(m.slg.toFixed(3)),
              ops: Number(m.ops.toFixed(3)), wrcPlus: m.wrcPlus,
              fpct: Number(m.fpct.toFixed(3)), ast: st.ast || 0,
              war: st.war, bWar: st.bWar, dWar: st.dWar
            });
          } else if (wantPitcher && st.outs >= 30) {
            const m = calcPitchingMetrics(st, p);
            const vr = getPitcherVeloRpm(p);
            rows.push({
              year: this.year, isCurrentSeason: true, teamId: p.teamId, teamShort: tShort, playerId: p.id, name: p.name, pos: p.pos, isPitcher: true,
              pg: st.pg, gs: st.gs, outs: st.outs, w: st.w, l: st.l, sv: st.sv, hld: st.hld,
              pso: st.pso, qs: st.qs || 0, qsp: st.qsp || 0, cg: st.cg || 0, sho: st.sho || 0,
              phbp: st.phbp || 0, ph: st.ph || 0, phr: st.phr || 0, pbb: st.pbb || 0, wp: st.wp || 0,
              irsPct: m.irsPct, avgVelo: vr?.avgVelo || 0, avgRpm: vr?.avgRpm || 0,
              era: Number(m.era.toFixed(2)), whip: Number(m.whip.toFixed(2)), dWar: st.dWar || 0, war: st.war
            });
          }
        }
      }
      if (scopeTeamId !== 'ALL') rows = rows.filter((r) => r.teamId === scopeTeamId);
      if (['avg', 'obp', 'slg', 'ops', 'wrcPlus'].includes(sortKey)) rows = rows.filter((r) => (r.pa || 0) >= (r.isCurrentSeason ? Math.max(40, this.currentDay * 2) : 300));
      if (sortKey === 'era' || sortKey === 'whip') rows = rows.filter((r) => (r.outs || 0) >= (r.isCurrentSeason ? Math.max(30, this.currentDay * 2) : 300));

      const getVal = (r) => (sortKey === 'batWar' || sortKey === 'pitWar') ? (r.war || 0) : (r[sortKey] || 0);
      rows.sort((a, b) => lowerBetter ? getVal(a) - getVal(b) : getVal(b) - getVal(a));
      return rows.slice(0, 100);
    }

    // Career Top 100 (active live stats merged + retired careerArchive, ALL batting & pitching columns!)
    const includeLive = !this.offseason?.archivedDone;
    const mergeLiveCareer = (base, live) => {
      if (!live) return base;
      const b = base || {};
      return {
        g: (b.g || 0) + (live.g || 0),
        pa: (b.pa || 0) + (live.pa || 0),
        ab: (b.ab || 0) + (live.ab || 0),
        h: (b.h || 0) + (live.h || 0),
        d2: (b.d2 || 0) + (live.d2 || 0),
        d3: (b.d3 || 0) + (live.d3 || 0),
        hr: (b.hr || 0) + (live.hr || 0),
        rbi: (b.rbi || 0) + (live.rbi || 0),
        r: (b.r || 0) + (live.r || 0),
        sb: (b.sb || 0) + (live.sb || 0),
        cs: (b.cs || 0) + (live.cs || 0),
        bb: (b.bb || 0) + (live.bb || 0),
        hbp: (b.hbp || 0) + (live.hbp || 0),
        sf: (b.sf || 0) + (live.sf || 0),
        so: (b.so || 0) + (live.so || 0),
        po: (b.po || 0) + (live.po || 0),
        ast: (b.ast || 0) + (live.ast || 0),
        err: (b.err || 0) + (live.err || 0),
        pg: (b.pg || 0) + (live.pg || 0),
        gs: (b.gs || 0) + (live.gs || 0),
        outs: (b.outs || 0) + (live.outs || 0),
        w: (b.w || 0) + (live.w || 0),
        l: (b.l || 0) + (live.l || 0),
        sv: (b.sv || 0) + (live.sv || 0),
        hld: (b.hld || 0) + (live.hld || 0),
        er: (b.er || 0) + (live.er || 0),
        ra: (b.ra || 0) + (live.ra || 0),
        ph: (b.ph || 0) + (live.ph || 0),
        phr: (b.phr || 0) + (live.phr || 0),
        pbb: (b.pbb || 0) + (live.pbb || 0),
        phbp: (b.phbp || 0) + (live.phbp || 0),
        pso: (b.pso || 0) + (live.pso || 0),
        qs: (b.qs || 0) + (live.qs || 0),
        qsp: (b.qsp || 0) + (live.qsp || 0),
        cg: (b.cg || 0) + (live.cg || 0),
        sho: (b.sho || 0) + (live.sho || 0),
        wp: (b.wp || 0) + (live.wp || 0),
        ir: (b.ir || 0) + (live.ir || 0),
        irs: (b.irs || 0) + (live.irs || 0),
        bWar: (b.bWar || 0) + (live.bWar || 0),
        dWar: (b.dWar || 0) + (live.dWar || 0),
        war: (b.war || 0) + (live.war || 0)
      };
    };

    // 통산 TOP 100: 현역 + 해외 진출 국내파(overseasKoreans) + 해외 진출 외국인(overseasForeigners) + 은퇴 아카이브 모두 포함 (ID 중복 제거!)
    const careerById = new Map();
    for (const p of this.players || []) {
      if (!p?.id || careerById.has(p.id)) continue;
      const statsYr = Number(p.stats?.year || this.year);
      const alreadyArch = (p.history || []).some((h) => Number(h.year) === statsYr && !h.isOverseas);
      const hasLiveStats = includeLive && Boolean(p.teamId) && statsYr === this.year && !alreadyArch
        && p.stats && ((p.stats.g || 0) > 0 || (p.stats.pa || 0) > 0 || (p.stats.pg || 0) > 0 || (p.stats.outs || 0) > 0);
      const liveTeamId = p.teamId || p.stats?.teamId || null;
      const baseTeams = p.teamsPlayed?.length ? [...p.teamsPlayed] : [];
      if (liveTeamId && !baseTeams.includes(liveTeamId)) baseTeams.push(liveTeamId);
      const mergedTeamCareers = { ...(p.teamCareers || {}) };
      if (hasLiveStats && liveTeamId) {
        mergedTeamCareers[liveTeamId] = mergeLiveCareer(mergedTeamCareers[liveTeamId], p.stats);
      }
      careerById.set(p.id, {
        id: p.id, name: p.name, pos: p.pos,
        teamsPlayed: baseTeams,
        career: hasLiveStats ? mergeLiveCareer(p.career, p.stats) : p.career,
        teamCareers: mergedTeamCareers,
        history: (p.history || []).filter((h) => !h.isOverseas)
      });
    }
    for (const ov of [...(this.overseasKoreans || []), ...(this.overseasForeigners || [])]) {
      if (!ov?.id || careerById.has(ov.id)) continue;
      const kboHist = (ov.history || []).filter((h) => !h.isOverseas);
      if (kboHist.length === 0 && (ov.career?.pa || 0) <= 0 && (ov.career?.outs || 0) <= 0) continue;
      careerById.set(ov.id, {
        id: ov.id, name: ov.name, pos: ov.pos,
        teamsPlayed: ov.teamsPlayed || [],
        career: ov.career || {},
        teamCareers: ov.teamCareers || {},
        history: kboHist
      });
    }
    for (const a of this.careerArchive || []) {
      if (!a?.id || careerById.has(a.id)) continue;
      careerById.set(a.id, a);
    }
    const allCareerObjs = [...careerById.values()].filter((x) => isPitcher(x.pos) === wantPitcher);

    const rows = [];
    for (const obj of allCareerObjs) {
      let src = obj.career;
      if (scopeTeamId !== 'ALL') {
        const playedForClub = (obj.teamsPlayed || []).includes(scopeTeamId) || !!obj.teamCareers?.[scopeTeamId];
        if (!playedForClub) continue;
        src = clubStatMode === 'CLUB_ONLY' ? (obj.teamCareers?.[scopeTeamId] || null) : obj.career;
        if (!src) continue;
      }

      const primaryTid = scopeTeamId !== 'ALL'
        ? scopeTeamId
        : this.getBestPrimaryTeamId(obj);
      const teamShort = primaryTid
        ? (this.getTeam(primaryTid)?.short || '')
        : (obj.teamsPlayed?.map((id) => this.getTeam(id)?.short).filter(Boolean)[0] || '-');

      if (!wantPitcher) {
        if ((src.pa || 0) <= 0) continue;
        if (['avg', 'obp', 'slg', 'ops', 'wrcPlus'].includes(sortKey) && (src.ab || 0) < 800) continue;
        const m = calcBattingMetrics(src);
        rows.push({
          playerId: obj.id, name: obj.name, pos: obj.pos, teamId: primaryTid, teamShort, year: '통산', isPitcher: false,
          g: src.g || 0, pa: src.pa || 0, ab: src.ab || 0, h: src.h || 0, d2: src.d2 || 0, d3: src.d3 || 0,
          hr: src.hr || 0, rbi: src.rbi || 0, r: src.r || 0, sb: src.sb || 0, bb: src.bb || 0, so: src.so || 0,
          avg: Number(m.avg.toFixed(3)), obp: Number(m.obp.toFixed(3)), slg: Number(m.slg.toFixed(3)),
          ops: Number(m.ops.toFixed(3)), wrcPlus: m.wrcPlus,
          fpct: Number(m.fpct.toFixed(3)), ast: src.ast || 0,
          bWar: Number((src.bWar || 0).toFixed(2)), dWar: Number((src.dWar || 0).toFixed(2)),
          war: Number((src.war || 0).toFixed(2))
        });
      } else {
        if ((src.outs || 0) <= 0) continue;
        if ((sortKey === 'era' || sortKey === 'whip') && (src.outs || 0) < 600) continue;
        const m = calcPitchingMetrics(src);
        rows.push({
          playerId: obj.id, name: obj.name, pos: obj.pos, teamId: primaryTid, teamShort, year: '통산', isPitcher: true,
          pg: src.pg || 0, gs: src.gs || 0, outs: src.outs || 0, w: src.w || 0, l: src.l || 0,
          sv: src.sv || 0, hld: src.hld || 0, pso: src.pso || 0,
          qs: src.qs || 0, qsp: src.qsp || 0, cg: src.cg || 0, sho: src.sho || 0,
          phbp: src.phbp || 0, ph: src.ph || 0, phr: src.phr || 0, pbb: src.pbb || 0, wp: src.wp || 0,
          irsPct: m.irsPct, era: Number(m.era.toFixed(2)), whip: Number(m.whip.toFixed(2)),
          dWar: Number((src.dWar || 0).toFixed(2)), war: Number((src.war || 0).toFixed(2))
        });
      }
    }

    const getVal = (r) => (sortKey === 'batWar' || sortKey === 'pitWar') ? (r.war || 0) : (r[sortKey] || 0);
    rows.sort((a, b) => lowerBetter ? getVal(a) - getVal(b) : getVal(b) - getVal(a));
    return rows.slice(0, 100);
  }

  // #20 선수 프로필 '수상 및 대기록'에 라이브 TOP 100 등재 순위 동적 반영
  getPlayerLiveTop100Badges(player) {
    if (!player?.id) return [];
    if ((this.leagueHistory?.length || 0) < 1) return [];
    const pitcher = isPitcher(player.pos);
    const role = pitcher ? 'P' : 'B';
    const seasonCats = pitcher
      ? [
          { key: 'w', label: '단일시즌 다승' },
          { key: 'pso', label: '단일시즌 탈삼진' },
          { key: 'sv', label: '단일시즌 세이브' },
          { key: 'hld', label: '단일시즌 홀드' },
          { key: 'era', label: '단일시즌 ERA' },
          { key: 'war', label: '단일시즌 WAR' }
        ]
      : [
          { key: 'hr', label: '단일시즌 홈런' },
          { key: 'h', label: '단일시즌 안타' },
          { key: 'rbi', label: '단일시즌 타점' },
          { key: 'sb', label: '단일시즌 도루' },
          { key: 'avg', label: '단일시즌 타율' },
          { key: 'ops', label: '단일시즌 OPS' },
          { key: 'war', label: '단일시즌 WAR' }
        ];
    const careerCats = pitcher
      ? [
          { key: 'w', label: '통산 다승' },
          { key: 'pso', label: '통산 탈삼진' },
          { key: 'sv', label: '통산 세이브' },
          { key: 'hld', label: '통산 홀드' },
          { key: 'era', label: '통산 ERA' },
          { key: 'war', label: '통산 WAR' }
        ]
      : [
          { key: 'h', label: '통산 안타' },
          { key: 'hr', label: '통산 홈런' },
          { key: 'rbi', label: '통산 타점' },
          { key: 'sb', label: '통산 도루' },
          { key: 'avg', label: '통산 타율' },
          { key: 'ops', label: '통산 OPS' },
          { key: 'war', label: '통산 WAR' }
        ];

    const entries = [];
    for (const cat of careerCats) {
      const list = this.getTop100Records({ mode: 'career', role, sortKey: cat.key });
      const idx = list.findIndex((r) => r.playerId === player.id);
      if (idx >= 0) {
        const val = list[idx][cat.key];
        if (cat.key === 'era' || (val && val > 0)) {
          entries.push({ rank: idx + 1, text: `${cat.label} 역대 ${idx + 1}위` });
        }
      }
    }
    for (const cat of seasonCats) {
      const list = this.getTop100Records({ mode: 'season', role, sortKey: cat.key });
      const matched = [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].playerId === player.id) {
          const val = list[i][cat.key];
          if (cat.key === 'era' || (val && val > 0)) {
            matched.push({ rank: i + 1, year: list[i].year });
          }
        }
      }
      if (matched.length > 0) {
        const best = matched[0];
        const extra = matched.length > 1 ? ` 외 ${matched.length - 1}회` : '';
        entries.push({ rank: best.rank, text: `${cat.label} 역대 ${best.rank}위 (${best.year}${extra})` });
      }
    }

    entries.sort((a, b) => a.rank - b.rank);
    return entries.map((e) => e.text);
  }

  toJSON() {
    const copy = { ...this, rngState: this.rng.state, savedAt: Date.now() };
    delete copy.rng;
    // 세이브 용량 최적화: 정규시즌에는 끝난 오프시즌 임시 풀 제거, 최근 경기 박스스코어는 최근 18경기만 유지
    if (copy.phase === 'REGULAR') copy.offseason = null;
    if (Array.isArray(copy.recentGames) && copy.recentGames.length > 18) {
      copy.recentGames = copy.recentGames.slice(0, 18);
    }
    return copy;
  }

  saveToLocal() {
    try {
      const raw = JSON.stringify(this.toJSON());
      // 대용량 IndexedDB에 항상 비동기 저장 (5년·100년 스킵에도 5MB 한도 초과 없이 완벽 저장!)
      saveToIDB(raw).catch(() => {});
      // 소용량(약 2MB 이하)일 때만 localStorage 동기 백업 유지, 초과 시 구버전 데이터 충돌 방지를 위해 localStorage 항목 정리
      if (raw.length < 2100000) {
        try {
          localStorage.setItem(SAVE_KEY, raw);
        } catch {
          try { localStorage.removeItem(SAVE_KEY); } catch {}
        }
      } else {
        try { localStorage.removeItem(SAVE_KEY); } catch {}
        try { localStorage.removeItem('baeknyeon_baseball_save_v1'); } catch {}
      }
      return true;
    } catch (e) {
      console.error('Save failed:', e);
      return false;
    }
  }

  async saveToStorageAsync() {
    try {
      const raw = JSON.stringify(this.toJSON());
      const idbOk = await saveToIDB(raw);
      let lsOk = false;
      if (raw.length < 2100000) {
        try {
          localStorage.setItem(SAVE_KEY, raw);
          lsOk = true;
        } catch {
          try { localStorage.removeItem(SAVE_KEY); } catch {}
        }
      } else {
        try { localStorage.removeItem(SAVE_KEY); } catch {}
        try { localStorage.removeItem('baeknyeon_baseball_save_v1'); } catch {}
      }
      return idbOk || lsOk;
    } catch (e) {
      console.error('Async save failed:', e);
      return false;
    }
  }

  static loadFromLocal() {
    try {
      const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('baeknyeon_baseball_save_v1');
      if (!raw) return null;
      return new League(JSON.parse(raw));
    } catch (e) {
      console.error('Load failed:', e);
      return null;
    }
  }

  static async loadFromStorageAsync() {
    const parseSafe = (raw) => {
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    };
    const idbRaw = await loadFromIDB().catch(() => null);
    let lsRaw = null;
    try {
      lsRaw = localStorage.getItem(SAVE_KEY) || localStorage.getItem('baeknyeon_baseball_save_v1');
    } catch {}

    const idbData = parseSafe(idbRaw);
    const lsData = parseSafe(lsRaw);
    if (!idbData && !lsData) return null;

    let chosen = idbData || lsData;
    if (idbData && lsData) {
      const tIdb = Number(idbData.savedAt || 0);
      const tLs = Number(lsData.savedAt || 0);
      if (tIdb > 0 || tLs > 0) {
        chosen = tIdb >= tLs ? idbData : lsData;
      } else {
        // 구버전 세이브(savedAt 없음)는 연도·진행 일수가 더 앞선 쪽을 선택
        const score = (d) => (Number(d.year || 0) * 1000) + Number(d.currentDay || 0);
        chosen = score(idbData) >= score(lsData) ? idbData : lsData;
      }
    }

    const lg = new League(chosen);
    // localStorage에만 있던 기존 세이브는 IndexedDB에도 자동 미러링
    if (!idbData && lsRaw) {
      saveToIDB(lsRaw).catch(() => {});
    }
    return lg;
  }

  static clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem('baeknyeon_baseball_save_v1');
    } catch {}
    clearIDB().catch(() => {});
  }
}
