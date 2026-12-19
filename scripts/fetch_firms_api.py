#!/usr/bin/env python3
"""ينزّل نقاط الحرائق من واجهة NASA FIRMS مباشرة (area API) لصندوق جغرافي يحيط بلبنان.

لماذا: الملف السنوي الجاهز لكل بلد يُنشر بعد انتهاء السنة، والواجهة تعطي السنة الجارية من المصدر نفسه.
لا يُستخدم هنا أي وسيط (لا GWIS ولا EFFIS): كل الطلبات إلى firms.modaps.eosdis.nasa.gov.

المفتاح (MAP_KEY) مجاني ويُطلب من https://firms.modaps.eosdis.nasa.gov/api/area
يُقرأ من متغيّر البيئة FIRMS_MAP_KEY فقط. لا يُطبع، ولا يُكتب في أي ملف، ولا يُقبل كخيار في سطر الأوامر.

التشغيل:
    FIRMS_MAP_KEY=... python3 scripts/fetch_firms_api.py --start 2026-01-01 --out firms-out

ما يفعله:
  1. يسأل الواجهة عن التواريخ المتاحة لكل مستشعر بالمعالجة النهائية (SP) وشبه الفورية (NRT).
  2. ينزّل الفترة المطلوبة على دفعات من 5 أيام (الحد الأقصى للطلب الواحد): SP حيث تتوفر، و NRT لما بعدها.
  3. يكتب ملف CSV لكل مستشعر ولكل سنة، بأعمدة أرشيف FIRMS نفسها، مع عمود processing (SP أو NRT).
     صفوف NRT ينقصها عمود type في المصدر، فيبقى فارغاً فيها.
  4. يكتب firms-api_manifest.json: وقت التنزيل، الصندوق، الفترات، وعدد الصفوف. لا يحتوي المفتاح.

النقاط تغطي الصندوق كله (وفيه أجزاء من سوريا وفلسطين المحتلة): القصّ على حدود لبنان يجري لاحقاً في الحساب.
لا يحتاج إلا إلى Python 3.8 وما فوق، بلا مكتبات إضافية.
"""
import argparse
import csv
import datetime as dt
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("FIRMS_API_BASE", "https://firms.modaps.eosdis.nasa.gov").rstrip("/")   # يتغيّر للاختبار فقط
BBOX = "35.0,33.0,36.7,34.8"          # غرب، جنوب، شرق، شمال: لبنان مع هامش
MAX_DAYS = 5                           # الحد الأقصى لـ DAY_RANGE في الواجهة
PAUSE = 0.4                            # ثوانٍ بين طلبين (الحد 5000 معاملة كل 10 دقائق)

# اسم الملف عندنا -> بادئة المصدر في الواجهة
SENSORS = {
    "viirs-snpp": "VIIRS_SNPP",        # VIIRS على Suomi NPP: السلسلة الأساسية منذ 2012
    "viirs-jpss1": "VIIRS_NOAA20",     # VIIRS على NOAA-20
    "viirs-jpss2": "VIIRS_NOAA21",     # VIIRS على NOAA-21 (منذ 2024)
    "modis": "MODIS",                  # MODIS على Terra و Aqua
}
ALIASES = {
    "snpp": "viirs-snpp", "s-npp": "viirs-snpp", "viirs": "viirs-snpp",
    "noaa20": "viirs-jpss1", "noaa-20": "viirs-jpss1", "viirs-noaa20": "viirs-jpss1",
    "noaa21": "viirs-jpss2", "noaa-21": "viirs-jpss2", "viirs-noaa21": "viirs-jpss2",
}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class Fatal(Exception):
    def __init__(self, msg, code=1):
        super().__init__(msg)
        self.code = code


def redact(text, key):
    """يحذف المفتاح من أي نص قبل طباعته."""
    text = str(text)
    return text.replace(key, "***") if key else text


