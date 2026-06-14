# Crazy Campus Nav MC 新手体验指南

这份指南按“完全没配 Key、对 Minecraft 联机也不熟”的情况编写。

## 先理解现在能体验什么

当前版本已经包含：

- Dijkstra 最短距离/最短时间路线计算；
- 会进入 Minecraft 世界的 `CampusGuideBot`；
- 游戏聊天中的路线查询、实际带路、跟随、停止和状态命令；
- 自动取消旧任务、路径失败重试和事件记录；
- 浏览器控制中心、校园图、路线预览和实时事件；
- 浏览器录音到 STT，再到导航，再到 TTS 播放的语音管线；
- 数据驱动校园游览。

HUD 是以后显示在玩家游戏画面上的信息层。没有 HUD，也不影响机器人进入世界并实际带路。

## Key 到底需要几个

不配置任何 Key，也能体验路线计算和 Minecraft 机器人带路。

当前项目默认使用一套 OpenAI 兼容配置：

```env
OPENAI_API_KEY=
OPENAI_BASE_URL=
LLM_MODEL=gpt-4.1-mini
STT_MODEL=whisper-1
TTS_MODEL=gpt-4o-mini-tts
TTS_VOICE=alloy
```

如果同一个供应商同时支持 Chat Completions、Audio Transcriptions 和 Audio Speech，
一套 Key 就可以同时负责 LLM、STT 和 TTS。官方 OpenAI Key 可以将
`OPENAI_BASE_URL` 留空。

如果三项来自不同供应商或使用三个不同 Key，当前配置暂时不能直接填写三套 Key，
需要再增加供应商适配器。不要把真实 Key 发到聊天或写进源码；只放在本机 `.env`。

LLM 是锦上添花：精确命令不需要 LLM。STT/TTS 只在使用语音时需要。

## 第一关：5 分钟体验控制中心，不开 Minecraft，不配 Key

打开 PowerShell：

```powershell
cd D:\Games\Minecraft\campus-nav-mc
npm install
npm run crazy -- --control-only
```

终端出现下面文字后，不要关闭窗口：

```text
Crazy Campus Nav control center: http://127.0.0.1:4317
Minecraft movement: control-only
```

浏览器打开：

```text
http://127.0.0.1:4317
```

可以体验：

1. 选择起点、终点和 Distance/Time。
2. 点击 `Preview Route` 查看 Dijkstra 路线和总权重。
3. 查看校园图和 Events。
4. 点击 `Guide Me` 会得到 `movement_unavailable`。这是正常的，因为此时没有连接 Minecraft。

停止程序：回到 PowerShell，按 `Ctrl+C`。

## 第二关：让机器人真正进入 Minecraft 并带路

### 1. 第一次建议使用纯净版 1.20.1

你的 PCL 当前已有 BetterMC Forge 1.20.1。大型 Forge 整合包可能要求模组握手，
Mineflayer 机器人不一定能加入。因此第一次建议在 PCL 新建一个纯净版 1.20.1：

1. 打开 `D:\Games\Minecraft\Plain Craft Launcher 2.exe`。
2. 进入下载/自动安装。
3. 选择 Minecraft `1.20.1`。
4. 第一次不要安装 Forge、Fabric 或整合包。
5. 将实例命名为 `CampusNav-Vanilla` 并启动。

确认纯净版能工作后，再尝试 BetterMC 或正式校园地图。

### 2. 创建一个简单测试世界

1. 创建单人世界。
2. 建议使用创造模式、和平难度和较开阔地形。
3. 进入世界后按 `Esc`。
4. 点击“对局域网开放/Open to LAN”。
5. 开启允许命令，然后启动局域网世界。
6. 游戏聊天会显示类似：

```text
本地游戏已在端口 54321 上托管
```

记住这个端口。每次重新开放局域网，端口通常都会变化。

### 3. 准备本地导航数据

打开一个新的 PowerShell：

```powershell
cd D:\Games\Minecraft\campus-nav-mc
Copy-Item data\empty-campus.template.json data\local-world.json -ErrorAction SilentlyContinue
Copy-Item .env.example .env -ErrorAction SilentlyContinue
notepad .env
```

在 `.env` 中确认或修改：

```env
MC_HOST=localhost
MC_PORT=54321
MC_USERNAME=CampusGuideBot
MC_AUTH=offline
CAMPUS_DATA=data/local-world.json
CAMPUS_TOURS=data/tours.empty.json
MC_CONTROL_ONLY=false
CONTROL_HOST=127.0.0.1
CONTROL_PORT=4317
```

将 `54321` 换成游戏刚刚显示的实际局域网端口。

### 4. 启动综合导航系统

保持 Minecraft 世界开启，在 PowerShell 运行：

```powershell
npm run crazy -- --with-minecraft
```

成功时：

