import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ProceduralTextureBundle } from './ProceduralTextures';

export type FoliagePalette = 'lime' | 'autumn' | 'coral';

const CANOPY_PALETTES: Record<
  FoliagePalette,
  { top: THREE.Color; mid: THREE.Color; shadow: THREE.Color }
> = {
  lime: {
    top: new THREE.Color(0x9ef048),
    mid: new THREE.Color(0x3fb950),
    shadow: new THREE.Color(0x14534a),
  },
  autumn: {
    top: new THREE.Color(0xffbe3b),
    mid: new THREE.Color(0xf97316),
    shadow: new THREE.Color(0x7c2d3b),
  },
  coral: {
    top: new THREE.Color(0xff8a75),
    mid: new THREE.Color(0xef4444),
    shadow: new THREE.Color(0x6b2146),
  },
};

/**
 * Ensures all geometries passed into mergeGeometries share identical attribute layout
 * (position, normal, uv) and non-indexed topology.
 */
function normalizeForMerge(raw: THREE.BufferGeometry, includeColor = false): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!includeColor && g.getAttribute('color')) {
    g.deleteAttribute('color');
  }
  return g;
}

/**
 * Builds an organic tapered, slightly curved tree trunk with 4 flared roots
 * and 2 upper fork branches for InstancedMesh batching.
 */
export function createOrganicTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Slightly curved tapered main trunk (3 stacked slightly-offset tapered segments)
  const seg1 = new THREE.CylinderGeometry(0.32, 0.46, 1.35, 9, 1);
  seg1.translate(0.04, 0.65, 0.02);
  parts.push(normalizeForMerge(seg1));

  const seg2 = new THREE.CylinderGeometry(0.24, 0.33, 1.35, 9, 1);
  seg2.rotateZ(-0.07);
  seg2.rotateX(0.04);
  seg2.translate(-0.02, 1.9, 0.05);
  parts.push(normalizeForMerge(seg2));

  const seg3 = new THREE.CylinderGeometry(0.16, 0.25, 1.05, 8, 1);
  seg3.rotateZ(0.09);
  seg3.translate(-0.04, 2.95, 0.06);
  parts.push(normalizeForMerge(seg3));

  // 4 flared organic roots gripping the earth
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.35;
    const root = new THREE.CylinderGeometry(0.11, 0.21, 0.95, 6);
    root.rotateZ(0.78);
    root.rotateY(ang);
    root.translate(Math.cos(ang) * 0.42, 0.22, -Math.sin(ang) * 0.42);
    parts.push(normalizeForMerge(root));
  }

  // 2 upper fork boughs supporting the layered canopy
  const boughL = new THREE.CylinderGeometry(0.09, 0.16, 1.15, 7);
  boughL.rotateZ(0.62);
  boughL.translate(-0.48, 3.15, 0.08);
  parts.push(normalizeForMerge(boughL));

  const boughR = new THREE.CylinderGeometry(0.09, 0.15, 1.05, 7);
  boughR.rotateZ(-0.58);
  boughR.rotateY(0.45);
  boughR.translate(0.44, 3.0, -0.14);
  parts.push(normalizeForMerge(boughR));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge organic trunk geometry');
  return merged;
}

/**
 * Builds a lush, metaball-like puffy tree canopy from 6 clustered displaced
 * icosahedron leaf domes with warm-sunlit-top to cool-deep-shadow vertex coloring.
 */
