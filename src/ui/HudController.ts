import {
  Activity,
  ArrowDown,
  ArrowDownCircle,
  ArrowUp,
  ArrowUpCircle,
  Brain,
  Calculator,
  Camera,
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
  Megaphone,
  Minimize2,
  MoveHorizontal,
  Play,
  RotateCcw,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
  createIcons,
} from 'lucide';
import { animate } from 'motion';

const USED_ICONS = {
  Activity,
  ArrowDown,
  ArrowDownCircle,
  ArrowUp,
  ArrowUpCircle,
  Brain,
  Calculator,
  Camera,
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
  Megaphone,
  Minimize2,
  MoveHorizontal,
  Play,
  RotateCcw,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
};
import type { LaneIndex, PostureState } from '../controllers/PoseController';
import type { DifficultyTier, MathQuestion, QuestionMode, RemediationPlan, RemediationStep } from '../logic/MathQuizManager';
import type { ControlMode, GameConfig, GameState, PlayMode } from '../logic/GameState';

export interface HudCallbacks {
  onConfigChange: (config: GameConfig) => void;
  onStartGame: (controlMode: ControlMode) => void;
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

  // Preloader elements
  private readonly preloaderFill = this.byId('preloader-fill');
  private readonly preloaderStatus = this.byId('preloader-status');
  private readonly preloaderPercent = this.byId('preloader-percent');
  private readonly preloaderBarWrap = this.byId('preloader-bar-wrap');

  // Calibration elements
  private readonly calibCountdown = this.byId('calib-countdown');
  private readonly calibStatusText = this.byId('calib-status-text');
  private readonly calibTitle = this.byId('calib-title');

  // HUD elements
  private readonly hudTimer = this.byId('hud-timer');
  private readonly hudScore = this.byId('hud-score');
  private readonly hudCoins = this.byId('hud-coins');
  private readonly hudMonsters = this.byId('hud-monsters');
  private readonly hudStreakChip = this.byId('hud-streak-chip');
  private readonly hudStreakText = this.byId('hud-streak-text');
  private readonly hudRelayChip = this.byId('hud-relay-chip');
  private readonly hudRelayText = this.byId('hud-relay-text');
  private readonly hudRouteFill = this.byId('hud-route-fill');
  private readonly hudRouteRunner = this.byId('hud-route-runner');
  private readonly hudSpeedFill = this.byId('hud-speed-fill');
  private readonly hudSpeedText = this.byId('hud-speed-text');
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
  private readonly bossChargeFill = this.byId('boss-charge-fill');
  private readonly hudCallout = this.byId('hud-callout');

  private readonly arStatusDot = this.byId('ar-status-dot');
  private readonly arModeLabel = this.byId('ar-mode-label');
  private readonly arPostureLabel = this.byId('ar-posture-label');
  private readonly arLaneLabel = this.byId('ar-lane-label');

  private readonly btnHudQuiet = this.byId('btn-hud-quiet');
  private readonly btnHudPrivacy = this.byId('btn-hud-privacy');
  private readonly btnHudNarrow = this.byId('btn-hud-narrow');
  private readonly btnHudAutoJog = this.byId('btn-hud-autojog');
  private readonly btnHudMute = this.byId('btn-hud-mute');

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

  public showCalibration(studentLabel?: string): void {
    this.hideAllOverlays();
    this.gameHud.classList.add('visible');
    this.gameHud.setAttribute('aria-hidden', 'false');
    this.calibScreen.classList.add('active');
    this.calibTitle.textContent = studentLabel
      ? `${studentLabel} 請企定定面向鏡頭！`
      : '請企定定面向鏡頭！';
    this.calibCountdown.textContent = '3';
  }

