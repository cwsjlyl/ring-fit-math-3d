import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface PartItem {
  geo: THREE.BufferGeometry;
  color: number;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

function mergeParts(items: PartItem[]): THREE.BufferGeometry {
  const ready: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  for (const it of items) {
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    it.geo.dispose();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    if (!g.attributes.normal) g.computeVertexNormals();

    pos.set(...(it.pos ?? [0, 0, 0]));
    euler.set(...(it.rot ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    scl.set(...(it.scale ?? [1, 1, 1]));
    mat4.compose(pos, quat, scl);
    g.applyMatrix4(mat4);

    col.setHex(it.color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    ready.push(g);
  }
  const merged = mergeGeometries(ready, false);
  ready.forEach((r) => r.dispose());
  if (!merged) throw new Error('BiomeBuilders mergeParts failed');
  return merged;
}

/* ============================================================================
   1. GLACIER ADVENTURE BIOME PROPS (Nintendo Bright Arctic Aesthetic)
   ============================================================================ */

/** Multi-tiered snow-laden pine tree on cool teal-green branches (1 draw call!) */
export function createSnowPineTreeGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(0.24, 0.36, 1.8, 7), color: 0x6b4c3b, pos: [0, 0.9, 0] },
    // Tier 1 (bottom)
    { geo: new THREE.ConeGeometry(1.85, 2.2, 8), color: 0x1e6f63, pos: [0, 2.5, 0] },
    { geo: new THREE.ConeGeometry(1.55, 1.05, 8), color: 0xf4fbff, pos: [0, 3.18, 0] },
    // Tier 2 (middle)
    { geo: new THREE.ConeGeometry(1.45, 1.9, 8), color: 0x268574, pos: [0, 4.05, 0] },
    { geo: new THREE.ConeGeometry(1.18, 0.92, 8), color: 0xffffff, pos: [0, 4.65, 0] },
    // Tier 3 (top)
    { geo: new THREE.ConeGeometry(0.95, 1.45, 8), color: 0x2fa08c, pos: [0, 5.4, 0] },
    { geo: new THREE.ConeGeometry(0.75, 0.85, 8), color: 0xffffff, pos: [0, 5.82, 0] },
  ]);
}

/** Giant translucent glossy turquoise frozen arch spanning OVER the track! */
export function createFrozenIceArchGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(0.85, 1.35, 6.2, 6), color: 0x38bdf8, pos: [-5.6, 3.1, 0] },
    { geo: new THREE.CylinderGeometry(0.85, 1.35, 6.2, 6), color: 0x38bdf8, pos: [5.6, 3.1, 0] },
    { geo: new THREE.TorusGeometry(5.6, 0.82, 6, 18, Math.PI), color: 0x7dd3fc, pos: [0, 5.8, 0] },
    // Hanging icicles & crystalline crest
    { geo: new THREE.ConeGeometry(0.42, 1.65, 5), color: 0xe0f2fe, pos: [-2.4, 10.2, 0], rot: [Math.PI, 0, 0] },
    { geo: new THREE.ConeGeometry(0.55, 2.0, 5), color: 0xffffff, pos: [0, 10.6, 0], rot: [Math.PI, 0, 0] },
    { geo: new THREE.ConeGeometry(0.42, 1.65, 5), color: 0xe0f2fe, pos: [2.4, 10.2, 0], rot: [Math.PI, 0, 0] },
  ]);
}

/** Faceted turquoise ice crystal cluster + cozy warm amber frosty lantern post */
export function createGlacierCrystalAndLanternGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Faceted ice crystal cluster
    { geo: new THREE.OctahedronGeometry(0.95, 0), color: 0x38bdf8, pos: [0, 1.15, 0], scale: [0.75, 1.65, 0.75] },
    { geo: new THREE.OctahedronGeometry(0.68, 0), color: 0x7dd3fc, pos: [-0.68, 0.72, 0.25], rot: [0.15, 0.2, 0.35], scale: [0.65, 1.3, 0.65] },
    { geo: new THREE.OctahedronGeometry(0.62, 0), color: 0xbae6fd, pos: [0.65, 0.65, -0.18], rot: [-0.15, 0, -0.32], scale: [0.6, 1.2, 0.6] },
    // Cozy wooden arctic lantern post with warm amber glow for color contrast!
    { geo: new THREE.CylinderGeometry(0.12, 0.16, 2.4, 6), color: 0x8d5b3c, pos: [1.35, 1.2, 0.35] },
    { geo: new THREE.BoxGeometry(0.65, 0.12, 0.14), color: 0x8d5b3c, pos: [1.1, 2.28, 0.35] },
    { geo: new THREE.OctahedronGeometry(0.28, 0), color: 0xffcf40, pos: [0.85, 1.98, 0.35] },
  ]);
}

