import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = 'test-results/screenshots';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function boxesOverlap(a: Box, b: Box, margin = 2): boolean {
  return (
    a.x + margin < b.x + b.width &&
    a.x + a.width - margin > b.x &&
    a.y + margin < b.y + b.height &&
    a.y + a.height - margin > b.y
  );
}

async function waitForMenuReady(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#menu-screen')).toHaveClass(/active/, { timeout: 15_000 });
  await expect(page.locator('#canvas-container canvas')).toBeVisible();
}

async function assertWebGLCanvasAlive(page: Page): Promise<void> {
  const canvasInfo = await page.evaluate(() => {
    const canvas = document.querySelector('#canvas-container canvas') as HTMLCanvasElement | null;
    if (!canvas) return null;
    return {
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
    };
  });
  expect(canvasInfo).not.toBeNull();
  expect(canvasInfo!.width).toBeGreaterThan(200);
  expect(canvasInfo!.height).toBeGreaterThan(200);
}

test.describe('Ring Fit Math 3D — Full Gameplay & Multi-Viewport Verification', () => {
  test('Desktop 1920x1080 (Part 1): Menu, Shop Cosmetics, 81-Cell Sticker Album & 4-World Switcher', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) consoleErrors.push(`HTTP ${res.status()}: ${res.url()}`);
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await waitForMenuReady(page);
    await assertWebGLCanvasAlive(page);

    // Verify menu title, classroom controls, Boss Word Problem switch, Daily 3 Quests, 4 Worlds & Raid mode visible
    await expect(page.locator('.menu-title')).toContainText('體感乘法大冒險');
    await expect(page.locator('#toggle-word-problem-boss')).toBeChecked();
    await expect(page.locator('#toggle-quiet-mode')).toBeVisible();
    await expect(page.locator('#toggle-privacy-filter')).toBeChecked();
    await expect(page.locator('#daily-quests-list .quest-pill')).toHaveCount(3);
    await expect(page.locator('#world-selector .seg-btn')).toHaveCount(4);
    await expect(page.locator('#gmode-selector button[data-gmode="raid"]')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01-desktop-menu.png` });

    // Verify 3 Biomes (Canyon, Glacier, Volcano) are immediately unlocked; only Galaxy requires 30 correct answers!
    await expect(page.locator('#world-selector button[data-world="canyon"]')).not.toHaveClass(/locked/);
    await expect(page.locator('#world-selector button[data-world="glacier"]')).not.toHaveClass(/locked/);
    await expect(page.locator('#world-selector button[data-world="volcano"]')).not.toHaveClass(/locked/);
    await expect(page.locator('#world-selector button[data-world="galaxy"]')).toHaveClass(/locked/);
    await expect(page.locator('#world-selector button[data-world="galaxy"]')).toContainText('30');

    // Switch seamlessly between Glacier & Volcano before Teacher Unlock
    await page.locator('#world-selector button[data-world="glacier"]').click();
    await expect(page.locator('#world-selector button[data-world="glacier"]')).toHaveClass(/active/);
    await page.locator('#world-selector button[data-world="volcano"]').click();
    await expect(page.locator('#world-selector button[data-world="volcano"]')).toHaveClass(/active/);
    await page.locator('#world-selector button[data-world="canyon"]').click();
    await expect(page.locator('#world-selector button[data-world="canyon"]')).toHaveClass(/active/);

    // #1 Coin Cosmetics Shop: open, buy Lightning Hair (80 coins from 90), enable Teacher Unlock-All, equip Crown
    await page.locator('#btn-open-shop').click();
    await expect(page.locator('#shop-overlay')).toHaveClass(/active/);
    await page.locator('button[data-shop-item="flame:lightning"]').click();
    await expect(page.locator('#shop-wallet')).toHaveText('10');
    await page.locator('#btn-teacher-unlock').click();
    await page.locator('button[data-shop-item="gear:crown"]').click();
    await page.waitForTimeout(240);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01b-desktop-shop.png` });
    await page.locator('#btn-close-shop').click();
    await expect(page.locator('#shop-overlay')).not.toHaveClass(/active/);

    // #2 81-Cell Multiplication Sticker Album modal check
    await page.locator('#btn-open-album').click();
    await expect(page.locator('#album-overlay')).toHaveClass(/active/);
    await expect(page.locator('#album-grid .album-cell')).toHaveCount(81);
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01c-desktop-album.png` });
    await page.locator('#btn-close-album').click();
    await expect(page.locator('#album-overlay')).not.toHaveClass(/active/);

    // After Teacher Unlock-All, Galaxy is also unlocked
    await page.locator('#world-selector button[data-world="galaxy"]').click();
    await expect(page.locator('#world-selector button[data-world="galaxy"]')).toHaveClass(/active/);
    await page.locator('#world-selector button[data-world="canyon"]').click();
    await expect(page.locator('#world-selector button[data-world="canyon"]')).toHaveClass(/active/);

    expect(consoleErrors).toEqual([]);
  });

  test('Desktop 1920x1080 (Part 2): HUD Quiz, Ring Blast, x5 Rainbow Resonance, Wrong Remediation & Dual Report Card', async ({
    page,
  }) => {
    test.setTimeout(210_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) consoleErrors.push(`HTTP ${res.status()}: ${res.url()}`);
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await waitForMenuReady(page);
    await assertWebGLCanvasAlive(page);

    // Select Intermediate tier, toggle Quiet Mode & Start via Keyboard/Touch fallback button
    await page.locator('#tier-selector button[data-tier="intermediate"]').click();
    await page.locator('#toggle-quiet-mode').check();
    await page.locator('#btn-start-fallback').click();

    // Stage 1: Must land on Position Recognition, Auto-Calibration & Dual-Threshold Confirmation screen first!
    await expect(page.locator('#calibration-screen')).toHaveClass(/active/);
    await expect(page.locator('#calib-setup-panel')).toBeVisible();
    await expect(page.locator('#calib-preview-canvas')).toBeVisible();
    await expect(page.locator('#calib-check-pos')).toHaveClass(/ok/);
    await expect(page.locator('#calib-check-height')).toHaveClass(/ok/);
    await expect(page.locator('#calib-check-thresh')).toHaveClass(/ok/);
    await expect(page.locator('#calib-countdown-panel')).toBeHidden();
    const calibPhase = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().phase);
    expect(calibPhase).toBe('calibrating');
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01d-desktop-calibration-setup.png` });

    // Stage 2: Click Confirm -> Starts 3-Second Countdown (3 -> 2 -> 1) before Gameplay!
    await page.locator('#btn-confirm-calib').click();
    await expect(page.locator('#calib-countdown-panel')).toBeVisible();
    await expect(page.locator('#calib-setup-panel')).toBeHidden();
    const countdownPhase = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().phase);
    expect(countdownPhase).toBe('countdown');
    await page.waitForTimeout(180);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01e-desktop-start-countdown.png` });

    // Complete 3-second countdown and enter active gameplay
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.skipCountdownNow());
    await expect(page.locator('#calibration-screen')).not.toHaveClass(/active/);
    await expect(page.locator('#game-hud')).toHaveClass(/visible/);
    await expect(page.locator('.route-progress-row')).toBeVisible();
    await expect(page.locator('#btn-ring-blast')).toBeVisible();
    await expect(page.locator('#btn-hud-quiet')).toHaveClass(/active/);
    await expect(page.locator('#btn-hud-privacy')).toHaveClass(/active/);

    // Verify FPS/Draw Calls HUD is hidden by default, toggles with F key, and Draw Calls < 60!
    await expect(page.locator('#perf-debug-badge')).toBeHidden();
    await page.keyboard.press('KeyF');
    await expect(page.locator('#perf-debug-badge')).toBeVisible();
    await page.waitForTimeout(360);
    await expect(page.locator('#perf-debug-badge')).toContainText('FPS');
    await expect(page.locator('#perf-debug-badge')).toContainText('Calls');

    const renderStats = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getRenderStats());
    expect(renderStats).toBeTruthy();
    expect(renderStats!.calls).toBeGreaterThan(5);
    expect(renderStats!.calls).toBeLessThan(60);

    // Verify Graphics Quality Toggle pill cycles High -> Balanced -> School PC -> High
    await expect(page.locator('#btn-hud-quality')).toContainText('高畫質');
    await page.locator('#btn-hud-quality').click();
    await expect(page.locator('#btn-hud-quality')).toContainText('平衡');
    await page.locator('#btn-hud-quality').click();
    await expect(page.locator('#btn-hud-quality')).toContainText('課室電腦');
    await page.locator('#btn-hud-quality').click();
    await expect(page.locator('#btn-hud-quality')).toContainText('高畫質');

    // Verify Left & Right Side-Flank Little Monster Hand-Swipe Combat!
    const beforeSideKo = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().monstersDefeated ?? 0);
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnSideMonsterNow('left'));
    await page.keyboard.press('KeyQ');
    await expect
      .poll(() => page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().monstersDefeated ?? 0), { timeout: 5000 })
      .toBeGreaterThanOrEqual(beforeSideKo + 1);

    const afterLeftKo = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().monstersDefeated ?? 0);
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnSideMonsterNow('right'));
    await page.waitForTimeout(160);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/02a-desktop-side-monster-fps.png` });
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnSideMonsterNow('right'));
    await page.keyboard.press('KeyR');
    await expect
      .poll(() => page.evaluate(() => window.__RING_FIT_DEBUG__?.getState().monstersDefeated ?? 0), { timeout: 5000 })
      .toBeGreaterThanOrEqual(afterLeftKo + 1);

    // Hide perf badge again with F key before clean HUD overlap checks
    await page.keyboard.press('KeyF');
    await expect(page.locator('#perf-debug-badge')).toBeHidden();

    // Simulate keyboard movement (left, right, jump, squat, sprint)
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    await page.waitForTimeout(200);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ShiftLeft');
    await page.waitForTimeout(200);

    // Spawn 3D Track Monster + Golden Spring High-Jump Pad + Quiz Gate & capture action shot!
    await page.evaluate(() => {
      window.__RING_FIT_DEBUG__?.spawnMonsterNow(0);
      window.__RING_FIT_DEBUG__?.spawnSpringHighJumpNow(2);
      window.__RING_FIT_DEBUG__?.spawnQuizNow(false);
    });
    await expect(page.locator('#quiz-banner')).toBeVisible();
    await page.waitForTimeout(280);

    const quizRenderStats = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getRenderStats());
    expect(quizRenderStats!.calls).toBeLessThan(60);

    const statsBox = await page.locator('.hud-stats-panel').boundingBox();
    const quizBox = await page.locator('#quiz-banner').boundingBox();
    const arBox = await page.locator('#ar-preview-card').boundingBox();
    expect(statsBox && quizBox && arBox).toBeTruthy();
    expect(boxesOverlap(statsBox!, quizBox!)).toBe(false);
    expect(boxesOverlap(quizBox!, arBox!)).toBe(false);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/02-desktop-hud-quiz.png` });

    // #3 & #10 Answer 5 questions correctly -> Fever (x3) -> Rainbow Resonance (x5) + Fire Ring Blast!
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        window.__RING_FIT_DEBUG__?.spawnQuizNow(false);
        window.__RING_FIT_DEBUG__?.resolveCurrentGate(true);
      });
      await page.waitForTimeout(140);
    }

    const afterCorrectState = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getState());
    expect(afterCorrectState?.streak).toBe(5);
    expect(afterCorrectState?.comboTier).toBe(5);
    expect(afterCorrectState?.feverActive).toBe(true);
    expect(afterCorrectState?.score).toBeGreaterThan(700);
    await expect(page.locator('#hud-streak-chip')).toHaveClass(/rainbow/);

    await page.evaluate(() => window.__RING_FIT_DEBUG__?.fireRingBlastNow());
    await page.waitForTimeout(160);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03-desktop-fever-surge.png` });

    // Verify Boss Word Problem Gate (life scenario + guaranteed a+b add-vs-multiply trap!)
    const bossQ = await page.evaluate(() => {
      window.__RING_FIT_DEBUG__?.triggerBossNow();
      return window.__RING_FIT_DEBUG__?.spawnQuizNow(true);
    });
    expect(bossQ?.isWordProblem).toBe(true);
    expect(bossQ?.prompt).toContain('每');
    expect(bossQ?.choices).toContain(bossQ!.a + bossQ!.b);
    await expect(page.locator('#quiz-banner')).toHaveClass(/word-problem/);
    await page.waitForTimeout(240);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03b-desktop-boss-word-problem.png` });

    // Trigger Wrong Answer on Boss Word Problem -> verify visual diagram + 2-MC-question + explanation flow!
    await page.evaluate(() => {
      window.__RING_FIT_DEBUG__?.resolveCurrentGate(false);
    });
    await expect(page.locator('#teaching-overlay')).toHaveClass(/active/);
    await expect(page.locator('#rem-visual-diagram')).toBeVisible();
    await expect(page.locator('#rem-badge')).toContainText('1 / 2');
    await page.waitForTimeout(280);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/04a-desktop-wrong-mc-step1.png` });

    // Complete Question 1 -> advances to Question 2
    await page.locator('#rem-options button[data-correct="true"]').click();
    await expect(page.locator('#rem-badge')).toContainText('2 / 2');
    // Complete Question 2 -> reveals concise text explanation + Continue button
    await page.locator('#rem-options button[data-correct="true"]').click();
    await expect(page.locator('#rem-explain-panel')).toBeVisible();
    await expect(page.locator('#btn-teaching-continue')).toBeVisible();
    await page.waitForTimeout(280);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/04b-desktop-wrong-explanation.png` });

    // Click Continue -> smoothly resumes playing!
    await page.locator('#btn-teaching-continue').click();
    await expect(page.locator('#teaching-overlay')).not.toHaveClass(/active/);

    // Verify 2nd Boss Word Problem is an ADDITION word problem (to test add vs multiply distinction!)
    const bossAddQ = await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnQuizNow(true));
    expect(bossAddQ?.operation).toBe('add');
    expect(bossAddQ?.prompt).toContain('再加多');

    // Switch live in-game to Glacier, Volcano & Starlight/Galaxy biomes -> assert < 60 Draw Calls & capture shots!
    await page.evaluate(async () => {
      window.__RING_FIT_DEBUG__?.selectWorld('glacier');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const glacierStats = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getRenderStats());
    expect(glacierStats!.calls).toBeLessThan(60);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01f-desktop-glacier-biome.png` });

    await page.evaluate(async () => {
      window.__RING_FIT_DEBUG__?.selectWorld('volcano');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const volcanoStats = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getRenderStats());
    expect(volcanoStats!.calls).toBeLessThan(60);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01g-desktop-volcano-biome.png` });

    // Unlock & preview upgraded Starlight / Galaxy Track (Super Mario Galaxy x Ring Fit)!
    await page.evaluate(async () => {
      localStorage.setItem('rfm3d_v2_teacher_unlock', '1');
      // Force select galaxy via ProgressionManager reload or direct teacher unlock button
      document.getElementById('btn-teacher-unlock')?.click();
      window.__RING_FIT_DEBUG__?.selectWorld('galaxy');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const galaxyStats = await page.evaluate(() => window.__RING_FIT_DEBUG__?.getRenderStats());
    expect(galaxyStats!.calls).toBeLessThan(60);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01h-desktop-galaxy-biome.png` });

    // Switch back to Canyon & trigger Boss Defeat -> Gold Coin Shower -> 彩雲聖若瑟小學 3D School Finish Line!
    await page.evaluate(() => {
      window.__RING_FIT_DEBUG__?.selectWorld('canyon');
      window.__RING_FIT_DEBUG__?.triggerSchoolFinishNow();
    });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03c-desktop-school-finish.png` });

    // Verify mistake fact was recorded and end report card displays dual badges + progression highlights cleanly
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.finishGameNow());
    await expect(page.locator('#result-screen')).toHaveClass(/active/);
    await expect(page.locator('.dim-math')).toBeVisible();
    await expect(page.locator('.dim-fitness')).toBeVisible();
    await expect(page.locator('.chip-review').first()).toBeVisible();
    await expect(page.locator('#result-progression-strip .prog-badge').first()).toBeVisible();
    await page.waitForTimeout(320);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/05-desktop-result-report.png` });

    expect(consoleErrors).toEqual([]);
  });

  test('iPad Landscape (1024x768): Menu, Calibration, HUD Quiz & Touch Controls Non-Overlapping', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await waitForMenuReady(page);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/06-ipad-landscape-menu.png` });

    await page.locator('#btn-start-fallback').click();
    await expect(page.locator('#calib-setup-panel')).toBeVisible();
    await page.locator('#btn-confirm-calib').click();
    await expect(page.locator('#calib-countdown-panel')).toBeVisible();
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.skipCountdownNow());
    await expect(page.locator('#game-hud')).toHaveClass(/visible/);
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnQuizNow(false));
    await expect(page.locator('#quiz-banner')).toBeVisible();
    await page.waitForTimeout(350);

    const quizBox = await page.locator('#quiz-banner').boundingBox();
    const touchBox = await page.locator('#touch-controls').boundingBox();
    const arBox = await page.locator('#ar-preview-card').boundingBox();
    expect(quizBox && touchBox && arBox).toBeTruthy();
    expect(boxesOverlap(quizBox!, touchBox!)).toBe(false);
    expect(boxesOverlap(quizBox!, arBox!)).toBe(false);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/07-ipad-landscape-hud.png` });
  });

  test('iPad Portrait (768x1024): HUD Quiz, Visual Array Teaching Popup & Result Card', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await waitForMenuReady(page);
    await page.locator('#btn-start-fallback').click();
    await expect(page.locator('#calib-setup-panel')).toBeVisible();
    await page.locator('#btn-confirm-calib').click();
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.skipCountdownNow());
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnQuizNow(false));
    await expect(page.locator('#quiz-banner')).toBeVisible();
    await page.waitForTimeout(350);

    const statsBox = await page.locator('.hud-stats-panel').boundingBox();
    const quizBox = await page.locator('#quiz-banner').boundingBox();
    const touchBox = await page.locator('#touch-controls').boundingBox();
    expect(statsBox && quizBox && touchBox).toBeTruthy();
    expect(boxesOverlap(statsBox!, quizBox!)).toBe(false);
    expect(boxesOverlap(quizBox!, touchBox!)).toBe(false);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/08-ipad-portrait-hud.png` });

    await page.evaluate(() => window.__RING_FIT_DEBUG__?.resolveCurrentGate(false));
    await expect(page.locator('#teaching-overlay')).toHaveClass(/active/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/09-ipad-portrait-teaching.png` });
  });

  test('Mobile Portrait (390x844): Menu, Calibration, HUD Quiz Board & End Result Responsive Fit', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForMenuReady(page);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10-mobile-menu.png` });

    await page.locator('#btn-start-fallback').click();
    await expect(page.locator('#calib-setup-panel')).toBeVisible();
    await page.waitForTimeout(240);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10b-mobile-calibration-setup.png` });
    await page.locator('#btn-confirm-calib').click();
    await expect(page.locator('#calib-countdown-panel')).toBeVisible();
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.skipCountdownNow());
    await expect(page.locator('#game-hud')).toHaveClass(/visible/);
    await page.evaluate(() => window.__RING_FIT_DEBUG__?.spawnQuizNow(false));
    await expect(page.locator('#quiz-banner')).toBeVisible();
    await page.waitForTimeout(350);

    const quizBox = await page.locator('#quiz-banner').boundingBox();
    const telemetryBox = await page.locator('.telemetry-card').boundingBox();
    const touchBox = await page.locator('#touch-controls').boundingBox();
    expect(quizBox && telemetryBox && touchBox).toBeTruthy();
    expect(boxesOverlap(quizBox!, telemetryBox!)).toBe(false);
    expect(boxesOverlap(quizBox!, touchBox!)).toBe(false);
    expect(quizBox!.x + quizBox!.width).toBeLessThanOrEqual(392);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/11-mobile-hud.png` });

    await page.evaluate(() => window.__RING_FIT_DEBUG__?.finishGameNow());
    await expect(page.locator('#result-screen')).toHaveClass(/active/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/12-mobile-result.png` });
  });
});
