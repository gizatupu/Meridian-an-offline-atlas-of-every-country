#!/usr/bin/env node
/**
 * Minimal CDP driver for local checks: opens a URL in headless Chrome and
 * evaluates a JS expression against the page. Usage:
 *   node tools/cdp.js <url> "<js expression>" [waitMs]
 * The Chrome instance is launched by the caller; set CDP_PORT to pick one
 * (default 9222).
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
  await send("Page.navigate", { url });
  await new Promise(r => setTimeout(r, Number(wait)));
  const out = await send("Runtime.evaluate", {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  console.log(JSON.stringify(out.result?.result?.value ?? out.result, null, 2));
  ws.close();
}

main().catch(e => { console.error("CDP error:", e.message); process.exit(1); });