def http_get(path, key, tries=6):
    """طلب واحد مع إعادة المحاولة. يعيد نص الجواب. لا يطبع الرابط لأنه يحتوي المفتاح."""
    url = BASE + path
    wait = 2
    for attempt in range(1, tries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "firms-area-fetch/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                body = r.read().decode("utf-8", "replace")
                status = r.status
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            status = e.code
        except Exception as e:      # انقطاع شبكة أو مهلة
            if attempt == tries:
                raise Fatal("تعذّر الاتصال بخادم FIRMS: " + redact(e, key))
            time.sleep(wait)
            wait = min(wait * 2, 60)
            continue
        low = body[:300].lower()
        if "invalid map_key" in low:
            raise Fatal("المفتاح غير صالح (Invalid MAP_KEY). تحقق من قيمة FIRMS_MAP_KEY.", 2)
        if status == 429 or "exceed" in low or "transaction limit" in low:
            if attempt == tries:
                raise Fatal("تجاوزنا حد المعاملات المسموح للمفتاح. أعد المحاولة بعد عشر دقائق.")
            print("  حد المعاملات: انتظار 90 ثانية ثم إعادة المحاولة", flush=True)
            time.sleep(90)
            continue
        if status >= 500:
            if attempt == tries:
                raise Fatal(f"خطأ من خادم FIRMS ({status}): " + redact(body[:200], key))
            time.sleep(wait)
            wait = min(wait * 2, 60)
            continue
        if status != 200:
            raise Fatal(f"جواب غير متوقع من FIRMS ({status}): " + redact(body[:200], key))
        return body
    raise Fatal("تعذّر إتمام الطلب.")


def availability(key):
    """يعيد قاموساً: VIIRS_SNPP_SP -> (أول يوم، آخر يوم)."""
    body = http_get(f"/api/data_availability/csv/{key}/ALL", key)
    out = {}
    for row in csv.reader(io.StringIO(body)):
        ids = [c.strip() for c in row if re.match(r"^[A-Z][A-Z0-9_]+$", c.strip())]
        dates = sorted(c.strip() for c in row if DATE_RE.match(c.strip()))
        if ids and len(dates) >= 2:
            out[ids[0]] = (dt.date.fromisoformat(dates[0]), dt.date.fromisoformat(dates[-1]))
    if not out:
        raise Fatal("لم نفهم جواب data_availability: " + redact(body[:200], key))
    return out


def segments(src, avail, start, end):
    """يقسّم الفترة: SP حيث تتوفر، ثم NRT لما بعدها. يعيد [(level, from, to)] ومعها أي فجوة."""
    segs, gaps = [], []
    sp, nrt = avail.get(src + "_SP"), avail.get(src + "_NRT")
    cursor = start
    if sp and sp[1] >= start and sp[0] <= end:
        a, b = max(start, sp[0]), min(end, sp[1])
        if a > cursor:
            gaps.append((cursor, a - dt.timedelta(days=1)))
        segs.append(("SP", a, b))
        cursor = b + dt.timedelta(days=1)
    if nrt and cursor <= end and nrt[1] >= cursor:
        a, b = max(cursor, nrt[0]), min(end, nrt[1])
        if a <= b:
            if a > cursor:
                gaps.append((cursor, a - dt.timedelta(days=1)))
            segs.append(("NRT", a, b))
            cursor = b + dt.timedelta(days=1)
    return segs, gaps, cursor - dt.timedelta(days=1)


def fetch_segment(key, source, bbox, a, b):
    """ينزّل [a, b] على دفعات. يعيد (header, rows) حيث كل صف قاموس."""
    header, rows, calls = None, [], 0
    d = a
    while d <= b:
        n = min(MAX_DAYS, (b - d).days + 1)
        body = http_get(f"/api/area/csv/{key}/{source}/{bbox}/{n}/{d.isoformat()}", key)
        calls += 1
        first = body.lstrip().split("\n", 1)[0].strip()
        if not first.lower().startswith("latitude,longitude"):
            raise Fatal(f"جواب غير متوقع لـ {source} في {d}: " + redact(body[:200], key))
        rd = csv.DictReader(io.StringIO(body.lstrip()))
        if header is None:
            header = list(rd.fieldnames)
        last = d + dt.timedelta(days=n - 1)
        for r in rd:
            ad = (r.get("acq_date") or "").strip()
            if DATE_RE.match(ad) and d.isoformat() <= ad <= last.isoformat():
                rows.append(r)
        d = last + dt.timedelta(days=1)
        time.sleep(PAUSE)
    return header, rows, calls


def main():
    ap = argparse.ArgumentParser(description="تنزيل نقاط الحرائق من واجهة NASA FIRMS لصندوق لبنان")
    ap.add_argument("--start", default="", help="أول يوم، YYYY-MM-DD (الافتراضي: 1 كانون الثاني من السنة الجارية)")
    ap.add_argument("--end", default="", help="آخر يوم، YYYY-MM-DD (الافتراضي: أحدث يوم متاح)")
    ap.add_argument("--sensors", default="viirs-snpp,viirs-jpss1",
                    help="مفصولة بفواصل: " + ", ".join(SENSORS) + " (الافتراضي: viirs-snpp,viirs-jpss1)")
    ap.add_argument("--bbox", default=BBOX, help="غرب،جنوب،شرق،شمال (الافتراضي: %(default)s)")
    ap.add_argument("--out", default="firms-out", help="مجلد الإخراج (الافتراضي: %(default)s)")
    a = ap.parse_args()

    key = os.environ.get("FIRMS_MAP_KEY", "").strip()
    if not key:
        raise Fatal("المفتاح غير موجود. ضعه في متغيّر البيئة FIRMS_MAP_KEY (لا في سطر الأوامر ولا في أي ملف).", 2)
    if not re.match(r"^[A-Za-z0-9]{8,64}$", key):
        raise Fatal("قيمة FIRMS_MAP_KEY لا تشبه مفتاح FIRMS (أحرف وأرقام فقط).", 2)

    today = dt.datetime.now(dt.timezone.utc).date()
    try:
        start = dt.date.fromisoformat(a.start) if a.start.strip() else dt.date(today.year, 1, 1)
        end = dt.date.fromisoformat(a.end) if a.end.strip() else today
    except ValueError:
        raise Fatal("صيغة التاريخ يجب أن تكون YYYY-MM-DD.")
    if start > end:
        raise Fatal("تاريخ البداية بعد تاريخ النهاية.")
    try:
        w, s, e, n = [float(x) for x in a.bbox.split(",")]
        assert -180 <= w < e <= 180 and -90 <= s < n <= 90
    except Exception:
        raise Fatal("الصندوق يجب أن يكون: غرب،جنوب،شرق،شمال بالدرجات.")
    bbox = ",".join(str(x) for x in (w, s, e, n))
    names = []
    for raw in a.sensors.split(","):
        name = ALIASES.get(raw.strip().lower(), raw.strip().lower())
        if name not in SENSORS:
            raise Fatal(f"مستشعر غير معروف: {raw.strip()!r}. المتاح: " + ", ".join(SENSORS))
        if name not in names:
            names.append(name)

    os.makedirs(a.out, exist_ok=True)
    print(f"الفترة المطلوبة: {start} إلى {end} · الصندوق: {bbox} · المستشعرات: {', '.join(names)}", flush=True)
    avail = availability(key)
    manifest = {
        "source": "NASA FIRMS area API (firms.modaps.eosdis.nasa.gov/api/area)",
        "fetched_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "bbox_west_south_east_north": bbox,
        "requested": {"start": start.isoformat(), "end": end.isoformat()},
        "availability": {k: [v[0].isoformat(), v[1].isoformat()] for k, v in sorted(avail.items())},
        "note": "bbox points, not clipped to Lebanon; NRT rows have no 'type' value",
        "sensors": {},
    }
    for name in names:
        src = SENSORS[name]
        segs, gaps, covered_to = segments(src, avail, start, end)
        info = {"api_source": src, "segments": [], "gaps": [[g[0].isoformat(), g[1].isoformat()] for g in gaps],
                "covered_to": covered_to.isoformat() if segs else None, "files": {}, "calls": 0}
        header, rows = None, []
        for level, s0, e0 in segs:
            print(f"{name}: {level} من {s0} إلى {e0}", flush=True)
            h, part, calls = fetch_segment(key, f"{src}_{level}", bbox, s0, e0)
            for r in part:
                r["processing"] = level
            header = header or h
            for c in h or []:
                if c not in header:
                    header.append(c)
            rows += part
            info["calls"] += calls
            info["segments"].append({"processing": level, "from": s0.isoformat(), "to": e0.isoformat(), "rows": len(part)})
        if not segs:
            print(f"{name}: لا بيانات متاحة في الفترة المطلوبة", flush=True)
        cols = [c for c in (header or []) if c not in ("type", "processing")] + ["type", "processing"]
        seen, by_year = set(), {}
        for r in rows:
            line = tuple((r.get(c) or "").strip() for c in cols)
            if line in seen:
                continue
            seen.add(line)
            by_year.setdefault(line[cols.index("acq_date")][:4], []).append(line)
        for year, lines in sorted(by_year.items()):
            lines.sort(key=lambda x: (x[cols.index("acq_date")], x[cols.index("acq_time")].zfill(4), x[0], x[1]))
            fn = f"firms-api_{name}_{year}.csv"
            with open(os.path.join(a.out, fn), "w", encoding="utf8", newline="") as f:
                wr = csv.writer(f, lineterminator="\n")
                wr.writerow(cols)
                wr.writerows(lines)
            info["files"][fn] = len(lines)
            print(f"  كُتب {fn}: {len(lines)} نقطة", flush=True)
        for g in gaps:
            print(f"  تنبيه: لا بيانات بين {g[0]} و {g[1]}", flush=True)
        manifest["sensors"][name] = info
    with open(os.path.join(a.out, "firms-api_manifest.json"), "w", encoding="utf8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("انتهى التنزيل. الملفات في:", a.out, flush=True)


if __name__ == "__main__":
    try:
        main()
    except Fatal as e:
        print("خطأ:", redact(e, os.environ.get("FIRMS_MAP_KEY", "").strip()), file=sys.stderr)
        sys.exit(e.code)
