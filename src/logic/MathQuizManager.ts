export type DifficultyTier = 'basic' | 'intermediate' | 'advanced' | 'all';
export type QuestionMode = 'standard' | 'reverse';

export interface RemediationStep {
  badge: string;
  prompt: string;
  options: Array<{ label: string; isCorrect: boolean }>;
}

export interface RemediationPlan {
  step1: RemediationStep;
  step2: RemediationStep;
  equation: string;
  textExplanation: string;
}

export interface MathQuestion {
  id: number;
  a: number;
  b: number;
  product: number;
  mode: QuestionMode;
  prompt: string;
  speechText?: string;
  fullEquation: string;
  explanation: string;
  correctValue: number;
  choices: [number, number, number];
  correctLane: 0 | 1 | 2;
  isReview: boolean;
  isBossUltimate: boolean;
  isWordProblem: boolean;
  scenario?: WordProblemScenario;
}

interface MistakeEntry {
  a: number;
  b: number;
  weight: number;
}

export interface WordProblemScenario {
  emoji: string;
  container: string;
  item: string;
  unit: string;
  verb: string;
}

const WORD_PROBLEM_SCENARIOS: readonly WordProblemScenario[] = [
  { emoji: '🍩', container: '盒', item: '冬甩', unit: '個', verb: '買' },
  { emoji: '🥧', container: '盒', item: '蛋撻', unit: '個', verb: '買' },
  { emoji: '⭐', container: '排', item: '貼紙', unit: '張', verb: '儲' },
  { emoji: '✏️', container: '盒', item: '鉛筆', unit: '支', verb: '買' },
  { emoji: '🍎', container: '袋', item: '蘋果', unit: '個', verb: '買' },
  { emoji: '🧁', container: '盤', item: '蛋糕', unit: '件', verb: '焗' },
  { emoji: '🍪', container: '包', item: '曲奇', unit: '塊', verb: '開' },
  { emoji: '🧃', container: '排', item: '果汁', unit: '盒', verb: '買' },
  { emoji: '🎈', container: '束', item: '氣球', unit: '個', verb: '拎' },
  { emoji: '🚗', container: '箱', item: '玩具車', unit: '架', verb: '收' },
];

const TIER_BASES: Record<DifficultyTier, number[]> = {
  basic: [2, 5, 10],
  intermediate: [3, 4, 6],
  advanced: [7, 8, 9],
  all: [1, 2, 3, 4, 5, 6, 7, 8, 9],
};

/**
 * Single-digit multiplication pedagogy engine with:
 * - Tiered difficulty pools (Basic 2/5/10, Intermediate 3/4/6, Advanced 7/8/9, All 1-9)
 * - Standard product & Reverse fill-in-the-blank modes
 * - Optional Ultra-Short Life Word Problems on Boss gates (explicitly pairing a+b add-vs-multiply trap)
 * - Pedagogical distractors (adjacent multiples, a+b confusion, common slips)
 * - Weighted mistake review pool including commutative pairs (a×b & b×a)
 */
export class MathQuizManager {
  private tier: DifficultyTier = 'basic';
  private mode: QuestionMode = 'standard';
  private wordProblemBoss = true;
  private questionCounter = 0;
  private lastKey = '';
  private lastScenarioIdx = -1;
  private mistakePool: MistakeEntry[] = [];
  private reviewFactsMap: Map<string, { a: number; b: number; wrongCount: number }> = new Map();

  public totalAnswered = 0;
  public totalCorrect = 0;

  public configure(tier: DifficultyTier, mode: QuestionMode, wordProblemBoss = this.wordProblemBoss): void {
    this.tier = tier;
    this.mode = mode;
    this.wordProblemBoss = wordProblemBoss;
  }

  public resetSession(): void {
    this.questionCounter = 0;
    this.lastKey = '';
    this.lastScenarioIdx = -1;
    this.mistakePool = [];
    this.reviewFactsMap.clear();
    this.totalAnswered = 0;
    this.totalCorrect = 0;
  }

