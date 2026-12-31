import * as THREE from 'three';
import type { WorldThemeId } from '../logic/ProgressionManager';

export interface ProceduralTextureBundle {
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  trailColor: THREE.CanvasTexture;
  trailBump: THREE.CanvasTexture;
  trailRoughness: THREE.CanvasTexture;
  meadowColor: THREE.CanvasTexture;
  meadowBump: THREE.CanvasTexture;
  meadowRoughness: THREE.CanvasTexture;
  crateColor: THREE.CanvasTexture;
  crateBump: THREE.CanvasTexture;
  // Biome-specific trail & ground maps for instant 0-reload swapping!
  biomeTrails: Record<WorldThemeId, THREE.CanvasTexture>;
  biomeGrounds: Record<WorldThemeId, THREE.CanvasTexture>;
  dispose: () => void;
}

/**
 * Generates crisp, painterly Nintendo-stylized procedural PBR CanvasTextures
 * (albedo + bump + matte roughness) for all 4 Biomes:
 * - Meadow/Canyon: warm sunlit pebble dirt trail + dappled emerald grass
 * - Glacier: sparkling packed snow trail w/ boot tracks & icy patches + snowfield
 * - Volcano: charred basalt & terracotta stone path w/ glowing magma cracks + volcanic ground
 * - Galaxy: cosmic indigo starlight track w/ glowing constellation lines + starry nebula ground
 */
export function createProceduralTextures(): ProceduralTextureBundle {
  const barkColor = makeBarkTexture(false);
  const barkBump = makeBarkTexture(true);
  const stoneColor = makeStoneTexture('color');
  const stoneBump = makeStoneTexture('bump');
  const stoneRoughness = makeStoneTexture('roughness');

  const canyonTrail = makeDirtTrailTexture('color');
  const glacierTrail = makeGlacierTrailTexture();
  const volcanoTrail = makeVolcanoTrailTexture();
  const galaxyTrail = makeGalaxyTrailTexture();

  const trailBump = makeDirtTrailTexture('bump');
  const trailRoughness = makeDirtTrailTexture('roughness');

  const canyonGround = makeMeadowTexture('color');
  const glacierGround = makeGlacierGroundTexture();
  const volcanoGround = makeVolcanoGroundTexture();
  const galaxyGround = makeGalaxyGroundTexture();

  const meadowBump = makeMeadowTexture('bump');
  const meadowRoughness = makeMeadowTexture('roughness');
  const crateColor = makeWoodPlankTexture(false);
  const crateBump = makeWoodPlankTexture(true);

  const biomeTrails: Record<WorldThemeId, THREE.CanvasTexture> = {
    canyon: canyonTrail,
    glacier: glacierTrail,
    volcano: volcanoTrail,
    galaxy: galaxyTrail,
  };

  const biomeGrounds: Record<WorldThemeId, THREE.CanvasTexture> = {
    canyon: canyonGround,
    glacier: glacierGround,
    volcano: volcanoGround,
    galaxy: galaxyGround,
  };

  return {
    barkColor,
    barkBump,
    stoneColor,
    stoneBump,
    stoneRoughness,
    trailColor: canyonTrail,
    trailBump,
    trailRoughness,
    meadowColor: canyonGround,
    meadowBump,
    meadowRoughness,
    crateColor,
    crateBump,
    biomeTrails,
    biomeGrounds,
    dispose: () => {
      barkColor.dispose();
      barkBump.dispose();
      stoneColor.dispose();
      stoneBump.dispose();
      stoneRoughness.dispose();
      canyonTrail.dispose();
      glacierTrail.dispose();
      volcanoTrail.dispose();
      galaxyTrail.dispose();
      trailBump.dispose();
      trailRoughness.dispose();
      canyonGround.dispose();
      glacierGround.dispose();
      volcanoGround.dispose();
      galaxyGround.dispose();
      meadowBump.dispose();
      meadowRoughness.dispose();
      crateColor.dispose();
      crateBump.dispose();
    },
  };
}

function finalizeRepeatTex(canvas: HTMLCanvasElement, rx: number, ry: number, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarkTexture(isBump: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isBump ? '#808080' : '#7b5033';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 64; i++) {
    const x = (i * 19) % canvas.width;
    const w = 2 + (i % 4);
    ctx.fillStyle = isBump
      ? i % 2 === 0
        ? '#b5b5b5'
        : '#484848'
      : i % 3 === 0
        ? '#5b3720'
        : i % 3 === 1
          ? '#8e6140'
          : '#6c4429';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 4, 85, x - 4, 170, x + 2, 256);
    ctx.lineTo(x + w + 2, 256);
    ctx.bezierCurveTo(x + w - 4, 170, x + w + 4, 85, x + w, 0);
    ctx.closePath();
    ctx.fill();
  }

  return finalizeRepeatTex(canvas, 2, 2, !isBump);
}

