import {
  Activity,
  ArrowDown,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUp,
  ArrowUpCircle,
  BookOpen,
  Brain,
  Calculator,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  EyeOff,
  FastForward,
  Flame,
  Footprints,
  Gamepad2,
  Hand,
  Home,
  Keyboard,
  Lock,
  Megaphone,
  Minimize2,
  MoveHorizontal,
  Play,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
  createIcons,
} from 'lucide';
import { animate } from 'motion';

const USED_ICONS = {
  Activity,
  ArrowDown,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUp,
  ArrowUpCircle,
  BookOpen,
  Brain,
  Calculator,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  EyeOff,
  FastForward,
  Flame,
  Footprints,
  Gamepad2,
  Hand,
  Home,
  Keyboard,
  Lock,
  Megaphone,
  Minimize2,
  MoveHorizontal,
  Play,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
};
import type { CalibrationReadout, LaneIndex, PostureState } from '../controllers/PoseController';
import type { DifficultyTier, MathQuestion, QuestionMode, RemediationPlan, RemediationStep } from '../logic/MathQuizManager';
import type { ControlMode, GameConfig, GameState, PlayMode } from '../logic/GameState';
import type { GraphicsQuality } from '../scenes/RingFitScene';
import {
  SHOP_ITEMS,
  WORLDS,
  type DailyQuest,
  type ProgressionManager,
  type WorldThemeId,
} from '../logic/ProgressionManager';

export interface ResultProgressionSummary {
  isNewBest: boolean;
  newlyGoldFacts: string[];
  completedQuests: DailyQuest[];
  totalCoinsAdded: number;
}

export interface HudCallbacks {
  onConfigChange: (config: GameConfig) => void;
  onStartGame: (controlMode: ControlMode) => void;
  onConfirmCalibration: () => void;
  onRecalibrate: () => void;
  onSkipCalibration: () => void;
  onSafetyFallbackResume: () => void;
  onRelayNextStudent: () => void;
  onRemediationAnswer: (isCorrect: boolean) => void;
  onRemediationComplete: () => void;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
  onToggleQuiet: () => void;
  onTogglePrivacy: () => void;
  onToggleNarrow: () => void;
  onToggleAutoJog: () => void;
  onToggleMute: () => boolean;
  onCycleQuality: () => GraphicsQuality;
  onFireRingBlast: () => void;
  onSelectWorld: (worldId: WorldThemeId) => void;
  onBuyOrEquipItem: (itemId: string) => void;
  onToggleTeacherUnlockAll: () => void;
}

const LANE_LABELS = ['左道 ▲', '中道 ●', '右道 ★'] as const;
const POSTURE_LABELS: Record<PostureState, string> = {
  stand: '企定／跑動',
  jump: '跳起翻滾!',
  squat: '深蹲滑行!',
};

/**
 * Pure TypeScript + Lucide + Motion (Vanilla JS spring animations) HUD Controller.
 * Zero React/Tailwind; manages Preloader, Menu, 3s Calibration, In-Game Quiz Board,
 * Interactive 2-Choice-Question + Text Explanation Remediation Popup, Safety Pause,
 * Relay Handoff, and Dual-Badge Report.
 */
export class HudController {
  private readonly callbacks: HudCallbacks;
  private config: GameConfig;
  private pixelBadgeImg: HTMLImageElement | null = null;
  private lastQuestionId = -1;
  private calloutTimeout: number | null = null;

  // Interactive wrong-answer remediation state (1 -> 2 -> 3 explanation)
  private currentRemediation: RemediationPlan | null = null;
  private remediationStage: 0 | 1 | 2 | 3 = 0;

  // Screens
  private readonly preloaderScreen = this.byId('preloader-screen');
  private readonly menuScreen = this.byId('menu-screen');
  private readonly calibScreen = this.byId('calibration-screen');
  private readonly gameHud = this.byId('game-hud');
  private readonly safetyOverlay = this.byId('safety-overlay');
  private readonly teachingOverlay = this.byId('teaching-overlay');
  private readonly relayOverlay = this.byId('relay-overlay');
  private readonly resultScreen = this.byId('result-screen');
  private readonly shopOverlay = this.byId('shop-overlay');
  private readonly albumOverlay = this.byId('album-overlay');

  // Meta Progression / Menu elements
  private readonly menuWallet = this.byId('menu-wallet');
  private readonly menuStickers = this.byId('menu-stickers');
  private readonly worldSelector = this.byId('world-selector');
  private readonly dailyQuestsList = this.byId('daily-quests-list');
  private readonly shopWallet = this.byId('shop-wallet');
  private readonly shopSections = this.byId('shop-sections');
  private readonly btnTeacherUnlock = this.byId('btn-teacher-unlock');
  private readonly albumProgressText = this.byId('album-progress-text');
  private readonly albumGrid = this.byId('album-grid');
  private readonly resultProgressionStrip = this.byId('result-progression-strip');

  // Preloader elements
  private readonly preloaderFill = this.byId('preloader-fill');
  private readonly preloaderStatus = this.byId('preloader-status');
  private readonly preloaderPercent = this.byId('preloader-percent');
  private readonly preloaderBarWrap = this.byId('preloader-bar-wrap');

  // Calibration & 3s Start Countdown elements
  private readonly calibCard = this.byId('calibration-card');
  private readonly calibSetupPanel = this.byId('calib-setup-panel');
  private readonly calibCountdownPanel = this.byId('calib-countdown-panel');
  private readonly calibBadge = this.byId('calib-badge');
  private readonly calibModeSummary = this.byId('calib-mode-summary');
  private readonly calibTitle = this.byId('calib-title');
  private readonly calibCheckPos = this.byId('calib-check-pos');
  private readonly calibPosPill = this.byId('calib-pos-pill');
  private readonly calibPosText = this.byId('calib-pos-text');
  private readonly calibCheckHeight = this.byId('calib-check-height');
  private readonly calibHeightPill = this.byId('calib-height-pill');
  private readonly calibHeightText = this.byId('calib-height-text');
  private readonly calibHeightFill = this.byId('calib-height-fill');
  private readonly calibThreshText = this.byId('calib-thresh-text');
  private readonly calibStatusText = this.byId('calib-status-text');
  private readonly btnConfirmCalib = this.byId('btn-confirm-calib') as HTMLButtonElement;
  private readonly btnRecalib = this.byId('btn-recalib');
  private readonly btnSkipCalib = this.byId('btn-skip-calib');
  private readonly calibCountdownTitle = this.byId('calib-countdown-title');
  private readonly calibCountdown = this.byId('calib-countdown');