export function createPuffyCanopyGeometry(paletteName: FoliagePalette): THREE.BufferGeometry {
  const pal = CANOPY_PALETTES[paletteName];
  const clusters = [
    { x: 0.0, y: 4.35, z: 0.0, rx: 1.55, ry: 1.25, rz: 1.5 },
    { x: -1.05, y: 3.7, z: 0.42, rx: 1.18, ry: 0.96, rz: 1.15 },
    { x: 1.08, y: 3.65, z: -0.25, rx: 1.14, ry: 0.92, rz: 1.18 },
    { x: 0.18, y: 3.55, z: 0.98, rx: 1.08, ry: 0.88, rz: 1.05 },
    { x: -0.35, y: 3.75, z: -0.95, rx: 1.12, ry: 0.92, rz: 1.08 },
    { x: 0.1, y: 5.15, z: -0.05, rx: 1.02, ry: 0.78, rz: 0.98 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  const tmpColor = new THREE.Color();

  clusters.forEach((c, cIdx) => {
    const raw = new THREE.IcosahedronGeometry(1, 1);
    const g = normalizeForMerge(raw, true);
    raw.dispose();

    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      // Deterministic organic puff displacement (avoids plain sphere look)
      const wobble =
        1 +
        0.13 * Math.sin(vx * 3.7 + cIdx * 1.9) * Math.cos(vz * 3.3 - cIdx) +
        0.08 * Math.sin(vy * 4.2 + vx * 2.1);

      vx = vx * c.rx * wobble + c.x;
      vy = vy * c.ry * wobble + c.y;
      vz = vz * c.rz * wobble + c.z;
      pos.setXYZ(i, vx, vy, vz);

      // Vertical sunlit gradient: warm top highlight -> rich midtone -> cool shadow base
      const heightT = THREE.MathUtils.clamp((vy - 2.75) / 3.05, 0, 1);
      const sunBias = THREE.MathUtils.clamp((vx * 0.12 + vz * 0.08), -0.1, 0.12);
      const t = THREE.MathUtils.clamp(heightT + sunBias, 0, 1);

      if (t < 0.5) {
        tmpColor.copy(pal.shadow).lerp(pal.mid, t * 2);
      } else {
        tmpColor.copy(pal.mid).lerp(pal.top, (t - 0.5) * 2);
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    parts.push(g);
  });

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge puffy canopy geometry');
  return merged;
}

/**
 * Builds a low, multi-dome flowering roadside bush with vertex-colored foliage & petals.
 */
export function createFloweringBushGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leafTop = new THREE.Color(0x8be24b);
  const leafBot = new THREE.Color(0x1f6b47);
  const flowerColors = [
    new THREE.Color(0xffea59),
    new THREE.Color(0xff7aa2),
    new THREE.Color(0xffffff),
    new THREE.Color(0xff9f43),
  ];
  const tmp = new THREE.Color();

  const domes = [
    { x: 0, y: 0.42, z: 0, r: 0.62 },
    { x: -0.45, y: 0.34, z: 0.18, r: 0.46 },
    { x: 0.44, y: 0.36, z: -0.12, r: 0.48 },
    { x: 0.08, y: 0.32, z: 0.42, r: 0.4 },
  ];

  domes.forEach((d, idx) => {
    const raw = new THREE.IcosahedronGeometry(d.r, 1);
    const g = normalizeForMerge(raw, true);
    raw.dispose();
    const pos = g.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) * (1 + 0.1 * Math.sin(idx + i)) + d.x;
      const vy = pos.getY(i) * 0.78 + d.y;
      const vz = pos.getZ(i) + d.z;
      pos.setXYZ(i, vx, vy, vz);
      const t = THREE.MathUtils.clamp(vy / 0.9, 0, 1);
      tmp.copy(leafBot).lerp(leafTop, t);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    parts.push(g);
  });

  // 5 colorful blossoms nestled atop the bush
  const blossomOffsets = [
    [-0.25, 0.78, 0.2],
    [0.26, 0.8, 0.12],
    [0.02, 0.88, -0.15],
    [-0.45, 0.62, 0.25],
    [0.44, 0.64, -0.18],
  ];
  blossomOffsets.forEach(([bx, by, bz], idx) => {
    const raw = new THREE.OctahedronGeometry(0.13, 0);
    const g = normalizeForMerge(raw, true);
    raw.dispose();
    const pos = g.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    const fc = flowerColors[idx % flowerColors.length];
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, pos.getX(i) + bx, pos.getY(i) * 0.7 + by, pos.getZ(i) + bz);
      cols[i * 3] = fc.r;
      cols[i * 3 + 1] = fc.g;
      cols[i * 3 + 2] = fc.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  });

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge flowering bush geometry');
  return merged;
}

/**
 * Builds a jagged flat-shaded sunlit cliff boulder with warm canyon rock facets
 * and mossy green crevices/undersides via vertex colors.
 */
