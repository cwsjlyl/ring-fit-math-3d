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
   1. GLACIER ADVENTURE BIOME PROPS (Concept-Art Bright Pastel Arctic Aesthetic)
   ============================================================================ */

/** Multi-tiered snow-laden pine tree on cool teal-green branches (1 draw call!) */
export function createSnowPineTreeGeometry(): THREE.BufferGeometry {
  return mergeParts([
    { geo: new THREE.CylinderGeometry(0.24, 0.36, 1.8, 7), color: 0x6b4c3b, pos: [0, 0.9, 0] },
    { geo: new THREE.ConeGeometry(1.85, 2.2, 8), color: 0x1e6f63, pos: [0, 2.5, 0] },
    { geo: new THREE.ConeGeometry(1.55, 1.05, 8), color: 0xf4fbff, pos: [0, 3.18, 0] },
    { geo: new THREE.ConeGeometry(1.45, 1.9, 8), color: 0x268574, pos: [0, 4.05, 0] },
    { geo: new THREE.ConeGeometry(1.18, 0.92, 8), color: 0xffffff, pos: [0, 4.65, 0] },
    { geo: new THREE.ConeGeometry(0.95, 1.45, 8), color: 0x2fa08c, pos: [0, 5.4, 0] },
    { geo: new THREE.ConeGeometry(0.75, 0.85, 8), color: 0xffffff, pos: [0, 5.82, 0] },
  ]);
}

/**
 * Concept-Art Monumental Translucent Frozen Ice Arch spanning OVER the track:
 * Layered glacier cliffs, snow-capped top, hanging icicle clusters, glowing cyan >>> boost chevrons,
 * and overhead suspension cable with hanging glowing cyan icy rings & stars!
 */
export function createFrozenIceArchGeometry(): THREE.BufferGeometry {
  const parts: PartItem[] = [
    // Layered sculpted glacier cliff pillars left & right
    { geo: new THREE.CylinderGeometry(1.35, 2.4, 7.2, 6), color: 0x38bdf8, pos: [-6.4, 3.6, 0] },
    { geo: new THREE.CylinderGeometry(1.35, 2.4, 7.2, 6), color: 0x38bdf8, pos: [6.4, 3.6, 0] },
    { geo: new THREE.DodecahedronGeometry(2.1, 0), color: 0x7dd3fc, pos: [-7.6, 5.8, -0.4], scale: [1.2, 1.6, 1.0] },
    { geo: new THREE.DodecahedronGeometry(2.1, 0), color: 0x7dd3fc, pos: [7.6, 5.8, -0.4], scale: [1.2, 1.6, 1.0] },
    // Snow-capped ledges atop cliff shoulders
    { geo: new THREE.CylinderGeometry(2.3, 2.0, 0.9, 6), color: 0xf8fafc, pos: [-6.8, 7.2, 0] },
    { geo: new THREE.CylinderGeometry(2.3, 2.0, 0.9, 6), color: 0xf8fafc, pos: [6.8, 7.2, 0] },
    // Massive translucent turquoise ice arch spanning over the track + snowy crest
    { geo: new THREE.TorusGeometry(6.3, 1.05, 6, 18, Math.PI), color: 0x67e8f9, pos: [0, 6.2, 0] },
    { geo: new THREE.TorusGeometry(6.45, 0.55, 5, 16, Math.PI), color: 0xffffff, pos: [0, 6.85, 0] },
    // Overhead cable + 2 hanging glowing icy rings & floating blue/gold stars!
    { geo: new THREE.CylinderGeometry(0.05, 0.05, 12.6, 5), color: 0x94a3b8, pos: [0, 8.9, 2.2], rot: [0, 0, Math.PI * 0.5] },
    { geo: new THREE.TorusGeometry(0.82, 0.13, 6, 16), color: 0x38bdf8, pos: [-2.1, 7.6, 2.2] },
    { geo: new THREE.TorusGeometry(0.82, 0.13, 6, 16), color: 0x7dd3fc, pos: [2.1, 7.6, 2.2] },
    { geo: new THREE.OctahedronGeometry(0.45, 0), color: 0xfde047, pos: [0, 8.1, 2.2] },
    { geo: new THREE.OctahedronGeometry(0.36, 0), color: 0x7dd3fc, pos: [-4.2, 8.2, 2.2] },
    { geo: new THREE.OctahedronGeometry(0.36, 0), color: 0x7dd3fc, pos: [4.2, 8.2, 2.2] },
  ];

  // Clusters of sharp hanging icicles underneath the arch!
  const icicleXs = [-4.2, -2.9, -1.6, -0.3, 1.1, 2.5, 3.8];
  for (let i = 0; i < icicleXs.length; i++) {
    const ix = icicleXs[i];
    const archY = 6.2 + Math.sqrt(Math.max(1, 6.3 * 6.3 - ix * ix)) - 1.15;
    const h = 1.35 + (i % 3) * 0.45;
    parts.push({
      geo: new THREE.ConeGeometry(0.24 + (i % 2) * 0.08, h, 5),
      color: i % 2 === 0 ? 0xe0f2fe : 0xbae6fd,
      pos: [ix, archY - h * 0.35, 0.25],
      rot: [Math.PI, 0, 0],
    });
  }

  // Glowing cyan boost chevrons (>>>) on both inner ice walls!
  for (let c = 0; c < 3; c++) {
    const cz = 1.6 - c * 0.72;
    parts.push(
      { geo: new THREE.BoxGeometry(0.14, 0.56, 0.22), color: 0x22d3ee, pos: [-5.15, 2.55, cz], rot: [0.65, 0, 0] },
      { geo: new THREE.BoxGeometry(0.14, 0.56, 0.22), color: 0x22d3ee, pos: [-5.15, 2.15, cz], rot: [-0.65, 0, 0] },
      { geo: new THREE.BoxGeometry(0.14, 0.56, 0.22), color: 0x22d3ee, pos: [5.15, 2.55, cz], rot: [0.65, 0, 0] },
      { geo: new THREE.BoxGeometry(0.14, 0.56, 0.22), color: 0x22d3ee, pos: [5.15, 2.15, cz], rot: [-0.65, 0, 0] },
    );
  }

  return mergeParts(parts);
}

