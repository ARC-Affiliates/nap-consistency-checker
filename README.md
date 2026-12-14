# NAP consistency checker

A browser-only checker for a local business's name, address and phone (NAP)
across its listings. Enter the version you consider correct, paste what
Google, Apple Maps, Bing, Yelp, Facebook, the BBB or your own website shows,
and it tells you which differences are only formatting and which are real
mismatches.

**Use it:** https://arc-affiliates.github.io/nap-consistency-checker/
Also on the ARC Affiliates website: https://arcaffiliates.com/tools/nap-checker/

Nothing is uploaded and nothing is looked up. You paste the listings, and the
comparison runs on your own computer. The results can be downloaded as a CSV
built in the browser.

## How it compares

- **Names:** case, punctuation and legal suffixes (LLC, Inc, Co) are ignored;
  `&` and `and` are treated the same.
- **Addresses:** USPS abbreviations are normalised both ways (Street/St,
  Suite/Ste/#), and ZIP+4 is folded to ZIP. A suite present on one listing and
  missing on another is a mismatch.
- **Phones:** digits only, with a leading US `1` dropped.
- **Websites:** host only, ignoring `www`, scheme and trailing slash.
- **Cities:** aliases are not guessed. Two neighbouring towns are different
  cities to a listing.

Each field is a match, format only, or a mismatch. The score weights name and
phone double: 95 to 100 is consistent, 80 to 94 means clean up the formatting,
under 80 means real mismatches to fix.

## Files

- `docs/index.html`: the page (GitHub Pages serves `docs/`).
- `docs/nap-checker.js`: the checker. No dependencies, no build step.
- `docs/usps-abbreviations.json`: the abbreviation table.

To host it yourself, copy the three files into one folder on any static host.

## Tests

```
node test/test.mjs
```

Node 18 or newer.

## Why this exists

[ARC Affiliates](https://arcaffiliates.com/web-design/) builds websites for
local businesses and checks every client's name, address and phone across
their listings before launch. The same address written five ways is usually
harmless; a second phone number or a missing suite is not. This is the
comparison we run, packaged as a page anyone can use.

## License

MIT. See `LICENSE`.
