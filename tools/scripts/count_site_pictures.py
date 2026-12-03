# For each site in SITES.tsv (address <tab> name), asks the Wayback Machine which pictures it saved there by the
# end of 2003 (one CDX request per site, 7 s apart; three tries, 60 s apart) and ranks the sites by how many
# pictures look like more than buttons. Resumable: sites already in OUTFOLDER/listings/ aren't asked again.
#   python -I count_site_pictures.py SITES.tsv OUTFOLDER
# Writes OUTFOLDER/listings/<site>.txt (the raw listing) and OUTFOLDER/report.tsv:
#   site, name, pictures, over 10 KB, over 30 KB, scrnNNNN files (AO's own screenshot names), first saved,
#   last saved, the three largest.
import sys, os, re, time, urllib.request, urllib.parse

sites_path, out = sys.argv[1:3]
lst = os.path.join(out, 'listings'); os.makedirs(lst, exist_ok=True)
UA = 'AnarchaeologyGallery/1.0 (personal research on Anarchy Online history; one request at a time)'
sites = [l.rstrip('\n').split('\t') for l in open(sites_path, encoding='utf-8') if l.strip() and not l.startswith('#')]

def listing(site):
    q = urllib.parse.urlencode({'url': site.rstrip('/') + '/', 'matchType': 'prefix', 'to': '2003',
                                'filter': ['statuscode:200', 'mimetype:image/.*'], 'fl': 'timestamp,original,mimetype,length',
                                'limit': '20000'}, doseq=True)
    for attempt in range(3):
        try:
            req = urllib.request.Request('http://web.archive.org/cdx/search/cdx?' + q, headers={'User-Agent': UA})
            return urllib.request.urlopen(req, timeout=300).read().decode('utf-8', 'replace')
        except Exception as e:
            print(site, 'listing failed:', e); time.sleep(60)
    return None

rows = []
for site, name in sites:
    path = os.path.join(lst, re.sub(r'[^A-Za-z0-9._-]+', '_', site) + '.txt')
    if not os.path.exists(path):
        text = listing(site)
        if text is None: print(site, 'skipped'); continue
        open(path, 'w', encoding='utf-8', newline='\n').write(text)
        time.sleep(7)
    pics = {}
    for l in open(path, encoding='utf-8'):
        f = l.split()
        if len(f) < 4: continue
        ts, url, size = f[0], f[1], int(f[3]) if f[3].isdigit() else 0
        key = re.sub(r'^https?://(www\.)?', '', url.lower()).replace(':80/', '/')
        if key not in pics or size > pics[key][1]: pics[key] = (ts, size, url)
    big10 = sum(s > 10_000 for _, s, _ in pics.values()); big30 = sum(s > 30_000 for _, s, _ in pics.values())
    scrn = sum(bool(re.search(r'/scrn\d{3,4}[^/]*$', k)) for k in pics)
    tss = sorted(t for t, _, _ in pics.values())
    top = ' '.join(u for _, _, u in sorted(pics.values(), key=lambda p: -p[1])[:3])
    rows.append((site, name, len(pics), big10, big30, scrn, tss[0][:8] if tss else '', tss[-1][:8] if tss else '', top))
    print(f'{site}: {len(pics)} pictures, {big10} over 10 KB')
rows.sort(key=lambda r: (-r[4], -r[3], -r[2]))
with open(os.path.join(out, 'report.tsv'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('site\tname\tpictures\tover 10 KB\tover 30 KB\tscrn files\tfirst saved\tlast saved\tlargest\n')
    for r in rows: f.write('\t'.join(map(str, r)) + '\n')
print(sum(r[2] > 0 for r in rows), 'of', len(rows), 'sites have saved pictures;', sum(r[3] for r in rows), 'pictures over 10 KB')
