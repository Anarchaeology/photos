# A guide for AI agents (and people) exploring this repository

This repository holds Anarchaeology's photo archive: about 3,500 pictures from the early days of Anarchy Online,
nearly all dated 1999 to 2003, each a copy the Wayback Machine saved from a fan site, guild page or official page, dated as early as
the evidence allows. It is published at https://anarchaeology.github.io/photos/. To answer a question about the
pictures, start from `data/photos.json` rather than the page or the pictures themselves.

## Start here

`data/photos.json` holds every picture's record, sorted by date: `title`, `built` (the day the list was last
rebuilt) and `photos`, one object per picture. It is published with the site, so it can be read without a clone in
one request: https://anarchaeology.github.io/photos/data/photos.json (about 1.6 MB).

The page itself is no help to an agent that reads pages without running their scripts: `gallery.js` builds the grid,
so `index.html` alone shows no pictures. Its "About this archive" section explains how the pictures were found and
dated, in words for players.

### A picture's fields

The keys are short to keep the file small. Fields marked "if found" are left out when there is nothing to give.

| Key | Meaning |
|---|---|
| `id` | the picture's id: the first ten hex digits of the SHA-1 of its original address `u`. Its link on the site is `https://anarchaeology.github.io/photos/#<id>` |
| `d` | the picture's date (`YYYY-MM-DD`): the one the site shows and sorts by |
| `ds` | how `d` is known (see below) |
| `s` | the site it was found on, as the page's Source filter lists it (196 of them) |
| `u` | its original web address |
| `wb` | its saved copy on the Wayback Machine |
| `f` | the full-size file, relative to `/photos/`: `https://anarchaeology.github.io/photos/<f>`. Some paths hold spaces and other characters, so encode each part of the path |
| `t` | the thumbnail, always `thumbs/<f>.jpg` |
| `n` | the collection's file name: the date found when the picture was collected, an underscore, the original file name. That date is `d` for every picture but one, whose `d` comes from an event a day earlier. The name is usually the same as `f`'s; a few differ where the site keeps the picture under another name |
| `w`, `h`, `b` | width and height in pixels, and size in bytes |
| `cd` | the day the Wayback Machine first saved it |
| `sd` | the original server's last-modified date, usually the day it was uploaded (if found; nearly all have one) |
| `pd` | a date in the original address, such as a folder named `010617` (if found) |
| `fd` | the day it was first linked on a forum (if found) |
| `ed` | a date stored inside the file (if found) |
| `th` | the JeuxOnLine forum thread it was posted in: `https://archives.jeuxonline.info/fils/<th>.html` (if found) |
| `ft` | the thread it was posted in on the Anarchaeology forum archive: `https://anarchaeology.github.io/forums/thread/<ft>` (if found; may end in `#post…`) |

### How `ds` dates a picture

`d` is the earliest believable date found. `ds` says where it came from:

| `ds` | `d` is |
|---|---|
| `embedded` | the date stored inside the file (`ed`) |
| `path` | the date in the original address (`pd`), except for two pictures whose date was read from the file name alone; they have no `pd` |
| `server` | the server's last-modified date (`sd`); most pictures |
| `forum` | the day it was first linked on a forum (`fd`) |
| `capture` | the day the Wayback Machine first saved it (`cd`) |
| `listed` | the day the Wayback Machine saved a page that already showed it, such as a gallery page |
| `level` | an estimate: the character's level shows in the picture, and that character's level history on auno.org says when it was at that level |
| `order` | an estimate: the player numbered their screenshots, so an undated one sits between dated neighbours |
| `series` | the date of the other pictures in the same series by the same player |
| `event` | the day of the event the picture shows, known from other sources |
| `copy:<how>` | the earliest date of another copy of the same picture, dated by `<how>` (one of the above) |

For `listed`, the estimates, `event` and `copy:`, `d` is usually not one of the picture's own date fields, and usually
earlier than all of them.

## Things to know before drawing conclusions

- **Dates mean "existed by this day".** Most are the day a file was uploaded or first saved, so many pictures were
  taken earlier. The estimates (`level`, `order`, `series`) are closer to when a picture was taken, and less certain.