/**
 * Concept-Art Glacier Cozy Landmarks & Wildlife (1 InstancedMesh draw call):
 * Snow-covered wooden fences, snowflake wooden signpost, cozy warm-amber lantern,
 * faceted turquoise ice crystals, cute waddling penguin & white snow rabbit on a snowy ledge!
 */
export function createGlacierCrystalAndLanternGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Snowy cliff ledge pedestal
    { geo: new THREE.CylinderGeometry(1.75, 2.25, 1.35, 7), color: 0x7dd3fc, pos: [0, 0.65, 0] },
    { geo: new THREE.CylinderGeometry(1.85, 1.8, 0.35, 7), color: 0xf8fafc, pos: [0, 1.38, 0] },

    // Cute Low-Poly Penguin perched on the snowy ledge!
    { geo: new THREE.CapsuleGeometry(0.28, 0.44, 5, 8), color: 0x1e293b, pos: [-0.45, 1.98, 0.2] },
    { geo: new THREE.SphereGeometry(0.23, 8, 8), color: 0xffffff, pos: [-0.45, 1.92, 0.36], scale: [0.9, 1.2, 0.6] },
    { geo: new THREE.ConeGeometry(0.09, 0.24, 5), color: 0xf97316, pos: [-0.45, 2.25, 0.48], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.BoxGeometry(0.14, 0.06, 0.2), color: 0xf97316, pos: [-0.57, 1.58, 0.28] },
    { geo: new THREE.BoxGeometry(0.14, 0.06, 0.2), color: 0xf97316, pos: [-0.33, 1.58, 0.28] },

    // Cute White Snow Rabbit beside the penguin!
    { geo: new THREE.SphereGeometry(0.24, 8, 8), color: 0xffffff, pos: [0.45, 1.76, 0.25], scale: [0.95, 0.88, 1.1] },
    { geo: new THREE.SphereGeometry(0.16, 8, 8), color: 0xffffff, pos: [0.45, 2.02, 0.32] },
    { geo: new THREE.CapsuleGeometry(0.04, 0.22, 4, 6), color: 0xf8fafc, pos: [0.38, 2.28, 0.3], rot: [0, 0, 0.18] },
    { geo: new THREE.CapsuleGeometry(0.04, 0.22, 4, 6), color: 0xf8fafc, pos: [0.52, 2.28, 0.3], rot: [0, 0, -0.18] },
    { geo: new THREE.SphereGeometry(0.07, 6, 6), color: 0xf1f5f9, pos: [0.45, 1.76, -0.02] },

    // Faceted turquoise ice crystals beside the ledge
    { geo: new THREE.OctahedronGeometry(0.85, 0), color: 0x38bdf8, pos: [-1.45, 1.1, -0.35], scale: [0.7, 1.6, 0.7] },
    { geo: new THREE.OctahedronGeometry(0.58, 0), color: 0xbae6fd, pos: [-2.05, 0.72, -0.1], rot: [0.15, 0.2, 0.35], scale: [0.6, 1.25, 0.6] },

    // Rustic wooden signpost with white snowflake badge + snow cap
    { geo: new THREE.CylinderGeometry(0.1, 0.13, 1.85, 6), color: 0x8d5b3c, pos: [1.55, 0.92, 0.5] },
    { geo: new THREE.BoxGeometry(1.05, 0.42, 0.12), color: 0xa16207, pos: [1.55, 1.52, 0.5] },
    { geo: new THREE.OctahedronGeometry(0.15, 0), color: 0xffffff, pos: [1.55, 1.52, 0.59], scale: [1, 1, 0.3] },
    { geo: new THREE.BoxGeometry(1.08, 0.12, 0.16), color: 0xffffff, pos: [1.55, 1.76, 0.5] },

    // Cozy warm-amber glowing arctic lantern post + snow-covered wooden fence rail!
    { geo: new THREE.CylinderGeometry(0.1, 0.14, 2.5, 6), color: 0x7c4d32, pos: [0.95, 2.45, -0.4] },
    { geo: new THREE.BoxGeometry(0.6, 0.1, 0.12), color: 0x7c4d32, pos: [0.72, 3.55, -0.4] },
    { geo: new THREE.OctahedronGeometry(0.28, 0), color: 0xffcf40, pos: [0.48, 3.28, -0.4] },
    { geo: new THREE.BoxGeometry(2.1, 0.16, 0.12), color: 0x8d5b3c, pos: [-0.2, 0.65, 1.45] },
    { geo: new THREE.BoxGeometry(2.15, 0.12, 0.16), color: 0xffffff, pos: [-0.2, 0.78, 1.45] },
  ]);
}

