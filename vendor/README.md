# Vendored code

Third-party code this site serves from its own domain, so no visitor's browser ever calls a third party.
It is loaded only when someone opens the portal ("Talk to Kyle" on the home page), never on page load.

| File | Package | Version | Licence | Source |
|---|---|---|---|---|
| `three.module.min.js` | three (three.js) | 0.160.0 (r160) | MIT (header kept in the file) | https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js |

Checksums (`shasum -a 256`), checked by `tools/site_check.py`:

```
3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6  three.module.min.js
```

The file is the one published in the npm package `three@0.160.0` as `build/three.module.min.js`. No addons are used.
To update: download the new pinned version from the same place, replace the file, and update the version, URL and checksum here.
