import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export type LaneIndex = 0 | 1 | 2;
export type PostureState = 'stand' | 'jump' | 'squat';

export interface MotionInputSnapshot {
  lane: LaneIndex;
  posture: PostureState;
  jumpTriggered: boolean;
  squatTriggered: boolean;
  stepDelta: number;
  runIntensity: number; // 0..1 with 0.6s inertia decay (driven by both arm & leg swing speed)
  armSwingSpeed?: number; // 0..1 live arm-pump velocity
  legSwingSpeed?: number; // 0..1 live leg-drive velocity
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
const RUN_INERTIA_SECONDS = 0.6;
const CALIBRATION_SAMPLE_SEC = 1.8;

/**
 * 100% Local in-browser MediaPipe Pose Landmarker controller.
 * Features:
 * - Interactive player position recognition & standing height auto-calibration
 * - Relative torso-ratio hysteresis for Jump & Squat + 250ms landing cooldown
 * - Dual Arm-Swing + Leg-Drive velocity tracking + alternating cadence + 0.6s inertia buffer
 * - 3-lane mirrored horizontal tracking with Classroom Narrow Mode lean support
 * - Safety distance & out-of-frame detection
 * - Mirrored AR skeleton mini-canvas & calibration preview renderer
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

  // Run cadence, dual arm-swing + leg-swing velocity & 0.6s inertia
  private runIntensity = 0;
  private armSwingSpeed = 0;
  private legSwingSpeed = 0;
  private lastStepTimestamp = 0;
  private prevKneeDiffSign = 0;
  private prevWristDiffSign = 0;
  private prevShoulderY = 0.34;
  private prevArmY: [number, number] | null = null; // [leftWristY, rightWristY]
  private prevLegY: [number, number] | null = null; // [leftKneeY, rightKneeY]
  private shoulderBounceAccum = 0;
  private pendingSteps = 0;
  private jumpTriggered = false;
  private squatTriggered = false;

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
          width: { ideal: 640 },
          height: { ideal: 480 },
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
    this.armSwingSpeed = 0;
    this.legSwingSpeed = 0;
    this.prevArmY = null;
    this.prevLegY = null;
    this.prevWristDiffSign = 0;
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
    this.pendingSteps = 0;

    if (!this.cameraReady) {
      return {
        lane: this.lane,
        posture: 'stand',
        jumpTriggered: false,
        squatTriggered: false,
        stepDelta: 0,
        runIntensity: 0,
        safetyWarning: false,
        safetyReason: '',
        cameraActive: false,
      };
    }

    this.detectCurrentFrame();
    const lm = this.latestLandmarks;

    if (lm && lm.length >= 29) {
      const m = this.extractMetrics(lm);
      if (m) {
        this.evaluateSafety(m);
        if (!this.safetyWarning) {
          this.evaluateLane(lm, m);
          this.evaluatePosture(lm, m, nowMs);
          this.evaluateRunningCadence(lm, m, dt, nowMs);
        } else {
          // Smooth inertia slowdown during safety pause
          this.runIntensity = Math.max(0, this.runIntensity - dt / RUN_INERTIA_SECONDS);
        }
      }
    } else {
      // Smooth 0.6s inertia decay if momentarily occluded
      this.runIntensity = Math.max(0, this.runIntensity - dt / RUN_INERTIA_SECONDS);
    }

    this.renderARPreview(this.lane, this.posture, this.runIntensity, this.safetyWarning);

    return {
      lane: this.lane,
      posture: this.posture,
      jumpTriggered: this.jumpTriggered,
      squatTriggered: this.squatTriggered,
      stepDelta: this.pendingSteps,
      runIntensity: this.runIntensity,
      armSwingSpeed: this.armSwingSpeed,
      legSwingSpeed: this.legSwingSpeed,
      safetyWarning: this.safetyWarning,
      safetyReason: this.safetyReason,
      cameraActive: true,
    };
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
    this.renderARPreview(lane, posture, runIntensity, safetyWarning);
  }

  private detectCurrentFrame(): void {
    if (!this.cameraReady || !this.poseLandmarker || this.videoEl.readyState < 2) {
      return;
    }
    const videoTime = this.videoEl.currentTime;
    if (videoTime === this.lastVideoTime) return;
    this.lastVideoTime = videoTime;

    try {
      const result = this.poseLandmarker.detectForVideo(this.videoEl, performance.now());
      this.latestLandmarks = result.landmarks?.[0] ?? null;
    } catch {
      this.latestLandmarks = null;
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

  private evaluateRunningCadence(
    lm: NormalizedLandmark[],
    m: CalibrationBaseline,
    dt: number,
    nowMs: number,
  ): void {
    const lk = lm[25];
    const rk = lm[26];
    const la = lm[27];
    const ra = lm[28];
    const lw = lm[15];
    const rw = lm[16];
    const le = lm[13];
    const re = lm[14];
    const torso = this.baseline.torsoLength;
    const safeDt = Math.max(0.016, dt);
    let stepDetected = false;

    // 1. Leg Swing Velocity & Alternating Knee Lift Detection (knees + ankles)
    let rawLegVel = 0;
    const legVisible = Boolean(lk && rk && (lk.visibility ?? 1) > 0.3 && (rk.visibility ?? 1) > 0.3);
    if (legVisible && lk && rk) {
      const kneeDiff = (lk.y - rk.y) / torso;
      if (Math.abs(kneeDiff) > 0.1) {
        const sign = kneeDiff > 0 ? 1 : -1;
        if (this.prevKneeDiffSign !== 0 && sign !== this.prevKneeDiffSign) {
          stepDetected = true;
        }
        this.prevKneeDiffSign = sign;
      }

      // Combine knee + ankle vertical motion when ankles are in frame
      const lLegY = la && (la.visibility ?? 0) > 0.3 ? (lk.y + la.y) * 0.5 : lk.y;
      const rLegY = ra && (ra.visibility ?? 0) > 0.3 ? (rk.y + ra.y) * 0.5 : rk.y;
      if (this.prevLegY && this.posture === 'stand') {
        const dL = Math.min(0.28, Math.abs(lLegY - this.prevLegY[0]) / torso);
        const dR = Math.min(0.28, Math.abs(rLegY - this.prevLegY[1]) / torso);
        rawLegVel = (dL + dR) / (2 * safeDt);
      }
      this.prevLegY = [lLegY, rLegY];
    } else {
      this.prevLegY = null;
    }

    // 2. Arm Swing Velocity & Alternating Wrist Pump Detection (wrists + elbows)
    let rawArmVel = 0;
    const armVisible = Boolean(lw && rw && (lw.visibility ?? 1) > 0.3 && (rw.visibility ?? 1) > 0.3);
    if (armVisible && lw && rw) {
      const wristDiff = (lw.y - rw.y) / torso;
      if (Math.abs(wristDiff) > 0.12 && this.posture === 'stand') {
        const sign = wristDiff > 0 ? 1 : -1;
        if (this.prevWristDiffSign !== 0 && sign !== this.prevWristDiffSign) {
          stepDetected = true;
        }
        this.prevWristDiffSign = sign;
      }

      const lArmY = le && (le.visibility ?? 0) > 0.3 ? lw.y * 0.72 + le.y * 0.28 : lw.y;
      const rArmY = re && (re.visibility ?? 0) > 0.3 ? rw.y * 0.72 + re.y * 0.28 : rw.y;
      if (this.prevArmY && this.posture === 'stand') {
        const dL = Math.min(0.32, Math.abs(lArmY - this.prevArmY[0]) / torso);
        const dR = Math.min(0.32, Math.abs(rArmY - this.prevArmY[1]) / torso);
        rawArmVel = (dL + dR) / (2 * safeDt);
      }
      this.prevArmY = [lArmY, rArmY];
    } else {
      this.prevArmY = null;
    }

    // 3. Shoulder vertical bounce rhythm backup (works even behind classroom desk)
    const shoulderDelta = Math.abs(m.shoulderY - this.prevShoulderY) / torso;
    this.prevShoulderY = m.shoulderY;
    if (this.posture === 'stand' && shoulderDelta > 0.025 && shoulderDelta < 0.18) {
      this.shoulderBounceAccum += shoulderDelta;
      if (this.shoulderBounceAccum >= 0.1 && nowMs - this.lastStepTimestamp > 180) {
        stepDetected = true;
        this.shoulderBounceAccum = 0;
      }
    }

    // Normalize arm & leg swing speeds into smooth 0..1 telemetry (deadzone removes jitter)
    const armTarget = Math.min(1, Math.max(0, (rawArmVel - 0.32) / 2.2));
    const legTarget = Math.min(1, Math.max(0, (rawLegVel - 0.28) / 1.9));
    const attack = Math.min(1, dt * 10);
    const decay = dt / RUN_INERTIA_SECONDS;
    this.armSwingSpeed =
      armTarget > this.armSwingSpeed
        ? this.armSwingSpeed + (armTarget - this.armSwingSpeed) * attack
        : Math.max(0, this.armSwingSpeed - decay);
    this.legSwingSpeed =
      legTarget > this.legSwingSpeed
        ? this.legSwingSpeed + (legTarget - this.legSwingSpeed) * attack
        : Math.max(0, this.legSwingSpeed - decay);

    // Full-Body Sprint Synergy: pumping BOTH arms AND legs faster makes the hero run noticeably faster!
    const bothActive = this.armSwingSpeed > 0.18 && this.legSwingSpeed > 0.18;
    const synergyMul = bothActive ? 1.25 : 1.0;
    const limbEnergy = Math.min(
      1,
      (this.armSwingSpeed * 0.48 + this.legSwingSpeed * 0.52) * synergyMul,
    );

    if (stepDetected && nowMs - this.lastStepTimestamp > 130) {
      const cadenceGap = Math.max(0.14, (nowMs - this.lastStepTimestamp) / 1000);
      this.lastStepTimestamp = nowMs;
      this.pendingSteps += 1;
      const cadenceSpeed = Math.min(1, Math.max(0.42, 0.35 / cadenceGap));
      const targetSpeed = Math.min(1, Math.max(cadenceSpeed, limbEnergy));
      this.runIntensity = Math.min(1, Math.max(this.runIntensity + 0.2, targetSpeed));
    } else if (limbEnergy > 0.18) {
      // Continuous smooth speed scaling from live arm & leg swing velocity!
      this.lastStepTimestamp = Math.max(this.lastStepTimestamp, nowMs - 140);
      if (limbEnergy > this.runIntensity) {
        this.runIntensity = Math.min(1, this.runIntensity + (limbEnergy - this.runIntensity) * Math.min(1, dt * 8));
      } else {
        this.runIntensity = Math.max(limbEnergy, this.runIntensity - dt / RUN_INERTIA_SECONDS);
      }
    } else {
      // Smooth 0.6-second inertia deceleration buffer (never dead-stops abruptly!)
      const sinceLastStep = (nowMs - this.lastStepTimestamp) / 1000;
      if (sinceLastStep > 0.22) {
        this.runIntensity = Math.max(0, this.runIntensity - dt / RUN_INERTIA_SECONDS);
      }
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
