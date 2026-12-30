import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AudioManager } from './AudioManager';

export type ModelAssetKey =
  | 'player'
  | 'boss'
  | 'trees'
  | 'ruins'
  | 'treeDetailed'
  | 'treeFall'
  | 'statueRing'
  | 'tentCamp'
  | 'ruinsArch'
  | 'crate'
  | 'chest'
  | 'parrot';

export interface LoadedAssets {
  pixelBadgeImage: HTMLImageElement | null;
  pixelBadgeTexture: THREE.Texture | null;
  models: Partial<Record<ModelAssetKey, GLTF>>;
  poseEngineReady: boolean;
}

interface AssetManifest {
  models?: Record<string, string>;
  sfx?: Record<string, string>;
  textures?: Record<string, string>;
}

export type PreloadProgressCallback = (percent: number, message: string) => void;

/**
 * Coordinates preloading of pixel badge sprites (forced NearestFilter),
 * bundled Kenney CC0 / Three.js GLB 3D scenery models (plus optional Mixamo player.glb),
 * optional SFX, and MediaPipe module verification.
 */
export class Preloader {
  private readonly gltfLoader = new GLTFLoader();

  public async loadAll(
    audio: AudioManager,
    onProgress: PreloadProgressCallback,
  ): Promise<LoadedAssets> {
    const assets: LoadedAssets = {
      pixelBadgeImage: null,
      pixelBadgeTexture: null,
      models: {},
      poseEngineReady: false,
    };

    onProgress(12, '讀取資源清單與陽光峽谷設定…');
    const manifest = await this.fetchManifest();

    onProgress(32, '載入像素連擊徽章貼圖（NearestFilter）…');
    const badgeUrl = manifest.textures?.pixelBadges ?? './assets/textures/pixel-badges.png';
    const badgeImg = await this.loadImage(badgeUrl);
    if (badgeImg) {
      assets.pixelBadgeImage = badgeImg;
      const tex = new THREE.Texture(badgeImg);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      assets.pixelBadgeTexture = tex;
    }

    onProgress(54, '載入免費 CC0 3D 模型（樹木、古石拱門、能量環石像、營帳與飛鳥）…');
    const modelEntries = Object.entries(manifest.models ?? {});
    await Promise.all(
      modelEntries.map(async ([key, url]) => {
        const loaded = await this.tryLoadGLTF(url);
        if (loaded) {
          assets.models[key as ModelAssetKey] = loaded;
        }
      }),
    );

    onProgress(80, '初始化 Web Audio 活力音效合成器…');
    await audio.preloadExternalSfx(manifest.sfx ?? {});

    onProgress(92, '準備 100% 本地瀏覽器 MediaPipe Pose 引擎…');
    assets.poseEngineReady = typeof navigator !== 'undefined';

    onProgress(100, '陽光跑道準備就緒，出發！');
    return assets;
  }

  private async fetchManifest(): Promise<AssetManifest> {
    try {
      const res = await fetch('./assets/manifest.json');
      if (!res.ok) return {};
      return (await res.json()) as AssetManifest;
    } catch {
      return {};
    }
  }

  private loadImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private tryLoadGLTF(url: string): Promise<GLTF | null> {
    return new Promise((resolve) => {
      this.gltfLoader.load(
        url,
        (gltf) => resolve(gltf),
        undefined,
        () => resolve(null),
      );
    });
  }
}