/** Shimmering stylized Aurora Borealis ribbon floating high in the Glacier sky */
export function createAuroraRibbonMesh(uTime: { value: number }): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(165, 22, 32, 4);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(uv.x * 10.0 + uTime * 1.2) * 3.8;
        p.z += cos(uv.x * 8.0 - uTime * 0.9) * 5.2;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 18.0 + uTime * 1.8) * 0.5 + 0.5;
        vec3 c1 = vec3(0.22, 0.95, 0.78);
        vec3 c2 = vec3(0.45, 0.78, 1.0);
        vec3 c3 = vec3(0.85, 0.55, 1.0);
        vec3 col = mix(mix(c1, c2, wave), c3, smoothstep(0.55, 1.0, vUv.y));
        float edgeX = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float edgeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        gl_FragColor = vec4(col, edgeX * edgeY * 0.58);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 38, -118);
  return mesh;
}

/* ============================================================================
   2. VOLCANO ADVENTURE BIOME PROPS (Upbeat Ring Fit Warm Orange + Violet Shadows)
   ============================================================================ */

/** Massive smoking volcano crater landmark on the distant horizon (1 draw call!) */
export function createVolcanoCraterVistaGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Sculpted terracotta-violet volcanic cone
    { geo: new THREE.CylinderGeometry(11.5, 36, 44, 10), color: 0x6b3248, pos: [0, 20, 0] },
    { geo: new THREE.CylinderGeometry(10.5, 18, 16, 10), color: 0x9a3d42, pos: [0, 34, 0] },
    // Glowing golden-orange caldera lava rim & magma spillways
    { geo: new THREE.TorusGeometry(10.8, 1.65, 6, 16), color: 0xff9f1c, pos: [0, 42, 0], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.CylinderGeometry(9.6, 9.6, 1.2, 12), color: 0xfff07a, pos: [0, 41.8, 0] },
    // Stylized puffy peach-amber steam plumes rising above crater
    { geo: new THREE.DodecahedronGeometry(6.8, 1), color: 0xfdba74, pos: [-3, 50, 0] },
    { geo: new THREE.DodecahedronGeometry(8.2, 1), color: 0xffedd5, pos: [4, 57, -2] },
    { geo: new THREE.DodecahedronGeometry(6.2, 1), color: 0xfed7aa, pos: [11, 63, -4] },
  ]);
}

/** Towering hexagonal basalt rock columns + glowing floating ember shrine */
export function createHexBasaltColumnsGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(1.1, 1.25, 7.6, 6), color: 0x542c44, pos: [0, 3.8, 0] },
    { geo: new THREE.CylinderGeometry(0.95, 1.1, 5.4, 6), color: 0x6e374e, pos: [-1.45, 2.7, 0.7] },
    { geo: new THREE.CylinderGeometry(0.88, 1.0, 4.2, 6), color: 0x7c4048, pos: [1.35, 2.1, -0.55] },
    // Glowing golden magma shrine crystal floating atop center column!
    { geo: new THREE.OctahedronGeometry(0.82, 0), color: 0xffb703, pos: [0, 9.1, 0] },
    { geo: new THREE.TorusGeometry(1.15, 0.14, 6, 18), color: 0xff6b1a, pos: [0, 9.1, 0], rot: [0.45, 0.3, 0] },
  ]);
}

/** Roadside obsidian boulder + charred twisted deadwood + fiery orange/gold volcanic ferns */
export function createVolcanicPropsGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Obsidian boulder
    { geo: new THREE.DodecahedronGeometry(0.95, 0), color: 0x3f2338, pos: [0, 0.55, 0], scale: [1.2, 0.85, 1.0] },
    // Glowing magma crystal jutting from rock
    { geo: new THREE.OctahedronGeometry(0.45, 0), color: 0xff9f1c, pos: [0.45, 1.1, 0.2], scale: [0.65, 1.5, 0.65] },
    // Fiery spiky orange/gold volcanic fern fronds
    { geo: new THREE.ConeGeometry(0.24, 1.25, 4), color: 0xf97316, pos: [-0.75, 0.65, 0.35], rot: [0.35, 0, 0.55] },
    { geo: new THREE.ConeGeometry(0.22, 1.1, 4), color: 0xfacc15, pos: [-0.55, 0.72, -0.25], rot: [-0.35, 0.2, 0.35] },
    { geo: new THREE.ConeGeometry(0.22, 1.15, 4), color: 0xfb7185, pos: [0.85, 0.62, -0.28], rot: [-0.25, 0, -0.5] },
  ]);
}

