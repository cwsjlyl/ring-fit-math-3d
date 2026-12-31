import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export type LaneIndex = 0 | 1 | 2;
export type PostureState = 'stand' | 'jump' | 'squat';

export interface ArmPoseSnapshot {
  active: boolean;
  leftPitch: number;  // +X swings hanging arm forward & up
  leftRoll: number;   // -Z abducts left arm outward to screen-left
  leftElbow: number;  // +X bends forearm forward
  rightPitch: number;
  rightRoll: number;  // +Z abducts right arm outward to screen-right
  rightElbow: number;
}

export interface MotionInputSnapshot {
  lane: LaneIndex;
  posture: PostureState;
  jumpTriggered: boolean;
  squatTriggered: boolean;
  leftHandSwingTriggered: boolean;
  rightHandSwingTriggered: boolean;
  ringBlastTriggered?: boolean;
  stepDelta: number;
  runIntensity: number; // 0..1 linearly proportional to arm+leg swing speed
  cadenceHz?: number;
  armSwingSpeed?: number; // 0..1 live continuous arm-swing speed
  legSwingSpeed?: number; // 0..1 live leg-drive frequency ratio
  armPose: ArmPoseSnapshot;
  safetyWarning: boolean;
  safetyReason: string;
  cameraActive: boolean;
}

export interface CalibrationReadout {
  readyToConfirm: boolean;
  progressPct: number;
  hasBody: boolean;
  positionOk: boolean;
  positionMessage: string;
  heightMessage: string;
  thresholdMessage: string;
  statusText: string;
  cameraActive: boolean;
  sampleCount: number;
}

interface CalibrationBaseline {
  shoulderY: number;
  hipY: number;
  torsoLength: number;
  centerX: number;
  shoulderWidth: number;
}

const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

const LANDING_COOLDOWN_MS = 250;
const RUN_INERTIA_SECONDS = 0.65;
const CALIBRATION_SAMPLE_SEC = 1.8;
const MEDIAPIPE_INFERENCE_INTERVAL_MS = 58; // Decoupled ~17.2 FPS CV inference (60 FPS smooth lerp!)
const FREQUENCY_WINDOW_MS = 1350; // Rolling window to measure true arm+leg swing Hz
const HAND_PUNCH_COOLDOWN_MS = 340;

export const DEFAULT_ARM_POSE: ArmPoseSnapshot = {
  active: false,
  leftPitch: 0,
  leftRoll: -0.12,
  leftElbow: 0.9,
  rightPitch: 0,
  rightRoll: 0.12,
  rightElbow: 0.9,
};

/**
 * 100% Local in-browser MediaPipe Pose Landmarker controller.
 * Features:
 * - Decoupled 17 FPS MediaPipe inference at 320x240 + 60 FPS smooth interpolation (zero stutter)
 * - Interactive player position recognition & standing height auto-calibration
 * - Relative torso-ratio hysteresis for Jump & Squat + 250ms landing cooldown
 * - True Frequency-Proportional (Hz) Arm + Leg Swing Speed Engine
 * - Real-time 1:1 Arm Pose Mirroring onto the 3D runner + Left/Right Hand Monster Punch detection
 * - 3-lane mirrored horizontal tracking with Classroom Narrow Mode lean support
 */
export class PoseController {
  private videoEl: HTMLVideoElement;
  private arCanvas: HTMLCanvasElement;
  private arCtx: CanvasRenderingContext2D;
  private calibCanvas: HTMLCanvasElement | null = null;
  private calibCtx: CanvasRenderingContext2D | null = null;

  private poseLandmarker: PoseLandmarker | null = null;
  private stream: MediaStream | null = null;
  private cameraReady = false;
  private lastVideoTime = -1;
  private lastInferenceMs = 0;
  private lastArDrawMs = 0;
  private latestLandmarks: NormalizedLandmark[] | null = null;

  public narrowMode = false;
  public quietMode = false;
  public privacyFilter = true;

  // Calibration state
  private calibrating = false;
  private calibrationLocked = false;
  private calibElapsed = 0;
  private calibSamples: CalibrationBaseline[] = [];
  private baseline: CalibrationBaseline = {
    shoulderY: 0.34,
    hipY: 0.58,
    torsoLength: 0.24,
    centerX: 0.5,
    shoulderWidth: 0.2,
  };

  // Posture & hysteresis state
  private posture: PostureState = 'stand';
  private landingCooldownUntil = 0;
  private lane: LaneIndex = 1;
  private safetyWarning = false;
  private safetyReason = '';

  // Continuous proportional arm-speed + leg cadence tracking
  private runIntensity = 0;
  private cadenceHz = 0;
  private armSwingSpeed = 0;
  private legSwingSpeed = 0;
  private armVelocityEma = 0;
  private prevArmYLeft: number | null = null;
  private prevArmYRight: number | null = null;
  private lastArmMotionMs = 0;
  private lastStepTimestamp = 0;
  private prevKneeDiffSign = 0;
  private prevWristDiffSign = 0;
  private prevShoulderY = 0.34;
  private legSwingTimestamps: number[] = [];
  private armSwingTimestamps: number[] = [];
  private shoulderBounceAccum = 0;
  private pendingSteps = 0;
  private jumpTriggered = false;
  private squatTriggered = false;

  // Left/Right hand swing/punch detection, Ring Blast double-hand gesture & 1:1 mirrored arm pose
  private leftHandSwingTriggered = false;
  private rightHandSwingTriggered = false;
  private ringBlastTriggered = false;
  private lastLeftPunchMs = 0;
  private lastRightPunchMs = 0;
  private lastRingBlastMs = 0;
  private prevLeftWrist: [number, number] | null = null;
  private prevRightWrist: [number, number] | null = null;
  private targetArmPose: ArmPoseSnapshot = { ...DEFAULT_ARM_POSE };
  private smoothArmPose: ArmPoseSnapshot = { ...DEFAULT_ARM_POSE };

