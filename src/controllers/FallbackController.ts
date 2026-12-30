import { DEFAULT_ARM_POSE, type ArmPoseSnapshot, type LaneIndex, type MotionInputSnapshot, type PostureState } from './PoseController';

const RUN_INERTIA_SEC = 0.65;
const JUMP_DURATION_SEC = 0.62;
const SQUAT_TAP_DURATION_SEC = 0.72;
const PUNCH_ANIM_DURATION_SEC = 0.34;

/**
 * Keyboard (WASD / Arrow keys / Space / Shift / J / Q / R / E), iPad & Mobile touch buttons,
 * plus deterministic signal injection methods for Playwright automated testing.
 */
export class FallbackController {
  public autoJog = true;

  private lane: LaneIndex = 1;
  private posture: PostureState = 'stand';
  private jumpTimer = 0;
  private squatTimer = 0;
  private squatKeyHeld = false;

  private runIntensity = 0.52;
  private manualBoostTimer = 0;
  private stepAccum = 0;

  private pendingJump = false;
  private pendingSquat = false;
  private pendingLeftPunch = false;
  private pendingRightPunch = false;
  private leftPunchAnim = 0;
  private rightPunchAnim = 0;
  private pendingSteps = 0;
  private pendingRingBlast = false;
  private simulatedSafetyWarning = false;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly cleanups: Array<() => void> = [];

  constructor() {
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
  }

  public bindTouchButtons(buttons: {
    left: HTMLElement | null;
    right: HTMLElement | null;
    jump: HTMLElement | null;
    squat: HTMLElement | null;
    run: HTMLElement | null;
    leftPunch?: HTMLElement | null;
    rightPunch?: HTMLElement | null;
  }): void {
    const bindAction = (el: HTMLElement | null | undefined, action: () => void) => {
      if (!el) return;
      const handler = (e: Event) => {
        e.preventDefault();
        action();
      };
      el.addEventListener('pointerdown', handler);
      this.cleanups.push(() => el.removeEventListener('pointerdown', handler));
    };

    bindAction(buttons.left, () => this.moveLane(-1));
    bindAction(buttons.right, () => this.moveLane(1));
    bindAction(buttons.jump, () => this.triggerJump());
    bindAction(buttons.squat, () => this.triggerSquat());
    bindAction(buttons.run, () => this.pumpRun());
    bindAction(buttons.leftPunch, () => this.triggerLeftHandSwing());
    bindAction(buttons.rightPunch, () => this.triggerRightHandSwing());
  }

  public reset(): void {
    this.lane = 1;
    this.posture = 'stand';
    this.jumpTimer = 0;
    this.squatTimer = 0;
    this.squatKeyHeld = false;
    this.runIntensity = this.autoJog ? 0.52 : 0;
    this.manualBoostTimer = 0;
    this.stepAccum = 0;
    this.pendingJump = false;
    this.pendingSquat = false;
    this.pendingLeftPunch = false;
    this.pendingRightPunch = false;
    this.leftPunchAnim = 0;
    this.rightPunchAnim = 0;
    this.pendingSteps = 0;
    this.pendingRingBlast = false;
    this.simulatedSafetyWarning = false;
  }

  public triggerRingBlast(): void {
    this.pendingRingBlast = true;
  }

  public consumeRingBlastRequest(): boolean {
    if (!this.pendingRingBlast) return false;
    this.pendingRingBlast = false;
    return true;
  }

  public triggerLeftHandSwing(): void {
    this.pendingLeftPunch = true;
    this.leftPunchAnim = PUNCH_ANIM_DURATION_SEC;
  }

  public triggerRightHandSwing(): void {
    this.pendingRightPunch = true;
    this.rightPunchAnim = PUNCH_ANIM_DURATION_SEC;
  }

  public setLane(target: LaneIndex): void {
    this.lane = target;
  }

  public moveLane(delta: -1 | 1): void {
    const next = Math.max(0, Math.min(2, this.lane + delta)) as LaneIndex;
    this.lane = next;
  }

  public triggerJump(): void {
    if (this.jumpTimer <= 0.08) {
      this.jumpTimer = JUMP_DURATION_SEC;
      this.squatTimer = 0;
      this.posture = 'jump';
      this.pendingJump = true;
    }
  }

  public triggerSquat(): void {
    this.squatTimer = SQUAT_TAP_DURATION_SEC;
    if (this.jumpTimer <= 0) {
      if (this.posture !== 'squat') {
        this.pendingSquat = true;
      }
      this.posture = 'squat';
    }
  }

  /**
   * Proportional speed ramp: repeated taps steadily build cadence from jog -> sprint
   * rather than snapping immediately to 100%.
   */
  public pumpRun(): void {
    this.runIntensity = Math.min(1, this.runIntensity + 0.09);
    this.manualBoostTimer = 0.7;
    this.pendingSteps += 1;
  }