export function createJaggedBoulderGeometry(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1.0, 1);
  const g = normalizeForMerge(raw, true);
  raw.dispose();

  const pos = g.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  const rockSun = new THREE.Color(0xe39659);
  const rockMid = new THREE.Color(0xb86636);
  const mossGreen = new THREE.Color(0x4ea847);
  const shadowRock = new THREE.Color(0x6e4434);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const facet =
      1 +
      0.22 * Math.sin(ox * 4.5 + oy * 3.1) +
      0.16 * Math.cos(oz * 5.2 - ox * 2.4);
    const vx = ox * 1.15 * facet;
    const vy = oy * 0.85 * facet;
    const vz = oz * 1.05 * facet;
    pos.setXYZ(i, vx, vy, vz);

    if (vy < -0.25) {
      // Mossy shaded underside
      tmp.copy(shadowRock).lerp(mossGreen, 0.55);
    } else if (vy > 0.58) {
      // Sunlit rock facet with subtle moss kiss
      tmp.copy(rockSun).lerp(mossGreen, 0.22);
    } else {
      const t = THREE.MathUtils.clamp((vy + 0.25) / 0.83, 0, 1);
      tmp.copy(rockMid).lerp(rockSun, t);
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }

  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

export interface AnimatedArchitectureHandles {
  flags: Array<{ mesh: THREE.Mesh; phase: number }>;
  rings: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }>;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Builds an Ancient Stone Ruin Watchtower with:
 * - Tapered trapezoidal carved stonework + battlements
 * - Recessed dark archway
 * - Hanging green ivy/vines
 * - Wooden scaffolding beams & rope cables
 * - Fluttering orange pennants/flags
 */
export function createAncientWatchtower(
  textures: ProceduralTextureBundle,
  anim: AnimatedArchitectureHandles,
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(r: T): T => {
    anim.disposables.push(r);
    return r;
  };

  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneColor,
      bumpMap: textures.stoneBump,
      bumpScale: 0.14,
      roughness: 0.86,
    }),
  );
  const darkArchMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.95 }));
  const woodMat = track(new THREE.MeshStandardMaterial({ map: textures.crateColor, roughness: 0.82 }));
  const ropeMat = track(new THREE.MeshStandardMaterial({ color: 0xd6b57c, roughness: 0.92 }));
  const ivyMat = track(new THREE.MeshStandardMaterial({ color: 0x3b9e46, roughness: 0.78 }));
  const flagMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: 0xc2410c,
      emissiveIntensity: 0.2,
      roughness: 0.45,
      side: THREE.DoubleSide,
    }),
  );

  // Tapered trapezoidal main tower shaft (4-sided pyramid frustum rotated 45 deg)
  const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 3.65, 1.4, 4)), stoneMat);
  plinth.rotation.y = Math.PI * 0.25;
  plinth.position.y = 0.7;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(2.15, 3.05, 8.2, 4)), stoneMat);
  shaft.rotation.y = Math.PI * 0.25;
  shaft.position.y = 5.4;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  group.add(shaft);

  // Overhanging upper parapet cornice + battlements
  const crown = new THREE.Mesh(track(new THREE.BoxGeometry(3.75, 0.72, 3.75)), stoneMat);
  crown.position.y = 9.75;
  crown.castShadow = true;
  group.add(crown);

  const merlonGeo = track(new THREE.BoxGeometry(0.76, 0.82, 0.62));
  for (const [mx, mz] of [
    [-1.4, -1.4],
    [1.4, -1.4],
    [-1.4, 1.4],
    [1.4, 1.4],
    [0, 1.55],
    [0, -1.55],
  ]) {
    const m = new THREE.Mesh(merlonGeo, stoneMat);
    m.position.set(mx, 10.45, mz);
    m.castShadow = true;
    group.add(m);
  }

  // Recessed archway facing the track (+X / +Z angled)
  const archFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 3.0, 0.65)), stoneMat);
  archFrame.position.set(0, 1.85, 2.02);
  const archHole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.66, 0.66, 0.72, 12)), darkArchMat);
  archHole.rotation.x = Math.PI * 0.5;
  archHole.position.set(0, 2.15, 2.06);
  const archRect = new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 1.65, 0.72)), darkArchMat);
  archRect.position.set(0, 1.32, 2.06);
  group.add(archFrame, archHole, archRect);

  // Hanging green ivy vines draping along stone corners
  const ivyPuffGeo = track(new THREE.DodecahedronGeometry(0.45, 0));
  for (let v = 0; v < 7; v++) {
    const puff = new THREE.Mesh(ivyPuffGeo, ivyMat);
    puff.position.set(-1.35 + Math.sin(v * 0.9) * 0.28, 9.2 - v * 0.95, 1.55 + v * 0.08);
    puff.scale.set(1.1, 0.85, 0.55);
    group.add(puff);
  }
  for (let v = 0; v < 5; v++) {
    const puff = new THREE.Mesh(ivyPuffGeo, ivyMat);
    puff.position.set(1.45 - Math.cos(v) * 0.22, 8.9 - v * 0.88, 1.48 + v * 0.08);
    puff.scale.set(0.95, 0.8, 0.52);
    group.add(puff);
  }

  // Wooden scaffolding beams & diagonal braces jutting from upper story
  const beamGeo = track(new THREE.BoxGeometry(4.4, 0.24, 0.26));
  const beam1 = new THREE.Mesh(beamGeo, woodMat);
  beam1.position.set(0.55, 7.2, 1.88);
  beam1.castShadow = true;
  const beam2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 2.9, 0.24)), woodMat);
  beam2.position.set(2.3, 6.2, 1.88);
  const strut = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.18, 0.2)), woodMat);
  strut.position.set(1.65, 6.25, 1.88);
  strut.rotation.z = 0.68;
  group.add(beam1, beam2, strut);

  // Taut rope cables anchoring the scaffolding
  const ropeGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 4.4, 6));
  const rope1 = new THREE.Mesh(ropeGeo, ropeMat);
  rope1.position.set(2.25, 8.8, 1.65);
  rope1.rotation.z = 0.35;
  group.add(rope1);

  // Flagpole + fluttering orange pennant
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6)), woodMat);
  pole.position.set(1.3, 12.1, 1.25);
  group.add(pole);

  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0.42);
  flagShape.lineTo(1.85, 0.05);
  flagShape.lineTo(0, -0.34);
  flagShape.closePath();
  const flagGeo = track(new THREE.ShapeGeometry(flagShape, 4));
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(1.34, 13.35, 1.25);
  group.add(flag);
  anim.flags.push({ mesh: flag, phase: Math.random() * Math.PI * 2 });

  return group;
}

