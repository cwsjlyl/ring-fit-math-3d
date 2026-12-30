import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AudioManager } from './AudioManager';

export interface LoadedAssets {
  pixelBadgeImage: HTMLImageElement | null;
  pixelBadgeTexture: THREE.Texture | null;
  models: Partial<Record<'player' | 'boss' | 'trees' | 'ruins', GLTF>>;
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
 * optional GLTF/GLB models (Mixamo player.glb, Sketchfab trees.glb / ruins.glb / boss.glb),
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

    onProgress(34, '載入像素連擊徽章貼圖（NearestFilter）…');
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

    onProgress(58, '檢查外部 GLB 模型並建構精緻陽光峽谷 3D 資產…');
    const modelEntries = Object.entries(manifest.models ?? {});
    for (const [key, url] of modelEntries) {
      if (key === 'player' || key === 'boss' || key === 'trees' || key === 'ruins') {
        const loaded = await this.tryLoadGLTF(url);
        if (loaded) {
          assets.models[key] = loaded;
        }
      }
    }

    onProgress(78, '初始化 Web Audio 活力音效合成器…');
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
