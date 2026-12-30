import type { DifficultyTier, QuestionMode } from './MathQuizManager';

export type PlayMode = 'standard' | 'relay' | 'raid';
export type ControlMode = 'camera' | 'fallback';

export type GamePhase =
  | 'loading'
  | 'menu'
  | 'calibrating'
  | 'countdown'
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
  wordProblemBoss: boolean;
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
    wordProblemBoss: true,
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

  // #3 Ring Blast Ultimate gauge (0..100%)
  public ringBlastCharge = 0;

  public roundDurationSec = 90;
  public timeRemainingSec = 90;
  public elapsedSec = 0;

  // Classroom Relay / Co-op Raid state (every 45s or 5 questions swaps to next student)
  public relayStudentIndex = 1;
  public relayTimeRemainingSec = 45;
  public relayQuestionsThisTurn = 0;
  public readonly relayMaxQuestionsPerTurn = 5;
  public readonly relayTurnDurationSec = 45;

  // #6 Multi-Phase Standard Boss Battle (3 HP hearts)
  public bossActive = false;
  public bossDefeated = false;
  public bossCharge = 0; // 0..100 built by fast running
  public bossHp = 3;
  public readonly bossMaxHp = 3;

  // #9 Classroom Co-op Raid Boss (shared 500 HP across all student turns)
  public raidBossHp = 500;
  public readonly raidBossMaxHp = 500;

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
    this.ringBlastCharge = 35; // Start with encouraging initial charge so kids feel progress fast

    this.roundDurationSec = this.config.playMode === 'standard' ? 90 : 180;
    this.timeRemainingSec = this.roundDurationSec;
    this.elapsedSec = 0;

    this.relayStudentIndex = 1;
    this.relayTimeRemainingSec = this.relayTurnDurationSec;
    this.relayQuestionsThisTurn = 0;

    this.bossActive = this.config.playMode === 'raid';
    this.bossDefeated = false;
    this.bossCharge = 0;
    this.bossHp = this.bossMaxHp;
    this.raidBossHp = this.raidBossMaxHp;

    this.exercise = {
      steps: 0,
      jumps: 0,
      superJumps: 0,
      squats: 0,
      distanceMeters: 0,
    };
  }

  public getComboTier(): 0 | 3 | 5 | 8 {
    if (this.streak >= 8) return 8;
    if (this.streak >= 5) return 5;
    if (this.streak >= 3) return 3;
    return 0;
  }

  public getScoreMultiplier(): number {
    if (this.streak >= 8) return 3;
    if (this.streak >= 5) return 2.5;
    if (this.feverActive) return 2;
    return 1;
  }

  public addRingBlastCharge(amount: number): boolean {
    const wasReady = this.ringBlastCharge >= 100;
    this.ringBlastCharge = Math.min(100, Math.max(0, this.ringBlastCharge + amount));
    return !wasReady && this.ringBlastCharge >= 100;
  }

  public canFireRingBlast(): boolean {
    return this.ringBlastCharge >= 100;
  }

  public consumeRingBlast(): void {
    this.ringBlastCharge = 0;
  }

  public damageBoss(amount = 1): number {
    this.bossHp = Math.max(0, this.bossHp - amount);
    if (this.bossHp <= 0) {
      this.bossDefeated = true;
    }
    return this.bossHp;
  }

  public damageRaidBoss(amount: number): number {
    this.raidBossHp = Math.max(0, this.raidBossHp - amount);
    if (this.raidBossHp <= 0) {
      this.bossDefeated = true;
    }
    return this.raidBossHp;
  }

  public addCoin(amount = 1): void {
    const mult = this.getScoreMultiplier();
    this.coins += amount;
    this.score += Math.round(10 * amount * mult);
  }

  public recordMonsterDefeat(): void {
    const mult = this.getScoreMultiplier();
    this.monstersDefeated += 1;
    this.coins += 3;
    this.score += Math.round(150 * mult);
  }

  public recordSkyRingBonus(): void {
    const mult = this.getScoreMultiplier();
    this.coins += 5;
    this.score += Math.round(120 * mult);
  }

  public recordCorrectAnswer(isBossUltimate = false): {
    triggeredFever: boolean;
    reachedRainbow: boolean;
    reachedSupernova: boolean;
  } {
    const prevStreak = this.streak;
    this.streak += 1;
    if (this.streak > this.maxStreak) {
      this.maxStreak = this.streak;
    }
    const wasFever = this.feverActive;
    if (this.streak >= 3) {
      this.feverActive = true;
    }

    const basePoints = isBossUltimate ? 380 : 120;
    const streakBonus = this.streak * 25;
    const mult = this.streak >= 8 ? 1.5 : this.streak >= 5 ? 1.25 : 1;
    this.score += Math.round((basePoints + streakBonus) * mult);

    if (this.config.playMode === 'relay' || this.config.playMode === 'raid') {
      this.relayQuestionsThisTurn += 1;
    }

    return {
      triggeredFever: !wasFever && this.feverActive,
      reachedRainbow: prevStreak < 5 && this.streak >= 5,
      reachedSupernova: prevStreak < 8 && this.streak >= 8,
    };
  }

  public recordWrongAnswer(): void {
    this.streak = 0;
    this.feverActive = false;
    if (this.config.playMode === 'relay' || this.config.playMode === 'raid') {
      this.relayQuestionsThisTurn += 1;
    }
  }

  public advanceRelayStudent(): void {
    this.relayStudentIndex += 1;
    this.relayTimeRemainingSec = this.relayTurnDurationSec;
    this.relayQuestionsThisTurn = 0;
  }

  public shouldTriggerRelayHandoff(): boolean {
    if (this.config.playMode !== 'relay' && this.config.playMode !== 'raid') return false;
    if (this.config.playMode === 'raid' && this.raidBossHp <= 0) return false;
    return (
      this.relayTimeRemainingSec <= 0 ||
      this.relayQuestionsThisTurn >= this.relayMaxQuestionsPerTurn
    );
  }

  public getRouteProgress(): number {
    if (this.bossDefeated) return 1;
    if (this.config.playMode === 'raid') {
      return Math.max(0, Math.min(1, 1 - this.raidBossHp / this.raidBossMaxHp));
    }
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