/**
 * Builds a Glowing Landmark Lantern Pillar:
 * multi-tiered carved stone shaft, dark metallic base, and a floating glowing
 * white energy ring emblem hovering at the top.
 */
export function createLandmarkPillar(
  textures: ProceduralTextureBundle,
  anim: AnimatedArchitectureHandles,
): THREE.Group {
  const group = new THREE.Group();
  const track = <T extends { dispose: () => void }>(r: T): T => {
    anim.disposables.push(r);
    return r;
  };

  const metalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.72, roughness: 0.35 }),
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneColor,
      bumpMap: textures.stoneBump,
      bumpScale: 0.09,
      roughness: 0.82,
    }),
  );
  const glowRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f7ff,
      emissiveIntensity: 1.85,
      roughness: 0.12,
    }),
  );

  // Dark metallic stepped base
  const base1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.86, 1.05, 0.52, 8)), metalMat);
  base1.position.y = 0.26;
  base1.castShadow = true;
  base1.receiveShadow = true;
  group.add(base1);

  // Tier 1 & Tier 2 carved stone column
  const tier1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.54, 0.74, 1.9, 8)), stoneMat);
  tier1.position.y = 1.45;
  tier1.castShadow = true;
  group.add(tier1);

  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.62, 0.32, 8)), metalMat);
  collar.position.y = 2.52;
  group.add(collar);

  const tier2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.52, 1.35, 8)), stoneMat);
  tier2.position.y = 3.32;
  tier2.castShadow = true;
  group.add(tier2);

  // Lantern cradle cornice
  const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.82, 0.48, 0.38, 8)), stoneMat);
  cap.position.y = 4.18;
  cap.castShadow = true;
  group.add(cap);

  // Floating glowing white energy ring emblem
  const emblemGroup = new THREE.Group();
  const outerRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.54, 0.095, 10, 26)), glowRingMat);
  const innerDiamond = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.18, 0)), glowRingMat);
  emblemGroup.add(outerRing, innerDiamond);
  emblemGroup.position.y = 5.15;
  group.add(emblemGroup);

  anim.rings.push({ mesh: emblemGroup, baseY: 5.15, phase: Math.random() * Math.PI * 2 });
  return group;
}

