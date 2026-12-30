# 🏃‍♂️ 體感乘法大冒險 3D（Ring Fit Math 3D）

一款 **100% 純前端、免手持控制器、純鏡頭體感** 嘅 3D 個位數乘法學習遊戲！結合陽光奇幻峽谷運動跑道與小學乘數口訣教學法，讓學生一邊原地跑、跳起、踎低、左右閃避障礙，一邊撞破正確嘅彩虹乘法能量門，最終蓄力擊飛原創搞笑 Boss「懶惰數字獸」！

> **私隱保證**：鏡頭體感採用 `@mediapipe/tasks-vision`（Pose Landmarker）**100% 於學生瀏覽器本地運算**，絕不錄影、絕不上傳任何影像到伺服器。

---

## ✨ 遊戲核心特色

### 1. 純鏡頭體感操控＋課室安全設計
- **原地跑衝刺**：偵測雙膝交替抬高及雙肩上下律動頻率；跑得越快主角跑速越高並出現金色運動氣場；停步設有 **0.6 秒慣性減速緩衝**，唔會即刻死停。
- **跳起翻滾（Jump）**：偵測跳躍動作，主角即時空中前空翻避開地面**黃色矮木欄**及食空中金幣。
- **踎低滑行（Squat 深蹲）**：偵測深蹲動作，主角壓低身軀穿過上方**藍色橫木拱門**。
- **低衝擊／靜音模式（Quiet Mode）**：適合公寓或寧靜課室——開啟後只需**舉起雙手＝跳起**、**雙手下壓＝踎低**，零腳步震動噪音！
- **280ms 體感延遲緩衝＋寬容判定箱（Input Buffering）**：針對一般鏡頭延遲作動作緩衝，避免同學跳啱／踎啱但被誤判撞欄。
- **左｜中｜右三線移動 ＋ 課室窄位模式**：根據鏡像畫面水平位置切線；開啟「課室窄位模式」後，喺課室窄通道只需**微幅傾身或小步橫移**即可轉線。
- **3 秒企定定自動身高校準（含人形剪影框）**：開局自動記錄肩高、髖高與軀幹比例；跳起／深蹲採用 **相對軀幹比例 + 雙重閾值（Hysteresis）+ 250ms 落地防誤判冷卻**，解決小學生高矮不一及跳完落地微蹲誤判。
- **私隱優先暗化骨架濾鏡**：右上角鏡像 AR 小視窗**預設啟用深藍私隱遮罩隱藏真實人臉細節**，只疊加發光骨骼點、三線導引線、跳躍線與深蹲線（課堂投影更安心，亦可一鍵切換柔和鏡頭畫面）。
- **安全距離偵測**：行得太近鏡頭或偏出邊界時，自動柔和暫停並顯示「請退後一步回到安全綠圈內」。
- **鍵盤與觸控後備操控**：支援 `A/D` 或 `←/→` 轉線、`W/↑/Space` 跳起、`S/↓` 踎低、`Shift/J` 連按加速、自動慢跑開關，以及 iPad／手機觸控按鈕，無鏡頭裝置都 100% 即玩。

### 2. 教師教學法融合：個位數乘法學習引擎
- **認知負荷控制（5 秒清空障礙＋柔焦微減速）**：進入答題衝刺帶前 5 秒自動收起高低障礙，接近藍（▲）、黃（●）、紅（★）彩虹答案門時稍微放慢推進節奏，並可選用 **Web Speech API 語音自動讀題**（粵語／中文），讓學生專心心算！
- **難度分階與逆向填空**：
  - 難度：`基礎（2, 5, 10）`、`進階（3, 4, 6）`、`高手（7, 8, 9）`、`全範圍（1–9）`
  - 題型：`標準求積（7 × 8 = ?）` 及 `逆向填空（7 × ? = 56）`
- **科學干擾選項（Distractors）**：錯誤選項優先採用鄰近倍數（`a×(b±1)`）、乘加混淆（`a+b`）及常見口訣誤區。
- **答對衝刺＋Fever 加速音樂＋Boss 決戰**：撞啱光門觸發 `0.18s` 衝擊頓幀 + 廣角 FOV 拉伸衝刺；連啱 3 題啟動金色火焰「Fever 熱血吸金模式」並加快動感合成節拍與雙倍金幣；左下角附極簡進度條（`🏁 起點 → 👾 Boss 門 → 🎁 寶箱`），尾段快跑蓄力＋撞破終極乘法門擊飛「懶惰數字獸 Boss」！
- **答錯「停一停」2.5 秒視覺化教學**：不扣命、不 Game Over，角色踉蹌停頓 2.5 秒，以彈簧動畫彈出「**發光金幣積木方陣（Visual Array）**」（例如 `3 × 4` 排列 3 行 × 4 粒金幣，標示 `3 × 4 = 12`），並將錯題連同交換律（`4 × 3`）加入強化錯題池提高本局重現率。
- **課堂接力模式與雙維度成績單**：支援單人 90 秒標準局及「課堂接力模式（每 45 秒／5 題自動吹哨換下一位同學並重新 3 秒校準）」；完場派發「數學準確度＋需溫習口訣」與「運動活力（步數／跳躍／深蹲）」雙星章成績單。

---

## 📸 鏡頭擺位與課室遊玩建議

