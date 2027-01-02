import { LEAGUE_TEAMS, OFFSEASON_PHASES, SEASON_GAME_OPTIONS, SIM_STYLES } from '../data/constants.js';
import { League } from '../engine/league.js';
import { calcOVR, isPitcher, calcBattingMetrics, calcPitchingMetrics } from '../engine/player.js';
import { evaluateBatterAwardPositions, isQualifiedForAnyFixedPos, isRoyEligiblePlayer } from '../engine/offseason.js';
import { createBingoPuzzle, submitBingoGuess } from '../engine/bingo.js';
import { esc, fmtMoney, fmtAvg, fmtEra, fmtWar, renderTeamBadge, renderTeamLogo, renderPosPill, renderPotential, renderAttrBar, renderPosBreakdownHtml } from './helpers.js';
import { renderPlayerPortrait, renderMysteryPortrait } from './portrait.js';
import { renderFrontOfficeView, renderOffseasonHub, renderFAInterestCircle } from './views/frontOfficeView.js';
import { renderRosterView } from './views/rosterView.js';
import { renderMatchView, renderDedicatedMatchScreen, renderBoxscoreCard } from './views/matchView.js';
import { renderLeagueView } from './views/leagueView.js';
import { renderHistoryView, renderBingoSearchResultsHtml } from './views/historyView.js';
import { renderPlayerModal } from './views/playerModal.js';

const CACHE_VERSION = 'baeknyeon-baseball-v90';

const uiState = {
  tab: 'match',
  matchSub: 'play',
  frontSub: 'foreign',
  rosterTeamId: null,
  rosterSub: 'lineup',
  rosterRole: 'all',
  rosterSort: 'ovr',
  boxSide: null,
  expandLastBox: false,
  leagueSub: 'leaderboard',
  prospectScope: 'ALL',
  batSort: 'war',
  pitSort: 'war',
  historySub: 'hof',
  hofPos: 'ALL',
  ksShowAll: false,
  intlShowAll: false,
  newsShowAll: false,
  rosterTrimModal: null,
  recSub: 'top100',
  topMode: 'season',
  topRole: 'B',
  topSort: 'h',
  topScope: 'ALL',
  topClubMode: 'ALL_CAREER',
  bestTeamId: null,
  selectedSeasonYear: null,
  selectedFaId: null,
  faDraft: null,
  springShowAll: false,
  mgrShowAll: false,
  bingoPuzzle: null,
  bingoCellIdx: null,
  bingoQuery: '',
  tradeSub: 'make',
  tradeHistTeamId: 'ALL',
  tradeRosterTab: 'user',
  tradeRosterFilter: 'ALL',
  tradePartnerId: null,
  tradeThirdTeamId: '',
  tradeUserIds: [],
  tradePartnerIds: [],
  tradeThirdIds: [],
  tradeUserPicks: [],
  tradePartnerPicks: [],
  tradeCash: 0,
  inauguralPosFilter: 'ALL',
  inauguralRosterView: false,
  inauguralRookieRosterView: false,
  matchAutoGames: 1,
  lbYear: null,
  lbTeamId: null,
  leagueAwardYear: null,
  leagueAwardPosTab: 'GG',
  allStarYear: null,
  allStarSide: 'DREAM',
  ntCandFilter: 'ALL',
  bestMode: 'alltime',
  awardPosTab: 'GG',
  inMatchScreen: false,
  lastScreenGame: null,
  stoveRosterPeek: false,
  awardPicker: null,
  modalPlayerId: null,
  modalWorldPlayerId: null,
  modalClubId: null,
  modalManagerId: null,
  modalIntlIdx: null,
  modalIntlMatchIdx: null,
  intlBoxSide: 'kr',
  modalGameIdx: null,
  expandedSplits: {},
  expandedNtCaps: {},
  expandedAwardGroups: {},
  settingsModalOpen: false,
  onboardTeamId: 'BUS',
  onboardGmName: '김단장',
  onboardGames: 144,
  onboardAwardStyle: 'KBO',
  onboardSimStyle: 'FAST_TO_9'
};

const simRuntime = {
  mode: 'IDLE', // 'IDLE' | 'LIVE_GAME' | 'LIVE_NT' | 'LIVE_DRAFT'
  timerId: null,
  liveGame: null,
  liveNTMatch: null,
  livePitchIdx: 0,
  liveHalfIdx: 0,
  batchRemaining: 0,
  batchTotal: 0,
  batchWins: 0,
  batchLosses: 0,
  batchDraws: 0,
  batchCancelAfterCurrent: false,
  fastSkipTo9: false,
  fastPostseasonSeries: false,
  psSeriesStage: null,
  liveOnFinish: null,
  draftPickCooling: false,
  draftUnlockTimer: null
};

let league = null;

const elShell = document.getElementById('app-shell');
const elHeader = document.getElementById('app-header');
const elMain = document.getElementById('app-main');
const elNav = document.getElementById('app-nav');
const elModal = document.getElementById('modal-root');
const elToast = document.getElementById('toast-root');

const IS_TOUCH_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
document.body.classList.toggle('is-touch-mobile', IS_TOUCH_MOBILE);

if ('caches' in window) {
  caches.keys().then((keys) => {
    for (const k of keys) {
      if (k !== CACHE_VERSION) caches.delete(k).catch(() => {});
    }
  }).catch(() => {});
}
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded) return;
    swReloaded = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js?v=90').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}

function showToast(msg) {
  const div = document.createElement('div');
  div.className = 'toast';
  div.textContent = msg;
  elToast.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    div.style.transition = 'opacity 0.25s';
    setTimeout(() => div.remove(), 260);
  }, 2800);
}

function clearAllModals() {
  uiState.modalPlayerId = null;
  uiState.modalWorldPlayerId = null;
  uiState.modalClubId = null;
  uiState.modalManagerId = null;
  uiState.modalIntlIdx = null;
  uiState.modalIntlMatchIdx = null;
  uiState.modalGameIdx = null;
  uiState.settingsModalOpen = false;
  uiState.awardPicker = null;
  uiState.rosterTrimModal = null;
}

function stopSimulation(silent = false) {
  if (simRuntime.timerId) {
    clearTimeout(simRuntime.timerId);
    simRuntime.timerId = null;
  }
  if (simRuntime.draftUnlockTimer) {
    clearTimeout(simRuntime.draftUnlockTimer);
    simRuntime.draftUnlockTimer = null;
  }
  simRuntime.draftPickCooling = false;
  const wasRunning = simRuntime.mode !== 'IDLE';
  simRuntime.mode = 'IDLE';
  simRuntime.liveGame = null;
  simRuntime.liveNTMatch = null;
  simRuntime.livePitchIdx = 0;
  simRuntime.liveHalfIdx = 0;
  simRuntime.batchRemaining = 0;
  simRuntime.batchCancelAfterCurrent = false;
  simRuntime.fastSkipTo9 = false;
  simRuntime.fastPostseasonSeries = false;
  simRuntime.psSeriesStage = null;
  simRuntime.liveOnFinish = null;
  if (wasRunning && !silent) showToast('시뮬레이션을 중단했습니다.');
}

// Compute step size & delay for 1구 1구 Pitch-by-Pitch Replay
function getNextPitchStep(simStyle, pitches, idx) {
  const cur = pitches[idx];
  const next = pitches[idx + 1];
  if (!cur || !next) return { nextIdx: pitches.length - 1, delay: 1400 };

  // #3 타팀 포스트시즌 고속 진행: 경기장 입장 후 전 이닝 빠르게 진행 (박스스코어 완전 기록!)
  if (simRuntime.fastPostseasonSeries) {
    let j = idx + 1;
    while (j < pitches.length - 1 && pitches[j].inning === cur.inning && pitches[j].half === cur.half) {
      j += 1;
    }
    return { nextIdx: j, delay: 95 };
  }

  // #5 8회까지 SKIP: 즉시 점프하지 않고 8회말까지 빠르게 경기 진행 후 9회부터 정상 속도 복귀!
  if (simRuntime.fastSkipTo9) {
    if (cur.inning >= 9) {
      simRuntime.fastSkipTo9 = false;
    } else {
      let j = idx + 1;
      while (j < pitches.length - 1 && pitches[j].inning === cur.inning && pitches[j].half === cur.half) {
        j += 1;
      }
      if (pitches[j]?.inning >= 9) simRuntime.fastSkipTo9 = false;
      return { nextIdx: j, delay: 105 };
    }
  }

  const isDecisive = cur.isPAEnd || ['SCORE', 'INPLAY', 'OUT'].includes(cur.call);

  if (simStyle === 'FULL_SLOW') {
    return { nextIdx: idx + 1, delay: isDecisive ? 2300 : 1450 };
  }

  if (simStyle === 'SCORING_SLOW') {
    if (cur.isScoringSituation || next.isScoringSituation) {
      return { nextIdx: idx + 1, delay: isDecisive ? 2300 : 1450 };
    }
    let j = idx + 1;
    while (j < pitches.length - 1 && !pitches[j].isScoringSituation && !pitches[j].isPAEnd) {
      j += 1;
    }
    return { nextIdx: j, delay: 420 };
  }

  // Default: FAST_TO_9 (1~8회 빠르게, 9회·연장전은 1구 1구 천천히!)
  if (cur.inning >= 9 || next.inning >= 9) {
    return { nextIdx: idx + 1, delay: isDecisive ? 2300 : 1450 };
  }
  let j = idx + 1;
  while (j < pitches.length - 1 && pitches[j].inning === cur.inning && pitches[j].half === cur.half && pitches[j].call !== 'SCORE') {
    j += 1;
  }
  return { nextIdx: j, delay: 460 };
}

function scheduleLivePitchTick() {
  if (simRuntime.mode !== 'LIVE_GAME' || !simRuntime.liveGame) return;
  const pitches = simRuntime.liveGame.pitchEvents || [];
  if (simRuntime.livePitchIdx < pitches.length - 1) {
    const style = league?.settings?.simStyle || 'FAST_TO_9';
    const { nextIdx, delay } = getNextPitchStep(style, pitches, simRuntime.livePitchIdx);
    simRuntime.timerId = setTimeout(() => {
      if (simRuntime.mode !== 'LIVE_GAME') return;
      simRuntime.livePitchIdx = nextIdx;
      render();
      scheduleLivePitchTick();
    }, delay);
  } else {
    const cb = simRuntime.liveOnFinish;
    simRuntime.mode = 'IDLE';
    simRuntime.timerId = null;
    simRuntime.liveGame = null;
    simRuntime.liveOnFinish = null;
    if (cb) cb();
    saveAndRender();
  }
}

function startLivePitchReplay(gameObj, onFinish) {
  if (simRuntime.timerId) {
    clearTimeout(simRuntime.timerId);
    simRuntime.timerId = null;
  }
  if (simRuntime.draftUnlockTimer) {
    clearTimeout(simRuntime.draftUnlockTimer);
    simRuntime.draftUnlockTimer = null;
  }
  simRuntime.draftPickCooling = false;
  const pitches = gameObj?.pitchEvents || [];
  if (pitches.length === 0) {
    if (onFinish) onFinish();
    saveAndRender();
    return;
  }
  simRuntime.mode = 'LIVE_GAME';
  simRuntime.liveGame = gameObj;
  simRuntime.livePitchIdx = 0;
  simRuntime.fastSkipTo9 = false;
  simRuntime.liveOnFinish = onFinish || null;
  render();

  const firstStyle = league?.settings?.simStyle || 'FAST_TO_9';
  const initDelay = simRuntime.fastPostseasonSeries ? 180 : (firstStyle === 'FULL_SLOW' ? 1400 : 750);
  simRuntime.timerId = setTimeout(() => {
    if (simRuntime.mode !== 'LIVE_GAME') return;
    scheduleLivePitchTick();
  }, initDelay);
}

// #3 타팀 포스트시즌 고속 자동 시리즈 진행 (현재 시리즈 마지막 경기까지 빠르게 연속 진행 + 박스스코어 완벽 기록!)
function startNextFastPostseasonGame(targetStage) {
  if (!league || league.phase !== 'POSTSEASON') {
    simRuntime.fastPostseasonSeries = false;
    simRuntime.psSeriesStage = null;
    saveAndRender();
    return;
  }
  const curStage = league.postseasonState?.stage;
  if (!curStage || curStage === 'DONE' || curStage !== targetStage || league.isUserInCurrentPostseasonSeries()) {
    simRuntime.fastPostseasonSeries = false;
    simRuntime.psSeriesStage = null;
    saveAndRender();
    return;
  }
  const gameObj = league.stepPostseasonGame(true);
  if (!gameObj) {
    simRuntime.fastPostseasonSeries = false;
    simRuntime.psSeriesStage = null;
    saveAndRender();
    return;
  }
  // 경기 시뮬레이션 완료 직후 즉시 저장 (경기 중 창 닫기/나가기 시에도 경기 결과 확정 유지!)
  league.saveToLocal();
  uiState.boxSide = null;
  uiState.inMatchScreen = true;
  uiState.lastScreenGame = gameObj;
  elMain.scrollTop = 0;
  simRuntime.fastPostseasonSeries = true;
  simRuntime.psSeriesStage = targetStage;

  startLivePitchReplay(gameObj, () => {
    const aShort = league.getTeam(gameObj.awayId)?.short || '';
    const hShort = league.getTeam(gameObj.homeId)?.short || '';
    const nextStage = league.postseasonState?.stage;
    if (nextStage === 'DONE') {
      simRuntime.fastPostseasonSeries = false;
      simRuntime.psSeriesStage = null;
      showToast(`🏆 ${league.getTeam(league.postseasonState.championId).fullName} 우승 확정!`);
      return;
    }
    if (nextStage === targetStage && !simRuntime.batchCancelAfterCurrent && uiState.inMatchScreen) {
      showToast(`⏩ ${gameObj.dateLabel}: ${aShort} ${gameObj.awayScore} : ${gameObj.homeScore} ${hShort} (다음 경기 자동 진행...)`);
      simRuntime.timerId = setTimeout(() => {
        if (!uiState.inMatchScreen || simRuntime.batchCancelAfterCurrent) {
          simRuntime.fastPostseasonSeries = false;
          simRuntime.psSeriesStage = null;
          render();
          return;
        }
        startNextFastPostseasonGame(targetStage);
      }, 650);
    } else {
      simRuntime.fastPostseasonSeries = false;
      simRuntime.psSeriesStage = null;
      showToast(`✅ ${gameObj.dateLabel} 종료 (${aShort} ${gameObj.awayScore} : ${gameObj.homeScore} ${hShort}) — 시리즈 완료!`);
    }
  });
}

function recordBatchGameOutcome(gameObj) {
  if (!league || !gameObj || gameObj._batchCounted) return;
  if (gameObj.isNationalGame || gameObj.isAllStarGame) return;
  const uid = league.userTeamId;
  if (gameObj.awayId !== uid && gameObj.homeId !== uid) return;
  gameObj._batchCounted = true;
  const myScore = gameObj.awayId === uid ? gameObj.awayScore : gameObj.homeScore;
  const oppScore = gameObj.awayId === uid ? gameObj.homeScore : gameObj.awayScore;
  if (myScore > oppScore) simRuntime.batchWins += 1;
  else if (myScore < oppScore) simRuntime.batchLosses += 1;
  else simRuntime.batchDraws += 1;
}

function resetBatchRecord(total = 0) {
  simRuntime.batchTotal = total;
  simRuntime.batchWins = 0;
  simRuntime.batchLosses = 0;
  simRuntime.batchDraws = 0;
}

// Auto-batch match runner: ALWAYS enters Match Screen and plays N games sequentially!
function startNextBatchGame() {
  if (!league || league.phase !== 'REGULAR' || simRuntime.batchRemaining <= 0) {
    simRuntime.batchRemaining = 0;
    simRuntime.batchCancelAfterCurrent = false;
    saveAndRender();
    return;
  }
  const prevPhase = league.phase;
  const gameObj = league.simulateOneDay(true);
  if (!gameObj) {
    simRuntime.batchRemaining = 0;
    simRuntime.batchCancelAfterCurrent = false;
    saveAndRender();
    return;
  }
  // 경기 시뮬레이션 완료 직후 즉시 저장 (경기 중 창 닫기/나가기 시에도 경기 결과 확정 유지!)
  league.saveToLocal();
  uiState.boxSide = null;
  uiState.inMatchScreen = true;
  uiState.lastScreenGame = gameObj;
  elMain.scrollTop = 0;

  startLivePitchReplay(gameObj, () => {
    const a = league.getTeam(gameObj.awayId).short;
    const h = league.getTeam(gameObj.homeId).short;
    recordBatchGameOutcome(gameObj);
    simRuntime.batchRemaining = Math.max(0, (simRuntime.batchRemaining || 1) - 1);

    if (prevPhase === 'REGULAR' && league.phase === 'POSTSEASON') {
      simRuntime.batchRemaining = 0;
      simRuntime.batchCancelAfterCurrent = false;
      showToast('정규시즌 종료! 가을야구가 시작됩니다.');
      return;
    }

    if (simRuntime.batchRemaining > 0 && !simRuntime.batchCancelAfterCurrent && league.phase === 'REGULAR') {
      showToast(`종료: ${a} ${gameObj.awayScore}:${gameObj.homeScore} ${h} (남은 ${simRuntime.batchRemaining}경기 자동 입장...)`);
      simRuntime.timerId = setTimeout(() => {
        if (!uiState.inMatchScreen || simRuntime.batchCancelAfterCurrent || simRuntime.batchRemaining <= 0) {
          simRuntime.batchRemaining = 0;
          simRuntime.batchCancelAfterCurrent = false;
          render();
          return;
        }
        startNextBatchGame();
      }, 950);
    } else {
      const wasCancelled = simRuntime.batchCancelAfterCurrent;
      simRuntime.batchRemaining = 0;
      simRuntime.batchCancelAfterCurrent = false;
      showToast(wasCancelled
        ? `자동진행 취소 완료! (${a} ${gameObj.awayScore} : ${gameObj.homeScore} ${h})`
        : `경기 종료! ${a} ${gameObj.awayScore} : ${gameObj.homeScore} ${h}`);
    }
  });
}

function startLiveNTReplay(matchObj, onFinish) {
  stopSimulation(true);
  if (!matchObj || !matchObj.halfInnings?.length) {
    if (onFinish) onFinish();
    saveAndRender();
    return;
  }
  simRuntime.mode = 'LIVE_NT';
  simRuntime.liveNTMatch = matchObj;
  simRuntime.liveHalfIdx = 0;
  render();

  const tick = () => {
    if (simRuntime.mode !== 'LIVE_NT') return;
    if (simRuntime.liveHalfIdx < matchObj.halfInnings.length - 1) {
      simRuntime.liveHalfIdx += 1;
      render();
      const cur = matchObj.halfInnings[simRuntime.liveHalfIdx];
      const style = league?.settings?.simStyle || 'FAST_TO_9';
      const delay = style === 'FULL_SLOW' ? 880 : (cur?.inning >= 9 || cur?.runs > 0) ? 980 : 190;
      simRuntime.timerId = setTimeout(tick, delay);
    } else {
      simRuntime.mode = 'IDLE';
      simRuntime.timerId = null;
      simRuntime.liveNTMatch = null;
      if (onFinish) onFinish();
      saveAndRender();
    }
  };
  simRuntime.timerId = setTimeout(tick, 320);
}

// Turn-by-turn AI drafting timer (supports INAUGURAL / INAUGURAL_ROOKIE / SECOND / ROOKIE!)
function startLiveFATurn() {
  stopSimulation(true);
  if (!league || league.phase !== 'OFFSEASON') return;
  if (league.offseason?.pendingFAComp || league.offseason?.pendingUserCompPick) return;
  if (league.isFAMarketComplete()) { saveAndRender(); return; }

  league.prepareAIFAQueue();
  simRuntime.mode = 'LIVE_FA';
  render();

  const tick = () => {
    if (simRuntime.mode !== 'LIVE_FA' || !league) return;
    const res = league.stepSingleAIFA();
    if (res.compPending) {
      simRuntime.mode = 'IDLE';
      simRuntime.timerId = null;
      showToast(res.msg || '우리 팀 FA 이적 발생! 보상선수를 직접 지명하세요.');
      saveAndRender();
      return;
    }
    if (res.done) {
      simRuntime.mode = 'IDLE';
      simRuntime.timerId = null;
      showToast('모든 구단이 FA 시장을 마감했습니다!');
      saveAndRender();
      return;
    }
    if (res.roundDone) {
      const fm = league.offseason?.faMarket;
      const userOut = fm?.withdrawnTeams?.includes(league.userTeamId);
      if (userOut && !league.isFAMarketComplete()) {
        league.prepareAIFAQueue();
        saveAndRender();
        simRuntime.timerId = setTimeout(tick, 520);
        return;
      }
      if (!userOut && !res.userTurnNow && !league.isFAMarketComplete()) {
        // 새 라운드 시작: 최근 3년 외부FA가 더 적은 우선순위 구단이 있으면 먼저 진행!
        const nextQ = league.prepareAIFAQueue();
        if (nextQ && nextQ.length > 0 && fm?.awaitingUserAfterQueue) {
          saveAndRender();
          simRuntime.timerId = setTimeout(tick, 520);
          return;
        }
      }
      simRuntime.mode = 'IDLE';
      simRuntime.timerId = null;
      uiState.faDraft = null;
      showToast(`${fm?.round || ''}라운드! 우리 구단 FA 제안 차례입니다. (2/2)`);
      saveAndRender();
      return;
    }
    saveAndRender();
    simRuntime.timerId = setTimeout(tick, 620);
  };
  simRuntime.timerId = setTimeout(tick, 580);
}

