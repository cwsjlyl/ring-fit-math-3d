import type { LaneIndex } from '../controllers/PoseController';
import type { AvatarCosmetics, FlameThemeId, GearId, ShoeId } from '../scenes/PlayerAvatar';

export type WorldThemeId = 'canyon' | 'glacier' | 'volcano' | 'galaxy';

export interface ShopItem {
  id: string;
  slot: 'flame' | 'gear' | 'shoe';
  value: FlameThemeId | GearId | ShoeId;
  name: string;
  icon: string;
  price: number;
  desc: string;
}

export interface WorldInfo {
  id: WorldThemeId;
  name: string;
  icon: string;
  unlockCorrect: number;
  desc: string;
}

export interface DailyQuest {
  id: 'monsters' | 'correct' | 'moves';
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface GhostSample {
  t: number;
  dist: number;
  lane: LaneIndex;
}

interface StoredProgression {
  wallet: number;
  totalCorrectEver: number;
  bestScore: number;
  unlockedIds: string[];
  equipped: AvatarCosmetics;
  selectedWorld: WorldThemeId;
  teacherUnlockAll: boolean;
  mastery: Record<string, number>; // key "a*b" -> count (3 = Gold Sticker!)
  ghostTrack: GhostSample[];
  questDate: string;
  quests: DailyQuest[];
}

const STORAGE_KEY = 'ring_fit_math_3d_progression_v1';

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: 'flame:classic', slot: 'flame', value: 'classic', name: '烈焰橙髮', icon: '🔥', price: 0, desc: '經典熱血橙黃火焰拖尾' },
  { id: 'flame:lightning', slot: 'flame', value: 'lightning', name: '閃電冰藍', icon: '⚡', price: 80, desc: '疾風冰藍閃電馬尾氣場' },
  { id: 'flame:rainbow', slot: 'flame', value: 'rainbow', name: '極光彩虹', icon: '🌈', price: 160, desc: '炫彩漸層彩虹火焰拖尾' },
  { id: 'flame:galaxy', slot: 'flame', value: 'galaxy', name: '銀河星紫', icon: '🌌', price: 240, desc: '星雲紫光璀璨星塵火焰' },
  { id: 'gear:none', slot: 'gear', value: 'none', name: '標準頭帶', icon: '🏃', price: 0, desc: '輕便高對比運動頭帶' },
  { id: 'gear:dino', slot: 'gear', value: 'dino', name: '恐龍萌頭套', icon: '🦖', price: 120, desc: '翠綠恐龍頭套＋黃色小背鰭' },
  { id: 'gear:cape', slot: 'gear', value: 'cape', name: '英雄披風', icon: '🦸', price: 180, desc: '隨跑速飛揚嘅紅粉英雄披風' },
  { id: 'gear:crown', slot: 'gear', value: 'crown', name: '冠軍金皇冠', icon: '👑', price: 200, desc: '乘法王者專屬閃耀金冠' },
  { id: 'shoe:classic', slot: 'shoe', value: 'classic', name: '橙白跑鞋', icon: '👟', price: 0, desc: '經典高彈力慢跑鞋' },
  { id: 'shoe:goldstar', slot: 'shoe', value: 'goldstar', name: '金星閃光鞋', icon: '⭐', price: 100, desc: '閃耀金邊幸運星星戰靴' },
  { id: 'shoe:neon', slot: 'shoe', value: 'neon', name: '星辰霓虹鞋', icon: '💎', price: 220, desc: '發光霓虹藍疾速飛鞋' },
];

export const WORLDS: readonly WorldInfo[] = [
  { id: 'canyon', name: '陽光峽谷', icon: '☀️', unlockCorrect: 0, desc: '秋楓、古石塔與瀑布峽谷' },
  { id: 'glacier', name: '冰川滑道', icon: '❄️', unlockCorrect: 10, desc: '答對 10 題解鎖・雪松與冰河' },
  { id: 'volcano', name: '火山遺跡', icon: '🌋', unlockCorrect: 25, desc: '答對 25 題解鎖・熔岩與餘燼' },
  { id: 'galaxy', name: '星空跑道', icon: '🌠', unlockCorrect: 45, desc: '答對 45 題解鎖・星雲與流星' },
];

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createDailyQuests(): DailyQuest[] {
  return [
    { id: 'monsters', title: '跳高或衝刺打敗 2 隻小怪獸', target: 2, progress: 0, rewardCoins: 60, claimed: false },
    { id: 'correct', title: '今局或累計答對 5 條乘法題', target: 5, progress: 0, rewardCoins: 60, claimed: false },
    { id: 'moves', title: '完成 8 次跳起或深蹲動作', target: 8, progress: 0, rewardCoins: 60, claimed: false },
  ];
}

