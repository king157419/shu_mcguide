# Crazy Campus Nav MC

This is a data-structures coursework project that grows into a Minecraft AI campus guide.
The trusted route core is still a weighted campus graph plus Dijkstra. Minecraft movement,
LLM, STT, TTS, tours, and the browser control center are adapters around that core.

Chinese beginner walkthrough: `docs/BEGINNER-GUIDE.zh-CN.md`.
Developer handoff/status: `docs/HANDOFF.zh-CN.md`.
Detailed product requirements: `docs/PRD.zh-CN.md`.

## Crazy Version

Start the complete local control-only demo:

```powershell
cd D:\Games\Minecraft\campus-nav-mc
npm install
npm run crazy -- --control-only
```

Open `http://127.0.0.1:4317`.

The control center supports:

- live campus data and Dijkstra route previews;
- separate **Preview Route** and **Guide Me** actions;
- runtime status and an ordered SSE event feed;
- microphone recording and STT -> command -> Dijkstra -> TTS when a key is configured;
- control-only operation when Minecraft or provider credentials are unavailable.

To connect the Mineflayer guide bot after opening a world to LAN:

```powershell
npm run crazy -- --with-minecraft
```

That combined runtime attaches Minecraft chat, browser controls, voice commands, and
Mineflayer movement to the same guide state and event stream.

## Architecture

```text
Campus JSON / tours JSON
          |
          v
CampusRepository -> RouteService -> Dijkstra -> exact route waypoints
                         |                         |
                         v                         v
                  GuideRuntime              MovementPort
             commands/state/events       Mineflayer Pathfinder
                  /      |      \
              chat      HTTP     voice
```

Dijkstra owns campus-level road selection. Mineflayer Pathfinder only traverses the exact
ordered Minecraft waypoints selected from that route. A time route excludes roads that do
not have an explicit `time`, so meters are never mixed with minutes.

## Commands

Shared commands work through Minecraft chat and the HTTP API:

```text
nav library east-canteen
fast east-dorm library
guide library east-canteen
follow PlayerName
tour highlights
stop
status
```

Natural-language route requests are previews by default. Explicit phrases such as
`guide me`, `lead me`, `带我去`, and `引路` request physical guidance.

The runtime serializes movement commands. A replacement command aborts and fully stops the
previous movement before starting. Retryable pathfinding failures retry twice and emit
recovery events. Follow and tour modes use the same cancellation contract.

## Configuration

Copy `.env.example` to `.env` and edit values locally. Never put real keys in source.

Important values:

```env
CAMPUS_DATA=data/shu-baoshan.sample.json
CAMPUS_TOURS=data/tours.sample.json
MC_CONTROL_ONLY=true
CONTROL_HOST=127.0.0.1
CONTROL_PORT=4317

MC_HOST=localhost
MC_PORT=25565
MC_USERNAME=CampusGuideBot
MC_AUTH=offline

OPENAI_API_KEY=
OPENAI_BASE_URL=
```

The control server binds to loopback by default. Non-loopback binding requires
`CONTROL_ALLOW_NON_LOOPBACK=true`.

## Coursework CLI

```powershell
npm run nav -- --from library --to east-canteen --metric distance
npm run nav -- --from east-dorm --to admin --metric time
```

This directly demonstrates graph storage, alias lookup, Dijkstra, route output, and input
errors without requiring Minecraft or AI services.

### A\* and the Dijkstra comparison (defense bonus)

`searchRoute`/`compareAlgorithms` run Dijkstra and A\* over one best-first search backed by a binary
min-heap (`src/priority-queue.ts`). A\* adds an admissible straight-line heuristic (distance metric),
so it provably finds the same optimal route while expanding fewer nodes.

```powershell
npm run nav -- --from library --to east-canteen --algorithm astar
npm run nav -- --from south-gate --to east-dorm --compare
```

`--compare` prints both algorithms' explored-node counts. On the sample campus the `mc` coordinates
are placeholders (not geometrically consistent with road lengths), so the heuristic barely prunes and
the counts stay close. The advantage shows clearly on geometrically consistent data — which the real
1:1 OSM/Arnis map provides. A ready demo dataset makes the gap visible now:

```powershell
npm run nav -- --data data/astar-demo.sample.json --from 起点 --to 终点 --compare
# Dijkstra explores 12 nodes, A* explores 8 (it ignores the dead-end branch entirely)
```

## Real Map Survey

Create a real-map data file:

```powershell
Set-Content -Encoding UTF8 data/real-map.json '{"buildings":[],"roads":[]}'
```

Record a building from F3 coordinates:

```powershell
npm run survey -- building --data data/real-map.json --id library --name 图书馆 --x 10 --y 64 --z -20 --aliases library,校图书馆
```

Record a road. Intermediate path points make the bot follow bends instead of walking a
straight line:

```powershell
npm run survey -- road --data data/real-map.json --from library --to j-building --distance 230 --time 4 --path "10,64,5;20,64,15"
```

In Minecraft chat:

```text
mark-building library 图书馆 aliases=library,校图书馆
mark-road library j-building 230 4
mark-road-point library j-building
```

Full workflow: `docs/map-survey-workflow.md`.

## Tours

Tours are data-driven in `data/tours.sample.json`. Each tour has an ID, ordered building
stops, route metric, and optional arrival announcements. Copy and edit the file for the
real map.

## Voice

With an OpenAI-compatible key configured, the control-center Record button sends browser
audio to `/api/voice`. The server returns the transcript, command result, and base64 MP3
reply. Without a key, every non-voice control-center feature remains usable.

The older file-based voice demo remains available:

```powershell
npm run voice -- --audio request.webm --out reply.mp3 --data data/real-map.json
```

## Verification

```powershell
npm test
npm run typecheck
npm run crazy -- --control-only --port 4317
```

Automated tests use fake movement, HTTP, STT, and TTS surfaces. They do not require a live
server or real keys.

## Remaining External Gates

These cannot be honestly claimed until their inputs exist:

- import and survey the final Shanghai University Minecraft map;
- connect and walk routes on the selected modpack/LAN server;
- run a real provider key and microphone latency test.

No confidential map or video material is required by the codebase.