/**
 * Builds a beveled wooden plank crate with raised perimeter slats & diagonal braces
 * (never a plain cube!).
 */
export function createBeveledWoodenCrate(
  textures: ProceduralTextureBundle,
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };
  const group = new THREE.Group();

  const innerMat = track(
    new THREE.MeshStandardMaterial({ map: textures.crateColor, roughness: 0.84 }),
  );
  const frameMat = track(
    new THREE.MeshStandardMaterial({ color: 0x9b5d2b, roughness: 0.78 }),
  );

  // Recessed inner plank cube
  const core = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.96, 0.96)), innerMat);
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Raised beveled edge framing slats (12 edges)
  const hSlatGeo = track(new THREE.BoxGeometry(1.12, 0.14, 0.14));
  const vSlatGeo = track(new THREE.BoxGeometry(0.14, 1.12, 0.14));
  const dSlatGeo = track(new THREE.BoxGeometry(0.14, 0.14, 1.12));

  for (const sy of [-0.48, 0.48]) {
    for (const sz of [-0.48, 0.48]) {
      const m = new THREE.Mesh(hSlatGeo, frameMat);
      m.position.set(0, sy, sz);
      m.castShadow = true;
      group.add(m);
    }
  }
  for (const sx of [-0.48, 0.48]) {
    for (const sz of [-0.48, 0.48]) {
      const m = new THREE.Mesh(vSlatGeo, frameMat);
      m.position.set(sx, 0, sz);
      m.castShadow = true;
      group.add(m);
    }
  }
  for (const sx of [-0.48, 0.48]) {
    for (const sy of [-0.48, 0.48]) {
      const m = new THREE.Mesh(dSlatGeo, frameMat);
      m.position.set(sx, sy, 0);
      group.add(m);
    }
  }

  // Diagonal cross-braces on front & back faces
  const diagGeo = track(new THREE.BoxGeometry(1.14, 0.11, 0.08));
  for (const sz of [-0.51, 0.51]) {
    const diag = new THREE.Mesh(diagGeo, frameMat);
    diag.position.set(0, 0, sz);
    diag.rotation.z = Math.PI * 0.25;
    group.add(diag);
  }

  return group;
}

/**
 * Builds the distant cascading rocky waterfall feeding the turquoise canyon river.
 */
export function createWaterfallVista(
  riverTimeUniform: { value: number },
  disposables: Array<{ dispose: () => void }>,
): THREE.Group {
  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };
  const group = new THREE.Group();

  const boulderGeo = track(createJaggedBoulderGeometry());
  const cliffMat = track(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
  );

  // Sculpted cliff amphitheater flanking the waterfall
  const leftCliff = new THREE.Mesh(boulderGeo, cliffMat);
  leftCliff.position.set(-10.5, 11.5, 0);
  leftCliff.scale.set(9.5, 16, 7.5);
  const rightCliff = new THREE.Mesh(boulderGeo, cliffMat);
  rightCliff.position.set(10.5, 12.2, 0.5);
  rightCliff.scale.set(10.5, 17, 7.8);
  const backCrest = new THREE.Mesh(boulderGeo, cliffMat);
  backCrest.position.set(0, 14.5, -5.5);
  backCrest.scale.set(13, 18, 6.2);
  group.add(leftCliff, rightCliff, backCrest);

  // Animated cascading waterfall curtain shader
  const waterfallMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: riverTimeUniform,
        uWater: { value: new THREE.Color(0x0ea5e9) },
        uFoam: { value: new THREE.Color(0xf0f9ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uWater;
        uniform vec3 uFoam;
        varying vec2 vUv;
        void main() {
          float streak1 = sin(vUv.x * 26.0 + sin(vUv.y * 12.0 + uTime * 6.5)) * 0.5 + 0.5;
          float streak2 = sin(vUv.x * 42.0 - vUv.y * 18.0 - uTime * 9.0) * 0.5 + 0.5;
          float topLip = smoothstep(0.84, 1.0, vUv.y);
          float bottomSplash = smoothstep(0.18, 0.0, vUv.y);
          float foamMask = clamp(streak1 * streak2 * 0.7 + topLip * 0.85 + bottomSplash * 0.95, 0.0, 1.0);
          vec3 col = mix(uWater, uFoam, foamMask);
          float alpha = 0.86 + foamMask * 0.14;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );

  const curtain = new THREE.Mesh(track(new THREE.PlaneGeometry(11.5, 25)), waterfallMat);
  curtain.position.set(0, 12.2, 2.2);
  group.add(curtain);

  // Frothy mist cushions at the waterfall splash pool
  const mistMat = track(
    new THREE.MeshBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.72 }),
  );
  const mistGeo = track(new THREE.DodecahedronGeometry(2.1, 1));
  for (let i = -2; i <= 2; i++) {
    const puff = new THREE.Mesh(mistGeo, mistMat);
    puff.position.set(i * 2.4, 0.9 + Math.abs(i) * 0.15, 3.6 + (i % 2) * 0.8);
    puff.scale.set(1.25, 0.65, 1.05);
    group.add(puff);
  }

  return group;
}

