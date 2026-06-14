# Crazy Campus Nav Demo Script

## 1. Prove The Data-Structures Core

Run:

```powershell
npm run nav -- --from library --to east-canteen --metric distance
npm run nav -- --from east-dorm --to admin --metric time
```

Explain that buildings are vertices, roads are weighted edges, and Dijkstra selects the
minimum-distance or minimum-time campus route. Roads without explicit time are excluded
from time routing.

## 2. Show The Control Center

Run:

```powershell
npm run crazy -- --control-only
```

Open `http://127.0.0.1:4317`. Preview a route, show the path/total, status, and route
decision event. Click Guide Me to demonstrate the clear control-only failure state.

## 3. Show Tours And Companion Commands

Point to `data/tours.sample.json`, then show:

```text
tour highlights
follow PlayerName
stop
status
```

Explain serialized cancellation, retry events, and how tours run Dijkstra between each
ordered stop.

## 4. Show Real-Time Voice

After configuring a provider key, click Record and say:

```text
navigate library east canteen
```

The browser records audio, the server transcribes it, parses the shared command, runs
Dijkstra, synthesizes the reply, and plays the returned MP3.

## 5. Connect Minecraft

Open the target world to LAN and run:

```powershell
npm run crazy -- --with-minecraft
```

Use `guide`, `follow`, or `tour`. Dijkstra selects campus roads; Mineflayer Pathfinder
traverses the selected road/building waypoints.