- **Only what the Wayback Machine saved is here.** The search covered 1999 to 2003 (one picture, dated by an event,
  is from 2004), and most pictures linked in forum
  posts, especially on personal web space, were never archived. A missing subject or a thin month says more about
  what survived and where the search looked than about what players saw or shot.
- **`s` is where a copy was found, not who made it.** Galleries, news sites and "screenshot of the day" features
  showed other people's pictures.
- **Most are players' screenshots.** There is a little concept art and some official artwork. The game launched on
  27 June 2001; the site marks earlier pictures "Before launch".
- **Rights.** Anarchy Online and its artwork belong to Funcom; screenshots belong to the players and sites that made
  them. This is a non-commercial fan archive.

## Looking at the pictures

The site is hosted on GitHub Pages, which answers a burst of requests with "429 Rate limit exceeded" for the whole
site for several minutes. Fetch only the pictures you need, one at a time, and prefer the thumbnail (`t`) when it
will do. From a clone, `f` and `t` are paths from the repository's root.

## Where everything else is

| Path | What it is |
|---|---|
| `<site>/…` | the full-size pictures, one folder per site at the top level (about 200 folders) |
| `thumbs/` | the thumbnails, in the same folders |
| `data/sheets.json`, `sheets/` | the sprite sheets the grid draws its tiles from, up to 48 pictures each, so scrolling the grid fetches about a hundred images rather than thousands (written by `tools/BuildSheets.cs`) |
| `s/<id>.html` | a share page for each picture: a link to it shows the picture in a chat app's card, and it sends a reader on to `#<id>` (written by `tools/BuildSharePages.cs`) |
| `index.html`, `gallery.js`, `gallery.css` | the page |
| `tools/gallery-template/` | the page's template, the same three files (`index.html` with `{{TITLE}}` and `{{CONTACT}}` where the built page has the site's name and the removal link, and `{{CSS}}` and `{{JS}}` where it has the stamps of `gallery.css` and `gallery.js`) |
| `tools/` | the C# tools that find, date and add pictures and build the page; `tools/scripts/` the helper scripts. `tools/README.md` explains adding pictures and building |
| `llms.txt` | for AI agents: where the data is (served at `/photos/llms.txt`) |

## Searching the repository

Leave out the site folders, `thumbs/` and `s/`: the first two hold thousands of images, and a search from the root
drowns in them or times out; `s/` holds a share page per picture, each repeating its site and file name. The code is in `tools/` and the three page files, the data in `data/`. To find a picture, search
`data/photos.json`.

## Changing the page

- `tools/BuildGallery.cs` writes `index.html`, `gallery.js` and `gallery.css` from `tools/gallery-template/`, so a
  change to the page goes into both copies.
- `index.html` asks for the other two by their content's hash (`gallery.css?v=1a2b3c4d`), so a browser never runs an
  old script or stylesheet against a new page. After changing `gallery.css` or `gallery.js`, in both copies, run
  `node tools/scripts/stamp.js` at this repository's root: it writes the new stamps into `index.html`.
  `node tools/scripts/stamp.js --check` changes nothing and says whether the stamps are right and the two copies of
  each file the same. (The template's `index.html` keeps `{{CSS}}` and `{{JS}}`; a build fills them in with the same
  numbers.)
- To preview it with the rest of the site (the logo and the links to the front page), serve a checkout of
  [anarchaeology.github.io](https://github.com/Anarchaeology/anarchaeology.github.io) at the root and this repository
  under `/photos/`, then open http://localhost:8151/photos/. From PowerShell or cmd, at this repository's root:

  ```
  node tools/scripts/serve-mount.js ../anarchaeology.github.io 8151 /photos/=.
  ```

  Git Bash rewrites `/photos/=.` into a Windows path, and the page then answers "not found"; there, put
  `MSYS_NO_PATHCONV=1` in front of the command.

  Opening `index.html` straight from disk doesn't work: the browser won't let the page load its picture list.
- What is on `main` is live within a minute or two (GitHub Pages). Wording shown on the page is checked by the
  owner before it goes live.