function defaultState(): StoredProgression {
  return {
    wallet: 90, // Friendly starter coins so students can browse & quickly earn their first unlock!
    totalCorrectEver: 0,
    bestScore: 0,
    unlockedIds: ['flame:classic', 'gear:none', 'shoe:classic'],
    equipped: { flame: 'classic', gear: 'none', shoe: 'classic' },
    selectedWorld: 'canyon',
    teacherUnlockAll: false,
    mastery: {},
    ghostTrack: [],
    questDate: todayKey(),
    quests: createDailyQuests(),
  };
}

/**
 * Pure client-side localStorage persistence manager for:
 * #1 Coin Cosmetics Shop
 * #2 81-Cell Multiplication Sticker Album (1x1..9x9)
 * #5 4 Unlockable 3D Worlds (Canyon / Glacier / Volcano / Galaxy)
 * #7 Ghost Runner Personal Best Replay
 * #8 Daily 3 Quests
 */
export class ProgressionManager {
  private data: StoredProgression;
  private newlyGoldThisRun: string[] = [];
  private newlyCompletedQuestsThisRun: DailyQuest[] = [];

  constructor() {
    this.data = this.load();
    this.ensureDailyQuestsFresh();
  }

  public getWallet(): number {
    return this.data.wallet;
  }

  public getTotalCorrectEver(): number {
    return this.data.totalCorrectEver;
  }

  public getBestScore(): number {
    return this.data.bestScore;
  }

  public getEquipped(): AvatarCosmetics {
    return { ...this.data.equipped };
  }

  public getSelectedWorld(): WorldThemeId {
    return this.data.selectedWorld;
  }

  public isTeacherUnlockAll(): boolean {
    return this.data.teacherUnlockAll;
  }

  public toggleTeacherUnlockAll(): boolean {
    this.data.teacherUnlockAll = !this.data.teacherUnlockAll;
    this.save();
    return this.data.teacherUnlockAll;
  }

  public isItemUnlocked(itemId: string): boolean {
    return this.data.teacherUnlockAll || this.data.unlockedIds.includes(itemId);
  }

  public isWorldUnlocked(worldId: WorldThemeId): boolean {
    if (this.data.teacherUnlockAll) return true;
    const info = WORLDS.find((w) => w.id === worldId);
    if (!info) return false;
    return this.data.totalCorrectEver >= info.unlockCorrect;
  }

  public selectWorld(worldId: WorldThemeId): boolean {
    if (!this.isWorldUnlocked(worldId)) return false;
    this.data.selectedWorld = worldId;
    this.save();
    return true;
  }

  public buyOrEquipItem(itemId: string): { ok: boolean; status: 'equipped' | 'bought' | 'insufficient' } {
    const item = SHOP_ITEMS.find((x) => x.id === itemId);
    if (!item) return { ok: false, status: 'insufficient' };

    let status: 'equipped' | 'bought' = 'equipped';
    if (!this.isItemUnlocked(item.id)) {
      if (this.data.wallet < item.price) {
        return { ok: false, status: 'insufficient' };
      }
      this.data.wallet -= item.price;
      this.data.unlockedIds.push(item.id);
      status = 'bought';
    }

    if (item.slot === 'flame') this.data.equipped.flame = item.value as FlameThemeId;
    if (item.slot === 'gear') this.data.equipped.gear = item.value as GearId;
    if (item.slot === 'shoe') this.data.equipped.shoe = item.value as ShoeId;

    this.save();
    return { ok: true, status };
  }

  public startRunTracking(): void {
    this.newlyGoldThisRun = [];
    this.newlyCompletedQuestsThisRun = [];
  }

  public recordCorrectFact(a: number, b: number): { newlyGold: boolean; factLabel: string } {
    this.data.totalCorrectEver += 1;
    this.incrementQuest('correct', 1);

    let newlyGold = false;
    const factLabel = `${a} × ${b}`;
    if (a >= 1 && a <= 9 && b >= 1 && b <= 9) {
      const key = `${a}x${b}`;
      const prev = this.data.mastery[key] ?? 0;
      const next = Math.min(99, prev + 1);
      this.data.mastery[key] = next;
      if (prev < 3 && next >= 3) {
        newlyGold = true;
        this.newlyGoldThisRun.push(`${a} × ${b} = ${a * b}`);
      }
    }
    this.save();
    return { newlyGold, factLabel };
  }

