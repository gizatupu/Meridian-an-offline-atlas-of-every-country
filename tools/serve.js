#!/usr/bin/env node
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "web");
const PORT = Number(process.env.PORT || 12000);
const HOST = process.env.HOST || "0.0.0.0";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".apk": "application/vnd.android.package-archive",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

const DOWNLOADS = path.join(ROOT, "download");

function latestApk() {
  try {
    return fs
      .readdirSync(DOWNLOADS)
      .filter(f => f.toLowerCase().endsWith(".apk"))
      .sort((a, b) => fs.statSync(path.join(DOWNLOADS, b)).mtimeMs - fs.statSync(path.join(DOWNLOADS, a)).mtimeMs)[0];
  } catch {
    return undefined;
  }
}

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({ "Cache-Control": "no-store, max-age=0" }, headers || {}));
  res.end(body);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return send(res, 400, "Bad request");
  }
  if (urlPath.endsWith("/")) urlPath += "index.html";

  let filePath = path.join(ROOT, path.normalize(urlPath).replace(/^(\.\.[/\\])+/, ""));
  if (!filePath.startsWith(ROOT)) return send(res, 403, "Forbidden");

  // Old pages and installed copies link to whichever APK shipped with them, so any
  // /download/*.apk that no longer exists is answered with the newest build.
  if (/\.apk$/i.test(filePath) && !fs.existsSync(filePath)) {
    const apk = latestApk();
    if (apk) filePath = path.join(DOWNLOADS, apk);
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });

    const type = TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    const range = req.headers.range;
    const headers = {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store, max-age=0",
      "Service-Worker-Allowed": "/",
    };
    if (type === TYPES[".apk"]) headers["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        let start = m[1] === "" ? stat.size - Number(m[2]) : Number(m[1]);
        let end = m[1] === "" || m[2] === "" ? stat.size - 1 : Number(m[2]);
        start = Math.max(0, start);
        end = Math.min(stat.size - 1, end);
        if (start > end) return send(res, 416, "", { "Content-Range": `bytes */${stat.size}` });
        headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
        headers["Content-Length"] = end - start + 1;
        res.writeHead(206, headers);
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
    }

    if (req.method === "HEAD") {
      headers["Content-Length"] = stat.size;
      res.writeHead(200, headers);
      return res.end();
    }

    headers["Content-Length"] = stat.size;
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Meridian serving ${ROOT}`);
  console.log(`  local   http://127.0.0.1:${PORT}`);
  const apk = latestApk();
  if (apk) console.log(`  apk     http://127.0.0.1:${PORT}/download/${apk}`);
});
