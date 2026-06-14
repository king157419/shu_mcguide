export const CONTROL_CENTER_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Campus Control Center</title>
  <link rel="stylesheet" href="/control-center.css">
</head>
<body>
  <header>
    <div>
      <p class="eyebrow">Crazy Campus Nav</p>
      <h1>Campus Control Center</h1>
    </div>
    <button id="refresh-status" type="button" title="Refresh status">Refresh</button>
  </header>

  <main>
    <section class="route-panel">
      <div class="section-heading">
        <h2>Route</h2>
        <span>Campus graph + Dijkstra</span>
      </div>
      <form id="route-form">
        <label>From <select id="from" required></select></label>
        <label>To <select id="to" required></select></label>
        <label>Metric
          <select id="metric">
            <option value="distance">Distance</option>
            <option value="time">Time</option>
          </select>
        </label>
        <div class="actions">
          <button type="submit">Preview Route</button>
          <button id="guide" type="button">Guide Me</button>
        </div>
      </form>
      <div id="route-result" class="result" aria-live="polite">Choose two buildings to preview a route.</div>
      <canvas id="campus-map" width="1000" height="420" aria-label="Campus route map"></canvas>
    </section>

    <section>
      <h2>Status</h2>
      <dl id="status"></dl>
    </section>

    <section>
      <h2>Guide Controls</h2>
      <div class="guide-controls">
        <label>Tour <select id="tour"></select></label>
        <button id="start-tour" type="button">Start Tour</button>
        <label>Player <input id="player" type="text" placeholder="Player name"></label>
        <button id="follow" type="button">Follow Player</button>
        <button id="stop" class="danger" type="button">Stop Guide</button>
      </div>
      <div id="command-result" class="result" aria-live="polite"></div>
    </section>

    <section>
      <div class="section-heading">
        <h2>Voice</h2>
        <span id="microphone-state">Checking microphone support</span>
      </div>
      <button id="record" type="button">Record</button>
      <div id="voice-result" class="result" aria-live="polite"></div>
    </section>

    <section class="events-panel">
      <h2>Events</h2>
      <ol id="events"></ol>
    </section>
  </main>
  <script src="/control-center.js"></script>
