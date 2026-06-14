# Minecraft Campus Map Survey Workflow

Use this when the AI-generated Shanghai University map is imported into Minecraft. The goal is to turn the world into `data/real-map.json`, then reuse the existing CLI, bot, LLM, and voice navigation without changing algorithm code.

## 1. Create A Real Map Data File

Start with an empty file:

```powershell
Set-Content -Encoding UTF8 data/real-map.json '{"buildings":[],"roads":[]}'
```

Keep `data/shu-baoshan.sample.json` as a reference only.

## 2. Record Building Coordinates

In Minecraft, stand at the main entrance or obvious center point of each building and press `F3`. Record `x y z`.

Then run:

```powershell
npm run survey -- building --data data/real-map.json --id library --name 图书馆 --x 10 --y 64 --z -20 --aliases library,校图书馆
```

Recommended first batch:

- `library` 图书馆
- `j-building` J楼
- `east-canteen` 东区食堂
- `east-dorm` 东区宿舍
- `admin` 行政楼
- `south-gate` 南门
- `gym` 体育馆
- `lake` 泮池

Use lowercase English IDs with hyphens. Chinese names and aliases are fine.

## 3. Record Roads

Add roads only for walkable segments a player can actually follow. Distance can be estimated from MC coordinates or measured by walking. Time can be an estimate in minutes.

```powershell
npm run survey -- road --data data/real-map.json --from library --to j-building --distance 230 --time 4
```

If the road bends, include intermediate Minecraft coordinates in walking order from `from` to `to`:

```powershell
npm run survey -- road --data data/real-map.json --from library --to j-building --distance 230 --time 4 --path "10,64,5;20,64,15"
```

The `path` points are not graph nodes. They are waypoints used by the Minecraft bot after Dijkstra chooses this road segment.

Roads are bidirectional by default in the algorithm. If a future path is one-way, add it manually in JSON with `"bidirectional": false`.

## 4. Validate The Data

Run a route query:

```powershell
npm run nav -- --data data/real-map.json --from 图书馆 --to 东区食堂 --metric distance
```

Then check all tests still pass:

```powershell
npm test
npm run typecheck
```

## 5. Test In Minecraft

Open the world to LAN, set `.env`:

```env
MC_HOST=localhost
MC_PORT=25565
MC_USERNAME=CampusGuideBot
CAMPUS_DATA=data/real-map.json
```

Start:

```powershell
npm run bot
```

### In-Game Survey Commands

After the bot joins, you can record coordinates from inside Minecraft. Set `CAMPUS_DATA=data/real-map.json` first so survey commands do not modify the sample file.

Stand at a building entrance or center point, then type:

```text
记录建筑 library 图书馆 aliases=library,校图书馆
```

English aliases also work if the Chinese input method is awkward:

```text
mark-building library 图书馆 aliases=library,校图书馆
```

The bot records your current player position as the building MC coordinate.

To inspect your current coordinate:

```text
当前位置
pos
```

To add roads:

```text
记录道路 library j-building 230 4
mark-road library j-building 230 4
mark-road library j-building 230 4 path=10,64,5;20,64,15
```

The road command format is:

```text
记录道路 <from-id> <to-id> <distance> [time]
```

Distance should be a positive number. Time is optional and means estimated walking minutes. A road can also include `path=x,y,z;x,y,z` after the distance or time.

To collect road bends interactively, first create the road, then stand on each bend in order and add the current player position:

```text
mark-road-point library j-building
记录路点 library j-building
```

Path points are stored in the direction of the road as written in the data file. For example, `library -> j-building` means you should add points while walking from `library` toward `j-building`.

Chat examples:

```text
导航 图书馆 东区食堂
最快 宿舍 行政楼
带我从宿舍到行政楼，走最快路线
```

## 6. Test Voice

With `OPENAI_API_KEY` configured:

```powershell
npm run voice -- --audio request.webm --out reply.mp3 --data data/real-map.json
```

The voice route still uses the project Dijkstra core. LLM/STT/TTS only handle interaction.
