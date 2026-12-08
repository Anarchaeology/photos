// BuildSharePages.cs
// Writes a share page for every picture, s/<id>.html, so a link to one picture shows that picture in its card in a
// chat app. The gallery opens a picture at photos/#<id>, but Discord drops the part of a link after "#" before it
// fetches the page for its card, so every such link showed the gallery's own card. A share page carries the picture's
// card (the picture itself as the image, its date, the site it came from) and sends a reader on at once to
// ../#<id> by script, not <meta refresh>: a chat app runs no script, and one that followed a refresh would read the
// gallery's card instead. Without script, the page shows the picture and a link on. Not for search engines.
// The card's image is the full-size file already on the site (nothing is copied), or for a file over 5 MB its
// thumbnail: chat apps fetch only so much for a card.
//
// Needs the .NET 10 SDK:
//   dotnet run BuildSharePages.cs -- SITEFOLDER [--site-url URL]
//
// Reads SITEFOLDER\data\photos.json and writes SITEFOLDER\s\<id>.html; a page for a picture no longer in the list is
// removed. AddPicture.cs and BuildGallery.cs run it themselves; run it alone after changing photos.json any other way.
// --site-url is the photos section's public
// address (default https://anarchaeology.github.io/photos/): a card's image needs a full address.

using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;

string? siteDir = null;
string siteUrl = "https://anarchaeology.github.io/photos/";
for (int i = 0; i < args.Length; i++)
{
    if (args[i] == "--site-url")
    {
        if (i + 1 >= args.Length) { Console.Error.WriteLine("--site-url needs an address"); return 2; }
        siteUrl = args[++i].TrimEnd('/') + "/";
    }
    else if (args[i].StartsWith('-')) { Console.Error.WriteLine($"Unknown option: {args[i]}"); return 2; }
    else siteDir = args[i];
}
if (siteDir is null || !File.Exists(Path.Combine(siteDir, "data", "photos.json")))
{
    Console.Error.WriteLine("Usage: dotnet run BuildSharePages.cs -- SITEFOLDER [--site-url URL]");
    return 2;
}

// The card's stripe (theme-color), the same on every page of the site: the bright edge of the logo's lower flame
// (owner, 8 Dec 2026).
const string CardColor = "#c46a2c";
// A picture narrower than this gets the small card (the picture beside the text) rather than the large one (the
// picture across the card), where it would be blown up and blurred.
const int LargeCardWidth = 400;
// A file bigger than this is too big for a card's image (chat apps and X fetch only a few MB): its thumbnail is used
// instead, with the small card. Two pictures, both large maps.
const long CardImageBytes = 5_000_000;

static string Enc(string s) => WebUtility.HtmlEncode(s);
static string UrlPath(string path) => string.Join('/', path.Split('/').Select(Uri.EscapeDataString));
static string LongDate(string d) =>
    DateTime.ParseExact(d, "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("d MMMM yyyy", CultureInfo.InvariantCulture);

using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(siteDir, "data", "photos.json")));
string outDir = Path.Combine(siteDir, "s");
Directory.CreateDirectory(outDir);
var written = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
int changed = 0;
foreach (var p in doc.RootElement.GetProperty("photos").EnumerateArray())
{
    string id = p.GetProperty("id").GetString()!, date = LongDate(p.GetProperty("d").GetString()!);
    string site = p.GetProperty("s").GetString()!, file = p.GetProperty("f").GetString()!, thumb = p.GetProperty("t").GetString()!;
    int w = p.GetProperty("w").GetInt32(), h = p.GetProperty("h").GetInt32();
    string desc = p.TryGetProperty("wb", out _) ? $"A picture from {site}, saved by the Wayback Machine." : $"A picture from {site}.";
    bool huge = p.GetProperty("b").GetInt64() > CardImageBytes;
    string image = siteUrl + UrlPath(huge ? thumb : file);
    string page =
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n" +
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
        $"<title>{Enc(date)} - Photos - Anarchaeology</title>\n" +
        "<meta name=\"robots\" content=\"noindex\">\n" +
        $"<meta name=\"description\" content=\"{Enc(desc)}\">\n<meta property=\"og:type\" content=\"website\">\n" +
        "<meta property=\"og:site_name\" content=\"Anarchaeology / Photos\">\n" +
        $"<meta property=\"og:title\" content=\"{Enc(date)}\">\n<meta property=\"og:description\" content=\"{Enc(desc)}\">\n" +
        $"<meta property=\"og:image\" content=\"{Enc(image)}\">\n" +
        (huge ? "" : $"<meta property=\"og:image:width\" content=\"{w}\">\n<meta property=\"og:image:height\" content=\"{h}\">\n") +
        $"<meta name=\"twitter:card\" content=\"{(w >= LargeCardWidth && !huge ? "summary_large_image" : "summary")}\">\n" +
        $"<meta name=\"theme-color\" content=\"{CardColor}\">\n" +
        // the site's icon, in the folder above the photos section's (as index.html's)
        $"<link rel=\"icon\" type=\"image/png\" href=\"{Enc(new Uri(new Uri(siteUrl), "../favicon.png").AbsoluteUri)}\">\n" +
        $"<script>location.replace('../#{id}')</script>\n" +
        "</head>\n<body style=\"background:#111;color:#ddd;font-family:system-ui,sans-serif;margin:2rem\">\n" +
        $"<p><a href=\"../#{id}\" style=\"color:#e2a35a\">This picture in the gallery</a> · {Enc(date)} · {Enc(site)}</p>\n" +
        $"<p><a href=\"../{Enc(UrlPath(file))}\"><img src=\"../{Enc(UrlPath(thumb))}\" alt=\"\"></a></p>\n" +
        "</body>\n</html>\n";
    string path = Path.Combine(outDir, id + ".html");
    written.Add(Path.GetFileName(path));
    // (compared without regard to line endings: a Windows checkout may have turned them into CRLF)
    if (File.Exists(path) && File.ReadAllText(path).Replace("\r\n", "\n") == page) continue;
    File.WriteAllText(path, page, new UTF8Encoding(false));
    changed++;
}
int removed = 0;
foreach (string f in Directory.EnumerateFiles(outDir, "*.html"))
    if (!written.Contains(Path.GetFileName(f))) { File.Delete(f); removed++; }
Console.WriteLine($"share pages: {written.Count}   written: {changed}   removed: {removed}");
return 0;
