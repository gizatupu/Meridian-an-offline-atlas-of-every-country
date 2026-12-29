import json, os, glob, re, difflib, unicodedata
RAW = "/workspace/project/build/raw"

def load_fb():
    out = {}
    for f in glob.glob(f"{RAW}/factbook.json-master/*/*.json"):
        code = os.path.basename(f)[:-5]
        d = json.load(open(f))
        if not isinstance(d, dict): continue
        short = None
        try:
            short = d["Government"]["Country name"]["conventional short form"]["text"]
        except Exception:
            pass
        if not short or str(short).strip().lower() in ("none",""):
            try: short = d["Government"]["Country name"]["conventional long form"]["text"]
            except Exception: pass
        if not short or str(short).strip().lower() in ("none",""):
            try: short = d["Government"]["Country name"]["local short form"]["text"]
            except Exception: pass
        out[code] = {"data": d, "name": short, "dir": os.path.basename(os.path.dirname(f))}
    return out

def norm(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    s = re.sub(r"\b(the|of|and|republic|republica|republique|islamic|federal|democratic|people s|s)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()

SKIP = {"categories","ee","xo","xq","zh","zn","xx","oo","at","ax","bq","cr","dx","ip","jn","pf","um","wq"}
OVERRIDES = {
 "uk":"GB","bu":"BG","ja":"JP","sw":"SE","sf":"ZA","ce":"LK","sn":"SG","bx":"BN","cb":"KH",
 "gz":"PS","we":"PS","jo":"JO","iz":"IQ","ku":"KW","le":"LB","ym":"YE","tu":"TR","mg":"MN",
 "rp":"PH","pp":"PG","vm":"VN","th":"TH","tw":"TW","kn":"KP","ks":"KR","bm":"MM","cg":"CD",
 "cf":"CG","ek":"GQ","gb":"GA","bc":"BW","wa":"NA","wz":"SZ","mi":"MW","za":"ZM",
 "zi":"ZW","uv":"BF","ml":"ML","ng":"NE","sg":"SN","sl":"SL","gv":"GN","pu":"GW","cm":"CM",
 "cd":"TD","od":"SS","su":"SD","eg":"EG","ly":"LY","ts":"TN","ag":"DZ","mo":"MA","wi":"EH",
 "ao":"AO","po":"PT","sp":"ES","it":"IT","gr":"GR","al":"AL","mk":"MK","bk":"BA","hr":"HR",
 "si":"SI","ez":"CZ","lo":"SK","hu":"HU","ro":"RO","md":"MD","up":"UA","bo":"BY",
 "lg":"LV","lh":"LT","en":"EE","fi":"FI","no":"NO","da":"DK","nl":"NL","be":"BE",
 "lu":"LU","fr":"FR","ei":"IE","ic":"IS","ac":"AG","bf":"BS","bb":"BB","cu":"CU",
 "dm":"DM","dr":"DO","gd":"GD","ha":"HT","jm":"JM","rn":"KN","sc":"LC","vc":"VC","td":"TT",
 "es":"SV","gt":"GT","ho":"HN","nu":"NI","cs":"CR","pm":"PA","bz":"BZ","mx":"MX","gl":"GL",
 "ca":"CA","us":"US","as":"AU","nz":"NZ","fj":"FJ","sb":"PM","bp":"SB","tn":"TO","to":"TG",
 "tl":"TK","nh":"VU","nc":"NC","pf":"PF","ws":"WS","tv":"TV","kr":"KI","rm":"MH","fm":"FM",
 "ps":"PW","cq":"MP","gq":"GU","aq":"AS","rq":"PR","vq":"VI","av":"AI","an":"AD","mn":"MC",
 "sm":"SM","vt":"VA","mj":"ME","kv":"XK","tp":"ST","hk":"HK","mc":"MO","mu":"OM","aa":"AW",
 "ct":"CF","sh":"SH","io":"IO","qa":"QA","ae":"AE","sa":"SA","ir":"IR","af":"AF","pk":"PK",
 "in":"IN","bg":"BD","bt":"BT","np":"NP","mv":"MV","kv":"XK","am":"AM","aj":"AZ","gg":"GE",
 "kz":"KZ","kg":"KG","tx":"TM","uz":"UZ","ti":"TJ","ch":"CN","la":"LA","my":"MY","id":"ID",
 "ee":"EU","oo":"OM","iv":"CI","sc":"KN","st":"LC","se":"SC","gy":"GY"
}

def build():
    fb = load_fb()
    ml = json.load(open(f"{RAW}/mledoze.json"))
    by2 = {c["cca2"].upper(): c for c in ml}
    used, mapping = set(), {}
    # explicit codes win first, then fuzzy matching for the rest
    order = [c for c in fb if c in OVERRIDES] + [c for c in fb if c not in OVERRIDES]
    for code in order:
        if code in SKIP: continue
        rec = fb[code]
        if code in OVERRIDES:
            c = by2.get(OVERRIDES[code])
            if c is None: continue
            if c["cca2"].upper() in used: continue
            mapping[code] = c; used.add(c["cca2"].upper()); continue
        nm = norm(rec["name"] or "")
        if not nm: continue
        best, score = None, 0
        for c in ml:
            if c["cca2"].upper() in used: continue
            cands = [c["name"]["common"], c["name"]["official"]] + list(c.get("altSpellings", []))
            cands += [v.get("common","") for v in c.get("translations", {}).values()]
            s = max((difflib.SequenceMatcher(None, nm, norm(x)).ratio() for x in cands if x), default=0)
            if s > score: best, score = c, s
        if best is not None and score >= 0.9:
            mapping[code] = best; used.add(best["cca2"].upper())
    unmatched = sorted((code, fb[code]["name"]) for code in fb if code not in mapping)
    return fb, ml, mapping, unmatched