- 世界中会出现名为 `CampusGuideBot` 的玩家；
- 机器人会在聊天中发送上线提示；
- PowerShell 会显示控制中心地址；
- 浏览器仍可打开 `http://127.0.0.1:4317`。

### 5. 在游戏里创建三个测试地点

以下命令都直接发在普通游戏聊天中，不要添加 `/`。

站在第一个地点：

```text
mark-building start Start
```

走到第二个地点：

```text
mark-building library Library
```

再走到第三个地点：

```text
mark-building canteen Canteen
```

添加可通行道路。距离和时间是 Dijkstra 使用的权重，第一次测试只需给合理正数：

```text
mark-road start library 30 1
mark-road library canteen 40 1
```

刷新浏览器控制中心后，三个地点会显示在校园图中。

### 6. 体验游戏内命令

路线查询，不移动机器人：

```text
nav start canteen
fast start canteen
```

让机器人实际沿路线带路：

```text
guide start canteen
guide-fast start canteen
```

让机器人跟随你。将 `你的玩家名` 换成 Tab 玩家列表中的精确名称：

```text
follow 你的玩家名
```

停止当前带路/跟随：

```text
stop
```

查看状态：

```text
status
```

第一次测试建议始终给出明确起点和终点。省略起点时，系统会尝试根据机器人当前位置，
在 96 格范围内推断最近建筑。

## 第三关：开启语音和 LLM

### 使用同一套 OpenAI 兼容 Key

在 `.env` 中填写：

```env
OPENAI_API_KEY=你的真实Key
OPENAI_BASE_URL=
LLM_MODEL=gpt-4.1-mini
STT_MODEL=whisper-1
TTS_MODEL=gpt-4o-mini-tts
TTS_VOICE=alloy
```

重新启动：

```powershell
npm run crazy -- --with-minecraft
```

打开 `http://127.0.0.1:4317`，点击 `Record`，允许浏览器使用麦克风，然后说：

```text
navigate start canteen
```

或者让机器人实际移动：

```text
guide start canteen
```

浏览器会完成录音、STT、命令解析、Dijkstra、TTS，并播放回复。

LLM 主要用于 Minecraft 聊天中无法被本地规则理解的自然语言。精确的
`nav`、`guide`、`follow` 等命令不消耗 LLM。

## 接入正式校园地图

测试世界跑通后，将正式地图开放到局域网，并把 `.env` 中的数据文件改为：

```env
CAMPUS_DATA=data/real-map.json
```

先创建文件：

```powershell
Copy-Item data\empty-campus.template.json data\real-map.json
```

然后在正式地图内逐个记录：

```text
mark-building library Library
mark-building east-canteen EastCanteen
mark-road library east-canteen 230 4
```

道路有明显转弯时，沿着道路按顺序站在转弯处并记录：

```text
mark-road-point library east-canteen
```

这些路点不会改变 Dijkstra 图结构，只负责让 Mineflayer 沿道路弯曲行走。

## 常见故障

### 机器人没有加入世界

- 检查世界仍处于“对局域网开放”状态。
- 检查 `.env` 中 `MC_PORT` 是本次开放局域网显示的新端口。
- 检查 Windows 防火墙提示是否被拒绝。
- 如果使用 BetterMC/Forge，先换纯净版 1.20.1 验证。
- 确认玩家名没有使用 `CampusGuideBot`，避免重名。

### PowerShell 显示 `ECONNREFUSED`

通常是局域网端口错误，或者世界已经退出。重新开放局域网并更新 `MC_PORT`。

### 显示 `movement_unavailable`

说明当前运行的是控制模式，或机器人没有成功连接。使用：

```powershell
npm run crazy -- --with-minecraft
```

### 显示未知建筑或没有路线

- 先发送 `mark-building` 和 `mark-road`。
- 检查 `data/local-world.json` 中是否存在对应 ID。
- 命令中的 ID 必须匹配，例如 `library`，不是随意的新名称。

### 机器人卡住或找不到路

- 第一次使用开阔平地，避免门、水、梯子、传送门和复杂模组方块。
- 确保记录的建筑点是机器人能够站到的位置。
- 对弯路使用 `mark-road-point`。
- 使用 `stop` 取消当前任务后重新发起。

### Record 按钮报语音不可用

- 检查 `.env` 是否存在并填写了 `OPENAI_API_KEY`。
- 检查供应商是否同时支持配置的 STT/TTS 模型和音频接口。
- 修改 `.env` 后必须重新启动程序。

## 推荐体验顺序和工作量

1. 控制中心路线预览：约 5 分钟，不需要 Key。
2. 纯净测试世界机器人带路：约 15 到 30 分钟，不需要 Key。
3. STT/TTS/LLM：配置可用 Key 后约 10 分钟。
4. 正式校园地图测绘：取决于地图规模，通常是工作量最大的部分。
5. Minecraft HUD：属于后续展示增强，不影响以上核心体验。