1. **距離建議**：建議學生企於距離電腦／iPad 鏡頭 **1.8 – 2.5 米** 位置，確保頭頂至膝蓋都喺畫面綠圈內。
2. **高度建議**：將裝置放於大約 **腰至胸口高度**（約 85–115 cm），鏡頭水平微仰，避免強烈背光（背對窗口易影響骨骼偵測）。
3. **課室窄位環境**：如學生座位之間較窄，請於主選單或畫面右上角按鈕開啟 **「課室窄位模式」**，輕微左右傾身即可流暢轉線。
4. **安全空間**：確保前後左右約 1 米內無檯角或雜物，原地跑時保持放鬆自然。

---

## 🛠️ 技術架構與開源工具規範

本專案遵循 [`cwsjlyl/frontend-oss-tools`](https://github.com/cwsjlyl/frontend-oss-tools) 純前端開源規範（不使用 React / Tailwind / shadcn/ui）：

- **建置核心**：`HTML5 + CSS3 + TypeScript + Vite`（`vite.config.ts` 設定 `base: './'` 相容 GitHub Pages）
- **3D 渲染**：`Three.js`（陽光穹頂 Shader、即時陰影、水面與能量門發光 Shader、`THREE.InstancedMesh` 批次渲染樹林／草叢／金幣、`ObjectPool` 物件池 + `dispose()` 記憶體優化、支援 `GLTFLoader` 載入外部 `.glb` 並內建精緻程序化 3D 模型備援）
- **體感追蹤**：`@mediapipe/tasks-vision`（Pose Landmarker）
- **UI 圖示與動畫**：`lucide` 線條圖示 + `motion`（Vanilla JS 彈簧動畫）
- **視覺特效**：2D Dynamic Lighting Canvas 光影層 + 3D 動態點光源 + 畫面震動（Screen Shake）+ 3D 粒子系統 + 像素連擊徽章強制開啟 `image-rendering: pixelated` 與 `THREE.NearestFilter`
- **自動化驗收**：`@playwright/test` 跨裝置（電腦、手機、iPad 直橫向）真實瀏覽器驗證

---

## 🎨 100% 免費素材、字型與音效來源

- **中英圓體字型**：[Google Fonts — M PLUS Rounded 1c](https://fonts.google.com/specimen/M+PLUS+Rounded+1c) 及 [Noto Sans TC](https://fonts.google.com/specimen/Noto+Sans+TC)（SIL Open Font License）
- **音效系統**：內建 100% 免授權 Web Audio API 運動音效合成器；亦支援放入下載自 [Casper 免費音效庫](https://www.casper.tw/sound-effects/zh-tw/) 或 [Kenney CC0 Audio](https://kenney.nl/assets) 的 `.mp3`/`.ogg` 音效至 `public/assets/sfx/` 並於 `public/assets/manifest.json` 登記。
- **3D 模型、高質感程序化場景與 GLB 熱插拔**：
  - 內建高質感程序化 3D 資產：有機微彎樹根樹幹＋程式化樹皮凹凸貼圖、秋橘／珊瑚紅／陽光翠綠多層膨鬆漸層樹冠、開花灌木、附藤蔓木架與飄動橙旗的古石瞭望塔、頂部懸浮白光能量環的古石燈柱、斜角木箱、苔蘚稜角巨岩、白沫碧藍峽谷河＋遠景動畫瀑布，以及穿白背心與橙紋炭灰運動褲、具備多關節骨架動畫與火焰馬尾拖尾的運動員主角！
  - 亦支援直接將 **Mixamo** 跑步角色（`player.glb`）或 **Sketchfab** Low-Poly 風景／Boss（`ruins.glb`、`boss.glb`）放進 `public/assets/models/` 並於 `public/assets/manifest.json` 登記，詳見 [`public/assets/models/README.md`](public/assets/models/README.md)。
- 所有角色、音效與名稱均為原創致敬設計，不含任何任天堂商標或付費素材。

---

## 🚀 本機啟動與開發

```bash
# 1. 安裝依賴
npm install

# 2. 啟動本機開發伺服器
npm run dev

# 3. TypeScript 類型檢查與正式打包
npm run build

# 4. 預覽打包後成品
npm run preview

# 5. 執行 Playwright 真實瀏覽器多裝置自動化驗收
npm run test:e2e
```

---

## 🌐 部署上 GitHub Pages（`cwsjlyl/ring-fit-math-3d`）

專案已內建 `.github/workflows/deploy.yml`、`public/.nojekyll` 與一鍵部署腳本 `scripts/deploy-github-pages.sh`，並已於 `vite.config.ts` 設定 `base: './'`：

### 方式 A：一鍵腳本自動打包推送並啟用 GitHub Pages
```bash
chmod +x scripts/deploy-github-pages.sh
./scripts/deploy-github-pages.sh cwsjlyl/ring-fit-math-3d
```

### 方式 B：手動推送並開啟 GitHub Pages
1. 將程式碼推送至 GitHub 儲存庫 `https://github.com/cwsjlyl/ring-fit-math-3d` 的 `main` 分支：
   ```bash
   git add .
   git commit -m "feat: initial Ring Fit Math 3D motion learning game"
   git push -u origin main
   ```
2. 前往 GitHub 儲存庫的 **Settings → Pages**，將 **Source** 設為 **GitHub Actions**。
3. 每次推送到 `main` 分支後，GitHub Actions 會自動執行 `npm ci && npm run build` 並發佈至：
   `https://cwsjlyl.github.io/ring-fit-math-3d/`
