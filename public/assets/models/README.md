# 免費 CC0 3D 模型資產目錄 (`public/assets/models/`)

本目錄已內置 8 個免費開源 **CC0 (Public Domain)** 低多邊形 3D `.glb` 模型，透過 `GLTFLoader` 自動載入並合併為 `THREE.InstancedMesh`（每個模型群組只佔 1 Draw Call），大幅提升峽谷景緻細節同時保持 60FPS 流暢度！

## 已內置之免費 CC0 模型清單
| 檔案名稱 | 用途 | 授權與來源 |
|---|---|---|
| `tree_detailed.glb` | 跑道兩旁立體茂密綠樹 | CC0 — Kenney Nature Kit |
| `tree_detailed_fall.glb` | 峽谷暖色系秋葉樹 | CC0 — Kenney Nature Kit |
| `statue_ring.glb` | 跑道兩旁古石環形雕像地標 | CC0 — Kenney Nature Kit |
| `tent_camp.glb` | 峽谷草原冒險營地帳篷 | CC0 — Kenney Nature Kit |
| `ruins_arch.glb` | 古代石拱門遺蹟 | CC0 — Kenney Castle Kit |
| `crate.glb` | 跑道旁立體木板箱 | CC0 — Kenney Platformer Kit |
| `chest.glb` | 跑道旁閃亮寶箱裝飾 | CC0 — Kenney Platformer Kit |
| `parrot.glb` | 天空展翅盤旋的動態彩色鸚鵡（含拍翼動畫） | CC0 — Three.js Official Models (`mrdoob/three.js`) |

## 自訂替換主角或 Boss（選用）
如欲替換主角或 Boss，可從 Mixamo 或 Sketchfab 下載免費 `.glb` 模型放到此資料夾並在 `public/assets/manifest.json` 登記：
- `player.glb`（自動正規化身高與朝向，並支援 Run/Jump/Squat/Idle 動畫）
- `boss.glb`（替換關底 3 血懶惰數字獸 Boss）
未提供時會自動啟用內建的發光運動主角（支援即時雙手 1:1 鏡像追蹤與 3D 商店造型）。