  // Safe zone dwell timers to avoid 1-frame flicker
  private unsafeFrames = 0;
  private safeFrames = 0;

  constructor(videoEl: HTMLVideoElement, arCanvas: HTMLCanvasElement) {
    this.videoEl = videoEl;
    this.arCanvas = arCanvas;
    const ctx = arCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize AR preview 2D context');
    }
    this.arCtx = ctx;
  }

  public setCalibrationPreviewCanvas(canvas: HTMLCanvasElement | null): void {
    this.calibCanvas = canvas;
    this.calibCtx = canvas ? canvas.getContext('2d') : null;
  }

  public isCameraActive(): boolean {
    return this.cameraReady;
  }

  public isCalibrating(): boolean {
    return this.calibrating;
  }

  public async startCamera(): Promise<{ ok: boolean; error?: string }> {
    if (this.cameraReady && this.stream) {
      return { ok: true };
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: '此瀏覽器不支援鏡頭存取，已切換為鍵盤／觸控模式。' };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();
    } catch {
      return { ok: false, error: '未取得鏡頭權限或無鏡頭裝置，已自動啟用鍵盤／觸控模式。' };
    }

    try {
      if (!this.poseLandmarker) {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm',
        );
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      this.cameraReady = true;
      return { ok: true };
    } catch {
      // Retry with CPU delegate if GPU WebGL delegate is unavailable
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm',
        );
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
        this.cameraReady = true;
        return { ok: true };
      } catch {
        this.stopCamera();
        return { ok: false, error: 'Pose 模型離線載入失敗，已自動啟用鍵盤／觸控模式。' };
      }
    }
  }

  public stopCamera(): void {
    this.cameraReady = false;
    this.latestLandmarks = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.videoEl.srcObject = null;
  }

  public beginCalibration(): void {
    this.calibrating = true;
    this.calibrationLocked = false;
    this.calibElapsed = 0;
    this.calibSamples = [];
    this.posture = 'stand';
    this.lane = 1;
    this.runIntensity = 0;
    this.cadenceHz = 0;
    this.armSwingSpeed = 0;
    this.legSwingSpeed = 0;
    this.legSwingTimestamps = [];
    this.armSwingTimestamps = [];
    this.prevWristDiffSign = 0;
    this.prevKneeDiffSign = 0;
    this.prevLeftWrist = null;
    this.prevRightWrist = null;
    this.targetArmPose = { ...DEFAULT_ARM_POSE };
    this.smoothArmPose = { ...DEFAULT_ARM_POSE };
    this.safetyWarning = false;
    this.unsafeFrames = 0;
    this.safeFrames = 0;
  }

  public confirmCalibration(): void {
    this.finalizeCalibration();
    this.calibrationLocked = true;
    this.calibrating = false;
  }

  public updateCalibration(dt: number): CalibrationReadout {
    if (!this.cameraReady) {
      // Simulated / Keyboard-Touch fallback mode: show clean preview & ready-to-confirm specs immediately
      this.calibElapsed = CALIBRATION_SAMPLE_SEC;
      this.calibrationLocked = true;
      this.renderARPreview(1, 'stand', 0.25, false, true);
      const torsoPct = Math.round(this.baseline.torsoLength * 100);
      return {
        readyToConfirm: true,
        progressPct: 100,
        hasBody: true,
        positionOk: true,
        positionMessage: '模擬體感已就緒（免鏡頭・鍵盤／觸控操控）',
        heightMessage: `標準身高基準已套用（軀幹比例 ${torsoPct}%）`,
        thresholdMessage: '跳起 +24%/+10% · 深蹲 +27%/+13% · 落地 250ms 防誤判',
        statusText: '全部準備完成！按「確認」即可進入 3 秒倒數起跑！',
        cameraActive: false,
        sampleCount: 0,
      };
    }

    this.detectCurrentFrame();
    const lm = this.latestLandmarks;
    const hasBody = Boolean(lm && lm.length >= 29);

    let positionOk = false;
    let positionMessage = '未偵測到全身，請站於鏡頭前約 1.8–2.5 米處';

    if (hasBody && lm) {
      const sample = this.extractMetrics(lm);
      if (sample) {
        const tooClose = sample.shoulderWidth > 0.42;
        const offCenter = sample.centerX < 0.24 || sample.centerX > 0.76 || sample.shoulderY < 0.08;

        if (tooClose) {
          positionMessage = '企得太近鏡頭啦！請退後一步回到安全綠圈內';
        } else if (offCenter) {
          positionMessage = '請移向鏡頭畫面正中央安全綠圈內';
        } else {
          positionOk = true;
          positionMessage = '已企穩安全綠圈中央，全身距離完美！';
          if (!this.calibrationLocked) {
            this.calibSamples.push(sample);
            this.calibElapsed = Math.min(CALIBRATION_SAMPLE_SEC, this.calibElapsed + dt);
            // Update live preview baseline smoothly so Jump/Squat guide lines lock onto the student's body
            this.applySamplesToBaseline();
            if (this.calibElapsed >= CALIBRATION_SAMPLE_SEC) {
              this.finalizeCalibration();
              this.calibrationLocked = true;
            }
          }
        }
      }
    }

    this.renderARPreview(1, 'stand', 0, !positionOk && hasBody, true);

    const progressPct = Math.min(100, Math.round((this.calibElapsed / CALIBRATION_SAMPLE_SEC) * 100));
    const torsoPct = Math.round(this.baseline.torsoLength * 100);
    const heightMessage = this.calibrationLocked
      ? `已鎖定身高基準（軀幹比例 ${torsoPct}%，採樣 ${this.calibSamples.length} 幀）`
      : positionOk
        ? `企定定自動量度中… ${progressPct}%（已採樣 ${this.calibSamples.length} 幀）`
        : '等待進入安全綠圈後開始自動量度身高…';

    const jumpLabel = this.quietMode ? '舉手跳 +34%/+14%' : '跳起 +24%/+10%';
    const squatLabel = this.quietMode ? '壓手蹲 +26%/+10%' : '深蹲 +27%/+13%';
    const thresholdMessage = `${jumpLabel} · ${squatLabel} · 落地 250ms 防誤判`;

    const statusText = this.calibrationLocked
      ? '校準完成！檢查好位置與跳蹲紅藍線後，按下方「確認」開始 3 秒倒數！'
      : positionOk
        ? '好！保持企定定唔好郁，正在記錄肩高與軀幹基準…'
        : positionMessage;

    return {
      readyToConfirm: this.calibrationLocked,
      progressPct,
      hasBody,
      positionOk,
      positionMessage,
      heightMessage,
      thresholdMessage,
      statusText,
      cameraActive: true,
      sampleCount: this.calibSamples.length,
    };
  }

  private applySamplesToBaseline(): void {
    if (this.calibSamples.length === 0) return;
    const n = this.calibSamples.length;
    const sum = this.calibSamples.reduce(
      (acc, s) => ({
        shoulderY: acc.shoulderY + s.shoulderY,
        hipY: acc.hipY + s.hipY,
        torsoLength: acc.torsoLength + s.torsoLength,
        centerX: acc.centerX + s.centerX,
        shoulderWidth: acc.shoulderWidth + s.shoulderWidth,
      }),
      { shoulderY: 0, hipY: 0, torsoLength: 0, centerX: 0, shoulderWidth: 0 },
    );
    this.baseline = {
      shoulderY: sum.shoulderY / n,
      hipY: sum.hipY / n,
      torsoLength: Math.max(0.11, sum.torsoLength / n),
      centerX: sum.centerX / n,
      shoulderWidth: Math.max(0.08, sum.shoulderWidth / n),
    };
  }

  private finalizeCalibration(): void {
    this.calibrating = false;
    this.applySamplesToBaseline();
  }

  public update(dt: number, nowMs: number): MotionInputSnapshot {
    this.jumpTriggered = false;
    this.squatTriggered = false;
    this.leftHandSwingTriggered = false;
    this.rightHandSwingTriggered = false;
    this.pendingSteps = 0;

    if (!this.cameraReady) {
      return {
        lane: this.lane,
        posture: 'stand',
        jumpTriggered: false,
        squatTriggered: false,
        leftHandSwingTriggered: false,
        rightHandSwingTriggered: false,
        stepDelta: 0,
        runIntensity: 0,
        cadenceHz: 0,
        armPose: DEFAULT_ARM_POSE,
        safetyWarning: false,
        safetyReason: '',
        cameraActive: false,
      };
    }

    // Decoupled CV inference throttled to ~17 FPS (every 58ms) so WebGL stays buttery 60 FPS!
    const ranInference = this.detectCurrentFrame(nowMs);
    const lm = this.latestLandmarks;

    if (ranInference && lm && lm.length >= 29) {
      const m = this.extractMetrics(lm);
      if (m) {
        this.evaluateSafety(m);
        if (!this.safetyWarning) {
          const inferenceDt = MEDIAPIPE_INFERENCE_INTERVAL_MS / 1000;
          this.evaluateLane(lm, m);
          this.evaluatePosture(lm, m, nowMs);
          this.evaluateRunningCadence(lm, m, inferenceDt, nowMs);
          this.evaluateArmsAndPunches(lm, inferenceDt, nowMs);
        }
      }
    }

    // 60 FPS smooth decay & arm interpolation between 17 FPS CV ticks!
    if (this.safetyWarning || !lm) {
      this.runIntensity = Math.max(0, this.runIntensity - dt / RUN_INERTIA_SECONDS);
    } else {
      const lastMotionMs = Math.max(this.lastStepTimestamp, this.lastArmMotionMs);
      const sinceLastMotion = (nowMs - lastMotionMs) / 1000;
      if (sinceLastMotion > 0.42) {
        this.runIntensity = Math.max(0, this.runIntensity - dt / (RUN_INERTIA_SECONDS * 1.15));
      }
    }

    const armLerp = 1 - Math.exp(-dt * 16);
    this.smoothArmPose.active = this.targetArmPose.active;
    this.smoothArmPose.leftPitch += (this.targetArmPose.leftPitch - this.smoothArmPose.leftPitch) * armLerp;
    this.smoothArmPose.leftRoll += (this.targetArmPose.leftRoll - this.smoothArmPose.leftRoll) * armLerp;
    this.smoothArmPose.leftElbow += (this.targetArmPose.leftElbow - this.smoothArmPose.leftElbow) * armLerp;
    this.smoothArmPose.rightPitch += (this.targetArmPose.rightPitch - this.smoothArmPose.rightPitch) * armLerp;
    this.smoothArmPose.rightRoll += (this.targetArmPose.rightRoll - this.smoothArmPose.rightRoll) * armLerp;
    this.smoothArmPose.rightElbow += (this.targetArmPose.rightElbow - this.smoothArmPose.rightElbow) * armLerp;

    // Throttle 2D PiP AR canvas redraw to ~24 FPS to save CPU canvas compositing
    if (nowMs - this.lastArDrawMs >= 42) {
      this.lastArDrawMs = nowMs;
      this.renderARPreview(this.lane, this.posture, this.runIntensity, this.safetyWarning);
    }

    const snap: MotionInputSnapshot = {
      lane: this.lane,
      posture: this.posture,
      jumpTriggered: this.jumpTriggered,
      squatTriggered: this.squatTriggered,
      leftHandSwingTriggered: this.leftHandSwingTriggered,
      rightHandSwingTriggered: this.rightHandSwingTriggered,
      ringBlastTriggered: this.ringBlastTriggered,
      stepDelta: this.pendingSteps,
      runIntensity: this.runIntensity,
      cadenceHz: this.cadenceHz,
      armSwingSpeed: this.armSwingSpeed,
      legSwingSpeed: this.legSwingSpeed,
      armPose: { ...this.smoothArmPose },
      safetyWarning: this.safetyWarning,
      safetyReason: this.safetyReason,
      cameraActive: true,
    };
    this.ringBlastTriggered = false;
    return snap;
  }

  /**
   * Renders a clean simulated stick-figure guide in the AR preview window
   * when playing in keyboard/touch fallback mode so the HUD stays informative and cohesive.
   */
  public renderSimulatedPreview(
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    safetyWarning: boolean,
  ): void {
    if (this.cameraReady) return;
    const now = performance.now();
    if (now - this.lastArDrawMs < 48) return;
    this.lastArDrawMs = now;
    this.renderARPreview(lane, posture, runIntensity, safetyWarning);
  }

  private detectCurrentFrame(nowMs = performance.now()): boolean {
    if (!this.cameraReady || !this.poseLandmarker || this.videoEl.readyState < 2) {
      return false;
    }
    if (nowMs - this.lastInferenceMs < MEDIAPIPE_INFERENCE_INTERVAL_MS) {
      return false;
    }
    const videoTime = this.videoEl.currentTime;
    if (videoTime === this.lastVideoTime) return false;
    this.lastVideoTime = videoTime;
    this.lastInferenceMs = nowMs;

    try {
      const result = this.poseLandmarker.detectForVideo(this.videoEl, nowMs);
      this.latestLandmarks = result.landmarks?.[0] ?? null;
      return true;
    } catch {
      this.latestLandmarks = null;
      return false;
    }
  }

  private extractMetrics(lm: NormalizedLandmark[]): CalibrationBaseline | null {
    const ls = lm[11];
    const rs = lm[12];
    const lh = lm[23];
    const rh = lm[24];
    if (!ls || !rs || !lh || !rh) return null;

    const shoulderY = (ls.y + rs.y) * 0.5;
    const hipY = (lh.y + rh.y) * 0.5;
    const torsoLength = Math.max(0.1, hipY - shoulderY);
    // Horizontally mirrored center X (0 = student's left on screen, 1 = right on screen)
    const rawCenterX = (ls.x + rs.x + lh.x + rh.x) * 0.25;
    const centerX = 1 - rawCenterX;
    const shoulderWidth = Math.abs(ls.x - rs.x);

    return { shoulderY, hipY, torsoLength, centerX, shoulderWidth };
  }

  private evaluateSafety(m: CalibrationBaseline): void {
    const tooClose = m.shoulderWidth > Math.max(0.42, this.baseline.shoulderWidth * 1.78);
    const outOfBounds = m.centerX < 0.1 || m.centerX > 0.9 || m.shoulderY < 0.05;

    if (tooClose || outOfBounds) {
      this.unsafeFrames += 1;
      this.safeFrames = 0;
      if (this.unsafeFrames >= 8) {
        this.safetyWarning = true;
        this.safetyReason = tooClose
          ? '你行得太近鏡頭啦！請退後一步回到安全綠圈內。'
          : '你偏離咗鏡頭畫面邊界！請返去中間安全綠圈內。';
      }
    } else {
      this.safeFrames += 1;
      this.unsafeFrames = 0;
      if (this.safeFrames >= 6) {
        this.safetyWarning = false;
        this.safetyReason = '';
      }
    }
  }

  private evaluateLane(lm: NormalizedLandmark[], m: CalibrationBaseline): void {
    const ls = lm[11];
    const rs = lm[12];
    const lh = lm[23];
    const rh = lm[24];

    const mirroredShoulderX = 1 - (ls.x + rs.x) * 0.5;
    const mirroredHipX = 1 - (lh.x + rh.x) * 0.5;
    const leanOffset = mirroredShoulderX - mirroredHipX;

    // Combine lateral step and (in narrow mode) subtle shoulder lean
    const effectiveOffset = this.narrowMode
      ? (m.centerX - this.baseline.centerX) + leanOffset * 1.45
      : m.centerX - this.baseline.centerX;

    const enterThreshold = this.narrowMode ? 0.06 : 0.13;
    const exitThreshold = this.narrowMode ? 0.035 : 0.085;

    if (this.lane === 1) {
      if (effectiveOffset < -enterThreshold) this.lane = 0;
      else if (effectiveOffset > enterThreshold) this.lane = 2;
    } else if (this.lane === 0) {
      if (effectiveOffset > -exitThreshold) this.lane = 1;
    } else if (this.lane === 2) {
      if (effectiveOffset < exitThreshold) this.lane = 1;
    }
  }

  private evaluatePosture(lm: NormalizedLandmark[], m: CalibrationBaseline, nowMs: number): void {
    const torso = this.baseline.torsoLength;
    const upRatio = (this.baseline.shoulderY - m.shoulderY) / torso;
    const downHipRatio = (m.hipY - this.baseline.hipY) / torso;
    const downShoulderRatio = (m.shoulderY - this.baseline.shoulderY) / torso;
    const squatMetric = Math.max(downHipRatio, downShoulderRatio * 0.9);

    // Low-Impact / Quiet Mode: raising both hands above head = Jump, pressing both hands low = Squat
    let handsUpMetric = 0;
    let handsLowMetric = 0;
    if (this.quietMode) {
      const lw = lm[15];
      const rw = lm[16];
      if (lw && rw) {
        const avgWristY = (lw.y + rw.y) * 0.5;
        handsUpMetric = (m.shoulderY - avgWristY) / torso;
        handsLowMetric = (avgWristY - m.hipY) / torso;
      }
    }

    const JUMP_ENTER = 0.24;
    const JUMP_EXIT = 0.10;
    const SQUAT_ENTER = 0.27;
    const SQUAT_EXIT = 0.13;
    const HANDS_UP_ENTER = 0.34;
    const HANDS_UP_EXIT = 0.14;
    const HANDS_LOW_ENTER = 0.26;
    const HANDS_LOW_EXIT = 0.10;

    const effectiveJumpEnter = upRatio > JUMP_ENTER || (this.quietMode && handsUpMetric > HANDS_UP_ENTER);
    const effectiveJumpHold = upRatio >= JUMP_EXIT || (this.quietMode && handsUpMetric >= HANDS_UP_EXIT);
    const effectiveSquatEnter =
      squatMetric > SQUAT_ENTER || (this.quietMode && handsLowMetric > HANDS_LOW_ENTER);
    const effectiveSquatHold =
      squatMetric >= SQUAT_EXIT || (this.quietMode && handsLowMetric >= HANDS_LOW_EXIT);

    if (this.posture === 'jump') {
      if (!effectiveJumpHold) {
        this.posture = 'stand';
        // 250ms landing cooldown to prevent knee-bend landing from triggering false Squat!
        this.landingCooldownUntil = nowMs + LANDING_COOLDOWN_MS;
      }
      return;
    }

    if (this.posture === 'squat') {
      if (!effectiveSquatHold) {
        this.posture = 'stand';
      }
      return;
    }

    // Currently standing: check Jump first, then Squat (respecting 250ms landing cooldown)
    if (effectiveJumpEnter) {
      this.posture = 'jump';
      this.jumpTriggered = true;
    } else if (nowMs >= this.landingCooldownUntil && effectiveSquatEnter) {
      this.posture = 'squat';
      this.squatTriggered = true;
    }
  }

  /**
   * Continuous Arm-Swing-First Proportional Speed Engine:
   * Continuously measures BOTH wrists/elbows vertical & total swing speed (torso-normalized/sec)
   * PLUS alternating swing frequency (Hz) so even when classroom desks hide the player's legs,
   * swinging both arms faster ALWAYS proportionally accelerates the 3D runner smoothly!
   */
  private evaluateRunningCadence(
    lm: NormalizedLandmark[],
    m: CalibrationBaseline,
    dt: number,
    nowMs: number,
  ): void {
    const lk = lm[25];
    const rk = lm[26];
    const lw = lm[15];
    const rw = lm[16];
    const le = lm[13];
    const re = lm[14];
    const torso = this.baseline.torsoLength;
    const safeDt = Math.max(0.03, dt);
    let legStep = false;
    let armStep = false;

    // 1. Leg swing frequency (when knees are clearly visible in frame)
    const legVisible = Boolean(lk && rk && (lk.visibility ?? 1) > 0.35 && (rk.visibility ?? 1) > 0.35);
    if (legVisible && lk && rk && this.posture === 'stand') {
      const kneeDiff = (lk.y - rk.y) / torso;
      if (Math.abs(kneeDiff) > 0.11) {
        const sign = kneeDiff > 0 ? 1 : -1;
        if (this.prevKneeDiffSign !== 0 && sign !== this.prevKneeDiffSign) {
          legStep = true;
          this.legSwingTimestamps.push(nowMs);
        }
        this.prevKneeDiffSign = sign;
      }
    }

    // 2. Continuous Arm Swing Speed (works reliably even when legs are completely hidden!)
    const leftArmY =
      lw && (lw.visibility ?? 1) > 0.25
        ? lw.y
        : le && (le.visibility ?? 1) > 0.25
          ? le.y
          : null;
    const rightArmY =
      rw && (rw.visibility ?? 1) > 0.25
        ? rw.y
        : re && (re.visibility ?? 1) > 0.25
          ? re.y
          : null;
    const armVisible = leftArmY !== null || rightArmY !== null;

    let instantArmSpeed = 0;
    let activeArmChannels = 0;
    if (leftArmY !== null) {
      if (this.prevArmYLeft !== null) {
        instantArmSpeed += Math.abs(leftArmY - this.prevArmYLeft) / (torso * safeDt);
        activeArmChannels += 1;
      }
      this.prevArmYLeft = leftArmY;
    } else {
      this.prevArmYLeft = null;
    }
    if (rightArmY !== null) {
      if (this.prevArmYRight !== null) {
        instantArmSpeed += Math.abs(rightArmY - this.prevArmYRight) / (torso * safeDt);
        activeArmChannels += 1;
      }
      this.prevArmYRight = rightArmY;
    } else {
      this.prevArmYRight = null;
    }

    const avgArmVel = activeArmChannels > 0 ? instantArmSpeed / activeArmChannels : 0;
    // Ignore tiny resting jitter (< 0.18 torso/s); scale smoothly up to brisk sprint (~3.2 torso/s)
    const cleanArmVel = Math.max(0, avgArmVel - 0.16);
    if (cleanArmVel > 0.08) {
      this.lastArmMotionMs = nowMs;
    }
    const emaAlpha = 1 - Math.exp(-safeDt * 4.8);
    this.armVelocityEma += (cleanArmVel - this.armVelocityEma) * emaAlpha;

    // Also track alternating wrist pump frequency (Hz)
    if (leftArmY !== null && rightArmY !== null && this.posture === 'stand') {
      const wristDiff = (leftArmY - rightArmY) / torso;
      if (Math.abs(wristDiff) > 0.09) {
        const sign = wristDiff > 0 ? 1 : -1;
        if (this.prevWristDiffSign !== 0 && sign !== this.prevWristDiffSign) {
          armStep = true;
          this.armSwingTimestamps.push(nowMs);
        }
        this.prevWristDiffSign = sign;
      }
    }

    // Double-hand overhead V-pose triggers Golden Ring Blast hands-free (when not in Quiet Mode)
    if (!this.quietMode && lw && rw && (lw.visibility ?? 1) > 0.35 && (rw.visibility ?? 1) > 0.35) {
      const avgWristY = (lw.y + rw.y) * 0.5;
      const bothHandsHigh = (m.shoulderY - avgWristY) / torso > 0.42;
      if (bothHandsHigh && nowMs - this.lastRingBlastMs > 1200) {
        this.ringBlastTriggered = true;
        this.lastRingBlastMs = nowMs;
      }
    }

    // 3. Shoulder rhythm backup when arms & knees are partially obscured
    const shoulderDelta = Math.abs(m.shoulderY - this.prevShoulderY) / torso;
    this.prevShoulderY = m.shoulderY;
    if (!legVisible && this.posture === 'stand' && shoulderDelta > 0.03 && shoulderDelta < 0.18) {
      this.shoulderBounceAccum += shoulderDelta;
      if (this.shoulderBounceAccum >= 0.11 && nowMs - this.lastStepTimestamp > 180) {
        legStep = true;
        this.legSwingTimestamps.push(nowMs);
        this.shoulderBounceAccum = 0;
      }
    }

    if ((legStep || armStep || cleanArmVel > 0.75) && nowMs - this.lastStepTimestamp > 180) {
      this.lastStepTimestamp = nowMs;
      this.pendingSteps += 1;
    }

    // Prune timestamps outside rolling frequency window
    const cutoff = nowMs - FREQUENCY_WINDOW_MS;
    while (this.legSwingTimestamps.length > 0 && this.legSwingTimestamps[0] < cutoff) {
      this.legSwingTimestamps.shift();
    }
    while (this.armSwingTimestamps.length > 0 && this.armSwingTimestamps[0] < cutoff) {
      this.armSwingTimestamps.shift();
    }

    const windowSec = FREQUENCY_WINDOW_MS / 1000;
    const legHz = this.legSwingTimestamps.length / windowSec;
    const armHz = this.armSwingTimestamps.length / windowSec;

    // Proportional continuous normalization:
    // Combine continuous arm velocity (65%) + arm oscillation frequency (35%) so speed scales smoothly!
    const maxHz = 3.6;
    const armVelNorm = Math.min(1, this.armVelocityEma / 2.85);
    const armHzNorm = Math.min(1, armHz / maxHz);
    const armCombined = armVisible ? Math.min(1, armVelNorm * 0.65 + armHzNorm * 0.35) : 0;
    const legNorm = Math.min(1, legHz / maxHz);

    this.legSwingSpeed = legNorm;
    this.armSwingSpeed = armCombined;

    // Arm swing ALWAYS drives proportional speed even if legs are unseen; fast legs boost further!
    const targetIntensity = legVisible
      ? Math.min(1, Math.max(armCombined, legNorm * 0.68 + armCombined * 0.45))
      : armCombined;

    this.cadenceHz = Number(Math.max(armHz, legHz, this.armVelocityEma * 1.15).toFixed(2));

    // Smooth proportional slew rate (responsive yet never snaps instantaneously)
    if (targetIntensity > this.runIntensity) {
      this.runIntensity = Math.min(targetIntensity, this.runIntensity + safeDt * 1.75);
    } else {
      this.runIntensity = Math.max(targetIntensity, this.runIntensity - safeDt / RUN_INERTIA_SECONDS);
    }
  }

  /**
   * 1:1 Real-time Arm Pose Mirroring + Left/Right Hand Monster Swipe Detection:
   * Maps player's mirrored Left Arm (11->13->15, screen-left) & Right Arm (12->14->16, screen-right)
   * directly onto the 3D runner's shoulders & elbows, and fires Left/Right hand attacks!
   */
  private evaluateArmsAndPunches(lm: NormalizedLandmark[], dt: number, nowMs: number): void {
    const ls = lm[11];
    const le = lm[13];
    const lw = lm[15];
    const rs = lm[12];
    const re = lm[14];
    const rw = lm[16];
    const torso = this.baseline.torsoLength;
    const safeDt = Math.max(0.03, dt);

    const hasLeft = Boolean(ls && le && lw && (lw.visibility ?? 1) > 0.35);
    const hasRight = Boolean(rs && re && rw && (rw.visibility ?? 1) > 0.35);
    this.targetArmPose.active = hasLeft || hasRight;

    const computeArmAngles = (
      shoulder: NormalizedLandmark,
      elbow: NormalizedLandmark,
      wrist: NormalizedLandmark,
      side: 'left' | 'right',
    ): { pitch: number; roll: number; elbowBend: number } => {
      // Mirrored screen space: x goes 0 (left) -> 1 (right), y goes 0 (top) -> 1 (bottom)
      const sx = 1 - shoulder.x;
      const sy = shoulder.y;
      const ex = 1 - elbow.x;
      const ey = elbow.y;
      const wx = 1 - wrist.x;
      const wy = wrist.y;

      const dx = (wx - sx) / torso;
      const dy = (sy - wy) / torso; // positive when wrist is raised above shoulder

      // Outward lateral raise: left arm abducts to -X (negative roll), right arm to +X (positive roll)
      const outward = side === 'left' ? Math.max(0, -dx) : Math.max(0, dx);
      const rollMag = Math.min(2.4, outward * 1.45 + Math.max(0, dy) * 0.45);
      const roll = side === 'left' ? -Math.max(0.1, rollMag) : Math.max(0.1, rollMag);

      // Forward/upward pitch: arm down ~ -0.15, chest level ~ 0.9, overhead ~ 2.65
      const pitch = Math.max(-0.45, Math.min(2.75, 0.72 + dy * 1.65));

      // Elbow bend angle from upper-arm & forearm vectors
      const ux = ex - sx;
      const uy = ey - sy;
      const fx = wx - ex;
      const fy = wy - ey;
      const uLen = Math.hypot(ux, uy) + 1e-4;
      const fLen = Math.hypot(fx, fy) + 1e-4;
      const cosAngle = Math.max(-1, Math.min(1, (ux * fx + uy * fy) / (uLen * fLen)));
      const bendAngle = Math.acos(cosAngle); // 0 = straight, PI = fully folded
      const elbowBend = Math.max(0.15, Math.min(2.15, bendAngle * 0.95));

      return { pitch, roll, elbowBend };
    };

    if (hasLeft && ls && le && lw) {
      const a = computeArmAngles(ls, le, lw, 'left');
      this.targetArmPose.leftPitch = a.pitch;
      this.targetArmPose.leftRoll = a.roll;
      this.targetArmPose.leftElbow = a.elbowBend;

      const mx = 1 - lw.x;
      const my = lw.y;
      if (this.prevLeftWrist) {
        const vx = (mx - this.prevLeftWrist[0]) / (torso * safeDt);
        const vy = (my - this.prevLeftWrist[1]) / (torso * safeDt);
        const speed = Math.hypot(vx, vy);
        const extendedLeft = (1 - ls.x) - mx > torso * 0.48;
        if (
          nowMs - this.lastLeftPunchMs > HAND_PUNCH_COOLDOWN_MS &&
          ((speed > 2.4 && (vx < -1.2 || extendedLeft)) || (extendedLeft && speed > 1.5))
        ) {
          this.leftHandSwingTriggered = true;
          this.lastLeftPunchMs = nowMs;
        }
      }
      this.prevLeftWrist = [mx, my];
    } else {
      this.prevLeftWrist = null;
    }

    if (hasRight && rs && re && rw) {
      const a = computeArmAngles(rs, re, rw, 'right');
      this.targetArmPose.rightPitch = a.pitch;
      this.targetArmPose.rightRoll = a.roll;
      this.targetArmPose.rightElbow = a.elbowBend;

      const mx = 1 - rw.x;
      const my = rw.y;
      if (this.prevRightWrist) {
        const vx = (mx - this.prevRightWrist[0]) / (torso * safeDt);
        const vy = (my - this.prevRightWrist[1]) / (torso * safeDt);
        const speed = Math.hypot(vx, vy);
        const extendedRight = mx - (1 - rs.x) > torso * 0.48;
        if (
          nowMs - this.lastRightPunchMs > HAND_PUNCH_COOLDOWN_MS &&
          ((speed > 2.4 && (vx > 1.2 || extendedRight)) || (extendedRight && speed > 1.5))
        ) {
          this.rightHandSwingTriggered = true;
          this.lastRightPunchMs = nowMs;
        }
      }
      this.prevRightWrist = [mx, my];
    } else {
      this.prevRightWrist = null;
    }
  }

  private renderARPreview(
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    safetyWarning: boolean,
    mirrorToCalibCanvas = false,
  ): void {
    this.drawPreviewOnContext(
      this.arCtx,
      this.arCanvas.width,
      this.arCanvas.height,
      lane,
      posture,
      runIntensity,
      safetyWarning,
    );
    if (mirrorToCalibCanvas && this.calibCtx && this.calibCanvas) {
      this.drawPreviewOnContext(
        this.calibCtx,
        this.calibCanvas.width,
        this.calibCanvas.height,
        lane,
        posture,
        runIntensity,
        safetyWarning,
      );
    }
  }

  private drawPreviewOnContext(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    safetyWarning: boolean,
  ): void {
    ctx.clearRect(0, 0, w, h);

    // Background: Privacy-first stylized dark navy filter hides raw facial details by default
    if (this.cameraReady && this.videoEl.readyState >= 2 && !this.privacyFilter) {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(this.videoEl, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(11, 24, 42, 0.42)';
      ctx.fillRect(0, 0, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0b1d35');
      bg.addColorStop(1, '#143354');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }

    // Active Lane highlight band
    const leftBound = this.narrowMode ? w * 0.38 : w * 0.33;
    const rightBound = this.narrowMode ? w * 0.62 : w * 0.67;
    const laneRanges: Array<[number, number]> = [
      [0, leftBound],
      [leftBound, rightBound],
      [rightBound, w],
    ];
    const [lx0, lx1] = laneRanges[lane];
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(lx0, 0, lx1 - lx0, h);

    // Left | Center | Right vertical guide lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(leftBound, 0);
    ctx.lineTo(leftBound, h);
    ctx.moveTo(rightBound, 0);
    ctx.lineTo(rightBound, h);
    ctx.stroke();

    // Jump line (cyan) & Squat line (amber)
    const jumpY = Math.max(14, (this.baseline.shoulderY - this.baseline.torsoLength * 0.24) * h);
    const squatY = Math.min(h - 14, (this.baseline.hipY + this.baseline.torsoLength * 0.27) * h);

    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(8, jumpY);
    ctx.lineTo(w - 8, jumpY);
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(8, squatY);
    ctx.lineTo(w - 8, squatY);
    ctx.stroke();
    ctx.restore();

    // Guide labels
    ctx.font = '700 9px "M PLUS Rounded 1c", sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(this.quietMode ? '舉手=JUMP' : 'JUMP', 6, Math.max(11, jumpY - 3));
    ctx.fillStyle = '#fde68a';
    ctx.fillText(this.quietMode ? '壓手=SQUAT' : 'SQUAT', 6, Math.min(h - 4, squatY + 10));

    // Safe green circle indicator
    ctx.save();
    ctx.strokeStyle = safetyWarning ? '#f43f5e' : '#34d399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.54, Math.min(w, h) * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Draw mirrored MediaPipe skeleton OR responsive simulated athlete skeleton
    if (this.cameraReady && this.latestLandmarks) {
      const lm = this.latestLandmarks;
      ctx.strokeStyle = safetyWarning ? '#fb7185' : '#34d399';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = safetyWarning ? '#f43f5e' : '#34d399';
      ctx.shadowBlur = 6;
      for (const [a, b] of POSE_CONNECTIONS) {
        const pa = lm[a];
        const pb = lm[b];
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo((1 - pa.x) * w, pa.y * h);
        ctx.lineTo((1 - pb.x) * w, pb.y * h);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      const fastArms = this.armSwingSpeed > 0.42;
      const fastLegs = this.legSwingSpeed > 0.42;
      for (const idx of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
        const p = lm[idx];
        if (!p) continue;
        const isArm = idx >= 13 && idx <= 16;
        const isLeg = idx >= 25 && idx <= 28;
        const hot = (isArm && fastArms) || (isLeg && fastLegs);
        ctx.fillStyle = idx === 0 ? '#fde047' : hot ? '#fb923c' : '#6ee7b7';
        ctx.beginPath();
        ctx.arc((1 - p.x) * w, p.y * h, idx === 0 ? 7.5 : hot ? 4.4 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (runIntensity > 0.78 && !safetyWarning) {
        ctx.font = '900 9px "M PLUS Rounded 1c", sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.fillText('⚡ 手腳極速衝刺!', w - 82, 14);
      }
    } else {
      this.drawSimulatedStickFigure(ctx, w, h, lane, posture, runIntensity);
    }
  }

  private drawSimulatedStickFigure(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
  ): void {
    const t = performance.now() * 0.012 * (0.4 + runIntensity * 1.4);
    const cx = lane === 0 ? w * 0.2 : lane === 2 ? w * 0.8 : w * 0.5;
    const yShift = posture === 'jump' ? -24 : posture === 'squat' ? 22 : Math.sin(t * 2) * runIntensity * 4;
    const headY = h * 0.28 + yShift;
    const shoulderY = headY + 14;
    const hipY = shoulderY + (posture === 'squat' ? 22 : 30);

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';

    // Head
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, headY, 8, 0, Math.PI * 2);
    ctx.fill();

    // Torso
    ctx.beginPath();
    ctx.moveTo(cx, shoulderY);
    ctx.lineTo(cx, hipY);
    ctx.stroke();

    // Arms swinging
    const armSwing = Math.sin(t) * 14 * Math.max(0.25, runIntensity);
    ctx.beginPath();
    ctx.moveTo(cx - 12, shoulderY + 4);
    ctx.lineTo(cx - 18, shoulderY + 18 + armSwing * 0.6);
    ctx.moveTo(cx + 12, shoulderY + 4);
    ctx.lineTo(cx + 18, shoulderY + 18 - armSwing * 0.6);
    ctx.stroke();

    // Legs running / jumping / squatting
    const legSwing = Math.sin(t) * 12 * Math.max(0.2, runIntensity);
    const kneeBend = posture === 'squat' ? 14 : posture === 'jump' ? 10 : 0;
    ctx.beginPath();
    ctx.moveTo(cx - 6, hipY);
    ctx.lineTo(cx - 10 - kneeBend * 0.5, hipY + 18 - kneeBend * 0.4 + legSwing * 0.4);
    ctx.lineTo(cx - 8, hipY + 34 - kneeBend * 0.5 + legSwing * 0.6);

    ctx.moveTo(cx + 6, hipY);
    ctx.lineTo(cx + 10 + kneeBend * 0.5, hipY + 18 - kneeBend * 0.4 - legSwing * 0.4);
    ctx.lineTo(cx + 8, hipY + 34 - kneeBend * 0.5 - legSwing * 0.6);
    ctx.stroke();

    // Glowing joint dots
    ctx.fillStyle = '#6ee7b7';
    for (const [jx, jy] of [
      [cx - 12, shoulderY + 4],
      [cx + 12, shoulderY + 4],
      [cx - 6, hipY],
      [cx + 6, hipY],
    ]) {
      ctx.beginPath();
      ctx.arc(jx, jy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public dispose(): void {
    this.stopCamera();
    if (this.poseLandmarker) {
      this.poseLandmarker.close();
      this.poseLandmarker = null;
    }
  }
}