/**
 * Concept-Art Glacier Wooden Rope Suspension Bridge over the Glacial River + Floating Ice Floes!
 */
export function createGlacierBridgeAndFloesGeometry(): THREE.BufferGeometry {
  const parts: PartItem[] = [
    // Bridge end posts on left & right banks of the river
    { geo: new THREE.CylinderGeometry(0.22, 0.26, 2.6, 6), color: 0x7c4d32, pos: [-6.6, 1.3, -1.2] },
    { geo: new THREE.CylinderGeometry(0.22, 0.26, 2.6, 6), color: 0x7c4d32, pos: [-6.6, 1.3, 1.2] },
    { geo: new THREE.CylinderGeometry(0.22, 0.26, 2.6, 6), color: 0x7c4d32, pos: [6.6, 1.3, -1.2] },
    { geo: new THREE.CylinderGeometry(0.22, 0.26, 2.6, 6), color: 0x7c4d32, pos: [6.6, 1.3, 1.2] },
    // Suspension rope cables
    { geo: new THREE.CylinderGeometry(0.06, 0.06, 13.4, 5), color: 0xd6b88e, pos: [0, 2.15, -1.2], rot: [0, 0, Math.PI * 0.5] },
    { geo: new THREE.CylinderGeometry(0.06, 0.06, 13.4, 5), color: 0xd6b88e, pos: [0, 2.15, 1.2], rot: [0, 0, Math.PI * 0.5] },
  ];
  // Curved wooden bridge planks
  for (let p = -5; p <= 5; p++) {
    const px = p * 1.15;
    const sag = -Math.cos((p / 5) * Math.PI * 0.5) * 0.45 + 0.95;
    parts.push({ geo: new THREE.BoxGeometry(0.85, 0.14, 2.2), color: p % 2 === 0 ? 0x9c6644 : 0xb07d56, pos: [px, sag, 0] });
  }
  // Drifting flat white-topped floating ice floes in the glacial river!
  parts.push(
    { geo: new THREE.CylinderGeometry(2.1, 1.85, 0.45, 7), color: 0x7dd3fc, pos: [-2.4, 0.1, 5.5] },
    { geo: new THREE.CylinderGeometry(2.05, 2.05, 0.16, 7), color: 0xffffff, pos: [-2.4, 0.34, 5.5] },
    { geo: new THREE.CylinderGeometry(1.55, 1.35, 0.4, 6), color: 0x7dd3fc, pos: [2.2, 0.1, -6.0] },
    { geo: new THREE.CylinderGeometry(1.5, 1.5, 0.14, 6), color: 0xffffff, pos: [2.2, 0.32, -6.0] },
    { geo: new THREE.CylinderGeometry(1.25, 1.1, 0.35, 6), color: 0xbae6fd, pos: [0.4, 0.08, 11.5] },
    { geo: new THREE.CylinderGeometry(1.2, 1.2, 0.14, 6), color: 0xffffff, pos: [0.4, 0.28, 11.5] },
  );
  return mergeParts(parts);
}

/**
 * Concept-Art Towering Frozen Waterfall + Glowing Blue Ice Cave Tunnel carved into the cliffside!
 */