  // HUD elements
  private readonly hudTimer = this.byId('hud-timer');
  private readonly hudScore = this.byId('hud-score');
  private readonly hudCoins = this.byId('hud-coins');
  private readonly hudMonsters = this.byId('hud-monsters');
  private readonly hudStreakChip = this.byId('hud-streak-chip');
  private readonly hudStreakText = this.byId('hud-streak-text');
  private readonly hudRelayChip = this.byId('hud-relay-chip');
  private readonly hudRelayText = this.byId('hud-relay-text');
  private readonly hudGhostChip = this.byId('hud-ghost-chip');
  private readonly hudGhostText = this.byId('hud-ghost-text');
  private readonly hudRouteFill = this.byId('hud-route-fill');
  private readonly hudRouteRunner = this.byId('hud-route-runner');
  private readonly hudSpeedFill = this.byId('hud-speed-fill');
  private readonly hudSpeedText = this.byId('hud-speed-text');
  private readonly btnRingBlast = this.byId('btn-ring-blast');
  private readonly hudBlastFill = this.byId('hud-blast-fill');
  private readonly hudBlastPct = this.byId('hud-blast-pct');
  private readonly hudSteps = this.byId('hud-steps');
  private readonly hudJumps = this.byId('hud-jumps');
  private readonly hudSquats = this.byId('hud-squats');

  private readonly quizBanner = this.byId('quiz-banner');
  private readonly quizKicker = this.byId('quiz-kicker');
  private readonly quizPrompt = this.byId('quiz-prompt');
  private readonly choiceEls: [HTMLElement, HTMLElement, HTMLElement] = [
    this.byId('choice-0'),
    this.byId('choice-1'),
    this.byId('choice-2'),
  ];

  private readonly bossBanner = this.byId('boss-banner');
  private readonly bossNameEl = this.byId('boss-name');
  private readonly bossHpDisplay = this.byId('boss-hp-display');
  private readonly bossHintEl = this.byId('boss-hint');
  private readonly bossChargeFill = this.byId('boss-charge-fill');
  private readonly hudCallout = this.byId('hud-callout');

  private readonly arStatusDot = this.byId('ar-status-dot');
  private readonly arModeLabel = this.byId('ar-mode-label');
  private readonly arPostureLabel = this.byId('ar-posture-label');
  private readonly arLaneLabel = this.byId('ar-lane-label');

  private readonly btnHudQuality = this.byId('btn-hud-quality');
  private readonly btnHudQuiet = this.byId('btn-hud-quiet');
  private readonly btnHudPrivacy = this.byId('btn-hud-privacy');
  private readonly btnHudNarrow = this.byId('btn-hud-narrow');
  private readonly btnHudAutoJog = this.byId('btn-hud-autojog');
  private readonly btnHudMute = this.byId('btn-hud-mute');
  private readonly perfDebugBadge = this.byId('perf-debug-badge');

  // Teaching remediation elements (2 MC questions -> concise text explanation)
  private readonly teachingCard = this.byId('teaching-card');
  private readonly remStep1Pill = this.byId('rem-step-1');
  private readonly remStep2Pill = this.byId('rem-step-2');
  private readonly remStep3Pill = this.byId('rem-step-3');
  private readonly remQuizPanel = this.byId('rem-quiz-panel');
  private readonly remExplainPanel = this.byId('rem-explain-panel');
  private readonly remBadge = this.byId('rem-badge');
  private readonly remPrompt = this.byId('rem-prompt');
  private readonly remOptions = this.byId('rem-options');
  private readonly remHint = this.byId('rem-hint');
  private readonly teachingEquation = this.byId('teaching-equation');
  private readonly teachingExplanation = this.byId('teaching-explanation');

  // Safety & Relay
  private readonly safetyReason = this.byId('safety-reason');
  private readonly relayTitle = this.byId('relay-title');
  private readonly relaySummary = this.byId('relay-summary');

  // Result Card
  private readonly resultCard = this.byId('result-card');

  constructor(initialConfig: GameConfig, callbacks: HudCallbacks) {
    this.config = { ...initialConfig };
    this.callbacks = callbacks;
    this.bindMenuInteractions();
    this.bindHudInteractions();
    createIcons({ icons: USED_ICONS });
  }

  public setPixelBadgeImage(img: HTMLImageElement | null): void {
    this.pixelBadgeImg = img;
    this.drawPixelSpriteOnCanvas('preloader-pixel-icon', 0);
    this.drawPixelSpriteOnCanvas('hud-pixel-badge', 0);
    this.drawPixelSpriteOnCanvas('result-pixel-crown', 3);
  }

  public updatePreloader(percent: number, message: string): void {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    this.preloaderFill.style.width = `${clamped}%`;
    this.preloaderPercent.textContent = `${clamped}%`;
    this.preloaderStatus.textContent = message;
    this.preloaderBarWrap.setAttribute('aria-valuenow', String(clamped));
  }

  public showMenu(): void {
    this.hideAllOverlays();
    this.gameHud.classList.remove('visible');
    this.gameHud.setAttribute('aria-hidden', 'true');
    this.menuScreen.classList.add('active');
    const shell = this.menuScreen.querySelector('.menu-shell') as HTMLElement | null;
    if (shell) {
      animate(shell, { opacity: [0, 1], y: [18, 0], scale: [0.97, 1] }, { duration: 0.38, ease: [0.22, 1, 0.36, 1] });
    }
  }