/* ============================================================================
   3. GALAXY / STARLIGHT BIOME PROPS (Luminous Cosmic Neon Adventure)
   ============================================================================ */

/** Glowing ringed pastel-violet/cyan planet on the Galaxy horizon (1 draw call!) */
export function createRingedPlanetVistaGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.SphereGeometry(14, 16, 14), color: 0x8b5cf6, pos: [0, 0, 0] },
    { geo: new THREE.TorusGeometry(22, 2.2, 6, 28), color: 0x38bdf8, pos: [0, 0, 0], rot: [1.28, 0.32, 0] },
    { geo: new THREE.TorusGeometry(26.5, 0.9, 6, 28), color: 0xf0abfc, pos: [0, 0, 0], rot: [1.28, 0.32, 0] },
    { geo: new THREE.SphereGeometry(3.4, 10, 10), color: 0xfde047, pos: [-24, 11, 4] },
  ]);
}

/** Crystalline star-pillars + glowing cosmic flora & floating neon ring */
export function createStarPillarAndFloraGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(0.45, 0.78, 5.6, 6), color: 0x4f46e5, pos: [0, 2.8, 0] },
    { geo: new THREE.OctahedronGeometry(0.95, 0), color: 0x38bdf8, pos: [0, 6.5, 0] },
    { geo: new THREE.TorusGeometry(1.35, 0.12, 6, 20), color: 0xf0abfc, pos: [0, 6.5, 0], rot: [Math.PI * 0.4, 0.3, 0] },
    // Bioluminescent cosmic mushroom beside pillar
    { geo: new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6), color: 0xc4b5fd, pos: [1.25, 0.55, 0.4] },
    { geo: new THREE.SphereGeometry(0.75, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), color: 0x22d3ee, pos: [1.25, 1.05, 0.4] },
  ]);
}

/* ============================================================================
   4. 彩雲聖若瑟小學 (CWSJ) 3D SCHOOL CAMPUS FINISH LINE LANDMARK
      Faithfully inspired by cwsjlyl/scool_3D_tour_guide (only 2 draw calls!)
   ============================================================================ */

