#!/usr/bin/env python3
"""Pre-publish check for the static site. Python 3 standard library only.

Checks, for every HTML page in the repo:
  - lang on <html>, exactly one <title>, a meta description, a canonical (not on 404.html), exactly one <h1>,
    headings that never jump down more than one level;
  - every <img> has alt (empty alt only inside aria-hidden decoration) and width/height;
  - every internal link, asset, srcset, CSS url() and <use href> resolves to a real file (and #fragment to a real id);
  - no third-party requests for page resources (scripts, styles, fonts, images, media) and no tracking code;
  - every JSON-LD block parses;
  - pre-launch/launch consistency (tools/prelaunch_check.py).
And for every script and stylesheet file the site serves:
  - no tracking code; our own files mention no outside address, store nothing in the browser, and every file
    they import or point to exists (this covers the portal and the contact form);
  - every file in /vendor/ matches its checksum in vendor/README.md.
And for the site: sitemap.xml lists every indexable page and only real pages, the manifest's icons exist,
/.well-known/security.txt has a future Expires,
every link in llms.txt resolves, and any FAQPage markup matches the visible FAQ word for word.

[[KYLE: ...]] placeholders are listed as warnings, not failures.
Usage: python3 tools/site_check.py [site_root]   (exit 1 on any failure)
"""
import hashlib
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import prelaunch_check  # noqa: E402

SITE = "https://kylehovance.ai"
NOT_IN_SITEMAP = {"404.html"}
TRACKERS = re.compile(r"googletagmanager|google-analytics|gtag\(|fbq\(|plausible|umami|segment\.com|hotjar|clarity\.ms|matomo|posthog|mixpanel|googleapis|gstatic", re.I)
STORAGE = re.compile(r"document\.cookie|localStorage|sessionStorage|indexedDB|sendBeacon", re.I)
JS_IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']""")
JS_HERE = re.compile(r"""\bhere\(\s*["']([^"']+)["']""")
OUTSIDE = re.compile(r"""https?://[^\s"')`]+""")
CSS_URL = re.compile(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)")


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lang = None
        self.titles = 0
        self.meta = {}
        self.links = []          # (tag, attr, value, is_resource)
        self.ids = set()
        self.headings = []
        self.imgs = []           # (attrs, inside_aria_hidden)
        self.jsonld = []
        self.styles = []
        self.canonical = None
        self._stack = []         # aria-hidden flags of open elements
        self._in = None
        self._buf = []
        self._svg = 0            # depth inside <svg>, where <title> is an SVG label, not the page title

    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        hidden = (a.get("aria-hidden") == "true") or (self._stack[-1] if self._stack else False)
        if tag not in self.VOID:
            self._stack.append(hidden)
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "svg":
            self._svg += 1
        if tag == "html":
            self.lang = a.get("lang")
        elif tag == "title" and not self._svg:
            self.titles += 1
        elif tag == "meta":
            key = a.get("name") or a.get("property")
            if key:
                self.meta.setdefault(key.lower(), []).append(a.get("content", ""))
        elif tag == "link":
            rel = (a.get("rel") or "").lower()
            if rel == "canonical":
                self.canonical = a.get("href")
            else:
                self.links.append((tag, "href", a.get("href", ""), True))
        elif re.fullmatch(r"h[1-6]", tag):
            self.headings.append(int(tag[1]))
        elif tag == "a" and "href" in a:
            self.links.append((tag, "href", a["href"], False))
        elif tag in ("img", "source", "video", "audio", "script", "iframe", "use"):
            for attr in ("src", "data-src", "poster", "href"):
                if a.get(attr):
                    self.links.append((tag, attr, a[attr], tag != "use"))
            if a.get("srcset"):
                for part in a["srcset"].split(","):
                    self.links.append((tag, "srcset", part.strip().split(" ")[0], True))
            if tag == "img":
                self.imgs.append((a, hidden))
        if tag == "script" and (a.get("type") or "") == "application/ld+json":
            self._in, self._buf = "jsonld", []
        elif tag == "style":
            self._in, self._buf = "style", []
        if a.get("style"):
            self.styles.append(a["style"])

    def handle_endtag(self, tag):
        if tag == "svg" and self._svg:
            self._svg -= 1
        if tag not in self.VOID and self._stack:
            self._stack.pop()
        if self._in == "jsonld" and tag == "script":
            self.jsonld.append("".join(self._buf))
            self._in = None
        elif self._in == "style" and tag == "style":
            self.styles.append("".join(self._buf))
            self._in = None

    def handle_data(self, data):
        if self._in:
            self._buf.append(data)


def html_pages(root):
    return list(prelaunch_check.pages(root))


def parse(path):
    p = Page()
    p.feed(path.read_text(encoding="utf-8"))
    return p


