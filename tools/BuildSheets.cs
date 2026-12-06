// BuildSheets.cs
// Makes the sprite sheets the photos page draws its grid from: each sheet holds up to 48 pictures of one month
// (8 across, 6 down), cropped to 4:3 the way the tiles show them. Scrolling through the whole gallery then fetches
// about a hundred sheets instead of one thumbnail per picture; thousands of requests in a burst make GitHub Pages
// answer "429 Rate limit exceeded" for the whole site for a few minutes.
//
// Needs the .NET 10 SDK on Windows:
//   dotnet run BuildSheets.cs -- SITEFOLDER [--repack]
//
// Reads SITEFOLDER\data\photos.json and the thumbnails in SITEFOLDER\thumbs, writes SITEFOLDER\sheets\*.jpg and
// SITEFOLDER\data\sheets.json. Run it after AddPicture.cs or BuildGallery.cs; until then, pictures missing from the
// sheets show their own thumbnail in the grid.
//
// Re-running keeps every picture in the cell it had, so adding a picture redraws only one sheet: a new picture fills
// an empty cell of its month's sheets or goes after the last one (a new sheet when that one is full), and a removed or
// re-dated picture leaves an empty cell. Sheet file names carry a hash of what is in them, so a browser never shows an
// old copy. A sheet no longer used is kept for 7 days (listed under "retired" in sheets.json), so pages opened before an
// update can still load it, and deleted by the first run after that. --repack lays every month out afresh, in date order.

#:package System.Drawing.Common@9.0.0
#:property NoWarn=CA1416;IL2026;IL3050
#:property PublishAot=false

using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

const int Cols = 8, PerSheet = 48, CellW = 320, CellH = 240, Gutter = 2;   // Gutter: picture drawn past the cell's edge
const long Quality = 80;                                                   // so tiles never pick up a neighbour's pixels
const int KeepDays = 7;

string? siteDir = args.FirstOrDefault(a => !a.StartsWith('-'));
bool repack = args.Contains("--repack");
if (siteDir is null || !File.Exists(Path.Combine(siteDir, "data", "photos.json")))
{
    Console.Error.WriteLine("Usage: dotnet run BuildSheets.cs -- SITEFOLDER [--repack]");
    return 2;
}
string sheetDir = Path.Combine(siteDir, "sheets"), statePath = Path.Combine(siteDir, "data", "sheets.json");
var photos = JsonNode.Parse(File.ReadAllText(Path.Combine(siteDir, "data", "photos.json")))!["photos"]!.AsArray()
    .Select(p => (id: (string)p!["id"]!, month: ((string)p["d"]!)[..7], thumb: (string)p["t"]!)).ToList();
var byId = photos.ToDictionary(p => p.id);

// The sheets as last built: month and cells (picture ids, null for an empty cell), in page order.
var sheets = new List<(string month, List<string?> ids)>();
var before = new HashSet<string>();                 // sheet files the last run listed
var retired = new Dictionary<string, string>();     // sheet files kept for old pages -> the day they may go
string today = DateTime.Now.ToString("yyyy-MM-dd");
if (File.Exists(statePath))
{
    var state0 = JsonNode.Parse(File.ReadAllText(statePath))!;
    foreach (var s in state0["sheets"]!.AsArray())
    {
        before.Add((string)s!["f"]!);
        if (!repack) sheets.Add(((string)s["m"]!, s["ids"]!.AsArray().Select(x => (string?)x).ToList()));
    }
    foreach (var r in state0["retired"]?.AsArray() ?? new JsonArray())
        if (string.CompareOrdinal((string)r!["until"]!, today) >= 0) retired[(string)r["f"]!] = (string)r["until"]!;
}

// Empty the cells of pictures that are gone or moved to another month, then place every picture without a cell.
var placed = new HashSet<string>();
foreach (var (month, ids) in sheets)
    for (int i = 0; i < ids.Count; i++)
        if (ids[i] is string id && (!byId.TryGetValue(id, out var p) || p.month != month || !placed.Add(id))) ids[i] = null;
int added = 0;
foreach (var p in photos.Where(p => !placed.Contains(p.id)))
{
    var mine = sheets.Where(s => s.month == p.month).ToList();
    var hole = mine.Select(s => (s.ids, i: s.ids.IndexOf(null))).FirstOrDefault(h => h.i >= 0);
    if (hole.ids is not null) hole.ids[hole.i] = p.id;
    else if (mine.FirstOrDefault(s => s.ids.Count < PerSheet) is { ids: not null } room) room.ids.Add(p.id);
    else
    {
        // A new sheet goes after the month's others, or where its month falls among the rest.
        int at = mine.Count > 0 ? sheets.IndexOf(mine[^1]) + 1 : sheets.FindIndex(s => string.CompareOrdinal(s.month, p.month) > 0);
        sheets.Insert(at < 0 ? sheets.Count : at, (p.month, new List<string?> { p.id }));
    }
    added++;
}
foreach (var (_, ids) in sheets) while (ids.Count > 0 && ids[^1] is null) ids.RemoveAt(ids.Count - 1);
sheets.RemoveAll(s => s.ids.Count == 0);

