# Campus Nav MC 开发交接

最后更新：2026-06-08

## 一分钟理解项目

这是一个数据结构课程设计增强版：

- 校园建筑是图的顶点，道路是带权边；
- `src/index.ts` 中的 Dijkstra 决定校园级路线；
- Mineflayer Pathfinder 只负责按 Dijkstra 结果中的 Minecraft 坐标行走；
- 游戏聊天、网页控制中心和语音入口共享同一个 `GuideRuntime`；
- 当前不是 Minecraft 客户端 Mod，也没有游戏内 HUD；
- 导航 Bot 是独立 Node.js 进程，加入一个已经开放到局域网的 Minecraft 世界。

## 2026-06-08 进展：真实地图打通（F2→F5 实地验收）

OSM→真实路网图、贴地烘焙、Bot 行走三步已在真实 Arnis 世界（端口 57511，MC 1.21.4）跑通：

- **F2 路网图**：`src/osm-to-graph.ts`（`npm run osm`）把 OSM 转成 `data/shu-campus.json`（节点=路口+139 命名建筑，边权=真实路长，经纬度按 Arnis metadata 线性映射，保留最大连通分量）。真实图上 A\* 对 Dijkstra 优势显著。
- **贴地烘焙根因**：生成器原把整张图拍平到常数 `y=-61`，但真实地形起伏 **-62~-15**。常数平面切地形→高处把 Bot 埋进土里（**Bot 卡地里**）、低处让标记悬空（**建筑浮空、连线丑**）。同一 bug 的两面。
- **F5 修复（已实地验收）**：
  - `scripts/snap-to-ground.ts`：连 LAN 世界 spectator+tp 逐列采真实地表 y 写回 `shu-campus.json`。路口/折点采自身列；命名建筑 `b*` 继承接入路口 `n*` 的地面高度（不采自己屋顶）。`surfaceTop` 要求「该块实心且正下方也实心」才算地面，借此排除屋顶/天桥/悬挑（否则体育馆等高楼会把节点钉在屋顶、Bot 落进封闭楼体）。`--dry`/`--limit` 调试，写前自动备份 `.bak`。
  - `scripts/mc-nav-demo.ts`：硬传 `y=5`（卡进方块）→改「高空 tp→采地表→落地」；加 `mineflayer-pathfinder` 真正沿路点走；**只走「路网段」**（去掉首尾建筑端点，因 OSM 建筑中心常在 3D 楼体内/封闭低地无法行走，建筑端点仅用粒子画出）。注意 `mineflayer-pathfinder` 是 CJS，须用 `createRequire` 同步取（ESM 具名导入取不到 `goals`）。
  - 实测体育馆→聚丰购物广场（1764m，A\* 探索 265）：Bot 落路口 y=-55、连续走 21+ 路点全 `success`、y 随地形 -55→-51 平滑。`npm test`(155) + `npm run typecheck` 全绿。
- **数据备注**：`data/shu-campus.json` 现为贴地版；`.bak` 为上一次烘焙版；纯原始全 -61 版可 `npm run osm` 重生。

> 仍待做：F6 A\* 搜索过程可视化（按已扩展节点顺序在 MC 内逐点点亮粒子，答辩加分项）；真实 key 验收 LLM/STT/TTS（可选）。

## 当前状态

已完成：

- 距离和时间两种 Dijkstra 路线；
- 校园 JSON 校验、查询和原子写入；
- 命令状态机、取消、重试、跟随、游览和事件流；
- Mineflayer 移动适配器和聊天命令；
- HTTP API、SSE、控制中心和浏览器录音入口；
- OpenAI 兼容 LLM/STT/TTS 适配器；
- 空白校园、示例校园和游览模板；
- 自动化测试和类型检查。

尚未完成或尚未真实验收：

- ~~上海大学地图文件尚未定位~~ → 已用 Arnis 转换世界（`Arnis World 1.zip`，MC 1.21.4）；
- ~~未在真实地图测绘~~ → 改为 OSM 自动生成路网 + `snap-to-ground` 贴地烘焙，不再手工测绘；
- ~~未连接真实世界验收机器人移动~~ → 已在端口 57511 实测 `mc-nav-demo` 连续行走（见上方 6-08 进展）；
- 未使用真实 Provider Key 验收 STT/TTS/LLM；
- F6 A\* 搜索过程可视化（MC 内逐点点亮）尚未做；
- 没有 Fabric HUD/路线渲染 Mod；
- 当前目录不是 Git 仓库，没有提交历史。

## 首次接手检查

工作目录：

```powershell
cd D:\Games\Minecraft\campus-nav-mc
```

安装和验证：

```powershell
npm install
npm test
npm run typecheck
```

预期基线：

```text
24 test files passed
141 tests passed
TypeScript typecheck passed
```

启动不依赖 Minecraft/Key 的控制模式：

```powershell
npm run crazy -- --control-only
```

打开：

```text
http://127.0.0.1:4317
```

## 推荐阅读顺序

1. `README.md`：能力、命令和架构摘要。
2. `docs/BEGINNER-GUIDE.zh-CN.md`：用户如何体验。
3. 本文：当前状态和接手路线。
4. `src/application/contracts.ts`：共享命令和状态契约。
5. `src/application/guide-runtime.ts`：状态机、取消和重试。
6. `src/application/route-service.ts` 与 `src/index.ts`：Dijkstra 和路点投影。
7. `src/composition/crazy.ts`：完整运行时如何组装。
8. `src/adapters/minecraft/*` 与 `src/adapters/http/*`：外部适配器。