/**
 * Helper to bake flat solid color + transform into a non-indexed BufferGeometry
 * with clean (position, normal, color) attributes for single-draw-call InstancedMeshes.
 */
function bakeColoredPart(
  raw: THREE.BufferGeometry,
  hex: number,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.tangent) g.deleteAttribute('tangent');
  if (!g.attributes.normal) g.computeVertexNormals();

  const mat4 = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...scale),
  );
  g.applyMatrix4(mat4);

  const c = new THREE.Color(hex);
  const count = g.attributes.position.count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/**
 * Builds a complete high-craft Nintendo Ring Fit stylized tree (curved bark trunk
 * with flared roots + 6-cluster puffy displaced canopy with warm sunlit top & cool
 * teal-shaded underside) merged into 1 single vertex-colored BufferGeometry (1 draw call!).
 */
export function createMergedStylizedTreeGeometry(palette: FoliagePalette): THREE.BufferGeometry {
  const trunkRaw = createOrganicTrunkGeometry();
  const trunk = trunkRaw.index ? trunkRaw.toNonIndexed() : trunkRaw;
  if (trunk.attributes.uv) trunk.deleteAttribute('uv');
  if (!trunk.attributes.normal) trunk.computeVertexNormals();

  // Warm-to-cool vertical bark shading on the organic curved trunk
  const tPos = trunk.attributes.position;
  const tCols = new Float32Array(tPos.count * 3);
  const barkTop = new THREE.Color(0x8c5a37);
  const barkBot = new THREE.Color(0x52311e);
  const tmp = new THREE.Color();
  for (let i = 0; i < tPos.count; i++) {
    const h = THREE.MathUtils.clamp(tPos.getY(i) / 3.4, 0, 1);
    tmp.copy(barkBot).lerp(barkTop, h);
    tCols[i * 3] = tmp.r;
    tCols[i * 3 + 1] = tmp.g;
    tCols[i * 3 + 2] = tmp.b;
  }
  trunk.setAttribute('color', new THREE.BufferAttribute(tCols, 3));

  const canopyRaw = createPuffyCanopyGeometry(palette);
  const canopy = canopyRaw.index ? canopyRaw.toNonIndexed() : canopyRaw;
  if (canopy.attributes.uv) canopy.deleteAttribute('uv');
  if (!canopy.attributes.normal) canopy.computeVertexNormals();

  const merged = mergeGeometries([trunk, canopy], false);
  trunk.dispose();
  canopy.dispose();
  if (!merged) throw new Error('Failed to merge stylized tree geometry');
  return merged;
}

/**
 * Builds a lush 3-blade curved grass tuft cluster (24 triangles per tuft) so
 * 3,600 InstancedMesh instances display 10,800 waving curved blades in 1 single draw call!
 * Stores height (0..1) in uv.y and per-blade phase offset in uv.x.
 */