  public setSimulatedSafetyWarning(active: boolean): void {
    this.simulatedSafetyWarning = active;
  }

  public update(dt: number): MotionInputSnapshot {
    if (this.jumpTimer > 0) {
      this.jumpTimer = Math.max(0, this.jumpTimer - dt);
      this.posture = 'jump';
      if (this.jumpTimer === 0) {
        this.posture = this.squatKeyHeld || this.squatTimer > 0 ? 'squat' : 'stand';
      }
    } else if (this.squatKeyHeld || this.squatTimer > 0) {
      if (this.squatTimer > 0) {
        this.squatTimer = Math.max(0, this.squatTimer - dt);
      }
      this.posture = 'squat';
    } else {
      this.posture = 'stand';
    }

    if (this.leftPunchAnim > 0) this.leftPunchAnim = Math.max(0, this.leftPunchAnim - dt);
    if (this.rightPunchAnim > 0) this.rightPunchAnim = Math.max(0, this.rightPunchAnim - dt);

    // Running speed & 0.65s inertia decay
    if (this.manualBoostTimer > 0) {
      this.manualBoostTimer = Math.max(0, this.manualBoostTimer - dt);
    } else {
      const targetFloor = this.autoJog ? 0.52 : 0;
      if (this.runIntensity > targetFloor) {
        this.runIntensity = Math.max(targetFloor, this.runIntensity - dt / (RUN_INERTIA_SEC * 1.4));
      } else if (this.runIntensity < targetFloor) {
        this.runIntensity = Math.min(targetFloor, this.runIntensity + dt * 1.2);
      }
    }

    // Accumulate realistic rhythmic steps when auto-jogging or sprinting
    if (this.runIntensity > 0.15 && this.posture !== 'jump') {
      const stepsPerSec = 1.4 + this.runIntensity * 2.4;
      this.stepAccum += dt * stepsPerSec;
      while (this.stepAccum >= 1) {
        this.stepAccum -= 1;
        this.pendingSteps += 1;
      }
    }

    // Drive expressive arm pose during keyboard/touch left/right hand punches
    const armPose: ArmPoseSnapshot =
      this.leftPunchAnim > 0 || this.rightPunchAnim > 0
        ? {
            active: true,
            leftPitch: this.leftPunchAnim > 0 ? 1.55 : 0.25,
            leftRoll: this.leftPunchAnim > 0 ? -1.35 : -0.14,
            leftElbow: this.leftPunchAnim > 0 ? 0.22 : 0.95,
            rightPitch: this.rightPunchAnim > 0 ? 1.55 : 0.25,
            rightRoll: this.rightPunchAnim > 0 ? 1.35 : 0.14,
            rightElbow: this.rightPunchAnim > 0 ? 0.22 : 0.95,
          }
        : DEFAULT_ARM_POSE;

    const snap: MotionInputSnapshot = {
      lane: this.lane,
      posture: this.posture,
      jumpTriggered: this.pendingJump,
      squatTriggered: this.pendingSquat,
      leftHandSwingTriggered: this.pendingLeftPunch,
      rightHandSwingTriggered: this.pendingRightPunch,
      stepDelta: this.pendingSteps,
      runIntensity: this.runIntensity,
      cadenceHz: Number((this.runIntensity * 3.8).toFixed(1)),
      armSwingSpeed: this.runIntensity,
      legSwingSpeed: this.runIntensity,
      armPose,
      safetyWarning: this.simulatedSafetyWarning,
      safetyReason: this.simulatedSafetyWarning ? '請退後一步回到安全綠圈內！' : '',
      cameraActive: false,
    };

    this.pendingJump = false;
    this.pendingSquat = false;
    this.pendingLeftPunch = false;
    this.pendingRightPunch = false;
    this.pendingSteps = 0;

    return snap;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Ignore typing inside form controls if any
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'checkbox') return;

    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        if (!e.repeat) this.moveLane(-1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        if (!e.repeat) this.moveLane(1);
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        e.preventDefault();
        if (!e.repeat) this.triggerJump();
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        this.squatKeyHeld = true;
        if (!e.repeat) this.triggerSquat();
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyJ':
        this.pumpRun();
        break;
      case 'KeyQ':
      case 'KeyZ':
        if (!e.repeat) this.triggerLeftHandSwing();
        break;
      case 'KeyR':
      case 'KeyC':
        if (!e.repeat) this.triggerRightHandSwing();
        break;
      case 'KeyE':
        if (!e.repeat) this.triggerRingBlast();
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      this.squatKeyHeld = false;
      this.squatTimer = 0;
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }
}