</body>
</html>`;

export const CONTROL_CENTER_CSS = `:root {
  color-scheme: light;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  color: #17201a;
  background: #eef2ed;
}
* { box-sizing: border-box; }
body { margin: 0; }
header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 24px;
  padding: 24px clamp(18px, 5vw, 64px);
  color: white;
  background: #174f3b;
  border-bottom: 5px solid #e3b341;
}
h1, h2, p { margin: 0; }
h1 { font-size: clamp(24px, 4vw, 42px); }
h2 { font-size: 18px; }
.eyebrow { margin-bottom: 6px; color: #f4d57e; font-weight: 700; text-transform: uppercase; }
main {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  max-width: 1100px;
  margin: 0 auto;
  padding: 24px clamp(14px, 4vw, 40px);
}
section {
  min-width: 0;
  padding: 18px;
  background: white;
  border: 1px solid #ccd6ce;
  border-radius: 8px;
}
.route-panel, .events-panel { grid-column: 1 / -1; }
form { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 16px; }
label { display: grid; gap: 5px; font-size: 13px; font-weight: 700; color: #506057; }
select, button {
  min-height: 42px;
  min-width: 0;
  max-width: 100%;
  border: 1px solid #9fac9f;
  border-radius: 6px;
  background: white;
  color: #17201a;
  font: inherit;
}
input {
  min-height: 42px;
  min-width: 0;
  max-width: 100%;
  padding: 0 10px;
  border: 1px solid #9fac9f;
  border-radius: 6px;
  background: white;
  color: #17201a;
  font: inherit;
}
select { padding: 0 10px; }
button { padding: 0 14px; font-weight: 750; cursor: pointer; }
button:hover { border-color: #174f3b; }
.actions { display: flex; grid-column: 1 / -1; gap: 10px; }
.actions button:first-child, #record { color: white; background: #174f3b; border-color: #174f3b; }
.guide-controls { display: grid; grid-template-columns: 1fr auto; gap: 10px; margin-top: 14px; }
.guide-controls label { min-width: 0; }
.guide-controls .danger { color: #8d2424; border-color: #c79898; }
#campus-map {
  display: block;
  width: 100%;
  max-width: 100%;
  aspect-ratio: 1000 / 420;
  margin-top: 16px;
  border: 1px solid #ccd6ce;
  border-radius: 6px;
  background: #f7f9f7;
  cursor: grab;
  touch-action: none;
}
.section-heading { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
#microphone-state { color: #65746a; font-size: 13px; }
.result { margin-top: 14px; min-height: 24px; color: #405047; white-space: pre-wrap; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; margin: 14px 0 0; }
dt { color: #65746a; }
dd { margin: 0; font-weight: 700; text-align: right; }
#events { max-height: 300px; margin: 14px 0 0; padding-left: 28px; overflow: auto; }
#events li { padding: 7px 0; border-bottom: 1px solid #e6ebe7; }
@media (max-width: 720px) {
  header { align-items: flex-start; flex-wrap: wrap; }
  main { grid-template-columns: 1fr; }
  form { grid-template-columns: 1fr; }
  section { grid-column: 1; }
  .section-heading, .actions { flex-wrap: wrap; }
  .guide-controls { grid-template-columns: 1fr; }
  dd { min-width: 0; overflow-wrap: anywhere; }
}`;

export const CONTROL_CENTER_JS = `const byId = (id) => document.getElementById(id);
const from = byId("from");
const to = byId("to");
const metric = byId("metric");
const routeResult = byId("route-result");
const voiceResult = byId("voice-result");
const eventsList = byId("events");
const commandResult = byId("command-result");
const canvas = byId("campus-map");
const context = canvas.getContext("2d");
let recorder;
let chunks = [];
let campus;
let selectedRoute = [];
let view = { scale: 1, offsetX: 0, offsetY: 0 };
let botPos = null;

async function readJson(response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || body.result?.message || "Request failed");
  return body;
}

async function loadCampus() {
  campus = await readJson(await fetch("/api/campus"));
  const named = campus.buildings.filter((building) => building.name !== building.id);
  const options = named.map((building) =>
    '<option value="' + building.id + '">' + building.name + "</option>"
  ).join("");
  from.innerHTML = options;
  to.innerHTML = options;
  if (named.length > 1) to.selectedIndex = 1;
  drawCampus();
}

async function loadTours() {
  const tours = await readJson(await fetch("/api/tours"));
  byId("tour").innerHTML = tours.map((tour) =>
    '<option value="' + tour.id + '">' + tour.name + "</option>"
  ).join("");
}

async function refreshStatus() {
  const status = await readJson(await fetch("/api/status"));
  byId("status").innerHTML = Object.entries(status).map(([key, value]) =>
    "<dt>" + key + "</dt><dd>" + (value ?? "-") + "</dd>"
  ).join("");
}

function routePayload(type) {
  return { type, from: from.value, to: to.value, metric: metric.value };
}

function showRoute(result) {
  const path = result.route?.path?.map((building) => building.name).join(" -> ");
  selectedRoute = result.route?.path?.map((building) => building.id) || [];
  drawCampus();
  routeResult.textContent = path
    ? path + "\\nTotal " + result.route.total + " " + result.route.metric
    : result.message;
}

async function sendCommand(command) {
  const response = await readJson(await fetch("/api/commands", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ command })
  }));
  commandResult.textContent = response.message;
  await refreshStatus();
  return response;
}

function drawCampus() {
  if (!campus || !context) return;
  const buildings = campus.buildings.filter((building) => building.mc);
  if (!buildings.length) return;
  const xs = buildings.map((building) => building.mc.x);
  const zs = buildings.map((building) => building.mc.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const padding = 45;
  const base = (mc) => ({
    x: padding + ((mc.x - minX) / Math.max(1, maxX - minX)) * (canvas.width - padding * 2),
    y: padding + ((mc.z - minZ) / Math.max(1, maxZ - minZ)) * (canvas.height - padding * 2)
  });
  const project = (mc) => {
    const b = base(mc);
    return { x: b.x * view.scale + view.offsetX, y: b.y * view.scale + view.offsetY };
  };
  const byBuilding = new Map(buildings.map((building) => [building.id, building]));
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.lineWidth = 3;
  for (const road of campus.roads) {
    const a = byBuilding.get(road.from), b = byBuilding.get(road.to);
    if (!a || !b) continue;
    const start = project(a.mc), end = project(b.mc);
    const highlighted = selectedRoute.some((id, index) =>
      index > 0 && ((selectedRoute[index - 1] === road.from && id === road.to) ||
        (selectedRoute[index - 1] === road.to && id === road.from))
    );
    context.strokeStyle = highlighted ? "#d69f26" : "#c7d2ca";
    context.lineWidth = highlighted ? 7 : 3;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
  for (const building of buildings) {
    if (building.name !== building.id) continue;
    const point = project(building.mc);
    const onRoute = selectedRoute.includes(building.id);
    context.fillStyle = onRoute ? "#174f3b" : "#cdd8d0";
    context.beginPath();
    context.arc(point.x, point.y, onRoute ? 4 : 2.2, 0, Math.PI * 2);
    context.fill();
  }
  const named = buildings.filter((building) => building.name !== building.id);
  named.sort((a, b) =>
    Number(selectedRoute.includes(b.id)) - Number(selectedRoute.includes(a.id)));
  const placed = [];
  context.font = "bold 11px system-ui";
  context.textAlign = "left";
  for (const building of named) {
    const point = project(building.mc);
    const onRoute = selectedRoute.includes(building.id);
    context.fillStyle = onRoute ? "#174f3b" : "#ffffff";
    context.strokeStyle = "#174f3b";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(point.x, point.y, onRoute ? 6 : 4, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    const width = context.measureText(building.name).width;
    const labelOnLeft = point.x + 10 + width > canvas.width - 6;
    const lx = labelOnLeft ? point.x - 10 - width : point.x + 10;
    const ly = point.y - 10;
    const box = { x1: lx, y1: ly - 11, x2: lx + width, y2: ly + 3 };
    const overlaps = placed.some((p) =>
      !(box.x2 < p.x1 || box.x1 > p.x2 || box.y2 < p.y1 || box.y1 > p.y2));
    if (overlaps && !onRoute) continue;
    placed.push(box);
    context.fillStyle = onRoute ? "#174f3b" : "#17201a";
    context.fillText(building.name, lx, ly);
  }
  if (botPos && Number.isFinite(botPos.x) && Number.isFinite(botPos.z)) {
    const marker = project({ x: botPos.x, z: botPos.z });
    context.beginPath();
    context.arc(marker.x, marker.y, 7, 0, Math.PI * 2);
    context.fillStyle = "#d11";
    context.strokeStyle = "#fff";
    context.lineWidth = 2;
    context.fill();
    context.stroke();
    context.fillStyle = "#d11";
    context.font = "bold 12px system-ui";
    context.textAlign = "left";
    context.fillText("Bot", marker.x + 10, marker.y - 9);
  }
  context.textAlign = "left";
}

async function preview(event) {
  event.preventDefault();
  try {
    showRoute(await readJson(await fetch("/api/route-preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(routePayload("navigate"))
    })));
  } catch (error) {
    routeResult.textContent = error.message;
  }
}

async function guide() {
  try {
    const body = await readJson(await fetch("/api/commands", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: routePayload("guide") })
    }));
    showRoute(body);
  } catch (error) {
    routeResult.textContent = error.message;
  }
}

function connectEvents() {
  const source = new EventSource("/api/events");
  source.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    const item = document.createElement("li");
    item.textContent = "#" + event.sequence + " " + event.type + ": " + event.message;
    eventsList.prepend(item);
    while (eventsList.children.length > 100) eventsList.lastElementChild.remove();
    refreshStatus().catch(() => {});
  };
}

