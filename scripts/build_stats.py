#!/usr/bin/env python3
"""يحسب مؤشرات الحرائق داخل منطقة «الخط الأصفر» ويربطها بحوادث الفوسفور الأبيض الموثّقة.

المدخلات (كلها داخل المستودع):
  data/raw/firms/*.csv                       NASA FIRMS، ملفات لبنان السنوية
  data/raw/effis/hotspots/*.geojson          EFFIS/GWIS، نقاط الحرائق النشطة (آخر 12 شهراً)
  data/raw/effis/burnt_areas_lebanon.geojson EFFIS، مساحات الاحتراق المرسومة
  data/geo/*.geojson                         حدود المنطقة (تقريبية) والمحافظات
  _data/localities.yml, _data/wp_incidents.yml

المخرجات:
  _data/fire_stats.json     أرقام ورسوم جاهزة لصفحات الموقع
  assets/data/map.json      بيانات الخريطة التفاعلية
  data/*.csv                جداول قابلة للتنزيل والتدقيق

الاستخدام:  python3 scripts/build_stats.py
المتطلبات:  pip install shapely pyproj numpy pyyaml

اختيارات منهجية (مشروحة في صفحة الأدلة):
  - FIRMS: نستبعد المصادر الحرارية الثابتة والبحرية (type != 0) والنقاط المنخفضة الثقة.
  - السلسلة الطويلة 2012 إلى 2025 تعتمد حسّاساً واحداً (VIIRS على القمر S-NPP) لتبقى قابلة للمقارنة.
  - 2026: نقاط EFFIS فقط (مجموعة جزئية مفلترة من نقاط FIRMS)، فلا تُدمج مع سلسلة 2012 إلى 2025.
  - المنطقة: مضلّع خريطة 18 حزيران 2026 بعد إغلاقه على حدود لبنان الدقيقة (geoBoundaries).
"""
import csv, datetime as dt, glob, json, math, os, sys
from collections import Counter, defaultdict
from zoneinfo import ZoneInfo

import numpy as np
import pyproj
import shapely
import yaml
from shapely import affinity
from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
BEIRUT = ZoneInfo("Asia/Beirut")
UTC = dt.timezone.utc
KM_LAT = 110.9
KM_LON = 111.32 * math.cos(math.radians(33.25))
TO_UTM = pyproj.Transformer.from_crs(4326, 32636, always_xy=True).transform

MONTHS_AR = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول",
             "تشرين الأول", "تشرين الثاني", "كانون الأول"]
BASE_YEARS = [2020, 2021, 2022]                # خط الأساس المعتمد: السنوات الثلاث السابقة للحرب
LONG_BASE_YEARS = list(range(2012, 2023))      # خط أساس طويل (2012 إلى 2022)، للمقارنة فقط
BASE_LABEL = "2020 إلى 2022"
INTER_START, INTER_END = dt.date(2024, 11, 28), dt.date(2026, 3, 1)    # بين الحربين
WAR1_START, WAR1_END = dt.date(2023, 10, 8), dt.date(2024, 11, 27)
HRW_START, HRW_END = dt.date(2023, 10, 8), dt.date(2024, 6, 5)
RADIUS_KM = 3.0                               # نصف قطر المطابقة حول مركز البلدة


def area_km2(g):
    return shapely.transform(g, lambda c: np.column_stack(TO_UTM(c[:, 0], c[:, 1]))).area / 1e6


def close_to_border(poly, leb, max_lon=35.63, seal_km=0.15):
    """يُغلق المضلّع المرسوم على الحدود الدولية الدقيقة.

    المنطقة تمتد بالتعريف من الخط الأزرق شمالاً حتى «الخط الأصفر»، لكن حدود الخريطة المصدر مبسّطة،
    فتبقى شرائط ضيقة بين المضلّع والحدود. نضمّ هذه الشرائط (كل ما ينفصل عن بقية لبنان بعد طرح المضلّع)،
    ما عدا قطاع مزارع شبعا شرق خط الطول 35.63 حيث يختلف الخط الأزرق عن الحدود المرسومة في بيانات الحدود.
    """
    inside = poly.intersection(leb)
    rest = leb.difference(poly.buffer(seal_km / KM_LAT))
    parts = list(rest.geoms) if rest.geom_type == "MultiPolygon" else [rest]
    main = max(parts, key=lambda g: g.area)
    slivers = [g.buffer(seal_km / KM_LAT).intersection(leb) for g in parts
               if g is not main and g.representative_point().x < max_lon]
    out = unary_union([inside] + slivers)
    return out.buffer(0)


def dist_km(lon, lat, lon0, lat0):
    return np.hypot((lon - lon0) * KM_LON, (lat - lat0) * KM_LAT)


# ---------------------------------------------------------------- الهندسة
def load_geo():
    z = json.load(open(P("data/geo/zone_2026_06_18.geojson"), encoding="utf8"))
    june = shape(z["features"][0]["geometry"])
    pilots = [shape(f["geometry"]) for f in z["features"][1:]]
    april = shape(json.load(open(P("data/geo/yellow_line_2026_04_19.geojson"), encoding="utf8"))["features"][0]["geometry"])
    gb = lambda lvl: json.load(open(P(f"data/geo/lebanon_{lvl}_geoboundaries.geojson"), encoding="utf8"))["features"]
    leb = shape(gb("adm0")[0]["geometry"])
    gov = {f["properties"]["shapeName"]: shape(f["geometry"]) for f in gb("adm1")}
    south = unary_union([gov["Nabatîyé"], gov["Liban-Sud"]])
    dist = {f["properties"]["shapeName"]: shape(f["geometry"]) for f in gb("adm2")}
    return june, pilots, april, south, leb, dist


# ---------------------------------------------------------------- القراءة
def read_firms():
    """يعيد قاموساً: sensor -> مصفوفات (lon, lat, local datetime, frp)."""
    out = {}
    for sensor in ("viirs-snpp", "viirs-jpss1", "modis"):
        lon, lat, when, frp = [], [], [], []
        for f in sorted(glob.glob(P("data/raw/firms", f"{sensor}_*_Lebanon.csv"))):
            for r in csv.DictReader(open(f, encoding="utf8")):
                if r.get("type", "0") != "0":
                    continue
                c = r["confidence"]
                if sensor == "modis":
                    if int(c) < 30:
                        continue
                elif c == "l":
                    continue
                t = r["acq_time"].zfill(4)
                d = dt.datetime.strptime(r["acq_date"] + t, "%Y-%m-%d%H%M").replace(tzinfo=UTC).astimezone(BEIRUT)
                lon.append(float(r["longitude"])); lat.append(float(r["latitude"])); when.append(d)
                frp.append(float(r["frp"] or 0))
        out[sensor] = dict(lon=np.array(lon), lat=np.array(lat), when=np.array(when, dtype=object), frp=np.array(frp),
                           date=np.array([w.date() for w in when], dtype=object),
                           year=np.array([w.year for w in when]), month=np.array([w.month for w in when]))
    return out