// #6 드래프트 선수 얼굴 렌더링/디코딩이 완전히 끝난 뒤 지명 버튼 활성화 (깜빡임 방지!)
function unlockDraftPickButtonsAfterImages() {
  if (simRuntime.draftUnlockTimer) {
    clearTimeout(simRuntime.draftUnlockTimer);
    simRuntime.draftUnlockTimer = null;
  }
  simRuntime.draftPickCooling = true;
  const imgs = Array.from(elMain ? elMain.querySelectorAll('img.portrait-img') : []);
  const decodePromises = imgs.map((img) => {
    if (img.complete && img.naturalWidth > 0) {
      return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  });
  let unlocked = false;
  const doUnlock = () => {
    if (unlocked || simRuntime.mode === 'LIVE_DRAFT') return;
    unlocked = true;
    simRuntime.draftPickCooling = false;
    simRuntime.draftUnlockTimer = null;
    if (elMain) {
      elMain.querySelectorAll(
        '[data-action="inaugural-pick"],[data-action="inaugural-rookie-pick"],[data-action="pick-second-draft"],[data-action="pass-second-draft"],[data-action="draft-pick"]'
      ).forEach((b) => { b.disabled = false; });
    }
  };
  Promise.all(decodePromises).then(() => {
    simRuntime.draftUnlockTimer = setTimeout(doUnlock, 140);
  });
  setTimeout(doUnlock, 650);
}

function startLiveDraftAI(kind) {
  stopSimulation(true);
  simRuntime.mode = 'LIVE_DRAFT';
  simRuntime.draftPickCooling = true;
  const tickMs = kind === 'INAUGURAL' ? 520 : 650;
  const tick = () => {
    if (simRuntime.mode !== 'LIVE_DRAFT' || !league) return;
    let res = null;
    if (kind === 'INAUGURAL') {
      if (league.phase !== 'INAUGURAL_DRAFT') {
        simRuntime.mode = 'IDLE'; simRuntime.timerId = null; simRuntime.draftPickCooling = false;
        if (league.phase === 'INAUGURAL_ROOKIE_DRAFT') {
          elMain.scrollTop = 0;
          showToast('창단 멤버 지명 완료! 시작하기를 눌러 첫 시즌 신인 드래프트를 개시하세요.');
          saveAndRender();
          return;
        }
        saveAndRender(); return;
      }
      res = league.stepInauguralDraftAI();
    } else if (kind === 'INAUGURAL_ROOKIE') {
      if (league.phase !== 'INAUGURAL_ROOKIE_DRAFT') {
        simRuntime.mode = 'IDLE'; simRuntime.timerId = null; simRuntime.draftPickCooling = false; saveAndRender(); return;
      }
      res = league.stepInauguralRookieAI();
    } else {
      if (league.phase !== 'OFFSEASON') {
        simRuntime.mode = 'IDLE'; simRuntime.timerId = null; simRuntime.draftPickCooling = false; saveAndRender(); return;
      }
      res = kind === 'SECOND' ? league.stepSecondDraftAI() : league.stepRookieDraftAI();
    }
    if (!res || res.isUserTurn) {
      simRuntime.mode = 'IDLE';
      simRuntime.timerId = null;
      if (kind === 'INAUGURAL' && league.phase === 'INAUGURAL_ROOKIE_DRAFT') {
        simRuntime.draftPickCooling = false;
        elMain.scrollTop = 0;
        showToast('창단 멤버 지명 완료! 시작하기를 눌러 첫 시즌 신인 드래프트를 개시하세요.');
        saveAndRender();
        return;
      }
      if (kind === 'INAUGURAL_ROOKIE' && (league.phase === 'REGULAR' || league.phase === 'INAUGURAL_MANAGER')) {
        simRuntime.draftPickCooling = false;
        uiState.inauguralRookieRosterView = false;
        uiState.tab = 'match';
        elMain.scrollTop = 0;
        showToast(league.phase === 'INAUGURAL_MANAGER'
          ? '신인 드래프트 완료! 이제 우리 구단 초대 감독을 선임해 주세요.'
          : `신인 드래프트 완료! ${league.year} 정규시즌이 개막했습니다!`);
        saveAndRender();
        return;
      }
      // 얼굴 이미지 로딩/디코딩이 완료된 뒤 지명 버튼 활성화 (#6)
      simRuntime.draftPickCooling = true;
      saveAndRender();
      unlockDraftPickButtonsAfterImages();
      return;
    }
    render();
    simRuntime.timerId = setTimeout(tick, tickMs);
  };
  render();
  simRuntime.timerId = setTimeout(tick, tickMs);
}

function renderOnboarding() {
  elHeader.innerHTML = `
    <div class="header-row">
      <div class="fw-700 text-gold" style="font-size:16px">⚾ 백년야구: 단장의 시대</div>
      <div class="row" style="gap:6px">
        <span class="tag gold">NEW LEAGUE</span>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');
  if (elShell) elShell.classList.add('no-sidebar');
  elModal.innerHTML = '';

  elMain.innerHTML = `
    <div class="onboard-wrap">
      <div class="onboard-hero">
        <h1 class="onboard-title">백 년의 야구, 단장의 안목</h1>
        <p class="fs-12 text-sub" style="margin:0">
          창단 멤버 드래프트와 첫 신인 드래프트를 거쳐 1구 1구 실황 중계로 100년의 역사를 쓰세요.
        </p>
      </div>

      <div class="card">
        <label class="fs-12 text-sub fw-700">단장 이름</label>
        <input id="onboard-gm-input" class="input-field mt-6" maxlength="10" value="${esc(uiState.onboardGmName)}" placeholder="예: 김단장" />

        <div class="fs-12 text-sub fw-700 mt-10 mb-6">시즌 총 경기 수 선택</div>
        <div class="chip-row">
          ${SEASON_GAME_OPTIONS.map((g) => `<button class="chip ${uiState.onboardGames === g ? 'active' : ''}" data-action="set-onboard-opt" data-key="onboardGames" data-val="${g}">${g}경기</button>`).join('')}
        </div>

        <div class="fs-12 text-sub fw-700 mt-6 mb-6">시상식 방식 선택</div>
        <div class="chip-row">
          <button class="chip ${uiState.onboardAwardStyle === 'KBO' ? 'active' : ''}" data-action="set-onboard-opt" data-key="onboardAwardStyle" data-val="KBO">KBO 스타일</button>
          <button class="chip ${uiState.onboardAwardStyle === 'MLB' ? 'active' : ''}" data-action="set-onboard-opt" data-key="onboardAwardStyle" data-val="MLB">MLB 스타일</button>
        </div>

        <div class="fs-12 text-sub fw-700 mt-6 mb-6">경기 시뮬레이션 스타일</div>
        <div class="chip-row" style="margin-bottom:0">
          ${SIM_STYLES.map((s) => `<button class="chip ${uiState.onboardSimStyle === s.id ? 'active' : ''}" data-action="set-onboard-opt" data-key="onboardSimStyle" data-val="${s.id}">${esc(s.label)}</button>`).join('')}
        </div>
      </div>

      <div class="fs-12 fw-700 text-sub mb-6" style="padding:0 4px">창단할 구단 선택 (10개 구단)</div>
      <div class="pc-team-grid">
        ${LEAGUE_TEAMS.map((t) => `
          <div class="team-select-card ${uiState.onboardTeamId === t.id ? 'selected' : ''}" data-action="pick-onboard-team" data-id="${t.id}">
            ${renderTeamBadge(t)}
            <div style="flex:1;min-width:0">
              <div class="row-between">
                <strong>${esc(t.fullName)}</strong>
                <span class="fs-11 text-gold num">예산 ${fmtMoney(t.baseBudget)}</span>
              </div>
              <div class="fs-11 text-dim">${esc(t.ballpark)} · 홈런팩터 ${t.parkHR.toFixed(2)} · 마켓 ${'★'.repeat(t.market)}</div>
              <div class="fs-11 text-sub mt-6">${esc(t.desc)}</div>
            </div>
          </div>
        `).join('')}
      </div>

      <button class="btn btn-primary w-full mt-10" style="padding:13px" data-action="start-new-league">
        구단 창단 및 창단 드래프트 입장 →
      </button>
    </div>
  `;
}

// --- 1단계: 창단 멤버 드래프트 (59라운드 국내 선수) ---
function renderInauguralDraftScreen() {
  const d = league.inauguralDraft;
  const userTeam = league.getTeam(league.userTeamId);
  const myPlayers = league.getTeamPlayers(league.userTeamId);
  const overall = (d.currentRound - 1) * 10 + d.currentPickIndex + 1;

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill">
        ${renderTeamBadge(userTeam)}
        <div class="header-title-wrap">
          <div class="header-team-name">${esc(userTeam.fullName)} 창단 멤버 드래프트</div>
          <div class="header-sub num">${d.currentRound} / ${d.totalRounds} 라운드 · 전체 #${overall}순위</div>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ${uiState.inauguralRosterView ? 'btn-primary' : 'btn-secondary'} btn-xs" data-action="toggle-inaugural-roster">
          ${uiState.inauguralRosterView ? '← 드래프트' : `내 로스터 (${myPlayers.length})`}
        </button>
        <button class="icon-btn" data-action="open-settings" title="설정">⚙️</button>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');

  // #2 창단 드래프트 전용 '내 로스터 보기' 화면
  if (uiState.inauguralRosterView) {
    const groups = [
      { label: '선발 투수 (SP)', list: myPlayers.filter((p) => p.pos === 'SP') },
      { label: '불펜 투수 (RP)', list: myPlayers.filter((p) => p.pos === 'RP') },
      { label: '포수 (C)', list: myPlayers.filter((p) => p.pos === 'C') },
      { label: '내야수 (1B·2B·3B·SS)', list: myPlayers.filter((p) => ['1B', '2B', '3B', 'SS'].includes(p.pos)) },
      { label: '외야수 (LF·CF·RF)', list: myPlayers.filter((p) => ['LF', 'CF', 'RF'].includes(p.pos)) }
    ];
    elMain.innerHTML = `
      <div class="card gold-border">
        <div class="row-between">
          <div>
            <div class="card-title text-gold">📋 ${esc(userTeam.fullName)} 현재 지명 로스터</div>
            <div class="fs-11 text-sub mt-6">총 <b>${myPlayers.length} / ${d.totalRounds}명</b> 지명 완료</div>
          </div>
        </div>
      </div>
      ${groups.map((g) => {
        const sorted = g.list.slice().sort((a, b) => calcOVR(b) - calcOVR(a));
        return `
          <div class="card">
            <div class="card-head">
              <div class="card-title">${g.label}</div>
              <span class="tag ${sorted.length > 0 ? 'gold' : ''}">${sorted.length}명</span>
            </div>
            ${sorted.map((p) => `
              <div class="player-card-row" data-action="open-player" data-id="${p.id}">
                <div class="row" style="gap:6px">
                  ${renderPlayerPortrait(p, userTeam, { size: 34 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)} <span class="fs-11 text-dim">${p.age}세</span></div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${p.hands}</div>
                  </div>
                </div>
                <span class="fs-11 text-gold fw-700 num">${fmtMoney(p.salary)}</span>
              </div>
            `).join('') || '<div class="fs-12 text-dim">지명된 선수가 없습니다.</div>'}
          </div>
        `;
      }).join('')}
    `;
    return;
  }

  const posF = uiState.inauguralPosFilter || 'ALL';
  const filtered = d.pool.filter((p) => {
    if (posF === 'SP') return p.pos === 'SP';
    if (posF === 'RP') return p.pos === 'RP';
    if (posF === 'C') return p.pos === 'C';
    if (posF === 'IF') return ['1B', '2B', '3B', 'SS'].includes(p.pos);
    if (posF === 'OF') return ['LF', 'CF', 'RF'].includes(p.pos);
    return true;
  });

  const curTurnTeamId = league._getInauguralTurnTeamId();
  const isStarted = !!d.started;
  const isMyTurn = isStarted && simRuntime.mode !== 'LIVE_DRAFT' && !simRuntime.draftPickCooling && curTurnTeamId === league.userTeamId;
  const mySeed = d.order.indexOf(league.userTeamId) + 1;
  const myR2Pick = 21 - mySeed;
  const isOddRound = d.currentRound % 2 === 1;
  const allPicks = d.history || [];

  const renderLogRow = (h) => `<div class="fs-11 ${h.teamId === league.userTeamId ? 'text-gold fw-700' : 'text-sub'}">${h.round}R #${h.pick} · <b>${esc(league.getTeam(h.teamId)?.short)}</b> ← ${esc(h.name)} (${h.pos}, ${h.age}세, OVR ${h.ovr})</div>`;
  const statusTagHtml = !isStarted
    ? `<span class="tag blue">시작 대기</span>`
    : curTurnTeamId === league.userTeamId
      ? `<span class="tag gold">내 차례 (#${overall})</span>`
      : `<span class="tag blue">⏳ ${esc(league.getTeam(curTurnTeamId)?.short || '')} 지명 중...</span>`;
  const poolRowsHtml = filtered.slice(0, 35).map((p) => `
    <div class="player-card-row" style="cursor:default">
      <div class="row clickable" style="min-width:0;flex:1" data-action="open-player" data-id="${p.id}">
        ${renderPlayerPortrait(p, null, { size: 38 })}
        ${renderPosPill(p.pos)}
        <div style="min-width:0">
          <div class="fw-700">${esc(p.name)} (${p.age}세)</div>
          <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${p.hands}</div>
        </div>
      </div>
      <button class="btn btn-primary btn-xs" ${!isMyTurn ? 'disabled' : ''} data-action="inaugural-pick" data-id="${p.id}">지명</button>
    </div>
  `).join('');

  // #3 창단 드래프트 진행 중 기존 .draft-log-scroll DOM을 파괴하지 않고 새 지명만 추가 -> 스크롤 완전 자유!
  const existingRoot = elMain.querySelector('#inaugural-draft-root');
  if (existingRoot && existingRoot.dataset.started === String(isStarted)) {
    const statusEl = existingRoot.querySelector('#inaugural-status-slot');
    if (statusEl) statusEl.innerHTML = statusTagHtml;
    const roundEl = existingRoot.querySelector('#inaugural-round-info');
    if (roundEl) roundEl.innerHTML = `${d.currentRound}R ${isOddRound ? '정순' : '역순'} · 우리 순번: <b class="text-gold">1R #${mySeed} · 2R #${myR2Pick}</b>`;

    const logCard = existingRoot.querySelector('#inaugural-log-card');
    const logTitle = existingRoot.querySelector('#inaugural-log-title');
    const logBox = existingRoot.querySelector('#inaugural-log-scroll');
    if (logCard && logTitle && logBox) {
      logCard.style.display = allPicks.length > 0 ? '' : 'none';
      logTitle.textContent = `📜 전체 지명 현황 (${allPicks.length}명)`;
      const prevCnt = Number(logBox.dataset.count || 0);
      if (allPicks.length > prevCnt) {
        const addedHtml = allPicks.slice(prevCnt).map(renderLogRow).join('');
        logBox.insertAdjacentHTML('beforeend', addedHtml);
        logBox.dataset.count = String(allPicks.length);
      } else if (allPicks.length < prevCnt) {
        logBox.innerHTML = allPicks.map(renderLogRow).join('');
        logBox.dataset.count = String(allPicks.length);
      }
    }

    existingRoot.querySelectorAll('[data-action="set-ui"][data-key="inauguralPosFilter"]').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.val === posF);
    });
    const poolList = existingRoot.querySelector('#inaugural-pool-list');
    if (poolList) poolList.innerHTML = poolRowsHtml;
    return;
  }

  elMain.innerHTML = `
    <div id="inaugural-draft-root" data-started="${String(isStarted)}">
      <div class="card gold-border">
        <div class="row-between mb-6">
          <div class="card-title text-gold">🏆 ${league.year} 창단 멤버 드래프트</div>
          <span id="inaugural-status-slot">${statusTagHtml}</span>
        </div>
        <div id="inaugural-round-info" class="fs-11 text-sub mb-6">
          ${d.currentRound}R ${isOddRound ? '정순' : '역순'} · 우리 순번: <b class="text-gold">1R #${mySeed} · 2R #${myR2Pick}</b>
        </div>
        ${!isStarted ? `
          <button class="btn btn-primary w-full" data-action="start-draft-now" data-kind="INAUGURAL">▶ 창단 멤버 드래프트 시작하기</button>
        ` : `
          <div class="sim-grid" style="grid-template-columns:repeat(3,1fr)">
            <button class="btn btn-secondary btn-xs" data-action="skip-inaugural" data-rounds="1">1라운드 자동</button>
            <button class="btn btn-secondary btn-xs" data-action="skip-inaugural" data-rounds="10">10라운드 자동</button>
            <button class="btn btn-primary btn-xs" data-action="skip-inaugural" data-rounds="999">전체 스킵</button>
          </div>
        `}
      </div>

      <div id="inaugural-log-card" class="card" style="${allPicks.length > 0 ? '' : 'display:none'}">
        <div id="inaugural-log-title" class="card-title mb-6">📜 전체 지명 현황 (${allPicks.length}명)</div>
        <div id="inaugural-log-scroll" class="draft-log-scroll" data-count="${allPicks.length}">
          ${allPicks.map(renderLogRow).join('')}
        </div>
      </div>

      <div class="chip-row">
        ${[['ALL', '전체'], ['SP', '선발'], ['RP', '불펜'], ['C', '포수'], ['IF', '내야'], ['OF', '외야']].map(([k, lbl]) => `
          <button class="chip ${posF === k ? 'active' : ''}" data-action="set-ui" data-key="inauguralPosFilter" data-val="${k}">${lbl}</button>
        `).join('')}
      </div>

      <div class="card">
        <div class="card-title mb-6">지명 가능 선수 풀</div>
        <div id="inaugural-pool-list">${poolRowsHtml}</div>
      </div>
    </div>
  `;
}