export function createGlacierWaterfallAndCaveGroup(uTime: { value: number }): THREE.Group {
  const group = new THREE.Group();
  const cliffGeo = mergeParts([
    // Left cliff housing the glowing blue ice cave tunnel
    { geo: new THREE.CylinderGeometry(7.5, 12.0, 22, 7), color: 0x38bdf8, pos: [-16, 10, -4] },
    { geo: new THREE.CylinderGeometry(8.0, 7.6, 2.2, 7), color: 0xf8fafc, pos: [-16, 21.5, -4] },
    // Glowing blue Ice Cave Tunnel archway opening!
    { geo: new THREE.TorusGeometry(4.4, 1.35, 6, 14, Math.PI), color: 0x0ea5e9, pos: [-14, 3.2, 4.8] },
    { geo: new THREE.CircleGeometry(3.6, 12), color: 0x0284c7, pos: [-14, 3.6, 4.2] },
    { geo: new THREE.CircleGeometry(2.1, 10), color: 0x67e8f9, pos: [-14, 3.6, 4.35] },
    // Right waterfall cliffs flanking the frozen cascade
    { geo: new THREE.CylinderGeometry(8.5, 13.5, 28, 7), color: 0x7dd3fc, pos: [11, 13, -4] },
    { geo: new THREE.CylinderGeometry(8.5, 13.5, 26, 7), color: 0x38bdf8, pos: [27, 12, -4] },
    { geo: new THREE.CylinderGeometry(9.0, 8.6, 2.4, 7), color: 0xffffff, pos: [11, 27.5, -4] },
    { geo: new THREE.CylinderGeometry(9.0, 8.6, 2.4, 7), color: 0xffffff, pos: [27, 25.5, -4] },
    // Mist foam mounds at base of frozen waterfall
    { geo: new THREE.DodecahedronGeometry(3.4, 1), color: 0xf0f9ff, pos: [19, 1.2, 3.2], scale: [1.9, 0.7, 1.2] },
  ]);
  group.add(
    new THREE.Mesh(
      cliffGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.22,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.2,
        flatShading: true,
      }),
    ),
  );

  // Shimmering animated Glacial Waterfall curtain
  const wfMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float flow = sin(vUv.y * 26.0 + uTime * 8.5 + sin(vUv.x * 14.0) * 1.4) * 0.5 + 0.5;
        float streaks = smoothstep(0.55, 0.94, flow);
        float foam = smoothstep(0.26, 0.0, vUv.y);
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        vec3 col = mix(vec3(0.32, 0.85, 1.0), vec3(0.97, 0.99, 1.0), clamp(streaks * 0.7 + foam * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col, edge * 0.92);
      }
    `,
  });
  const wfCurtain = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 27), wfMat);
  wfCurtain.position.set(19, 13.5, 1.2);
  group.add(wfCurtain);

  group.position.set(0, -0.2, -122);
  return group;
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
   2. VOLCANO ADVENTURE BIOME PROPS (Concept-Art Erupting Volcano + Basalt Cliffs)
   ============================================================================ */

/**
 * Concept-Art Massive Erupting Volcano Cone on Horizon:
 * Glowing molten lava fissures streaming down flanks + sunlit-lit billowing volumetric smoke plume!
 */
export function createVolcanoCraterVistaGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Sculpted terracotta-violet volcanic mountain cone
    { geo: new THREE.CylinderGeometry(10.5, 42, 48, 12), color: 0x5c2c42, pos: [0, 22, 0] },
    { geo: new THREE.CylinderGeometry(10.2, 20, 18, 12), color: 0x8a3842, pos: [0, 37, 0] },
    // Glowing molten lava fissures streaming down the volcano slopes!
    { geo: new THREE.BoxGeometry(2.2, 34, 2.2), color: 0xff8c00, pos: [-9.5, 24, 15.5], rot: [-0.46, 0.32, 0.38] },
    { geo: new THREE.BoxGeometry(1.8, 30, 1.8), color: 0xffd166, pos: [4.5, 25, 17.2], rot: [-0.52, -0.22, -0.28] },
    { geo: new THREE.BoxGeometry(2.0, 26, 2.0), color: 0xff6b1a, pos: [14.0, 20, 14.5], rot: [-0.42, -0.5, -0.45] },
    // Glowing golden-orange caldera lava rim & bright magma core
    { geo: new THREE.TorusGeometry(10.6, 1.8, 6, 16), color: 0xff9f1c, pos: [0, 45.5, 0], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.CylinderGeometry(9.6, 9.6, 1.4, 12), color: 0xfff380, pos: [0, 45.2, 0] },
    // Billowing, sunlit-lit volumetric smoke plume towering over the crater!
    { geo: new THREE.DodecahedronGeometry(8.5, 1), color: 0x7c4a58, pos: [-5, 55, 0] },
    { geo: new THREE.DodecahedronGeometry(11.5, 1), color: 0x9d5c63, pos: [3, 63, -2] },
    { geo: new THREE.DodecahedronGeometry(10.0, 1), color: 0xfdba74, pos: [13, 68, -4] },
    { geo: new THREE.DodecahedronGeometry(9.2, 1), color: 0x6b3e52, pos: [-14, 65, -3] },
    { geo: new THREE.DodecahedronGeometry(8.0, 1), color: 0xffedd5, pos: [21, 72, -5] },
  ]);
}

/**
 * Concept-Art Weathered Stone Arch Bridge + Rustic Wooden Scaffolding Towers + Overhead Gold Stars & Rings!
 */
export function createVolcanoArchAndScaffoldGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Ancient weathered basalt stone arch spanning over/beside the track
    { geo: new THREE.CylinderGeometry(1.25, 1.85, 6.8, 7), color: 0x523144, pos: [-6.6, 3.4, 0] },
    { geo: new THREE.CylinderGeometry(1.25, 1.85, 6.8, 7), color: 0x523144, pos: [6.6, 3.4, 0] },
    { geo: new THREE.TorusGeometry(6.5, 1.05, 6, 16, Math.PI), color: 0x683e52, pos: [0, 6.4, 0] },
    // Rustic wooden scaffolding tower perched on the left cliff
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 9.5, 6), color: 0x8b5a2b, pos: [-10.8, 4.75, -1.4] },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 9.5, 6), color: 0x8b5a2b, pos: [-8.2, 4.75, -1.4] },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 9.5, 6), color: 0x8b5a2b, pos: [-10.8, 4.75, 1.2] },
    { geo: new THREE.CylinderGeometry(0.16, 0.2, 9.5, 6), color: 0x8b5a2b, pos: [-8.2, 4.75, 1.2] },
    { geo: new THREE.BoxGeometry(3.2, 0.28, 3.2), color: 0xa47148, pos: [-9.5, 6.2, -0.1] },
    { geo: new THREE.BoxGeometry(3.2, 0.28, 3.2), color: 0xa47148, pos: [-9.5, 9.2, -0.1] },
    // Overhead rope cable + suspended glowing gold stars & hanging adventure rings!
    { geo: new THREE.CylinderGeometry(0.05, 0.05, 14.5, 5), color: 0xd6b88e, pos: [0, 8.8, 2.4], rot: [0, 0, Math.PI * 0.5] },
    { geo: new THREE.OctahedronGeometry(0.46, 0), color: 0xffe066, pos: [-3.4, 8.9, 2.4] },
    { geo: new THREE.OctahedronGeometry(0.46, 0), color: 0xffe066, pos: [-1.1, 8.9, 2.4] },
    { geo: new THREE.OctahedronGeometry(0.46, 0), color: 0xffe066, pos: [1.1, 8.9, 2.4] },
    { geo: new THREE.OctahedronGeometry(0.46, 0), color: 0xffe066, pos: [3.4, 8.9, 2.4] },
    { geo: new THREE.TorusGeometry(0.68, 0.11, 6, 16), color: 0xffb703, pos: [-2.2, 7.6, 2.4] },
    { geo: new THREE.TorusGeometry(0.68, 0.11, 6, 16), color: 0xffb703, pos: [2.2, 7.6, 2.4] },
  ]);
}

/**
 * Concept-Art Tiered Hexagonal Basalt Columns + Floating Volcanic Rock Islands + Glowing Boost Chevrons (>>>)!
 */
export function createHexBasaltColumnsGeometry(): THREE.BufferGeometry {
  const parts: PartItem[] = [
    // Tiered hexagonal basalt column cluster
    { geo: new THREE.CylinderGeometry(1.15, 1.32, 8.2, 6), color: 0x4f2b42, pos: [0, 4.1, 0] },
    { geo: new THREE.CylinderGeometry(0.98, 1.15, 5.8, 6), color: 0x673850, pos: [-1.5, 2.9, 0.7] },
    { geo: new THREE.CylinderGeometry(0.92, 1.05, 4.4, 6), color: 0x7a4250, pos: [1.4, 2.2, -0.55] },
    // Glowing golden magma shrine crystal floating atop center column
    { geo: new THREE.OctahedronGeometry(0.82, 0), color: 0xffb703, pos: [0, 9.6, 0] },
    { geo: new THREE.TorusGeometry(1.15, 0.14, 6, 18), color: 0xff6b1a, pos: [0, 9.6, 0], rot: [0.45, 0.3, 0] },
    // Floating volcanic rock island hovering over the magma!
    { geo: new THREE.ConeGeometry(1.55, 2.6, 6), color: 0x4a253b, pos: [3.2, 5.4, 2.5], rot: [Math.PI, 0, 0] },
    { geo: new THREE.CylinderGeometry(1.6, 1.55, 0.45, 6), color: 0x7a4250, pos: [3.2, 6.8, 2.5] },
  ];
  // Glowing amber-orange & cyan boost chevrons (>>>) carved into the basalt cliff wall!
  for (let c = 0; c < 3; c++) {
    const col = c === 1 ? 0x22d3ee : 0xff9f1c;
    const cz = 1.6 - c * 0.75;
    parts.push(
      { geo: new THREE.BoxGeometry(0.18, 0.62, 0.24), color: col, pos: [1.65, 2.7, cz], rot: [0.65, 0, 0] },
      { geo: new THREE.BoxGeometry(0.18, 0.62, 0.24), color: col, pos: [1.65, 2.25, cz], rot: [-0.65, 0, 0] },
    );
  }
  return mergeParts(parts);
}

/**
 * Concept-Art Roadside Circular Steam/Geyser Vent + Obsidian Boulder + Magma Crystal + Fiery Ferns!
 */
export function createVolcanicPropsGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Circular metallic steam/geyser vent nozzle along track edge!
    { geo: new THREE.CylinderGeometry(0.75, 0.92, 0.5, 10), color: 0x64748b, pos: [0, 0.25, 0] },
    { geo: new THREE.TorusGeometry(0.62, 0.14, 6, 12), color: 0x94a3b8, pos: [0, 0.52, 0], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.46, 0.46, 0.12, 10), color: 0xffa62b, pos: [0, 0.5, 0] },
    // Puffing white-cream steam cloud rising from the geyser vent
    { geo: new THREE.DodecahedronGeometry(0.42, 0), color: 0xfff7ed, pos: [0, 1.35, 0] },
    { geo: new THREE.DodecahedronGeometry(0.58, 0), color: 0xffedd5, pos: [0.1, 2.15, -0.05] },
    // Obsidian boulder + glowing magma crystal + fiery spiky volcanic ferns
    { geo: new THREE.DodecahedronGeometry(0.85, 0), color: 0x3f2338, pos: [1.35, 0.5, -0.35], scale: [1.2, 0.85, 1.0] },
    { geo: new THREE.OctahedronGeometry(0.42, 0), color: 0xff9f1c, pos: [1.65, 1.05, -0.15], scale: [0.65, 1.5, 0.65] },
    { geo: new THREE.ConeGeometry(0.22, 1.15, 4), color: 0xf97316, pos: [-1.05, 0.6, 0.35], rot: [0.35, 0, 0.55] },
    { geo: new THREE.ConeGeometry(0.2, 1.05, 4), color: 0xfacc15, pos: [-0.85, 0.68, -0.25], rot: [-0.35, 0.2, 0.35] },
  ]);
}

/**
 * Concept-Art Flowing Lava Waterfall cascading down dark basalt cliffs into the glowing magma river!
 */
export function createVolcanoLavaWaterfallGroup(uTime: { value: number }): THREE.Group {
  const group = new THREE.Group();
  const cliffGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(8.0, 12.5, 24, 7), color: 0x4b2439, pos: [-11, 11, -3] },
    { geo: new THREE.CylinderGeometry(8.0, 12.5, 22, 7), color: 0x5c2c42, pos: [11, 10, -3] },
    { geo: new THREE.DodecahedronGeometry(4.2, 1), color: 0xffb703, pos: [0, 1.0, 2.5], scale: [1.8, 0.6, 1.1] },
  ]);
  group.add(
    new THREE.Mesh(
      cliffGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true }),
    ),
  );

  const lavaMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float flow = sin(vUv.y * 24.0 + uTime * 7.2 + sin(vUv.x * 12.0) * 1.6) * 0.5 + 0.5;
        float core = smoothstep(0.55, 0.96, flow);
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        vec3 col = mix(vec3(0.95, 0.25, 0.06), vec3(1.0, 0.68, 0.12), flow);
        col = mix(col, vec3(1.0, 0.97, 0.72), core * 0.85);
        gl_FragColor = vec4(col, edge * 0.96);
      }
    `,
  });
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 23), lavaMat);
  curtain.position.set(0, 11.5, 1.2);
  group.add(curtain);

  group.position.set(19, -0.2, -116);
  group.rotation.y = -0.24;
  return group;
}