def read_effis_hotspots():
    rows = []
    for f in sorted(glob.glob(P("data/raw/effis/hotspots", "all_hs_*.geojson"))):
        for ft in json.load(open(f, encoding="utf8"))["features"]:
            p = ft["properties"]
            d = dt.datetime.strptime(p["acq_at"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC).astimezone(BEIRUT)
            rows.append(dict(lon=float(p["lon"]), lat=float(p["lat"]), when=d, sat=p["satellite"], gid=p["gid_0"],
                             adm1=p.get("name_1") or "", adm2=p.get("name_2") or "", frp=float(p["frp"] or 0)))
    seen, uniq = set(), []
    for r in rows:
        k = (r["lon"], r["lat"], r["when"], r["sat"])
        if k not in seen:
            seen.add(k); uniq.append(r)
    return uniq


def read_burnt():
    out = []
    for ft in json.load(open(P("data/raw/effis/burnt_areas_lebanon.geojson"), encoding="utf8"))["features"]:
        p = ft["properties"]
        g = shapely.make_valid(shape(ft["geometry"]))
        if g.is_empty:
            continue
        lc = {k: float(p.get(k) or 0) for k in ("BROADLEA", "CONIFER", "MIXED", "SCLEROPH", "TRANSIT", "OTHERNATLC",
                                                "AGRIAREAS", "ARTIFSURF", "OTHERLC")}
        out.append(dict(id=p["id"], date=dt.date.fromisoformat(p["FIREDATE"][:10]), ha=float(p["AREA_HA"]), geom=g,
                        place=p.get("PROVINCE") or "", lc=lc))
    return out


# ---------------------------------------------------------------- التحليل
def main():
    june, pilots, april, south, leb, dist = load_geo()
    leb_tol = leb.buffer(0.3 / KM_LAT)       # هامش 300 م: دقة تحديد موقع النقطة الحرارية (بكسل 375 م)
    clip = lambda g: close_to_border(g, leb_tol)
    zone = clip(june)                        # المنطقة المعتمدة: الأراضي اللبنانية الواقعة جنوب الخط
    zones = {
        "primary": zone,
        "digitised": june.intersection(leb_tol),
        "plus1km": zone.buffer(1 / KM_LAT).intersection(leb_tol),                       # إزاحة الحدّ الشمالي 1 كلم شمالاً
        "minus1km": zone.difference(leb_tol.difference(zone).buffer(1 / KM_LAT)),      # إزاحته 1 كلم جنوباً
        "april19": clip(april),
    }
    Z = {"area_km2_digitised": round(area_km2(june.intersection(leb))), "area_km2_april19": round(area_km2(clip(april).intersection(leb))),
         "area_km2_pilots": round(sum(area_km2(p) for p in pilots), 1)}

    def in_geom(g, lon, lat):
        return shapely.contains_xy(g, lon, lat)
    south_tol = unary_union([south, south.buffer(0.3 / KM_LAT).difference(leb)])   # الجنوب مع هامش الحدود الدولية فقط

    def region(lon, lat, zgeom=zone):
        """0 = داخل المنطقة، 1 = باقي محافظتي الجنوب والنبطية، 2 = باقي لبنان."""
        inz = in_geom(zgeom, lon, lat)
        ins = in_geom(south_tol, lon, lat)
        return np.where(inz, 0, np.where(ins, 1, 2))

    firms = read_firms()
    dropped = {}
    for name, s in firms.items():
        keep = in_geom(leb_tol, s["lon"], s["lat"])     # نستبعد النقاط الواقعة خارج حدود لبنان الدقيقة
        dropped[name] = int((~keep).sum())
        for k in list(s.keys()):
            s[k] = s[k][keep]
        s["reg"] = region(s["lon"], s["lat"])
        s["dist"] = np.full(len(s["lon"]), "", dtype=object)
        for dn, dg in dist.items():
            s["dist"][in_geom(dg, s["lon"], s["lat"])] = dn
    sn = firms["viirs-snpp"]

    # --- 1) السلسلة السنوية 2012 إلى 2025 (VIIRS S-NPP)
    years = list(range(2012, 2026))
    annual = {y: [int(((sn["year"] == y) & (sn["reg"] == k)).sum()) for k in (0, 1, 2)] for y in years}
    base_zone = float(np.mean([annual[y][0] for y in BASE_YEARS]))
    base_sd = float(np.std([annual[y][0] for y in BASE_YEARS], ddof=1))
    base_max = max(annual[y][0] for y in BASE_YEARS)
    base_share = sum(annual[y][0] for y in BASE_YEARS) / max(1, sum(sum(annual[y]) for y in BASE_YEARS))
    long_base_zone = float(np.mean([annual[y][0] for y in LONG_BASE_YEARS]))
    long_base_max = max(annual[y][0] for y in LONG_BASE_YEARS)

    def base_window(start, end, mask, years=BASE_YEARS):
        """عدد النقاط في الأيام التقويمية نفسها من كل سنة أساس (اليوم الذي يتكرر في النافذة يُحتسب بعدد تكراره)."""
        days = Counter()
        d = start
        while d <= end:
            days[(d.month, d.day)] += 1
            d += dt.timedelta(days=1)
        vals = []
        for by in years:
            sel = mask & (sn["year"] == by)
            vals.append(int(sum(days.get((x.month, x.day), 0) for x in sn["date"][sel])))
        return vals

    # --- 2) الأشهر: تشرين الأول 2023 إلى تشرين الثاني 2024 مقابل متوسط الشهر نفسه في سنوات الأساس
    war_months = [(2023, 10), (2023, 11), (2023, 12)] + [(2024, m) for m in range(1, 12)]
    def mcount(y, m):
        return int(((sn["year"] == y) & (sn["month"] == m) & (sn["reg"] == 0)).sum())
    month_rows = []
    for y, m in war_months:
        b = float(np.mean([mcount(by, m) for by in BASE_YEARS]))
        month_rows.append(dict(year=y, month=m, zone=mcount(y, m), baseline=round(b, 1)))

    in_war = np.array([WAR1_START <= d <= WAR1_END for d in sn["date"]])
    war1_zone = int((in_war & (sn["reg"] == 0)).sum())
    war1_leb = int(in_war.sum())
    def window_count(start, end, mask_fn):
        return int(np.sum([(start <= d <= end) for d in sn["date"]] & mask_fn))
    war1_base = float(np.mean(base_window(WAR1_START, WAR1_END, sn["reg"] == 0)))
    war1_base_long = float(np.mean(base_window(WAR1_START, WAR1_END, sn["reg"] == 0, LONG_BASE_YEARS)))

    # --- 2ب) المرحلة الأولى حتى 12 أيلول 2024 (تاريخ آخر حصيلة للمجلس الوطني للبحوث العلمية نقلتها الإسكوا)
    P1_START, P1_END = WAR1_START, dt.date(2024, 9, 12)
    p1 = np.array([P1_START <= d <= P1_END for d in sn["date"]])
    p1_zone = int((p1 & (sn["reg"] == 0)).sum())
    p1_base = float(np.mean(base_window(P1_START, P1_END, sn["reg"] == 0)))
    oct23 = np.array([dt.date(2023, 10, 8) <= d <= dt.date(2023, 11, 30) for d in sn["date"]])
    oct23_zone = int((oct23 & (sn["reg"] == 0)).sum())
    oct23_base = float(np.mean([window_count(dt.date(by, 10, 8), dt.date(by, 11, 30), sn["reg"] == 0) for by in BASE_YEARS]))
    oct23_base_max = max(window_count(dt.date(by, 10, 8), dt.date(by, 11, 30), sn["reg"] == 0) for by in BASE_YEARS)
    oct23_days = Counter(d.isoformat() for d, r in zip(sn["date"][oct23], sn["reg"][oct23]) if r == 0)

    # --- 3) مساحات الاحتراق (EFFIS)
    burnt = read_burnt()
    for b in burnt:
        g = b["geom"]
        b["frac"] = {k: (g.intersection(zg).area / g.area if g.area else 0.0) for k, zg in zones.items()}
        c = g.representative_point()
        b["south"] = bool(south_tol.contains(c))
        b["pt"] = (c.x, c.y)
        b["dist"] = next((dn for dn, dg in dist.items() if dg.contains(c)), "")
    # الأقضية: حصيلة «ضربات الفوسفور» بحسب المجلس الوطني للبحوث العلمية حتى 12 أيلول 2024 (الإسكوا، 2024)
    CNRS_HITS = {"Marjaayoun": ("مرجعيون", 169), "Sour": ("صور", 54), "Bent Jbail": ("بنت جبيل", 45),
                 "Hasbaya": ("حاصبيا", 19), "Nabatiye": ("النبطية", 3)}
    def base_dist(dn):
        return float(np.mean(base_window(P1_START, P1_END, sn["dist"] == dn)))
    dist_rows = []
    for dn, (ar, hits) in CNRS_HITS.items():
        dist_rows.append(dict(district=ar, wp_hits=hits, hotspots=int((p1 & (sn["dist"] == dn)).sum()),
                              hotspots_base=round(base_dist(dn), 1),
                              burnt_ha=round(sum(b["ha"] for b in burnt if b["dist"] == dn and P1_START <= b["date"] <= P1_END))))
    p1_ba_zone = sum(b["ha"] * b["frac"]["primary"] for b in burnt if P1_START <= b["date"] <= P1_END)
    p1_ba_south = sum(b["ha"] for b in burnt if b["south"] and P1_START <= b["date"] <= P1_END)
    oct23_ba = [b for b in burnt if dt.date(2023, 10, 8) <= b["date"] <= dt.date(2023, 11, 30) and b["frac"]["primary"] > 0]
    oct23_ba_zone = sum(b["ha"] * b["frac"]["primary"] for b in oct23_ba)
    oct23_places = Counter()
    for b in oct23_ba: oct23_places[b["place"]] += b["ha"] * b["frac"]["primary"]
    union_zone = unary_union([b["geom"].buffer(0) for b in burnt if b["date"] >= WAR1_START]).intersection(zone)
    union_zone_ha = area_km2(union_zone) * 100
    geom_sum_ha = sum(area_km2(b["geom"].intersection(zone)) * 100 for b in burnt if b["date"] >= WAR1_START)

    ba_years = list(range(2019, 2027))
    ba = {}
    for y in ba_years:
        rows = [b for b in burnt if b["date"].year == y]
        zha = sum(b["ha"] * b["frac"]["primary"] for b in rows)
        sha = sum(b["ha"] * (1 - b["frac"]["primary"]) for b in rows if b["south"])
        tot = sum(b["ha"] for b in rows)
        ba[y] = dict(fires=len(rows), total=tot, zone=zha, south_rest=sha, rest=tot - zha - sha,
                     fires_zone=sum(1 for b in rows if b["frac"]["primary"] >= 0.5))
    ba_last = max(b["date"] for b in burnt)
    ba_base = float(np.mean([ba[y]["zone"] for y in BASE_YEARS]))
    ba_base_total = float(np.mean([ba[y]["total"] for y in BASE_YEARS]))
    ba_base_share = sum(ba[y]["zone"] for y in BASE_YEARS) / max(1, sum(ba[y]["total"] for y in BASE_YEARS))
    ba_base_max = max(ba[y]["zone"] for y in BASE_YEARS)

    def ba_base_window(start, end):
        """المساحة المحترقة داخل المنطقة في الأيام التقويمية نفسها من كل سنة أساس."""
        days = Counter()
        d = start
        while d <= end:
            days[(d.month, d.day)] += 1
            d += dt.timedelta(days=1)
        return [sum(b["ha"] * b["frac"]["primary"] * days.get((b["date"].month, b["date"].day), 0)
                    for b in burnt if b["date"].year == by) for by in BASE_YEARS]

    # --- 3ب) بين الحربين: من 28 تشرين الثاني 2024 إلى 1 آذار 2026
    inter_rows = [b for b in burnt if INTER_START <= b["date"] <= INTER_END]
    inter_ba_zone = sum(b["ha"] * b["frac"]["primary"] for b in inter_rows)
    inter_ba_total = sum(b["ha"] for b in inter_rows)
    inter_ba_base = float(np.mean(ba_base_window(INTER_START, INTER_END)))
    sn_last = max(sn["date"])
    inter_hs_end = min(INTER_END, sn_last)
    inter_m = np.array([INTER_START <= d <= inter_hs_end for d in sn["date"]])
    inter_hs_zone = int((inter_m & (sn["reg"] == 0)).sum())
    inter_hs_leb = int(inter_m.sum())
    inter_hs_base = float(np.mean(base_window(INTER_START, inter_hs_end, sn["reg"] == 0)))
    ba26 = [b for b in burnt if b["date"].year == 2026]
    ba26_month = {m: dict(zone=sum(b["ha"] * b["frac"]["primary"] for b in ba26 if b["date"].month == m),
                          total=sum(b["ha"] for b in ba26 if b["date"].month == m)) for m in range(1, 13)}
    # فترات 2026
    def phase_of(d):
        if d < dt.date(2026, 3, 2): return "pre"
        if d < dt.date(2026, 4, 17): return "war"
        if d < dt.date(2026, 6, 19): return "truce1"
        return "after"
    ba26_phase = defaultdict(lambda: dict(zone=0.0, total=0.0, fires=0))
    for b in ba26:
        ph = ba26_phase[phase_of(b["date"])]
        ph["zone"] += b["ha"] * b["frac"]["primary"]; ph["total"] += b["ha"]; ph["fires"] += 1

    LC = [("OTHERNATLC", "أراضٍ طبيعية أخرى (أعشاب وأحراج منخفضة)"), ("AGRIAREAS", "أراضٍ زراعية"),
          ("BROADLEA", "غابات عريضة الأوراق"), ("CONIFER", "غابات صنوبرية"), ("MIXED", "غابات مختلطة"),
          ("SCLEROPH", "نباتات متصلبة الأوراق"), ("TRANSIT", "أحراج انتقالية"), ("ARTIFSURF", "مناطق مبنية"),
          ("OTHERLC", "غير ذلك")]
    def landcover(rows):
        out = []
        for k, name in LC:
            ha = sum(b["ha"] * b["frac"]["primary"] * b["lc"][k] / 100 for b in rows)
            out.append(dict(key=k, name=name, ha=round(ha)))
        tot = sum(o["ha"] for o in out) or 1
        for o in out:
            o["pct"] = round(100 * o["ha"] / tot, 1)
        return [o for o in out if o["ha"] > 0]
    lc26 = landcover(ba26)
    lc24 = landcover([b for b in burnt if b["date"].year == 2024])
    lc_war1 = landcover([b for b in burnt if WAR1_START <= b["date"] <= WAR1_END])
    war1_ba_zone = sum(b["ha"] * b["frac"]["primary"] for b in burnt if WAR1_START <= b["date"] <= WAR1_END)
    war1_ba_total = sum(b["ha"] for b in burnt if WAR1_START <= b["date"] <= WAR1_END)

    def villages(rows, n=12):
        acc = defaultdict(lambda: [0.0, 0])
        for b in rows:
            if b["frac"]["primary"] <= 0: continue
            acc[b["place"] or "غير محدد"][0] += b["ha"] * b["frac"]["primary"]; acc[b["place"] or "غير محدد"][1] += 1
        top = sorted(acc.items(), key=lambda kv: -kv[1][0])[:n]
        return [dict(place=k, ha=round(v[0]), fires=v[1]) for k, v in top]

    # --- 4) نقاط 2026 (EFFIS)
    hs = [h for h in read_effis_hotspots() if h["gid"] == "LBN"]
    hlon = np.array([h["lon"] for h in hs]); hlat = np.array([h["lat"] for h in hs])
    hreg = np.where(in_geom(zone, hlon, hlat), 0,
                    np.where(np.array([h["adm1"] in ("Nabatiyeh", "South") for h in hs]), 1, 2))
    for h, r in zip(hs, hreg):
        h["reg"] = int(r); h["date"] = h["when"].date()
    hs_first, hs_last = min(h["date"] for h in hs), max(h["date"] for h in hs)
    viirs = [h for h in hs if "VIIRS" in h["sat"]]
    ym_list = []
    y, m = hs_first.year, hs_first.month
    while (y, m) <= (hs_last.year, hs_last.month):
        ym_list.append((y, m)); m += 1
        if m == 13: y, m = y + 1, 1
    hs_month = [dict(year=y, month=m, zone=sum(1 for h in viirs if (h["date"].year, h["date"].month) == (y, m) and h["reg"] == 0),
                     south_rest=sum(1 for h in viirs if (h["date"].year, h["date"].month) == (y, m) and h["reg"] == 1),
                     rest=sum(1 for h in viirs if (h["date"].year, h["date"].month) == (y, m) and h["reg"] == 2))
                for y, m in ym_list]
    v26 = [h for h in viirs if h["date"].year == 2026]
    hs_phase = defaultdict(lambda: [0, 0, 0])
    for h in v26:
        hs_phase[phase_of(h["date"])][h["reg"]] += 1
    hs_sat = Counter(h["sat"] for h in hs if h["date"].year == 2026)
    hs_district = Counter(h["adm2"] for h in v26 if h["reg"] == 0)

    # --- 5) الحساسية لحدود المنطقة
    sens = []
    for key, label in (("primary", "المعتمدة: خريطة 18 حزيران 2026 بعد إغلاقها على الحدود الدولية"),
                       ("digitised", "المضلّع كما رُسم من الخريطة، بلا تعديل"),
                       ("plus1km", "توسيع الحدّ الشمالي 1 كلم"), ("minus1km", "تقليص الحدّ الشمالي 1 كلم"),
                       ("april19", "خريطة 19 نيسان 2026 (الخط الأصفر كما أُعلن أولاً)")):
        zg = zones[key]
        r = region(sn["lon"], sn["lat"], zg)
        f24 = int(((sn["year"] == 2024) & (r == 0)).sum())
        fb = float(np.mean([int(((sn["year"] == yy) & (r == 0)).sum()) for yy in BASE_YEARS]))
        b26 = sum(b["ha"] * b["frac"][key] for b in ba26)
        b24 = sum(b["ha"] * b["frac"][key] for b in burnt if b["date"].year == 2024)
        h26 = int(in_geom(zg, np.array([h["lon"] for h in v26]), np.array([h["lat"] for h in v26])).sum())
        sens.append(dict(key=key, label=label, area_km2=round(area_km2(zg.intersection(leb))), snpp_2024=f24, snpp_base=round(fb, 1),
                         ratio_2024=round(f24 / fb, 1) if fb else None, ba_2024=round(b24), ba_2026=round(b26),
                         ba_2026_share=round(100 * b26 / max(1, ba[2026]["total"]), 1),
                         hs_2026=h26, hs_2026_share=round(100 * h26 / max(1, len(v26)), 1)))
    Z["area_km2_primary"] = round(area_km2(zone.intersection(leb)))
    Z["pct_of_lebanon"] = round(100 * area_km2(zone.intersection(leb)) / area_km2(leb), 1)
    Z["lebanon_km2"] = round(area_km2(leb))

    # --- 6) البلديات الـ17 (هيومن رايتس ووتش)
    locs = yaml.safe_load(open(P("_data/localities.yml"), encoding="utf8"))
    L = {l["id"]: l for l in locs}
    hrw = [l for l in locs if l.get("hrw17")]
    def near_mask(src, l, r=RADIUS_KM):
        return dist_km(src["lon"], src["lat"], l["lon"], l["lat"]) <= r
    def in_window(src, s0, e0):
        return np.array([s0 <= d <= e0 for d in src["date"]])
    war_mask = in_window(sn, HRW_START, HRW_END)
    hrw_rows, any_near = [], np.zeros(len(sn["lon"]), bool)
    for l in hrw:
        nm = near_mask(sn, l)
        any_near |= nm
        w = int((nm & war_mask).sum())
        bvals = base_window(HRW_START, HRW_END, nm)
        hrw_rows.append(dict(id=l["id"], name=l["name"], district=l["district"], airburst=bool(l.get("airburst")),
                             war=w, base_mean=round(float(np.mean(bvals)), 1), base_max=max(bvals)))
    hrw_total_war = int((any_near & war_mask).sum())
    hrw_total_base = base_window(HRW_START, HRW_END, any_near)
    # مقارنة: باقي الشريط داخل المنطقة خارج دوائر الـ17
    zone_rest = (sn["reg"] == 0) & ~any_near
    rest_war = int((zone_rest & war_mask).sum())
    rest_base = float(np.mean(base_window(HRW_START, HRW_END, zone_rest)))
    circ_area = area_km2(unary_union([affinity.scale(shapely.Point(l["lon"], l["lat"]).buffer(1, 48),
                                                     RADIUS_KM / KM_LON, RADIUS_KM / KM_LAT) for l in hrw]))

    # --- 7) مطابقة الحوادث المؤرَّخة مع الحرائق
    incidents = yaml.safe_load(open(P("_data/wp_incidents.yml"), encoding="utf8"))
    vi_lon = np.concatenate([firms["viirs-snpp"]["lon"], firms["viirs-jpss1"]["lon"]])
    vi_lat = np.concatenate([firms["viirs-snpp"]["lat"], firms["viirs-jpss1"]["lat"]])
    vi_date = np.concatenate([firms["viirs-snpp"]["date"], firms["viirs-jpss1"]["date"]])
    vi_when = np.concatenate([firms["viirs-snpp"]["when"], firms["viirs-jpss1"]["when"]])
    e_lon = np.array([h["lon"] for h in viirs]); e_lat = np.array([h["lat"] for h in viirs])
    e_date = np.array([h["date"] for h in viirs], dtype=object); e_when = np.array([h["when"] for h in viirs], dtype=object)
    sn_doy = np.array([d.timetuple().tm_yday for d in sn["date"]])
    inc_rows = []
    for inc in incidents:
        l = L[inc["loc"]]; d = inc["date"]
        pad = 1 if inc.get("date_approx") else 0
        d0, d1 = d - dt.timedelta(days=pad), d + dt.timedelta(days=2 + pad)
        use_effis = d >= hs_first
        lon, lat, dates, whens = (e_lon, e_lat, e_date, e_when) if use_effis else (vi_lon, vi_lat, vi_date, vi_when)
        dk = dist_km(lon, lat, l["lon"], l["lat"])
        m = (dk <= RADIUS_KM) & np.array([d0 <= x <= d1 for x in dates])
        n = int(m.sum())
        first = min(whens[m]) if n else None
        near_ba = [b for b in burnt if (d - dt.timedelta(days=1 + pad)) <= b["date"] <= (d + dt.timedelta(days=5 + pad))
                   and dist_km(np.array([b["geom"].representative_point().x]), np.array([b["geom"].representative_point().y]),
                               l["lon"], l["lat"])[0] <= RADIUS_KM + 1]
        # المعدل الأساسي: نسبة النوافذ المماثلة (المدة نفسها، ±15 يوماً من اليوم نفسه) في 2012 إلى 2022 التي سُجّلت فيها نقطة S-NPP واحدة على الأقل
        # (نُبقي هنا السلسلة الطويلة لأن ثلاث سنوات لا تكفي لتقدير احتمال حدث نادر)
        nm = near_mask(sn, l)
        span = (d1 - d0).days
        hits = tot = 0
        for by in LONG_BASE_YEARS:
            for off in range(-15, 16):
                try:
                    s0 = dt.date(by, d.month, d.day) + dt.timedelta(days=off)
                except ValueError:
                    s0 = dt.date(by, d.month, 28) + dt.timedelta(days=off)
                e0 = s0 + dt.timedelta(days=span)
                tot += 1
                if np.any(nm & np.array([s0 <= x <= e0 for x in sn["date"]])):
                    hits += 1
        loose = (dk <= 5.0) & np.array([d <= x <= d + dt.timedelta(days=14) for x in dates])
        inc_rows.append(dict(loose_14d_5km=int(loose.sum()), id=inc["id"], date=d.isoformat(), date_approx=bool(inc.get("date_approx")), loc=inc["loc"],
                             place=l["name"], district=l["district"], level=inc["level"], verify=inc["verify"],
                             source=inc["source"], what=inc["what"], dataset="EFFIS" if use_effis else "FIRMS",
                             detections=n, nearest_km=round(float(dk[m].min()), 1) if n else None,
                             first_detection=first.strftime("%Y-%m-%d %H:%M") if first else None,
                             burnt_polygons=len(near_ba), burnt_ha=round(sum(b["ha"] for b in near_ba)),
                             base_rate=round(100 * hits / tot, 1)))
    ver = [r for r in inc_rows if r["level"] == "verified"]
    match = dict(verified=len(ver), verified_hit=sum(1 for r in ver if r["detections"] or r["burnt_polygons"]),
                 verified_hit_hotspot=sum(1 for r in ver if r["detections"]),
                 reported=len(inc_rows) - len(ver),
                 reported_hit=sum(1 for r in inc_rows if r["level"] != "verified" and (r["detections"] or r["burnt_polygons"])),
                 mean_base_rate_verified=round(float(np.mean([r["base_rate"] for r in ver])), 1),
                 mean_base_rate_all=round(float(np.mean([r["base_rate"] for r in inc_rows])), 1))

    # ------------------------------------------------------------ المخرجات
    def chart_annual():
        return dict(title="نقاط الحرائق النشطة سنوياً داخل منطقة الخط الأصفر، 2012 إلى 2025",
                    categories=[str(y) for y in years],
                    series=[dict(name="نقاط حرائق نشطة", color="1", values=[annual[y][0] for y in years])],
                    highlight=[years.index(2023), years.index(2024)], highlightName="سنتا الحرب الأولى (2023 و2024)",
                    restName="باقي السنوات", ref=dict(value=round(base_zone), label="متوسط " + BASE_LABEL),
                    unit="نقطة حرارية (VIIRS S-NPP)", catLabel="السنة", valueName="نقاط الحرائق")
    def chart_months():
        cats = [f"{MONTHS_AR[r['month'] - 1]} {r['year']}" for r in month_rows]
        short = [f"{r['month']}/{str(r['year'])[2:]}" for r in month_rows]
        return dict(title="نقاط الحرائق شهرياً داخل المنطقة خلال الحرب الأولى مقابل متوسط الشهر نفسه في " + BASE_LABEL,
                    categories=cats, tickLabels=short,
                    series=[dict(name="متوسط الشهر نفسه " + BASE_LABEL, color="muted", values=[r["baseline"] for r in month_rows]),
                            dict(name="الزيادة فوق المتوسط", color="1",
                                 values=[max(0, round(r["zone"] - r["baseline"], 1)) for r in month_rows])],
                    unit="نقطة حرارية (VIIRS S-NPP)", catLabel="الشهر")
    def chart_ba():
        return dict(title="المساحة المحترقة سنوياً في لبنان بحسب EFFIS، 2019 إلى 2026",
                    categories=[str(y) for y in ba_years],
                    series=[dict(name="داخل منطقة الخط الأصفر", color="1", values=[round(ba[y]["zone"]) for y in ba_years]),
                            dict(name="باقي لبنان", color="2", values=[round(ba[y]["total"] - ba[y]["zone"]) for y in ba_years])],
                    unit="هكتار", catLabel="السنة")
    def chart_hs26():
        cats = [f"{MONTHS_AR[r['month'] - 1]} {r['year']}" for r in hs_month]
        short = [f"{r['month']}/{str(r['year'])[2:]}" for r in hs_month]
        idx = {(r["year"], r["month"]): i for i, r in enumerate(hs_month)}
        ev = []
        if (2026, 3) in idx: ev.append(dict(at=idx[(2026, 3)], label="2 آذار: اندلاع الحرب"))
        if (2026, 4) in idx: ev.append(dict(at=idx[(2026, 4)], label="19 نيسان: خريطة الخط الأصفر"))
        if (2026, 6) in idx: ev.append(dict(at=idx[(2026, 6)], label="19 حزيران: وقف إطلاق النار"))
        return dict(title="نقاط الحرائق النشطة شهرياً في لبنان بحسب EFFIS، داخل المنطقة وخارجها",
                    categories=cats, tickLabels=short, events=ev,
                    series=[dict(name="داخل منطقة الخط الأصفر", color="1", values=[r["zone"] for r in hs_month]),
                            dict(name="باقي لبنان", color="2", values=[r["south_rest"] + r["rest"] for r in hs_month])],
                    unit="نقطة حرارية (VIIRS، ثلاثة أقمار)", catLabel="الشهر")
    def chart_ba26():
        ms = [m for m in range(1, 13) if m <= ba_last.month]
        return dict(title="المساحة المحترقة شهرياً في لبنان عام 2026 بحسب EFFIS",
                    categories=[MONTHS_AR[m - 1] for m in ms], tickLabels=[str(m) for m in ms],
                    series=[dict(name="داخل منطقة الخط الأصفر", color="1", values=[round(ba26_month[m]["zone"]) for m in ms]),
                            dict(name="باقي لبنان", color="2", values=[round(ba26_month[m]["total"] - ba26_month[m]["zone"]) for m in ms])],
                    unit="هكتار", catLabel="الشهر (2026)")

    y24, y23, y25 = annual[2024], annual[2023], annual[2025]
    kpi = dict(
        base_label=BASE_LABEL,
        base_zone=round(base_zone, 1), base_sd=round(base_sd), base_max=base_max, base_share=round(100 * base_share, 1),
        long_base_zone=round(long_base_zone, 1), long_base_max=long_base_max,
        ratio_2024_long=round(y24[0] / long_base_zone, 1),
        zone_2023=y23[0], zone_2024=y24[0], zone_2025=y25[0],
        ratio_2024=round(y24[0] / base_zone, 1), ratio_2023=round(y23[0] / base_zone, 1),
        ratio_2025=round(y25[0] / base_zone, 1), share_2025=round(100 * y25[0] / max(1, sum(y25)), 1),
        share_2024=round(100 * y24[0] / sum(y24), 1), share_2023=round(100 * y23[0] / sum(y23), 1),
        leb_2024=sum(y24), south_2024=y24[0] + y24[1],
        war1_zone=war1_zone, war1_leb=war1_leb, war1_base=round(war1_base, 1), war1_ratio=round(war1_zone / war1_base, 1),
        war1_ratio_long=round(war1_zone / war1_base_long, 1),
        war1_share=round(100 * war1_zone / max(1, war1_leb), 1),
        war1_ba_zone=round(war1_ba_zone), war1_ba_total=round(war1_ba_total),
        ba_2024_zone=round(ba[2024]["zone"]), ba_2024_total=round(ba[2024]["total"]),
        ba_2024_share=round(100 * ba[2024]["zone"] / ba[2024]["total"], 1),
        ba_2026_zone=round(ba[2026]["zone"]), ba_2026_total=round(ba[2026]["total"]),
        ba_2026_share=round(100 * ba[2026]["zone"] / ba[2026]["total"], 1),
        ba_2026_south_share=round(100 * (ba[2026]["zone"] + ba[2026]["south_rest"]) / ba[2026]["total"], 1),
        ba_2026_fires=ba[2026]["fires"], ba_2026_fires_zone=ba[2026]["fires_zone"],
        ba_base_zone=round(ba_base), ba_base_total=round(ba_base_total), ba_base_share=round(100 * ba_base_share, 1),
        ba_base_max=round(ba_base_max),
        ba_2025_zone=round(ba[2025]["zone"]), ba_2025_share=round(100 * ba[2025]["zone"] / ba[2025]["total"], 1),
        ba_2025_ratio=round(ba[2025]["zone"] / ba_base, 1) if ba_base else None,
        ba_2023_zone=round(ba[2023]["zone"]), ba_2023_ratio=round(ba[2023]["zone"] / ba_base, 1) if ba_base else None,
        ba_normal_pct_of_2026=round(100 * ba_base / ba[2026]["zone"], 1),
        inter_ba_zone=round(inter_ba_zone), inter_ba_total=round(inter_ba_total), inter_ba_base=round(inter_ba_base),
        inter_ba_ratio=round(inter_ba_zone / inter_ba_base, 1) if inter_ba_base else None,
        inter_ba_share=round(100 * inter_ba_zone / max(1, inter_ba_total), 1),
        inter_hs_zone=inter_hs_zone, inter_hs_leb=inter_hs_leb, inter_hs_base=round(inter_hs_base, 1),
        inter_hs_ratio=round(inter_hs_zone / max(0.1, inter_hs_base), 1), inter_hs_end=inter_hs_end.isoformat(),
        ba_2026_ratio=round(ba[2026]["zone"] / ba_base, 1) if ba_base else None,
        ba_2024_ratio=round(ba[2024]["zone"] / ba_base, 1) if ba_base else None,
        ba_zone_pct_of_zone_2026=round(100 * ba[2026]["zone"] / (Z["area_km2_primary"] * 100), 1),
        ba_zone_pct_of_zone_2024=round(100 * ba[2024]["zone"] / (Z["area_km2_primary"] * 100), 1),
        ba_two_wars_zone=round(sum(ba[y]["zone"] for y in (2023, 2024, 2025, 2026))),
        ba_last=ba_last.isoformat(), hs_first=hs_first.isoformat(), hs_last=hs_last.isoformat(),
        hs_2026_viirs=len(v26), hs_2026_zone=sum(1 for h in v26 if h["reg"] == 0),
        hs_2026_zone_share=round(100 * sum(1 for h in v26 if h["reg"] == 0) / max(1, len(v26)), 1),
        hs_2026_south=sum(1 for h in v26 if h["reg"] in (0, 1)),
        hs_2026_south_share=round(100 * sum(1 for h in v26 if h["reg"] in (0, 1)) / max(1, len(v26)), 1),
        hrw_war=hrw_total_war, hrw_base=round(float(np.mean(hrw_total_base)), 1), hrw_base_max=max(hrw_total_base),
        hrw_ratio=round(hrw_total_war / max(0.1, float(np.mean(hrw_total_base))), 1),
        hrw_rest_war=rest_war, hrw_rest_base=round(rest_base, 1),
        hrw_rest_ratio=round(rest_war / max(0.1, rest_base), 1), hrw_circle_km2=round(circ_area),
        radius_km=RADIUS_KM,
        p1_zone=p1_zone, p1_base=round(p1_base, 1), p1_ratio=round(p1_zone / max(0.1, p1_base), 1),
        p1_ba_zone=round(p1_ba_zone), p1_ba_south=round(p1_ba_south),
        oct23_zone=oct23_zone, oct23_base=round(oct23_base, 1), oct23_base_max=oct23_base_max,
        oct23_ratio=round(oct23_zone / max(0.1, oct23_base), 1), oct23_ba_zone=round(oct23_ba_zone),
        ba_union_zone=round(union_zone_ha), ba_union_pct=round(100 * union_zone_ha / (Z["area_km2_primary"] * 100), 1),
        ba_geom_sum_zone=round(geom_sum_ha), firms_dropped_outside=dropped,
    )
    phases = [dict(key=k, label=lab, ba_zone=round(ba26_phase[k]["zone"]), ba_total=round(ba26_phase[k]["total"]),
                   ba_fires=ba26_phase[k]["fires"], hs_zone=hs_phase[k][0], hs_total=sum(hs_phase[k]))
              for k, lab in (("pre", "1 كانون الثاني إلى 1 آذار (قبل الحرب)"), ("war", "2 آذار إلى 16 نيسان (الحرب المفتوحة)"),
                             ("truce1", "17 نيسان إلى 18 حزيران (هدنة نيسان والتوغل شمال الليطاني)"),
                             ("after", "منذ 19 حزيران (بعد وقف إطلاق النار)"))]
    inc_year = defaultdict(lambda: [0, 0])
    for r in inc_rows:
        inc_year[int(r["date"][:4])][0 if r["level"] == "verified" else 1] += 1
    PHASE = {2020: "قبل الحرب", 2021: "قبل الحرب", 2022: "قبل الحرب", 2023: "الحرب الأولى (من 8 تشرين الأول)",
             2024: "الحرب الأولى (حتى 27 تشرين الثاني)", 2025: "بين الحربين", 2026: "الحرب الثانية وما بعدها"}
    periods = []
    for y in range(2020, 2027):
        periods.append(dict(year=y, phase=PHASE[y], prewar=y in BASE_YEARS,
                            hs_zone=annual[y][0] if y in annual else None,
                            hs_share=round(100 * annual[y][0] / max(1, sum(annual[y])), 1) if y in annual else None,
                            ba_zone=round(ba[y]["zone"]), ba_total=round(ba[y]["total"]),
                            ba_share=round(100 * ba[y]["zone"] / ba[y]["total"], 1) if ba[y]["total"] else 0,
                            inc_verified=inc_year[y][0], inc_reported=inc_year[y][1]))
    out = dict(
        generated=dt.date.today().isoformat(), zone=Z, kpi=kpi, match=match,
        charts=dict(annual_zone=chart_annual(), war1_months=chart_months(), ba_years=chart_ba(),
                    hs_2026=chart_hs26(), ba_2026=chart_ba26()),
        tables=dict(
            periods=periods,
            annual=[dict(year=y, zone=annual[y][0], south_rest=annual[y][1], rest=annual[y][2]) for y in years],
            war1_months=month_rows,
            ba_years=[dict(year=y, fires=ba[y]["fires"], total=round(ba[y]["total"]), zone=round(ba[y]["zone"]),
                           south_rest=round(ba[y]["south_rest"]), rest=round(ba[y]["rest"]),
                           zone_share=round(100 * ba[y]["zone"] / ba[y]["total"], 1) if ba[y]["total"] else 0) for y in ba_years],
            hs_2026_months=hs_month, phases_2026=phases,
            inter_places=villages(inter_rows, 8),
            inter_months=[dict(year=y, month=m, ha=round(sum(b["ha"] * b["frac"]["primary"] for b in inter_rows
                                                            if (b["date"].year, b["date"].month) == (y, m))),
                               fires=sum(1 for b in inter_rows if (b["date"].year, b["date"].month) == (y, m) and b["frac"]["primary"] > 0))
                          for y, m in sorted({(b["date"].year, b["date"].month) for b in inter_rows if b["frac"]["primary"] > 0})],
            landcover_2026=lc26, landcover_2024=lc24, landcover_war1=lc_war1,
            villages_2026=villages(ba26), villages_2024=villages([b for b in burnt if b["date"].year == 2024]),
            hs_2026_districts=[dict(district=k, n=v) for k, v in hs_district.most_common()],
            hs_2026_sats=[dict(sat=k, n=v) for k, v in hs_sat.most_common()],
            hrw17=hrw_rows, incidents=inc_rows, sensitivity=sens, districts=dist_rows,
            oct23_days=[dict(date=k, n=v) for k, v in sorted(oct23_days.items())],
            oct23_places=[dict(place=k, ha=round(v)) for k, v in oct23_places.most_common(8)]))
    os.makedirs(P("_data"), exist_ok=True)
    json.dump(out, open(P("_data/fire_stats.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)

    # ---- جداول CSV عامة
    def wcsv(name, rows, cols):
        with open(P("data", name), "w", newline="", encoding="utf8") as f:
            w = csv.writer(f); w.writerow(cols)
            for r in rows: w.writerow([r.get(c) for c in cols])
    wcsv("annual_hotspots_viirs_snpp_2012_2025.csv", out["tables"]["annual"], ["year", "zone", "south_rest", "rest"])
    wcsv("monthly_hotspots_zone_2023_2024.csv", month_rows, ["year", "month", "zone", "baseline"])
    wcsv("periods_2020_2026.csv", periods, ["year", "phase", "hs_zone", "hs_share", "ba_zone", "ba_total", "ba_share",
                                           "inc_verified", "inc_reported"])
    wcsv("burnt_area_effis_by_year.csv", out["tables"]["ba_years"], ["year", "fires", "total", "zone", "south_rest", "rest", "zone_share"])
    wcsv("hotspots_effis_monthly_2026.csv", hs_month, ["year", "month", "zone", "south_rest", "rest"])
    wcsv("hrw17_municipalities_fire_counts.csv", hrw_rows, ["id", "name", "district", "airburst", "war", "base_mean", "base_max"])
    wcsv("wp_incidents_fire_matching.csv", inc_rows, ["id", "date", "date_approx", "place", "district", "level", "verify", "source",
                                                      "dataset", "detections", "nearest_km", "first_detection", "burnt_polygons",
                                                      "burnt_ha", "base_rate", "loose_14d_5km"])
    wcsv("districts_wp_hits_vs_fires_to_2024_09_12.csv", dist_rows, ["district", "wp_hits", "hotspots", "hotspots_base", "burnt_ha"])
    wcsv("zone_sensitivity.csv", sens, ["key", "area_km2", "snpp_2024", "snpp_base", "ratio_2024", "ba_2024", "ba_2026",
                                        "ba_2026_share", "hs_2026", "hs_2026_share"])
    wcsv("burnt_area_2026_by_place.csv", out["tables"]["villages_2026"], ["place", "ha", "fires"])

    # ---- بيانات الخريطة
    def simp(g, tol=0.0004):
        g2 = g.simplify(tol, preserve_topology=True)
        return mapping(shapely.set_precision(g2, 0.0001)) if not g2.is_empty else None
    box = (35.05, 33.02, 35.95, 33.62)
    def inbox(x, y):
        return box[0] <= x <= box[2] and box[1] <= y <= box[3]
    mp = dict(
        zone=mapping(shapely.set_precision(june, 0.0001)), april=mapping(shapely.set_precision(april, 0.0001)),
        pilots=[mapping(shapely.set_precision(p, 0.0001)) for p in pilots],
        hs26=[[round(h["lon"], 4), round(h["lat"], 4), h["date"].isoformat(), h["reg"] == 0 and 1 or 0]
              for h in viirs if h["date"].year == 2026 and inbox(h["lon"], h["lat"])],
        hs_war1=[[round(float(x), 4), round(float(y), 4), d.isoformat()] for x, y, d, r in
                 zip(sn["lon"], sn["lat"], sn["date"], sn["reg"]) if WAR1_START <= d <= WAR1_END and inbox(x, y)],
        ba26=[dict(g=simp(b["geom"]), d=b["date"].isoformat(), ha=round(b["ha"]), p=b["place"]) for b in ba26
              if inbox(b["geom"].representative_point().x, b["geom"].representative_point().y) and simp(b["geom"])],
        ba_war1=[dict(g=simp(b["geom"]), d=b["date"].isoformat(), ha=round(b["ha"]), p=b["place"]) for b in burnt
                 if WAR1_START <= b["date"] <= WAR1_END and inbox(b["geom"].representative_point().x, b["geom"].representative_point().y)
                 and simp(b["geom"])],
        incidents=[dict(id=r["id"], lon=L[r["loc"]]["lon"], lat=L[r["loc"]]["lat"], place=r["place"], date=r["date"],
                        approx=r["date_approx"], level=r["level"], what=r["what"], n=r["detections"], ha=r["burnt_ha"])
                   for r in inc_rows],
        hrw17=[dict(lon=l["lon"], lat=l["lat"], name=l["name"], airburst=bool(l.get("airburst"))) for l in hrw],
        meta=dict(ba_last=ba_last.isoformat(), hs_last=hs_last.isoformat(), generated=dt.date.today().isoformat()))
    os.makedirs(P("assets/data"), exist_ok=True)
    json.dump(mp, open(P("assets/data/map.json"), "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))

    # ---- ملخص على الشاشة
    print("ZONE", Z)
    print("KPI", json.dumps(kpi, ensure_ascii=False))
    print("MATCH", match)
    print("DIST", dist_rows)
    print("OCT23", out["tables"]["oct23_days"], out["tables"]["oct23_places"])
    for r in periods: print("PERIOD", r)
    print("INTER", out["tables"]["inter_places"], out["tables"]["inter_months"])
    print("LOOSE", [(r["id"], r["loose_14d_5km"]) for r in inc_rows])
    for r in sens: print("SENS", r["key"], r["area_km2"], r["snpp_2024"], r["snpp_base"], r["ratio_2024"], r["ba_2024"], r["ba_2026"], r["ba_2026_share"], r["hs_2026"], r["hs_2026_share"])
    print("map.json KB", os.path.getsize(P("assets/data/map.json")) // 1024)


if __name__ == "__main__":
    main()