function makeStoneTexture(mode: 'color' | 'bump' | 'roughness'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = mode === 'bump' ? '#454545' : mode === 'roughness' ? '#dcdcdc' : '#958c7e';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    const cols = 4;
    const colW = 256 / cols;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = ((r * 13 + c * 29) & 15) - 8;
      if (mode === 'bump') {
        const g = 162 + shade * 3;
        ctx.fillStyle = `rgb(${g},${g},${g})`;
      } else if (mode === 'roughness') {
        const g = 212 + shade * 2;
        ctx.fillStyle = `rgb(${g},${g},${g})`;
      } else {
        ctx.fillStyle = `rgb(${186 + shade * 2},${178 + shade * 2},${162 + shade * 2})`;
      }
      ctx.beginPath();
      ctx.roundRect(bx + 3, by + 3, colW - 6, rowH - 6, 5);
      ctx.fill();

      if (mode === 'color') {
        ctx.fillStyle = 'rgba(255, 248, 224, 0.22)';
        ctx.fillRect(bx + 5, by + 4, colW - 10, 4);
      }
    }
  }

  return finalizeRepeatTex(canvas, 2, 3, mode === 'color');
}

function makeDirtTrailTexture(mode: 'color' | 'bump' | 'roughness'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (mode === 'color') {
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.0, '#78b84c');
    grad.addColorStop(0.045, '#c98b44');
    grad.addColorStop(0.14, '#e9b86c');
    grad.addColorStop(0.32, '#f5d28c');
    grad.addColorStop(0.5, '#f9dc9c');
    grad.addColorStop(0.68, '#f5d28c');
    grad.addColorStop(0.86, '#e9b86c');
    grad.addColorStop(0.955, '#c98b44');
    grad.addColorStop(1.0, '#78b84c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = 'rgba(202, 138, 68, 0.14)';
    for (const laneCenter of [108, 256, 404]) {
      ctx.fillRect(laneCenter - 28, 0, 56, 512);
    }

    for (let i = 0; i < 360; i++) {
      const x = 22 + ((i * 113) % 468);
      const y = (i * 197) % 512;
      const rx = 2.5 + (i % 5) * 1.1;
      const ry = 1.6 + (i % 3) * 0.9;
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(166, 102, 42, 0.24)'
          : i % 3 === 1
            ? 'rgba(255, 250, 230, 0.36)'
            : 'rgba(196, 136, 70, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (i % 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 52; i++) {
      const y = (i * 29) % 512;
      const r = 7 + (i % 7);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 174, 64, 0.55)' : 'rgba(136, 208, 76, 0.48)';
      ctx.beginPath();
      ctx.ellipse(10 + (i % 10), y, r * 1.3, r * 0.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(502 - (i % 10), (y + 15) % 512, r * 1.3, r * 0.8, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    drawLaneDashesAndChevron(ctx, 'rgba(255, 252, 240, 0.84)', 'rgba(56, 189, 248, 0.38)');
  } else if (mode === 'bump') {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const x = (i * 113) % 512;
      const y = (i * 197) % 512;
      const r = 2 + (i % 5);
      ctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.3, r * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 240; i++) {
      const x = (i * 97) % 512;
      const y = (i * 163) % 512;
      ctx.fillStyle = i % 2 === 0 ? '#eaeaea' : '#c8c8c8';
      ctx.beginPath();
      ctx.arc(x, y, 4 + (i % 9), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeRepeatTex(canvas, 1, 16, mode === 'color');
}

function drawLaneDashesAndChevron(
  ctx: CanvasRenderingContext2D,
  dashColor: string,
  chevronColor: string,
): void {
  ctx.fillStyle = dashColor;
  ctx.beginPath();
  ctx.roundRect(175, 44, 10, 224, 5);
  ctx.roundRect(327, 44, 10, 224, 5);
  ctx.fill();

  ctx.fillStyle = chevronColor;
  ctx.beginPath();
  ctx.moveTo(256, 350);
  ctx.lineTo(296, 392);
  ctx.lineTo(280, 408);
  ctx.lineTo(256, 382);
  ctx.lineTo(232, 408);
  ctx.lineTo(216, 392);
  ctx.closePath();
  ctx.fill();
}

/**
 * Glacier Biome Trail: Sparkling packed snow path with soft boot-track grooves,
 * brushed snowdrifts on edges, and exposed glossy turquoise ice patches!
 */
function makeGlacierTrailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, '#bae6fd');
  grad.addColorStop(0.08, '#e0f2fe');
  grad.addColorStop(0.3, '#f0f9ff');
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(0.7, '#f0f9ff');
  grad.addColorStop(0.92, '#e0f2fe');
  grad.addColorStop(1.0, '#bae6fd');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle icy-blue boot-track grooves
  ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
  for (const laneCenter of [108, 256, 404]) {
    ctx.fillRect(laneCenter - 26, 0, 52, 512);
  }

  // Exposed glossy turquoise ice patches
  for (let i = 0; i < 16; i++) {
    const x = 55 + ((i * 137) % 400);
    const y = (i * 97) % 512;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 28 + (i % 4) * 9);
    g.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
    g.addColorStop(0.7, 'rgba(125, 211, 252, 0.22)');
    g.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, 36, 22, (i % 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sparkling sunlit snow crystals
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 120; i++) {
    ctx.beginPath();
    ctx.arc((i * 83) % 512, (i * 151) % 512, 1.8 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }

  drawLaneDashesAndChevron(ctx, 'rgba(14, 165, 233, 0.65)', 'rgba(56, 189, 248, 0.55)');
  return finalizeRepeatTex(canvas, 1, 16, true);
}

/**
 * Volcano Biome Trail: Charred basalt & warm terracotta volcanic stone path
 * edged with glowing golden-orange magma cracks and subtle ash dust!
 */
function makeVolcanoTrailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, '#f97316');
  grad.addColorStop(0.04, '#5c342e');
  grad.addColorStop(0.16, '#7c4a3a');
  grad.addColorStop(0.5, '#9a5b44');
  grad.addColorStop(0.84, '#7c4a3a');
  grad.addColorStop(0.96, '#5c342e');
  grad.addColorStop(1.0, '#f97316');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Stylized hexagonal/angular volcanic basalt flagstones
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 6; c++) {
      const x = c * 86 + (r % 2) * 32;
      const y = r * 64;
      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(68, 36, 36, 0.28)' : 'rgba(194, 108, 72, 0.22)';
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, 76, 54, 10);
      ctx.fill();
    }
  }

  // Glowing golden-orange magma cracks along both trail shoulders
  ctx.strokeStyle = 'rgba(255, 196, 61, 0.85)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 10; i++) {
    const y = i * 54;
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(38 + (i % 3) * 10, y + 22);
    ctx.lineTo(22, y + 46);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(500, y + 12);
    ctx.lineTo(474 - (i % 3) * 10, y + 32);
    ctx.lineTo(490, y + 52);
    ctx.stroke();
  }

  drawLaneDashesAndChevron(ctx, 'rgba(254, 240, 138, 0.82)', 'rgba(251, 146, 60, 0.65)');
  return finalizeRepeatTex(canvas, 1, 16, true);
}

