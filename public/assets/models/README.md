# 外部 3D 模型（`.glb`）熱插拔指南（Mixamo / Sketchfab / Blender）

本專案已內建高質感程序化 3D 運動員角色、秋紅／珊瑚／翠綠多層樹冠樹木、古石瞭望塔、發光能量環石柱、斜角木箱、苔蘚巨岩與瀑布場景；若你想進一步換成免費外部 `.glb` 模型，只需以下 3 步：

## 步驟 1：從免費網站下載 `.glb` 模型
- **Mixamo（免費跑步角色＋動畫）**：前往 [mixamo.com](https://www.mixamo.com/) 揀選角色並下載 Running / Jump / Crouch 動畫（FBX），於 Blender 合併動畫軌並匯出為 `player.glb`（勾選 Apply Modifiers + Include Animations）。
  - `PlayerAvatar` 會自動將角色高度標準化為 `1.75m`、自動對齊地面與朝向跑道前方、自動開啟全身即時陰影，並自動配對名稱含 `run` / `jump` / `squat` / `crouch` / `idle` 的動畫片段！
- **Sketchfab / Quaternius（免費 CC0 Low-Poly 風景或 Boss）**：下載低面數古蹟塔 `ruins.glb` 或怪物 `boss.glb`。

## 步驟 2：放進本資料夾
將 `.glb` 檔案放進 `public/assets/models/`：
```text
public/assets/models/
├── player.glb
├── ruins.glb
└── boss.glb
```

## 步驟 3：於 `public/assets/manifest.json` 登記
```json
{
  "models": {
    "player": "./assets/models/player.glb",
    "ruins": "./assets/models/ruins.glb",
    "boss": "./assets/models/boss.glb"
  },
  "sfx": {},
  "textures": {
    "pixelBadges": "./assets/textures/pixel-badges.png"
  }
}
```
完成後重新 `npm run build` 或 `git push`，`Preloader` 便會自動透過 `THREE.GLTFLoader` 載入並顯示預載進度條！若未放檔案或載入失敗，會自動無縫切換回內建精緻 3D 模型，保證零報錯。