export function createMultiBladeGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const blades = [
    { angle: 0.0, height: 0.68, width: 0.14, lean: 0.24, offsetX: 0.0, offsetZ: 0.0, phase: 0.0 },
    { angle: 2.15, height: 0.54, width: 0.12, lean: 0.28, offsetX: -0.09, offsetZ: 0.06, phase: 0.35 },
    { angle: 4.25, height: 0.6, width: 0.13, lean: 0.26, offsetX: 0.09, offsetZ: -0.05, phase: 0.7 },
  ];

  const segments = 3;
  let vertBase = 0;

  for (const b of blades) {
    const cosA = Math.cos(b.angle);
    const sinA = Math.sin(b.angle);

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const halfW = b.width * (1 - t * 0.88) * 0.5;
      const y = t * b.height;
      const bend = t * t * b.lean;

      // Local blade vertices rotated around Y by b.angle
      const lx0 = -halfW;
      const lx1 = halfW;
      const lz = bend;

      const wx0 = lx0 * cosA - lz * sinA + b.offsetX;
      const wz0 = lx0 * sinA + lz * cosA + b.offsetZ;
      const wx1 = lx1 * cosA - lz * sinA + b.offsetX;
      const wz1 = lx1 * sinA + lz * cosA + b.offsetZ;

      positions.push(wx0, y, wz0, wx1, y, wz1);
      uvs.push(b.phase, t, b.phase, t);
    }

    for (let s = 0; s < segments; s++) {
      const row = vertBase + s * 2;
      indices.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);
    }
    vertBase += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a cheerful wildflower clump (3 green stems + white & sunny-yellow blossoms
 * with warm golden centers) for single-draw-call GPU-scrolled InstancedMesh placement.
 */
export function createWildflowerClumpGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const flowers = [
    { x: 0.0, y: 0.44, z: 0.0, petal: 0xffffff, center: 0xfacc15, scale: 1.0 },
    { x: -0.22, y: 0.36, z: 0.14, petal: 0xfef08a, center: 0xf97316, scale: 0.86 },
    { x: 0.2, y: 0.38, z: -0.12, petal: 0xffffff, center: 0xfbbf24, scale: 0.9 },
  ];

  for (const f of flowers) {
    parts.push(
      bakeColoredPart(
        new THREE.CylinderGeometry(0.02, 0.032, f.y, 5),
        0x22a84a,
        [f.x, f.y * 0.5, f.z],
      ),
    );
    // 4-sided star blossom head
    parts.push(
      bakeColoredPart(
        new THREE.CylinderGeometry(0.15 * f.scale, 0.06 * f.scale, 0.06, 5),
        f.petal,
        [f.x, f.y + 0.02, f.z],
      ),
    );
    parts.push(
      bakeColoredPart(
        new THREE.SphereGeometry(0.065 * f.scale, 6, 5),
        f.center,
        [f.x, f.y + 0.055, f.z],
      ),
    );
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge wildflower clump geometry');
  return merged;
}

/**
 * Builds a sweeping, Nintendo-style distant horizon mountain & canyon mesa ring
 * (1 single draw call!) with sunlit jade/lavender peaks and cool cyan-blue bases
 * that melt seamlessly into THREE.FogExp2.
 */
