#!/usr/bin/env node
/**
 * Minimal CDP driver for local checks: opens a URL in headless Chrome and
 * evaluates a JS expression against the page. Usage:
 *   node tools/cdp.js <url> "<js expression>" [waitMs]
 * The Chrome instance is launched by the caller; set CDP_PORT to pick one
 * (default 9222). Optional env: CDP_MOBILE="390x844" emulates a phone,
 * CDP_THROTTLE=4 slows the CPU by that factor, CDP_OFFLINE=1 drops the network
 * and reloads before evaluating, CDP_SHOT=/tmp/out.png saves a screenshot after
 * the wait.
 */
const [, , url, expr, wait = "4000"] = process.argv;
const PORT = process.env.CDP_PORT || "9222";

async function main() {
  const targets = await (await fetch("http://127.0.0.1:" + PORT + "/json/list")).json();
  const page = targets.find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise(res => { pending.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });

  ws.addEventListener("message", ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
  });
  await new Promise(r => ws.addEventListener("open", r));

  await send("Page.enable");
  await send("Runtime.enable");
  if (process.env.CDP_MOBILE) {
    const [width, height] = process.env.CDP_MOBILE.split("x").map(Number);
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }
  if (process.env.CDP_THROTTLE) await send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CDP_THROTTLE) });
  if (process.env.CDP_OFFLINE) await send("Network.enable");
  await send("Page.navigate", { url });
  await new Promise(r => setTimeout(r, Number(wait)));
  if (process.env.CDP_OFFLINE) {
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send("Page.reload", { ignoreCache: false });
    await new Promise(r => setTimeout(r, Number(wait)));
  }
  const out = await send("Runtime.evaluate", {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  console.log(JSON.stringify(out.result?.result?.value ?? out.result, null, 2));
  if (process.env.CDP_SHOT) {
    const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
    require("fs").writeFileSync(process.env.CDP_SHOT, Buffer.from(shot.result.data, "base64"));
  }
  ws.close();
}

main().catch(e => { console.error("CDP error:", e.message); process.exit(1); });
