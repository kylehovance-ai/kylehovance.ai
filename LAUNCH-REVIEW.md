# Launch review (2026-12-11)

The pre-launch pass on branch `launch-ready`: search, speed, motion on slow machines, accessibility. The launch itself
(robots and noindex) is prepared separately on branch `launch-flip` and is Kyle's call. This file is repo-only: it is
kept off the site by `_config.yml`.

## For Kyle: words to approve

Nothing visible on the page was changed. These are proposals; each keeps the current text if you say no.

| Where | Current | Proposed | Why |
|---|---|---|---|
| Home, browser tab `<title>` (63 chars) | Kyle Hovance and The Swarm · Modern-day magic for your business | Kyle Hovance and The Swarm · AI agents for your business | Search shows about 60 characters, so the current one is cut near the end, and it never says "AI". The proposal is 56 characters and names what you do. |
| Home, meta description (168 chars) | One human builder and a team of AI agents that works through the night. We find the work in your business that AI can truly do, build it carefully, and keep it running. | One human builder and a team of AI agents that works through the night. We find the work AI can truly do, build it carefully, and keep it running. | Search cuts at about 155-160 characters, so "keep it running" is lost today. The proposal (146) is the same sentence, shortened. |
| Our story, og/twitter description (shown when the page is shared) | I still remember every tomorrow. | The story behind Kyle Hovance and The Swarm. I still remember every tomorrow. | A shared link shows only this line; with the name first, a stranger knows whose story it is. Optional: the line alone is a fine choice too. |
| Privacy, meta description (161 chars) | How kylehovance.ai handles your information: no cookies, no analytics, no tracking. If you email us, we use your email only to reply and to provide our services. | How kylehovance.ai handles your information: no cookies, no analytics, no tracking. If you email us, we use your email only to reply and to serve you. | Two characters over the cut. Low priority; it's a legal page, so keep it if you prefer the exact wording. |

Already applied, in words that are not visible on the page (please glance at them; each can be reverted alone):

- **Structured data** (read by search engines, not shown): the four services and à la carte, described with the
  page's own sentences ("Two weeks to find out what you really have, and where AI really pays." and so on); a contact
  point (kyle@vancedcorp.com, the contact page, type "sales"); Kyle as founder of Vanced; "Kyle Hovance and The Swarm"
  as the site's alternate name; breadcrumbs (Home › Talk to Kyle / Our story / Privacy / Terms).
- **`twitter:site` @KyleHovance** on every page (only Our story had it).
- **`llms.txt`**: "How we work" now lists the section's four lines as the page says them (it still described an older
  version: "written memory, tests first, sealed rooms..."), and it now lists Who we are, What AI can do and Talk to Kyle.

## What changed on `launch-ready`

- **Story panels** ("Why an amoeba?", "The legend"): opened low in the window, the panel hung off the bottom edge on
  desktop. The page now scrolls just enough to show all of it (never under the header). Phones keep the bottom sheet.
- **The portrait on slow machines**: while on screen it watches frame times; if the middle frame of a second is slower
  than about 26 ms it sheds, in this order: the ripple at half resolution, the motes, the glint, the hover filament and
  the seams' glow, the filament, the ripple. Nothing comes back until a reload. Capable machines never change.
- **The hero crystal** draws about 30 times a second when left alone (it drew every display frame); a moving pointer
  or a drag still gets every frame.
- **Reduced motion** now also turns off smooth scrolling on Contact, Privacy, Terms and the 404.
- **Checks**: `tools/site_check.py` now fails if the FAQ structured data differs from the visible FAQ by a word, or if
  `llms.txt` links to a missing page or section. Both were tested by breaking them on purpose.

## Measured (local, Chromium; "throttled" = 4x slower CPU and a slow 4G network)

| | Before | After |
|---|---|---|
| Home LCP, desktop throttled | 0.95 s (the headline) | 0.94 s |
| Home LCP, phone throttled | 0.94 s (the intro paragraph) | 0.96 s |
| Home CLS (desktop / phone, whole page scrolled) | 0.015 / 0.001 | 0.015 / 0.001 |
| Home first load, gzipped (desktop / phone) | 231 KB / 283 KB, 7 requests | 233 KB / 284 KB, 7 requests |
| Home inline CSS + JS, gzipped | 27.5 KB (14.7 + 12.9) | 28.7 KB (14.8 + 14.0) |
| Portrait hover on software graphics (a stand-in for weak integrated graphics), median frame, 2 runs each | 103 / 105 ms (about 6 fps) | 15 / 20 ms (20-40 fps; it shed to step 5 or 6 within ~3 s) |
| Portrait hover, capable GPU at 4x and 6x CPU throttle, median frame | 11.1-17.3 ms | 11.2-11.8 ms (never stepped down) |

The aspiration for home CSS + JS is 8 KB gzipped; the real number is 28.7 KB. No feature was cut to chase it. A
minifying build step would bring it to about 23 KB (the comments are a fifth of it).

## Open items (none blocks the launch)

- **The contact form**: confirm on the live site that a message sends. If the endpoint ever fails, the form already
  falls back to "open it in your mail app".
- **Our story page** reports no LCP in Chrome: the picture and words fade in from fully transparent, and Chrome does
  not count them. Search ranking uses field data from real visits, so this may show as "no data". Not changed: it is the
  page's art direction.
- **Fonts**: preloading all three above-the-fold fonts was tried and measured worse (layout shift 0.015 → 0.040), so
  only the serif is preloaded, as before.
- **A screen capped at 30 frames a second** (low-power mode on some phones and laptops) will also shed the portrait's
  extras. That is in the spirit of low-power mode, but it is a change on those devices.
- **One breathing glow in the Map** still pulses with reduced motion (opacity only, no movement). Left alone: the Map is
  being reworked on another branch.
- **Sitemap dates**: `launch-flip` dates every page 2026-12-11. If more changes merge before the launch, re-date them.
