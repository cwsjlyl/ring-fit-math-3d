import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  size: number;
  age: number;
  life: number;
  gravity: number;
}

interface FloatingPixelBadge {
  spriteIndex: 0 | 1 | 2 | 3; // 0: Star, 1: Flame, 2: Bolt, 3: Crown
  label: string;
  x: number;
  y: number;
  vy: number;
  age: number;
  life: number;
  scale: number;
}

const MAX_PARTICLES = 240;

/**
 * Orchestrates game feel & required visual effects:
 * (1) 2D Dynamic Lighting Canvas layer + 3D dynamic point lights + pixelated combo badges
 * (2) Camera screen shake + 0.18s hit-stop + FOV sprint stretch
 * (3) Pooled 3D InstancedMesh particle bursts (dust, coin stars, gate confetti, fever flames)
 */
export class JuiceManager {
  private readonly lightingCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private pixelBadgeImage: HTMLImageElement | null = null;

  // 3D particle instanced mesh
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.MeshBasicMaterial;
  private readonly particles: Particle[] = [];
  private readonly dummy = new THREE.Object3D();

  // 3D Dynamic Point Lights
  public readonly playerAuraLight: THREE.PointLight;
  public readonly burstLight: THREE.PointLight;
  private burstLightIntensity = 0;

  // Screen shake, hit-stop, FOV boost & rhythmic camera bob
  private shakeTrauma = 0;
  public hitStopTimer = 0;
  private fovBoost = 0;
  private sprintSurgeTimer = 0;
  private camBobPhase = 0;
  private flashAlpha = 0;
  private flashColor = '#fff7cc';

  // Floating pixelated retro badges on 2D canvas
  private readonly badges: FloatingPixelBadge[] = [];

  constructor(scene: THREE.Scene, lightingCanvas: HTMLCanvasElement) {
    this.lightingCanvas = lightingCanvas;
    const ctx = lightingCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D lighting canvas context');
    }
    this.ctx = ctx;

    // 3D Dynamic Point Lights
    this.playerAuraLight = new THREE.PointLight(0xffb703, 0, 10, 1.8);
    this.playerAuraLight.position.set(0, 1.5, 0);
    scene.add(this.playerAuraLight);

    this.burstLight = new THREE.PointLight(0x38bdf8, 0, 16, 1.5);
    this.burstLight.position.set(0, 2.5, -2);
    scene.add(this.burstLight);

