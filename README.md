# 声澜工作站 · PulseForge DAW

浏览器内的专业级数字音频工作站：Ableton Live 式工作流 × Teenage Engineering / Arturia 式拟物硬件美学。
完全运行在前端，**零音频采样文件、零后端、零外部音频库**，所有鼓机、合成器、混响脉冲与效果链均由 TypeScript + Web Audio API 的 DSP 算法实时生成。

![PulseForge DAW](docs/screenshot.png)

实时频谱瀑布与鼓机步进器：[waterfall.png](docs/waterfall.png) · [drums.png](docs/drums.png)

## 快速开始

```bash
npm install
npm run dev        # http://localhost:5178
npm run build      # tsc --noEmit + vite build
npm run preview    # 预览生产构建（默认 4173）
npm run test       # Vitest 全量测试
```

浏览器要求：Chrome / Edge 113+（需要 Web Audio、`OfflineAudioContext`、Canvas 2D）。首次点击「播放 DEMO」或播放键会解锁 AudioContext。

## 功能

- **6 轨混音台**：鼓机、Sub/Acid Bass、Poly Synth、FM Lead/E-Piano、Pad、Arp，每轨含 M/S、推子、声像、混响/延迟发送与实时峰值表。
- **4 套纯 DSP 音色引擎**
  - `synthPoly`：双振荡器 + 子振荡器 + Detune + 独立滤波/音量 ADSR + LFO；
  - `synthBass`：单音滑音、高共振低通包络、tanh 过载、Sub 层；
  - `synthFM`：2-Op FM，比值、调制指数包络、双载波 Chorus；
  - `drumEngine`：Kick / Snare / Clap / CH / OH / Tom / Rim / Crash 八声道合成鼓，每路 Pitch/Decay/Level/Tone 可调。
- **样本精确的 Lookahead 调度器**：25 ms 轮询、100 ms 提前入队、`AudioContext.currentTime` 排程；BPM/Swing/Loop 实时生效，长时间循环不漂移。
- **钢琴卷帘**：Canvas 60 fps，音符绘制/移动/缩放/删除、Shift 框选、批量复制、力度条、滤波器截止自动化曲线；网格 1/4–1/32，音阶高亮，Quantize。
- **实时演奏与录音**：`Z–M` / `Q–P` 两八度键盘、`[` `]` 移调，录音写入当前轨道。
- **鼓机步进器**：16 / 32 步视图、Pattern A/B、单步力度循环、Shift 重音、清空与随机节奏。
- **母带链**：3 段 EQ、Drive、压缩 + 软限幅、程序化卷积混响、节拍同步 Ping-Pong Delay、Chorus。
- **可视化**：FFT 频谱柱 + 峰值保持 + 滚动频谱瀑布、双声道示波器 + 立体声李萨如相位图。
- **WAV 导出**：`OfflineAudioContext` 复用完整混音/合成/自动化/发送链离线渲染，输出 16-bit 44.1 kHz 立体声 WAV，带真实渲染进度。
- **工程存取**：JSON 保存 / 载入完整工程。
- **3 首 8 小节 Demo**：Neon Horizon（118 BPM Synthwave）、Midnight Lo-Fi（84 BPM Chillhop，Swing 30%）、Cybernetic Acid（132 BPM Acid/Techno），均含鼓组、多轨编曲与滤波自动化。

## 目录

```text
src/
  audio/        context / scheduler / synthPoly / synthBass / synthFM /
                drumEngine / effects / mixer / offlineExport / wavEncoder / engine
  model/        types / musicTheory / history / projectOps / demos(+demos/*)
  visualizers/  spectrum / oscilloscope / pianoRollCanvas
  ui/           Knob / TransportBar / TrackRack / PianoRoll / DrumSequencer /
                SynthPanel / useDaw / usePerformanceKeys / useProjectIO / useQaBridge
  App.tsx / main.tsx / styles.css
scripts/        无头浏览器验收脚本（Playwright）
```

架构上，音频调度与 DSP 不依赖 React：`DawEngine` 持有音频图与调度器，UI 通过 `useDaw` 触发命令，并以 `FrameBus` 订阅每帧分析数据。所有工程编辑均为不可变对象，`HistoryStack` 提供完整撤销/重做；拖动类操作通过 gesture 合并为单步历史。

## 快捷键

| 按键 | 功能 |
| --- | --- |
| Space | 播放 / 停止 |
| Z S X D C V G B H N J M | 低八度演奏 |
| Q 2 W 3 E R 5 T 6 Y 7 U | 高八度演奏 |
| `[` / `]` | 移调 ±12 半音 |
| 1 – 6 | 选择轨道 |
| Ctrl+Z / Ctrl+Y | 撤销 / 重做 |
| Delete | 删除选中音符 |
| Shift + 拖拽 | 框选 |
| 拖右缘 | 改音符时值 |
| 双击旋钮 / Shift+拖动 | 复位 / 精细调节 |

## 自动化验收

最近一次本地实测结果：

- `npx tsc --noEmit`：0 错误。
- `npx vitest run`：4 个测试文件、18 个用例全部通过（乐理/音阶/Swing、WAV 头与 PCM 能量、调度窗口与循环、3 首 Demo 结构与合法性）。
- `npm run build`：通过（约 328 kB JS / 101 kB gzip）。
- 无头 Chrome（1600×1000、1920×1080、1440×900、1366×768）：页面无滚动溢出、零 console error；播放/停止、3 首 Demo 切换、鼓机 Pattern A/B、绘制音符与撤销重做、自动化加点、实时录音、旋钮拖动、工程保存/载入、母带 EQ/混响参数均实测有效。
- WAV 导出实测：`RIFF/WAVE`、2 声道、44.1 kHz、16-bit，三首 Demo 峰值 0.62–0.69、RMS ≈ 0.30，无削波；文件时长覆盖完整编曲与效果尾音。
- 循环边界实测：播放超过 8 小节后自动回到第 1 小节继续播放，走带位置由音频时钟计算。

运行时可用 `?qa=1` 打开只读调试探针 `window.__PULSEFORGE__`（无参数时不注入），供 `scripts/verify-*.mjs` 做回归验收。

## 发布到 GitHub

仓库已按静态站点整理：`base: './'`，构建产物可放在用户名仓库或项目子路径下。

```bash
git commit -m "feat: PulseForge DAW"
gh repo create pulseforge-daw --public --source=. --remote=origin --push
```

没有 `gh` 时，在 GitHub 新建空仓库后：

```bash
git remote add origin https://github.com/<你的用户名>/pulseforge-daw.git
git push -u origin main
```

若想直接用 GitHub Pages 托管演示：在仓库 Settings → Pages 选择 GitHub Actions 并启用官方 Vite 模板，或本地执行 `npx gh-pages -d dist`。构建产物中的资源均为相对路径，无需修改 `base`。

开源协议未预设，发布前按需添加 `LICENSE`（MIT / Apache-2.0 均可）。