  public showCalibrationSetup(options: {
    modeSummary: string;
    cameraActive: boolean;
    studentLabel?: string;
    fallbackNotice?: string;
  }): void {
    this.hideAllOverlays();
    this.gameHud.classList.remove('visible');
    this.gameHud.setAttribute('aria-hidden', 'true');
    this.calibScreen.classList.add('active');
    this.calibSetupPanel.classList.remove('hidden');
    this.calibCountdownPanel.classList.add('hidden');

    this.calibModeSummary.textContent = options.modeSummary;
    this.calibBadge.textContent = options.cameraActive
      ? '準備階段・鏡頭位置辨認與自動身高校準'
      : options.fallbackNotice ?? '準備階段・模擬體感校準（鍵盤／觸控）';
    this.calibTitle.textContent = options.studentLabel
      ? `${options.studentLabel} 請企定定面向鏡頭，確認後開始 3 秒倒數！`
      : options.cameraActive
        ? '請企定定面向鏡頭，確認校準後起跑！'
        : '確認關卡與體感基準設定，按確認開始 3 秒倒數！';

    this.btnRecalib.classList.toggle('hidden', !options.cameraActive);
    this.btnSkipCalib.classList.toggle('hidden', !options.cameraActive);
    this.btnConfirmCalib.disabled = options.cameraActive;

    animate(
      this.calibCard,
      { opacity: [0.85, 1], scale: [0.95, 1], y: [14, 0] },
      { type: 'spring', stiffness: 380, damping: 26 },
    );
  }

  public updateCalibrationSetup(readout: CalibrationReadout): void {
    this.calibCheckPos.classList.toggle('ok', readout.positionOk);
    this.calibCheckPos.classList.toggle('warn', readout.cameraActive && readout.hasBody && !readout.positionOk);
    this.calibPosPill.className = `calib-pill${readout.positionOk ? ' ok' : readout.hasBody ? ' warn' : ''}`;
    this.calibPosPill.textContent = readout.positionOk ? '✓ 位置正確' : readout.hasBody ? '請調整位置' : '偵測中';
    this.calibPosText.textContent = readout.positionMessage;

    const heightDone = readout.progressPct >= 100;
    this.calibCheckHeight.classList.toggle('ok', heightDone);
    this.calibHeightPill.className = `calib-pill${heightDone ? ' ok' : ''}`;
    this.calibHeightPill.textContent = heightDone ? '✓ 已鎖定' : `${readout.progressPct}%`;
    this.calibHeightText.textContent = readout.heightMessage;
    this.calibHeightFill.style.width = `${readout.progressPct}%`;

    this.calibThreshText.textContent = readout.thresholdMessage;
    this.calibStatusText.textContent = readout.statusText;
    this.btnConfirmCalib.disabled = !readout.readyToConfirm;
  }

  public showStartCountdown(initialSec = 3, studentLabel?: string): void {
    this.hideAllOverlays();
    this.gameHud.classList.add('visible');
    this.gameHud.setAttribute('aria-hidden', 'false');
    this.calibScreen.classList.add('active');
    this.calibSetupPanel.classList.add('hidden');
    this.calibCountdownPanel.classList.remove('hidden');
    this.calibCountdownTitle.textContent = studentLabel
      ? `${studentLabel} 預備好跑姿，即刻出發！`
      : '預備好跑姿，即刻出發！';
    this.calibCountdown.textContent = String(initialSec);
    animate(this.calibCountdown, { scale: [1.45, 1] }, { type: 'spring', stiffness: 420, damping: 20 });
  }

  public updateStartCountdown(remainingSec: number): void {
    const displayNum = Math.max(1, Math.ceil(remainingSec));
    if (this.calibCountdown.textContent !== String(displayNum)) {
      this.calibCountdown.textContent = String(displayNum);
      animate(this.calibCountdown, { scale: [1.45, 1] }, { type: 'spring', stiffness: 420, damping: 20 });
    }
  }

  public showGameplay(cameraActive: boolean): void {
    this.hideAllOverlays();
    this.gameHud.classList.add('visible');
    this.gameHud.setAttribute('aria-hidden', 'false');
    this.arStatusDot.classList.toggle('live', cameraActive);
    this.arModeLabel.textContent = cameraActive ? '鏡像 AR 骨骼（本地）' : '模擬體感預覽';
    this.syncQuickToggleStates();
  }

  public showSafetyPause(reason: string): void {
    this.safetyReason.textContent = reason || '請退後一步回到安全綠圈內，系統將自動恢復！';
    this.safetyOverlay.classList.add('active');
  }

  public hideSafetyPause(): void {
    this.safetyOverlay.classList.remove('active');
  }

  /**
   * Unhurried, clutter-free Wrong Answer Remediation Flow:
   * Step 1 (scaffold MC question) -> Step 2 (retry original MC question)
   * -> Step 3 (concise Cantonese text explanation + Continue button).
   */
  public showRemediationFlow(plan: RemediationPlan): void {
    this.currentRemediation = plan;
    this.remediationStage = 1;
    this.remQuizPanel.classList.remove('hidden');
    this.remExplainPanel.classList.add('hidden');
    this.renderRemediationVisualDiagram(plan);
    this.updateRemediationStepper(1);
    this.renderRemediationStep(plan.step1);

    this.teachingOverlay.classList.add('active');
    animate(
      this.teachingCard,
      { opacity: [0.85, 1], scale: [0.92, 1], y: [18, 0] },
      { type: 'spring', stiffness: 400, damping: 26 },
    );
  }

  private renderRemediationVisualDiagram(plan: RemediationPlan): void {
    const el = document.getElementById('rem-visual-diagram');
    if (!el) return;
    const vd = plan.visualDiagram;
    if (!vd) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }

    el.classList.remove('hidden');
    if (vd.kind === 'add') {
      const groupA = vd.emoji.repeat(Math.min(12, vd.a));
      const groupB = vd.emoji.repeat(Math.min(12, vd.b));
      el.innerHTML = `
        <div class="vd-row vd-add">
          <div class="vd-group-box vd-part-a">
            <span class="vd-group-title">原本有 ${vd.a} ${vd.unit}</span>
            <div class="vd-emojis">${groupA}</div>
          </div>
          <span class="vd-op-badge vd-op-add">＋</span>
          <div class="vd-group-box vd-part-b">
            <span class="vd-group-title">再加多 ${vd.b} ${vd.unit}</span>
            <div class="vd-emojis">${groupB}</div>
          </div>
        </div>
        <p class="vd-caption">${vd.caption}</p>
      `;
    } else {
      const boxes: string[] = [];
      const shownGroups = Math.min(vd.b, 9);
      const icons = vd.emoji.repeat(Math.min(10, vd.a));
      for (let i = 1; i <= shownGroups; i++) {
        boxes.push(`
          <div class="vd-group-box vd-mul-box">
            <span class="vd-group-title">第 ${i} ${vd.container}（${vd.a}${vd.unit}）</span>
            <div class="vd-emojis">${icons}</div>
          </div>
        `);
      }
      el.innerHTML = `
        <div class="vd-row vd-mul">${boxes.join('')}</div>
        <p class="vd-caption">${vd.caption}</p>
      `;
    }
  }

  public hideTeachingPopup(): void {
    this.currentRemediation = null;
    this.remediationStage = 0;
    this.teachingOverlay.classList.remove('active');
  }

  private updateRemediationStepper(stage: 1 | 2 | 3): void {
    const pills = [this.remStep1Pill, this.remStep2Pill, this.remStep3Pill];
    pills.forEach((pill, idx) => {
      const num = idx + 1;
      pill.classList.toggle('active', num === stage);
      pill.classList.toggle('done', num < stage);
    });
  }

  private renderRemediationStep(step: RemediationStep): void {
    this.remBadge.textContent = step.badge;
    this.remPrompt.textContent = step.prompt;
    this.remHint.textContent = '按選項（或鍵盤 1 / 2 / 3）作答，唔使急！';
    this.remHint.className = 'rem-hint';

    this.remOptions.innerHTML = '';
    step.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rem-option-btn';
      btn.dataset.correct = opt.isCorrect ? 'true' : 'false';
      btn.innerHTML = `<span class="rem-key">${idx + 1}</span><span>${opt.label}</span>`;
      btn.addEventListener('click', () => this.handleRemediationChoice(btn, opt.isCorrect));
      this.remOptions.appendChild(btn);
    });
  }

  private handleRemediationChoice(btn: HTMLButtonElement, isCorrect: boolean): void {
    if (!this.currentRemediation || (this.remediationStage !== 1 && this.remediationStage !== 2)) {
      return;
    }

    this.callbacks.onRemediationAnswer(isCorrect);

    if (!isCorrect) {
      btn.classList.add('wrong');
      this.remHint.textContent = '差少少咋！再諗一諗，揀另一個答案試下！';
      this.remHint.className = 'rem-hint hint-warn';
      animate(btn, { x: [0, -8, 8, -5, 0] }, { duration: 0.32 });
      return;
    }

    // Correct choice selected!
    btn.classList.add('correct');
    this.remOptions.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
    this.remHint.textContent = '答啱啦！好叻！';
    this.remHint.className = 'rem-hint hint-good';

    const plan = this.currentRemediation;
    const currentStage = this.remediationStage;

    window.setTimeout(() => {
      if (this.currentRemediation !== plan) return;
      if (currentStage === 1) {
        this.remediationStage = 2;
        this.updateRemediationStepper(2);
        this.renderRemediationStep(plan.step2);
        animate(this.remQuizPanel, { opacity: [0.6, 1], x: [18, 0] }, { duration: 0.24 });
      } else {
        this.remediationStage = 3;
        this.updateRemediationStepper(3);
        this.remQuizPanel.classList.add('hidden');
        this.remExplainPanel.classList.remove('hidden');
        this.teachingEquation.textContent = plan.equation;
        this.teachingExplanation.textContent = plan.textExplanation;
        animate(this.remExplainPanel, { opacity: [0.6, 1], scale: [0.95, 1] }, { type: 'spring', stiffness: 380, damping: 26 });
      }
    }, 320);
  }

  public showRelayHandoff(studentIndex: number, accuracy: number): void {
    this.relayTitle.textContent = `第 ${studentIndex} 位同學完成接力啦！`;
    this.relaySummary.textContent = `目前全班累積準確率 ${accuracy}%！請第 ${studentIndex + 1} 位同學站入安全綠圈，準備 3 秒自動身高校準！`;
    this.relayOverlay.classList.add('active');
  }

  public hideRelayHandoff(): void {
    this.relayOverlay.classList.remove('active');
  }

  public renderProgressionState(progression: ProgressionManager): void {
    const wallet = progression.getWallet();
    const goldCount = progression.getGoldStickerTotal();
    this.menuWallet.textContent = String(wallet);
    this.menuStickers.textContent = `${goldCount} / 81`;
    this.shopWallet.textContent = String(wallet);
    this.albumProgressText.textContent = `${goldCount} / 81 金貼紙`;

    const unlockedAll = progression.isTeacherUnlockAll();
    this.btnTeacherUnlock.classList.toggle('unlocked-all', unlockedAll);
    const unlockSpan = this.btnTeacherUnlock.querySelector('span');
    if (unlockSpan) {
      unlockSpan.textContent = unlockedAll ? '已開啟全解鎖' : '教師體驗全解鎖';
    }

    // #5 Render 4-World Selector
    const selectedWorld = progression.getSelectedWorld();
    this.worldSelector.innerHTML = '';
    for (const w of WORLDS) {
      const unlocked = progression.isWorldUnlocked(w.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `seg-btn${selectedWorld === w.id ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      btn.dataset.world = w.id;
      btn.disabled = !unlocked;
      btn.innerHTML = `<strong>${w.icon} ${w.name}</strong><small>${unlocked ? (selectedWorld === w.id ? '使用中' : '已解鎖') : `🔒 需答對 ${w.unlockCorrect} 題`}</small>`;
      btn.addEventListener('click', () => {
        if (unlocked) this.callbacks.onSelectWorld(w.id);
      });
      this.worldSelector.appendChild(btn);
    }

    // #8 Render Daily 3 Quests Strip
    const quests = progression.getDailyQuests();
    this.dailyQuestsList.innerHTML = '';
    for (const q of quests) {
      const pill = document.createElement('div');
      pill.className = `quest-pill${q.claimed ? ' done' : ''}`;
      pill.innerHTML = `
        <span class="quest-title">${q.title}</span>
        <span class="quest-meta">
          <span>${q.progress} / ${q.target}</span>
          <span>${q.claimed ? '✓ 已完成' : `+${q.rewardCoins} 🪙`}</span>
        </span>
      `;
      this.dailyQuestsList.appendChild(pill);
    }

    // #1 Render Shop Sections
    const equipped = progression.getEquipped();
    const groups: Array<{ slot: 'flame' | 'gear' | 'shoe'; title: string }> = [
      { slot: 'flame', title: '🔥 火焰髮色與氣場' },
      { slot: 'gear', title: '👑 3D 頭飾與披風' },
      { slot: 'shoe', title: '👟 炫彩跑鞋' },
    ];
    this.shopSections.innerHTML = '';
    for (const grp of groups) {
      const wrap = document.createElement('div');
      const heading = document.createElement('h3');
      heading.className = 'shop-category-title';
      heading.textContent = grp.title;
      const grid = document.createElement('div');
      grid.className = 'shop-grid';

      for (const item of SHOP_ITEMS.filter((i) => i.slot === grp.slot)) {
        const isUnlocked = progression.isItemUnlocked(item.id);
        const isEquipped =
          (item.slot === 'flame' && equipped.flame === item.value) ||
          (item.slot === 'gear' && equipped.gear === item.value) ||
          (item.slot === 'shoe' && equipped.shoe === item.value);

        const card = document.createElement('div');
        card.className = `shop-item-card${isEquipped ? ' equipped' : ''}`;
        card.innerHTML = `
          <div class="shop-icon">${item.icon}</div>
          <div class="shop-name">${item.name}</div>
          <div class="shop-desc">${item.desc}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.shopItem = item.id;
        if (isEquipped) {
          btn.className = 'shop-action-btn state-equipped';
          btn.textContent = '✓ 裝備中';
        } else if (isUnlocked) {
          btn.className = 'shop-action-btn state-equip';
          btn.textContent = '試穿裝備';
        } else {
          btn.className = 'shop-action-btn state-buy';
          btn.textContent = `🪙 ${item.price} 購買`;
          btn.disabled = wallet < item.price;
        }
        btn.addEventListener('click', () => this.callbacks.onBuyOrEquipItem(item.id));
        card.appendChild(btn);
        grid.appendChild(card);
      }

      wrap.appendChild(heading);
      wrap.appendChild(grid);
      this.shopSections.appendChild(wrap);
    }

    // #2 Render 81-Cell Multiplication Sticker Album (1x1..9x9)
    this.albumGrid.innerHTML = '';
    for (let a = 1; a <= 9; a++) {
      for (let b = 1; b <= 9; b++) {
        const cnt = progression.getMasteryCount(a, b);
        const cell = document.createElement('div');
        const tierClass = cnt >= 3 ? 'gold' : cnt > 0 ? 'silver' : '';
        cell.className = `album-cell${tierClass ? ' ' + tierClass : ''}`;
        cell.innerHTML = `
          <strong>${cnt >= 3 ? '★ ' : ''}${a}×${b}</strong>
          <small>${cnt >= 3 ? `=${a * b}` : `${cnt}/3`}</small>
        `;
        this.albumGrid.appendChild(cell);
      }
    }
  }

  public openShopModal(progression: ProgressionManager): void {
    this.renderProgressionState(progression);
    this.shopOverlay.classList.add('active');
    const card = this.shopOverlay.querySelector('.modal-card') as HTMLElement | null;
    if (card) {
      animate(card, { opacity: [0.85, 1], scale: [0.94, 1], y: [14, 0] }, { type: 'spring', stiffness: 400, damping: 26 });
    }
  }

  public closeShopModal(): void {
    this.shopOverlay.classList.remove('active');
  }

  public openAlbumModal(progression: ProgressionManager): void {
    this.renderProgressionState(progression);
    this.albumOverlay.classList.add('active');
    const card = this.albumOverlay.querySelector('.modal-card') as HTMLElement | null;
    if (card) {
      animate(card, { opacity: [0.85, 1], scale: [0.94, 1], y: [14, 0] }, { type: 'spring', stiffness: 400, damping: 26 });
    }
  }

  public closeAlbumModal(): void {
    this.albumOverlay.classList.remove('active');
  }

  public showResultReport(
    state: GameState,
    accuracy: number,
    totalCorrect: number,
    totalAnswered: number,
    reviewFacts: string[],
    progSummary?: ResultProgressionSummary,
  ): void {
    this.hideAllOverlays();
    this.quizBanner.classList.add('hidden');
    this.bossBanner.classList.add('hidden');

    const isRaidWin = state.config.playMode === 'raid' && state.bossDefeated;
    this.byId('result-title-pill').textContent = isRaidWin
      ? '🏆 全班合力擊敗 500HP 巨型魔王！'
      : state.bossDefeated
        ? '成功擊飛懶惰數字獸 Boss！'
        : '體感數學挑戰完成！';
    this.byId('result-sub').textContent = state.bossDefeated
      ? '頭腦轉數快、體力又爆燈，你係最強數學跑手！'
      : '做得好！繼續每日跑一跑、練一練，乘法口訣一定越嚟越熟！';

    this.byId('res-math-rank').textContent = state.getMathRankTitle(accuracy, totalAnswered);
    this.byId('res-accuracy').textContent = `${accuracy}%`;
    this.byId('res-correct-ratio').textContent = `${totalCorrect} / ${totalAnswered}`;
    this.byId('res-max-streak').textContent = `${state.maxStreak}`;

    const chipsEl = this.byId('res-review-chips');
    chipsEl.innerHTML = '';
    if (reviewFacts.length === 0) {
      const okChip = document.createElement('span');
      okChip.className = 'chip-ok';
      okChip.textContent = totalAnswered > 0 ? '全部答對，超勁！' : '今局純熱身跑！';
      chipsEl.appendChild(okChip);
    } else {
      for (const fact of reviewFacts.slice(0, 6)) {
        const chip = document.createElement('span');
        chip.className = 'chip-review';
        chip.textContent = fact;
        chipsEl.appendChild(chip);
      }
    }

    this.byId('res-fitness-rank').textContent = state.getFitnessRankTitle();
    this.byId('res-steps').textContent = String(state.exercise.steps);
    this.byId('res-jumps').textContent = String(state.exercise.jumps);
    this.byId('res-squats').textContent = String(state.exercise.squats);
    this.byId('res-monsters').textContent = String(state.monstersDefeated);
    this.byId('res-coins').textContent = String(state.coins);
    this.byId('res-score').textContent = String(state.score);
    this.byId('res-distance').textContent = `${Math.round(state.exercise.distanceMeters)}m`;

    // Progression highlights (Coins banked, New Gold Stickers, Daily Quests, New Ghost PB)
    this.resultProgressionStrip.innerHTML = '';
    if (progSummary) {
      const addBadge = (text: string, extraClass = '') => {
        const b = document.createElement('span');
        b.className = `prog-badge${extraClass ? ' ' + extraClass : ''}`;
        b.textContent = text;
        this.resultProgressionStrip.appendChild(b);
      };
      addBadge(`🪙 +${progSummary.totalCoinsAdded} 金幣存入商店錢包`);
      if (progSummary.isNewBest) {
        addBadge('👻 刷新個人最佳幽靈紀錄！', 'badge-ghost');
      }
      for (const q of progSummary.completedQuests) {
        addBadge(`🎯 完成任務：${q.title} (+${q.rewardCoins}🪙)`, 'badge-gold');
      }
      for (const fact of progSummary.newlyGoldFacts.slice(0, 3)) {
        addBadge(`⭐ 解鎖金貼紙：${fact}`, 'badge-gold');
      }
    }

    this.drawPixelSpriteOnCanvas('result-pixel-crown', 3);
    this.resultScreen.classList.add('active');
    animate(
      this.resultCard,
      { opacity: [0.85, 1], scale: [0.92, 1], y: [20, 0] },
      { type: 'spring', stiffness: 320, damping: 24 },
    );
  }

  public showCallout(message: string, variant: 'good' | 'fever' | 'info' | 'warn' = 'info'): void {
    if (this.calloutTimeout !== null) {
      window.clearTimeout(this.calloutTimeout);
    }
    this.hudCallout.textContent = message;
    this.hudCallout.className = `hud-callout callout-${variant}`;
    animate(
      this.hudCallout,
      { opacity: [0, 1], y: [-12, 0], scale: [0.9, 1] },
      { type: 'spring', stiffness: 400, damping: 24 },
    );
    this.calloutTimeout = window.setTimeout(() => {
      this.hudCallout.classList.add('hidden');
      this.calloutTimeout = null;
    }, 2100);
  }

  public updateHudFrame(
    state: GameState,
    activeQuestion: MathQuestion | null,
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    playerLeadOverGhostMeters: number | null = null,
  ): void {
    const isTurnMode = state.config.playMode === 'relay' || state.config.playMode === 'raid';
    const displayTime = isTurnMode
      ? Math.ceil(state.relayTimeRemainingSec)
      : Math.ceil(state.timeRemainingSec);
    this.hudTimer.textContent = String(Math.max(0, displayTime));
    this.hudScore.textContent = String(state.score);
    this.hudCoins.textContent = String(state.coins);
    this.hudMonsters.textContent = String(state.monstersDefeated);

    // #10 Tiered Combo Evolution Badge (x3 Fever -> x5 Rainbow -> x8 Supernova 3x)
    const tier = state.getComboTier();
    this.hudStreakChip.classList.toggle('fever', tier === 3);
    this.hudStreakChip.classList.toggle('rainbow', tier === 5);
    this.hudStreakChip.classList.toggle('supernova', tier === 8);
    this.hudStreakText.textContent =
      tier === 8
        ? `超新星 ×${state.streak} (3×)`
        : tier === 5
          ? `彩虹共鳴 ×${state.streak}`
          : tier === 3
            ? `FEVER ×${state.streak}!`
            : `連擊 ×${state.streak}`;
    this.drawPixelSpriteOnCanvas('hud-pixel-badge', state.feverActive ? 1 : state.streak >= 2 ? 2 : 0);

    // Relay / Raid student turn chip
    if (isTurnMode) {
      this.hudRelayChip.classList.remove('hidden');
      const modeTag = state.config.playMode === 'raid' ? '合力團戰' : '接力';
      this.hudRelayText.textContent = `${modeTag} 第 ${state.relayStudentIndex} 位 · ${state.relayQuestionsThisTurn}/${state.relayMaxQuestionsPerTurn} 題`;
    } else {
      this.hudRelayChip.classList.add('hidden');
    }

    // #7 Ghost Runner Lead / Lag HUD Chip
    if (playerLeadOverGhostMeters !== null) {
      this.hudGhostChip.classList.remove('hidden');
      const rounded = Math.round(playerLeadOverGhostMeters);
      const ahead = rounded >= 0;
      this.hudGhostChip.classList.toggle('behind', !ahead);
      this.hudGhostText.textContent = ahead ? `領先 +${rounded}m` : `落後 ${rounded}m`;
    } else {
      this.hudGhostChip.classList.add('hidden');
    }

    // Minimalist Route Progress Bar (Start -> Boss Gate -> Treasure Chest)
    const routePct = Math.round(state.getRouteProgress() * 100);
    this.hudRouteFill.style.width = `${routePct}%`;
    this.hudRouteRunner.style.left = `${routePct}%`;

    // Speed gauge & Exercise telemetry
    const speedPct = Math.round(Math.max(0, Math.min(1, runIntensity)) * 100);
    this.hudSpeedFill.style.width = `${speedPct}%`;
    this.hudSpeedFill.classList.toggle('fever', state.feverActive || runIntensity > 0.74);
    this.hudSpeedText.textContent =
      tier === 8
        ? '超新星極速!'
        : state.feverActive
          ? '火焰衝刺!'
          : runIntensity > 0.84
            ? '極速愉快衝刺!'
            : runIntensity > 0.65
              ? '手腳全速衝刺'
              : runIntensity > 0.35
                ? '活力慢跑'
                : '減速緩衝';

    // #3 Ring Blast Ultimate Gauge Button
    const blastPct = Math.round(state.ringBlastCharge);
    const blastReady = state.canFireRingBlast();
    this.hudBlastFill.style.width = `${blastPct}%`;
    this.hudBlastPct.textContent = blastReady ? '按此發射!' : `${blastPct}%`;
    this.btnRingBlast.classList.toggle('ready', blastReady);

    this.hudSteps.textContent = String(state.exercise.steps);
    this.hudJumps.textContent = String(state.exercise.jumps);
    this.hudSquats.textContent = String(state.exercise.squats);

    this.arPostureLabel.textContent = POSTURE_LABELS[posture];
    this.arLaneLabel.textContent = LANE_LABELS[lane];

    // #6 Standard 3-HP Boss Banner & #9 Classroom Co-op 500-HP Raid Boss Banner
    if (state.config.playMode === 'raid' && !state.bossDefeated) {
      this.bossBanner.classList.remove('hidden');
      this.bossNameEl.textContent = '🛡️ 全班合力巨型魔王 Raid';
      this.bossHpDisplay.textContent = `${state.raidBossHp} / ${state.raidBossMaxHp} HP`;
      this.bossHintEl.textContent = '答對扣 45 血・踩怪獸扣 20 血！';
      const hpPct = Math.max(0, Math.round((state.raidBossHp / state.raidBossMaxHp) * 100));
      this.bossChargeFill.style.width = `${hpPct}%`;
    } else if (state.bossActive && !state.bossDefeated) {
      this.bossBanner.classList.remove('hidden');
      const hearts = '❤️'.repeat(state.bossHp) + '🖤'.repeat(Math.max(0, state.bossMaxHp - state.bossHp));
      this.bossNameEl.textContent = '💤 懶惰數字獸 Boss';
      this.bossHpDisplay.textContent = hearts;
      this.bossHintEl.textContent = `快跑蓄力＋答對門扣血（剩 ${state.bossHp} 血）！`;
      this.bossChargeFill.style.width = `${Math.min(100, Math.round(state.bossCharge))}%`;
    } else {
      this.bossBanner.classList.add('hidden');
    }

    // Active Math Quiz Board
    if (activeQuestion) {
      this.quizBanner.classList.remove('hidden');
      this.quizBanner.classList.toggle('word-problem', Boolean(activeQuestion.isWordProblem));
      if (this.lastQuestionId !== activeQuestion.id) {
        this.lastQuestionId = activeQuestion.id;
        this.quizKicker.textContent = activeQuestion.isWordProblem
          ? '🍩 Boss 生活應用題・分清楚用「乘」定用「加」擊破魔王！'
          : activeQuestion.isBossUltimate
            ? '🔥 Boss 能量攻防戰・答啱射出黃金環扣 Boss 血！'
            : activeQuestion.isReview
              ? '⭐ 錯題強化重溫・今次一定得！'
              : '答題衝刺帶・衝向正確光門！';
        this.quizPrompt.textContent = activeQuestion.prompt;
        activeQuestion.choices.forEach((val, idx) => {
          const valSpan = this.choiceEls[idx].querySelector('.choice-val');
          if (valSpan) valSpan.textContent = String(val);
        });
        animate(
          this.quizBanner,
          { opacity: [0.85, 1], y: [-14, 0], scale: [0.94, 1] },
          { type: 'spring', stiffness: 460, damping: 28 },
        );
      }

      // Highlight the lane the student is currently aligned with
      this.choiceEls.forEach((el, idx) => {
        el.classList.toggle('selected', idx === lane);
      });
    } else {
      this.quizBanner.classList.add('hidden');
      this.quizBanner.classList.remove('word-problem');
      this.lastQuestionId = -1;
    }
  }

  public syncQuickToggleStates(): void {
    this.btnHudQuiet.classList.toggle('active', this.config.quietMode);
    this.btnHudPrivacy.classList.toggle('active', this.config.privacyFilter);
    this.btnHudNarrow.classList.toggle('active', this.config.narrowMode);
    this.btnHudAutoJog.classList.toggle('active', this.config.autoJog);
  }

  public setConfigState(config: GameConfig): void {
    this.config = { ...config };
    this.syncQuickToggleStates();
  }

  public setQualityLabel(quality: GraphicsQuality): void {
    this.btnHudQuality.classList.remove('q-high', 'q-balanced', 'q-school');
    if (quality === 'high') {
      this.btnHudQuality.classList.add('q-high');
      this.btnHudQuality.textContent = '⚡ 高畫質';
    } else if (quality === 'balanced') {
      this.btnHudQuality.classList.add('q-balanced');
      this.btnHudQuality.textContent = '⚖️ 平衡';
    } else {
      this.btnHudQuality.classList.add('q-school');
      this.btnHudQuality.textContent = '🏫 課室電腦';
    }
  }

  public togglePerfBadge(force?: boolean): boolean {
    const currentlyVisible = !this.perfDebugBadge.classList.contains('hidden');
    const nextVisible = force !== undefined ? force : !currentlyVisible;
    this.perfDebugBadge.classList.toggle('hidden', !nextVisible);
    return nextVisible;
  }

  public isPerfBadgeVisible(): boolean {
    return !this.perfDebugBadge.classList.contains('hidden');
  }

  public updatePerfBadge(fps: number, calls: number, triangles: number, quality: GraphicsQuality): void {
    const qShort = quality === 'high' ? 'HIGH' : quality === 'balanced' ? 'BAL' : 'SCHOOL';
    const kTris = (triangles / 1000).toFixed(1);
    this.perfDebugBadge.textContent = `${Math.round(fps)} FPS · ${calls} Calls · ${kTris}k Tris · ${qShort}`;
  }

  public getTouchButtons() {
    return {
      left: document.getElementById('touch-left'),
      right: document.getElementById('touch-right'),
      jump: document.getElementById('touch-jump'),
      squat: document.getElementById('touch-squat'),
      run: document.getElementById('touch-run'),
      leftPunch: document.getElementById('touch-left-punch'),
      rightPunch: document.getElementById('touch-right-punch'),
    };
  }

  private drawPixelSpriteOnCanvas(canvasId: string, spriteIndex: 0 | 1 | 2 | 3): void {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
    if (!canvas || !this.pixelBadgeImg) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      this.pixelBadgeImg,
      spriteIndex * 16,
      0,
      16,
      16,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  }

  private bindMenuInteractions(): void {
    const bindGroup = (containerId: string, attr: string, onPick: (val: string) => void) => {
      const container = this.byId(containerId);
      container.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement).closest('button[data-' + attr + ']') as HTMLButtonElement | null;
        if (!btn) return;
        const val = btn.dataset[attr];
        if (!val) return;
        container.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        onPick(val);
        this.callbacks.onConfigChange({ ...this.config });
      });
    };

    bindGroup('tier-selector', 'tier', (v) => {
      this.config.tier = v as DifficultyTier;
    });
    bindGroup('qmode-selector', 'qmode', (v) => {
      this.config.questionMode = v as QuestionMode;
    });
    bindGroup('gmode-selector', 'gmode', (v) => {
      this.config.playMode = v as PlayMode;
    });
    bindGroup('ctrl-selector', 'ctrl', (v) => {
      this.config.controlMode = v as ControlMode;
    });

    const bindCheckbox = (id: string, onToggle: (checked: boolean) => void) => {
      const cb = this.byId(id) as HTMLInputElement;
      cb.addEventListener('change', () => {
        onToggle(cb.checked);
        this.callbacks.onConfigChange({ ...this.config });
      });
    };

    bindCheckbox('toggle-word-problem-boss', (v) => {
      this.config.wordProblemBoss = v;
    });
    bindCheckbox('toggle-narrow-mode', (v) => {
      this.config.narrowMode = v;
    });
    bindCheckbox('toggle-quiet-mode', (v) => {
      this.config.quietMode = v;
    });
    bindCheckbox('toggle-privacy-filter', (v) => {
      this.config.privacyFilter = v;
    });
    bindCheckbox('toggle-auto-jog', (v) => {
      this.config.autoJog = v;
    });

    this.byId('btn-start-camera').addEventListener('click', () => {
      this.callbacks.onStartGame(this.config.controlMode);
    });

    this.byId('btn-start-fallback').addEventListener('click', () => {
      this.config.controlMode = 'fallback';
      this.callbacks.onConfigChange({ ...this.config });
      this.callbacks.onStartGame('fallback');
    });

    // Shop & Album Modal buttons
    this.byId('btn-close-shop').addEventListener('click', () => this.closeShopModal());
    this.byId('btn-close-album').addEventListener('click', () => this.closeAlbumModal());
    this.btnTeacherUnlock.addEventListener('click', () => this.callbacks.onToggleTeacherUnlockAll());
  }

  public bindModalOpeners(onOpenShop: () => void, onOpenAlbum: () => void): void {
    this.byId('btn-open-shop').addEventListener('click', onOpenShop);
    this.byId('btn-open-album').addEventListener('click', onOpenAlbum);
  }

  private bindHudInteractions(): void {
    this.btnConfirmCalib.addEventListener('click', () => {
      if (!this.btnConfirmCalib.disabled) {
        this.callbacks.onConfirmCalibration();
      }
    });
    this.btnRecalib.addEventListener('click', () => this.callbacks.onRecalibrate());
    this.btnSkipCalib.addEventListener('click', () => this.callbacks.onSkipCalibration());
    this.byId('btn-calib-back').addEventListener('click', () => this.callbacks.onBackToMenu());
    this.byId('btn-safety-resume').addEventListener('click', () => this.callbacks.onSafetyFallbackResume());
    this.byId('btn-relay-next').addEventListener('click', () => this.callbacks.onRelayNextStudent());
    this.byId('btn-teaching-continue').addEventListener('click', () => {
      this.hideTeachingPopup();
      this.callbacks.onRemediationComplete();
    });
    this.byId('btn-play-again').addEventListener('click', () => this.callbacks.onPlayAgain());
    this.byId('btn-back-menu').addEventListener('click', () => this.callbacks.onBackToMenu());
    this.byId('btn-hud-menu').addEventListener('click', () => this.callbacks.onBackToMenu());
    this.btnRingBlast.addEventListener('click', () => this.callbacks.onFireRingBlast());

    // Keyboard accessibility for Calibration Confirm (Enter) & Wrong-Answer Remediation (1/2/3, Enter/Space)
    window.addEventListener('keydown', (e) => {
      if (
        this.calibScreen.classList.contains('active') &&
        !this.calibSetupPanel.classList.contains('hidden') &&
        e.key === 'Enter' &&
        !this.btnConfirmCalib.disabled
      ) {
        e.preventDefault();
        this.callbacks.onConfirmCalibration();
        return;
      }
      if (!this.teachingOverlay.classList.contains('active')) return;
      if (this.remediationStage === 1 || this.remediationStage === 2) {
        const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
        if (idx >= 0) {
          const btn = this.remOptions.querySelectorAll('button')[idx] as HTMLButtonElement | undefined;
          if (btn && !btn.disabled) btn.click();
        }
      } else if (this.remediationStage === 3 && (e.key === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.hideTeachingPopup();
        this.callbacks.onRemediationComplete();
      }
    });

    this.btnHudQuality.addEventListener('click', () => {
      const next = this.callbacks.onCycleQuality();
      this.setQualityLabel(next);
    });

    this.btnHudQuiet.addEventListener('click', () => {
      this.callbacks.onToggleQuiet();
    });

    this.btnHudPrivacy.addEventListener('click', () => {
      this.callbacks.onTogglePrivacy();
    });

    this.btnHudNarrow.addEventListener('click', () => {
      this.callbacks.onToggleNarrow();
    });

    this.btnHudAutoJog.addEventListener('click', () => {
      this.callbacks.onToggleAutoJog();
    });

    this.btnHudMute.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.btnHudMute.classList.toggle('muted', muted);
      this.btnHudMute.innerHTML = `<i data-lucide="${muted ? 'volume-x' : 'volume-2'}"></i>`;
      createIcons({ icons: USED_ICONS });
    });
  }

  private hideAllOverlays(): void {
    this.preloaderScreen.classList.remove('active');
    this.menuScreen.classList.remove('active');
    this.calibScreen.classList.remove('active');
    this.safetyOverlay.classList.remove('active');
    this.teachingOverlay.classList.remove('active');
    this.relayOverlay.classList.remove('active');
    this.resultScreen.classList.remove('active');
    this.shopOverlay.classList.remove('active');
    this.albumOverlay.classList.remove('active');
  }

  private byId(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM element: #${id}`);
    return el;
  }
}