  public updateCalibration(remainingSec: number, statusText: string): void {
    const displayNum = Math.max(1, Math.ceil(remainingSec));
    if (this.calibCountdown.textContent !== String(displayNum)) {
      this.calibCountdown.textContent = String(displayNum);
      animate(this.calibCountdown, { scale: [1.35, 1] }, { type: 'spring', stiffness: 420, damping: 20 });
    }
    this.calibStatusText.textContent = statusText;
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
    this.updateRemediationStepper(1);
    this.renderRemediationStep(plan.step1);

    this.teachingOverlay.classList.add('active');
    animate(
      this.teachingCard,
      { opacity: [0.85, 1], scale: [0.92, 1], y: [18, 0] },
      { type: 'spring', stiffness: 400, damping: 26 },
    );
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

  public showResultReport(
    state: GameState,
    accuracy: number,
    totalCorrect: number,
    totalAnswered: number,
    reviewFacts: string[],
  ): void {
    this.hideAllOverlays();
    this.quizBanner.classList.add('hidden');
    this.bossBanner.classList.add('hidden');

    this.byId('result-title-pill').textContent = state.bossDefeated
      ? '成功擊飛懶惰數字獸 Boss！'
      : '體感數學挑戰完成！';
    this.byId('result-sub').textContent = state.bossDefeated
      ? '頭腦轉數快、體力又爆燈，你係陽光峽谷最強數學跑手！'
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

    this.drawPixelSpriteOnCanvas('result-pixel-crown', 3);
    this.resultScreen.classList.add('active');
    animate(
      this.resultCard,
      { opacity: [0, 1], scale: [0.9, 1], y: [26, 0] },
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
  ): void {
    const displayTime =
      state.config.playMode === 'relay'
        ? Math.ceil(state.relayTimeRemainingSec)
        : Math.ceil(state.timeRemainingSec);
    this.hudTimer.textContent = String(Math.max(0, displayTime));
    this.hudScore.textContent = String(state.score);
    this.hudCoins.textContent = String(state.coins);
    this.hudMonsters.textContent = String(state.monstersDefeated);

    // Streak + Pixel Badge + Fever visual state
    this.hudStreakChip.classList.toggle('fever', state.feverActive);
    this.hudStreakText.textContent = state.feverActive
      ? `FEVER ×${state.streak}!`
      : `連擊 ×${state.streak}`;
    this.drawPixelSpriteOnCanvas('hud-pixel-badge', state.feverActive ? 1 : state.streak >= 2 ? 2 : 0);

    // Relay chip
    if (state.config.playMode === 'relay') {
      this.hudRelayChip.classList.remove('hidden');
      this.hudRelayText.textContent = `第 ${state.relayStudentIndex} 位同學 · ${state.relayQuestionsThisTurn}/${state.relayMaxQuestionsPerTurn} 題`;
    } else {
      this.hudRelayChip.classList.add('hidden');
    }

    // Minimalist Route Progress Bar (Start -> Boss Gate -> Treasure Chest)
    const routePct = Math.round(state.getRouteProgress() * 100);
    this.hudRouteFill.style.width = `${routePct}%`;
    this.hudRouteRunner.style.left = `${routePct}%`;

    // Speed gauge & Exercise telemetry
    const speedPct = Math.round(Math.max(0, Math.min(1, runIntensity)) * 100);
    this.hudSpeedFill.style.width = `${speedPct}%`;
    this.hudSpeedFill.classList.toggle('fever', state.feverActive || runIntensity > 0.78);
    this.hudSpeedText.textContent = state.feverActive
      ? '火焰衝刺!'
      : runIntensity > 0.75
        ? '全速衝刺'
        : runIntensity > 0.35
          ? '活力慢跑'
          : '減速緩衝';

    this.hudSteps.textContent = String(state.exercise.steps);
    this.hudJumps.textContent = String(state.exercise.jumps);
    this.hudSquats.textContent = String(state.exercise.squats);

    this.arPostureLabel.textContent = POSTURE_LABELS[posture];
    this.arLaneLabel.textContent = LANE_LABELS[lane];

    // Boss Banner
    if (state.bossActive && !state.bossDefeated) {
      this.bossBanner.classList.remove('hidden');
      this.bossChargeFill.style.width = `${Math.min(100, Math.round(state.bossCharge))}%`;
    } else {
      this.bossBanner.classList.add('hidden');
    }

    // Active Math Quiz Board
    if (activeQuestion) {
      this.quizBanner.classList.remove('hidden');
      if (this.lastQuestionId !== activeQuestion.id) {
        this.lastQuestionId = activeQuestion.id;
        this.quizKicker.textContent = activeQuestion.isBossUltimate
          ? '🔥 終極 Boss 乘法門・撞破擊飛懶惰數字獸！'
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

  public getTouchButtons() {
    return {
      left: document.getElementById('touch-left'),
      right: document.getElementById('touch-right'),
      jump: document.getElementById('touch-jump'),
      squat: document.getElementById('touch-squat'),
      run: document.getElementById('touch-run'),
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

    bindCheckbox('toggle-narrow-mode', (v) => {
      this.config.narrowMode = v;
    });
    bindCheckbox('toggle-quiet-mode', (v) => {
      this.config.quietMode = v;
    });
    bindCheckbox('toggle-privacy-filter', (v) => {
      this.config.privacyFilter = v;
    });
    bindCheckbox('toggle-voice-readout', (v) => {
      this.config.voiceReadout = v;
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
  }

  private bindHudInteractions(): void {
    this.byId('btn-skip-calib').addEventListener('click', () => this.callbacks.onSkipCalibration());
    this.byId('btn-safety-resume').addEventListener('click', () => this.callbacks.onSafetyFallbackResume());
    this.byId('btn-relay-next').addEventListener('click', () => this.callbacks.onRelayNextStudent());
    this.byId('btn-teaching-continue').addEventListener('click', () => {
      this.hideTeachingPopup();
      this.callbacks.onRemediationComplete();
    });
    this.byId('btn-play-again').addEventListener('click', () => this.callbacks.onPlayAgain());
    this.byId('btn-back-menu').addEventListener('click', () => this.callbacks.onBackToMenu());
    this.byId('btn-hud-menu').addEventListener('click', () => this.callbacks.onBackToMenu());

    // Keyboard accessibility for wrong-answer remediation (1/2/3 to pick option, Enter/Space to continue)
    window.addEventListener('keydown', (e) => {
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
  }

  private byId(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM element: #${id}`);
    return el;
  }
}