async function toggleRecording() {
  if (recorder?.state === "recording") {
    recorder.stop();
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (event) => chunks.push(event.data);
  recorder.onstop = async () => {
    stream.getTracks().forEach((track) => track.stop());
    byId("record").textContent = "Record";
    try {
      const response = await readJson(await fetch("/api/voice", {
        method: "POST",
        headers: { "content-type": recorder.mimeType || "audio/webm" },
        body: new Blob(chunks, { type: recorder.mimeType || "audio/webm" })
      }));
      voiceResult.textContent = response.transcript + "\\n" + response.reply;
      new Audio("data:audio/mpeg;base64," + response.audio).play().catch(() => {});
    } catch (error) {
      voiceResult.textContent = error.message;
    }
  };
  recorder.start();
  byId("record").textContent = "Stop";
}

byId("route-form").addEventListener("submit", preview);
byId("guide").addEventListener("click", guide);
byId("start-tour").addEventListener("click", () =>
  sendCommand({ type: "tour", tourId: byId("tour").value }).catch((error) => { commandResult.textContent = error.message; })
);
byId("follow").addEventListener("click", () =>
  sendCommand({ type: "follow", player: byId("player").value }).catch((error) => { commandResult.textContent = error.message; })
);
byId("stop").addEventListener("click", () =>
  sendCommand({ type: "stop" }).catch((error) => { commandResult.textContent = error.message; })
);
byId("refresh-status").addEventListener("click", () => refreshStatus().catch(() => {}));
byId("record").addEventListener("click", () => toggleRecording().catch((error) => {
  voiceResult.textContent = error.message;
}));
byId("microphone-state").textContent =
  navigator.mediaDevices?.getUserMedia && window.MediaRecorder ? "Microphone ready" : "Microphone unsupported";
byId("record").disabled = !(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
Promise.all([loadCampus(), loadTours(), refreshStatus()]).catch((error) => { routeResult.textContent = error.message; });
connectEvents();

async function refreshBot() {
  try {
    const position = await readJson(await fetch("/api/bot"));
    botPos = position && Number.isFinite(position.x) ? position : null;
    drawCampus();
  } catch (error) {
    botPos = null;
  }
}
setInterval(refreshBot, 1500);
refreshBot();

const canvasPoint = (clientX, clientY) => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (canvas.width / rect.width),
    y: (clientY - rect.top) * (canvas.height / rect.height)
  };
};
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const point = canvasPoint(event.clientX, event.clientY);
  const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
  const scale = Math.min(12, Math.max(1, view.scale * factor));
  if (scale === 1) { view = { scale: 1, offsetX: 0, offsetY: 0 }; drawCampus(); return; }
  const bx = (point.x - view.offsetX) / view.scale;
  const by = (point.y - view.offsetY) / view.scale;
  view = { scale: scale, offsetX: point.x - bx * scale, offsetY: point.y - by * scale };
  drawCampus();
}, { passive: false });
let dragging = null;
canvas.addEventListener("mousedown", (event) => {
  dragging = { x: event.clientX, y: event.clientY, ox: view.offsetX, oy: view.offsetY };
  canvas.style.cursor = "grabbing";
});
window.addEventListener("mousemove", (event) => {
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  view.offsetX = dragging.ox + (event.clientX - dragging.x) * (canvas.width / rect.width);
  view.offsetY = dragging.oy + (event.clientY - dragging.y) * (canvas.height / rect.height);
  drawCampus();
});
window.addEventListener("mouseup", () => { dragging = null; canvas.style.cursor = "grab"; });
canvas.addEventListener("dblclick", () => { view = { scale: 1, offsetX: 0, offsetY: 0 }; drawCampus(); });`;