  public recordMonsterKO(): void {
    this.incrementQuest('monsters', 1);
    this.save();
  }

  public recordExerciseMove(): void {
    this.incrementQuest('moves', 1);
    this.save();
  }

  public finishRun(
    earnedCoins: number,
    finalScore: number,
    recordedGhostTrack: GhostSample[],
  ): {
    isNewBest: boolean;
    newlyGoldFacts: string[];
    completedQuests: DailyQuest[];
    totalCoinsAdded: number;
  } {
    let bonusCoins = 0;
    for (const q of this.newlyCompletedQuestsThisRun) {
      bonusCoins += q.rewardCoins;
    }
    const totalCoinsAdded = earnedCoins + bonusCoins;
    this.data.wallet += totalCoinsAdded;

    let isNewBest = false;
    if (finalScore > this.data.bestScore && recordedGhostTrack.length >= 2) {
      this.data.bestScore = finalScore;
      this.data.ghostTrack = recordedGhostTrack;
      isNewBest = true;
    }
    this.save();

    return {
      isNewBest,
      newlyGoldFacts: [...this.newlyGoldThisRun],
      completedQuests: [...this.newlyCompletedQuestsThisRun],
      totalCoinsAdded,
    };
  }

  public getMasteryCount(a: number, b: number): number {
    return this.data.mastery[`${a}x${b}`] ?? 0;
  }

  public getGoldStickerTotal(): number {
    let count = 0;
    for (let a = 1; a <= 9; a++) {
      for (let b = 1; b <= 9; b++) {
        if ((this.data.mastery[`${a}x${b}`] ?? 0) >= 3) count += 1;
      }
    }
    return count;
  }

  public getDailyQuests(): DailyQuest[] {
    this.ensureDailyQuestsFresh();
    return this.data.quests.map((q) => ({ ...q }));
  }

  public hasGhostTrack(): boolean {
    return this.data.ghostTrack.length >= 2;
  }

  public sampleGhostAt(elapsedSec: number): { dist: number; lane: LaneIndex } | null {
    const track = this.data.ghostTrack;
    if (track.length < 2) return null;
    if (elapsedSec <= track[0].t) return { dist: track[0].dist, lane: track[0].lane };
    const last = track[track.length - 1];
    if (elapsedSec >= last.t) return { dist: last.dist, lane: last.lane };

    for (let i = 0; i < track.length - 1; i++) {
      const a = track[i];
      const b = track[i + 1];
      if (elapsedSec >= a.t && elapsedSec <= b.t) {
        const span = Math.max(0.001, b.t - a.t);
        const f = (elapsedSec - a.t) / span;
        return {
          dist: a.dist + (b.dist - a.dist) * f,
          lane: f < 0.5 ? a.lane : b.lane,
        };
      }
    }
    return { dist: last.dist, lane: last.lane };
  }

  private incrementQuest(id: DailyQuest['id'], amount: number): void {
    this.ensureDailyQuestsFresh();
    const q = this.data.quests.find((item) => item.id === id);
    if (!q || q.claimed) return;
    q.progress = Math.min(q.target, q.progress + amount);
    if (q.progress >= q.target && !q.claimed) {
      q.claimed = true;
      this.newlyCompletedQuestsThisRun.push({ ...q });
    }
  }

  private ensureDailyQuestsFresh(): void {
    const today = todayKey();
    if (this.data.questDate !== today || this.data.quests.length !== 3) {
      this.data.questDate = today;
      this.data.quests = createDailyQuests();
      this.save();
    }
  }

  private load(): StoredProgression {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw) as Partial<StoredProgression>;
      const def = defaultState();
      return {
        ...def,
        ...parsed,
        equipped: { ...def.equipped, ...(parsed.equipped ?? {}) },
        unlockedIds: Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds : def.unlockedIds,
        mastery: parsed.mastery ?? {},
        ghostTrack: Array.isArray(parsed.ghostTrack) ? parsed.ghostTrack : [],
        quests: Array.isArray(parsed.quests) ? parsed.quests : def.quests,
      };
    } catch {
      return defaultState();
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }
}
