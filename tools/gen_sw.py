#!/usr/bin/env python3
"""Regenerate the service-worker precache list and cache version.

Every file under web/ except the download folder and sw.js itself is precached,
so a first visit makes the whole atlas available offline. VERSION is derived
from the asset contents, so any edit invalidates old caches.
"""
import hashlib
import pathlib
import re

WEB = pathlib.Path(__file__).resolve().parent.parent / "web"
SKIP_DIRS = {"download"}
SKIP_FILES = {"sw.js"}
# Data intermediates are build inputs; the app ships the bundled .js instead, so
# precaching the raw JSON/GeoJSON would only cost a first visit ~12 MB.
SKIP_SUFFIXES = (".geojson",)


def collect():
    files = []
    for p in sorted(WEB.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(WEB)
        if rel.parts[0] in SKIP_DIRS or rel.name in SKIP_FILES:
            continue
        if rel.parts[0] == "data" and (rel.suffix in SKIP_SUFFIXES or rel.suffix == ".json"):
            continue
        files.append((rel.as_posix(), p.stat().st_size))
    return files


def main():
    files = collect()
    h = hashlib.sha1()
    for name, _ in files:
        h.update(name.encode())
        h.update((WEB / name).read_bytes())
    version = "meridian-" + h.hexdigest()[:10]

    sw = (WEB / "sw.js").read_text()
    body = ",\n".join(f'"{name}"' for name, _ in files)
    block = f"const ASSETS=[\n{body}\n];"
    m = re.search(r"const ASSETS=\[.*?\n\]\s*;?", sw, re.S)
    if not m:
        raise SystemExit("ASSETS array not found in sw.js")
    sw = sw[: m.start()] + block + sw[m.end():]
    sw = sw.replace(
        __import__("re").search(r"const VERSION='[^']*';", sw).group(0),
        f"const VERSION='{version}';",
    )
    (WEB / "sw.js").write_text(sw)
    print(f"{len(files)} assets, version {version}")


if __name__ == "__main__":
    main()
