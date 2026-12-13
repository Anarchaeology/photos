// stamp.js
// After a change to gallery.css or gallery.js made by hand (in both copies: the site's and tools/gallery-template's),
// writes their new stamps into the site's index.html:
//
//   node tools/scripts/stamp.js           writes them
//   node tools/scripts/stamp.js --check   changes nothing; says what is out of step and ends with an error if anything is
//
// index.html asks for the two files by their content's hash (gallery.css?v=1a2b3c4d), so a browser holding an old one
// fetches the new one with the new page: GitHub Pages lets browsers keep a file for ten minutes, and a page reloaded
// in that time met the script of the page before it, which stops when the page has renamed something it looks up.
// The stamp is the first 8 hex digits of the SHA-1 of the file with CRLF read as LF (a checkout's line endings don't
// count), the same number BuildGallery.cs writes from the template's copies. The template's index.html keeps
// {{CSS}} and {{JS}} in their place and is not touched.
//
// It also checks that each file's two copies say the same, since a build writes the site's from the template's.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..', '..'), template = path.join(root, 'tools', 'gallery-template');
const check = process.argv.includes('--check');
const lf = file => Buffer.from(fs.readFileSync(file, 'latin1').replace(/\r\n/g, '\n'), 'latin1');
const stamp = file => crypto.createHash('sha1').update(lf(file)).digest('hex').slice(0, 8);

let wrong = 0;
for (const name of ['gallery.css', 'gallery.js'])
  if (!lf(path.join(root, name)).equals(lf(path.join(template, name)))) {
    console.error(`${name} and tools/gallery-template/${name} differ: a change to the page goes into both.`);
    wrong++;
  }

const page = path.join(root, 'index.html');
const before = fs.readFileSync(page, 'utf8');
let found = 0;
const after = before.replace(/((?:href|src)="(gallery\.(?:css|js)))(?:\?v=[0-9a-f]*)?(?=")/g, (all, start, name) => {
  found++;
  return `${start}?v=${stamp(path.join(root, name))}`;
});
if (found !== 2) { console.error(`index.html: expected one link to gallery.css and one to gallery.js, found ${found}.`); wrong++; }
else if (after === before) console.log('index.html: the stamps are right.');
else if (check) { console.error('index.html: the stamps are out of date; run node tools/scripts/stamp.js'); wrong++; }
else { fs.writeFileSync(page, after); console.log('index.html: stamps written.'); }
process.exit(wrong ? 1 : 0);