/* ============================================================================
   3. GALAXY / STARLIGHT BIOME PROPS (Super Mario Galaxy × Ring Fit Aesthetic)
   ============================================================================ */

/** Stylized Ringed Gas-Giant Planets (warm gold/amber Saturn + cool teal planet + golden moon) */
export function createRingedPlanetVistaGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Main warm golden-orange ringed gas giant
    { geo: new THREE.SphereGeometry(14.5, 18, 16), color: 0xf59e0b, pos: [0, 0, 0] },
    { geo: new THREE.TorusGeometry(23, 2.4, 6, 30), color: 0xffd166, pos: [0, 0, 0], rot: [1.26, 0.34, 0] },
    { geo: new THREE.TorusGeometry(28, 1.1, 6, 30), color: 0xf07eff, pos: [0, 0, 0], rot: [1.26, 0.34, 0] },
    // Secondary cool teal ringed planet on the left sky
    { geo: new THREE.SphereGeometry(9.5, 14, 12), color: 0x22d3ee, pos: [-54, -6, 12] },
    { geo: new THREE.TorusGeometry(15.2, 1.3, 6, 24), color: 0xbae6fd, pos: [-54, -6, 12], rot: [1.18, -0.4, 0] },
    // Luminous golden moon
    { geo: new THREE.SphereGeometry(3.8, 10, 10), color: 0xfef08a, pos: [-22, 14, 6] },
  ]);
}