    // Pooled 3D Particle InstancedMesh
    this.particleGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color(0xffffff),
        size: 1,
        age: 0,
        life: 0.5,
        gravity: -9.8,
      });
      this.particleMesh.setMatrixAt(i, zeroMatrix);
      this.particleMesh.setColorAt(i, white);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    scene.add(this.particleMesh);
    this.resize();
  }

  public setPixelBadgeImage(img: HTMLImageElement | null): void {
    this.pixelBadgeImage = img;
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.lightingCanvas.width = Math.max(1, Math.floor(w * dpr));
    this.lightingCanvas.height = Math.max(1, Math.floor(h * dpr));
    this.lightingCanvas.style.width = `${w}px`;
    this.lightingCanvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public addShake(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  public getSprintSurgeMultiplier(): number {
    return this.sprintSurgeTimer > 0 ? 1.42 : 1.0;
  }

  public triggerCorrectGate(worldPos: THREE.Vector3, streak: number, isFever: boolean): void {
    // Required 0.18s impact hit-stop + wide FOV sprint stretch
    this.hitStopTimer = 0.18;
    this.fovBoost = 15;
    this.sprintSurgeTimer = 1.65;
    this.addShake(0.55);
    this.flashAlpha = 0.42;
    this.flashColor = isFever ? '#fde047' : '#a7f3d0';

    this.burstLight.position.set(worldPos.x, 2.2, worldPos.z);
    this.burstLight.color.setHex(isFever ? 0xffb703 : 0x34d399);
    this.burstLightIntensity = 12;

    this.spawnGateConfetti(worldPos);
    this.spawnPixelBadge(
      isFever ? 1 : streak >= 2 ? 2 : 0,
      isFever ? `FEVER ×${streak}!` : `答啱 ×${streak}`,
    );
  }

  public triggerWrongGate(worldPos: THREE.Vector3): void {
    this.addShake(0.45);
    this.flashAlpha = 0.25;
    this.flashColor = '#fca5a5';
    this.burstLight.position.set(worldPos.x, 2, worldPos.z);
    this.burstLight.color.setHex(0xfb7185);
    this.burstLightIntensity = 7;
    this.spawnBurst(worldPos, 16, [0xfb7185, 0xfbbf24, 0xfef08a], 6, 0.55, -8);
  }

  public triggerMonsterSmash(worldPos: THREE.Vector3): void {
    this.hitStopTimer = 0.08;
    this.fovBoost = 11;
    this.sprintSurgeTimer = Math.max(this.sprintSurgeTimer, 0.9);
    this.addShake(0.5);
    this.flashAlpha = 0.28;
    this.flashColor = '#fde68a';
    this.burstLight.position.copy(worldPos);
    this.burstLight.color.setHex(0xff6b35);
    this.burstLightIntensity = 13;
    this.spawnBurst(worldPos, 32, [0xff6b35, 0xfacc15, 0xc084fc, 0x38bdf8, 0xffffff], 11, 0.85, -8.5);
    this.spawnPixelBadge(2, 'KO 怪獸 +150!');
  }

  public triggerSpringBounce(worldPos: THREE.Vector3): void {
    this.fovBoost = 12;
    this.addShake(0.28);
    this.burstLight.position.copy(worldPos);
    this.burstLight.color.setHex(0x38bdf8);
    this.burstLightIntensity = 10;
    this.spawnBurst(worldPos, 24, [0x38bdf8, 0xfde047, 0x34d399, 0xffffff], 9.5, 0.72, -6);
    this.spawnPixelBadge(0, '超高跳躍!');
  }

  public triggerRingBlast(worldPos: THREE.Vector3): void {
    this.hitStopTimer = 0.1;
    this.fovBoost = 16;
    this.sprintSurgeTimer = 1.8;
    this.addShake(0.65);
    this.flashAlpha = 0.42;
    this.flashColor = '#fef08a';
    this.burstLight.position.copy(worldPos);
    this.burstLight.color.setHex(0xffd166);
    this.burstLightIntensity = 18;
    this.spawnBurst(worldPos, 46, [0xffd166, 0x38bdf8, 0xf97316, 0xffffff], 14, 0.95, -6);
    this.spawnPixelBadge(2, '黃金衝擊波!');
  }

  public triggerBossVictory(worldPos: THREE.Vector3): void {
    this.hitStopTimer = 0.18;
    this.fovBoost = 18;
    this.addShake(0.85);
    this.flashAlpha = 0.55;
    this.flashColor = '#fef08a';
    this.burstLight.position.copy(worldPos);
    this.burstLight.color.setHex(0xffd166);
    this.burstLightIntensity = 18;
    this.spawnBurst(worldPos, 56, [0xffd166, 0xff6b6b, 0x38bdf8, 0x4ade80, 0xc084fc], 14, 1.15, -7);
    this.spawnPixelBadge(3, 'BOSS 擊飛!');
  }

  public spawnCoinBurst(worldPos: THREE.Vector3): void {
    this.burstLight.position.copy(worldPos);
    this.burstLight.color.setHex(0xffd166);
    this.burstLightIntensity = Math.max(this.burstLightIntensity, 4.5);
    this.spawnBurst(worldPos, 10, [0xffd166, 0xfff3b0, 0xf59e0b], 5.5, 0.42, -5);
  }

  public spawnDust(worldPos: THREE.Vector3, worldId: 'canyon' | 'glacier' | 'volcano' | 'galaxy' = 'canyon'): void {
    const palettes = {
      canyon: [0xfde68a, 0xe7d3a7, 0xffffff],
      glacier: [0xffffff, 0xe0f2fe, 0xbae6fd],
      volcano: [0xfb923c, 0xfacc15, 0xf97316],
      galaxy: [0x38bdf8, 0xc084fc, 0xf0abfc],
    };
    this.spawnBurst(worldPos, 2, palettes[worldId], 2.5, 0.38, worldId === 'volcano' ? 2.4 : 1.35);
  }

  public spawnLeafFlutter(worldPos: THREE.Vector3): void {
    this.spawnBurst(worldPos, 2, [0x9ef048, 0xfacc15, 0xff8a75, 0x4ade80], 3.1, 0.62, -1.6);
  }

  public spawnBiomeAmbient(worldPos: THREE.Vector3, worldId: 'canyon' | 'glacier' | 'volcano' | 'galaxy'): void {
    if (worldId === 'glacier') {
      // Gently drifting sparkling snowfall particles
      this.spawnBurst(worldPos, 2, [0xffffff, 0xe0f2fe, 0x7dd3fc], 1.6, 1.35, -1.4);
    } else if (worldId === 'volcano') {
      // Rising glowing golden-orange volcanic embers
      this.spawnBurst(worldPos, 2, [0xffb703, 0xff6b1a, 0xfff07a], 2.6, 1.05, 3.2);
    } else if (worldId === 'galaxy') {
      // Floating luminous cosmic stardust
      this.spawnBurst(worldPos, 2, [0x38bdf8, 0xf0abfc, 0xfef08a], 1.8, 1.15, 0.6);
    } else {
      // Meadow sunlit fluttering leaves
      this.spawnBurst(worldPos, 1, [0x9ef048, 0xfacc15, 0xff8a75], 2.2, 0.78, -1.2);
    }
  }

  public spawnFeverFlame(worldPos: THREE.Vector3): void {
    this.spawnBurst(worldPos, 3, [0xff5400, 0xffbd00, 0xfff3b0], 3.4, 0.38, 4.5);
  }

  public spawnSweat(worldPos: THREE.Vector3): void {
    this.spawnBurst(worldPos, 1, [0x7dd3fc, 0xe0f2fe], 3.0, 0.34, -9.5);
  }

  public spawnGateConfetti(worldPos: THREE.Vector3): void {
    this.spawnBurst(
      worldPos,
      38,
      [0x38bdf8, 0xfacc15, 0xf43f5e, 0x34d399, 0xa855f7, 0xffffff],
      11.5,
      0.95,
      -9.2,
    );
  }

  public spawnPixelBadge(spriteIndex: 0 | 1 | 2 | 3, label: string): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.badges.push({
      spriteIndex,
      label,
      x: w * 0.5 + (Math.random() - 0.5) * 90,
      y: h * 0.44,
      vy: -78,
      age: 0,
      life: 1.15,
      scale: 3,
    });
  }

  private spawnBurst(
    origin: THREE.Vector3,
    count: number,
    palette: number[],
    speed: number,
    life: number,
    gravity: number,
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.pos.copy(origin);
      p.pos.x += (Math.random() - 0.5) * 0.45;
      p.pos.y += (Math.random() - 0.5) * 0.35;
      p.pos.z += (Math.random() - 0.5) * 0.45;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.95;
      const mag = speed * (0.45 + Math.random() * 0.7);
      p.vel.set(Math.cos(theta) * mag, up * mag, Math.sin(theta) * mag);
      p.color.setHex(palette[Math.floor(Math.random() * palette.length)]);
      p.size = 0.65 + Math.random() * 0.95;
      p.age = 0;
      p.life = life * (0.75 + Math.random() * 0.45);
      p.gravity = gravity;
      spawned += 1;
    }
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    baseCamPos: THREE.Vector3,
    playerPos: THREE.Vector3,
    runIntensity: number,
    feverActive: boolean,
    comboStreak = 0,
  ): boolean {
    // Handle hit-stop freeze frame (0.18s)
    let inHitStop = false;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      inHitStop = true;
    }

    if (this.sprintSurgeTimer > 0) {
      this.sprintSurgeTimer = Math.max(0, this.sprintSurgeTimer - dt);
    }

    // Update 3D dynamic point lights
    this.playerAuraLight.position.set(playerPos.x, playerPos.y + 1.35, playerPos.z + 0.5);
    const targetAura = feverActive ? 6.5 : runIntensity > 0.7 ? (runIntensity - 0.6) * 10 : 0.4;
    this.playerAuraLight.intensity += (targetAura - this.playerAuraLight.intensity) * Math.min(1, dt * 8);
    this.playerAuraLight.color.setHex(feverActive ? 0xff7b00 : 0xffc83d);

    if (this.burstLightIntensity > 0.05) {
      this.burstLightIntensity *= Math.pow(0.06, dt);
      this.burstLight.intensity = this.burstLightIntensity;
    } else {
      this.burstLight.intensity = 0;
    }

    // Update Camera Screen Shake, Gentle Running Bob & Dynamic Sprint FOV Stretch
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
    }
    const shakeAmt = this.shakeTrauma * this.shakeTrauma * 0.45;
    this.camBobPhase += dt * (4.5 + runIntensity * 9.5);
    const bobAmp = Math.max(0, runIntensity - 0.08) * 0.085;
    const bobY = Math.abs(Math.sin(this.camBobPhase)) * bobAmp;
    const bobX = Math.cos(this.camBobPhase * 0.5) * bobAmp * 0.55;
    // Gentle camera chase-lag toward player's lane for tactile carving feel
    const chaseX = playerPos.x * 0.16;

    camera.position.set(
      baseCamPos.x + chaseX + bobX + (Math.random() - 0.5) * 2 * shakeAmt,
      baseCamPos.y + bobY + (Math.random() - 0.5) * 1.6 * shakeAmt,
      baseCamPos.z - runIntensity * 0.35,
    );

    const targetFov = 57 + runIntensity * 7.2 + (feverActive ? 4.5 : 0) + this.fovBoost;
    this.fovBoost = Math.max(0, this.fovBoost - dt * 15);
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8.5);
    camera.updateProjectionMatrix();

    // Update 3D pooled particles
    let dirtyParticles = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirtyParticles = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = 1 - p.age / p.life;
      const s = p.size * t;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.age * 7, p.age * 5, p.age * 3);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (dirtyParticles) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }

    // Update & render 2D Dynamic Lighting + Speed Lines + Pixel Badges
    this.render2DLightingLayer(dt, runIntensity, feverActive, comboStreak);

    return inHitStop;
  }

  private render2DLightingLayer(
    dt: number,
    runIntensity: number,
    feverActive: boolean,
    comboStreak: number,
  ): void {
    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    // 1. Warm Sunlight Dynamic Glow (top-right sun bloom)
    const sunGrad = ctx.createRadialGradient(w * 0.84, h * 0.14, 10, w * 0.84, h * 0.14, Math.max(w, h) * 0.48);
    sunGrad.addColorStop(0, 'rgba(255, 248, 200, 0.24)');
    sunGrad.addColorStop(0.45, 'rgba(255, 214, 102, 0.08)');
    sunGrad.addColorStop(1, 'rgba(255, 214, 102, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Tiered Combo Aura: x3 Fever Gold -> x5 Rainbow Resonance -> x8 Supernova Violet-Gold!
    const isSupernova = comboStreak >= 8;
    const isRainbow = comboStreak >= 5;
    const speedFactor = Math.max(
      feverActive ? 0.92 : 0,
      this.sprintSurgeTimer > 0 ? 1.0 : Math.max(0, (runIntensity - 0.68) * 2.8),
    );

    if (speedFactor > 0.05) {
      const edgeGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.52,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.52,
        Math.max(w, h) * 0.72,
      );
      const pulse = 0.78 + Math.sin(performance.now() * 0.014) * 0.22;
      edgeGrad.addColorStop(0, 'rgba(255, 190, 20, 0)');
      const edgeColor = isSupernova
        ? `rgba(168, 85, 247, ${(0.34 * speedFactor * pulse).toFixed(3)})`
        : isRainbow
          ? `rgba(56, 189, 248, ${(0.3 * speedFactor * pulse).toFixed(3)})`
          : feverActive
            ? `rgba(255, 136, 0, ${(0.28 * speedFactor * pulse).toFixed(3)})`
            : `rgba(255, 216, 77, ${(0.18 * speedFactor).toFixed(3)})`;
      edgeGrad.addColorStop(1, edgeColor);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, w, h);

      const lineCount = isSupernova ? 30 : feverActive ? 22 : 12;
      const now = performance.now() * 0.008;
      ctx.save();
      ctx.lineWidth = isSupernova ? 3.2 : 2.5;
      for (let i = 0; i < lineCount; i++) {
        ctx.strokeStyle = isSupernova
          ? i % 2 === 0
            ? `rgba(253, 224, 71, ${(0.42 * speedFactor).toFixed(3)})`
            : `rgba(216, 180, 254, ${(0.4 * speedFactor).toFixed(3)})`
          : isRainbow
            ? `hsla(${(i * 36 + now * 80) % 360}, 95%, 68%, ${(0.38 * speedFactor).toFixed(3)})`
            : feverActive
              ? `rgba(255, 232, 117, ${(0.34 * speedFactor).toFixed(3)})`
              : `rgba(255, 255, 255, ${(0.24 * speedFactor).toFixed(3)})`;
        const angle = (i / lineCount) * Math.PI * 2 + Math.sin(now + i) * 0.04;
        const innerR = Math.min(w, h) * (0.4 + ((i * 37) % 10) * 0.014);
        const outerR = Math.max(w, h) * 0.78;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + Math.cos(angle) * innerR, h * 0.5 + Math.sin(angle) * innerR);
        ctx.lineTo(w * 0.5 + Math.cos(angle) * outerR, h * 0.5 + Math.sin(angle) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Impact Flash Overlay
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);
    }

    // 4. Pixelated Retro Combo Badges (strictly imageSmoothingEnabled = false!)
    if (this.badges.length > 0) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (let i = this.badges.length - 1; i >= 0; i--) {
        const b = this.badges[i];
        b.age += dt;
        if (b.age >= b.life) {
          this.badges.splice(i, 1);
          continue;
        }
        b.y += b.vy * dt;
        b.vy *= Math.pow(0.28, dt);
        const alpha = b.age > b.life * 0.65 ? 1 - (b.age - b.life * 0.65) / (b.life * 0.35) : 1;
        ctx.globalAlpha = Math.max(0, alpha);

        const drawSize = 16 * b.scale;
        if (this.pixelBadgeImage) {
          ctx.drawImage(
            this.pixelBadgeImage,
            b.spriteIndex * 16,
            0,
            16,
            16,
            Math.round(b.x - drawSize * 0.5),
            Math.round(b.y - drawSize * 0.5),
            drawSize,
            drawSize,
          );
        }

        ctx.font = '900 22px "M PLUS Rounded 1c", "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeText(b.label, b.x, b.y + drawSize * 0.5 + 18);
        ctx.fillStyle = '#fde047';
        ctx.fillText(b.label, b.x, b.y + drawSize * 0.5 + 18);
      }
      ctx.restore();
    }
  }

  public dispose(): void {
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.badges.length = 0;
  }
}
