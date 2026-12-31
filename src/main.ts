import './style.css';
import * as THREE from 'three';
import { AudioManager } from './core/AudioManager';
import { Preloader } from './core/Preloader';
import { FallbackController } from './controllers/FallbackController';
import {
  DEFAULT_ARM_POSE,
  PoseController,
  type LaneIndex,
  type MotionInputSnapshot,
} from './controllers/PoseController';
import { GameState, type ControlMode } from './logic/GameState';
import { MathQuizManager, type MathQuestion } from './logic/MathQuizManager';
import { ProgressionManager, WORLDS, type GhostSample, type WorldThemeId } from './logic/ProgressionManager';
import { RingFitScene, type GraphicsQuality, type RenderStats } from './scenes/RingFitScene';
import { HudController } from './ui/HudController';

declare global {
  interface Window {
    __RING_FIT_DEBUG__?: RingFitDebugBridge;
  }
}

export interface RingFitDebugBridge {
  getState: () => {
    phase: string;
    score: number;
    coins: number;
    monstersDefeated: number;
    streak: number;
    comboTier: 0 | 3 | 5 | 8;
    feverActive: boolean;
    ringBlastCharge: number;
    lane: LaneIndex;
    bossActive: boolean;
    bossDefeated: boolean;
    bossHp: number;
    raidBossHp: number;
    wallet: number;
    goldStickers: number;
    selectedWorld: WorldThemeId;
    accuracy: number;
    reviewFacts: string[];
    activeQuestion: MathQuestion | null;
    exercise: GameState['exercise'];
    quality: GraphicsQuality;
  };
  startFallbackGame: () => void;
  confirmCalibrationNow: () => void;
  skipCountdownNow: () => void;
  setLane: (lane: LaneIndex) => void;
  triggerJump: () => void;
  triggerSquat: () => void;
  triggerLeftHandSwing: () => void;
  triggerRightHandSwing: () => void;
  pumpRun: () => void;
  spawnMonsterNow: (lane?: LaneIndex) => void;
  spawnSideMonsterNow: (side?: 'left' | 'right') => 'left' | 'right';
  spawnSpringHighJumpNow: (lane?: LaneIndex) => void;
  spawnRiskLaneNow: (lane?: LaneIndex) => void;
  fireRingBlastNow: () => void;
  spawnQuizNow: (isBossUltimate?: boolean) => MathQuestion;
  resolveCurrentGate: (answerCorrect: boolean) => void;
  triggerBossNow: () => void;
  triggerSchoolFinishNow: () => void;
  finishGameNow: () => void;
  setSafetyWarning: (active: boolean) => void;
  openShop: () => void;
  openAlbum: () => void;
  selectWorld: (worldId: WorldThemeId) => boolean;
  setQuality: (quality: GraphicsQuality) => void;
  getRenderStats: () => RenderStats;
  togglePerfHud: (force?: boolean) => boolean;
}

class RingFitMathApp {
  private readonly audio = new AudioManager();
  private readonly preloader = new Preloader();
  private readonly state = new GameState();
  private readonly quiz = new MathQuizManager();
  private readonly progression = new ProgressionManager();
  private readonly fallback = new FallbackController();

  private pose!: PoseController;
  private scene3d!: RingFitScene;
  private hud!: HudController;

  private rafId = 0;
  private lastTimestamp = performance.now();
  private perfFrameCount = 0;
  private perfLastSampleMs = performance.now();
  private currentFps = 60;
  private countdownRemainingSec = 3.0;
  private lastCountdownSecond = 3;
  private calibReadyNotified = false;
  private pendingStudentLabel: string | undefined;
  private lastLane: LaneIndex = 1;
  private lastInput: MotionInputSnapshot = {
    lane: 1,
    posture: 'stand',
    jumpTriggered: false,
    squatTriggered: false,
    leftHandSwingTriggered: false,
    rightHandSwingTriggered: false,
    stepDelta: 0,
    runIntensity: 0.5,
    armPose: { ...DEFAULT_ARM_POSE },
    safetyWarning: false,
    safetyReason: '',
    cameraActive: false,
  };
  private bossVictoryDelaySec = 0;
  private recordedGhost: GhostSample[] = [];
  private ghostSampleAccum = 0;

