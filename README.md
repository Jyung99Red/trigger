# 扳机 TRIGGER · 靶场

浏览器里的第一人称射击靶场，用来打磨射击手感：后坐力、开镜、换弹、切枪、命中反馈。电脑端用键盘鼠标；手机、平板横屏用触屏操作。

原生 HTML / CSS / JavaScript，没有打包器和安装步骤；3D 用 three.js（已放在 `vendor/`），声音全部由 WebAudio 实时合成，没有音频文件。

## 开始

双击 [Run-Game.bat](Run-Game.bat)，会启动本地服务并打开浏览器。或者手动：

```powershell
python -m http.server 8450
```

然后打开 <http://localhost:8450>，点"开始"。不能直接双击 `index.html`（`file://` 加载不了模块）。

## 操作

| 操作 | 按键 |
|---|---|
| 移动 | WASD |
| 冲刺 / 狙击镜里屏息 | Shift |
| 跳 / 蹲 | 空格 / C |
| 左 / 右侧身 | Q / E |
| 射击 / 开镜 | 左键 / 右键 |
| 换弹 | R |
| 切枪 | 1–6、滚轮；X 切回上一把 |
| 改装台（室内靶场里，走近看着它） | F |
| 清空统计 / 操作说明 | T / H |
| 暂停与设置 / 继续 | Esc（继续时浏览器可能要求再点一下或按任意键） |

室内靶场在户外靶场右边，从右墙的门进去；里面的改装台可以给 G17 和 MP5 装配件（枪口、瞄具、下挂、弹匣、枪托）。

设置里可以调灵敏度、开镜灵敏度倍率、视野、画质（低 / 中 / 高），开镜 / 冲刺 / 蹲下 / 侧身可选按住或切换。画质默认"中"；帧数不够就选"低"（关掉抗锯齿、环境光遮蔽和泛光，降低分辨率）。

规则和数值说明见 [docs/design.md](docs/design.md)，所有数值都在 [game_config.js](game_config.js)。

## 测试

```powershell
node --test tests/sim.test.cjs tests/anim.test.cjs tests/sfx.test.cjs
```