/** Massive tilted rotating Spiral Galaxy in the cosmic background vista (1 draw call!) */
export function createSpiralGalaxyVistaMesh(uTime: { value: number }): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(140, 140);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float angle = atan(p.y, p.x);
        float spiral = sin(angle * 3.0 + r * 9.5 - uTime * 0.45) * 0.5 + 0.5;
        float arms = pow(spiral, 1.8) * smoothstep(1.0, 0.12, r);
        float core = exp(-r * 4.2);
        vec3 col = mix(vec3(0.30, 0.93, 0.92), vec3(0.94, 0.49, 1.0), smoothstep(0.15, 0.75, r));
        col = mix(col, vec3(1.0, 0.90, 0.55), clamp(core * 1.15, 0.0, 1.0));
        float alpha = clamp(arms * 0.62 + core * 0.92, 0.0, 0.95) * smoothstep(1.0, 0.65, r);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(-18, 22, -138);
  mesh.rotation.set(-0.55, 0.25, 0.35);
  return mesh;
}

/** Multi-layered twinkling cosmic starfield (420 stars in 1 single Points draw call!) */
export function createTwinklingStarfieldPoints(uTime: { value: number }): THREE.Points {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const palette = [new THREE.Color(0x4deeea), new THREE.Color(0xf07eff), new THREE.Color(0xffd166), new THREE.Color(0xffffff)];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 240;
    positions[i * 3 + 1] = 4 + Math.random() * 95;
    positions[i * 3 + 2] = -20 - Math.random() * 145;
    const c = palette[i % palette.length];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    phases[i] = Math.random() * 6.283;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime },
    vertexShader: `
      attribute vec3 color;
      attribute float aPhase;
      uniform float uTime;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = color;
        vTwinkle = 0.55 + 0.45 * sin(uTime * 3.2 + aPhase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp((240.0 / -mv.z) * (0.7 + 0.5 * vTwinkle), 2.0, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vColor, glow * vTwinkle);
      }
    `,
  });
  return new THREE.Points(geo, mat);
}