## 代码边界

```text
src/index.ts + campus-*          图、Dijkstra、数据校验与编辑
src/application/                命令、状态机、路由服务、事件、语音流程
src/ports/                      外部能力接口
src/adapters/minecraft/         Mineflayer 生命周期和移动实现
src/adapters/http/              HTTP、SSE 和控制中心
src/composition/crazy.ts        综合启动与优雅关闭
src/minecraft/bot.ts            游戏聊天和测绘命令
```

必须保持的架构约束：

- 不得让 Mineflayer Pathfinder 替代校园级 Dijkstra；
- 一个命令必须使用同一份校园快照；
- 新移动任务必须先取消并等待旧任务结束；
- 没有显式 `time` 的道路不得参与最短时间路线；
- 默认 HTTP 仅监听回环地址；
- 真实密钥只能放 `.env`，不能写入源码或文档。

## 常用命令

```powershell
# 课程设计路线查询
npm run nav -- --from library --to east-canteen --metric distance

# 控制中心，不连接 Minecraft
npm run crazy -- --control-only

# 世界已经开放到局域网后，连接 Minecraft
npm run crazy -- --with-minecraft

# 单独运行旧版聊天机器人入口
npm run bot

# 编辑/测绘校园数据
npm run survey -- --help
```

真实地图脚本（`scripts/`，需世界已开局域网且允许命令，端口替换为实际值）：

```powershell
# OSM -> 真实路网图
npm run osm

# 连接探针：最小连接 / 常驻等 op / 命令权限
npx tsx scripts/mc-smoke.ts    --port <端口>
npx tsx scripts/mc-bot.ts      --port <端口>
npx tsx scripts/mc-cmd-test.ts --port <端口>

# 贴地烘焙：把节点 y 采成真实地表（--dry 试采 / --limit N 调试，写前自动备份 .bak）
npx tsx scripts/snap-to-ground.ts --port <端口> --dry
npx tsx scripts/snap-to-ground.ts --port <端口>

# 导航演示：A* 路线 -> 粒子画线 + Bot 沿路网行走（--seconds 控制时长，--no-walk 只画线）
npx tsx scripts/mc-nav-demo.ts --port <端口> --from 体育馆 --to 聚丰购物广场 --seconds 600
```

游戏聊天命令：

```text
nav library east-canteen
fast library east-canteen
guide library east-canteen
guide-fast library east-canteen
follow PlayerName
tour highlights
stop
status

mark-building library Library
mark-road library canteen 100 2
mark-road-point library canteen
```

## 配置

复制配置模板：

```powershell
Copy-Item .env.example .env
```

核心配置：

```env
MC_HOST=localhost
MC_PORT=局域网开放时显示的端口
MC_USERNAME=CampusGuideBot
MC_AUTH=offline
CAMPUS_DATA=data/local-world.json
CAMPUS_TOURS=data/tours.empty.json
MC_CONTROL_ONLY=false
```

同一 OpenAI 兼容供应商可通过一组 `OPENAI_API_KEY` / `OPENAI_BASE_URL`
同时提供 LLM、STT 和 TTS。不同供应商/不同 Key 尚需新增独立适配器。

## 下一步优先级

### P0：先让用户打开地图

1. 找到共享地图文件夹或压缩包。
2. 确认地图根目录包含 `level.dat` 和 `region/`。
3. 安装轻量 Minecraft 1.20.1 客户端，推荐 Fabric + Sodium + Iris。
4. 将地图放入轻量实例的 `saves/` 并确认可进入。

当前 PCL 已存在的 BetterMC 1.20.1 很重，只适合作为兼容性参考，不是目标客户端。

### P1：真实地图导航

1. 将地图开放到局域网。
2. 创建 `data/real-map.json`。
3. 使用 `mark-building`、`mark-road`、`mark-road-point` 测绘。
4. 启动 `npm run crazy -- --with-minecraft`。
5. 验收 `guide`、`follow`、`tour`、取消和失败恢复。

### P2：真实语音

配置供应商 Key，验证浏览器录音到 STT、导航和 TTS 的完整延迟与错误处理。

### P3：游戏内展示增强

开发 Fabric 客户端 Mod，加入 HUD、路线渲染、方向提示和快捷语音按键。
这一项是增强层，不应重写或绕开现有 Dijkstra/GuideRuntime。

## 已知风险

- Mineflayer 对大型 Forge 整合包或自定义服务端握手可能不兼容；
- 正式地图若依赖自定义模组方块，纯净/Fabric 轻量实例可能无法完整加载；
- 示例校园坐标仅用于演示，不对应正式地图；
- 当前代码中部分旧中文错误消息可能需要统一语言和编码清理；
- 浏览器控制中心通过 HTTP/API/真实渲染和集成测试验收，但真实麦克风 Provider 调用仍是外部门槛。

## 完成定义

只有满足以下条件，才可以宣称“疯狂版本真实可用”：

- 正式地图可以在目标轻量客户端打开；
- Bot 可以加入该世界；
- 正式地图的建筑和道路已测绘；
- Bot 能在真实路线中完成带路、跟随、游览和停止；
- 真实麦克风、STT、TTS 和 LLM 已验收；
- `npm test` 与 `npm run typecheck` 保持通过。
