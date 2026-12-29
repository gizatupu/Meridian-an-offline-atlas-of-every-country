import re, requests, pathlib
UA={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"}
fams=[("Fraunces","Fraunces:opsz,wght@9..144,300..900"),("PlusJakartaSans","Plus+Jakarta+Sans:wght@200..800"),("IBMPlexMono","IBM+Plex+Mono:wght@400;500;600")]
out=[]
for name,spec in fams:
    css=requests.get(f"https://fonts.googleapis.com/css2?family={spec}&display=swap",headers=UA,timeout=60).text
    blocks=re.findall(r"/\* (\S+) \*/\s*(@font-face\s*\{.*?\})",css,re.S)
    for subset,blk in blocks:
        if subset not in ("latin","latin-ext"): continue
        url=re.search(r"url\((https://[^)]+)\)",blk).group(1)
        fn=url.split('/')[-1]
        if not pathlib.Path(fn).exists():
            r=requests.get(url,headers=UA,timeout=60); pathlib.Path(fn).write_bytes(r.content)
        blk=blk.replace(url, "assets/fonts/"+fn if False else fn)
        out.append(f"/* {name} {subset} */\n"+blk.replace("</",""))
pathlib.Path("fonts.css").write_text("\n".join(out))
print("files:",len(list(pathlib.Path('.').glob('*.woff2'))), "size:",sum(p.stat().st_size for p in pathlib.Path('.').glob('*.woff2'))//1024,"KB")
