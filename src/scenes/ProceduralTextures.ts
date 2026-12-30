import * as THREE from 'three';

export interface ProceduralTextureBundle {
  barkColor: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  trailColor: THREE.CanvasTexture;
  crateColor: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates crisp, lightweight procedural CanvasTextures (bark, ancient stone,
 * sunlit pebble dirt track, and beveled crate wood) so 3D assets look richly
 * tactile with zero external image downloads.
 */
export function createProceduralTextures(): ProceduralTextureBundle {
  const barkColor = makeBarkTexture(false);
  const barkBump = makeBarkTexture(true);
  const stoneColor = makeStoneTexture(false);
  const stoneBump = makeStoneTexture(true);
  const trailColor = makeDirtTrailTexture();
  const crateColor = makeWoodPlankTexture();

  return {
    barkColor,
    barkBump,
    stoneColor,
    stoneBump,
    trailColor,
    crateColor,
    dispose: () => {
      barkColor.dispose();
      barkBump.dispose();
      stoneColor.dispose();
      stoneBump.dispose();
      trailColor.dispose();
      crateColor.dispose();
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

  // Vertical organic bark ridges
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

  // Subtle horizontal knots/cracks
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

function makeStoneTexture(isBump: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isBump ? '#454545' : '#8b8378';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let c = -1; c < 5; c++) {
      const bx = c * 64 + offset + 3;
      const by = r * rowH + 3;
      const bw = 58;
      const bh = rowH - 6;

      const shade = ((r * 13 + c * 7) & 3) * 10;
      if (isBump) {
        const v = 145 + shade;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
      } else {
        const rr = 198 - shade;
        const gg = 190 - shade;
        const bb = 176 - shade;
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
      }
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();

      // Sunlit top bevel highlight
      ctx.fillStyle = isBump ? '#dcdcdc' : 'rgba(255, 250, 238, 0.25)';
      ctx.fillRect(bx + 3, by + 2, bw - 6, 4);
    }
  }

  // Subtle moss patches in bottom crevices (color only)
  if (!isBump) {
    ctx.fillStyle = 'rgba(84, 158, 72, 0.26)';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.arc((i * 47) % 256, (i * 61) % 256, 7 + (i % 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  if (!isBump) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDirtTrailTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm sunlit golden-sand trail gradient (slightly darker worn track edges)
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#d89b52');
  grad.addColorStop(0.12, '#efc277');
  grad.addColorStop(0.5, '#f8d794');
  grad.addColorStop(0.88, '#efc277');
  grad.addColorStop(1, '#d89b52');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle raked earth streaks & warm pebbles
  for (let i = 0; i < 180; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 1.5 + (i % 3);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(176, 114, 48, 0.24)' : 'rgba(255, 248, 224, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.4, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft grass-dust border feathers
  ctx.fillStyle = 'rgba(104, 178, 72, 0.25)';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillRect(248, 0, 8, 256);

  // Crisp painted white 3-lane divider dashes (matches ±1.25 inside 8.6-wide road)
  ctx.fillStyle = 'rgba(255, 250, 236, 0.78)';
  ctx.fillRect(88, 26, 5, 118);
  ctx.fillRect(163, 26, 5, 118);

  // Subtle glowing sky-blue center forward chevron
  ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
  ctx.beginPath();
  ctx.moveTo(128, 176);
  ctx.lineTo(148, 198);
  ctx.lineTo(140, 206);
  ctx.lineTo(128, 192);
  ctx.lineTo(116, 206);
  ctx.lineTo(108, 198);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodPlankTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c48342';
  ctx.fillRect(0, 0, 128, 128);

  // Horizontal planks
  for (let i = 0; i < 4; i++) {
    const y = i * 32;
    ctx.fillStyle = i % 2 === 0 ? '#cc8a47' : '#bd7b3b';
    ctx.fillRect(0, y + 2, 128, 28);
    ctx.fillStyle = '#6f4219';
    ctx.fillRect(0, y, 128, 2);
  }

  // Wood grain streaks
  ctx.strokeStyle = 'rgba(92, 52, 18, 0.22)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const y = (i * 11) % 128;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + ((i % 3) - 1) * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