/** Stylized glowing blue-white streaking Comet with fading tail (1 draw call!) */
export function createGalaxyCometMesh(): THREE.Mesh {
  const geo = mergeParts([
    { geo: new THREE.SphereGeometry(0.9, 10, 10), color: 0xffffff, pos: [0, 0, 0] },
    { geo: new THREE.ConeGeometry(0.95, 11.5, 8), color: 0x4deeea, pos: [5.8, 2.2, 0], rot: [0, 0, -1.2] },
    { geo: new THREE.ConeGeometry(0.55, 15.0, 6), color: 0xf07eff, pos: [7.5, 2.9, 0], rot: [0, 0, -1.2] },
  ]);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }),
  );
  mesh.position.set(45, 36, -85);
  return mesh;
}

/**
 * Monumental Ornate Cosmic Stone Gateway with Swirling Cyan/Violet Warp Vortex Portal Shader
 * + Flanking Golden Grind Rails + Floating Golden Energy Rings!
 */
export function createGalaxyPortalVistaGroup(uTime: { value: number }): THREE.Group {
  const group = new THREE.Group();
  const frameGeo = mergeParts([
    // Ornate weathered cosmic stone archway
    { geo: new THREE.CylinderGeometry(1.4, 2.1, 8.2, 8), color: 0x6366f1, pos: [-7.2, 4.1, 0] },
    { geo: new THREE.CylinderGeometry(1.4, 2.1, 8.2, 8), color: 0x6366f1, pos: [7.2, 4.1, 0] },
    { geo: new THREE.TorusGeometry(7.2, 1.15, 8, 20, Math.PI), color: 0x818cf8, pos: [0, 7.6, 0] },
    { geo: new THREE.TorusGeometry(7.4, 0.35, 6, 20, Math.PI), color: 0xffd166, pos: [0, 7.6, 0.85] },
    // Distant Domed Astronomical Observatory perched on a cosmic cliff left of portal!
    { geo: new THREE.CylinderGeometry(5.5, 7.2, 7.5, 10), color: 0x4338ca, pos: [-22, 6, -12] },
    { geo: new THREE.SphereGeometry(5.6, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), color: 0x38bdf8, pos: [-22, 9.8, -12] },
    { geo: new THREE.CylinderGeometry(0.9, 1.1, 6.2, 8), color: 0xffd166, pos: [-18.5, 12.2, -9], rot: [0.3, 0, -0.7] },
  ]);
  group.add(
    new THREE.Mesh(
      frameGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.38,
        emissive: 0x4f46e5,
        emissiveIntensity: 0.25,
      }),
    ),
  );

  // Custom Animated Swirling Cyan & Violet Vortex Warp Portal Shader!
  const vortexMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float swirl = sin(a * 5.0 + r * 12.0 - uTime * 4.5) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.30, 0.93, 0.92), vec3(0.94, 0.49, 1.0), swirl);
        col = mix(col, vec3(1.0, 0.96, 0.8), exp(-r * 3.8));
        float alpha = smoothstep(1.0, 0.2, r) * (0.35 + 0.5 * swirl);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const vortex = new THREE.Mesh(new THREE.CircleGeometry(6.8, 24), vortexMat);
  vortex.position.set(0, 7.6, -0.2);
  group.add(vortex);

  group.position.set(0, -0.1, -112);
  return group;
}

