# Builds a FetchWaybackPlan plan from the aosites_2001 listings.
#   python -I make_aosites_plan.py HARVESTDIR PHOTOS.json OUTDIR
import sys, os, re, json, collections
harv, photos_json, out = sys.argv[1:4]
def key(u):
    m = re.match(r'^(?:https?://)?([^/:?#]+)(?::\d+)?(/[^#]*)?', u, re.I)
    return (m.group(1).lower().removeprefix('www.') + (m.group(2) or '/')).lower() if m else u.lower()
def norm(u):
    m = re.match(r'^(?:https?://)?([^/:?#]+)(?::\d+)?(/[^#]*)?', u, re.I)
    return m.group(1).lower().removeprefix('www.') + (m.group(2) or '/')
seen = {key(p['u']) for p in json.load(open(photos_json, encoding='utf-8'))['photos'] if p.get('u')}
sites = [l.rstrip('\n').split('\t') for l in open(os.path.join(harv, 'sites.tsv'), encoding='utf-8') if l.strip() and not l.startswith('#')]
furniture = re.compile(r'(banner|button|btn|logo|(^|[^a-z])bg|backg|background|(^|[^a-z])nav|menu|header|spacer|divider|bullet|arrow|(^|[^a-z])icon|corner|border|(^|[_-])tile|frame|title|(^|[^a-z])(top|bottom|left|right)([^a-z]|$)|(^|[^a-z])bar([^a-z]|$)|line\d*\.|counter|award|vote|link(s|us)?[_.-]|_off\.|_on\.|_over\.|hover|blank|dot\.|pixel|clear\.|trans\.|separator|header|footer|masthead|layout|template|theme)', re.I)
thumb = re.compile(r'(thumb|(^|[/_-])(tn|th|t|sm|small|mini)[_-]|[_-](tn|th|t|sm|small|mini|thumb)\.(jpe?g|gif|png)$|/thumbs?/|/thumbnails?/|/small/|/tn/)', re.I)
rows, dropped = [], []
OTHER = [(r'^jimmerjammer\.com/images/baby/', 'real-life photo'),
         (r'^aovortex\.com/(dsdsmultimedia|horoscope)/', 'not AO (later news site)'),
         (r'^home\.att\.ne\.jp/wind/moon/(eve|nwn|sims|shold|guide)/', 'other game'),
         (r'ragna\d', 'other game')]
for site, name in sites:
    path = os.path.join(harv, 'listings', re.sub(r'[^A-Za-z0-9._-]+', '_', site) + '.txt')
    if not os.path.exists(path): continue
    best = {}
    for l in open(path, encoding='utf-8'):
        f = l.split()
        if len(f) < 4 or not f[3].isdigit(): continue
        ts, url, mime, size = f[0], f[1], f[2], int(f[3])
        k = key(url)
        # The listing is a plain prefix match: keep only the site's own host or folder.
        base = key('http://' + site).rstrip('/') + '/'
        if not (k.startswith(base) if '/' in site else k.split('/', 1)[0] in (site.lower(), 'www.' + site.lower()) or k.startswith(base)):
            continue
        cur = best.get(k)
        if cur is None: best[k] = [ts, url, mime, size, size]
        else:
            cur[4] = max(cur[4], size)
            if ts < cur[0]: cur[0], cur[1], cur[2], cur[3] = ts, url, mime, size
    for k, (ts, url, mime, size, maxsize) in best.items():
        fname = k.rsplit('/', 1)[-1]
        if maxsize <= 10_000: continue
        if k in seen: dropped.append((site, 'in gallery', maxsize, url)); continue
        if not re.search(r'\.(jpe?g|gif|png|bmp)(\?|$)', k) and '?' not in k: pass
        why = next((w for p, w in OTHER if re.search(p, k)), None)
        if why: dropped.append((site, why, maxsize, url)); continue
        if furniture.search(fname) or re.search(r'(_bnr\.|_r\d+_c\d+\.|^[a-z0-9]+_\d\d\.gif$|^\d+_\d\d\.gif$|-\d+x\d+\.jpg$|(^|[^a-z])(ad|ad[a-z]+|flag\w*|div\d*|pp_\w+)\.|bknd|left\d*\.|^bann_)', fname, re.I) or re.search(r'/(nav|buttons?|banners?|layout|menu|skin|theme|template|graphics/site)/', k):
            dropped.append((site, 'site graphic', maxsize, url)); continue
        if thumb.search(k): dropped.append((site, 'thumbnail', maxsize, url)); continue
        rows.append((site, ts, url, mime, size, norm(url), maxsize))
# A small preview beside its full-size picture (name + s/a/_s/_sm/thumb...) is a thumbnail.
import posixpath
full = {}
for r in rows:
    k = key(r[2]); d, b = posixpath.split(k); stem, ext = posixpath.splitext(b)
    full[(d, stem)] = max(full.get((d, stem), 0), r[6])
keep = []
for r in rows:
    k = key(r[2]); d, b = posixpath.split(k); stem, ext = posixpath.splitext(b)
    m = re.match(r'^(.*?)(_?(s|a|sm|small|t|tn|th|thumb|thumbnail|mini))$', stem)
    if m and full.get((d, m.group(1)), 0) > r[6] * 2: dropped.append((r[0], 'thumbnail', r[6], r[2])); continue
    keep.append(r)
rows = keep
os.makedirs(out, exist_ok=True)
with open(os.path.join(out, 'candidates.tsv'), 'w', encoding='utf-8', newline='\n') as f:
    for r in sorted(rows): f.write('\t'.join(map(str, r)) + '\n')
with open(os.path.join(out, 'dropped.tsv'), 'w', encoding='utf-8', newline='\n') as f:
    for r in sorted(dropped): f.write('\t'.join(map(str, r)) + '\n')
c = collections.Counter(r[0] for r in rows); d = collections.Counter((r[0], r[1]) for r in dropped)
print(len(rows), 'kept;', len(dropped), 'dropped', collections.Counter(r[1] for r in dropped))
for s, n in c.most_common(): print(f'{n:4} {s}')