  public nextQuestion(isBossUltimate = false): MathQuestion {
    this.questionCounter += 1;
    let a = 2;
    let b = 3;
    let isReview = false;

    // 48% chance to pull from weighted mistake review pool when non-empty
    if (this.mistakePool.length > 0 && Math.random() < 0.48) {
      const picked = this.pickFromMistakePool();
      if (picked) {
        a = picked.a;
        b = picked.b;
        isReview = true;
      }
    }

    if (!isReview) {
      const pair = this.generateFreshPair(isBossUltimate);
      a = pair.a;
      b = pair.b;
    }

    const isWordProblem = isBossUltimate && this.wordProblemBoss;
    const product = a * b;
    const correctValue = this.mode === 'standard' ? product : b;
    const distractors = this.buildScientificDistractors(a, b, product, this.mode, isWordProblem);

    const rawChoices = [correctValue, distractors[0], distractors[1]];
    // Fisher-Yates shuffle for fair lane distribution
    for (let i = rawChoices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rawChoices[i], rawChoices[j]] = [rawChoices[j], rawChoices[i]];
    }

    const correctLane = rawChoices.indexOf(correctValue) as 0 | 1 | 2;
    let prompt = this.mode === 'standard' ? `${a} × ${b} = ?` : `${a} × ? = ${product}`;
    let speechText: string | undefined;
    let scenario: WordProblemScenario | undefined;

    if (isWordProblem) {
      scenario = this.pickWordProblemScenario();
      if (this.mode === 'standard') {
        prompt = `${scenario.emoji} 每${scenario.container}${scenario.item}有 ${a} ${scenario.unit}，${scenario.verb} ${b} ${scenario.container}共有幾多${scenario.unit}？`;
        speechText = `每${scenario.container}${scenario.item}有 ${a} ${scenario.unit}，${scenario.verb} ${b} ${scenario.container}共有幾多${scenario.unit}？`;
      } else {
        prompt = `${scenario.emoji} 每${scenario.container}${scenario.item}有 ${a} ${scenario.unit}，要${scenario.verb}幾多${scenario.container}先夠 ${product} ${scenario.unit}？`;
        speechText = `每${scenario.container}${scenario.item}有 ${a} ${scenario.unit}，要${scenario.verb}幾多${scenario.container}先夠 ${product} ${scenario.unit}？`;
      }
    }

    const fullEquation = `${a} × ${b} = ${product}`;
    const explanation =
      this.mode === 'standard'
        ? `${a} 行 × 每行 ${b} 粒金幣，數一數一共有 ${product} 粒！`
        : `${product} 粒金幣排成 ${a} 行，每行有 ${b} 粒，所以空格係 ${b}！`;

    this.lastKey = `${a}x${b}`;

