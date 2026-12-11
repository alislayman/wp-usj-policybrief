"""Georeference the Al Jazeera 'Yellow Line' map (19 Apr 2026) with town markers
and extract the yellow zone polygon as GeoJSON (approximate)."""
import sys, json, math, cv2, numpy as np
img_path, out_path = sys.argv[1], sys.argv[2]
im = cv2.imread(img_path)
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)

def merc(lat): return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))
def imerc(y): return math.degrees(2 * math.atan(math.exp(math.radians(y))) - math.pi / 2)

# dark navy symbols (Beirut hexagon, Sidon dot)
navy = cv2.inRange(im, (60, 40, 25), (95, 75, 60))
n, lab, stats, cent = cv2.connectedComponentsWithStats(navy, 8)
cands = [(cent[i], stats[i]) for i in range(1, n) if 120 <= stats[i][4] <= 900 and abs(stats[i][2] - stats[i][3]) <= 6]
for c, s in cands: print('navy symbol', np.round(c, 1), s)

# control points: pixel (x, y) -> lon, lat
ctrl = {
    'Naqoura':    ((105.6, 1093.6), (35.1298, 33.1183)),
    'Tyre':       ((153.5, 966.5),  (35.1964, 33.2707)),
    'Bint Jbeil': ((349.5, 1087.5), (35.4325, 33.1203)),
    'Khiam':      ((455.9, 909.0),  (35.6079, 33.3275)),
}
for c, s in cands:
    if abs(c[0] - 377) < 15 and abs(c[1] - 422) < 15: ctrl['Beirut'] = ((c[0], c[1]), (35.5018, 33.8938))
    if abs(c[0] - 294) < 15 and abs(c[1] - 720) < 15: ctrl['Sidon'] = ((c[0], c[1]), (35.3729, 33.5571))
print(sorted(ctrl))
A = np.array([[p[0][0], p[0][1], 1] for p in ctrl.values()])
LON = np.array([p[1][0] for p in ctrl.values()])
MY = np.array([merc(p[1][1]) for p in ctrl.values()])
cx, *_ = np.linalg.lstsq(A, LON, rcond=None)
cy, *_ = np.linalg.lstsq(A, MY, rcond=None)
def px2ll(x, y):
    return float(cx @ [x, y, 1]), imerc(float(cy @ [x, y, 1]))
print('lon coefs', cx, 'merc coefs', cy)
for k, (p, ll) in ctrl.items():
    lo, la = px2ll(*p)
    dx = (lo - ll[0]) * 111.32 * math.cos(math.radians(33.2)); dy = (la - ll[1]) * 110.9
    print(f'  resid {k:11s} {dx:+.2f} km E, {dy:+.2f} km N')
# check points (approximate town coordinates from memory; not used in the fit)
chk = {'Aita al-Shaab': ((267.1, 1114.0), (35.334, 33.097)), 'Markaba': ((406.5, 983.0), (35.515, 33.232)),
       'Qantara': ((347.0, 962.1), (35.455, 33.262)), 'Shama': ((174.5, 1063.5), (35.207, 33.150)), 'Biyyada': ((136.5, 1067.0), (35.166, 33.160))}
for k, (p, ll) in chk.items():
    lo, la = px2ll(*p)
    print(f'  check {k:13s} -> {lo:.4f},{la:.4f}  (expected ~{ll[0]},{ll[1]})')
print('m/px approx', abs(cx[0]) * 111320 * math.cos(math.radians(33.2)))

# yellow fill + yellow outline
fill = cv2.inRange(hsv, (22, 60, 190), (32, 140, 255))
line = cv2.inRange(hsv, (20, 140, 200), (32, 255, 255))
mask = cv2.bitwise_or(fill, line)
mask[:800, :] = 0
k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k, iterations=2)
cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
cnts = sorted(cnts, key=cv2.contourArea, reverse=True)
print('contours', [int(cv2.contourArea(c)) for c in cnts[:5]])
filled = np.zeros_like(mask)
polys = []
for c in cnts:
    if cv2.contourArea(c) < 800: continue
    cv2.drawContours(filled, [c], -1, 255, -1)
    ap = cv2.approxPolyDP(c, 1.2, True)[:, 0, :]
    ring = [list(px2ll(float(x), float(y))) for x, y in ap]
    ring.append(ring[0])
    polys.append([[round(a, 5), round(b, 5)] for a, b in ring])
    print('polygon vertices', len(ring))
cv2.imwrite(out_path.replace('.geojson', '_mask.png'), filled)
dbg = im.copy()
for c in cnts:
    if cv2.contourArea(c) >= 800: cv2.drawContours(dbg, [c], -1, (255, 0, 255), 2)
cv2.imwrite(out_path.replace('.geojson', '_debug.png'), dbg[800:1200, 60:720])
gj = {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {
    'name': 'Yellow Line zone (approx.), 19 Apr 2026', 'source': 'Derived from Al Jazeera (AJ Labs) map, 19 April 2026, CC BY-NC-SA'},
    'geometry': {'type': 'MultiPolygon', 'coordinates': [[p] for p in polys]} if len(polys) > 1 else {'type': 'Polygon', 'coordinates': [polys[0]]}}]}
json.dump(gj, open(out_path, 'w'))
json.dump({'cx': list(map(float, cx)), 'cy': list(map(float, cy))}, open(out_path.replace('.geojson', '_affine.json'), 'w'))
