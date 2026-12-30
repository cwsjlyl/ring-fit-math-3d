import type { DifficultyTier, QuestionMode } from './MathQuizManager';

export type PlayMode = 'standard' | 'relay';
export type ControlMode = 'camera' | 'fallback';

export type GamePhase =
  | 'loading'
  | 'menu'
  | 'calibrating'
  | 'playing'
  | 'paused_safety'
  | 'wrong_teaching'
  | 'relay_handoff'
  | 'boss_victory'
  | 'gameover';

export interface GameConfig {
  tier: DifficultyTier;
  questionMode: QuestionMode;
  playMode: PlayMode;
  controlMode: ControlMode;
  narrowMode: boolean;
  quietMode: boolean;
  privacyFilter: boolean;
  voiceReadout: boolean;
  autoJog: boolean;
}

export interface ExerciseStats {
  steps: number;
  jumps: number;
  superJumps: number;
  squats: number;
  distanceMeters: number;
}

export class GameState {
  public phase: GamePhase = 'loading';
  public config: GameConfig = {
    tier: 'basic',
    questionMode: 'standard',
    playMode: 'standard',
    controlMode: 'camera',
    narrowMode: false,
    quietMode: false,
    privacyFilter: true,
    voiceReadout: true,
    autoJog: true,
  };

  public score = 0;
  public coins = 0;
  public monstersDefeated = 0;
  public streak = 0;
  public maxStreak = 0;
  public feverActive = false;

  public roundDurationSec = 90;
  public timeRemainingSec = 90;

  // Classroom Relay state (every 45s or 5 questions swaps to next student)
  public relayStudentIndex = 1;
  public relayTimeRemainingSec = 45;
  public relayQuestionsThisTurn = 0;
  public readonly relayMaxQuestionsPerTurn = 5;
  public readonly relayTurnDurationSec = 45;

  // Boss Battle state (appears in final segment of standard mode)
  public bossActive = false;
  public bossDefeated = false;
  public bossCharge = 0; // 0..100 built by fast running

  public exercise: ExerciseStats = {
    steps: 0,
    jumps: 0,
    superJumps: 0,
    squats: 0,
    distanceMeters: 0,
  };

  public resetForNewGame(): void {
    this.score = 0;
    this.coins = 0;
    this.monstersDefeated = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.feverActive = false;

    this.roundDurationSec = this.config.playMode === 'standard' ? 90 : 180;
    this.timeRemainingSec = this.roundDurationSec;

    this.relayStudentIndex = 1;
    this.relayTimeRemainingSec = this.relayTurnDurationSec;
    this.relayQuestionsThisTurn = 0;

    this.bossActive = false;
    this.bossDefeated = false;
    this.bossCharge = 0;

    this.exercise = {
      steps: 0,
      jumps: 0,
      superJumps: 0,
      squats: 0,
      distanceMeters: 0,
    };
  }

  public addCoin(amount = 1): void {
    const multiplier = this.feverActive ? 2 : 1;
    this.coins += amount;
    this.score += 10 * amount * multiplier;
  }

  public recordMonsterDefeat(): void {
    const multiplier = this.feverActive ? 2 : 1;
    this.monstersDefeated += 1;
    this.coins += 3;
    this.score += 150 * multiplier;
  }

  public recordSkyRingBonus(): void {
    const multiplier = this.feverActive ? 2 : 1;
    this.coins += 5;
    this.score += 120 * multiplier;
  }

  public recordCorrectAnswer(isBossUltimate = false): { triggeredFever: boolean } {
    this.streak += 1;
    if (this.streak > this.maxStreak) {
      this.maxStreak = this.streak;
    }
    const wasFever = this.feverActive;
    if (this.streak >= 3) {
      this.feverActive = true;
    }

    const basePoints = isBossUltimate ? 500 : 120;
    const streakBonus = this.streak * 25;
    this.score += basePoints + streakBonus;

    if (this.config.playMode === 'relay') {
      this.relayQuestionsThisTurn += 1;
    }

    return { triggeredFever: !wasFever && this.feverActive };
  }

  public recordWrongAnswer(): void {
    this.streak = 0;
    this.feverActive = false;
    if (this.config.playMode === 'relay') {
      this.relayQuestionsThisTurn += 1;
    }
  }

  public advanceRelayStudent(): void {
    this.relayStudentIndex += 1;
    this.relayTimeRemainingSec = this.relayTurnDurationSec;
    this.relayQuestionsThisTurn = 0;
  }

  public shouldTriggerRelayHandoff(): boolean {
    if (this.config.playMode !== 'relay') return false;
    return (
      this.relayTimeRemainingSec <= 0 ||
      this.relayQuestionsThisTurn >= this.relayMaxQuestionsPerTurn
    );
  }

  public getRouteProgress(): number {
    if (this.bossDefeated) return 1;
    if (this.roundDurationSec <= 0) return 0;
    const elapsed = this.roundDurationSec - this.timeRemainingSec;
    return Math.max(0, Math.min(1, elapsed / this.roundDurationSec));
  }

  public getMathRankTitle(accuracy: number, totalAnswered: number): string {
    if (totalAnswered === 0) return '熱身見習生';
    if (accuracy >= 95 && this.maxStreak >= 5) return '傳說乘法大師';
    if (accuracy >= 85) return '陽光神射手';
    if (accuracy >= 70) return '口訣進擊手';
    return '努力成長小將';
  }

  public getFitnessRankTitle(): string {
    const vitality = this.exercise.steps + this.exercise.jumps * 6 + this.exercise.squats * 6;
    if (vitality >= 180) return '黃金火焰超人';
    if (vitality >= 100) return '峽谷衝刺健將';
    if (vitality >= 45) return '元氣活力跑手';
    return '輕鬆熱身跑手';
  }
}