def target_file(root, page_path, url):
    """Map an internal URL to (file Path or None, fragment). None file = same page."""
    parts = urlsplit(url)
    path = unquote(parts.path)
    if parts.scheme in ("http", "https"):
        if not url.startswith(SITE):
            return "external", parts.fragment
    if not path:
        return None, parts.fragment
    base = root if path.startswith("/") else page_path.parent
    f = (base / path.lstrip("/")).resolve()
    if path.endswith("/") or f.is_dir():
        f = f / "index.html"
    return f, parts.fragment


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent).resolve()
    fails, warns = [], []
    parsed = {}
    for path in html_pages(root):
        parsed[path] = parse(path)

    for path, p in parsed.items():
        rel = path.relative_to(root).as_posix()
        F = lambda msg: fails.append(f"{rel}: {msg}")  # noqa: E731
        text = path.read_text(encoding="utf-8")
        if not p.lang:
            F("<html> has no lang")
        if p.titles != 1:
            F(f"{p.titles} <title> elements (want 1)")
        if not (p.meta.get("description") or [""])[0].strip():
            F("no meta description")
        if rel not in NOT_IN_SITEMAP:
            if not p.canonical:
                F("no canonical")
            for key in ("og:title", "og:description", "og:image", "og:url", "twitter:card"):
                if key not in p.meta:
                    F(f"missing {key}")
        h1 = p.headings.count(1)
        if h1 != 1:
            F(f"{h1} <h1> elements (want 1)")
        prev = 0
        for lvl in p.headings:
            if prev and lvl > prev + 1:
                F(f"heading jumps from h{prev} to h{lvl}")
            prev = lvl
        for a, hidden in p.imgs:
            label = a.get("src") or a.get("data-src")
            if a.get("alt") is None or (not a["alt"].strip() and not hidden):
                F(f"img {label} has no descriptive alt")
            if not (a.get("width") and a.get("height")):
                F(f"img {label} lacks width/height")
        for i, block in enumerate(p.jsonld):
            try:
                json.loads(block)
            except ValueError as e:
                F(f"JSON-LD block {i + 1} does not parse: {e}")
        if TRACKERS.search(text):
            F(f"tracking or third-party font code found: {TRACKERS.search(text).group(0)}")
        if "[[KYLE:" in text:
            for ph in sorted(set(re.findall(r"\[\[KYLE:[^\]]*\]\]", text))):
                warns.append(f"{rel}: placeholder {ph}")

        urls = list(p.links)
        for css in p.styles:
            urls += [("css", "url()", u, True) for u in CSS_URL.findall(css) if not u.startswith(("#", "data:"))]
        if p.canonical:
            urls.append(("link", "canonical", p.canonical, False))
        for key in ("og:image", "twitter:image", "og:url"):
            for v in p.meta.get(key, []):
                urls.append(("meta", key, v, False))
        for tag, attr, url, is_resource in urls:
            if not url or url.startswith(("mailto:", "tel:", "data:", "javascript:")):
                continue
            f, frag = target_file(root, path, url)
            if f == "external":
                if is_resource:
                    F(f"third-party resource request: <{tag} {attr}={url}>")
                continue
            if f is None:
                if frag and frag != "top" and frag not in p.ids:
                    F(f"<{tag} {attr}={url}> points to a missing id")
                continue
            if not f.exists():
                F(f"<{tag} {attr}={url}> does not resolve to a file")
                continue
            if frag and f.suffix == ".html":
                other = parsed.get(f) or parse(f)
                if frag not in other.ids:
                    F(f"<{tag} {attr}={url}> points to a missing id in {f.relative_to(root)}")

    # inline scripts: the files they import must exist
    for path in parsed:
        rel = path.relative_to(root).as_posix()
        for spec in JS_IMPORT.findall(path.read_text(encoding="utf-8")):
            if spec.startswith(".") and not (path.parent / spec).resolve().exists():
                fails.append(f"{rel}: script imports {spec}, which does not exist")

    # served scripts and stylesheets (the portal, the contact form, vendored libraries)
    assets = [f for f in sorted(root.rglob("*")) if f.suffix in (".js", ".mjs", ".css") and f.is_file()
              and not prelaunch_check.SKIP_DIRS.intersection(f.relative_to(root).parts[:-1])]
    sums = {}
    readme = root / "vendor/README.md"
    if readme.exists():
        sums = {name: digest for digest, name in re.findall(r"^([0-9a-f]{64})\s+(\S+)$", readme.read_text(encoding="utf-8"), re.M)}
    for f in assets:
        rel = f.relative_to(root).as_posix()
        text = f.read_text(encoding="utf-8")
        if TRACKERS.search(text):
            fails.append(f"{rel}: tracking or third-party code found: {TRACKERS.search(text).group(0)}")
        if rel.startswith("vendor/"):
            if sums.get(f.name) != hashlib.sha256(f.read_bytes()).hexdigest():
                fails.append(f"{rel}: does not match a checksum in vendor/README.md")
            continue
        for url in OUTSIDE.findall(text):
            if not url.startswith(("http://www.w3.org/", SITE)):
                fails.append(f"{rel}: mentions an outside address: {url}")
        if STORAGE.search(text):
            fails.append(f"{rel}: stores or beacons something: {STORAGE.search(text).group(0)}")
        specs = JS_IMPORT.findall(text) + JS_HERE.findall(text)
        if f.suffix == ".css":
            specs += [u for u in CSS_URL.findall(text) if not u.startswith(("#", "data:"))]
        for spec in specs:
            if spec.startswith(".") and not (f.parent / spec).resolve().exists():
                fails.append(f"{rel}: points to {spec}, which does not exist")
    for name in sums:
        if not (root / "vendor" / name).exists():
            fails.append(f"vendor/README.md lists {name}, which is not in vendor/")

    # sitemap
    sm = root / "sitemap.xml"
    if not sm.exists():
        fails.append("sitemap.xml missing")
    else:
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [e.text.strip() for e in ET.parse(sm).getroot().findall("s:url/s:loc", ns)]
        listed = set()
        for loc in locs:
            f, _ = target_file(root, root / "index.html", loc)
            if f == "external" or f is None or not f.exists():
                fails.append(f"sitemap.xml lists {loc}, which is not a page in the repo")
            else:
                listed.add(f)
        for path, p in parsed.items():
            rel = path.relative_to(root).as_posix()
            if rel in NOT_IN_SITEMAP:
                if path in listed:
                    fails.append(f"sitemap.xml lists {rel}, which should never be indexed")
                continue
            if path not in listed:
                fails.append(f"sitemap.xml does not list {rel}")
            if p.canonical and p.canonical not in locs:
                fails.append(f"{rel}: canonical {p.canonical} is not the URL in sitemap.xml")

    # FAQPage structured data must say exactly what the visible FAQ says, question for question (Google treats
    # markup that differs from the page as spam). The FAQ is the <details> list in the section its url points to.
    strip = lambda t: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()  # noqa: E731
    for path, p in parsed.items():
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8")
        for block in p.jsonld:
            try:
                data = json.loads(block)
            except ValueError:
                continue
            for node in data.get("@graph", [data]):
                if node.get("@type") != "FAQPage":
                    continue
                frag = urlsplit(node.get("url") or node.get("@id") or "").fragment
                sec = re.search(r'id="%s".*?</section>' % re.escape(frag), text, re.S) if frag else None
                if not sec:
                    fails.append(f"{rel}: FAQPage points to #{frag}, which has no section")
                    continue
                shown = [(strip(q), strip(a)) for q, a in re.findall(r"<details>\s*<summary>(.*?)</summary>(.*?)</details>", sec.group(0), re.S)]
                marked = [(q.get("name", ""), (q.get("acceptedAnswer") or {}).get("text", "")) for q in node.get("mainEntity", [])]
                if len(shown) != len(marked):
                    fails.append(f"{rel}: FAQPage has {len(marked)} questions, the page shows {len(shown)}")
                for (sq, sa), (mq, ma) in zip(shown, marked):
                    if sq != mq:
                        fails.append(f"{rel}: FAQPage question differs from the page: {mq!r} vs {sq!r}")
                    elif sa != ma:
                        fails.append(f"{rel}: FAQPage answer to {mq!r} differs from the page")

    # llms.txt: every link to this site resolves to a page (and #fragment to a real id)
    lt = root / "llms.txt"
    if lt.exists():
        for url in re.findall(r"\((https://kylehovance\.ai/[^)\s]*)\)", lt.read_text(encoding="utf-8")):
            f, frag = target_file(root, root / "index.html", url)
            if f is None or f == "external" or not f.exists():
                fails.append(f"llms.txt links to {url}, which is not a page")
            elif frag and frag not in (parsed.get(f) or parse(f)).ids:
                fails.append(f"llms.txt links to {url}, which points to a missing id")

    # manifest icons
    mf = root / "site.webmanifest"
    if mf.exists():
        for icon in json.loads(mf.read_text(encoding="utf-8")).get("icons", []):
            if not (root / icon["src"].lstrip("/")).exists():
                fails.append(f"site.webmanifest icon {icon['src']} missing")
    else:
        fails.append("site.webmanifest missing")

    # security.txt
    st = root / ".well-known/security.txt"
    if not st.exists():
        fails.append(".well-known/security.txt missing")
    else:
        m = re.search(r"^Expires:\s*(\S+)", st.read_text(encoding="utf-8"), re.M)
        if not m or datetime.fromisoformat(m.group(1).replace("Z", "+00:00")) <= datetime.now(timezone.utc):
            fails.append(".well-known/security.txt has no future Expires")

    # AVIF: a tiled ("grid") AVIF, which macOS's encoder writes for large images, doesn't decode in Firefox, and
    # <picture> never falls back once it picks a type: Firefox showed the portrait's alt text (S144). Single images only.
    for av in sorted(root.rglob("*.avif")):
        head = av.read_bytes()[:4096]
        if b"grid" in head or head.count(b"ispe") > 1:
            fails.append(f"{av.relative_to(root).as_posix()}: tiled AVIF (grid); Firefox can't show it. Re-encode as one image")

    mode, problems = prelaunch_check.check(root)
    fails += [f"crawl mode: {msg}" for msg in problems]

    print(f"pages checked: {len(parsed)}  |  crawl mode: {mode}")
    for w in warns:
        print(f"  WARN  {w}")
    for msg in fails:
        print(f"  FAIL  {msg}")
    print("FAIL" if fails else "PASS")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
