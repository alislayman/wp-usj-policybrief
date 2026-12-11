#!/usr/bin/env python3
"""إسناد جغرافي لخريطة قناة الجزيرة (AJ Labs، 28 آب 2026) التي تُظهر «منطقة الدفاع الأمامي»
كما نشرها الجيش الإسرائيلي في 18 حزيران 2026، واستخراج مضلّع المنطقة و«المناطق التجريبية».

الطريقة:
  1) استخراج الحدّ الخارجي للبنان من الصورة (ألوان الخلفية والمنطقة والخط الأزرق).
  2) مطابقة هذا الحدّ مع حدود لبنان الدقيقة (geoBoundaries ADM0) بتحويل أفيني يُحسب تكرارياً (ICP).
  3) تحويل مضلّع المنطقة (اللون البرتقالي) والمناطق التجريبية (اللون الزهري) إلى إحداثيات جغرافية.

الاستخدام:
  python3 scripts/georef/georef_2026_06_18.py MAP.png data/geo/lebanon_adm0_geoboundaries.geojson data/geo/zone_2026_06_18.geojson
رابط الصورة (لا نعيد نشرها هنا):
  https://www.aljazeera.com/wp-content/uploads/2026/08/INTERACTIVE-Israel-occupies0Da-fifth-of-Lebanon-iran-us-August-28-2026-1787911463.png
المتطلبات: pip install opencv-python-headless numpy shapely
"""
import json, math, sys
import cv2
import numpy as np
import shapely
from shapely.geometry import Polygon, mapping, shape

img_path, adm0_path, out_path = sys.argv[1:4]
im = cv2.imread(img_path)
b, g, r = [im[:, :, i].astype(int) for i in range(3)]
country = (abs(b - 96) < 16) & (abs(g - 78) < 16) & (abs(r - 60) < 16)
salmon = (r > 190) & (g > 110) & (g < 170) & (b > 85) & (b < 150)
pink = (r > 170) & (g < 90) & (b > 100) & (b < 170)
blue = (b > 180) & (r < 90) & (g > 80) & (g < 160)
K5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))

sil = (country | salmon | pink | blue).astype(np.uint8) * 255
sil[:300, :] = 0; sil[1200:, :] = 0; sil[:, :300] = 0
sil = cv2.morphologyEx(sil, cv2.MORPH_CLOSE, K5, iterations=2)
cnts, _ = cv2.findContours(sil, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
outline = max(cnts, key=cv2.contourArea)[:, 0, :].astype(float)          # (N, 2) بكسل

LAT0 = 33.9
KX, KY = 111.32 * math.cos(math.radians(LAT0)), 110.9
leb = shape(json.load(open(adm0_path, encoding="utf8"))["features"][0]["geometry"])
leb_main = max(leb.geoms, key=lambda p: p.area) if leb.geom_type == "MultiPolygon" else leb
ring = shapely.segmentize(leb_main.exterior, 0.001)
ref = np.array(ring.coords); ref_km = np.column_stack([ref[:, 0] * KX, ref[:, 1] * KY])

# تحويل أولي: مطابقة صندوق الحدود
x0, y0, w, h = cv2.boundingRect(outline.astype(np.int32))
minx, miny, maxx, maxy = leb_main.bounds
A = np.array([[(maxx - minx) * KX / w, 0, (minx - (maxx - minx) / w * x0) * KX],
              [0, -(maxy - miny) * KY / h, (maxy + (maxy - miny) / h * y0) * KY]])

def apply(A, pts):
    return pts @ A[:, :2].T + A[:, 2]

def nearest(P, Q):
    idx = np.empty(len(P), int); d = np.empty(len(P))
    for i in range(0, len(P), 500):
        D = np.linalg.norm(P[i:i + 500, None, :] - Q[None, :, :], axis=2)
        idx[i:i + 500] = D.argmin(1); d[i:i + 500] = D.min(1)
    return idx, d

pts = outline[::2]
for it in range(40):
    T = apply(A, pts)
    idx, d = nearest(T, ref_km)
    keep = d < max(1.5, np.percentile(d, 90))
    X = np.column_stack([pts[keep], np.ones(keep.sum())])
    sol, *_ = np.linalg.lstsq(X, ref_km[idx[keep]], rcond=None)
    A = sol.T
T = apply(A, pts); idx, d = nearest(T, ref_km)
south = T[:, 1] / KY < 33.6
print("ICP: كل الحدود  RMS %.2f كلم، الوسيط %.2f | جنوب 33.6°  RMS %.2f كلم، الوسيط %.2f، الأقصى %.2f"
      % (math.sqrt((d ** 2).mean()), np.median(d), math.sqrt((d[south] ** 2).mean()), np.median(d[south]), d[south].max()))
print("حجم البكسل (م): %.0f × %.0f، الدوران %.2f°" % (1000 * np.hypot(*A[:, 0]), 1000 * np.hypot(*A[:, 1]),
                                                     math.degrees(math.atan2(A[1, 0], A[0, 0]))))

def px2ll(p):
    q = apply(A, np.asarray(p, float))
    return np.column_stack([q[:, 0] / KX, q[:, 1] / KY])

def polys(mask, min_area):
    m = cv2.morphologyEx(mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE, K5, iterations=1)
    m[:880, :] = 0
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in sorted(cs, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(c) < min_area:
            continue
        ap = cv2.approxPolyDP(c, 0.8, True)[:, 0, :]
        if len(ap) >= 4:
            out.append(shapely.make_valid(Polygon(px2ll(ap))))
    return out

zone = polys(salmon | pink | blue, 2000)[0]
pilots = polys(pink, 60)
SRC = ("مشتقة بالإسناد الجغرافي من خريطة قناة الجزيرة (AJ Labs) المنشورة في 28 آب 2026 استناداً إلى خريطة الجيش "
       "الإسرائيلي في 18 حزيران 2026. الترخيص CC BY-NC-SA 4.0. حدود تقريبية لأغراض البحث.")
feats = [{"type": "Feature", "properties": {"id": "zone_2026_06_18", "name": "المنطقة الواقعة جنوب «الخط الأصفر» بحسب خريطة 18 حزيران 2026 (تقريبية)", "source": SRC},
          "geometry": mapping(shapely.set_precision(zone, 0.00001))}]
for i, p in enumerate(pilots, 1):
    feats.append({"type": "Feature", "properties": {"id": f"pilot_{i}", "name": "«منطقة تجريبية» (تقريبية)", "source": SRC},
                  "geometry": mapping(shapely.set_precision(p, 0.00001))})
json.dump({"type": "FeatureCollection", "features": feats}, open(out_path, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print("zone bounds", [round(v, 4) for v in zone.bounds], "pilots", len(pilots))
