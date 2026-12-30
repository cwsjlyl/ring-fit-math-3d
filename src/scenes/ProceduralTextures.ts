import * as THREE from 'three';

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
  dispose: () => void;
}

/**
 * Generates crisp, painterly Nintendo-stylized procedural PBR CanvasTextures
 * (albedo + bump + matte roughness) for the sunlit dirt trail, lush dappled
 * emerald meadow, carved ancient stone, bark, and wooden props—eliminating
 * flat untextured plastic surfaces at zero network cost.
 */
export function createProceduralTextures(): ProceduralTextureBundle {
  const barkColor = makeBarkTexture(false);
  const barkBump = makeBarkTexture(true);
  const stoneColor = makeStoneTexture('color');
  const stoneBump = makeStoneTexture('bump');
  const stoneRoughness = makeStoneTexture('roughness');
  const trailColor = makeDirtTrailTexture('color');
  const trailBump = makeDirtTrailTexture('bump');
  const trailRoughness = makeDirtTrailTexture('roughness');
  const meadowColor = makeMeadowTexture('color');
  const meadowBump = makeMeadowTexture('bump');
  const meadowRoughness = makeMeadowTexture('roughness');
  const crateColor = makeWoodPlankTexture(false);
  const crateBump = makeWoodPlankTexture(true);

  return {
    barkColor,
    barkBump,
    stoneColor,
    stoneBump,
    stoneRoughness,
    trailColor,
    trailBump,
    trailRoughness,
    meadowColor,
    meadowBump,
    meadowRoughness,
    crateColor,
    crateBump,
    dispose: () => {
      barkColor.dispose();
      barkBump.dispose();
      stoneColor.dispose();
      stoneBump.dispose();
      stoneRoughness.dispose();
      trailColor.dispose();
      trailBump.dispose();
      trailRoughness.dispose();
      meadowColor.dispose();
      meadowBump.dispose();
      meadowRoughness.dispose();
      crateColor.dispose();
      crateBump.dispose();
    },
  };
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

  ctx.strokeStyle = isBump ? '#303030' : 'rgba(54, 29, 14, 0.35)';
  ctx.lineWidth = 1.5;
  for (let y = 16; y < 256; y += 28) {
    ctx.beginPath();
    ctx.moveTo((y * 7) % 80, y);
    ctx.lineTo(((y * 7) % 80) + 22, y + 3);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  if (!isBump) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
        const cr = 186 + shade * 2;
        const cg = 178 + shade * 2;
        const cb = 162 + shade * 2;
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      }
      ctx.beginPath();
      ctx.roundRect(bx + 3, by + 3, colW - 6, rowH - 6, 5);
      ctx.fill();

      // Subtle warm sunlit top bevel on each carved stone block
      if (mode === 'color') {
        ctx.fillStyle = 'rgba(255, 248, 224, 0.22)';
        ctx.fillRect(bx + 5, by + 4, colW - 10, 4);
      }
    }
  }

  // Mossy green crevices & weathered speckles
  if (mode === 'color') {
    ctx.fillStyle = 'rgba(78, 162, 72, 0.32)';
    for (let i = 0; i < 20; i++) {
      ctx.beginPath();
      ctx.arc((i * 47) % 256, (i * 61) % 256, 6 + (i % 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  if (mode === 'color') tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDirtTrailTexture(mode: 'color' | 'bump' | 'roughness'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (mode === 'color') {
    // Warm sunlit earthy golden-ochre running trail with subtly worn foot tracks!
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.0, '#78b84c'); // Soft mossy grass encroachment on far left edge
    grad.addColorStop(0.045, '#c98b44');
    grad.addColorStop(0.14, '#e9b86c');
    grad.addColorStop(0.32, '#f5d28c'); // Left lane worn sunlit center
    grad.addColorStop(0.5, '#f9dc9c'); // Center lane bright warm path
    grad.addColorStop(0.68, '#f5d28c'); // Right lane worn sunlit center
    grad.addColorStop(0.86, '#e9b86c');
    grad.addColorStop(0.955, '#c98b44');
    grad.addColorStop(1.0, '#78b84c'); // Soft mossy grass encroachment on far right edge
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle soft worn foot-track bands along the 3 runner lanes
    ctx.fillStyle = 'rgba(202, 138, 68, 0.14)';
    for (const laneCenter of [108, 256, 404]) {
      ctx.fillRect(laneCenter - 28, 0, 56, 512);
    }

    // Painterly raked earth brushstrokes & smooth sunlit pebbles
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

    // Soft organic grass tufts encroaching along both shoulders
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

    // Crisp painted white 3-lane divider dashes (matches ±1.25 inside 8.6-wide road)
    ctx.fillStyle = 'rgba(255, 252, 240, 0.84)';
    ctx.beginPath();
    ctx.roundRect(175, 44, 10, 224, 5);
    ctx.roundRect(327, 44, 10, 224, 5);
    ctx.fill();

    // Soft luminous sky-cyan forward guide chevron
    ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.beginPath();
    ctx.moveTo(256, 350);
    ctx.lineTo(296, 392);
    ctx.lineTo(280, 408);
    ctx.lineTo(256, 382);
    ctx.lineTo(232, 408);
    ctx.lineTo(216, 392);
    ctx.closePath();
    ctx.fill();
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
    // High stylized matte roughness (0.82 - 0.94 -> 210 - 240) so sunlight spreads softly without plastic glare!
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  if (mode === 'color') tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMeadowTexture(mode: 'color' | 'bump' | 'roughness'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (mode === 'color') {
    // Rich Nintendo sunlit emerald-to-lime painted meadow with dappled sun patches & tiny clover dots!
    ctx.fillStyle = '#53b846';
    ctx.fillRect(0, 0, 512, 512);

    // Broad dappled warm sunlit meadow patches & cool emerald shadow pockets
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

    // Painterly short grass-blade strokes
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

    // Tiny subtle wildflower speckles across the turf
    for (let i = 0; i < 42; i++) {
      const x = (i * 167) % 512;
      const y = (i * 229) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 252, 224, 0.62)' : 'rgba(254, 240, 138, 0.68)';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'bump') {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 480; i++) {
      const x = (i * 89) % 512;
      const y = (i * 149) % 512;
      ctx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
      ctx.fillRect(x, y, 3, 9);
    }
  } else {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, 512, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 15);
  if (mode === 'color') tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
    ctx.strokeStyle = isBump ? '#3a3a3a' : 'rgba(92, 48, 18, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, i * plankH + 10);
    ctx.bezierCurveTo(40, i * plankH + 6, 85, i * plankH + 14, 128, i * plankH + 9);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (!isBump) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