    return {
      id: this.questionCounter,
      a,
      b,
      product,
      mode: this.mode,
      prompt,
      speechText,
      fullEquation,
      explanation,
      correctValue,
      choices: [rawChoices[0], rawChoices[1], rawChoices[2]],
      correctLane,
      isReview,
      isBossUltimate,
      isWordProblem,
      scenario,
    };
  }

  public recordOutcome(question: MathQuestion, isCorrect: boolean): void {
    this.totalAnswered += 1;
    if (isCorrect) {
      this.totalCorrect += 1;
      // Decay mistake weight if mastered
      for (const entry of this.mistakePool) {
        if ((entry.a === question.a && entry.b === question.b) || (entry.a === question.b && entry.b === question.a)) {
          entry.weight = Math.max(0, entry.weight - 1);
        }
      }
      this.mistakePool = this.mistakePool.filter((e) => e.weight > 0);
    } else {
      this.addMistake(question.a, question.b);
      // Also enqueue commutative pair (e.g. 4 × 3 for 3 × 4) when both factors fit single-digit scope
      if (question.a !== question.b && question.b <= 9 && question.a <= 9) {
        this.addMistake(question.b, question.a);
      }

      const canonicalA = Math.min(question.a, question.b);
      const canonicalB = Math.max(question.a, question.b);
      const factKey = `${canonicalA} × ${canonicalB} = ${canonicalA * canonicalB}`;
      const existing = this.reviewFactsMap.get(factKey);
      if (existing) {
        existing.wrongCount += 1;
      } else {
        this.reviewFactsMap.set(factKey, { a: canonicalA, b: canonicalB, wrongCount: 1 });
      }
    }
  }

  public getAccuracyPercent(): number {
    if (this.totalAnswered === 0) return 100;
    return Math.round((this.totalCorrect / this.totalAnswered) * 100);
  }

  public getReviewFacts(): string[] {
    return Array.from(this.reviewFactsMap.entries())
      .sort((a, b) => b[1].wrongCount - a[1].wrongCount)
      .map(([label]) => label);
  }

  public getMistakePoolSize(): number {
    return this.mistakePool.length;
  }

  /**
   * Builds a calm, clutter-free 2-step multiple-choice remediation flow
   * followed by a concise text explanation so students genuinely master missed facts.
   */
  public buildRemediationPlan(question: MathQuestion): RemediationPlan {
    const { a, b, product, mode } = question;
    const shuffle = <T>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    // Step 1: Conceptual / scaffold multiple-choice question
    let step1: RemediationStep;
    if (question.isWordProblem && question.scenario && mode === 'standard') {
      const s = question.scenario;
      step1 = {
        badge: '第 1 / 2 題・辨認乘定加！',
        prompt: `${s.emoji} 每${s.container}${s.item}有 ${a} ${s.unit}，共 ${b} ${s.container}，應該用邊條算式？`,
        options: shuffle([
          { label: `${a} × ${b}（乘數）`, isCorrect: true },
          { label: `${a} + ${b}（加數）`, isCorrect: false },
          { label: `${a} × ${Math.max(1, b - 1)}`, isCorrect: false },
        ]),
      };
    } else if (b > 1) {
      const prevProd = a * (b - 1);
      const wrong1 = b !== a ? b : a + 2;
      const wrong2 = a !== 1 && wrong1 !== 1 ? 1 : a + 1;
      step1 = {
        badge: '第 1 / 2 題・拆步小提示',
        prompt: `已知 ${a} × ${b - 1} = ${prevProd}，咁 ${a} × ${b} 要再加幾多？`,
        options: shuffle([
          { label: `再加 ${a}`, isCorrect: true },
          { label: `再加 ${wrong1}`, isCorrect: false },
          { label: `再加 ${wrong2}`, isCorrect: false },
        ]),
      };
    } else {
      const w1 = a + 1;
      const w2 = a === 2 ? 4 : 2;
      step1 = {
        badge: '第 1 / 2 題・概念小提示',
        prompt: `${a} × 1 代表有 1 組 ${a}，一共係幾多？`,
        options: shuffle([
          { label: `${a}`, isCorrect: true },
          { label: `${w1}`, isCorrect: false },
          { label: `${w2}`, isCorrect: false },
        ]),
      };
    }

    // Step 2: Retry the original multiplication / word-problem question
    const step2: RemediationStep = {
      badge: '第 2 / 2 題・再挑戰一次！',
      prompt: question.prompt,
      options: shuffle(
        question.choices.map((val) => ({
          label: String(val),
          isCorrect: val === question.correctValue,
        })),
      ),
    };

    const textExplanation =
      question.isWordProblem && question.scenario && mode === 'standard'
        ? `記實口訣！「每${question.scenario.container}有 ${a} ${question.scenario.unit}、共 ${b} ${question.scenario.container}」即係 ${b} 個 ${a} 連加，要用乘數 ${a} × ${b} = ${product}，唔好用加數（${a} + ${b} = ${a + b}）呀！`
        : mode === 'standard'
          ? b > 1
            ? `因為 ${a} × ${b - 1} = ${a * (b - 1)}，再加多 1 個 ${a}（${a * (b - 1)} + ${a} = ${product}），所以 ${a} × ${b} = ${product}！`
            : `任何數乘以 1 都等於自己，所以 ${a} × 1 = ${product}！`
          : `因為 ${a} × ${b} = ${product}（即 ${b} 個 ${a} 相加），所以空格答案係 ${b}！`;

    return {
      step1,
      step2,
      equation: `${a} × ${b} = ${product}`,
      textExplanation,
    };
  }

  private pickWordProblemScenario(): WordProblemScenario {
    let idx = Math.floor(Math.random() * WORD_PROBLEM_SCENARIOS.length);
    if (idx === this.lastScenarioIdx) {
      idx = (idx + 1) % WORD_PROBLEM_SCENARIOS.length;
    }
    this.lastScenarioIdx = idx;
    return WORD_PROBLEM_SCENARIOS[idx];
  }

  private addMistake(a: number, b: number): void {
    const existing = this.mistakePool.find((e) => e.a === a && e.b === b);
    if (existing) {
      existing.weight = Math.min(5, existing.weight + 2);
    } else {
      this.mistakePool.push({ a, b, weight: 3 });
    }
  }

  private pickFromMistakePool(): MistakeEntry | null {
    const candidates = this.mistakePool.filter((e) => `${e.a}x${e.b}` !== this.lastKey);
    const pool = candidates.length > 0 ? candidates : this.mistakePool;
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    if (totalWeight <= 0) return null;

    let r = Math.random() * totalWeight;
    for (const item of pool) {
      r -= item.weight;
      if (r <= 0) return item;
    }
    return pool[0] ?? null;
  }

  private generateFreshPair(isBossUltimate: boolean): { a: number; b: number } {
    const bases = TIER_BASES[this.tier];
    const minOther = isBossUltimate ? 4 : this.tier === 'advanced' ? 3 : 2;
    const maxOther = 9;

    for (let attempt = 0; attempt < 15; attempt++) {
      const base = bases[Math.floor(Math.random() * bases.length)];
      const other = minOther + Math.floor(Math.random() * (maxOther - minOther + 1));
      const flip = base !== 10 && Math.random() < 0.45;
      const a = flip ? other : base;
      const b = flip ? base : other;
      if (`${a}x${b}` !== this.lastKey) {
        return { a, b };
      }
    }
    const fallbackA = bases[0];
    return { a: fallbackA, b: 4 };
  }

  private buildScientificDistractors(
    a: number,
    b: number,
    product: number,
    mode: QuestionMode,
    isWordProblem = false,
  ): [number, number] {
    const correct = mode === 'standard' ? product : b;

    // Boss Word Problem pedagogy: explicitly retain a + b (add-vs-multiply trap) paired with an adjacent multiple!
    if (isWordProblem && mode === 'standard') {
      const sumTrap = a + b;
      const adjCandidates = [
        b > 1 ? a * (b - 1) : a * (b + 2),
        a * (b + 1),
        a > 1 ? (a - 1) * b : (a + 2) * b,
        (a + 1) * b,
      ].filter((v) => v > 0 && v !== correct && v !== sumTrap);
      const second = adjCandidates[Math.floor(Math.random() * adjCandidates.length)] ?? correct + a;
      if (sumTrap > 0 && sumTrap !== correct) {
        return [sumTrap, second];
      }
    }

    const candidates: number[] = [];

    if (mode === 'standard') {
      // 1. Adjacent multiples a*(b±1) and (a±1)*b
      if (b > 1) candidates.push(a * (b - 1));
      candidates.push(a * (b + 1));
      if (a > 1) candidates.push((a - 1) * b);
      candidates.push((a + 1) * b);
      // 2. Classic multiplication vs addition confusion (a + b)
      candidates.push(a + b);
      // 3. Common times-table slips (off by ±2 or ±10)
      if (product > 10) candidates.push(product - 10);
      candidates.push(product + 10);
      if (product > 2) candidates.push(product - 2);
      candidates.push(product + 2);
    } else {
      // Reverse mode: a × ? = product (correct is b)
      if (b > 1) candidates.push(b - 1);
      candidates.push(b + 1);
      if (b > 2) candidates.push(b - 2);
      candidates.push(b + 2);
      if (a !== b && a <= 10) candidates.push(a);
      candidates.push(b + 3);
    }

    const unique: number[] = [];
    for (const c of candidates) {
      if (c > 0 && c !== correct && !unique.includes(c)) {
        unique.push(c);
      }
    }

    // Shuffle top pedagogical distractors slightly while keeping adjacent multiples prioritized
    const topPool = unique.slice(0, 5);
    for (let i = topPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [topPool[i], topPool[j]] = [topPool[j], topPool[i]];
    }

    const first = topPool[0] ?? correct + 1;
    let second = topPool[1] ?? correct + 2;
    if (second === first) second = correct + 3;

    return [first, second];
  }
}
