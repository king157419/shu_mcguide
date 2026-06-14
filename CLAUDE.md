# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project location

The real codebase is this folder: `D:\Games\Minecraft\campus-nav-mc`. Everything else under
`D:\Games\Minecraft` (`.minecraft/`, `PCL/`, `StreamingAssets/`, `yy/`, `Plain Craft Launcher 2.exe`)
is a Minecraft game + launcher install — not part of this project. Run all commands from this folder.

This directory is **not** a git repository. Bilingual project: code and docs mix English and Chinese;
user-facing validation errors and chat commands are intentionally Chinese — preserve them.

## What this is

A data-structures coursework project (weighted campus graph + Dijkstra) that grew into a Minecraft AI
campus guide. The trusted route core is pure graph code; Minecraft movement, LLM, STT, TTS, tours, and
the browser control center are adapters around it. It is a standalone Node.js process that joins a
Minecraft world already opened to LAN — **not** a client mod, and there is no in-game HUD.

## Working principles

General behavioral guardrails (adapted from Andrej Karpathy's "skills":
https://github.com/multica-ai/andrej-karpathy-skills). They bias toward caution over speed — for
trivial tasks, use judgment. Apply them alongside the project-specific rules below.

1. **Think before coding.** Don't assume, don't hide confusion. State assumptions explicitly and ask
   when uncertain; if multiple interpretations exist, surface them instead of silently picking one; if
   a simpler approach exists, say so.
2. **Simplicity first.** The minimum code that solves the problem, nothing speculative. No abstractions
   for single-use code, no unrequested configurability, no error handling for impossible cases. If 200
   lines could be 50, rewrite. This matches the existing code: small pure functions, typed ports,
   no frameworks.
3. **Surgical changes.** Touch only what the request requires. Don't refactor or reformat adjacent code,
   match existing style, and only remove orphans your own changes created — mention pre-existing dead
   code rather than deleting it. Every changed line should trace to the request.
4. **Goal-driven execution.** Turn each task into a verifiable goal and loop until it passes — e.g.
   "fix the bug" → write a failing test that reproduces it, then make it pass. For multi-step work,
   state a brief plan with a verify check per step. Concretely: `npm test` and `npm run typecheck` must
   stay green before a change is considered done.

## Commands

ESM + TypeScript run directly via `tsx` (no build step for dev). Node entry files self-execute behind a
`process.argv[1]?.endsWith(...)` guard.

```powershell
npm install
npm test                 # vitest run (uses fakes; no live server/keys needed)
npm run typecheck        # tsc --noEmit
npm run nav -- --from library --to east-canteen --metric distance   # coursework CLI (graph+Dijkstra only)
npm run crazy -- --control-only                                     # control center at http://127.0.0.1:4317
npm run crazy -- --with-minecraft                                   # also attach Mineflayer bot (needs LAN world)
npm run survey -- building --data data/real-map.json --id ... --x .. --y .. --z ..   # record map data
npm run osm                                                                          # OSM -> data/shu-campus.json (real campus road graph)
npm run voice -- --audio request.webm --out reply.mp3 --data data/real-map.json      # file-based voice demo
```

### Real map (Shanghai University Baoshan)

The real campus runs on an Arnis-converted Minecraft world (MC **1.21.4**, world bbox `x 0..1997,
z 0..1818`; ground Y ≈ -52). `src/osm-to-graph.ts` (`npm run osm`) turns OpenStreetMap data
(`data/osm-raw.json`, fetched via Overpass for the bbox in `data/arnis-metadata.json`) into a
**road-network graph** `data/shu-campus.json`: nodes = road junctions + 139 named buildings, edges =
real road lengths, lat/lon → MC via the Arnis linear transform (north → small z). Only the largest
connected component is kept so every building is mutually reachable. On this ~750-node graph A\*
expands 2–3× fewer nodes than Dijkstra — the coursework's headline demo:
`npm run nav -- --data data/shu-campus.json --from 体育馆 --to 聚丰购物广场 --compare`.

Run a single test file or test:

```powershell
npx vitest run tests/graph.test.ts
npx vitest run -t "preview"
```

Copy `.env.example` to `.env` for local config (LLM/STT/TTS keys, MC connection). Never commit real keys.

## Architecture

Hexagonal (ports & adapters). The dependency rule is the most important thing to preserve: **the core
(`src/index.ts`) and `src/application/**` depend only on port interfaces, never on concrete adapters**
(mineflayer, openai, node:http). `src/composition/crazy.ts` is the single composition root that wires
concrete adapters together; it is also the `crazy` CLI entry point. Tests inject fakes for every port.

```
Campus JSON / tours JSON
  -> CampusRepository (port)  -> RouteService -> findRoute (Dijkstra, src/index.ts) -> exact waypoints
                                      |                                                      |
                                      v                                                      v
                                GuideRuntime (serialized state machine) -------------> MovementPort (port)
                              commands / GuideState / GuideEventBus              Mineflayer Pathfinder (adapter)
                                   /          |          \
                            MC chat        HTTP+SSE       voice
```

Layers:
- **Core graph** — `src/index.ts`: `findRoute` (Dijkstra, the stable production entry), plus the
  unified `searchRoute`/`compareAlgorithms` that run **Dijkstra and A\*** over one best-first search
  (Dijkstra = heuristic 0; A\* = admissible horizontal Euclidean heuristic, distance metric only) and
  return `SearchStats` (expanded-node order/count) for the coursework demo. `resolveBuilding`,
  `findNearestBuilding`; all domain types (`Building`, `Road`, `CampusGraph`, `RouteResult`).
  `src/priority-queue.ts` is the binary min-heap (`MinHeap`) backing both searches.
- **Data** — `src/campus-data.ts` (parse/validate JSON, throws Chinese errors), `campus-file.ts`
  (atomic writes), `campus-editor.ts`.
- **Ports** — `src/ports/campus-repository.ts`, `src/ports/movement.ts` (the interfaces).
- **Application** — `route-service.ts`, `guide-runtime.ts` (the state machine), `command-parser.ts`,
  `contracts.ts` (commands/state/`MovementFailure`), `events.ts` (event bus + SSE retention),
  `tours.ts`, `voice-command.ts`.
- **Adapters** — `adapters/http/` (control-server + control-center UI strings),
  `adapters/minecraft/` (`movement.ts` = `MineflayerMovementAdapter`, `lifecycle.ts` = connect/wire).
- **AI / voice / chat** — `ai/intent.ts` (heuristic NL → route), `ai/llm.ts` (LLM fallback),
  `voice/*` (OpenAI STT/TTS), `minecraft/bot.ts` (chat handler), `minecraft/waypoints.ts`,
  `minecraft/survey-chat.ts`.

## Invariants that span multiple files

- **Two-level routing.** Dijkstra owns campus-level road selection; the Mineflayer adapter only walks
  the exact ordered waypoints (`routeToWaypoints`). Do not put graph logic in the movement adapter.
- **Metrics never mix.** The `time` metric excludes any road without an explicit `time` (see
  `buildAdjacency` in `index.ts`) so meters are never summed with minutes.
- **`navigate` vs `guide`.** `navigate` is a route *preview* and works in control-only mode; `guide`
  performs physical movement and requires `movement.connectivity() === "connected"`. Natural-language
  requests default to preview unless they contain a physical-guidance phrase (`带我去`/`引路`/`带路`/
  `guide me`/`lead me`) — see `requestsPhysicalGuidance`.
- **GuideRuntime is a single serialized state machine.** Commands serialize through `withTransition`; a
  new mutating command aborts and fully stops the previous one (`cancelCurrent`) before starting.
  Failures are typed `MovementFailure` with `kind` `cancelled | retryable | terminal`; retryable
  failures retry per `retryDelaysMs`. Follow and tour use the same cancellation contract.
- **Repository snapshot semantics.** `FileCampusRepository.snapshot()` re-reads the file every call
  (live edits take effect); `StaticCampusRepository` returns a `structuredClone`. Treat snapshots as
  immutable.
- **Control-only is the default.** `MC_CONTROL_ONLY !== "false"`; the app must stay fully usable with no
  Minecraft connection and no provider keys. The control server binds loopback only unless
  `CONTROL_ALLOW_NON_LOOPBACK=true`.

## Data model

Campus JSON (`data/*.json`): `buildings[]` need a unique `id`, `name`, optional `aliases[]`, and `mc`
`{x, y, z}` (a building needs `y` to become a waypoint). `roads[]` need `from`/`to` (must reference
existing building ids), a positive `distance`, optional positive `time`, optional `bidirectional`
(defaults true), and optional `path[]` of intermediate bend points (each needs `x`,`y`,`z`). Tours live
in `data/tours.sample.json`: id, ordered building `stops` (≥2, no duplicate consecutive), `metric`,
optional `announcements`.

## HTTP API (control server, default 127.0.0.1:4317)

`GET /`, `/control-center.css`, `/control-center.js`; `GET /api/status`, `/api/campus`, `/api/tours`,
`/api/events` (SSE); `POST /api/route-preview`, `/api/commands`, `/api/voice`.
