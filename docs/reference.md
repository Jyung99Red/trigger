# 照参考视频做一把枪

做新枪（或重做一把枪）的动作、音效、模型时照这个流程。用户给的参考是一段很长的武器展示视频，每把枪一段，顺序大致是：检视 → 腰射打空 → 空仓换弹 → 开镜射击 → 战术换弹。

- 原片和切出来的片段都放在 `ref/`（只在本机，不进 git）。原片路径、已经找过的时间、每把枪量到的数都记在 `ref/README.md`。
- 工具在 `tools/ref/`：
  - `video.cjs`：找枪、截图拼图、切片段，要 ffmpeg。
  - `render.cjs`：把游戏里合成的声音渲染成 wav，要 Node。
  - `sound.py`：分析声音，要 Python、numpy、scipy。
- 不带参数运行任何一个工具，都会打印用法。

## 1. 找到这把枪在视频哪里

视频画面左上角一直显示当前的枪名，下一行是配件。

- **用户给的时间不一定对**：先看枪名。2026-12-04 用户给的 M700 时间（1:01:24）画面里其实是 R93。
- 每 15 秒截一次左上角，拼成一张图。看图就知道每段时间是哪把枪，一张图能看 20 分钟：

  ```
  node tools/ref/video.cjs labels <原片> 55:00 1:16:00 <输出.png>
  ```

- 找到大概的范围后，每秒一帧拼图，定出精确的边界：（如果拼的是切出来的片段，加 `--at=片段开始时间`，图上显示的才是原片时间。）

  ```
  node tools/ref/video.cjs sheet <原片> 59:45 30 <输出.png>
  ```

- 找到的范围记进 `ref/README.md`。

## 2. 切片段

```
node tools/ref/video.cjs cut <原片> 59:45 85 ref/m700/m700_59m45s
```

这会得到 `.mkv`（画面）和 `.wav`（单声道 48 kHz，给声音工具用）。文件名带开始时间；之后量到的时间都按片段内的秒数记，片段开始时间加上片段内秒数就是原片时间。

## 3. 量动作

- 每秒 5 帧拼图，看清换弹的每一步：

  ```
  node tools/ref/video.cjs sheet ref/m700/m700_59m45s.mkv 28 5 <输出.png> --fps=5 --at=59:45
  ```

- 也可以挑几帧并排比较（比如看枪的外观）：

  ```
  node tools/ref/video.cjs frames <片段> 10.5,51 <输出.png>
  ```

- 换弹时间从枪开始动（打空后约 0.2 秒自动开始）算到枪回到原位。中间几个时间点除以总时长，就是 `game_config.js` 里的 marks（magOut、magIn、bolt，栓动枪先开栓的还有 boltOpen）。
- 声音比画面准：拔弹匣、弹匣到位、枪栓合上这几下，用下一步的 onsets 时间来定。

## 4. 量声音、合成声音

### 换弹和拉栓的每一下

```
python -I tools/ref/sound.py onsets ref/m700/m700_59m45s.wav 28 34
```

列出每一下的时间、响度和四个频段的响度。

- 把每一下挂到最近的时间点上，写成 `[时间点, 相对秒数, 声音, dB]`，放进 `game_config.js`：
  - 弹匣换弹写在 `reload.foley.tac` / `.empty`。
  - 霰弹枪装弹按阶段写在 `reload.foley[阶段]`。
  - 每枪后的拉栓或拉护木写在 `cycleFoley`。
- 时间点就是动作本身的时间点，所以游戏里的动作时长不用跟视频里人的停顿走。

### 枪声

参考视频是在室内大厅录的，压缩很重，所以不直接对比绝对响度。拿一把已经做好的枪（AKM）当标准，比较"新枪减 AKM"在视频里和在合成里差多少：

```
python -I tools/ref/sound.py shot <新枪声> akmShot <新枪参考.wav> <开枪时间,...> ref/ak/ak_shot_25m43s.wav 0.05,0.775,1.5
```

- **只做室外版**（用户 2026-12-04 的决定）：
  - 起头硬，只留 0.21、0.48 秒两下远处的弱回声，加 1.2–1.6 秒的轻混响。
  - **不要照搬视频里的回声**：那是大厅的回声，照搬了会和拉栓、拉护木的声音叠成"巴拉巴"（M870、M700 都犯过）。
  - 检查叠没叠在一起：

    ```
    node tools/ref/render.cjs seq <输出.wav> <枪声>@0 <拉栓>@<时间> ...
    python -I tools/ref/sound.py envelope <输出.wav> 0 1.5
    ```

    0.25 秒之后，枪声的尾音应该比峰值低 25 dB 以上。
- **响度**：
  - 枪声在混音电平下峰值约 −2 到 −3 dBFS，而且游戏随机播的 3 个版本都要看：`node tools/ref/render.cjs peaks <名字>`。M870 就是第一个版本正常，另外两个响了 3 dB。
  - 换弹、拉栓的声音比枪声低 15–20 dB，各下之间的比例照视频。
- 合成配方在 `ui/sfx_synth.js`（照已有的 `akmShot`、`m700Shot` 等抄结构）。整段换弹的声音可以这样渲染出来听：

  ```
  node tools/ref/render.cjs foley <枪> <tac|empty|cycle|阶段> <输出.wav>
  ```

- 我（Claude）听不到声音，只能看数字。做完一定要请用户在游戏里听一遍。

## 5. 模型

- `render/guns.js`：用 `kit()` 拼零件，包括侧面、顶面、正面挤出，车削，滚花，导轨，同一种材质合成一个网格。
- 外形的轮廓就是零件的实际轮廓（倒角往里收）。
- 要定好锚点：握把 gripR / gripL、弹匣口 magwell、抛壳口 eject、枪口 muzzle、瞄准点 sight、枪栓 bolt 等。换弹姿势在 `STYLES` 里。
- 开镜位置和腰射位置可以在浏览器里实时调：`App.debug.vm.placement`。

## 6. 检查

- 测试：`node --test tests/sim.test.cjs tests/anim.test.cjs tests/sfx.test.cjs`。会检查音效表的每个声音都存在、时间点都对得上、每个版本都不会爆音、换弹动作对准 marks。
- 浏览器里跑一遍，看每个声音在什么时刻播放：

  ```js
  const log = [], play = Sfx.play, W = App.debug.world;
  Sfx.play = (n, o) => (log.push(n + ' @' + (W.arsenal.action.t || 0).toFixed(3)), play(n, o));
  App.debug.play(); App.debug.once({ slot: 4 }); App.debug.run(1.5);
  App.debug.once({ fire: true, firePressed: true }); App.debug.run(1.2); log
  ```

- 用户的决定照规矩记进 `docs/design.md`。
