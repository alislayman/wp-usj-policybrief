#!/usr/bin/env python3
"""تنزيل البيانات الخام للحرائق (لا يحتاج إلى أي مفتاح).

1) NASA FIRMS: الملفات السنوية للبنان (VIIRS S-NPP منذ 2012، VIIRS NOAA-20 منذ 2018، MODIS منذ 2003).
   https://firms.modaps.eosdis.nasa.gov/country/
2) EFFIS / GWIS (Copernicus): نقاط الحرائق النشطة لآخر 12 شهراً تقريباً (خدمة WFS)،
   ومساحات الاحتراق المرسومة منذ 2016 (خدمة WFS).
   https://forest-fire.emergency.copernicus.eu/

الاستخدام:
    python3 scripts/fetch_data.py            # ينزّل كل شيء إلى data/raw/
    python3 scripts/fetch_data.py --effis    # يحدّث بيانات EFFIS فقط (للسنة الجارية)

ملاحظة: خدمة EFFIS/GWIS تحتفظ بنقاط الحرائق لنحو سنة واحدة فقط، لذلك تُحفظ النسخ
المنزَّلة في المستودع ولا تُحذف الأشهر القديمة عند إعادة التنزيل.
"""
import calendar, datetime as dt, json, os, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
BBOX = (35.0, 33.0, 36.7, 34.75)  # W, S, E, N: يغطي لبنان كله
FIRMS = "https://firms.modaps.eosdis.nasa.gov/data/country/{sensor}/{year}/{sensor}_{year}_Lebanon.csv"
SENSORS = {"viirs-snpp": 2012, "viirs-jpss1": 2018, "modis": 2003}
GWIS = "https://maps.effis.emergency.copernicus.eu/gwis"
EFFIS = "https://maps.effis.emergency.copernicus.eu/effis"


def curl(args, dest):
    for attempt in range(4):
        r = subprocess.run(["curl", "-sS", "-m", "300", "-o", dest, "-w", "%{http_code}"] + args,
                           capture_output=True, text=True)
        if r.stdout.strip() == "200" and os.path.getsize(dest) > 0:
            return True
        time.sleep(2 ** (attempt + 1))
    return False


def fetch_firms():
    out = os.path.join(RAW, "firms"); os.makedirs(out, exist_ok=True)
    this_year = dt.date.today().year
    for sensor, first in SENSORS.items():
        for year in range(first, this_year):
            dest = os.path.join(out, f"{sensor}_{year}_Lebanon.csv")
            if os.path.exists(dest) and year < this_year - 1:
                continue  # السنوات القديمة لا تتغيّر
            tmp = dest + ".tmp"
            ok = curl([FIRMS.format(sensor=sensor, year=year)], tmp)
            if ok and open(tmp, encoding="utf8", errors="replace").readline().startswith("latitude"):
                os.replace(tmp, dest); print("FIRMS", sensor, year, "ok")
            else:
                if os.path.exists(tmp): os.remove(tmp)
                print("FIRMS", sensor, year, "غير متاح بعد")


def fetch_effis_hotspots(months_back=13):
    out = os.path.join(RAW, "effis", "hotspots"); os.makedirs(out, exist_ok=True)
    w, s, e, n = BBOX
    today = dt.date.today()
    y, m = today.year, today.month
    for _ in range(months_back):
        last = calendar.monthrange(y, m)[1]
        # WFS 1.1.0 مع EPSG:4326 يستخدم ترتيب (خط العرض، خط الطول) داخل الفلتر
        flt = (f'<Filter><And><BBOX><PropertyName>msGeometry</PropertyName>'
               f'<Box srsName="EPSG:4326"><coordinates>{s},{w} {n},{e}</coordinates></Box></BBOX>'
               f'<PropertyIsBetween><PropertyName>acq_at</PropertyName>'
               f'<LowerBoundary><Literal>{y}-{m:02d}-01 00:00:00</Literal></LowerBoundary>'
               f'<UpperBoundary><Literal>{y}-{m:02d}-{last:02d} 23:59:59</Literal></UpperBoundary>'
               f'</PropertyIsBetween></And></Filter>')
        dest = os.path.join(out, f"all_hs_{y}_{m:02d}.geojson"); tmp = dest + ".tmp"
        ok = curl(["-G", GWIS, "--data-urlencode", "service=WFS", "--data-urlencode", "version=1.1.0",
                   "--data-urlencode", "request=GetFeature", "--data-urlencode", "typename=ms:all.hs.query",
                   "--data-urlencode", "outputformat=geojson", "--data-urlencode", f"Filter={flt}"], tmp)
        try:
            feats = json.load(open(tmp))["features"] if ok else None
        except Exception:
            feats = None
        if feats is None:
            print("EFFIS hotspots", y, m, "فشل التنزيل")
        else:
            old = 0
            if os.path.exists(dest):
                try: old = len(json.load(open(dest))["features"])
                except Exception: old = 0
            if len(feats) >= old:      # لا نستبدل ملفاً محفوظاً بنسخة أصغر (نافذة الخدمة متحركة)
                os.replace(tmp, dest); print("EFFIS hotspots", y, f"{m:02d}", len(feats))
            else:
                print("EFFIS hotspots", y, f"{m:02d}", "أُبقي على النسخة المحفوظة", old, ">", len(feats))
        if os.path.exists(tmp): os.remove(tmp)
        m -= 1
        if m == 0: y, m = y - 1, 12


def fetch_effis_burnt():
    out = os.path.join(RAW, "effis"); os.makedirs(out, exist_ok=True)
    w, s, e, n = BBOX
    tmp = os.path.join(out, "burnt_areas_bbox.tmp")
    ok = curl([f"{EFFIS}?service=WFS&version=1.1.0&request=GetFeature&typename=ms:modis.ba.poly"
               f"&bbox={w},{s},{e},{n}&outputformat=geojson"], tmp)
    if not ok:
        print("EFFIS burnt areas: فشل التنزيل"); return
    d = json.load(open(tmp)); os.remove(tmp)
    keep = []
    for f in d["features"]:
        if f["properties"].get("COUNTRY") != "LB":
            continue
        g = f["geometry"]
        def rnd(c):
            return [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [rnd(x) for x in c]
        g["coordinates"] = rnd(g["coordinates"])
        keep.append(f)
    dest = os.path.join(out, "burnt_areas_lebanon.geojson")
    json.dump({"type": "FeatureCollection", "name": "EFFIS modis.ba.poly (COUNTRY=LB)",
               "downloaded": dt.date.today().isoformat(), "features": keep},
              open(dest, "w"), ensure_ascii=False, separators=(",", ":"))
    print("EFFIS burnt areas (Lebanon):", len(keep))


if __name__ == "__main__":
    if "--effis" not in sys.argv:
        fetch_firms()
    fetch_effis_hotspots()
    fetch_effis_burnt()
