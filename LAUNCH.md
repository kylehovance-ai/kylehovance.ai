# Launch flip

The site ships hidden from search engines. Two things hold it hidden, and both must flip together:

- `robots.txt` says `Disallow: /` for every crawler.
- Every page has `<meta name="robots" content="noindex, nofollow" />` in its head.

`404.html` keeps its noindex for good; never remove it.

## To launch

Run these from the repo root on a branch, then review the diff before merging.

1. Swap the robots file:

   ```sh
   cp robots.launch.txt robots.txt
   ```

2. Remove the noindex line from every page except the 404:

   ```sh
   for f in index.html contact/index.html for-the-swarm/index.html privacy/index.html terms/index.html; do
     sed -i '' '/<meta name="robots" content="noindex, nofollow" \/>/d' "$f"
   done
   ```

   (`sed -i ''` is the macOS form; on Linux use `sed -i`.) If a page was added since, add it to the list and to `sitemap.xml`.

3. Update `<lastmod>` in `sitemap.xml` for any page that changed.

4. Check, and expect both to pass:

   ```sh
   python3 tools/prelaunch_check.py   # must print "mode: launch" and OK
   python3 tools/site_check.py        # links, assets, JSON-LD, sitemap, head tags
   ```

5. Commit, merge, and after GitHub Pages deploys, confirm in a browser:
   `https://kylehovance.ai/robots.txt` shows `Allow: /` and the Sitemap line, and the page source has no `noindex`.

6. Optional: submit `https://kylehovance.ai/sitemap.xml` in Google Search Console and Bing Webmaster Tools.

## To hide it again

Reverse the steps: restore `Disallow: /` in `robots.txt` and add the noindex line back after the viewport meta in each page. `tools/prelaunch_check.py` fails on any mix of the two states.