  public async boot(): Promise<void> {
    const videoEl = document.getElementById('webcam-video') as HTMLVideoElement;
    const arCanvas = document.getElementById('ar-skeleton-canvas') as HTMLCanvasElement;
    const calibCanvas = document.getElementById('calib-preview-canvas') as HTMLCanvasElement | null;
    const canvasContainer = document.getElementById('canvas-container') as HTMLElement;
    const lightingCanvas = document.getElementById('lighting-canvas') as HTMLCanvasElement;

    this.pose = new PoseController(videoEl, arCanvas);
    this.pose.setCalibrationPreviewCanvas(calibCanvas);

    this.hud = new HudController(this.state.config, {
      onConfigChange: (cfg) => {
        this.state.config = { ...cfg };
        this.pose.narrowMode = cfg.narrowMode;
        this.pose.quietMode = cfg.quietMode;
        this.pose.privacyFilter = cfg.privacyFilter;
        this.audio.voiceReadout = cfg.voiceReadout;
        this.fallback.autoJog = cfg.autoJog;
        this.quiz.configure(cfg.tier, cfg.questionMode, cfg.wordProblemBoss);
      },
      onStartGame: (mode) => void this.startGame(mode),
      onConfirmCalibration: () => this.confirmCalibrationAndCountdown(),
      onRecalibrate: () => this.recalibrateNow(),
      onSkipCalibration: () => this.skipCalibrationToFallback(),
      onSafetyFallbackResume: () => {
        this.pose.stopCamera();
        this.fallback.setSimulatedSafetyWarning(false);
        this.state.config.controlMode = 'fallback';
        this.state.phase = 'playing';
        this.hud.hideSafetyPause();
        this.hud.showGameplay(false);
      },
      onRelayNextStudent: () => this.beginNextRelayTurn(),
      onRemediationAnswer: (isCorrect) => {
        this.audio.play(isCorrect ? 'coin' : 'wrong');
      },
      onRemediationComplete: () => {
        this.audio.play('go');
        this.state.phase = 'playing';
        this.hud.showCallout('記實口訣啦，繼續衝刺！', 'good');
        this.checkRelayOrFinishAfterQuestion();
      },
      onPlayAgain: () => void this.startGame(this.state.config.controlMode),
      onBackToMenu: () => this.returnToMenu(),
      onToggleQuiet: () => {
        this.state.config.quietMode = !this.state.config.quietMode;
        this.pose.quietMode = this.state.config.quietMode;
        this.hud.setConfigState(this.state.config);
        this.hud.showCallout(
          this.state.config.quietMode
            ? '已開啟「低衝擊靜音模式」：舉雙手＝跳、壓雙手＝踎！'
            : '已恢復標準全身跳躍／深蹲感應',
          'info',
        );
      },
      onTogglePrivacy: () => {
        this.state.config.privacyFilter = !this.state.config.privacyFilter;
        this.pose.privacyFilter = this.state.config.privacyFilter;
        this.hud.setConfigState(this.state.config);
        this.hud.showCallout(
          this.state.config.privacyFilter ? '已開啟私隱骨架濾鏡（隱藏人臉）' : '已顯示柔和暗化鏡像畫面',
          'info',
        );
      },
      onToggleNarrow: () => {
        this.state.config.narrowMode = !this.state.config.narrowMode;
        this.pose.narrowMode = this.state.config.narrowMode;
        this.hud.setConfigState(this.state.config);
        this.hud.showCallout(
          this.state.config.narrowMode ? '已開啟「課室窄位模式」微傾身轉線！' : '已切換為標準三線移動範圍',
          'info',
        );
      },
      onToggleAutoJog: () => {
        this.state.config.autoJog = !this.state.config.autoJog;
        this.fallback.autoJog = this.state.config.autoJog;
        this.hud.setConfigState(this.state.config);
        this.hud.showCallout(
          this.state.config.autoJog ? '已開啟自動慢跑' : '已關閉自動慢跑（按 Shift/J 衝刺）',
          'info',
        );
      },
      onToggleMute: () => this.audio.toggleMute(),
      onCycleQuality: () => {
        const cur = this.scene3d.getQualityPreset();
        const next: GraphicsQuality = cur === 'high' ? 'balanced' : cur === 'balanced' ? 'school' : 'high';
        this.scene3d.setQualityPreset(next);
        const label =
          next === 'high'
            ? '⚡ 高畫質模式（完整草地波浪＋即時陰影）'
            : next === 'balanced'
              ? '⚖️ 平衡模式（中密度草地＋流暢 60FPS）'
              : '🏫 課室電腦模式（超低耗能 60FPS 優先）';
        this.hud.showCallout(label, 'info');
        return next;
      },
      onFireRingBlast: () => this.tryFireRingBlast(),
      onSelectWorld: (worldId) => {
        if (this.progression.selectWorld(worldId)) {
          this.scene3d.applyWorldTheme(worldId);
          this.audio.play('coin');
          this.hud.renderProgressionState(this.progression);
        }
      },
      onBuyOrEquipItem: (itemId) => {
        const res = this.progression.buyOrEquipItem(itemId);
        if (res.ok) {
          this.audio.play(res.status === 'bought' ? 'shop_buy' : 'coin');
          this.scene3d.player.applyCosmetics(this.progression.getEquipped());
          this.hud.renderProgressionState(this.progression);
        }
      },
      onToggleTeacherUnlockAll: () => {
        this.progression.toggleTeacherUnlockAll();
        this.audio.play('coin');
        this.hud.renderProgressionState(this.progression);
      },
    });

    this.hud.bindModalOpeners(
      () => this.hud.openShopModal(this.progression),
      () => this.hud.openAlbumModal(this.progression),
    );
    this.fallback.bindTouchButtons(this.hud.getTouchButtons());

    // Preload all resources with progress bar
    const assets = await this.preloader.loadAll(this.audio, (pct, msg) => {
      this.hud.updatePreloader(pct, msg);
    });

    this.hud.setPixelBadgeImage(assets.pixelBadgeImage);

    this.scene3d = new RingFitScene(canvasContainer, lightingCanvas, assets, {
      onCoinCollected: () => {
        this.state.addCoin(1);
        this.audio.play('coin');
      },
      onObstacleHit: (kind) => {
        this.audio.play('bump');
        this.hud.showCallout(
          kind === 'hurdle' ? '哎呀！下次記得跳起避開黃色木欄！' : '哎呀！下次記得踎低穿過藍色橫木！',
          'warn',
        );
      },
      onMonsterDefeated: (method) => {
        this.state.recordMonsterDefeat();
        this.progression.recordMonsterKO();
        this.chargeRingBlast(35);
        this.audio.play('monster_smash');
        if (this.state.config.playMode === 'raid' && !this.state.bossDefeated) {
          this.applyRaidBossDamage(20);
        }
        const msg =
          method === 'blast'
            ? '💥 黃金衝擊波轟飛小怪獸！+150 分！'
            : method === 'jump'
              ? '💥 跳高踩爆小怪獸！+150 分！'
              : '🔥 衝刺撞飛小怪獸！+150 分！';
        this.hud.showCallout(msg, 'fever');
      },
      onMonsterBumped: () => {
        this.audio.play('bump');
        this.hud.showCallout('👾 跳高踩爆佢，或者快跑衝刺撞飛小怪獸！', 'warn');
      },
      onSideMonsterDefeated: (side) => {
        this.state.recordMonsterDefeat();
        this.progression.recordMonsterKO();
        this.chargeRingBlast(35);
        this.audio.play('monster_smash');
        if (this.state.config.playMode === 'raid' && !this.state.bossDefeated) {
          this.applyRaidBossDamage(20);
        }
        this.hud.showCallout(
          side === 'left'
            ? '🫲 左手重拳轟飛左邊小怪物！+150 分！'
            : '🫱 右手重拳轟飛右邊小怪物！+150 分！',
          'fever',
        );
      },
      onSideMonsterHit: (side) => {
        this.audio.play('bump');
        this.hud.showCallout(
          side === 'left'
            ? '💥 被左邊小怪物撞到！下次揮左手（或按 Q）打飛佢！'
            : '💥 被右邊小怪物撞到！下次揮右手（或按 R）打飛佢！',
          'warn',
        );
      },
      onSideMonsterMissed: (side) => {
        this.hud.showCallout(
          side === 'left'
            ? '🫲 下次揮左手（或按 Q）打走左邊飛來嘅小怪物！'
            : '🫱 下次揮右手（或按 R）打走右邊飛來嘅小怪物！',
          'info',
        );
      },
      onSpringLaunched: () => {
        this.state.exercise.superJumps += 1;
        this.audio.play('spring');
        this.hud.showCallout('🚀 彈簧超高跳躍！去捉空中星星環！', 'good');
      },
      onSkyRingCollected: () => {
        this.state.recordSkyRingBonus();
        this.chargeRingBlast(30);
        this.audio.play('correct', 2);
        this.hud.showCallout('⭐ 高空飛躍成功！+120 分 +5 金幣！', 'fever');
      },
      onRiskLaneSpawned: (lane) => {
        const laneNames = ['左道 ▲', '中道 ●', '右道 ★'];
        this.hud.showCallout(`🌟 黃金高回報賽道出現（${laneNames[lane]}）！衝入拎爆金幣！`, 'fever');
      },
      onPreQuizClearNotice: () => {
        this.hud.showCallout('答題衝刺帶就到！前方障礙已清空，準備心算！', 'info');
      },
      onQuizGateSpawned: (question) => {
        this.audio.speakQuestion(
          question.a,
          question.b,
          question.mode,
          question.product,
          question.speechText,
        );
      },
      onRequestNextQuestion: (isBossUltimate) =>
        this.quiz.nextQuestion(isBossUltimate || this.state.config.playMode === 'raid'),
      onGateEntered: (question, chosenLane, pos) => this.handleGateResolution(question, chosenLane, pos),
      onBossDefeated: () => {
        this.state.bossDefeated = true;
        this.audio.play('boss_hit');
        this.audio.play('victory');
        const winText =
          this.state.config.playMode === 'raid'
            ? '🏆 全班合力擊飛巨型魔王！快啲掃晒金幣跑返彩雲聖若瑟小學！'
            : '🏆 擊飛懶惰數字獸！掃晒跌出嚟嘅金幣，衝返彩雲聖若瑟小學終點！';
        this.hud.showCallout(winText, 'fever');
        this.bossVictoryDelaySec = 7.5;
        this.state.phase = 'boss_victory';
      },
      onSchoolReached: () => {
        this.audio.play('victory');
        this.scene3d.player.setVictoryMode(true);
        this.hud.showCallout('🏫 成功返到彩雲聖若瑟小學！滿載而歸！', 'fever');
        this.bossVictoryDelaySec = Math.min(this.bossVictoryDelaySec, 1.15);
      },
    });

    // Apply saved 3D world theme & avatar cosmetics right away so Start Menu background matches!
    this.scene3d.applyWorldTheme(this.progression.getSelectedWorld());
    this.scene3d.player.applyCosmetics(this.progression.getEquipped());
    this.hud.renderProgressionState(this.progression);

    window.addEventListener('resize', () => this.scene3d.resize());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyF' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        const visible = this.hud.togglePerfBadge();
        if (visible) {
          const stats = this.scene3d.getRenderStats();
          this.hud.updatePerfBadge(this.currentFps, stats.calls, stats.triangles, stats.quality);
        }
      }
    });
    window.addEventListener('beforeunload', () => this.dispose());

    this.exposeDebugBridge();

    // Brief celebratory transition from Preloader to Start Menu
    window.setTimeout(() => {
      this.state.phase = 'menu';
      this.hud.showMenu();
    }, 220);

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((now) => this.loop(now));
  }

  private chargeRingBlast(amount: number): void {
    const becameReady = this.state.addRingBlastCharge(amount);
    if (becameReady) {
      this.audio.play('fever');
      this.hud.showCallout('⚡ 黃金衝擊波儲滿 100%！雙手高舉 V 字 / 按 E 鍵橫掃全場！', 'fever');
    }
  }

  private tryFireRingBlast(): void {
    if (this.state.phase !== 'playing') return;
    if (!this.state.canFireRingBlast()) {
      this.hud.showCallout(`黃金衝擊波儲氣中（${Math.round(this.state.ringBlastCharge)}%），答啱題或踩怪獸儲氣！`, 'info');
      return;
    }
    this.state.consumeRingBlast();
    this.audio.play('ring_blast');
    this.scene3d.fireRingBlast();
    if (this.state.config.playMode === 'raid' && !this.state.bossDefeated) {
      this.applyRaidBossDamage(30);
    }
    this.hud.showCallout('💥 黃金衝擊波發射！橫掃三線障礙同怪獸！', 'fever');
  }

  private applyRaidBossDamage(amount: number): void {
    const rem = this.state.damageRaidBoss(amount);
    this.scene3d.triggerBossHitProjectile(rem > 0 ? 2 : 0);
  }

  private formatModeSummary(): string {
    const tierNames: Record<string, string> = {
      basic: '基礎 (2,5,10)',
      intermediate: '進階 (3,4,6)',
      advanced: '高手 (7,8,9)',
      all: '全範圍 (1–9)',
    };
    const playNames: Record<string, string> = {
      standard: '單人 90 秒',
      relay: '課堂接力',
      raid: '全班打魔王',
    };
    const world = WORLDS.find((w) => w.id === this.progression.getSelectedWorld()) ?? WORLDS[0];
    return `${tierNames[this.state.config.tier] ?? '基礎'} · ${playNames[this.state.config.playMode] ?? '單人'} · ${world.icon} ${world.name}`;
  }

  private enterCalibrationSetupScreen(studentLabel?: string, fallbackNotice?: string): void {
    this.pendingStudentLabel = studentLabel;
    this.calibReadyNotified = false;
    this.pose.beginCalibration();
    this.state.phase = 'calibrating';
    this.hud.showCalibrationSetup({
      modeSummary: this.formatModeSummary(),
      cameraActive: this.pose.isCameraActive(),
      studentLabel,
      fallbackNotice,
    });
    const firstReadout = this.pose.updateCalibration(0.016);
    this.hud.updateCalibrationSetup(firstReadout);
    if (firstReadout.readyToConfirm) {
      this.calibReadyNotified = true;
    }
  }

  private recalibrateNow(): void {
    this.audio.play('tick');
    this.calibReadyNotified = false;
    this.pose.beginCalibration();
    const res = this.pose.updateCalibration(0.016);
    this.hud.updateCalibrationSetup(res);
  }

  private confirmCalibrationAndCountdown(): void {
    if (this.state.phase !== 'calibrating') return;
    this.audio.unlock();
    this.pose.confirmCalibration();
    this.countdownRemainingSec = 3.0;
    this.lastCountdownSecond = 3;
    this.state.phase = 'countdown';
    this.hud.showStartCountdown(3, this.pendingStudentLabel);
    this.audio.play('tick');
  }

  private launchGameplayNow(): void {
    this.state.phase = 'playing';
    this.hud.showGameplay(this.pose.isCameraActive());
    const callout = this.pendingStudentLabel
      ? `${this.pendingStudentLabel} 起跑！原地衝刺＋撞破正確乘法光門！`
      : this.state.config.playMode === 'raid'
        ? '🛡️ 全班打魔王開始！答啱題同踩怪獸一齊扣爆 500HP！'
        : '出發！雙手雙腳快擺衝刺＋撞破正確乘法光門！';
    this.hud.showCallout(callout, 'good');
    this.pendingStudentLabel = undefined;
    this.audio.play('go');
  }

  private async startGame(controlMode: ControlMode): Promise<void> {
    this.audio.unlock();
    this.audio.stopSpeech();
    this.state.config.controlMode = controlMode;
    this.pose.narrowMode = this.state.config.narrowMode;
    this.pose.quietMode = this.state.config.quietMode;
    this.pose.privacyFilter = this.state.config.privacyFilter;
    this.audio.voiceReadout = this.state.config.voiceReadout;
    this.fallback.autoJog = this.state.config.autoJog;
    this.quiz.configure(
      this.state.config.tier,
      this.state.config.questionMode,
      this.state.config.wordProblemBoss,
    );
    this.quiz.resetSession();
    this.progression.startRunTracking();
    this.state.resetForNewGame();
    this.fallback.reset();
    this.scene3d.resetForNewRun();
    this.scene3d.applyWorldTheme(this.progression.getSelectedWorld());
    this.scene3d.player.applyCosmetics(this.progression.getEquipped());
    this.lastLane = 1;
    this.bossVictoryDelaySec = 0;
    this.recordedGhost = [{ t: 0, dist: 0, lane: 1 }];
    this.ghostSampleAccum = 0;

    if (this.state.config.playMode === 'raid') {
      this.scene3d.activateBossEncounter();
    }

    if (controlMode === 'camera') {
      const camRes = await this.pose.startCamera();
      if (camRes.ok) {
        this.enterCalibrationSetupScreen();
        return;
      }
      // Graceful automatic fallback to simulated calibration confirmation screen when webcam unavailable
      this.state.config.controlMode = 'fallback';
      this.enterCalibrationSetupScreen(
        undefined,
        '未偵測到鏡頭・已切換模擬體感校準（鍵盤／觸控）',
      );
      return;
    }

    this.pose.stopCamera();
    this.enterCalibrationSetupScreen();
  }

  private skipCalibrationToFallback(): void {
    this.pose.stopCamera();
    this.state.config.controlMode = 'fallback';
    this.enterCalibrationSetupScreen(
      this.pendingStudentLabel,
      '已切換為鍵盤／觸控模式・請按確認開始 3 秒倒數',
    );
    this.audio.play('coin');
  }

  private beginNextRelayTurn(): void {
    this.state.advanceRelayStudent();
    this.hud.hideRelayHandoff();
    this.scene3d.clearUpcomingObstacles();
    this.enterCalibrationSetupScreen(`第 ${this.state.relayStudentIndex} 位同學`);
  }

  private returnToMenu(): void {
    this.pose.stopCamera();
    this.fallback.setSimulatedSafetyWarning(false);
    this.scene3d.resetForNewRun();
    this.scene3d.applyWorldTheme(this.progression.getSelectedWorld());
    this.scene3d.player.applyCosmetics(this.progression.getEquipped());
    this.hud.renderProgressionState(this.progression);
    this.state.phase = 'menu';
    this.hud.showMenu();
  }

  private handleGateResolution(question: MathQuestion, chosenLane: LaneIndex, hitPos: THREE.Vector3): void {
    const isCorrect = chosenLane === question.correctLane;
    this.quiz.recordOutcome(question, isCorrect);

    if (isCorrect) {
      const { newlyGold, factLabel } = this.progression.recordCorrectFact(question.a, question.b);
      const { triggeredFever, reachedRainbow, reachedSupernova } = this.state.recordCorrectAnswer(
        question.isBossUltimate,
      );
      this.chargeRingBlast(35);
      this.scene3d.juice.triggerCorrectGate(hitPos, this.state.streak, this.state.feverActive);
      this.audio.play('correct', this.state.streak);

      // #6 Multi-Phase 3-HP Boss hit & #9 Classroom Co-op Raid Boss damage
      if (this.state.config.playMode === 'raid' && !this.state.bossDefeated) {
        this.audio.play('boss_hit');
        this.applyRaidBossDamage(45);
      } else if (this.state.bossActive && !this.state.bossDefeated) {
        const remHp = this.state.damageBoss(1);
        this.audio.play('boss_hit');
        this.scene3d.triggerBossHitProjectile(remHp);
        if (remHp > 0) {
          this.hud.showCallout(`💥 黃金環命中 Boss！剩餘 ${remHp} 血，小心閃避反擊！`, 'fever');
          this.checkRelayOrFinishAfterQuestion();
          return;
        }
        return;
      }

      if (reachedSupernova) {
        this.audio.play('supernova');
        this.hud.showCallout('🌌 ×8 超新星覺醒！全場 3 倍積分！', 'fever');
      } else if (reachedRainbow) {
        this.audio.play('fever');
        this.hud.showCallout('🌈 ×5 彩虹共鳴！跑道石柱全員發光！', 'fever');
      } else if (triggeredFever) {
        this.audio.play('fever');
        this.hud.showCallout('🔥 FEVER 黃金火焰吸金模式啟動！', 'fever');
      } else if (newlyGold) {
        this.hud.showCallout(`⭐ 集齊金貼紙：${factLabel} = ${question.product}！`, 'fever');
      } else {
        this.hud.showCallout(`答啱啦！${question.fullEquation}（衝刺加速！）`, 'good');
      }
      this.checkRelayOrFinishAfterQuestion();
    } else {
      // Unhurried interactive 2-MC-question + concise text explanation remediation (no Game Over!)
      this.state.recordWrongAnswer();
      this.scene3d.juice.triggerWrongGate(hitPos);
      this.scene3d.player.triggerStumble();
      this.audio.play('wrong');
      this.state.phase = 'wrong_teaching';
      const plan = this.quiz.buildRemediationPlan(question);
      this.hud.showRemediationFlow(plan);
    }
  }

  private checkRelayOrFinishAfterQuestion(): void {
    if (this.state.phase === 'boss_victory' || this.state.phase === 'gameover') return;
    if (this.state.shouldTriggerRelayHandoff()) {
      this.triggerRelayHandoff();
    }
  }

  private triggerRelayHandoff(): void {
    this.audio.play('whistle');
    this.state.phase = 'relay_handoff';
    this.hud.showRelayHandoff(this.state.relayStudentIndex, this.quiz.getAccuracyPercent());
  }

  private finishGame(): void {
    this.state.phase = 'gameover';
    this.audio.play('victory');
    const progSummary = this.progression.finishRun(
      this.state.coins,
      this.state.score,
      this.recordedGhost,
    );
    this.hud.renderProgressionState(this.progression);
    this.hud.showResultReport(
      this.state,
      this.quiz.getAccuracyPercent(),
      this.quiz.totalCorrect,
      this.quiz.totalAnswered,
      this.quiz.getReviewFacts(),
      progSummary,
    );
  }

  private loop(nowMs: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimestamp) / 1000));
    this.lastTimestamp = nowMs;

    switch (this.state.phase) {
      case 'loading':
      case 'menu':
      case 'gameover':
        this.scene3d.renderAmbient(dt);
        break;

      case 'calibrating': {
        this.scene3d.renderAmbient(dt);
        const res = this.pose.updateCalibration(dt);
        this.hud.updateCalibrationSetup(res);
        if (res.readyToConfirm && !this.calibReadyNotified) {
          this.calibReadyNotified = true;
          this.audio.play('coin');
        }
        break;
      }

      case 'countdown': {
        this.scene3d.renderAmbient(dt);
        this.countdownRemainingSec = Math.max(0, this.countdownRemainingSec - dt);
        const secInt = Math.max(1, Math.ceil(this.countdownRemainingSec));
        if (secInt !== this.lastCountdownSecond && this.countdownRemainingSec > 0) {
          this.lastCountdownSecond = secInt;
          this.audio.play('tick');
        }
        this.hud.updateStartCountdown(this.countdownRemainingSec);
        if (this.countdownRemainingSec <= 0) {
          this.launchGameplayNow();
        }
        break;
      }

      case 'paused_safety': {
        const input = this.sampleActiveInput(dt, nowMs);
        this.scene3d.updateGameplay(
          dt,
          input.lane,
          'stand',
          0,
          this.state.feverActive,
          this.state.bossActive,
          this.state.bossCharge,
          false,
          this.state.streak,
        );
        if (!input.safetyWarning) {
          this.hud.hideSafetyPause();
          this.state.phase = 'playing';
          this.hud.showCallout('回到安全綠圈，繼續跑！', 'good');
        }
        break;
      }

      case 'wrong_teaching': {
        // Calmly paused while student answers the 2 guided questions and reads the explanation
        this.scene3d.updateGameplay(
          dt,
          this.lastInput.lane,
          'stand',
          0,
          false,
          this.state.bossActive,
          this.state.bossCharge,
          false,
          0,
        );
        break;
      }

      case 'relay_handoff':
        this.scene3d.renderAmbient(dt);
        break;

      case 'boss_victory': {
        const input = this.sampleActiveInput(dt, nowMs);
        this.lastInput = input;
        const victoryIntensity = Math.max(0.58, input.runIntensity);
        const { distanceDelta } = this.scene3d.updateGameplay(
          dt,
          input.lane,
          input.posture,
          victoryIntensity,
          true,
          true,
          100,
          true,
          this.state.streak,
          input.armPose,
        );
        this.state.exercise.distanceMeters += distanceDelta;
        this.hud.updateHudFrame(this.state, null, input.lane, input.posture, victoryIntensity);
        this.bossVictoryDelaySec -= dt;
        if (this.bossVictoryDelaySec <= 0) {
          this.finishGame();
        }
        break;
      }

      case 'playing': {
        const input = this.sampleActiveInput(dt, nowMs);
        this.lastInput = input;

        if (input.safetyWarning) {
          this.state.phase = 'paused_safety';
          this.hud.showSafetyPause(input.safetyReason);
          break;
        }

        if (this.fallback.consumeRingBlastRequest() || (input.ringBlastTriggered && this.state.canFireRingBlast())) {
          this.tryFireRingBlast();
        }

        // Trigger SFX, 300ms input buffering & Exercise counters
        if (input.lane !== this.lastLane) {
          this.lastLane = input.lane;
          this.audio.play('lane');
        }
        if (input.jumpTriggered) {
          this.state.exercise.jumps += 1;
          this.progression.recordExerciseMove();
          this.scene3d.player.triggerJump();
          this.scene3d.registerBufferedJump();
          this.audio.play('jump');
        }
        if (input.squatTriggered) {
          this.state.exercise.squats += 1;
          this.progression.recordExerciseMove();
          this.scene3d.registerBufferedSquat();
          this.audio.play('squat');
        }
        if (input.leftHandSwingTriggered) {
          const hit = this.scene3d.handleHandSwing('left');
          if (!hit) this.audio.play('lane');
        }
        if (input.rightHandSwingTriggered) {
          const hit = this.scene3d.handleHandSwing('right');
          if (!hit) this.audio.play('lane');
        }
        if (input.stepDelta > 0) {
          this.state.exercise.steps += input.stepDelta;
        }

        // Dynamic energetic biome-specific BGM (Canyon / Glacier / Volcano / Galaxy)
        this.audio.tickMusic(
          dt,
          true,
          this.state.feverActive,
          input.runIntensity,
          this.state.streak,
          this.progression.getSelectedWorld(),
        );

        // Timers & Boss activation
        this.state.elapsedSec += dt;
        const inStandardBossBattle =
          this.state.config.playMode === 'standard' && this.state.bossActive && !this.state.bossDefeated;
        // Hold timer at 1s during active Boss battle so player can finish defeating Boss, scoop dropped coins & reach school!
        this.state.timeRemainingSec = inStandardBossBattle
          ? Math.max(1, this.state.timeRemainingSec - dt)
          : Math.max(0, this.state.timeRemainingSec - dt);
        if (this.state.config.playMode === 'relay' || this.state.config.playMode === 'raid') {
          this.state.relayTimeRemainingSec = Math.max(0, this.state.relayTimeRemainingSec - dt);
          if (this.state.shouldTriggerRelayHandoff() && !this.scene3d.getActiveQuestion()) {
            this.triggerRelayHandoff();
            break;
          }
        } else if (
          !this.state.bossActive &&
          !this.state.bossDefeated &&
          this.state.timeRemainingSec <= 30
        ) {
          this.state.bossActive = true;
          this.state.bossCharge = 65;
          this.scene3d.activateBossEncounter();
          this.hud.showCallout('💤 3 血懶惰數字獸 Boss 擋路！快跑蓄力＋答題轟飛佢！', 'fever');
          this.audio.play('fever');
        }

        if (this.state.bossActive && !this.state.bossDefeated) {
          const chargeRate = 18 + input.runIntensity * 28;
          this.state.bossCharge = Math.min(100, this.state.bossCharge + chargeRate * dt);
        }

        const { distanceDelta } = this.scene3d.updateGameplay(
          dt,
          input.lane,
          input.posture,
          input.runIntensity,
          this.state.feverActive,
          this.state.bossActive,
          this.state.bossCharge,
          true,
          this.state.streak,
          input.armPose,
        );
        this.state.exercise.distanceMeters += distanceDelta;

        // #7 Ghost Runner Personal Best Recording & Live Racing Playback
        this.ghostSampleAccum += dt;
        if (this.ghostSampleAccum >= 0.5) {
          this.ghostSampleAccum = 0;
          this.recordedGhost.push({
            t: Number(this.state.elapsedSec.toFixed(2)),
            dist: Number(this.state.exercise.distanceMeters.toFixed(1)),
            lane: input.lane,
          });
        }
        let playerLeadMeters: number | null = null;
        if (this.progression.hasGhostTrack()) {
          const ghostSample = this.progression.sampleGhostAt(this.state.elapsedSec);
          if (ghostSample) {
            const ghostAheadDist = ghostSample.dist - this.state.exercise.distanceMeters;
            this.scene3d.updateGhostRunner(true, ghostAheadDist, ghostSample.lane);
            playerLeadMeters = -ghostAheadDist;
          }
        } else {
          this.scene3d.updateGhostRunner(false, 0, 1);
        }

        this.hud.updateHudFrame(
          this.state,
          this.scene3d.getActiveQuestion(),
          input.lane,
          input.posture,
          input.runIntensity,
          playerLeadMeters,
        );

        if (this.state.timeRemainingSec <= 0) {
          this.finishGame();
        }
        break;
      }
    }

    // Rolling FPS & Draw Calls counter (updates every 300ms when toggled visible with F key)
    this.perfFrameCount += 1;
    if (nowMs - this.perfLastSampleMs >= 300) {
      this.currentFps = (this.perfFrameCount * 1000) / Math.max(1, nowMs - this.perfLastSampleMs);
      this.perfFrameCount = 0;
      this.perfLastSampleMs = nowMs;
      if (this.hud.isPerfBadgeVisible()) {
        const stats = this.scene3d.getRenderStats();
        this.hud.updatePerfBadge(this.currentFps, stats.calls, stats.triangles, stats.quality);
      }
    }

    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  private sampleActiveInput(dt: number, nowMs: number): MotionInputSnapshot {
    if (this.state.config.controlMode === 'camera' && this.pose.isCameraActive()) {
      return this.pose.update(dt, nowMs);
    }
    const fb = this.fallback.update(dt);
    this.pose.renderSimulatedPreview(fb.lane, fb.posture, fb.runIntensity, fb.safetyWarning);
    return fb;
  }

  private exposeDebugBridge(): void {
    window.__RING_FIT_DEBUG__ = {
      getState: () => ({
        phase: this.state.phase,
        score: this.state.score,
        coins: this.state.coins,
        monstersDefeated: this.state.monstersDefeated,
        streak: this.state.streak,
        comboTier: this.state.getComboTier(),
        feverActive: this.state.feverActive,
        ringBlastCharge: this.state.ringBlastCharge,
        lane: this.lastInput.lane,
        bossActive: this.state.bossActive,
        bossDefeated: this.state.bossDefeated,
        bossHp: this.state.bossHp,
        raidBossHp: this.state.raidBossHp,
        wallet: this.progression.getWallet(),
        goldStickers: this.progression.getGoldStickerTotal(),
        selectedWorld: this.progression.getSelectedWorld(),
        accuracy: this.quiz.getAccuracyPercent(),
        reviewFacts: this.quiz.getReviewFacts(),
        activeQuestion: this.scene3d.getActiveQuestion(),
        exercise: { ...this.state.exercise },
        quality: this.scene3d.getQualityPreset(),
      }),
      startFallbackGame: () => {
        void this.startGame('fallback');
      },
      confirmCalibrationNow: () => this.confirmCalibrationAndCountdown(),
      skipCountdownNow: () => {
        if (this.state.phase === 'countdown') {
          this.countdownRemainingSec = 0;
          this.launchGameplayNow();
        }
      },
      setLane: (lane) => this.fallback.setLane(lane),
      triggerJump: () => this.fallback.triggerJump(),
      triggerSquat: () => this.fallback.triggerSquat(),
      triggerLeftHandSwing: () => this.fallback.triggerLeftHandSwing(),
      triggerRightHandSwing: () => this.fallback.triggerRightHandSwing(),
      pumpRun: () => this.fallback.pumpRun(),
      spawnMonsterNow: (lane = 1) => this.scene3d.spawnMonsterNow(lane, -16),
      spawnSideMonsterNow: (side) => this.scene3d.spawnSideMonsterNow(side, -5),
      spawnSpringHighJumpNow: (lane = 1) => this.scene3d.spawnSpringHighJumpNow(lane, -14),
      spawnRiskLaneNow: (lane = 2) => {
        this.scene3d.spawnRiskRewardLane(lane);
      },
      fireRingBlastNow: () => {
        this.state.ringBlastCharge = 100;
        this.tryFireRingBlast();
      },
      spawnQuizNow: (isBossUltimate = false) => {
        const q = this.scene3d.spawnQuizGateNow(isBossUltimate, -22);
        this.hud.updateHudFrame(
          this.state,
          q,
          this.lastInput.lane,
          this.lastInput.posture,
          this.lastInput.runIntensity,
        );
        return q;
      },
      resolveCurrentGate: (answerCorrect: boolean) => {
        const q = this.scene3d.getActiveQuestion() ?? this.scene3d.spawnQuizGateNow(false, -10);
        const chosenLane = answerCorrect
          ? q.correctLane
          : (((q.correctLane + 1) % 3) as LaneIndex);
        this.fallback.setLane(chosenLane);
        this.handleGateResolution(q, chosenLane, new THREE.Vector3(0, 1.8, 0));
      },
      triggerBossNow: () => {
        this.state.bossActive = true;
        this.state.bossCharge = 85;
        this.scene3d.activateBossEncounter();
      },
      triggerSchoolFinishNow: () => {
        this.state.bossActive = true;
        this.state.bossDefeated = true;
        this.scene3d.triggerSchoolFinishRun();
        this.bossVictoryDelaySec = 7.5;
        this.state.phase = 'boss_victory';
      },
      finishGameNow: () => this.finishGame(),
      setSafetyWarning: (active: boolean) => this.fallback.setSimulatedSafetyWarning(active),
      openShop: () => this.hud.openShopModal(this.progression),
      openAlbum: () => this.hud.openAlbumModal(this.progression),
      selectWorld: (worldId: WorldThemeId) => {
        const ok = this.progression.selectWorld(worldId);
        if (ok) {
          this.scene3d.applyWorldTheme(worldId);
          this.hud.renderProgressionState(this.progression);
        }
        return ok;
      },
      setQuality: (quality: GraphicsQuality) => {
        this.scene3d.setQualityPreset(quality);
        this.hud.setQualityLabel(quality);
      },
      getRenderStats: () => this.scene3d.getRenderStats(),
      togglePerfHud: (force?: boolean) => {
        const visible = this.hud.togglePerfBadge(force);
        if (visible) {
          const stats = this.scene3d.getRenderStats();
          this.hud.updatePerfBadge(this.currentFps, stats.calls, stats.triangles, stats.quality);
        }
        return visible;
      },
    };
  }

  private dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.pose.dispose();
    this.fallback.dispose();
    this.scene3d.dispose();
    this.audio.dispose();
  }
}

const app = new RingFitMathApp();
void app.boot();