export function createHorizonMountainRingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const peakTop = new THREE.Color(0x9dc7e8);
  const peakSun = new THREE.Color(0xdbeafe);
  const peakMid = new THREE.Color(0x69a4c9);
  const peakBase = new THREE.Color(0x4b879a);
  const tmp = new THREE.Color();

  const peakCount = 26;
  for (let i = 0; i < peakCount; i++) {
    const angle = (i / peakCount) * Math.PI * 2;
    const radius = 122 + (i % 3) * 14;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius - 45;
    const height = 24 + ((i * 17) % 24);
    const width = 20 + ((i * 13) % 16);

    const raw = new THREE.ConeGeometry(width, height, 6, 2);
    const g = raw.index ? raw.toNonIndexed() : raw;
    raw.dispose();
    if (g.attributes.uv) g.deleteAttribute('uv');

    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      let vx = pos.getX(v);
      const vy = pos.getY(v) + height * 0.5;
      let vz = pos.getZ(v);
      const wobble = 1 + 0.16 * Math.sin(vx * 0.25 + i) * Math.cos(vz * 0.25 - i);
      vx *= wobble;
      vz *= wobble;
      pos.setXYZ(v, vx + x, vy - 2.0, vz + z);

      const hNorm = THREE.MathUtils.clamp(vy / height, 0, 1);
      if (hNorm > 0.72) {
        tmp.copy(peakTop).lerp(peakSun, (hNorm - 0.72) / 0.28);
      } else if (hNorm > 0.35) {
        tmp.copy(peakMid).lerp(peakTop, (hNorm - 0.35) / 0.37);
      } else {
        tmp.copy(peakBase).lerp(peakMid, hNorm / 0.35);
      }
      cols[v * 3] = tmp.r;
      cols[v * 3 + 1] = tmp.g;
      cols[v * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge horizon mountain ring');
  return merged;
}

/**
 * Builds a single-draw-call merged Ancient Stone & Wood Watchtower landmark
 * (tapered stone tower, battlements, recessed dark archway, hanging green ivy,
 * wooden lookout platform & bright orange pennant) for epic background scale!
 */
export function createMergedWatchtowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const STONE_LIGHT = 0xc5bca9;
  const STONE_MID = 0xa89f8c;
  const ARCH_DARK = 0x1e293b;
  const WOOD = 0xb5723c;
  const IVY = 0x3ba849;
  const FLAG_ORANGE = 0xff7315;

  // Stone plinth & tapered watchtower shaft
  parts.push(bakeColoredPart(new THREE.CylinderGeometry(2.8, 3.2, 1.3, 4), STONE_MID, [0, 0.65, 0], [0, Math.PI * 0.25, 0]));
  parts.push(bakeColoredPart(new THREE.CylinderGeometry(1.9, 2.75, 8.6, 4), STONE_LIGHT, [0, 5.4, 0], [0, Math.PI * 0.25, 0]));
  parts.push(bakeColoredPart(new THREE.BoxGeometry(3.45, 0.68, 3.45), STONE_MID, [0, 9.9, 0]));

  // 4 corner battlements
  for (const [mx, mz] of [
    [-1.35, -1.35],
    [1.35, -1.35],
    [-1.35, 1.35],
    [1.35, 1.35],
  ] as const) {
    parts.push(bakeColoredPart(new THREE.BoxGeometry(0.72, 0.72, 0.72), STONE_LIGHT, [mx, 10.55, mz]));
  }

  // Recessed archway facing path
  parts.push(bakeColoredPart(new THREE.BoxGeometry(1.75, 2.75, 0.55), STONE_MID, [0, 2.2, 1.85]));
  parts.push(bakeColoredPart(new THREE.BoxGeometry(1.15, 2.15, 0.62), ARCH_DARK, [0, 1.9, 1.9]));

  // Clinging emerald ivy clusters
  for (let i = 0; i < 6; i++) {
    parts.push(
      bakeColoredPart(
        new THREE.DodecahedronGeometry(0.55, 0),
        IVY,
        [-1.35 + (i % 2) * 0.45, 9.2 - i * 1.05, 1.55 + (i % 2) * 0.16],
      ),
    );
  }

  // Wooden lookout balcony beam & fluttering orange flag
  parts.push(bakeColoredPart(new THREE.BoxGeometry(0.26, 0.26, 3.1), WOOD, [1.65, 7.6, 0.5], [0, 0.2, 0]));
  parts.push(bakeColoredPart(new THREE.BoxGeometry(2.2, 0.22, 0.24), WOOD, [1.75, 6.9, 1.0], [0, 0, -0.55]));
  parts.push(bakeColoredPart(new THREE.CylinderGeometry(0.06, 0.08, 3.5, 6), WOOD, [1.25, 12.1, -1.0]));
  parts.push(bakeColoredPart(new THREE.ConeGeometry(0.52, 2.1, 3), FLAG_ORANGE, [2.25, 13.3, -1.0], [0, 0, -Math.PI * 0.5]));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge watchtower geometry');
  return merged;
}

/**
 * Builds a hand-painted cumulus cloud puff with warm sunlit cream-white top
 * transitioning softly to a cool sky-blue shaded underside.
 */
export function createShadedCloudPuffGeometry(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(2.4, 2);
  const g = raw.index ? raw.toNonIndexed() : raw;
  raw.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');

  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const topCol = new THREE.Color(0xfffef8);
  const botCol = new THREE.Color(0xcce7ff);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp((y + 2.2) / 4.4, 0, 1);
    tmp.copy(botCol).lerp(topCol, Math.pow(t, 0.72));
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
