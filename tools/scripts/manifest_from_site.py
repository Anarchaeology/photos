# Writes the collection's picture list (manifest.tsv, the columns FetchWaybackPlan.cs writes and FindDuplicates.cs and
# BuildGallery.cs read) from the gallery's own picture list, data/photos.json. Since the collection folder
# (ao_wayback_photos) is gone, this repository is the collection, and this is how to get its manifest back: for the
# duplicate check against a new review folder (README, "Adding pictures", step 3), or to run BuildGallery.cs.
#
#   python -I manifest_from_site.py PHOTOS_REPO OUT.tsv [--prefix main]
#
# PHOTOS_REPO  this repository's folder (it reads data/photos.json; the pictures are its site folders)
# OUT.tsv      the manifest to write
# --prefix     put this folder in front of every file path ("main" for the duplicate check's combined folder, whose
#              junction "main" points at PHOTOS_REPO); without it, paths are relative to PHOTOS_REPO itself
#
# What photos.json doesn't keep comes back empty: the tier, and the "id_" form of the Wayback address (BuildGallery.cs
# drops it; FindDuplicates.cs doesn't need it). A picture renamed for the site (site_names.tsv) is listed under its
# name on the site, since that is the file in this repository.
import argparse, json, os

ap = argparse.ArgumentParser(description="Write the collection's manifest.tsv from data/photos.json.")
ap.add_argument('repo', help="this repository's folder")
ap.add_argument('out', help='the manifest to write')
ap.add_argument('--prefix', default='', help='folder put in front of every file path, e.g. main')
a = ap.parse_args()
repo, out, prefix = a.repo, a.out, a.prefix

COLUMNS = ['date', 'date_source', 'file', 'tier', 'site', 'original_url', 'wayback_url', 'capture', 'server', 'forum',
           'forum_thread', 'path', 'embedded', 'bytes']
photos = json.load(open(os.path.join(repo, 'data', 'photos.json'), encoding='utf-8'))['photos']
missing = 0
with open(out, 'w', encoding='utf-8', newline='\n') as f:
    f.write('\t'.join(COLUMNS) + '\n')
    for p in photos:
        if not os.path.isfile(os.path.join(repo, p['f'])): missing += 1
        file = p['f'].replace('/', '\\')
        row = [p['d'], p['ds'], (prefix + '\\' if prefix else '') + file, '', p['s'], p['u'], p.get('wb', ''),
               p.get('cd', ''), p.get('sd', ''), p.get('fd', ''), p.get('th', ''), p.get('pd', ''), p.get('ed', ''),
               str(p['b'])]
        f.write('\t'.join(row) + '\n')
print(f'{len(photos)} pictures written to {out}' + (f'; {missing} listed but not found in {repo}' if missing else ''))