// Draw the sheets whose contents changed (the name is a hash of the pictures in each cell).
Directory.CreateDirectory(sheetDir);
using (new Bitmap(1, 1)) { }
var jpeg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
using var quality = new EncoderParameters(1);
quality.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, Quality);
var names = new List<string>();
int drawn = 0;
foreach (var (month, ids) in sheets)
{
    var key = new StringBuilder($"{Cols}x{CellW}x{CellH}+{Gutter}q{Quality}");
    foreach (var id in ids)
        key.Append('|').Append(id is null ? "-" : id + ":" + Convert.ToHexString(SHA1.HashData(File.ReadAllBytes(Path.Combine(siteDir, byId[id].thumb)))));
    string name = $"{month}-{Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(key.ToString())))[..10].ToLowerInvariant()}.jpg";
    names.Add(name);
    string path = Path.Combine(sheetDir, name);
    if (File.Exists(path)) continue;
    int rows = (ids.Count + Cols - 1) / Cols, stepW = CellW + 2 * Gutter, stepH = CellH + 2 * Gutter;
    using var bmp = new Bitmap(Cols * stepW, rows * stepH, PixelFormat.Format24bppRgb);
    using (var g = Graphics.FromImage(bmp))
    {
        g.Clear(Color.FromArgb(14, 20, 22));
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        using var edges = new ImageAttributes();
        edges.SetWrapMode(WrapMode.TileFlipXY);   // no grey fringe where the picture meets the cell's edge
        for (int i = 0; i < ids.Count; i++)
        {
            if (ids[i] is not string id) continue;
            using var stream = File.OpenRead(Path.Combine(siteDir, byId[id].thumb));
            using var img = Image.FromStream(stream, useEmbeddedColorManagement: false, validateImageData: false);
            // The middle 4:3 of the picture, like the tiles' object-fit: cover.
            float w = img.Width, h = img.Height, cw = Math.Min(w, h * 4 / 3f), ch = Math.Min(h, w * 3 / 4f);
            var dest = new Rectangle(i % Cols * stepW, i / Cols * stepH, stepW, stepH);
            g.DrawImage(img, dest, (w - cw) / 2, (h - ch) / 2, cw, ch, GraphicsUnit.Pixel, edges);
        }
    }
    // Saved under a temporary name first, so a run stopped part-way never leaves a half-written sheet under a real name.
    string part = path + ".part";
    using (var file = File.Create(part)) bmp.Save(file, jpeg, quality);
    File.Move(part, path, overwrite: true);
    drawn++;
}
string keepUntil = DateTime.Now.AddDays(KeepDays).ToString("yyyy-MM-dd");
foreach (string old in before) if (!names.Contains(old) && !retired.ContainsKey(old)) retired[old] = keepUntil;
foreach (string name in names) retired.Remove(name);
int deleted = 0;
foreach (string old in Directory.EnumerateFiles(sheetDir).Where(f => f.EndsWith(".jpg") || f.EndsWith(".jpg.part")))
{
    string name = Path.GetFileName(old);
    if (names.Contains(name) || (retired.ContainsKey(name) && File.Exists(old))) continue;
    File.Delete(old);
    deleted++;
}
foreach (string name in retired.Keys.ToList()) if (!File.Exists(Path.Combine(sheetDir, name))) retired.Remove(name);

var state = new JsonObject
{
    ["cols"] = Cols, ["cellW"] = CellW, ["cellH"] = CellH, ["gutter"] = Gutter,
    ["sheets"] = new JsonArray(sheets.Select((s, i) => (JsonNode)new JsonObject
    {
        ["f"] = names[i], ["m"] = s.month, ["ids"] = new JsonArray(s.ids.Select(id => (JsonNode?)id).ToArray()),
    }).ToArray()),
    ["retired"] = new JsonArray(retired.OrderBy(r => r.Key, StringComparer.Ordinal)
        .Select(r => (JsonNode)new JsonObject { ["f"] = r.Key, ["until"] = r.Value }).ToArray()),
};
File.WriteAllText(statePath, state.ToJsonString());
long bytes = names.Sum(n => new FileInfo(Path.Combine(sheetDir, n)).Length);
Console.WriteLine($"{sheets.Count} sheets for {photos.Count} pictures ({added} placed in new cells)   drawn: {drawn}   " +
                  $"kept for old pages: {retired.Count}   deleted: {deleted}   " +
                  $"{bytes / 1048576.0:0.0} MB");
return 0;
