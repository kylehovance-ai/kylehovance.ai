#!/usr/bin/env python3
"""Report whether the site is in pre-launch (hidden from search) or launch (open) mode.

Pre-launch: robots.txt disallows everything AND every page carries <meta name="robots" content="noindex...">.
Launch:     robots.txt allows crawling, lists the sitemap, AND no page carries noindex.
404.html is always noindex and is ignored when deciding the mode.

Any mix of the two is an error (exit 1). Python 3 standard library only.
Usage: python3 tools/prelaunch_check.py [site_root]
"""
import sys
from html.parser import HTMLParser
from pathlib import Path

ALWAYS_NOINDEX = {"404.html"}
SKIP_DIRS = {".git", "tools", "node_modules", "shots"}   # shots/: local preview screenshots and pages, never committed


class RobotsMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and (a.get("name") or "").lower() == "robots":
            self.values.append((a.get("content") or "").lower())


def pages(root):
    for p in sorted(root.rglob("*.html")):
        if not SKIP_DIRS.intersection(p.relative_to(root).parts[:-1]):
            yield p


def noindex(path):
    parser = RobotsMeta()
    parser.feed(path.read_text(encoding="utf-8"))
    return any("noindex" in v for v in parser.values)


def robots_mode(root):
    """Return ('prelaunch' | 'launch' | 'unclear', has_sitemap_line)."""
    f = root / "robots.txt"
    if not f.exists():
        return "unclear", False
    agent_all, disallow_all, has_sitemap = False, False, False
    for raw in f.read_text(encoding="utf-8").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, val = (s.strip() for s in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            agent_all = val == "*"
        elif key == "disallow" and agent_all and val == "/":
            disallow_all = True
        elif key == "sitemap":
            has_sitemap = True
    return ("prelaunch" if disallow_all else "launch"), has_sitemap


def check(root):
    """Return (mode, problems)."""
    mode, has_sitemap = robots_mode(root)
    problems = []
    if mode == "unclear":
        problems.append("robots.txt is missing")
    for p in pages(root):
        rel = p.relative_to(root).as_posix()
        ni = noindex(p)
        if rel in ALWAYS_NOINDEX:
            if not ni:
                problems.append(f"{rel}: the 404 page should always be noindex")
            continue
        if mode == "prelaunch" and not ni:
            problems.append(f"{rel}: robots.txt blocks crawling but this page has no noindex meta")
        if mode == "launch" and ni:
            problems.append(f"{rel}: robots.txt allows crawling but this page still has a noindex meta")
    if mode == "launch" and not has_sitemap:
        problems.append("robots.txt allows crawling but has no Sitemap: line")
    return mode, problems


def main():
    root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent)
    mode, problems = check(root)
    print(f"mode: {mode}")
    for msg in problems:
        print(f"  INCONSISTENT: {msg}")
    if problems:
        print("FAIL: the site is a mix of pre-launch and launch settings. See LAUNCH.md.")
        return 1
    print("OK: robots.txt and every page agree.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