// --- 2단계: 창단 첫 시즌 신인 드래프트 (5라운드 · 신인왕 자격!) ---
function renderInauguralRookieDraftScreen() {
  const d = league.inauguralRookieDraft;
  const userTeam = league.getTeam(league.userTeamId);
  const curTurnTeamId = d && !d.completed ? d.order[d.currentPickIndex] : null;
  const isStarted = !!d?.started;
  const isMyTurn = isStarted && simRuntime.mode !== 'LIVE_DRAFT' && !simRuntime.draftPickCooling && curTurnTeamId === league.userTeamId;
  const overallPick = d ? (d.currentRound - 1) * 10 + d.currentPickIndex + 1 : 0;
  const totalRounds = d?.totalRounds || 5;
  const myDraftSchedule = [];
  if (d) {
    for (let r = 1; r <= totalRounds; r++) {
      (d.order || []).forEach((tid, idx) => {
        if (tid !== league.userTeamId) return;
        const ov = (r - 1) * 10 + idx + 1;
        const done = d.completed || r < d.currentRound || (r === d.currentRound && idx < d.currentPickIndex);
        const now = !d.completed && r === d.currentRound && idx === d.currentPickIndex;
        myDraftSchedule.push({ round: r, overall: ov, done, now });
      });
    }
  }
  const nextMyPick = myDraftSchedule.find((x) => !x.done) || null;
  const allPicks = d?.history || [];

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill">
        ${renderTeamBadge(userTeam)}
        <div class="header-title-wrap">
          <div class="header-team-name">${league.year} 신인 드래프트</div>
          <div class="header-sub num">${d.currentRound} / ${d.totalRounds || 5} 라운드 · 전체 #${overallPick}순위</div>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ${uiState.inauguralRookieRosterView ? 'btn-primary' : 'btn-secondary'} btn-xs" data-action="toggle-rookie-roster">
          ${uiState.inauguralRookieRosterView ? '← 드래프트' : `내 로스터 (${league.getTeamPlayers(league.userTeamId).length})`}
        </button>
        <button class="icon-btn" data-action="open-settings" title="설정">⚙️</button>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');

  if (uiState.inauguralRookieRosterView) {
    const myPlayers = league.getTeamPlayers(league.userTeamId);
    const groups = [
      { label: '이번 신인 드래프트 지명', list: myPlayers.filter((p) => p.isTrueRookie) },
      { label: '선발 투수 (SP)', list: myPlayers.filter((p) => !p.isTrueRookie && p.pos === 'SP') },
      { label: '불펜 투수 (RP)', list: myPlayers.filter((p) => !p.isTrueRookie && p.pos === 'RP') },
      { label: '포수 (C)', list: myPlayers.filter((p) => !p.isTrueRookie && p.pos === 'C') },
      { label: '내야수 (1B·2B·3B·SS)', list: myPlayers.filter((p) => !p.isTrueRookie && ['1B', '2B', '3B', 'SS'].includes(p.pos)) },
      { label: '외야수 (LF·CF·RF)', list: myPlayers.filter((p) => !p.isTrueRookie && ['LF', 'CF', 'RF'].includes(p.pos)) }
    ];
    elMain.innerHTML = `
      <div class="card gold-border">
        <div class="card-title text-gold">📋 ${esc(userTeam.fullName)} 현재 로스터 (${myPlayers.length}명)</div>
      </div>
      ${groups.map((g) => {
        const sorted = g.list.slice().sort((a, b) => calcOVR(b) - calcOVR(a));
        return `
          <div class="card">
            <div class="card-head">
              <div class="card-title">${g.label}</div>
              <span class="tag ${sorted.length > 0 ? 'gold' : ''}">${sorted.length}명</span>
            </div>
            ${sorted.map((p) => `
              <div class="player-card-row" data-action="open-player" data-id="${p.id}">
                <div class="row" style="gap:6px">
                  ${renderPlayerPortrait(p, userTeam, { size: 34 })}
                  ${renderPosPill(p.pos)}
                  <div>
                    <div class="fw-700">${esc(p.name)} <span class="fs-11 text-dim">${p.age}세</span> ${p.isTrueRookie ? '<span class="tag green">신인</span>' : ''}</div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${p.hands}</div>
                  </div>
                </div>
                <span class="fs-11 text-gold fw-700 num">${fmtMoney(p.salary)}</span>
              </div>
            `).join('') || '<div class="fs-12 text-dim">해당 선수가 없습니다.</div>'}
          </div>
        `;
      }).join('')}
    `;
    return;
  }

  elMain.innerHTML = `
    <div class="card gold-border">
      <div class="row-between mb-6">
        <div class="card-title text-gold">🎓 ${league.year} 첫 시즌 신인 드래프트</div>
        <span class="tag gold">${d.currentRound}/${totalRounds}R · #${overallPick}</span>
      </div>
      ${myDraftSchedule.length > 0 ? `
        <div class="row mb-6" style="gap:4px;flex-wrap:wrap;align-items:center">
          <span class="fs-11 text-sub fw-700">내 지명권:</span>
          ${myDraftSchedule.map((pk) => `<span class="tag ${pk.now ? 'gold' : pk.done ? '' : 'blue'}" style="${pk.done ? 'opacity:0.45;text-decoration:line-through' : ''}">${pk.round}R #${pk.overall}</span>`).join('')}
        </div>
      ` : ''}
      ${!isStarted ? `
        <button class="btn btn-primary w-full" data-action="start-draft-now" data-kind="INAUGURAL_ROOKIE">▶ 신인 드래프트 시작하기</button>
      ` : `
        <div class="row-between">
          <span class="fs-12">${isMyTurn
            ? `<strong class="text-gold">우리 구단 ${d.currentRound}라운드 지명 차례! (#${overallPick}순위)</strong>`
            : `<strong class="text-blue">⏳ ${esc(league.getTeam(curTurnTeamId)?.short || '')} 지명 중${nextMyPick ? ` · 내 차례 ${nextMyPick.round}R #${nextMyPick.overall}` : ''}</strong>`}</span>
          <button class="btn btn-primary btn-xs" data-action="auto-inaugural-rookie">자동 완료 → 시즌 개막</button>
        </div>
      `}
    </div>

    ${allPicks.length > 0 ? `
      <div class="card">
        <div class="card-title mb-6">📜 전체 지명 현황 (${allPicks.length}명)</div>
        <div class="draft-log-scroll">
          ${allPicks.map((h) => `<div class="fs-11 ${h.teamId === league.userTeamId ? 'text-gold fw-700' : 'text-sub'}">${h.round}R #${h.pick} · <b>${esc(league.getTeam(h.teamId)?.short)}</b> ← ${esc(h.playerName)} (${h.pos}, ${h.age}세)</div>`).join('')}
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-title mb-6">드래프트 참가 신인 (${d.pool.length}명)</div>
      ${d.pool.slice(0, 30).map((p) => `
        <div class="player-card-row" style="cursor:default">
          <div class="row" style="min-width:0;flex:1">
            ${renderPlayerPortrait(p, null, { size: 36 })}
            ${renderPosPill(p.pos)}
            <div style="min-width:0">
              <div class="fw-700">${esc(p.name)} <span class="fs-11 text-dim">${p.age}세 · ${esc(p.schoolType || '고졸')} · ${p.hands}</span></div>
              <div class="fs-11 text-gold">${esc(p.amateurStats || '')}</div>
            </div>
          </div>
          <button class="btn btn-primary btn-xs" ${!isMyTurn ? 'disabled' : ''} data-action="inaugural-rookie-pick" data-id="${p.id}">지명</button>
        </div>
      `).join('')}
    </div>
  `;
}

// --- 구단 역대 시즌 기록 모달 (#4) ---
function renderClubHistoryModal(league, teamId) {
  const team = league.getTeam(teamId);
  if (!team) return '';
  const rows = league.getClubHistory(teamId) || [];
  const totalW = rows.reduce((s, r) => s + (r.w || 0), 0);
  const totalL = rows.reduce((s, r) => s + (r.l || 0), 0);
  const totalD = rows.reduce((s, r) => s + (r.d || 0), 0);
  const totalPct = (totalW + totalL) > 0 ? (totalW / (totalW + totalL)).toFixed(3) : '.000';
  const ksChampCount = Math.max(team.championships || 0, rows.filter((r) => r.ksChamp).length);
  const regChampCount = rows.filter((r) => r.regChamp).length;
  const retiredNumCount = (league.retiredNumbers || []).filter((r) => r.teamId === teamId).length;
  const hofCount = (league.hof || []).filter((h) => h.primaryTeamId === teamId).length;

  const uniqueMgrs = new Set(
    rows
      .map((r) => (r.managerId || r.managerName || '').trim())
      .filter((v) => v && v !== '-')
  );
  const totalR = rows.reduce((s, r) => s + (r.teamR || 0), 0);
  const totalHr = rows.reduce((s, r) => s + (r.teamHr || 0), 0);
  const totalSb = rows.reduce((s, r) => s + (r.teamSb || 0), 0);
  const totalErr = rows.reduce((s, r) => s + (r.teamErr || 0), 0);
  const totalSo = rows.reduce((s, r) => s + (r.teamSo || 0), 0);
  const totalSv = rows.reduce((s, r) => s + (r.teamSv || 0), 0);
  const avgRows = rows.filter((r) => Number(r.teamAvg || 0) > 0);
  const opsRows = rows.filter((r) => Number(r.teamOps || 0) > 0);
  const eraRows = rows.filter((r) => Number(r.teamEra || 0) > 0);
  const careerAvg = avgRows.length ? avgRows.reduce((s, r) => s + Number(r.teamAvg || 0), 0) / avgRows.length : 0;
  const careerOps = opsRows.length ? opsRows.reduce((s, r) => s + Number(r.teamOps || 0), 0) / opsRows.length : 0;
  const careerEra = eraRows.length ? eraRows.reduce((s, r) => s + Number(r.teamEra || 0), 0) / eraRows.length : 0;
  const careerSummaryRow = rows.length > 0 ? `
    <tr class="highlight-user fw-700">
      <td class="left fw-700">통산</td>
      <td class="left">${uniqueMgrs.size > 0 ? `${uniqueMgrs.size}명` : '-'}</td>
      <td>${totalW}-${totalL}${totalD ? `-${totalD}` : ''}</td>
      <td class="fw-700">${totalPct}</td>
      <td><b class="text-gold">우승 ${ksChampCount}회</b></td>
      <td>${totalR}</td>
      <td class="fw-700 text-gold">${totalHr}</td>
      <td>${totalSb}</td>
      <td class="fw-700 text-gold">${fmtAvg(careerAvg)}</td>
      <td>${careerOps.toFixed(3)}</td>
      <td>${totalErr}</td>
      <td class="fw-700 text-gold">${fmtEra(careerEra)}</td>
      <td>${totalSo}</td>
      <td>${totalSv}</td>
      <td>-</td>
    </tr>
  ` : '';

  return `
    <div class="modal-backdrop" data-action="close-club">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div class="row" style="gap:8px;align-items:flex-start">
            ${renderTeamBadge(team)}
            <div>
              <strong style="font-size:15px">${esc(team.fullName)} 역대 기록</strong>
              <div class="fs-11 text-sub">${esc(team.ballpark)} · 통산 ${totalW}승 ${totalL}패 (${totalPct})</div>
              <div class="fs-11 text-sub">한국시리즈 우승 <b class="text-gold">${ksChampCount}회</b> · 정규시즌 우승 <b class="text-blue">${regChampCount}회</b></div>
              <div class="fs-11 text-sub">영구결번 <b class="text-gold">${retiredNumCount}명</b> · 명예의 전당 <b class="text-gold">${hofCount}명</b></div>
            </div>
          </div>
          <button class="close-btn" data-action="close-club">✕</button>
        </div>
        <div class="modal-body">
          <div class="card" style="padding:8px">
            <div class="row-between mb-6" style="padding:2px 4px">
              <span class="fs-12 fw-700">📜 시즌별 팀 성적 (${rows.length}시즌)</span>
            </div>
            <div class="table-wrap">
              <table class="stat-table career-stat-table">
                <thead>
                  <tr>
                    <th class="left">시즌</th><th class="left">감독</th><th>승-패</th><th>승률</th>
                    <th class="text-gold">결과</th>
                    <th>득점</th><th class="text-gold">홈런</th><th>도루</th><th class="text-gold">타율</th><th>OPS</th>
                    <th>실책</th><th class="text-gold">ERA</th><th>탈삼진</th><th>세이브</th><th>팀연봉</th>
                  </tr>
                </thead>
                <tbody>
                  ${careerSummaryRow}
                  ${rows.map((r) => `
                    <tr class="${r.ksChamp ? 'highlight-user' : r.regChamp ? 'club-reg1-row' : ''}">
                      <td class="left fw-700">${r.year}</td>
                      <td class="left">${r.managerName ? `<span class="link-name clickable" data-action="open-manager" data-id="${esc(r.managerId || '')}" data-name="${esc(r.managerName)}">${esc(r.managerName)}</span>` : '-'}</td>
                      <td>${r.w}-${r.l}${r.d ? `-${r.d}` : ''}</td>
                      <td class="fw-700">${Number(r.pct || 0).toFixed(3)}</td>
                      <td class="text-gold ${r.ksChamp || r.regChamp ? 'fw-700' : ''}">${r.ksChamp ? '우승' : r.regChamp ? '정규1위' : `${r.rank || '-'}위`}</td>
                      <td>${r.teamR || 0}</td>
                      <td class="fw-700 text-gold">${r.teamHr || 0}</td>
                      <td>${r.teamSb || 0}</td>
                      <td class="fw-700 text-gold">${fmtAvg(r.teamAvg || 0)}</td>
                      <td>${Number(r.teamOps || 0).toFixed(3)}</td>
                      <td>${r.teamErr || 0}</td>
                      <td class="fw-700 text-gold">${fmtEra(r.teamEra || 0)}</td>
                      <td>${r.teamSo || 0}</td>
                      <td>${r.teamSv || 0}</td>
                      <td>${fmtMoney(r.teamPayroll || 0)}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="15" class="left text-dim">시즌 진행 후 구단 기록이 집계됩니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// --- 감독 역대 기록 모달 (#7) ---
function renderManagerModal(league, managerId) {
  const m = league.getManagerById(managerId);
  if (!m) return '';
  const curTeam = m.teamId ? league.getTeam(m.teamId) : null;
  const rows = league.getManagerHistory(m.id) || [];
  const totalW = rows.length ? rows.reduce((s, r) => s + (r.w || 0), 0) : (m.careerW || 0);
  const totalL = rows.length ? rows.reduce((s, r) => s + (r.l || 0), 0) : (m.careerL || 0);
  const totalD = rows.reduce((s, r) => s + (r.d || 0), 0);
  const totalPct = (totalW + totalL) > 0 ? (totalW / (totalW + totalL)).toFixed(3) : '.000';
  const ksCount = Math.max(m.championships || 0, rows.filter((r) => r.ksChamp).length);
  const regCount = rows.filter((r) => r.regChamp).length;
  const moyYearSet = new Set();
  for (const a of m.awards || []) {
    const match = String(a || '').match(/^(\d{4})\s+올해의 감독상/);
    if (match) moyYearSet.add(Number(match[1]));
  }
  for (const h of league.leagueHistory || []) {
    const ma = h?.managerAward;
    if (!ma) continue;
    const byId = ma.id && ma.id === m.id;
    const byName = !ma.id && m.name && String(ma.name || '').startsWith(m.name);
    if (byId || byName) moyYearSet.add(Number(h.year));
  }
  const moyYears = [...moyYearSet].filter((y) => y > 0).sort((a, b) => a - b);
  const isRetired = !!(m.retired || (league.retiredManagers || []).some((x) => x.id === m.id));
  const statusBadge = isRetired
    ? '<span class="tag">은퇴</span>'
    : curTeam
      ? `<span class="tag gold">${esc(curTeam.short)} 감독</span>`
      : '<span class="tag blue">야인 (선임 가능)</span>';

  return `
    <div class="modal-backdrop" data-action="close-manager">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div class="row" style="gap:8px;min-width:0">
            ${curTeam ? renderTeamBadge(curTeam) : '<div class="team-badge" style="background:#1c2b45">🧢</div>'}
            <div style="min-width:0">
              <div class="row" style="gap:5px;flex-wrap:wrap">
                <strong style="font-size:15px">${esc(m.name)} 감독</strong>
                ${statusBadge}
                <span class="tag blue">${esc(m.styleName || '')}</span>
                ${m.isFormerPlayer ? '<span class="tag gold">KBO 선수 출신</span>' : ''}
              </div>
              <div class="fs-11 text-sub">${m.age}세 · 통산 ${totalW}승 ${totalL}패${totalD ? ` ${totalD}무` : ''} (${totalPct}) · 우승 ${ksCount}회 · 정규1위 ${regCount}회${moyYears.length ? ` · 감독상 ${moyYears.length}회` : ''}</div>
            </div>
          </div>
          <button class="close-btn" data-action="close-manager">✕</button>
        </div>
        <div class="modal-body">
          ${moyYears.length > 0 ? `
            <div class="card gold-border" style="padding:9px 12px">
              <div class="row-between mb-6">
                <span class="fs-12 fw-700 text-gold">🏆 올해의 감독상 수상 내역</span>
                <span class="tag gold">${moyYears.length}회 수상</span>
              </div>
              <div class="chip-row" style="margin-bottom:0">
                ${moyYears.map((y) => `<span class="tag gold">${y}년 올해의 감독상</span>`).join('')}
              </div>
            </div>
          ` : ''}
          ${m.formerPlayerId ? `
            <div class="card gold-border" style="padding:10px 12px">
              <div class="row-between" style="gap:8px">
                <div style="min-width:0">
                  <div class="fs-11 fw-700 text-gold">⚾ KBO 선수 출신 감독</div>
                  ${m.playerCareerSummary ? `<div class="fs-11 text-sub mt-6">${esc(m.playerCareerSummary)}</div>` : ''}
                </div>
                <button class="btn btn-primary btn-xs" style="flex-shrink:0" data-action="open-player" data-id="${m.formerPlayerId}">선수 프로필 보기</button>
              </div>
            </div>
          ` : ''}

          <div class="card">
            <div class="card-head">
              <div class="card-title">📊 감독 역량</div>
              <span class="card-sub">${esc(m.styleDesc || '')}</span>
            </div>
            <div class="attr-grid">
              ${renderAttrBar('경기 작전', m.tactics)}
              ${renderAttrBar('유망주 육성', m.dev)}
              ${renderAttrBar('불펜 관리', m.bullpen)}
              ${renderAttrBar('타격 조련', m.battingFocus)}
              ${renderAttrBar('투수 조련', m.pitchingFocus)}
              ${renderAttrBar('유망주 기용', m.youthBias)}
            </div>
          </div>

          <div class="card" style="padding:8px">
            <div class="row-between mb-6" style="padding:2px 4px">
              <span class="fs-12 fw-700">📜 역대 감독 기록 (${rows.length}시즌)</span>
            </div>
            <div class="table-wrap">
              <table class="stat-table career-stat-table">
                <thead>
                  <tr>
                    <th class="left">년도</th>
                    <th class="left">구단</th>
                    <th>시즌결과</th>
                    <th>승패</th>
                    <th>승률</th>
                    <th class="text-gold">타율</th>
                    <th class="text-gold">홈런</th>
                    <th class="text-gold">ERA</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map((r) => {
                    const tObj = league.getTeam(r.teamId);
                    const resultHtml = r.ksChamp
                      ? '<b class="text-gold">우승</b>'
                      : r.regChamp
                        ? '<b class="text-blue">정규1위</b>'
                        : esc(r.resultLabel || `${r.rank || '-'}위`);
                    return `
                      <tr class="${r.ksChamp ? 'highlight-user' : r.regChamp ? 'club-reg1-row' : ''}">
                        <td class="left fw-700">${r.year}</td>
                        <td class="left"><span class="row link-name clickable" style="gap:4px" data-action="open-club" data-id="${r.teamId}">${tObj ? renderTeamLogo(tObj, 15) : ''}<span>${esc(tObj?.short || r.teamShort || '-')}</span></span></td>
                        <td>${resultHtml}</td>
                        <td>${r.w}-${r.l}${r.d ? `-${r.d}` : ''}</td>
                        <td class="fw-700">${Number(r.pct || 0).toFixed(3)}</td>
                        <td class="fw-700 text-gold">${r.teamAvg ? fmtAvg(r.teamAvg) : '-'}</td>
                        <td class="fw-700 text-gold">${r.teamHr ? r.teamHr : '-'}</td>
                        <td class="fw-700 text-gold">${r.teamEra ? fmtEra(r.teamEra) : '-'}</td>
                      </tr>
                    `;
                  }).join('') || '<tr><td colspan="8" class="left text-dim">아직 1군 지휘 기록이 없습니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// --- 국가대표 국제대회 역대 상세 모달 (로스터 + 경기 로그 + 클릭 시 박스스코어! #5) ---
function renderIntlHistoryModal(league, idx, selectedMatchIdx) {
  const rec = (league.internationalHistory || [])[idx];
  if (!rec) return '';
  const matches = rec.matches || [];
  const roster = rec.roster || [];
  const selMatch = (selectedMatchIdx !== null && selectedMatchIdx !== undefined) ? matches[selectedMatchIdx] : null;

  let matchBoxHtml = '';
  if (selMatch) {
    const krInns = selMatch.krInnings || [];
    const oppInns = selMatch.oppInnings || [];
    const maxInn = Math.max(9, krInns.length, oppInns.length);
    const hasOppBox = (selMatch.oppBattersBox?.length > 0 || selMatch.oppPitchersBox?.length > 0);
    const side = (uiState.intlBoxSide === 'opp' && hasOppBox) ? 'opp' : 'kr';
    const showOpp = side === 'opp';
    const boxBats = showOpp ? (selMatch.oppBattersBox || []) : (selMatch.krBattersBox || []);
    const boxPits = showOpp ? (selMatch.oppPitchersBox || []) : (selMatch.krPitchersBox || []);

    matchBoxHtml = `
      <div class="card gold-border">
        <div class="card-head">
          <div class="card-title text-gold">📋 ${esc(selMatch.stage)} · 🇰🇷 한국 ${selMatch.krScore} : ${selMatch.oppScore} ${selMatch.oppFlag || ''} ${esc(selMatch.opponent)}</div>
          <span class="tag ${selMatch.won ? 'green' : 'red'}">${selMatch.won ? '승리' : '패배'}</span>
        </div>
        <div class="table-wrap mb-6">
          <table class="linescore">
            <thead><tr><th class="left">국가</th>${Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>R</th></tr></thead>
            <tbody>
              <tr><td class="team-col">🇰🇷 한국</td>${Array.from({ length: maxInn }, (_, i) => `<td>${krInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${selMatch.krScore}</td></tr>
              <tr><td class="team-col">${selMatch.oppFlag || ''} ${esc(selMatch.opponent)}</td>${Array.from({ length: maxInn }, (_, i) => `<td>${oppInns[i] ?? '-'}</td>`).join('')}<td class="total-col">${selMatch.oppScore}</td></tr>
            </tbody>
          </table>
        </div>
        ${hasOppBox ? `
          <div class="seg-tabs mb-6">
            <button class="seg-btn ${!showOpp ? 'active' : ''}" data-action="set-ui" data-key="intlBoxSide" data-val="kr">🇰🇷 한국</button>
            <button class="seg-btn ${showOpp ? 'active' : ''}" data-action="set-ui" data-key="intlBoxSide" data-val="opp">${selMatch.oppFlag || ''} ${esc(selMatch.opponent)}</button>
          </div>
        ` : ''}
        ${(boxBats.length > 0) ? `
          <div class="fs-11 fw-700 text-sub mb-6">${showOpp ? `${selMatch.oppFlag || ''} ${esc(selMatch.opponent)}` : '🇰🇷 대표팀'} 타자 박스스코어</div>
          <div class="table-wrap mb-6">
            <table class="stat-table career-stat-table">
              <thead><tr><th class="left">타자</th>${showOpp ? '<th>리그</th>' : ''}<th>포지션</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th>득점</th><th>볼넷</th><th>삼진</th></tr></thead>
              <tbody>
                ${boxBats.map((b) => `
                  <tr class="${b.id ? 'clickable' : ''}" ${b.id ? `data-action="${b.isWorld ? 'open-world-player' : 'open-player'}" data-id="${b.id}"` : ''}>
                    <td class="left fw-700 link-name">${esc(b.name)}</td>
                    ${showOpp ? `<td><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(b.league || '-')}</span></td>` : ''}
                    <td>${b.pos}</td>
                    <td>${b.ab ?? 0}</td><td>${b.h ?? 0}</td><td>${b.hr ?? 0}</td><td>${b.rbi ?? 0}</td><td>${b.r ?? (b.hr || 0)}</td><td>${b.bb ?? 0}</td><td>${b.so ?? 0}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
        ${(boxPits.length > 0) ? `
          <div class="fs-11 fw-700 text-sub mb-6">${showOpp ? `${selMatch.oppFlag || ''} ${esc(selMatch.opponent)}` : '🇰🇷 대표팀'} 투수 박스스코어</div>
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

  return `
    <div class="modal-backdrop" data-action="close-intl">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div>
            <strong style="font-size:15px">🇰🇷 ${rec.year} ${esc(rec.tournamentName)}</strong>
            <div class="fs-11 text-gold fw-700">${esc(rec.placement)} · 대표팀 평균 OVR ${rec.avgOvr || '-'}${rec.mvp?.name ? ` · MVP ${esc(rec.mvp.name)}` : ''}</div>
          </div>
          <button class="close-btn" data-action="close-intl">✕</button>
        </div>
        <div class="modal-body">
          <div class="card">
            <div class="card-head">
              <div class="card-title">📅 경기 로그 (${matches.length}경기)</div>
            </div>
            ${matches.map((m, mi) => `
              <div class="game-row clickable ${selectedMatchIdx === mi ? 'my-game' : ''}" data-action="pick-intl-match" data-idx="${mi}">
                <span class="tag">${esc(m.stage)}</span>
                <span class="fw-700">🇰🇷 한국 <span class="num ${m.won ? 'text-green' : 'text-red'}">${m.krScore} : ${m.oppScore}</span> ${esc(m.opponent)}</span>
                <span class="fs-11 ${m.won ? 'text-green' : 'text-red'} fw-700">${m.won ? '승' : '패'} ›</span>
              </div>
            `).join('') || '<div class="fs-12 text-dim">저장된 경기 로그가 없습니다.</div>'}
          </div>

          ${matchBoxHtml}

          <div class="card">
            <div class="card-title mb-6">👥 대표팀 소집 로스터 (${roster.length}명)</div>
            <div class="table-wrap">
              <table class="stat-table" style="font-size:11px">
                <thead><tr><th class="left">포지션</th><th class="left">선수</th><th>소속</th><th>나이</th><th>오버롤</th></tr></thead>
                <tbody>
                  ${roster.map((p) => `
                    <tr class="${p.id ? 'clickable' : ''}" ${p.id ? `data-action="open-player" data-id="${p.id}"` : ''}>
                      <td class="left">${renderPosPill(p.pos)}</td>
                      <td class="left fw-700 link-name">${esc(p.name)}</td>
                      <td>${esc(p.teamShort || '-')}</td>
                      <td>${p.age || '-'}</td>
                      <td class="text-gold fw-700">${p.ovr || '-'}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="5" class="left text-dim">로스터 기록이 없습니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// --- 해외 국가대표 선수 상세 프로필 모달 (#7 소속 리그 & 연도별 성적/은퇴 이력!) ---
function renderWorldPlayerModal(league, worldPlayerId) {
  const wp = league.getWorldPlayer(worldPlayerId);
  if (!wp) return '';
  const pit = isPitcher(wp.pos);
  const hist = [...(wp.history || [])].reverse();
  return `
    <div class="modal-backdrop" data-action="close-world-player">
      <div class="modal-sheet">
        <div class="modal-head">
          <div class="row" style="gap:10px;min-width:0">
            ${renderMysteryPortrait({ size: 52 })}
            <div style="min-width:0">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${renderPosPill(wp.pos)}
                <strong style="font-size:16px">${wp.flag || '🌐'} ${esc(wp.name)}</strong>
                <span class="tag blue">${esc(wp.league || '-')}</span>
                ${wp.retired ? '<span class="tag red">은퇴</span>' : ''}
              </div>
              <div class="fs-11 text-sub mt-6">${esc(wp.country)} 대표팀 · ${wp.age}세 · 오버롤 <b class="text-gold">${wp.ovr}</b>${wp.retiredYear ? ` (${wp.retiredYear}년 은퇴)` : ''}</div>
            </div>
          </div>
          <button class="close-btn" data-action="close-world-player">✕</button>
        </div>
        <div class="modal-body">
          <div class="card" style="padding:8px">
            <div class="card-title mb-6">📊 소속 리그 연도별 성적</div>
            <div class="table-wrap">
              <table class="stat-table career-stat-table">
                <thead>
                  ${pit
                    ? '<tr><th class="left">시즌</th><th class="left">리그</th><th>OVR</th><th>경기</th><th>이닝</th><th>승</th><th>패</th><th>세</th><th>삼진</th><th class="text-gold">ERA</th></tr>'
                    : '<tr><th class="left">시즌</th><th class="left">리그</th><th>OVR</th><th>경기</th><th>타수</th><th>안타</th><th>홈런</th><th>타점</th><th class="text-gold">타율</th><th>OPS</th></tr>'}
                </thead>
                <tbody>
                  ${hist.map((h) => pit ? `
                    <tr>
                      <td class="left fw-700">${h.year}</td>
                      <td class="left"><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(h.league)}</span></td>
                      <td>${h.ovr}</td><td>${h.pg}</td><td>${h.ip}</td><td>${h.w}</td><td>${h.l}</td><td>${h.sv || 0}</td><td>${h.so}</td>
                      <td class="fw-700 text-gold">${Number(h.era || 0).toFixed(2)}</td>
                    </tr>
                  ` : `
                    <tr>
                      <td class="left fw-700">${h.year}</td>
                      <td class="left"><span class="tag blue" style="font-size:9px;padding:0 4px">${esc(h.league)}</span></td>
                      <td>${h.ovr}</td><td>${h.g}</td><td>${h.ab}</td><td>${h.h}</td><td>${h.hr}</td><td>${h.rbi}</td>
                      <td class="fw-700 text-gold">${fmtAvg(h.avg || 0)}</td>
                      <td>${Number(h.ops || 0).toFixed(3)}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="10" class="left text-dim">기록이 없습니다.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// --- 최근경기 박스스코어 모달 (#9) ---
function renderGameBoxModal(league, gameIdx) {
  const g = (league.lastDayGames || [])[gameIdx];
  if (!g) return '';
  const away = league.getTeam(g.awayId);
  const home = league.getTeam(g.homeId);

  return `
    <div class="modal-backdrop" data-action="close-game-box">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div>
            <strong style="font-size:15px">🏟️ ${esc(away?.short || '')} ${g.awayScore} : ${g.homeScore} ${esc(home?.short || '')}</strong>
            <div class="fs-11 text-sub">${esc(g.dateLabel || '')} 박스스코어</div>
          </div>
          <button class="close-btn" data-action="close-game-box">✕</button>
        </div>
        <div class="modal-body">
          ${g.awayBatters?.length ? renderBoxscoreCard(league, g, uiState.boxSide) : '<div class="card fs-12 text-dim">이 경기의 상세 박스스코어가 저장되지 않았습니다.</div>'}
        </div>
      </div>
    </div>
  `;
}

// --- 10개 구단 로스터 탐색 수상자 선정 모달 ---
function renderAwardRosterPickerModal(league, picker) {
  if (!picker) return '';

  if (picker.filterPos === 'MGR') {
    const standings = league.getStandings();
    const mgrRows = standings.map((st) => {
      const m = league.getTeamManager(st.id);
      const t = league.getTeam(st.id);
      return { st, m, t };
    }).filter((x) => x.m);

    return `
      <div class="modal-backdrop" data-action="close-award-picker">
        <div class="modal-sheet full">
          <div class="modal-head">
            <div>
              <strong style="font-size:15px">🏅 ${esc(picker.label)} 선정</strong>
              <div class="fs-11 text-sub">10개 구단 감독 중 수상자를 직접 선택하세요.</div>
            </div>
            <button class="close-btn" data-action="close-award-picker">✕</button>
          </div>
          <div class="modal-body">
            ${mgrRows.map(({ st, m, t }) => `
              <div class="player-card-row" style="cursor:default">
                <div class="row" style="min-width:0;flex:1">
                  ${renderTeamBadge(t, true)}
                  <div style="min-width:0">
                    <div class="fw-700"><span class="link-name clickable" data-action="open-manager" data-id="${m.id}">${esc(m.name)} 감독</span> <span class="fs-11 text-gold">${st.rank}위 (${st.w}승 ${st.l}패)</span></div>
                    <div class="fs-11 text-sub">${esc(t.fullName)} · ${esc(m.styleName)} · 작전 ${m.tactics} · 육성 ${m.dev}</div>
                  </div>
                </div>
                <button class="btn btn-primary btn-xs" data-action="pick-award-player" data-id="${m.id}">선정</button>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  const teamId = picker.teamId || league.userTeamId;
  const curTeam = league.getTeam(teamId);
  const viewMode = picker.viewMode || 'NOMINEES';
  const filterPos = picker.filterPos || 'ALL';
  const showAllPos = !!picker.showAllPos || filterPos === 'ALL';

  const isUtilityAward = filterPos === 'UT' || String(picker.targetKey || '').endsWith('_UT');
  const awStyleForPicker = league.offseason?.awards?.awardStyle || league.awardStyle || 'KBO';
  const pickerCat = String(picker.targetKey || '').startsWith('mlb_ss_') ? 'SS'
    : String(picker.targetKey || '').startsWith('def_') ? 'DEF' : 'GG';
  const matchesPos = (p) => {
    if (showAllPos || filterPos === 'ALL') return true;
    if (filterPos === 'P') return isPitcher(p.pos);
    if (filterPos === 'BAT') return !isPitcher(p.pos);
    if (filterPos === 'UT') {
      if (isPitcher(p.pos)) return false;
      const ev = evaluateBatterAwardPositions(p, league.seasonGames || 144);
      if (isQualifiedForAnyFixedPos(ev, pickerCat, awStyleForPicker)) return false;
      return ev.isUtility || ev.entries.length >= 2;
    }
    if (filterPos === 'OF') {
      if (isPitcher(p.pos)) return false;
      const ev = evaluateBatterAwardPositions(p, league.seasonGames || 144);
      return ev.qualifiesIntegratedOF(false) || (['LF', 'CF', 'RF'].includes(p.pos) && !ev.isStrictUtility);
    }
    if (!isPitcher(p.pos)) {
      const ev = evaluateBatterAwardPositions(p, league.seasonGames || 144);
      return ev.qualifiesSinglePos(filterPos, false) || (p.pos === filterPos && !ev.isStrictUtility);
    }
    return p.pos === filterPos;
  };

  const isDefenseAward = picker.targetKey === 'platinum'
    || String(picker.targetKey || '').startsWith('def_')
    || String(picker.targetKey || '').startsWith('mlb_gg_');
  const isOffenseAward = picker.targetKey === 'jangHyoJo'
    || String(picker.targetKey || '').startsWith('mlb_ss_');

  let listPlayers = [];
  if (viewMode === 'NOMINEES') {
    const aw = league.offseason?.awards;
    const rawCands = picker.targetType === 'major'
      ? (aw?.nominees?.[picker.targetKey] || [])
      : ((aw?.positionAwards || []).find((x) => x.key === picker.targetKey)?.nominees || []);
    listPlayers = rawCands.map((c) => league.getPlayer(c.id)).filter(Boolean);
  } else {
    listPlayers = league.getTeamPlayers(teamId)
      .filter(matchesPos)
      .filter((p) => {
        if (picker.targetKey === 'roy') {
          return isRoyEligiblePlayer(p);
        }
        if (picker.targetKey === 'mip' || picker.targetKey === 'comeback') {
          return !p.isForeign && !p.isAsiaQuarter && !isRoyEligiblePlayer(p);
        }
        return true;
      })
      .sort((a, b) => {
        if (isDefenseAward) return (b.stats.dWar || 0) - (a.stats.dWar || 0) || calcOVR(b) - calcOVR(a);
        if (isOffenseAward) return (b.stats.bWar || 0) - (a.stats.bWar || 0) || calcOVR(b) - calcOVR(a);
        return (b.stats.war || 0) - (a.stats.war || 0) || calcOVR(b) - calcOVR(a);
      });
  }

  const formatStatHtml = (p) => {
    const utilPosLine = isUtilityAward && !isPitcher(p.pos)
      ? (() => {
          const ev = evaluateBatterAwardPositions(p, league.seasonGames || 144);
          return ev.posBreakdown ? `<div class="fs-11 text-blue fw-700" style="line-height:1.35">${renderPosBreakdownHtml(ev.posBreakdown, '출장: ')}</div>` : '';
        })()
      : '';
    if (isDefenseAward) {
      const ch = (p.stats.po || 0) + (p.stats.ast || 0) + (p.stats.err || 0);
      const fpct = isPitcher(p.pos)
        ? (ch > 0 ? (((p.stats.po || 0) + (p.stats.ast || 0)) / ch).toFixed(3) : '1.000')
        : calcBattingMetrics(p.stats, p).fpct.toFixed(3);
      return `${utilPosLine}<div class="fs-11 text-gold num">수비율 ${fpct} · 보살 ${p.stats.ast || 0} · dWAR ${fmtWar(p.stats.dWar)}</div>`;
    }
    if (isOffenseAward && !isPitcher(p.pos)) {
      const m = calcBattingMetrics(p.stats, p);
      return `
        ${utilPosLine}
        <div class="fs-11 text-gold num">타율 ${fmtAvg(m.avg)} · ${p.stats.hr || 0}홈런 · ${p.stats.rbi || 0}타점</div>
        <div class="fs-11 text-sub num">OPS ${m.ops.toFixed(3)} · wRC+ ${m.wrcPlus || 0} · bWAR ${fmtWar(p.stats.bWar)}</div>
      `;
    }
    if (isPitcher(p.pos)) {
      const m = calcPitchingMetrics(p.stats, p);
      return `<div class="fs-11 text-gold num">${p.stats.w}승 ${p.stats.l}패 ${p.stats.hld}홀 ${p.stats.sv}세 · ERA ${fmtEra(m.era)} · ${p.stats.pso}K · WAR ${fmtWar(p.stats.war)}</div>`;
    }
    const m = calcBattingMetrics(p.stats, p);
    return `${utilPosLine}<div class="fs-11 text-gold num">타율 ${fmtAvg(m.avg)} · ${p.stats.hr}홈런 ${p.stats.rbi}타점 · OPS ${m.ops.toFixed(3)} · dWAR ${fmtWar(p.stats.dWar)} · WAR ${fmtWar(p.stats.war)}</div>`;
  };

  return `
    <div class="modal-backdrop" data-action="close-award-picker">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div>
            <strong style="font-size:15px">🏅 ${esc(picker.label)} 선정</strong>
            <div class="fs-11 text-sub">구단 탭을 이동하며 원하는 선수를 직접 픽하세요.</div>
          </div>
          <button class="close-btn" data-action="close-award-picker">✕</button>
        </div>
        <div class="modal-body">
          <div class="chip-row" style="margin-bottom:8px">
            <button class="chip ${viewMode === 'NOMINEES' ? 'active' : ''}" data-action="award-picker-mode" data-val="NOMINEES">⭐ 유력 후보 TOP5</button>
            ${league.teams.map((t) => `
              <button class="chip ${viewMode === 'ROSTER' && t.id === teamId ? 'active' : ''}" data-action="award-picker-team" data-id="${t.id}">${esc(t.short)}</button>
            `).join('')}
          </div>

          ${viewMode === 'ROSTER' && filterPos !== 'ALL' ? `
            <div class="row-between mb-6">
              <span class="fs-11 text-sub">${esc(curTeam?.fullName || '')} 로스터 (${listPlayers.length}명)</span>
              <button class="chip ${!showAllPos ? 'active' : ''}" data-action="award-picker-toggle-pos">
                ${showAllPos ? `추천 포지션(${filterPos})만 보기` : `팀 전체 선수 보기`}
              </button>
            </div>
          ` : `
            <div class="fs-11 text-sub mb-6">
              ${viewMode === 'NOMINEES' ? '리그 유력 후보 TOP 5' : `${esc(curTeam?.fullName || '')} 전체 선수 (${listPlayers.length}명)`}
            </div>
          `}

          ${listPlayers.slice(0, 68).map((p) => {
            const pTeam = league.getTeam(p.teamId);
            return `
              <div class="player-card-row" style="cursor:default">
                <div class="row" style="min-width:0;flex:1">
                  ${renderPlayerPortrait(p, pTeam, { size: 36 })}
                  ${renderPosPill(p.pos)}
                  <div style="min-width:0">
                    <div class="fw-700 fs-12">
                      <span class="link-name" data-action="open-player" data-id="${p.id}">${esc(p.name)}</span>
                      <span class="fs-11 text-dim">${esc(pTeam?.short || '')} · ${p.age}세 · 오버롤 ${calcOVR(p)}</span>
                    </div>
                    ${formatStatHtml(p)}
                  </div>
                </div>
                <button class="btn btn-primary btn-xs" data-action="pick-award-player" data-id="${p.id}">선정</button>
              </div>
            `;
          }).join('') || '<div class="fs-12 text-dim">해당 포지션 선수가 없습니다.</div>'}
        </div>
      </div>
    </div>
  `;
}

// --- 3단계: 창단 초대 감독 직접 선임 (#29) ---
function renderInauguralManagerScreen() {
  const userTeam = league.getTeam(league.userTeamId);
  const freeMgrs = (league.managers || [])
    .filter((m) => !m.teamId)
    .sort((a, b) => (b.tactics + b.dev + b.bullpen) - (a.tactics + a.dev + a.bullpen));

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill">
        ${renderTeamBadge(userTeam)}
        <div class="header-title-wrap">
          <div class="header-team-name">${esc(userTeam.fullName)} 초대 감독 선임</div>
          <div class="header-sub">${league.year} 창단 시즌 개막 준비</div>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="icon-btn" data-action="open-settings" title="설정">⚙️</button>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');

  elMain.innerHTML = `
    <div class="card gold-border">
      <div class="card-title text-gold mb-6">🧢 ${esc(userTeam.fullName)} 초대 감독 선택</div>
      <div class="fs-11 text-sub">구단의 첫 시즌을 이끌 초대 감독을 선임하세요.</div>
    </div>
    <div class="card">
      ${freeMgrs.map((m) => `
        <div class="player-card-row" style="cursor:default">
          <div style="min-width:0;flex:1">
            <div class="row" style="flex-wrap:wrap;gap:4px">
              <strong class="link-name clickable" data-action="open-manager" data-id="${m.id}">${esc(m.name)}</strong>
              <span class="tag blue">${esc(m.styleName)}</span>
              <span class="fs-11 text-dim">${m.age}세</span>
            </div>
            <div class="fs-11 text-dim mt-6">${esc(m.styleDesc)}</div>
            <div class="fs-11 text-sub mt-6 num">작전 ${m.tactics} · 육성 ${m.dev} · 불펜 ${m.bullpen} · 타격 ${m.battingFocus} · 투수 ${m.pitchingFocus} · 성향 ${m.youthBias} · ${fmtMoney(m.salary)}</div>
          </div>
          <button class="btn btn-primary btn-xs" data-action="hire-manager" data-id="${m.id}">선임</button>
        </div>
      `).join('')}
    </div>
  `;
}

// --- 로스터 68명 정원 초과 시 방출 선수 선택 / 영입 포기 모달 (#14 & #15 외국인 제외!) ---
function renderRosterTrimModal(league, trim) {
  if (!trim) return '';
  const userTeam = league.getTeam(league.userTeamId);
  const myPlayersAll = league.getTeamPlayers(league.userTeamId);
  const myPlayers = myPlayersAll.filter((p) => !p.isForeign && !p.isAsiaQuarter);
  const filter = trim.filter || 'FARM';
  const selSet = new Set(trim.selectedCutIds || []);
  const needed = Math.max(1, trim.needed || 1);

  const filtered = myPlayers
    .filter((p) => {
      if (filter === 'FARM') return p.rosterLevel !== 1;
      if (filter === 'P') return isPitcher(p.pos);
      if (filter === 'B') return !isPitcher(p.pos);
      return true;
    })
    .sort((a, b) => (a.rosterLevel === 2 ? -1 : 1) - (b.rosterLevel === 2 ? -1 : 1) || calcOVR(a) - calcOVR(b));

  return `
    <div class="modal-backdrop" data-action="cancel-roster-trim">
      <div class="modal-sheet full">
        <div class="modal-head">
          <div>
            <strong style="font-size:15px" class="text-gold">⚠️ 로스터 정원 초과 (${myPlayersAll.length}/68명)</strong>
            <div class="fs-11 text-sub"><b>${esc(trim.targetLabel)}</b> 영입을 위해 <b>${needed}명</b>을 방출하거나 영입을 포기하세요.</div>
          </div>
          <button class="close-btn" data-action="cancel-roster-trim">✕</button>
        </div>
        <div class="modal-body">
          <div class="row-between mb-6" style="gap:6px;flex-wrap:wrap">
            <div class="chip-row" style="margin-bottom:0">
              <button class="chip ${filter === 'FARM' ? 'active' : ''}" data-action="set-trim-filter" data-val="FARM">2군 우선</button>
              <button class="chip ${filter === 'ALL' ? 'active' : ''}" data-action="set-trim-filter" data-val="ALL">전체 (${myPlayers.length})</button>
              <button class="chip ${filter === 'P' ? 'active' : ''}" data-action="set-trim-filter" data-val="P">투수</button>
              <button class="chip ${filter === 'B' ? 'active' : ''}" data-action="set-trim-filter" data-val="B">타자</button>
            </div>
            <span class="tag ${selSet.size === needed ? 'green' : 'gold'}">선택 ${selSet.size} / ${needed}명</span>
          </div>

          <div class="row mb-6" style="gap:6px">
            <button class="btn btn-primary btn-sm" style="flex:1" ${selSet.size !== needed ? 'disabled' : ''} data-action="confirm-roster-trim">
              선택 방출 후 영입 확정
            </button>
            <button class="btn btn-danger btn-sm" data-action="cancel-roster-trim">영입 포기</button>
          </div>

          ${filtered.map((p) => {
            const isSel = selSet.has(p.id);
            const isCap = league.isPlayerCaptain?.(p.id, league.userTeamId);
            return `
              <div class="player-card-row ${isSel ? 'selected' : ''}" data-action="toggle-trim-cut" data-id="${p.id}">
                <div class="row" style="min-width:0;flex:1;gap:6px">
                  ${renderPlayerPortrait(p, userTeam, { size: 32 })}
                  ${renderPosPill(p.pos)}
                  <div style="min-width:0">
                    <div class="fw-700 fs-12">
                      ${esc(p.name)} <span class="fs-10 text-dim">${p.age}세</span>
                      <span class="tag ${p.rosterLevel === 1 ? 'green' : ''}" style="font-size:9px;padding:0 4px">${p.rosterLevel === 1 ? '1군' : '2군'}</span>
                      ${isCap ? '<span class="tag gold" style="font-size:9px;padding:0 4px">주장</span>' : ''}
                    </div>
                    <div class="fs-11 text-sub">오버롤 <b>${calcOVR(p)}</b> · 잠재력 ${renderPotential(p.potentialTier)} · ${fmtMoney(p.salary)}</div>
                  </div>
                </div>
                <span class="tag ${isSel ? 'red' : ''}">${isSel ? '방출 선택' : '선택'}</span>
              </div>
            `;
          }).join('') || '<div class="fs-12 text-dim">해당 조건의 선수가 없습니다.</div>'}
        </div>
      </div>
    </div>
  `;
}

// --- 전용 경기장 화면 (KBO 정규·가을야구 + 국가대표 국제대회 완전 통합!) ---
function renderMatchScreen() {
  const isLive = simRuntime.mode === 'LIVE_GAME' && simRuntime.liveGame;
  const g = isLive ? simRuntime.liveGame : (uiState.lastScreenGame || league.lastUserGame);
  const away = g ? (g.awayTeamInfo || league.getTeam(g.awayId)) : null;
  const home = g ? (g.homeTeamInfo || league.getTeam(g.homeId)) : null;
  const batchLeft = simRuntime.batchRemaining || 0;
  const titleTxt = g?.isNationalGame
    ? `${away?.flag || '🇰🇷'} ${esc(away?.short || '한국')} vs ${home?.flag || ''} ${esc(home?.short || g.opponent || '')}`
    : g?.isAllStarGame
      ? `⭐ ${esc(away?.fullName || '드림 올스타')} vs ${esc(home?.fullName || '나눔 올스타')}`
      : (away && home ? `🏟️ ${esc(away.short)} vs ${esc(home.short)}` : '🏟️ 경기 중계');
  const fastPsBusy = Boolean(simRuntime.fastPostseasonSeries);
  const showBatchRec = !g?.isNationalGame && !g?.isAllStarGame && !fastPsBusy
    && ((simRuntime.batchTotal || 0) > 0 || (simRuntime.batchWins + simRuntime.batchLosses + simRuntime.batchDraws) > 0);
  const batchRecTxt = showBatchRec
    ? ` · 이번 진행 ${simRuntime.batchWins}승 ${simRuntime.batchLosses}패${simRuntime.batchDraws ? ` ${simRuntime.batchDraws}무` : ''}`
    : '';
  const subTxt = isLive
    ? (fastPsBusy ? `⏩ ${esc(g?.dateLabel || '포스트시즌')} 고속 진행 중` : batchLeft > 1 ? `🔴 자동진행 (남은 ${batchLeft}G)${batchRecTxt}` : (g?.isNationalGame ? `🔴 ${esc(g.dateLabel || '국제대회')} 진행 중` : `🔴 경기 진행 중${batchRecTxt}`))
    : fastPsBusy
      ? '⏩ 다음 경기 준비 중...'
      : (g?.isNationalGame ? `✅ ${esc(g.dateLabel || '국제대회')} 종료` : `✅ 경기 종료${batchRecTxt}`);

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill">
        <div class="header-title-wrap">
          <div class="header-team-name">${titleTxt}</div>
          <div class="header-sub">${subTxt}</div>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn btn-secondary btn-xs" data-action="exit-match-screen">
          나가기
        </button>
        <button class="icon-btn" title="설정" data-action="open-settings">⚙️</button>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');
  elMain.innerHTML = renderDedicatedMatchScreen(league, uiState, simRuntime);
}

// --- 전용 스토브리그 전체 화면 ---
function renderStoveLeagueScreen() {
  const t = league.getTeam(league.userTeamId);
  const step = league.offseasonStep;
  const phaseInfo = OFFSEASON_PHASES[step];
  const isBusyNT = simRuntime.mode === 'LIVE_NT';

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill">
        ${renderTeamBadge(t)}
        <div class="header-title-wrap">
          <div class="header-team-name">🔥 ${league.year} 스토브리그</div>
          <div class="header-sub num">${step + 1}/${OFFSEASON_PHASES.length}단계 · ${esc(phaseInfo?.label || '')}</div>
        </div>
      </div>
      <div class="row" style="gap:6px">
        <button class="btn ${uiState.stoveRosterPeek ? 'btn-primary' : 'btn-secondary'} btn-xs" ${isBusyNT ? 'disabled' : ''} data-action="toggle-stove-roster">
          ${uiState.stoveRosterPeek ? '스토브리그' : '선수단'}
        </button>
        <button class="icon-btn" title="설정" data-action="open-settings">⚙️</button>
      </div>
    </div>
  `;
  elNav.style.display = 'none';
  elMain.classList.add('no-nav');

  if (uiState.stoveRosterPeek) {
    elMain.innerHTML = renderRosterView(league, uiState);
  } else {
    elMain.innerHTML = renderOffseasonHub(league, uiState, simRuntime);
  }
}

// --- 전용 설정 모달 (#12 방출 확인창 토글 추가!) ---
function renderSettingsModal() {
  const adminMode = !!league.settings?.adminMode;
  const manualAwards = !!league.settings?.manualAwards;
  const manualHofRetired = !!league.settings?.manualHofRetired;
  const manualNT = !!league.settings?.manualNationalTeam;
  const noFiring = !!league.settings?.noFiring;
  const confirmRelease = league.settings?.confirmRelease !== false;
  const fastOtherPostseason = league.settings?.fastOtherPostseason !== false;
  const simStyle = league.settings?.simStyle || 'FAST_TO_9';
  const canFastForward = adminMode && league.phase !== 'INAUGURAL_DRAFT' && league.phase !== 'INAUGURAL_ROOKIE_DRAFT' && league.phase !== 'INAUGURAL_MANAGER';

  return `
    <div class="modal-backdrop" data-action="close-settings">
      <div class="modal-sheet">
        <div class="modal-head">
          <strong style="font-size:16px">⚙️ 게임 설정</strong>
          <button class="close-btn" data-action="close-settings">✕</button>
        </div>
        <div class="modal-body">
          <div class="card">
            <div class="card-title mb-6">🎬 경기 시뮬레이션 스타일</div>
            <div class="stack">
              ${SIM_STYLES.map((s) => `
                <div class="player-card-row ${simStyle === s.id ? 'selected' : ''}" data-action="set-sim-style" data-val="${s.id}" style="margin-bottom:0">
                  <div>
                    <div class="fw-700 fs-12">${esc(s.label)}</div>
                    <div class="fs-11 text-dim">${esc(s.desc)}</div>
                  </div>
                  <span class="tag ${simStyle === s.id ? 'gold' : ''}">${simStyle === s.id ? '선택됨' : '선택'}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="card ${adminMode ? 'gold-border' : ''}">
            <div class="card-title mb-6">🎛️ 진행 & 권한 설정</div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">🛠️ 관리자 모드</div>
                <div class="fs-11 text-dim">즉시 스킵 및 타임머신 활성화</div>
              </div>
              <button class="toggle-pill ${adminMode ? 'on' : ''}" data-action="toggle-setting" data-key="adminMode"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">🏅 수상자 직접 선정</div>
                <div class="fs-11 text-dim">모든 시상식 수상자를 직접 선택</div>
              </div>
              <button class="toggle-pill ${manualAwards ? 'on' : ''}" data-action="toggle-setting" data-key="manualAwards"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">🏛️ 명전 · 영구결번 직접 선정</div>
                <div class="fs-11 text-dim">은퇴 선수의 명예의 전당·영구결번을 직접 선택</div>
              </div>
              <button class="toggle-pill ${manualHofRetired ? 'on' : ''}" data-action="toggle-setting" data-key="manualHofRetired"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">🇰🇷 국가대표 직접 선발</div>
                <div class="fs-11 text-dim">국제대회 대표팀 명단을 직접 구성</div>
              </div>
              <button class="toggle-pill ${manualNT ? 'on' : ''}" data-action="toggle-setting" data-key="manualNationalTeam"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">🛡️ 단장 해임 방지</div>
                <div class="fs-11 text-dim">성적 부진 시에도 단장직에서 해임되지 않음</div>
              </div>
              <button class="toggle-pill ${noFiring ? 'on' : ''}" data-action="toggle-setting" data-key="noFiring"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">⏩ 타팀 포스트시즌 고속 진행</div>
                <div class="fs-11 text-dim">우리 팀이 아닌 포스트시즌 경기 빠르게 진행</div>
              </div>
              <button class="toggle-pill ${fastOtherPostseason ? 'on' : ''}" data-action="toggle-setting" data-key="fastOtherPostseason"><span class="toggle-knob"></span></button>
            </div>

            <div class="row-between" style="padding:8px 0">
              <div style="padding-right:10px">
                <div class="fw-700 fs-12">⚠️ 방출 시 확인창 표시</div>
                <div class="fs-11 text-dim">선수 방출 전 재확인 팝업 표시</div>
              </div>
              <button class="toggle-pill ${confirmRelease ? 'on' : ''}" data-action="toggle-setting" data-key="confirmRelease"><span class="toggle-knob"></span></button>
            </div>

            ${canFastForward ? `
              <div class="admin-strip mt-10">
                <div class="fs-11 text-gold fw-700 mb-6">🛠️ 관리자 고속 타임머신</div>
                <div class="row">
                  <button class="btn btn-secondary btn-sm w-full" data-action="fast-forward" data-years="1">⚡ 1년 즉시 스킵</button>
                  <button class="btn btn-primary btn-sm w-full" data-action="fast-forward" data-years="5">⚡ 5년 즉시 스킵</button>
                </div>
              </div>
            ` : ''}
          </div>

          <div class="card">
            <div class="card-title mb-6">💾 세이브 백업 & 리그 초기화</div>
            <div class="row">
              <button class="btn btn-green btn-sm w-full" data-action="export-save">백업 파일 저장</button>
              <label class="btn btn-secondary btn-sm w-full" style="cursor:pointer">
                백업 불러오기
                <input type="file" accept="application/json" id="import-save-input" style="display:none" />
              </label>
            </div>
            <button class="btn btn-danger btn-sm w-full mt-10" data-action="reset-league">새 리그 시작</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHeader() {
  const t = league.getTeam(league.userTeamId);
  const st = league.getStandings().find((s) => s.id === league.userTeamId);
  const elapsed = league.year - league.startYear + 1;
  const adminMode = !!league.settings?.adminMode;

  let phaseText = '';
  if (league.phase === 'REGULAR') {
    const dayInfo = league.schedule[Math.min(league.currentDay, league.schedule.length - 1)];
    phaseText = `정규시즌 · ${dayInfo ? dayInfo.dateLabel : '종료'}`;
  } else if (league.phase === 'POSTSEASON') {
    phaseText = '가을야구 진행';
  } else {
    phaseText = `스토브리그 · ${OFFSEASON_PHASES[league.offseasonStep]?.label || ''}`;
  }

  elHeader.innerHTML = `
    <div class="header-row">
      <div class="team-pill clickable" data-action="open-club" data-id="${t.id}">
        ${renderTeamBadge(t)}
        <div class="header-title-wrap">
          <div class="header-team-name">${esc(t.fullName)}</div>
          <div class="header-sub num">
            <span>${st?.rank || '-'}위</span>
            <span>·</span>
            <span>${st.w}승 ${st.l}패 ${st.d}무</span>
            ${adminMode ? '<span class="tag gold" style="padding:0 4px;font-size:9px">ADMIN</span>' : ''}
          </div>
        </div>
      </div>
      <div class="row" style="gap:8px">
        <div class="header-meta">
          <span class="year-badge num">${league.year}년 (${elapsed}년차)</span>
          <span class="phase-label">${esc(phaseText)}</span>
        </div>
        <button class="icon-btn" title="설정" data-action="open-settings">⚙️</button>
      </div>
    </div>
  `;
}

function renderNav() {
  elNav.style.display = 'grid';
  const tradeAlert = (league.pendingTrades || []).some((n) => ['ACCEPTED', 'COUNTER'].includes(n.status))
    || (league.incomingTradeOffers || []).some((o) => o.status === 'OPEN');
  const items = [
    { id: 'front', icon: '💼', label: '프런트', dot: league.phase === 'OFFSEASON' || tradeAlert },
    { id: 'roster', icon: '⚾', label: '선수단' },
    { id: 'match', icon: '🏟️', label: '경기', dot: simRuntime.mode !== 'IDLE' },
    { id: 'league', icon: '📊', label: '리그' },
    { id: 'history', icon: '🏛️', label: '기록' }
  ];
  elNav.innerHTML = items.map((it) => `
    <button class="nav-btn ${uiState.tab === it.id ? 'active' : ''}" data-action="go-tab" data-tab="${it.id}">
      <span class="nav-ico">${it.icon}</span>
      <span class="nav-lbl">${it.label}</span>
      ${it.dot ? '<span class="nav-dot"></span>' : ''}
    </button>
  `).join('');
}

function render() {
  if (!league) { uiState._lastScreenKey = 'ONBOARD'; renderOnboarding(); return; }

  // #3 같은 화면 세로 스크롤 유지 + #1 드래프트 지명 현황 스크롤 유지 + #25 FA 보상선수 전환 시 맨 위 시작!
  const faCompKey = league.offseason?.pendingFAComp ? 'FACOMP' : league.offseason?.pendingUserCompPick ? 'FAUCOMP' : '';
  const curScreenKey = `${league.phase}|${uiState.inMatchScreen ? 'M' : ''}|${uiState.tab}|${uiState.stoveRosterPeek ? 'P' : ''}|${uiState.inauguralRosterView ? 'IR' : ''}|${uiState.inauguralRookieRosterView ? 'IRR' : ''}|${league.phase === 'OFFSEASON' ? league.offseasonStep : ''}|${faCompKey}`;
  const sameScreen = curScreenKey === uiState._lastScreenKey;
  const savedMainScroll = sameScreen && elMain ? elMain.scrollTop : 0;
  const savedDraftLogs = sameScreen && elMain
    ? Array.from(elMain.querySelectorAll('.draft-log-scroll')).map((el) => ({
        top: el.scrollTop,
        atBottom: (el.scrollHeight - el.clientHeight - el.scrollTop) < 12
      }))
    : [];

  if (league.phase === 'INAUGURAL_DRAFT' && league.inauguralDraft) {
    renderInauguralDraftScreen();
  } else if (league.phase === 'INAUGURAL_ROOKIE_DRAFT' && league.inauguralRookieDraft) {
    renderInauguralRookieDraftScreen();
  } else if (league.phase === 'INAUGURAL_MANAGER') {
    renderInauguralManagerScreen();
  } else if (uiState.inMatchScreen) {
    renderMatchScreen();
  } else if (league.phase === 'OFFSEASON') {
    renderStoveLeagueScreen();
  } else {
    elMain.classList.remove('no-nav');
    renderHeader();
    renderNav();
    if (uiState.tab === 'front') elMain.innerHTML = renderFrontOfficeView(league, uiState, simRuntime);
    else if (uiState.tab === 'roster') elMain.innerHTML = renderRosterView(league, uiState);
    else if (uiState.tab === 'match') elMain.innerHTML = renderMatchView(league, uiState, simRuntime);
    else if (uiState.tab === 'league') elMain.innerHTML = renderLeagueView(league, uiState);
    else if (uiState.tab === 'history') elMain.innerHTML = renderHistoryView(league, uiState);
  }
  uiState._lastScreenKey = curScreenKey;
  if (elMain) {
    if (sameScreen && savedMainScroll > 0) {
      elMain.scrollTop = savedMainScroll;
    } else if (!sameScreen) {
      elMain.scrollTop = 0;
    }
    if (sameScreen && savedDraftLogs.length > 0) {
      const nextLogs = elMain.querySelectorAll('.draft-log-scroll');
      savedDraftLogs.forEach((st, idx) => {
        const el = nextLogs[idx];
        if (!el || el.id === 'inaugural-log-scroll') return;
        if (st.top > 0) el.scrollTop = st.top;
      });
    }
  }
  if (elShell) elShell.classList.toggle('no-sidebar', elMain.classList.contains('no-nav'));

  let modalHtml = '';
  if (uiState.rosterTrimModal) modalHtml += renderRosterTrimModal(league, uiState.rosterTrimModal);
  if (uiState.awardPicker) modalHtml += renderAwardRosterPickerModal(league, uiState.awardPicker);
  if (uiState.modalClubId) modalHtml += renderClubHistoryModal(league, uiState.modalClubId);
  if (uiState.modalManagerId) modalHtml += renderManagerModal(league, uiState.modalManagerId);
  if (uiState.modalIntlIdx !== null) modalHtml += renderIntlHistoryModal(league, uiState.modalIntlIdx, uiState.modalIntlMatchIdx);
  if (uiState.modalGameIdx !== null) modalHtml += renderGameBoxModal(league, uiState.modalGameIdx);
  if (uiState.modalPlayerId) modalHtml += renderPlayerModal(league, uiState.modalPlayerId, uiState);
  if (uiState.modalWorldPlayerId) modalHtml += renderWorldPlayerModal(league, uiState.modalWorldPlayerId);
  else if (uiState.settingsModalOpen && !uiState.modalPlayerId && !uiState.awardPicker && !uiState.rosterTrimModal && !uiState.modalClubId && !uiState.modalManagerId && uiState.modalIntlIdx === null && uiState.modalGameIdx === null) {
    modalHtml += renderSettingsModal();
  }

  // #12 경기 진행 중 타석/투구 틱마다 모달 DOM을 덮어써 스크롤이 초기화되는 버그 완전 방지!
  const trimKey = uiState.rosterTrimModal ? `${uiState.rosterTrimModal.actionType}:${uiState.rosterTrimModal.filter}:${(uiState.rosterTrimModal.selectedCutIds || []).join(',')}` : '';
  const curModalKey = `${trimKey}|${uiState.modalPlayerId || ''}|${uiState.modalWorldPlayerId || ''}|${uiState.modalClubId || ''}|${uiState.modalManagerId || ''}|${uiState.modalIntlIdx ?? ''}|${uiState.modalIntlMatchIdx ?? ''}|${uiState.intlBoxSide || ''}|${uiState.modalGameIdx ?? ''}|${uiState.settingsModalOpen ? 'S' : ''}|${uiState.awardPicker?.key || ''}`;
  if (modalHtml !== uiState._lastModalHtml) {
    const sameModalOpen = curModalKey === uiState._lastModalKey && curModalKey !== '||||||';
    const prevBodyScroll = sameModalOpen ? (elModal.querySelector('.modal-body')?.scrollTop || 0) : 0;
    const prevTableScrolls = sameModalOpen
      ? Array.from(elModal.querySelectorAll('.table-wrap')).map((tw) => tw.scrollLeft || 0)
      : [];

    elModal.innerHTML = modalHtml;
    uiState._lastModalHtml = modalHtml;
    uiState._lastModalKey = curModalKey;

    if (sameModalOpen) {
      const nextBody = elModal.querySelector('.modal-body');
      if (nextBody && prevBodyScroll > 0) nextBody.scrollTop = prevBodyScroll;
      if (prevTableScrolls.length > 0) {
        const nextTables = elModal.querySelectorAll('.table-wrap');
        prevTableScrolls.forEach((sl, idx) => {
          if (nextTables[idx] && sl > 0) nextTables[idx].scrollLeft = sl;
        });
      }
    }

    const importInput = document.getElementById('import-save-input');
    if (importInput) importInput.addEventListener('change', handleImportSave);
  }
}

function clearTradeSelection() {
  uiState.counteringNegId = null;
  uiState.tradeUserIds = [];
  uiState.tradePartnerIds = [];
  uiState.tradeThirdIds = [];
  uiState.tradeUserPicks = [];
  uiState.tradePartnerPicks = [];
  uiState.tradeCash = 0;
}

function resetTabSubState(tabId) {
  if (tabId === 'front') {
    uiState.frontSub = league?.phase === 'OFFSEASON' ? 'offseason' : 'foreign';
    uiState.tradeSub = 'make';
    uiState.tradeHistTeamId = 'ALL';
    uiState.mgrShowAll = false;
  } else if (tabId === 'roster') {
    uiState.rosterTeamId = null;
    uiState.rosterSub = 'lineup';
    uiState.rosterRole = 'all';
  } else if (tabId === 'match') {
    uiState.matchSub = 'play';
    uiState.allStarYear = null;
    uiState.allStarSide = 'DREAM';
    uiState.expandLastBox = false;
    uiState.newsShowAll = false;
  } else if (tabId === 'league') {
    uiState.leagueSub = 'leaderboard';
    uiState.lbYear = null;
    uiState.lbTeamId = null;
    uiState.leagueAwardYear = null;
    uiState.leagueAwardPosTab = 'GG';
    uiState.prospectScope = 'ALL';
  } else if (tabId === 'history') {
    uiState.historySub = 'hof';
    uiState.hofScope = 'ALL';
    uiState.hofPos = 'ALL';
    uiState.recSub = 'top100';
    uiState.ksShowAll = false;
    uiState.intlShowAll = false;
  }
}

function saveAndRender() {
  if (league) league.saveToLocal();
  render();
}

// #7 테이블 열 정렬 시 가로/세로 스크롤 위치 유지!
function renderPreservingTableScroll() {
  const mainScrollTop = elMain ? elMain.scrollTop : 0;
  const prevScrolls = elMain
    ? Array.from(elMain.querySelectorAll('.table-wrap')).map((tw) => tw.scrollLeft || 0)
    : [];
  render();
  if (elMain) {
    elMain.scrollTop = mainScrollTop;
    const nextWraps = elMain.querySelectorAll('.table-wrap');
    prevScrolls.forEach((sl, idx) => {
      if (nextWraps[idx] && sl > 0) nextWraps[idx].scrollLeft = sl;
    });
  }
}

function openRosterTrimModal(actionType, payload, res) {
  uiState.rosterTrimModal = {
    actionType,
    payload,
    needed: Math.max(1, res.needed || 1),
    targetLabel: res.playerName ? `${res.playerName}${res.playerPos && res.playerPos !== 'TR' ? ` (${res.playerPos})` : ''}` : '선수 영입',
    selectedCutIds: [],
    filter: 'FARM'
  };
  showToast(res.msg || '로스터가 68명으로 가득 찼습니다. 방출할 선수를 선택하거나 영입을 포기하세요.');
  render();
}

function handleImportSave(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed.teams || !parsed.players || !parsed.year) throw new Error('올바른 세이브 파일이 아닙니다.');
      stopSimulation(true);
      league = new League(parsed);
      uiState.tab = league.phase === 'OFFSEASON' ? 'front' : 'match';
      if (league.phase === 'OFFSEASON') uiState.frontSub = 'offseason';
      uiState.inMatchScreen = false; uiState.lastScreenGame = null; uiState.stoveRosterPeek = false;
      uiState.bingoPuzzle = null; uiState.bingoCellIdx = null; uiState.bingoQuery = '';
      clearAllModals();
      elMain.scrollTop = 0;
      render();
      const savedOk = await league.saveToStorageAsync();
      showToast(savedOk
        ? `${league.year}년 세이브 파일을 불러오고 안전하게 저장했습니다!`
        : `${league.year}년 세이브 파일을 불러왔습니다. (저장 공간 확인 필요)`);
      resumeLiveDraftIfNeeded();
    } catch (err) { showToast(`불러오기 실패: ${err.message}`); }
  };
  reader.readAsText(file);
}

function syncFADraftAndGauge() {
  if (!league || league.phase !== 'OFFSEASON') return;
  const faPool = league.offseason?.faPool || [];
  const selId = uiState.selectedFaId || faPool[0]?.id;
  const selFa = faPool.find((p) => p.id === selId);
  if (!selFa) return;

  const parseSafe = (val, fb = 0) => { const n = Number(val); return Number.isFinite(n) ? n : fb; };
  const years = Math.max(1, Math.min(6, Math.round(parseSafe(document.getElementById('fa-years')?.value, parseSafe(selFa.askingYears, 4)))));
  const salUk = Math.max(0, Math.round(parseSafe(document.getElementById('fa-sal-uk')?.value, 0)));
  const salCheon = Math.max(0, Math.min(9, Math.round(parseSafe(document.getElementById('fa-sal-cheon')?.value, 0))));
  const optUk = Math.max(0, Math.round(parseSafe(document.getElementById('fa-opt-uk')?.value, 0)));
  const optCheon = Math.max(0, Math.min(9, Math.round(parseSafe(document.getElementById('fa-opt-cheon')?.value, 0))));
  const optionCondition = document.getElementById('fa-opt-cond')?.value || 'GAMES';
  const plusYears = Math.max(0, Math.min(2, Math.round(parseSafe(document.getElementById('fa-plus')?.value, 0))));
  const plusOptionOwner = document.getElementById('fa-plus-owner')?.value || 'PLAYER';
  const noDemotion = !!document.getElementById('fa-nodemotion')?.checked;

  uiState.faDraft = {
    playerId: selFa.id,
    years, salUk, salCheon, optUk, optCheon, optionCondition, plusYears, plusOptionOwner, noDemotion
  };

  const annualSalary = Math.max(5000, salUk * 10000 + salCheon * 1000);
  const optionBonus = optUk * 10000 + optCheon * 1000;
  const pct = league.getFAInterest(selFa, { years, annualSalary, optionBonus, noDemotion, plusYears, plusOptionOwner });
  const gaugeEl = document.getElementById('fa-interest-gauge');
  if (gaugeEl) gaugeEl.innerHTML = renderFAInterestCircle(pct);
}

// #10 포지션별 시상(awardPosTab) 전환 시 스크롤 초기화 방지!
const SCROLL_RESET_UI_KEYS = new Set(['frontSub', 'rosterSub', 'matchSub', 'leagueSub', 'historySub', 'recSub']);

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  if (btn.classList.contains('modal-backdrop') && e.target !== btn) return;
  const action = btn.dataset.action;

  if (action === 'set-onboard-opt') {
    const nameInput = document.getElementById('onboard-gm-input');
    if (nameInput) uiState.onboardGmName = nameInput.value.trim() || '김단장';
    const key = btn.dataset.key;
    uiState[key] = key === 'onboardGames' ? Number(btn.dataset.val) : btn.dataset.val;
    render();
    return;
  }
  if (action === 'pick-onboard-team') {
    const nameInput = document.getElementById('onboard-gm-input');
    if (nameInput) uiState.onboardGmName = nameInput.value.trim() || '김단장';
    uiState.onboardTeamId = btn.dataset.id;
    render();
    return;
  }
  if (action === 'start-new-league') {
    const nameInput = document.getElementById('onboard-gm-input');
    const gmName = (nameInput?.value.trim() || uiState.onboardGmName || '김단장').slice(0, 10);
    league = League.createNew({
      userTeamId: uiState.onboardTeamId,
      gmName,
      seasonGames: uiState.onboardGames,
      awardStyle: uiState.onboardAwardStyle,
      simStyle: uiState.onboardSimStyle,
      inauguralDraft: true
    });
    uiState.tab = 'match'; uiState.frontSub = 'foreign'; uiState.rosterTeamId = null; uiState.rosterSub = 'lineup';
    uiState.inMatchScreen = false; uiState.lastScreenGame = null; uiState.stoveRosterPeek = false;
    uiState.bingoPuzzle = null; uiState.bingoCellIdx = null; uiState.bingoQuery = '';
    clearAllModals();
    elMain.scrollTop = 0;
    showToast(`${league.getTeam(league.userTeamId).fullName} 창단 드래프트가 준비되었습니다! 시작하기를 눌러주세요.`);
    saveAndRender();
    return;
  }

  if (!league) return;

  // #1 드래프트 시작하기 버튼 (창단 / 창단신인 / 2차 / 신인 드래프트 공용)
  if (action === 'start-draft-now') {
    const kind = btn.dataset.kind;
    if (kind === 'INAUGURAL' && league.inauguralDraft) {
      league.inauguralDraft.started = true;
      saveAndRender();
      if (league._getInauguralTurnTeamId() !== league.userTeamId) startLiveDraftAI('INAUGURAL');
      return;
    }
    if (kind === 'INAUGURAL_ROOKIE' && league.inauguralRookieDraft) {
      league.inauguralRookieDraft.started = true;
      saveAndRender();
      const rd = league.inauguralRookieDraft;
      if (rd && !rd.completed && rd.order[rd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('INAUGURAL_ROOKIE');
      return;
    }
    if (kind === 'SECOND' && league.offseason?.secondDraft) {
      league.offseason.secondDraft.started = true;
      saveAndRender();
      const sd = league.offseason.secondDraft;
      if (sd && !sd.completed && sd.order[sd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('SECOND');
      return;
    }
    if (kind === 'ROOKIE' && league.offseason?.draft) {
      league.offseason.draft.started = true;
      saveAndRender();
      const d = league.offseason.draft;
      const activeOrder = d ? (d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder)) : [];
      if (d && !d.completed && activeOrder[d.currentPickIndex] !== league.userTeamId) startLiveDraftAI('ROOKIE');
      return;
    }
    return;
  }

  // #14 로스터 68인 초과 시 방출 선수 선택 / 영입 포기 모달 핸들러
  if (action === 'set-trim-filter' && uiState.rosterTrimModal) {
    uiState.rosterTrimModal.filter = btn.dataset.val;
    render(); return;
  }
  if (action === 'toggle-trim-cut' && uiState.rosterTrimModal) {
    const trim = uiState.rosterTrimModal;
    const pid = btn.dataset.id;
    const idx = trim.selectedCutIds.indexOf(pid);
    if (idx >= 0) trim.selectedCutIds.splice(idx, 1);
    else if (trim.selectedCutIds.length < trim.needed) trim.selectedCutIds.push(pid);
    else showToast(`방출 선수는 ${trim.needed}명만 선택하면 됩니다.`);
    render(); return;
  }
  if (action === 'cancel-roster-trim') {
    uiState.rosterTrimModal = null;
    showToast('영입을 포기했습니다.');
    render(); return;
  }
  if (action === 'confirm-roster-trim' && uiState.rosterTrimModal) {
    const trim = uiState.rosterTrimModal;
    if (trim.selectedCutIds.length < trim.needed) {
      showToast(`방출할 선수 ${trim.needed}명을 선택해 주세요.`);
      return;
    }
    for (const cutId of trim.selectedCutIds) {
      league.releasePlayer(cutId);
    }
    const { actionType, payload } = trim;
    uiState.rosterTrimModal = null;

    if (actionType === 'sign-foreign') {
      const r = league.signForeignPlayer(payload.id);
      showToast(r.msg);
      if (r.ok) uiState.modalPlayerId = null;
      saveAndRender(); return;
    }
    if (actionType === 'sign-asia') {
      const r = league.signAsiaQuarterPlayer(payload.id);
      showToast(r.msg);
      if (r.ok) uiState.modalPlayerId = null;
      saveAndRender(); return;
    }
    if (actionType === 'sign-undrafted') {
      const r = league.signUndraftedPlayer(payload.id);
      showToast(r.msg);
      saveAndRender(); return;
    }
    if (actionType === 'bid-fa') {
      const r = league.bidFA(payload.id, { ...payload.opts, forceAccept: true });
      showToast(r.msg);
      if (r.signed) { uiState.selectedFaId = null; uiState.faDraft = null; }
      saveAndRender();
      const fm = league.offseason?.faMarket;
      if (r.ok && (fm?.userOffersThisTurn || 0) >= 2 && !league.offseason?.pendingFAComp && !league.offseason?.pendingUserCompPick && !league.isFAMarketComplete()) {
        startLiveFATurn();
      }
      return;
    }
    if (actionType === 'finalize-trade') {
      const r = league.completeTradeNegotiation(payload.id, payload.acceptCounter);
      clearTradeSelection();
      showToast(r.msg);
      saveAndRender(); return;
    }
    if (actionType === 'pick-second-draft') {
      const r = league.userSecondDraftPick(payload.id);
      showToast(r.msg);
      saveAndRender();
      const sd = league.offseason.secondDraft;
      if (r.ok && sd && !sd.completed && sd.order[sd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('SECOND');
      return;
    }
    if (actionType === 'draft-pick') {
      const r = league.userDraftPick(payload.id);
      showToast(r.ok ? `${r.player.name}(${r.player.pos}) 지명! (오버롤 ${calcOVR(r.player)} · 잠재력 ${r.player.potentialTier})` : r.msg);
      saveAndRender();
      const d = league.offseason.draft;
      const activeOrder = d ? (d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder)) : [];
      if (r.ok && d && !d.completed && activeOrder[d.currentPickIndex] !== league.userTeamId) startLiveDraftAI('ROOKIE');
      return;
    }
    if (actionType === 'accept-incoming-trade') {
      const r = league.respondIncomingTradeOffer(payload.id, true);
      clearTradeSelection();
      showToast(r.msg);
      saveAndRender(); return;
    }
    if (actionType === 'resolve-posting-return') {
      const r = league.resolvePostingReturnOffer(payload.id, true);
      showToast(r.msg);
      saveAndRender(); return;
    }
    saveAndRender(); return;
  }

  if (action === 'toggle-inaugural-roster') {
    uiState.inauguralRosterView = !uiState.inauguralRosterView;
    render(); return;
  }
  if (action === 'toggle-rookie-roster') {
    uiState.inauguralRookieRosterView = !uiState.inauguralRookieRosterView;
    render(); return;
  }

  // Inaugural Expansion Draft actions (1/2 — 턴제 AI 진행!)
  if (action === 'inaugural-pick') {
    const r = league.userInauguralPick(btn.dataset.id);
    if (r.ok) showToast(`${r.player.name}(${r.player.pos}, 오버롤 ${calcOVR(r.player)}) 지명!`);
    else showToast(r.msg);
    if (league.phase === 'INAUGURAL_ROOKIE_DRAFT') {
      elMain.scrollTop = 0;
      showToast('창단 멤버 지명 완료! 시작하기를 눌러 첫 시즌 신인 드래프트를 개시하세요.');
      saveAndRender();
      return;
    }
    saveAndRender();
    if (r.ok && league.phase === 'INAUGURAL_DRAFT' && league._getInauguralTurnTeamId() !== league.userTeamId) {
      startLiveDraftAI('INAUGURAL');
    }
    return;
  }
  if (action === 'skip-inaugural') {
    stopSimulation(true);
    const rounds = Number(btn.dataset.rounds || 999);
    league.skipInauguralDraftRounds(rounds);
    elMain.scrollTop = 0;
    if (league.phase === 'INAUGURAL_ROOKIE_DRAFT') {
      showToast('창단 멤버 드래프트 완료! 시작하기를 눌러 첫 시즌 신인 드래프트(5R)를 개시하세요.');
      saveAndRender();
      return;
    }
    if (league.phase === 'REGULAR') {
      uiState.tab = 'match';
      showToast(`드래프트 완료! ${league.year} 정규시즌이 개막했습니다!`);
    } else {
      showToast(`${rounds}라운드 자동 지명을 완료했습니다.`);
    }
    saveAndRender();
    if (league.phase === 'INAUGURAL_DRAFT' && league._getInauguralTurnTeamId() !== league.userTeamId) {
      startLiveDraftAI('INAUGURAL');
    }
    return;
  }

  // Inaugural First-Year Rookie Draft actions (2/2)
  if (action === 'inaugural-rookie-pick') {
    const r = league.userInauguralRookiePick(btn.dataset.id);
    showToast(r.ok ? `${r.player.name}(${r.player.pos}) 지명! (오버롤 ${calcOVR(r.player)} · 잠재력 ${r.player.potentialTier})` : r.msg);
    if (league.phase === 'REGULAR' || league.phase === 'INAUGURAL_MANAGER') {
      uiState.inauguralRookieRosterView = false;
      uiState.tab = 'match';
      elMain.scrollTop = 0;
      showToast(league.phase === 'INAUGURAL_MANAGER'
        ? '신인 드래프트 완료! 이제 우리 구단 초대 감독을 선임해 주세요.'
        : `신인 드래프트 완료! ${league.year} 정규시즌이 개막했습니다!`);
      saveAndRender();
      return;
    }
    saveAndRender();
    const rd = league.inauguralRookieDraft;
    if (r.ok && rd && !rd.completed && rd.order[rd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('INAUGURAL_ROOKIE');
    return;
  }
  if (action === 'auto-inaugural-rookie') {
    stopSimulation(true);
    league.autoCompleteInauguralRookieDraft();
    uiState.inauguralRookieRosterView = false;
    uiState.tab = 'match';
    elMain.scrollTop = 0;
    showToast(league.phase === 'INAUGURAL_MANAGER'
      ? '신인 드래프트 완료! 이제 우리 구단 초대 감독을 선임해 주세요.'
      : `신인 드래프트 완료! ${league.year} 정규시즌이 개막했습니다!`);
    saveAndRender();
    return;
  }

  // Settings Modal
  if (action === 'open-settings') { uiState.settingsModalOpen = true; uiState.modalPlayerId = null; render(); return; }
  if (action === 'close-settings') { uiState.settingsModalOpen = false; render(); return; }

  // New Modals (#4 Club, #5 Intl, #9 Game Boxscore, #14 Split expand)
  if (action === 'open-club') { uiState.modalClubId = btn.dataset.id; render(); return; }
  if (action === 'close-club') { uiState.modalClubId = null; render(); return; }
  if (action === 'open-manager') {
    let mid = btn.dataset.id || '';
    if (!mid && btn.dataset.name) {
      const targetName = btn.dataset.name;
      const found = (league.managers || []).find((m) => m.name === targetName)
        || (league.retiredManagers || []).find((m) => m.name === targetName);
      if (found) mid = found.id;
    }
    if (mid && league.getManagerById(mid)) {
      uiState.modalManagerId = mid;
      render();
    } else {
      showToast('해당 감독의 상세 기록을 찾을 수 없습니다.');
    }
    return;
  }
  if (action === 'close-manager') { uiState.modalManagerId = null; render(); return; }
  if (action === 'open-intl') { uiState.modalIntlIdx = Number(btn.dataset.idx); uiState.modalIntlMatchIdx = null; uiState.intlBoxSide = 'kr'; render(); return; }
  if (action === 'close-intl') { uiState.modalIntlIdx = null; uiState.modalIntlMatchIdx = null; render(); return; }
  if (action === 'pick-intl-match') {
    const clickedIdx = Number(btn.dataset.idx);
    uiState.modalIntlMatchIdx = (uiState.modalIntlMatchIdx === clickedIdx) ? null : clickedIdx;
    uiState.intlBoxSide = 'kr';
    render(); return;
  }
  if (action === 'open-world-player') { uiState.modalWorldPlayerId = btn.dataset.id; render(); return; }
  if (action === 'close-world-player') { uiState.modalWorldPlayerId = null; render(); return; }
  if (action === 'open-game-box') { uiState.modalGameIdx = Number(btn.dataset.idx); uiState.boxSide = null; render(); return; }
  if (action === 'close-game-box') { uiState.modalGameIdx = null; render(); return; }
  if (action === 'toggle-split') {
    const k = btn.dataset.key;
    uiState.expandedSplits[k] = !uiState.expandedSplits[k];
    render(); return;
  }
  if (action === 'toggle-nt-caps') {
    const id = btn.dataset.id;
    uiState.expandedNtCaps = uiState.expandedNtCaps || {};
    uiState.expandedNtCaps[id] = !uiState.expandedNtCaps[id];
    render(); return;
  }
  if (action === 'toggle-award-group') {
    const k = btn.dataset.key;
    uiState.expandedAwardGroups = uiState.expandedAwardGroups || {};
    uiState.expandedAwardGroups[k] = !uiState.expandedAwardGroups[k];
    render(); return;
  }
  if (action === 'toggle-last-box') {
    uiState.expandLastBox = !uiState.expandLastBox;
    render(); return;
  }
  if (action === 'toggle-spring-all') {
    uiState.springShowAll = !uiState.springShowAll;
    render(); return;
  }
  if (action === 'toggle-mgr-all') {
    uiState.mgrShowAll = !uiState.mgrShowAll;
    render(); return;
  }
  if (action === 'toggle-ks-all') {
    uiState.ksShowAll = !uiState.ksShowAll;
    render(); return;
  }
  if (action === 'toggle-intl-all') {
    uiState.intlShowAll = !uiState.intlShowAll;
    render(); return;
  }
  if (action === 'toggle-news-all') {
    uiState.newsShowAll = !uiState.newsShowAll;
    render(); return;
  }
  // KBO BINGO (#21)
  if (action === 'select-bingo-cell') {
    uiState.bingoCellIdx = Number(btn.dataset.idx);
    uiState.bingoQuery = '';
    render();
    const inp = document.getElementById('bingo-search-input');
    if (inp) setTimeout(() => inp.focus(), 20);
    return;
  }
  if (action === 'new-bingo-puzzle') {
    uiState.bingoPuzzle = createBingoPuzzle(league);
    uiState.bingoCellIdx = null;
    uiState.bingoQuery = '';
    render(); return;
  }
  if (action === 'toggle-bingo-answers') {
    if (uiState.bingoPuzzle) {
      uiState.bingoPuzzle.revealAnswers = !uiState.bingoPuzzle.revealAnswers;
      render();
    }
    return;
  }
  if (action === 'bingo-pick-player') {
    if (!uiState.bingoPuzzle) return;
    const cellIdx = Number(btn.dataset.idx);
    const r = submitBingoGuess(league, uiState.bingoPuzzle, cellIdx, btn.dataset.id);
    showToast(r.msg);
    uiState.bingoQuery = '';
    if (r.correct || uiState.bingoPuzzle.completed) {
      uiState.bingoCellIdx = null;
    }
    render(); return;
  }
  if (action === 'select-fa') {
    uiState.selectedFaId = btn.dataset.id;
    uiState.faDraft = null;
    render(); return;
  }

  if (action === 'go-tab') {
    const prevTab = uiState.tab;
    const nextTab = btn.dataset.tab;
    if (prevTab && prevTab !== nextTab) resetTabSubState(prevTab);
    else if (prevTab === nextTab) resetTabSubState(nextTab);
    uiState.tab = nextTab;
    if (btn.dataset.sub && uiState.tab === 'front') uiState.frontSub = btn.dataset.sub;
    else if (uiState.tab === 'front' && league.phase === 'OFFSEASON') uiState.frontSub = 'offseason';
    else if (uiState.tab === 'front' && uiState.frontSub === 'offseason' && league.phase !== 'OFFSEASON') uiState.frontSub = 'foreign';
    elMain.scrollTop = 0; render(); return;
  }

  if (action === 'set-ui') {
    const key = btn.dataset.key;
    uiState[key] = btn.dataset.val;
    if (key === 'tradeHistTeamId') uiState.tradeHistLimit = 10;
    if (['batSort', 'pitSort', 'rosterSort'].includes(key)) {
      renderPreservingTableScroll();
      return;
    }
    render(); return;
  }
  if (action === 'trade-hist-more') {
    const cur = uiState.tradeHistLimit === 'ALL' ? 10 : Math.max(10, Number(uiState.tradeHistLimit || 10));
    uiState.tradeHistLimit = cur + 10;
    render(); return;
  }
  if (action === 'trade-hist-all') {
    uiState.tradeHistLimit = 'ALL';
    render(); return;
  }
  if (action === 'trade-hist-reset') {
    uiState.tradeHistLimit = 10;
    render(); return;
  }
  if (action === 'set-top-role') {
    uiState.topRole = btn.dataset.val;
    uiState.topSort = btn.dataset.val === 'P' ? 'w' : 'h';
    render(); return;
  }
  if (action === 'sort-top100') { uiState.topSort = btn.dataset.key; renderPreservingTableScroll(); return; }
  if (action === 'inspect-season') { uiState.tab = 'league'; uiState.leagueSub = 'leaderboard'; uiState.lbYear = Number(btn.dataset.year); elMain.scrollTop = 0; render(); return; }
  if (action === 'open-player') { uiState.modalPlayerId = btn.dataset.id; render(); return; }
  if (action === 'close-modal') { uiState.modalPlayerId = null; render(); return; }

  // 10-Team Roster Award Picker Modal Actions
  if (action === 'open-award-picker') {
    const fPos = btn.dataset.pos || 'ALL';
    uiState.awardPicker = {
      targetType: btn.dataset.type,
      targetKey: btn.dataset.key,
      label: btn.dataset.label || '수상자',
      filterPos: fPos,
      teamId: league.userTeamId,
      showAllPos: fPos === 'ALL',
      viewMode: 'NOMINEES'
    };
    render(); return;
  }
  if (action === 'close-award-picker') { uiState.awardPicker = null; render(); return; }
  if (action === 'award-picker-team' && uiState.awardPicker) {
    uiState.awardPicker.teamId = btn.dataset.id;
    uiState.awardPicker.viewMode = 'ROSTER';
    render(); return;
  }
  if (action === 'award-picker-mode' && uiState.awardPicker) {
    uiState.awardPicker.viewMode = btn.dataset.val;
    render(); return;
  }
  if (action === 'award-picker-toggle-pos' && uiState.awardPicker) {
    uiState.awardPicker.showAllPos = !uiState.awardPicker.showAllPos;
    render(); return;
  }
  if (action === 'pick-award-player' && uiState.awardPicker) {
    const pk = uiState.awardPicker;
    const r = league.assignAwardByPlayer(pk.targetType, pk.targetKey, btn.dataset.id);
    showToast(r.msg);
    if (r.ok) uiState.awardPicker = null;
    saveAndRender(); return;
  }
  if (action === 'autofill-awards') {
    league.autoFillRemainingAwards();
    showToast('남은 시상 항목을 자동으로 선정했습니다.');
    saveAndRender(); return;
  }

  // Dedicated Match Screen & Stove League Screen controls
  if (action === 'exit-match-screen') {
    const wasPlaying = simRuntime.mode === 'LIVE_GAME' || simRuntime.batchRemaining > 0 || Boolean(simRuntime.fastPostseasonSeries);
    if (wasPlaying) {
      stopSimulation(true);
      if (league) league.saveToLocal();
      showToast('현재 경기가 종료 처리되었습니다.');
    }
    resetBatchRecord(0);
    uiState.inMatchScreen = false;
    uiState.lastScreenGame = null;
    elMain.scrollTop = 0;
    render(); return;
  }
  if (action === 'cancel-batch-after-game') {
    simRuntime.batchCancelAfterCurrent = true;
    showToast('이번 경기가 끝나면 자동진행이 중단됩니다.');
    render(); return;
  }
  if (action === 'skip-to-9th') {
    if (simRuntime.mode !== 'LIVE_GAME' || !simRuntime.liveGame) return;
    const pitches = simRuntime.liveGame.pitchEvents || [];
    const cur = pitches[simRuntime.livePitchIdx];
    if (!cur || cur.inning >= 9) return;
    simRuntime.fastSkipTo9 = true;
    if (simRuntime.timerId) { clearTimeout(simRuntime.timerId); simRuntime.timerId = null; }
    // 즉시 1단계 진행 후 8회말까지 빠르게 연속 재생!
    const { nextIdx } = getNextPitchStep(league?.settings?.simStyle || 'FAST_TO_9', pitches, simRuntime.livePitchIdx);
    simRuntime.livePitchIdx = nextIdx;
    render();
    scheduleLivePitchTick();
    return;
  }
  if (action === 'toggle-stove-roster') {
    if (simRuntime.mode === 'LIVE_NT') return;
    uiState.stoveRosterPeek = !uiState.stoveRosterPeek;
    elMain.scrollTop = 0;
    render(); return;
  }

  // Multi-Game Match Entry (#2: ALWAYS enters Match Screen & plays all N games live!)
  if (action === 'set-match-games') {
    uiState.matchAutoGames = Math.max(1, Number(btn.dataset.val || 1));
    render(); return;
  }
  if (action === 'watch-allstar-game') {
    if (simRuntime.mode !== 'IDLE') return;
    const asg = league.currentAllStarGame;
    if (!asg) { showToast('중계 가능한 올해 올스타전 경기 데이터가 없습니다.'); return; }
    resetBatchRecord(0);
    uiState.boxSide = null;
    uiState.inMatchScreen = true;
    uiState.lastScreenGame = asg;
    elMain.scrollTop = 0;
    startLivePitchReplay(asg, () => showToast(`⭐ ${league.year} KBO 올스타전 종료! 드림 ${asg.awayScore} : ${asg.homeScore} 나눔`));
    return;
  }
  if (action === 'enter-match-batch') {
    if (simRuntime.mode !== 'IDLE' || league.phase !== 'REGULAR') return;
    if (!league.getTeamCaptain(league.userTeamId)) {
      showToast('팀 캡틴(주장)을 먼저 지정해야 경기를 진행할 수 있습니다.');
      return;
    }
    const remain = Math.max(1, (league.seasonGames || 144) - league.currentDay);
    const rawN = Number(document.getElementById('match-games-input')?.value || uiState.matchAutoGames || 1);
    const n = Math.min(remain, Math.max(1, rawN));
    uiState.matchAutoGames = n;
    resetBatchRecord(n);
    simRuntime.batchRemaining = n;
    simRuntime.batchCancelAfterCurrent = false;
    startNextBatchGame();
    return;
  }
  if (action === 'start-live-game') {
    if (simRuntime.mode !== 'IDLE' || league.phase !== 'REGULAR') return;
    if (!league.getTeamCaptain(league.userTeamId)) {
      showToast('팀 캡틴(주장)을 먼저 지정해야 경기를 진행할 수 있습니다.');
      return;
    }
    resetBatchRecord(1);
    simRuntime.batchRemaining = 1;
    simRuntime.batchCancelAfterCurrent = false;
    startNextBatchGame();
    return;
  }
  if (action === 'stop-sim') { stopSimulation(false); saveAndRender(); return; }
  if (action === 'start-live-postseason') {
    if (simRuntime.mode !== 'IDLE' || league.phase !== 'POSTSEASON') return;
    if (!league.getTeamCaptain(league.userTeamId)) {
      showToast('팀 캡틴(주장)을 먼저 지정해야 경기를 진행할 수 있습니다.');
      return;
    }
    const fastOther = league.settings?.fastOtherPostseason !== false && !league.isUserInCurrentPostseasonSeries();
    if (fastOther) {
      const targetStage = league.postseasonState?.stage;
      resetBatchRecord(0);
      simRuntime.batchCancelAfterCurrent = false;
      startNextFastPostseasonGame(targetStage);
      return;
    }
    const gameObj = league.stepPostseasonGame(true);
    if (!gameObj) return;
    league.saveToLocal();
    resetBatchRecord(1);
    simRuntime.fastPostseasonSeries = false;
    simRuntime.psSeriesStage = null;
    uiState.boxSide = null;
    uiState.inMatchScreen = true;
    uiState.lastScreenGame = gameObj;
    elMain.scrollTop = 0;
    startLivePitchReplay(gameObj, () => {
      recordBatchGameOutcome(gameObj);
      if (league.postseasonState?.stage === 'DONE') showToast(`🏆 ${league.getTeam(league.postseasonState.championId).fullName} 우승 확정!`);
      else showToast(`${gameObj.dateLabel} 종료!`);
    });
    return;
  }

  // Settings Toggles & Simulation Style
  if (action === 'set-sim-style') {
    league.settings.simStyle = btn.dataset.val;
    const found = SIM_STYLES.find((s) => s.id === btn.dataset.val);
    showToast(`시뮬 스타일: ${found?.label || btn.dataset.val}`);
    saveAndRender();
    return;
  }
  if (action === 'toggle-setting') {
    const key = btn.dataset.key;
    if (key === 'confirmRelease' || key === 'fastOtherPostseason') {
      league.settings[key] = league.settings[key] === false ? true : false;
    } else {
      league.settings[key] = !league.settings[key];
    }
    if (key === 'manualAwards' && league.phase === 'OFFSEASON' && OFFSEASON_PHASES[league.offseasonStep]?.id === 'AWARDS' && !league.offseason.awards?.committed) {
      if (!league.settings.manualAwards) {
        league.autoFillRemainingAwards();
      } else {
        const aw = league.offseason.awards;
        for (const k of Object.keys(aw.selected || {})) aw.selected[k] = null;
        for (const pa of aw.positionAwards || []) pa.selected = null;
      }
    }
    const names = {
      adminMode: '관리자 모드',
      manualAwards: '수상자 직접 선정',
      manualHofRetired: '명전 · 영구결번 직접 선정',
      manualNationalTeam: '국가대표 직접 선발',
      noFiring: '단장 해임 방지',
      fastOtherPostseason: '타팀 포스트시즌 고속 진행',
      confirmRelease: '방출 시 확인창'
    };
    showToast(`${names[key] || key}: ${league.settings[key] ? 'ON' : 'OFF'}`);
    saveAndRender();
    return;
  }

  // Admin Instant Skip
  if (action === 'admin-skip-days') {
    if (!league.settings?.adminMode || simRuntime.mode !== 'IDLE') return;
    if (!league.getTeamCaptain(league.userTeamId)) {
      showToast('팀 캡틴(주장)을 먼저 지정해야 시즌을 진행할 수 있습니다.');
      return;
    }
    league.simulateDaysInstant(Number(btn.dataset.days || 7));
    saveAndRender(); return;
  }
  if (action === 'admin-skip-postseason') {
    if (!league.settings?.adminMode || simRuntime.mode !== 'IDLE') return;
    if (!league.getTeamCaptain(league.userTeamId)) {
      showToast('팀 캡틴(주장)을 먼저 지정해야 포스트시즌을 진행할 수 있습니다.');
      return;
    }
    league.finishPostseasonInstant(); saveAndRender(); return;
  }
  if (action === 'fast-forward') {
    if (!league.settings?.adminMode) return;
    stopSimulation(true);
    const years = Number(btn.dataset.years || 1);
    for (let i = 0; i < years; i++) league.fastForwardFullSeason();
    clearAllModals();
    uiState.inMatchScreen = false; uiState.lastScreenGame = null; uiState.stoveRosterPeek = false;
    elMain.scrollTop = 0;
    render();
    league.saveToStorageAsync().then((ok) => {
      showToast(ok
        ? `⚡ [관리자] ${years}시즌 즉시 스킵 및 저장 완료! 현재 ${league.year}년.`
        : `⚠️ ${years}시즌 스킵 완료(${league.year}년) — 저장 공간이 부족합니다. 설정에서 백업 파일을 저장해 주세요.`);
    });
    return;
  }

  // Offseason & Front Office
  if (action === 'begin-offseason') {
    stopSimulation(true);
    uiState.inMatchScreen = false;
    uiState.lastScreenGame = null;
    uiState.stoveRosterPeek = false;
    uiState.springShowAll = false;
    clearAllModals();
    league.beginOffseason();
    uiState.tab = 'front';
    uiState.frontSub = 'offseason';
    elMain.scrollTop = 0;
    saveAndRender(); return;
  }
  if (action === 'next-offseason-step') {
    const curStepId = OFFSEASON_PHASES[league.offseasonStep]?.id;
    const off = league.offseason || {};
    if (curStepId === 'AWARDS' && league.settings?.manualAwards && !league.getAwardCompletionStatus().complete) {
      showToast('모든 상의 수상자를 선정해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }
    if (curStepId === 'AWARDS' && league.settings?.manualHofRetired && off.archivedDone && (off.pendingHofCandidates?.length > 0) && !off.hofSelectionCommitted) {
      showToast('명예의 전당 · 영구결번 선정을 먼저 확정해 주세요.');
      return;
    }
    if (curStepId === 'AWARDS' && league.settings?.manualHofRetired && league.settings?.manualAwards && !off.archivedDone) {
      league.finalizeAwardsForHofReview();
      saveAndRender();
      showToast('시상식이 확정되었습니다! 은퇴 선수의 명예의 전당 · 영구결번을 직접 선택하세요.');
      return;
    }
    if (curStepId === 'NATIONAL_TEAM' && off.nationalTeam && (!off.nationalTeam.allCompleted || simRuntime.mode === 'LIVE_NT')) {
      showToast('올해 예정된 모든 국가대표 대회를 완료해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }
    if (curStepId === 'GM_OFFERS' && ((off.gmReview?.fired && !off.gmReview.acceptedTeamId) || (off.gmReview?.postingRequests || []).some((r) => !r.resolved && league.getPlayer(r.playerId)?.teamId === league.userTeamId))) {
      showToast('구단주 평가 / 해외 포스팅 요청 처리를 먼저 완료하세요.');
      return;
    }
    if (curStepId === 'MANAGER_MARKET') {
      const curMgr = league.getTeamManager(league.userTeamId);
      if (!curMgr) {
        showToast('감독을 먼저 선임해야 다음 단계로 넘어갈 수 있습니다.');
        return;
      }
      if ((curMgr.contractYears || 0) <= 0) {
        showToast(`${curMgr.name} 감독의 계약이 만료되었습니다. 재계약 또는 계약 포기를 먼저 선택하세요.`);
        return;
      }
    }
    if ((curStepId === 'ROSTER_FINANCE' || curStepId === 'SPRING_CAMP') && !league.hasTeamCaptain(league.userTeamId)) {
      showToast('타자 캡틴과 투수 캡틴을 모두 지정해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }
    if (curStepId === 'SECOND_DRAFT' && off.secondDraft && !off.secondDraft.completed) {
      showToast('2차 드래프트를 완료해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }
    if (curStepId === 'DRAFT' && off.draft && !off.draft.completed) {
      showToast('신인 드래프트를 완료해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }
    if (curStepId === 'FA_MARKET' && (off.pendingFAComp || off.pendingUserCompPick)) {
      showToast('FA 보상선수 절차를 먼저 완료하세요.');
      return;
    }
    if (curStepId === 'FA_MARKET' && !league.isFAMarketComplete()) {
      showToast('모든 구단이 FA 시장에서 철수(또는 계약 완료)해야 다음 단계로 넘어갈 수 있습니다.');
      return;
    }

    stopSimulation(true);
    const prevYear = league.year;
    league.nextOffseasonStep();
    uiState.selectedFaId = null;
    uiState.faDraft = null;
    uiState.stoveRosterPeek = false;
    uiState.awardPicker = null;
    uiState.springShowAll = false;
    uiState.mgrShowAll = false;
    if (league.phase === 'REGULAR' && league.year > prevYear) {
      uiState.tab = 'match'; uiState.frontSub = 'foreign'; uiState.lbYear = null; uiState.leagueAwardYear = null; uiState.newsShowAll = false;
      showToast(`${league.year}년 새 시즌 개막!`);
    } else if (league.phase === 'OFFSEASON') {
      const nextStepId = OFFSEASON_PHASES[league.offseasonStep]?.id;
      const nextOff = league.offseason || {};
      if (nextStepId === 'GM_OFFERS') {
        const aiPosts = nextOff.gmReview?.aiPostingDepartures || [];
        const myPosts = nextOff.gmReview?.postingRequests || [];
        if (aiPosts.length > 0 || myPosts.length > 0) {
          const names = [...myPosts, ...aiPosts].map((x) => `${x.name}(${x.targetLeague})`).join(', ');
          showToast(`✈️ 해외 포스팅 소식: ${names}`);
        }
      } else if (nextStepId === 'FOREIGN_SCOUT') {
        const domF = nextOff.domesticFADepartures || [];
        const forF = nextOff.foreignDepartures || [];
        const allOut = [...domF, ...forF];
        if (allOut.length > 0) {
          const names = allOut.slice(0, 3).map((x) => `${x.name}(→${x.targetLeague})`).join(', ');
          showToast(`✈️ 해외 리그 진출: ${names}${allOut.length > 3 ? ` 외 ${allOut.length - 3}명` : ''}`);
        }
      } else if (nextStepId === 'DRAFT') {
        const defs = nextOff.draft?.defectors || [];
        if (defs.length > 0) {
          showToast(`✈️ 고교 유망주 해외 직행: ${defs.map((x) => `${x.name}(→${x.target})`).join(', ')}`);
        }
      }
    }
    elMain.scrollTop = 0;
    saveAndRender();
    if (league.phase === 'OFFSEASON' && OFFSEASON_PHASES[league.offseasonStep]?.id === 'FA_MARKET' && !league.isFAMarketComplete()) {
      const prio = league.getFAPriorityOrder ? league.getFAPriorityOrder() : [];
      if (prio.indexOf(league.userTeamId) > 0) {
        startLiveFATurn();
      }
    }
    return;
  }
  if (action === 'toggle-nt-player') { const r = league.toggleNationalPlayer(btn.dataset.id); if (!r.ok) showToast(r.msg); render(); return; }
  if (action === 'confirm-nt-roster') { const r = league.confirmNationalRoster(); showToast(r.msg); saveAndRender(); return; }
  if (action === 'step-nt-match') {
    if (simRuntime.mode !== 'IDLE') return;
    const m = league.stepNationalMatch();
    if (!m) return;
    league.saveToLocal();
    // #1 국가대표 경기도 실제 KBO 경기와 완전히 동일한 전용 경기장 1구 1구 실황 중계로 입장!
    uiState.boxSide = null;
    uiState.inMatchScreen = true;
    uiState.lastScreenGame = m;
    elMain.scrollTop = 0;
    startLivePitchReplay(m, () => showToast(`${m.stage} 종료! 대한민국 ${m.krScore} : ${m.oppScore} ${m.opponent}`));
    return;
  }
  if (action === 'open-nt-match') {
    if (simRuntime.mode !== 'IDLE') return;
    const idx = Number(btn.dataset.idx);
    const m = league.offseason?.nationalTeam?.matches?.[idx];
    if (!m) return;
    uiState.boxSide = null;
    uiState.inMatchScreen = true;
    uiState.lastScreenGame = m;
    elMain.scrollTop = 0;
    render();
    return;
  }
  if (action === 'admin-finish-nt') {
    if (!league.settings?.adminMode) return;
    const res = league.finishNationalInstant();
    showToast(`⚡ [관리자] 대회 완료: ${res?.placement || ''}`);
    saveAndRender(); return;
  }
  if (action === 'next-nt-tournament') {
    if (simRuntime.mode !== 'IDLE') return;
    const ok = league.advanceNextNationalTournament();
    if (ok) {
      elMain.scrollTop = 0;
      showToast(`올해 두 번째 국제대회(${league.offseason?.nationalTeam?.tournament?.name || ''})에 돌입합니다!`);
      saveAndRender();
    }
    return;
  }
  if (action === 'toggle-sd-protect') { const r = league.toggleSecondDraftProtect(btn.dataset.id); if (!r.ok) showToast(r.msg); render(); return; }
  if (action === 'confirm-sd-protect') {
    const r = league.confirmSecondDraftProtect();
    showToast('35인 보호명단 확정! 시작하기 버튼을 눌러 2차 드래프트를 개시하세요.');
    saveAndRender();
    return;
  }
  if (action === 'toggle-fa-protect') { const r = league.toggleFACompProtect(btn.dataset.id); if (!r.ok) showToast(r.msg); render(); return; }
  if (action === 'confirm-fa-protect') {
    const r = league.confirmFACompProtect();
    showToast(r.msg);
    saveAndRender();
    const fm = league.offseason?.faMarket;
    if ((fm?.userOffersThisTurn || 0) >= 2 && !league.isFAMarketComplete()) {
      startLiveFATurn();
    }
    return;
  }
  if (action === 'claim-user-facomp') {
    const r = league.claimUserFAComp(btn.dataset.id || null);
    showToast(r.msg);
    saveAndRender();
    const fm = league.offseason?.faMarket;
    const hasQueue = (fm?.aiTurnQueue?.length || 0) > 0;
    if (!league.isFAMarketComplete() && (hasQueue || fm?.withdrawnTeams?.includes(league.userTeamId))) {
      startLiveFATurn();
    }
    return;
  }
  if (action === 'step-ai-fa') {
    if (simRuntime.mode === 'LIVE_FA') return;
    uiState.faDraft = null;
    startLiveFATurn();
    return;
  }
  if (action === 'fast-finish-fa-turn') {
    stopSimulation(true);
    const res = league.stepAIFreeAgency();
    if (res.compPending) showToast('우리 팀 FA 이적 발생! 보상선수를 직접 지명하세요.');
    else showToast('이번 라운드 타 구단 FA 진행을 완료했습니다.');
    uiState.faDraft = null;
    saveAndRender(); return;
  }
  if (action === 'withdraw-fa') {
    stopSimulation(true);
    const res = league.withdrawFromFA();
    showToast(res.msg);
    uiState.faDraft = null;
    saveAndRender();
    if (!res.done && !league.isFAMarketComplete()) {
      startLiveFATurn();
    }
    return;
  }
  if (action === 'finalize-awards-for-hof') {
    league.finalizeAwardsForHofReview();
    showToast('시상식 확정 완료! 은퇴 선수의 명예의 전당 · 영구결번을 선정해 주세요.');
    saveAndRender(); return;
  }
  if (action === 'toggle-pending-hof') {
    const r = league.togglePendingHof(btn.dataset.id, btn.dataset.kind || 'hof');
    if (!r.ok) showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'confirm-manual-hof') {
    const r = league.confirmManualHofSelection();
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'resolve-posting-return') {
    const accept = btn.dataset.accept === '1';
    const r = league.resolvePostingReturnOffer(btn.dataset.id, accept);
    if (r.needsTrim) { openRosterTrimModal('resolve-posting-return', { id: btn.dataset.id }, r); return; }
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'resolve-club-option') {
    const exec = btn.dataset.exec === '1';
    const r = league.resolveClubOption(btn.dataset.id, exec);
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'pre-fa-resign') {
    const pid = btn.dataset.id;
    const years = Math.max(1, Math.min(6, Number(document.getElementById(`prefa-resign-y-${pid}`)?.value || 4)));
    const uk = Math.max(0, Number(document.getElementById(`prefa-resign-u-${pid}`)?.value || 0));
    const ch = Math.max(0, Math.min(9, Number(document.getElementById(`prefa-resign-c-${pid}`)?.value || 0)));
    const annualSalary = Math.max(5000, uk * 10000 + ch * 1000);
    const r = league.attemptPreFAReSign(pid, { years, annualSalary });
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'release-pre-fa') {
    const pid = btn.dataset.id || null;
    league.releasePreFAToMarket(pid);
    showToast(pid ? 'FA 시장에 공시했습니다.' : '소속 FA 대상 선수를 시장에 공시했습니다.');
    saveAndRender(); return;
  }
  if (action === 'accept-incoming-trade') {
    const r = league.respondIncomingTradeOffer(btn.dataset.id, true);
    if (r.needsTrim) { openRosterTrimModal('accept-incoming-trade', { id: btn.dataset.id }, r); return; }
    clearTradeSelection();
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'reject-incoming-trade') {
    const r = league.respondIncomingTradeOffer(btn.dataset.id, false);
    clearTradeSelection();
    showToast(r.msg);
    saveAndRender(); return;
  }
  if (action === 'counter-incoming-trade') {
    const offer = (league.incomingTradeOffers || []).find((o) => o.id === btn.dataset.id);
    if (offer) {
      uiState.counteringNegId = null;
      uiState.tradePartnerId = offer.partnerId;
      uiState.tradeThirdTeamId = '';
      uiState.tradeUserIds = [...(offer.userPlayerIds || [])];
      uiState.tradePartnerIds = [...(offer.partnerPlayerIds || [])];
      uiState.tradeThirdIds = [];
      uiState.tradeUserPicks = [...(offer.userPicks || [])];
      uiState.tradePartnerPicks = [...(offer.partnerPicks || [])];
      uiState.tradeCash = 0;
      league.incomingTradeOffers = (league.incomingTradeOffers || []).filter((o) => o.id !== offer.id);
      showToast('상대 제안을 불러왔습니다. 조건을 수정해 카운터 제안을 보내세요!');
      saveAndRender();
    }
    return;
  }
  if (action === 'resolve-posting') { const r = league.resolvePostingRequest(btn.dataset.id, btn.dataset.approve === '1'); showToast(r.msg); saveAndRender(); return; }
  if (action === 'goto-roster-captain') {
    uiState.tab = 'roster';
    uiState.rosterTeamId = league.userTeamId;
    uiState.rosterSub = 'lineup';
    elMain.scrollTop = 0;
    render();
    return;
  }
  if (action === 'toggle-captain' || action === 'set-captain') {
    const mainScroll = elMain ? elMain.scrollTop : 0;
    const innerScrollEl = document.querySelector('.captain-list-scroll');
    const innerScroll = innerScrollEl ? innerScrollEl.scrollTop : 0;
    const r = league.toggleTeamCaptain(btn.dataset.id);
    // 주장이 지정되면 트레이드 선택 목록에서 즉시 제거!
    uiState.tradeUserIds = (uiState.tradeUserIds || []).filter((id) => !league.isPlayerCaptain?.(id, league.userTeamId));
    showToast(r.msg);
    saveAndRender();
    if (elMain) elMain.scrollTop = mainScroll;
    const nextInner = document.querySelector('.captain-list-scroll');
    if (nextInner) nextInner.scrollTop = innerScroll;
    return;
  }
  if (action === 'set-larry-bird') { const r = league.setLarryBirdPlayer(btn.dataset.id); showToast(r.msg); saveAndRender(); return; }
  if (action === 'extend-prefa') {
    const rawY = Number(document.getElementById('prefa-years')?.value);
    const y = Number.isFinite(rawY) ? Math.round(rawY) : 0;
    const uk = Math.max(0, Number(document.getElementById('prefa-uk')?.value || 0));
    const cheon = Math.max(0, Math.min(9, Number(document.getElementById('prefa-cheon')?.value || 0)));
    const s = Math.max(0, Math.round(uk * 10000 + cheon * 1000));
    const r = league.extendPreFAPlayer(btn.dataset.id, y, s);
    showToast(r.msg); saveAndRender(); return;
  }
  if (action === 'accept-gm-offer') { league.acceptGMOffer(btn.dataset.id); uiState.rosterTeamId = null; showToast(`${league.getTeam(league.userTeamId).fullName} 단장 부임!`); saveAndRender(); return; }
  if (action === 'hire-manager') {
    const r = league.hireManager(btn.dataset.id);
    showToast(r.msg);
    if (r.startedSeason) {
      uiState.tab = 'match';
      elMain.scrollTop = 0;
    }
    saveAndRender();
    return;
  }
  if (action === 'renew-manager') {
    const r = league.renewCurrentManager();
    showToast(r.msg); saveAndRender(); return;
  }
  if (action === 'fire-manager') {
    const cur = league.getTeamManager(league.userTeamId);
    if (cur && cur.contractYears > 0) {
      const sev = ((cur.salary * cur.contractYears) / 10000).toFixed(1);
      if (!confirm(`${cur.name} 감독과 잔여 계약(${cur.contractYears}년)을 중도 파기하시겠습니까?\n위약금 ${sev}억 차감 + 구단주 신뢰 -10 + 단장 명성 -5 페널티가 적용됩니다.`)) return;
    }
    const r = league.fireCurrentManager();
    showToast(r.msg); saveAndRender(); return;
  }
  if (action === 'release-player') {
    const targetP = league.getPlayer(btn.dataset.id);
    if (league.settings?.confirmRelease !== false) {
      if (!confirm(`${targetP ? targetP.name + ' 선수를 ' : ''}정말로 방출하시겠습니까?`)) return;
    }
    const r = league.releasePlayer(btn.dataset.id);
    showToast(r.msg);
    if (r.ok) uiState.modalPlayerId = null;
    saveAndRender(); return;
  }
  if (action === 'refresh-foreign-pool') { const r = league.refreshForeignScoutPool(); showToast(r.msg); saveAndRender(); return; }
  if (action === 'sign-foreign') {
    const r = league.signForeignPlayer(btn.dataset.id);
    if (r.needsTrim) { openRosterTrimModal('sign-foreign', { id: btn.dataset.id }, r); return; }
    showToast(r.msg); if (r.ok) uiState.modalPlayerId = null; saveAndRender(); return;
  }
  if (action === 'sign-asia') {
    const r = league.signAsiaQuarterPlayer(btn.dataset.id);
    if (r.needsTrim) { openRosterTrimModal('sign-asia', { id: btn.dataset.id }, r); return; }
    showToast(r.msg); if (r.ok) uiState.modalPlayerId = null; saveAndRender(); return;
  }
  if (action === 'sign-undrafted') {
    const r = league.signUndraftedPlayer(btn.dataset.id);
    if (r.needsTrim) { openRosterTrimModal('sign-undrafted', { id: btn.dataset.id }, r); return; }
    showToast(r.msg); saveAndRender(); return;
  }

  // 2nd Draft & Rookie Draft (Turn-by-turn AI picks at 650ms!)
  if (action === 'pick-second-draft') {
    const r = league.userSecondDraftPick(btn.dataset.id);
    if (r.needsTrim) { openRosterTrimModal('pick-second-draft', { id: btn.dataset.id }, r); return; }
    showToast(r.msg);
    saveAndRender();
    const sd = league.offseason.secondDraft;
    if (r.ok && sd && !sd.completed && sd.order[sd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('SECOND');
    return;
  }
  if (action === 'pass-second-draft') {
    league.passSecondDraftPick();
    showToast('이번 라운드를 패스했습니다.');
    saveAndRender();
    const sd = league.offseason.secondDraft;
    if (sd && !sd.completed && sd.order[sd.currentPickIndex] !== league.userTeamId) startLiveDraftAI('SECOND');
    return;
  }
  if (action === 'auto-second-draft') { stopSimulation(true); league.autoCompleteSecondDraft(); showToast('2차 드래프트 완료!'); saveAndRender(); return; }
  if (action === 'draft-pick') {
    const r = league.userDraftPick(btn.dataset.id);
    if (r.needsTrim) { openRosterTrimModal('draft-pick', { id: btn.dataset.id }, r); return; }
    showToast(r.ok ? `${r.player.name}(${r.player.pos}) 지명! (오버롤 ${calcOVR(r.player)} · 잠재력 ${r.player.potentialTier})` : r.msg);
    saveAndRender();
    const d = league.offseason.draft;
    const activeOrder = d ? (d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder)) : [];
    if (r.ok && d && !d.completed && activeOrder[d.currentPickIndex] !== league.userTeamId) startLiveDraftAI('ROOKIE');
    return;
  }
  if (action === 'auto-draft') { stopSimulation(true); league.autoCompleteDraft(); showToast('신인 드래프트 자동 완료!'); saveAndRender(); return; }

  // FA Bid (#4 드래프트식 FA: 2회 제안 소진 시 자동으로 타 구단 하나씩 진행!)
  if (action === 'bid-fa') {
    if (simRuntime.mode === 'LIVE_FA') return;
    const pNum = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
    const years = Math.max(1, Math.min(6, Math.round(pNum(document.getElementById('fa-years')?.value, 4))));
    const salUk = Math.max(0, Math.round(pNum(document.getElementById('fa-sal-uk')?.value, 0)));
    const salCheon = Math.max(0, Math.min(9, Math.round(pNum(document.getElementById('fa-sal-cheon')?.value, 0))));
    const annualSalary = Math.max(5000, salUk * 10000 + salCheon * 1000);
    const optUk = Math.max(0, Math.round(pNum(document.getElementById('fa-opt-uk')?.value, 0)));
    const optCheon = Math.max(0, Math.min(9, Math.round(pNum(document.getElementById('fa-opt-cheon')?.value, 0))));
    const optionBonus = optUk * 10000 + optCheon * 1000;
    const optionCondition = document.getElementById('fa-opt-cond')?.value || 'GAMES';
    const plusYears = Math.max(0, Math.min(2, Math.round(pNum(document.getElementById('fa-plus')?.value, 0))));
    const plusOptionOwner = document.getElementById('fa-plus-owner')?.value || 'PLAYER';
    const noDemotion = !!document.getElementById('fa-nodemotion')?.checked;
    const faOpts = { years, annualSalary, optionBonus, optionCondition, noDemotion, plusYears, plusOptionOwner };
    const r = league.bidFA(btn.dataset.id, faOpts);
    if (r.needsTrim) { openRosterTrimModal('bid-fa', { id: btn.dataset.id, opts: faOpts }, r); return; }
    showToast(r.msg);
    if (r.signed || r.rivalSigned) { uiState.selectedFaId = null; uiState.faDraft = null; }
    saveAndRender();
    const fm = league.offseason?.faMarket;
    if (
      r.ok &&
      (fm?.userOffersThisTurn || 0) >= 2 &&
      !league.offseason?.pendingFAComp &&
      !league.offseason?.pendingUserCompPick &&
      !league.isFAMarketComplete()
    ) {
      startLiveFATurn();
    }
    return;
  }

  // Multi-team Trade
  const toggleArr = (arr, id, limit, label) => {
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1);
    else if (arr.length < limit) arr.push(id);
    else showToast(`${label} 최대 ${limit}개까지 선택 가능합니다.`);
  };
  if (action === 'toggle-trade-user') { toggleArr(uiState.tradeUserIds, btn.dataset.id, 4, '선수는'); render(); return; }
  if (action === 'toggle-trade-partner') { toggleArr(uiState.tradePartnerIds, btn.dataset.id, 4, '선수는'); render(); return; }
  if (action === 'toggle-trade-third') { toggleArr(uiState.tradeThirdIds, btn.dataset.id, 4, '선수는'); render(); return; }
  if (action === 'toggle-trade-upick') {
    const pk = btn.dataset.val;
    if (!league.hasOwnDraftPick(league.userTeamId, pk)) { showToast(`우리 구단은 ${pk} 지명권을 보유하고 있지 않습니다.`); return; }
    toggleArr(uiState.tradeUserPicks, pk, 3, '지명권은'); render(); return;
  }
  if (action === 'toggle-trade-ppick') {
    const pk = btn.dataset.val;
    const rivals = league.teams.filter((t) => t.id !== league.userTeamId);
    const partnerId = uiState.tradePartnerId || rivals[0]?.id;
    if (!league.hasOwnDraftPick(partnerId, pk)) { showToast(`${league.getTeam(partnerId)?.short || '상대'} 구단은 ${pk} 지명권을 보유하고 있지 않습니다.`); return; }
    toggleArr(uiState.tradePartnerPicks, pk, 3, '지명권은'); render(); return;
  }

  if (action === 'load-counter-trade') {
    const neg = (league.pendingTrades || []).find((n) => n.id === btn.dataset.id && n.status === 'COUNTER');
    if (neg) {
      uiState.counteringNegId = neg.id;
      uiState.tradePartnerId = neg.partnerId;
      uiState.tradeThirdTeamId = neg.thirdTeamId || '';
      uiState.tradeUserIds = [...(neg.userPlayerIds || [])];
      uiState.tradePartnerIds = [...(neg.partnerPlayerIds || [])];
      uiState.tradeThirdIds = [...(neg.thirdPlayerIds || [])];
      uiState.tradeUserPicks = [...(neg.userPicks || [])];
      uiState.tradePartnerPicks = [...(neg.partnerPicks || [])];
      uiState.tradeCash = neg.cashFromUser || 0;
      showToast('기존 협상 조건을 불러왔습니다. 수정 후 협상 제안을 누르세요.');
      render();
    }
    return;
  }
  if (action === 'cancel-counter-edit') {
    clearTradeSelection();
    render();
    return;
  }

  if (action === 'submit-trade') {
    const rivals = league.teams.filter((t) => t.id !== league.userTeamId);
    const partnerId = uiState.tradePartnerId || rivals[0].id;
    const dir = document.getElementById('trade-cash-dir')?.value || 'send';
    const cUk = Math.max(0, Number(document.getElementById('trade-cash-uk')?.value || 0));
    const cCheon = Math.max(0, Math.min(9, Number(document.getElementById('trade-cash-cheon')?.value || 0)));
    const cashAbs = cUk * 10000 + cCheon * 1000;
    const cashFromUser = dir === 'recv' ? -cashAbs : cashAbs;
    const r = league.startTradeNegotiation({
      partnerId,
      thirdTeamId: uiState.tradeThirdTeamId || null,
      userPlayerIds: uiState.tradeUserIds,
      partnerPlayerIds: uiState.tradePartnerIds,
      thirdPlayerIds: uiState.tradeThirdIds,
      userPicks: uiState.tradeUserPicks,
      partnerPicks: uiState.tradePartnerPicks,
      cashFromUser,
      existingNegId: uiState.counteringNegId || null
    });
    showToast(r.msg);
    clearTradeSelection();
    if (r.ok) {
      saveAndRender();
    } else {
      render();
    }
    return;
  }
  if (action === 'finalize-trade') {
    const acceptCounter = btn.dataset.counter === '1';
    const r = league.completeTradeNegotiation(btn.dataset.id, acceptCounter);
    if (r.needsTrim) { openRosterTrimModal('finalize-trade', { id: btn.dataset.id, acceptCounter }, r); return; }
    clearTradeSelection();
    showToast(r.msg); saveAndRender(); return;
  }
  if (action === 'cancel-trade') {
    clearTradeSelection();
    league.cancelTradeNegotiation(btn.dataset.id); saveAndRender(); return;
  }

  // Backup / Reset
  if (action === 'export-save') {
    const blob = new Blob([JSON.stringify(league.toJSON(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `baeknyeon-baseball-${league.year}.json`; a.click();
    URL.revokeObjectURL(url); showToast('세이브 백업 파일이 다운로드되었습니다.'); return;
  }
  if (action === 'reset-league') {
    if (confirm('현재 리그를 초기화하고 새 리그를 시작할까요?')) {
      stopSimulation(true); League.clearSave(); league = null;
      uiState.inMatchScreen = false; uiState.lastScreenGame = null; uiState.stoveRosterPeek = false;
      uiState.bingoPuzzle = null; uiState.bingoCellIdx = null; uiState.bingoQuery = '';
      clearAllModals();
      elMain.scrollTop = 0;
      render();
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target?.id === 'bingo-search-input' && league && uiState.bingoPuzzle) {
    uiState.bingoQuery = e.target.value || '';
    const box = document.getElementById('bingo-search-results');
    if (box && Number.isInteger(uiState.bingoCellIdx)) {
      box.innerHTML = renderBingoSearchResultsHtml(league, uiState.bingoPuzzle, uiState.bingoQuery, uiState.bingoCellIdx);
    }
    return;
  }
  const el = e.target.closest('[data-action="fa-draft-change"]');
  if (el) syncFADraftAndGauge();
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const act = el.dataset.action;
  if (act === 'fa-draft-change') { syncFADraftAndGauge(); return; }
  if (act === 'change-ui') { uiState[el.dataset.key] = el.value; render(); }
  else if (act === 'change-trade-partner') { uiState.tradePartnerId = el.value; uiState.tradePartnerIds = []; uiState.tradePartnerPicks = []; render(); }
  else if (act === 'change-trade-third') { uiState.tradeThirdTeamId = el.value; uiState.tradeThirdIds = []; render(); }
  else if (act === 'pick-manual-award') { league.pickManualAward(el.dataset.award, el.value); saveAndRender(); }
  else if (act === 'pick-manual-pos-award') { league.pickManualPosAward(el.dataset.key, el.value); saveAndRender(); }
  else if (act === 'input-match-games') {
    uiState.matchAutoGames = Math.max(1, Number(el.value || 1));
    render();
  }
  else if (act === 'input-trade-cash') {
    const dir = document.getElementById('trade-cash-dir')?.value || 'send';
    const cUk = Math.max(0, Number(document.getElementById('trade-cash-uk')?.value || 0));
    const cCheon = Math.max(0, Math.min(9, Number(document.getElementById('trade-cash-cheon')?.value || 0)));
    const cashAbs = cUk * 10000 + cCheon * 1000;
    uiState.tradeCash = dir === 'recv' ? -cashAbs : cashAbs;
    render();
  }
});

// --- 좌/우 스와이프로 메인 5개 카테고리 이동 (모바일 터치 + 노트북 마우스 드래그 & 트랙패드 스와이프 #13) ---
const MAIN_TAB_ORDER = ['front', 'roster', 'match', 'league', 'history'];
let swipeStartX = 0;
let swipeStartY = 0;
let swipeIgnored = false;
let mouseSwipeActive = false;
let mouseStartX = 0;
let mouseStartY = 0;
let mouseStartTime = 0;
let lastWheelSwipeAt = 0;

function canSwipeMainTab(target) {
  if (!league) return false;
  const hasModal = !!(uiState.rosterTrimModal || uiState.modalPlayerId || uiState.modalWorldPlayerId || uiState.modalClubId || uiState.modalManagerId || uiState.modalIntlIdx !== null || uiState.modalGameIdx !== null || uiState.settingsModalOpen || uiState.awardPicker);
  const inDedicated = uiState.inMatchScreen || league.phase === 'INAUGURAL_DRAFT' || league.phase === 'INAUGURAL_ROOKIE_DRAFT' || league.phase === 'INAUGURAL_MANAGER' || league.phase === 'OFFSEASON';
  const inScrollable = !!target?.closest?.('.table-wrap, .chip-row, .captain-list-scroll, .draft-log-scroll, .bingo-search-results, input, select, textarea');
  return !(hasModal || inDedicated || inScrollable);
}

function stepMainTab(dir) {
  const curIdx = MAIN_TAB_ORDER.indexOf(uiState.tab);
  if (curIdx === -1) return false;
  const nextIdx = curIdx + dir;
  if (nextIdx >= 0 && nextIdx < MAIN_TAB_ORDER.length) {
    resetTabSubState(uiState.tab);
    uiState.tab = MAIN_TAB_ORDER[nextIdx];
    elMain.scrollTop = 0;
    render();
    return true;
  }
  return false;
}

if (elMain && elMain.addEventListener) {
  // 1) 모바일 터치 스와이프
  elMain.addEventListener('touchstart', (e) => {
    if (e.touches?.length !== 1 || !canSwipeMainTab(e.target)) { swipeIgnored = true; return; }
    swipeIgnored = false;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
  }, { passive: true });

  elMain.addEventListener('touchend', (e) => {
    if (swipeIgnored || !e.changedTouches?.length) return;
    const dx = e.changedTouches[0].clientX - swipeStartX;
    const dy = e.changedTouches[0].clientY - swipeStartY;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    stepMainTab(dx < 0 ? 1 : -1);
  }, { passive: true });

  // 2) 노트북/PC 마우스 드래그 스와이프
  elMain.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !canSwipeMainTab(e.target)) { mouseSwipeActive = false; return; }
    mouseSwipeActive = true;
    mouseStartX = e.clientX;
    mouseStartY = e.clientY;
    mouseStartTime = Date.now();
  });

  // 4) ESC 키로 열린 모달 닫기
  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Escape') {
      const hadModal = !!(uiState.rosterTrimModal || uiState.modalPlayerId || uiState.modalWorldPlayerId || uiState.modalClubId || uiState.modalManagerId || uiState.modalIntlIdx !== null || uiState.modalGameIdx !== null || uiState.settingsModalOpen || uiState.awardPicker);
      if (hadModal) {
        clearAllModals();
        render();
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!mouseSwipeActive) return;
    mouseSwipeActive = false;
    const dx = e.clientX - mouseStartX;
    const dy = e.clientY - mouseStartY;
    const dt = Date.now() - mouseStartTime;
    if (dt > 750 || Math.abs(dx) < 75 || Math.abs(dx) < Math.abs(dy) * 1.7) return;
    const selText = window.getSelection?.()?.toString?.() || '';
    if (selText.length > 0) return;
    stepMainTab(dx < 0 ? 1 : -1);
  });

  // 3) 맥북 트랙패드 두 손가락 좌/우 스와이프
  elMain.addEventListener('wheel', (e) => {
    if (!canSwipeMainTab(e.target)) return;
    if (Math.abs(e.deltaX) < 28 || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.6) return;
    const now = Date.now();
    if (now - lastWheelSwipeAt < 450) return;
    if (stepMainTab(e.deltaX > 0 ? 1 : -1)) {
      lastWheelSwipeAt = now;
    }
  }, { passive: true });
}

// #12 선수 연도별 커리어 표 모바일·트랙패드 대각선 동시 스크롤 완전 차단 (가로면 가로만, 세로면 세로만 축 고정!)
{
  let axisEl = null;
  let modalBody = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastTime = 0;
  let velX = 0;
  let velY = 0;
  let axisLock = null; // 'x' | 'y' | null
  let inertiaRaf = 0;

  const stopInertia = () => {
    if (inertiaRaf) {
      cancelAnimationFrame(inertiaRaf);
      inertiaRaf = 0;
    }
  };

  const applyVerticalDelta = (el, body, deltaY) => {
    if (!el || !deltaY) return false;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxTop > 1) {
      // 연도별 커리어 표 자체가 세로 스크롤 가능하면 표 내부만 스크롤하고, 프로필 모달 전체(.modal-body)는 절대 함께 움직이지 않음!
      const next = Math.max(0, Math.min(maxTop, el.scrollTop + deltaY));
      el.scrollTop = next;
      return true;
    }
    // 표가 세로로 넘치지 않는 경우(짧은 커리어)만 프로필 전체 세로 스크롤 허용
    if (body) {
      body.scrollTop += deltaY;
      return true;
    }
    return false;
  };

  document.addEventListener('touchstart', (e) => {
    stopInertia();
    const target = e.target?.closest?.('.career-table-scroll');
    if (!target || e.touches.length !== 1) { axisEl = null; modalBody = null; axisLock = null; return; }
    axisEl = target;
    modalBody = target.closest('.modal-body');
    startX = lastX = e.touches[0].clientX;
    startY = lastY = e.touches[0].clientY;
    lastTime = performance.now();
    velX = 0;
    velY = 0;
    axisLock = null;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!axisEl || e.touches.length !== 1) return;
    const curX = e.touches[0].clientX;
    const curY = e.touches[0].clientY;
    const dxTotal = curX - startX;
    const dyTotal = curY - startY;
    const stepX = curX - lastX;
    const stepY = curY - lastY;
    const now = performance.now();
    const dt = Math.max(4, now - lastTime);

    if (!axisLock) {
      if (Math.abs(dxTotal) < 5 && Math.abs(dyTotal) < 5) {
        lastX = curX;
        lastY = curY;
        lastTime = now;
        return;
      }
      axisLock = Math.abs(dxTotal) >= Math.abs(dyTotal) ? 'x' : 'y';
    }

    // 축 확정 시 네이티브 2D 대각선 스크롤 차단 (5px 미만 미세 흔들림 탭은 클릭 정상 유지!)
    if (e.cancelable) e.preventDefault();

    if (axisLock === 'x') {
      const maxLeft = Math.max(0, axisEl.scrollWidth - axisEl.clientWidth);
      axisEl.scrollLeft = Math.max(0, Math.min(maxLeft, axisEl.scrollLeft - stepX));
      velX = (-stepX / dt) * 16;
      velY = 0;
    } else if (axisLock === 'y') {
      applyVerticalDelta(axisEl, modalBody, -stepY);
      velY = (-stepY / dt) * 16;
      velX = 0;
    }

    lastX = curX;
    lastY = curY;
    lastTime = now;
  }, { passive: false });

  const endTouch = () => {
    const el = axisEl;
    const body = modalBody;
    const lock = axisLock;
    let vx = velX;
    let vy = velY;
    axisEl = null;
    modalBody = null;
    axisLock = null;
    if (!el || !lock) return;
    if (lock === 'x' && Math.abs(vx) > 0.6) {
      const step = () => {
        vx *= 0.92;
        if (Math.abs(vx) < 0.35 || !el.isConnected) { inertiaRaf = 0; return; }
        const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
        const next = Math.max(0, Math.min(maxLeft, el.scrollLeft + vx));
        if (Math.abs(next - el.scrollLeft) < 0.1) { inertiaRaf = 0; return; }
        el.scrollLeft = next;
        inertiaRaf = requestAnimationFrame(step);
      };
      inertiaRaf = requestAnimationFrame(step);
    } else if (lock === 'y' && Math.abs(vy) > 0.6) {
      const step = () => {
        vy *= 0.92;
        if (Math.abs(vy) < 0.35 || !el.isConnected) { inertiaRaf = 0; return; }
        applyVerticalDelta(el, body, vy);
        inertiaRaf = requestAnimationFrame(step);
      };
      inertiaRaf = requestAnimationFrame(step);
    }
  };
  document.addEventListener('touchend', endTouch, { passive: true });
  document.addEventListener('touchcancel', endTouch, { passive: true });

  // 데스크톱 트랙패드·마우스 휠 스크롤도 가로/세로 축 분리 + 커리어 표 세로 스크롤 시 프로필 전체 스크롤 방지
  document.addEventListener('wheel', (e) => {
    const el = e.target?.closest?.('.career-table-scroll');
    if (!el) return;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    if (Math.abs(e.deltaX) > 0 && Math.abs(e.deltaY) > 0) {
      if (e.cancelable) e.preventDefault();
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
        el.scrollLeft = Math.max(0, Math.min(maxLeft, el.scrollLeft + e.deltaX));
      } else {
        applyVerticalDelta(el, el.closest('.modal-body'), e.deltaY);
      }
    } else if (Math.abs(e.deltaY) > 0 && maxTop > 1) {
      if (e.cancelable) e.preventDefault();
      el.scrollTop = Math.max(0, Math.min(maxTop, el.scrollTop + e.deltaY));
    }
  }, { passive: false });
}

// 앱 종료/백그라운드 전환 시 자동 저장 플러시 (iOS PWA 포함)
window.addEventListener('pagehide', () => { if (league) league.saveToLocal(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && league) league.saveToLocal();
});

function resumeLiveDraftIfNeeded() {
  if (!league) return;
  if (league.phase === 'INAUGURAL_DRAFT' && league.inauguralDraft?.started && league._getInauguralTurnTeamId() !== league.userTeamId) {
    startLiveDraftAI('INAUGURAL');
  } else if (league.phase === 'INAUGURAL_ROOKIE_DRAFT' && league.inauguralRookieDraft?.started && league.inauguralRookieDraft.order[league.inauguralRookieDraft.currentPickIndex] !== league.userTeamId) {
    startLiveDraftAI('INAUGURAL_ROOKIE');
  } else if (league.phase === 'OFFSEASON') {
    const stepId = OFFSEASON_PHASES[league.offseasonStep]?.id;
    if (stepId === 'DRAFT') {
      const d = league.offseason?.draft;
      const activeOrder = d ? (d.roundOrders?.[d.currentRound - 1] || (d.currentRound === 1 ? d.round1Order : d.normalOrder)) : [];
      if (d?.started && !d.completed && activeOrder[d.currentPickIndex] !== league.userTeamId) {
        startLiveDraftAI('ROOKIE');
      }
    } else if (stepId === 'SECOND_DRAFT') {
      const sd = league.offseason?.secondDraft;
      if (sd?.started && !sd.completed && sd.order[sd.currentPickIndex] !== league.userTeamId) {
        startLiveDraftAI('SECOND');
      }
    }
  }
}

async function bootApp() {
  league = await League.loadFromStorageAsync();
  render();
  resumeLiveDraftIfNeeded();
}
bootApp();