/**
 * Starlight / Galaxy Track Trail (Super Mario Galaxy × Ring Fit):
 * Sleek iridescent crystal-glass road bordered by glowing cyan (#4DEEEA) → magenta (#F07EFF)
 * → warm gold (#FFD166) neon rails, etched glowing constellation star-and-line diagrams,
 * and luminous multi-color boost chevron strips (>>>)!
 */
function makeGalaxyTrailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Iridescent glass road base gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, '#ffd166');
  grad.addColorStop(0.035, '#4deeea');
  grad.addColorStop(0.08, '#281866');
  grad.addColorStop(0.28, '#3b248c');
  grad.addColorStop(0.5, '#4c2ca8');
  grad.addColorStop(0.72, '#3b248c');
  grad.addColorStop(0.92, '#281866');
  grad.addColorStop(0.965, '#f07eff');
  grad.addColorStop(1.0, '#ffd166');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle diagonal glass reflection sheen bands
  const sheen = ctx.createLinearGradient(0, 0, 512, 512);
  sheen.addColorStop(0.0, 'rgba(77, 238, 234, 0.14)');
  sheen.addColorStop(0.35, 'rgba(240, 126, 255, 0.18)');
  sheen.addColorStop(0.7, 'rgba(255, 209, 102, 0.14)');
  sheen.addColorStop(1.0, 'rgba(77, 238, 234, 0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(28, 0, 456, 512);

  // Glowing neon border edge rails (cyan left, magenta right, gold outer trim)
  ctx.fillStyle = '#4deeea';
  ctx.fillRect(18, 0, 10, 512);
  ctx.fillStyle = '#f07eff';
  ctx.fillRect(484, 0, 10, 512);

  // Etched glowing constellation star-and-line diagrams across the glass surface!
  const constellations: Array<Array<[number, number]>> = [
    [[74, 62], [116, 118], [94, 186], [148, 224], [104, 286]],
    [[230, 48], [278, 96], [244, 158], [292, 208], [254, 272]],
    [[378, 86], [428, 134], [392, 198], [442, 266], [396, 336]],
    [[112, 344], [164, 396], [132, 464]],
    [[310, 340], [362, 392], [326, 468]],
  ];
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.52)';
  ctx.lineWidth = 2.2;
  for (const pts of constellations) {
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    for (const [x, y] of pts) {
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(77, 238, 234, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sparkling starlight dust
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#4deeea' : i % 3 === 1 ? '#f07eff' : '#ffd166';
    ctx.beginPath();
    ctx.arc(30 + ((i * 97) % 452), (i * 163) % 512, 1.4 + (i % 3) * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Multi-color glowing chevron boost strips (>>>) along the 3 lanes!
  const chevColors = ['#4deeea', '#f07eff', '#ffd166'];
  for (let c = 0; c < 3; c++) {
    const cy = 96 + c * 156;
    ctx.strokeStyle = chevColors[c];
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const cx of [106, 256, 406]) {
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy + 16);
      ctx.lineTo(cx, cy - 10);
      ctx.lineTo(cx + 24, cy + 16);
      ctx.stroke();
    }
  }

  drawLaneDashesAndChevron(ctx, 'rgba(77, 238, 234, 0.88)', 'rgba(255, 209, 102, 0.72)');
  return finalizeRepeatTex(canvas, 1, 16, true);
}

function makeMeadowTexture(mode: 'color' | 'bump' | 'roughness'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (mode === 'color') {
    ctx.fillStyle = '#53b846';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 48; i++) {
      const x = (i * 131) % 512;
      const y = (i * 193) % 512;
      const r = 34 + (i % 5) * 18;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      if (i % 2 === 0) {
        g.addColorStop(0, 'rgba(154, 232, 82, 0.36)');
        g.addColorStop(1, 'rgba(154, 232, 82, 0)');
      } else {
        g.addColorStop(0, 'rgba(32, 134, 68, 0.28)');
        g.addColorStop(1, 'rgba(32, 134, 68, 0)');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    for (let i = 0; i < 520; i++) {
      const x = (i * 89) % 512;
      const y = (i * 149) % 512;
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(182, 244, 102, 0.45)'
          : i % 3 === 1
            ? 'rgba(36, 138, 66, 0.34)'
            : 'rgba(116, 212, 74, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + ((i % 5) - 2) * 2, y - 8 - (i % 6));
      ctx.stroke();
    }
  } else if (mode === 'bump') {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 480; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
      ctx.fillRect((i * 89) % 512, (i * 149) % 512, 3, 9);
    }
  } else {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, 512, 512);
  }

  return finalizeRepeatTex(canvas, 14, 15, mode === 'color');
}

function makeGlacierGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e6f6ff';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 40; i++) {
    const x = (i * 127) % 512;
    const y = (i * 181) % 512;
    const r = 42 + (i % 4) * 18;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(147,197,253,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finalizeRepeatTex(canvas, 14, 15, true);
}

function makeVolcanoGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7c4338';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 48; i++) {
    const x = (i * 113) % 512;
    const y = (i * 173) % 512;
    const r = 36 + (i % 4) * 16;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(249,115,22,0.28)' : 'rgba(88,36,52,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return finalizeRepeatTex(canvas, 14, 15, true);
}

function makeGalaxyGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1e1646';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 36; i++) {
    const x = (i * 139) % 512;
    const y = (i * 191) % 512;
    const r = 46 + (i % 4) * 18;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(139,92,246,0.35)' : 'rgba(56,189,248,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = '#e0f2fe';
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    ctx.arc((i * 79) % 512, (i * 137) % 512, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeRepeatTex(canvas, 14, 15, true);
}

function makeWoodPlankTexture(isBump: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isBump ? '#808080' : '#b8763e';
  ctx.fillRect(0, 0, 128, 128);

  const plankH = 32;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = isBump
      ? i % 2 === 0
        ? '#969696'
        : '#747474'
      : i % 2 === 0
        ? '#c78548'
        : '#ad6d36';
    ctx.fillRect(0, i * plankH + 1, 128, plankH - 2);
  }

  return finalizeRepeatTex(canvas, 1, 1, !isBump);
}
