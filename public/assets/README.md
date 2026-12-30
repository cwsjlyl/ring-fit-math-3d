# Optional External Assets

此目錄供放入可選外部免費素材（所有素材皆有內建程序化備援，未放入任何檔案亦 100% 正常運作無報錯）：

- `models/`：可放入 Blender 匯出之 `player.glb`、`boss.glb`、`trees.glb`（CC0 / 自製模型）。
- `textures/`：`pixel-badges.png`（已內建 64×16 像素徽章圖集，強制以 `THREE.NearestFilter` 與 `image-rendering: pixelated` 渲染）；亦可加入 Poly Haven CC0 草地／跑道貼圖。
- `sfx/`：可放入從 [Casper 免費音效庫](https://www.casper.tw/sound-effects/zh-tw/) 或 [Kenney CC0 Audio](https://kenney.nl/assets) 下載的 `jump.mp3`、`coin.mp3`、`correct.mp3`、`wrong.mp3`、`fever.mp3`、`whistle.mp3`、`boss_hit.mp3`、`victory.mp3`。未放置時自動啟用內建 Web Audio API 清脆運動音效合成器。