/**
 * Floating Stylized Crystal Rock Islands + Ancient Observatory Columns + Glowing Chevron Banners
 * + Curved Metallic Golden Grind Rails & Floating Golden Hoop Rings (1 InstancedMesh draw call!)
 */
export function createStarPillarAndFloraGeometry(): THREE.BufferGeometry {
  return mergeParts([
    // Chunky floating rock island studded with glowing cyan/gold bottom crystals
    { geo: new THREE.CylinderGeometry(2.1, 1.35, 1.6, 7), color: 0x4c1d95, pos: [0, 3.2, 0] },
    { geo: new THREE.CylinderGeometry(2.15, 2.05, 0.35, 7), color: 0x38bdf8, pos: [0, 4.1, 0] },
    { geo: new THREE.OctahedronGeometry(0.65, 0), color: 0x4deeea, pos: [-0.6, 1.85, 0.3], scale: [0.65, 1.5, 0.65] },
    { geo: new THREE.OctahedronGeometry(0.55, 0), color: 0xffd166, pos: [0.65, 1.95, -0.2], scale: [0.6, 1.4, 0.6] },

    // Weathered cosmic stone column + glowing golden hoop ring + star crystal atop island
    { geo: new THREE.CylinderGeometry(0.45, 0.65, 4.6, 6), color: 0x6366f1, pos: [0, 6.4, 0] },
    { geo: new THREE.OctahedronGeometry(0.88, 0), color: 0xffd166, pos: [0, 9.6, 0] },
    { geo: new THREE.TorusGeometry(1.45, 0.14, 6, 20), color: 0xffd166, pos: [0, 9.6, 0], rot: [0.35, 0.4, 0] },

    // Sleek Golden Grind Rail segment & Floating Star Boost Pad with vertical golden thruster jet!
    { geo: new THREE.CylinderGeometry(0.11, 0.11, 10.0, 6), color: 0xffd166, pos: [-1.85, 1.15, 0], rot: [Math.PI * 0.5, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.85, 0.75, 0.22, 5), color: 0xffd166, pos: [-1.2, 0.95, 1.4] },
    { geo: new THREE.ConeGeometry(0.42, 1.1, 6), color: 0x4deeea, pos: [-1.2, 0.35, 1.4], rot: [Math.PI, 0, 0] },
  ]);
}

/** Chunky glossy glowing yellow 3D Nintendo-style Star Collectible (used in Galaxy biome!) */
export function createCollectibleStarGeometry(): THREE.BufferGeometry {
  const parts: PartItem[] = [
    { geo: new THREE.OctahedronGeometry(0.38, 0), color: 0xffd166, scale: [1.05, 1.05, 0.55] },
    // 5 chunky golden star points
    { geo: new THREE.ConeGeometry(0.22, 0.52, 5), color: 0xffe066, pos: [0, 0.44, 0] },
    { geo: new THREE.ConeGeometry(0.22, 0.52, 5), color: 0xffe066, pos: [0.42, 0.14, 0], rot: [0, 0, -1.26] },
    { geo: new THREE.ConeGeometry(0.22, 0.52, 5), color: 0xffe066, pos: [-0.42, 0.14, 0], rot: [0, 0, 1.26] },
    { geo: new THREE.ConeGeometry(0.22, 0.52, 5), color: 0xffe066, pos: [0.26, -0.36, 0], rot: [0, 0, -2.51] },
    { geo: new THREE.ConeGeometry(0.22, 0.52, 5), color: 0xffe066, pos: [-0.26, -0.36, 0], rot: [0, 0, 2.51] },
    // Cute stylized dark Nintendo-star eyes
    { geo: new THREE.CapsuleGeometry(0.04, 0.1, 4, 6), color: 0x1e293b, pos: [-0.11, 0.04, 0.2] },
    { geo: new THREE.CapsuleGeometry(0.04, 0.1, 4, 6), color: 0x1e293b, pos: [0.11, 0.04, 0.2] },
  ];
  return mergeParts(parts);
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