export function createCwsjSchoolFinishLandmark(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CWSJSchoolFinish';

  const WHITE_WALL = 0xf7f9fa;
  const MINT_WALL = 0xeef4f0;
  const RAIL_MINT = 0x2e8b6f;
  const GLASS_BLUE = 0x7cb3d1;
  const CANOPY_BLUE = 0x3482bf;
  const GATE_GOLD = 0xf4b942;
  const GATE_BLUE = 0x3b82c4;
  const SOLAR_DARK = 0x1e3a5f;
  const ROOF_GRAY = 0xd6dde0;

  const parts: PartItem[] = [];

  // 1. Open Welcoming Center School Gate straddling the running track!
  parts.push(
    { geo: new THREE.BoxGeometry(0.95, 5.2, 1.1), color: WHITE_WALL, pos: [-5.1, 2.6, 5.2] },
    { geo: new THREE.BoxGeometry(0.95, 5.2, 1.1), color: WHITE_WALL, pos: [5.1, 2.6, 5.2] },
    { geo: new THREE.BoxGeometry(11.4, 0.65, 1.5), color: WHITE_WALL, pos: [0, 5.45, 5.2] },
    // Iconic CWSJ Blue + Golden-Yellow School Gate Banner!
    { geo: new THREE.BoxGeometry(9.8, 1.05, 0.25), color: GATE_BLUE, pos: [0, 5.25, 6.02] },
    { geo: new THREE.BoxGeometry(9.3, 0.72, 0.3), color: GATE_GOLD, pos: [0, 5.25, 6.06] },
  );

  // 2. Main 6-Storey School Building (Left/Center behind gate)
  parts.push(
    { geo: new THREE.BoxGeometry(20.0, 14.2, 6.4), color: WHITE_WALL, pos: [-4.0, 7.1, -2.5] },
    // Iconic Royal-Blue Ground-Floor Wave Canopy!
    { geo: new THREE.BoxGeometry(18.6, 0.24, 2.2), color: CANOPY_BLUE, pos: [-4.0, 3.25, 1.55], rot: [0.16, 0, 0] },
    // Rooftop parapet, stairwell house & 4 solar panels
    { geo: new THREE.BoxGeometry(20.4, 0.55, 6.8), color: ROOF_GRAY, pos: [-4.0, 14.4, -2.5] },
    { geo: new THREE.BoxGeometry(3.2, 2.1, 2.6), color: MINT_WALL, pos: [-11.0, 15.5, -2.5] },
    { geo: new THREE.BoxGeometry(2.6, 0.14, 1.8), color: SOLAR_DARK, pos: [-5.5, 14.95, -2.5], rot: [0.22, 0, 0] },
    { geo: new THREE.BoxGeometry(2.6, 0.14, 1.8), color: SOLAR_DARK, pos: [-1.5, 14.95, -2.5], rot: [0.22, 0, 0] },
    { geo: new THREE.BoxGeometry(2.6, 0.14, 1.8), color: SOLAR_DARK, pos: [2.5, 14.95, -2.5], rot: [0.22, 0, 0] },
  );

  // 5 rows of Classroom Window Bays & Mint Corridor Railings across Main Wing
  for (let floor = 1; floor <= 5; floor++) {
    const fy = 1.6 + floor * 2.3;
    parts.push({ geo: new THREE.BoxGeometry(19.6, 0.34, 0.3), color: RAIL_MINT, pos: [-4.0, fy - 0.55, 0.82] });
    for (let w = 0; w < 6; w++) {
      parts.push({
        geo: new THREE.BoxGeometry(2.35, 1.18, 0.18),
        color: GLASS_BLUE,
        pos: [-11.6 + w * 3.05, fy + 0.25, 0.72],
      });
    }
  }

  // 3. Taller 7-Storey East Wing Annex (Right side) + Rooftop Water Tank & Golden Cross!
  parts.push(
    { geo: new THREE.BoxGeometry(8.2, 17.2, 7.2), color: MINT_WALL, pos: [10.4, 8.6, -2.2] },
    { geo: new THREE.BoxGeometry(8.6, 0.55, 7.6), color: ROOF_GRAY, pos: [10.4, 17.4, -2.2] },
    { geo: new THREE.CylinderGeometry(1.1, 1.1, 1.8, 10), color: 0xe2e8f0, pos: [11.6, 18.6, -2.8] },
    // School Cross Emblem atop East Wing facade
    { geo: new THREE.BoxGeometry(0.32, 2.2, 0.22), color: GATE_GOLD, pos: [10.4, 15.8, 1.52] },
    { geo: new THREE.BoxGeometry(1.35, 0.32, 0.22), color: GATE_GOLD, pos: [10.4, 16.25, 1.52] },
  );
  for (let floor = 1; floor <= 5; floor++) {
    const fy = 1.6 + floor * 2.3;
    parts.push({ geo: new THREE.BoxGeometry(6.6, 1.18, 0.18), color: GLASS_BLUE, pos: [10.4, fy + 0.25, 1.44] });
  }

  const buildingMesh = new THREE.Mesh(
    mergeParts(parts),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.74,
      metalness: 0.08,
    }),
  );
  buildingMesh.receiveShadow = true;
  group.add(buildingMesh);

  // 4. Crisp High-Contrast Bilingual Signboard ("彩雲聖若瑟小學 · CWSJ") (2nd draw call!)
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 768;
  signCanvas.height = 160;
  const ctx = signCanvas.getContext('2d')!;
  ctx.fillStyle = '#1d4ed8';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(8, 8, 752, 144, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px "M PLUS Rounded 1c", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🏫 彩雲聖若瑟小學', 384, 78);

  ctx.fillStyle = '#fef08a';
  ctx.font = '800 26px "M PLUS Rounded 1c", sans-serif';
  ctx.fillText("CHOI WAN ST. JOSEPH'S PRIMARY SCHOOL · 終點站", 384, 126);

  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 1.92),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true }),
  );
  signMesh.position.set(0, 6.95, 6.12);
  group.add(signMesh);

  group.visible = false;
  return group;
}
