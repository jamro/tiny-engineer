# Proposal

## Why

The public site explains the robot and the build path, then sends "community builds" straight to GitHub Discussions. Visitors never see finished desks on the site itself, and builders who posted get no credit there. A curated gallery can supply social proof and a share path while Discussions stays the place people post.

## What Changes

- Add a homepage section, **Built by the community**, after Customise and extend and before the footer. Show up to twelve featured builds, a short intro, **Explore community builds** (`/community/`), and **Share your build** (Show and tell).
- Add a curated gallery page at `/community/` for the full set: title, cover, description, **Built by** plus GitHub username, optional avatar and profile link, one **Original post** link to the source, optional date, and a featured flag. Extra images may be stored and are not shown.
- Keep build metadata in one JSON file, separate from the shared card renderer. Array order is display order. The same source feeds the homepage and the gallery page.
- Ship with obvious placeholder images and sample metadata. Placeholder entries never render as real builds. A single `published` flag keeps the homepage section, the nav link, and the live gallery hidden until real content replaces the samples.
- When `published` is true, retarget the homepage hero **Community builds** button to `/community/`. Until then it stays on Show and tell. **Share your build** is the only control that opens Show and tell once the gallery is live.
- Add the **Community** nav link in the same change that sets `published` to true. Leave it out while the gallery is hidden.
- Record Umami events for share clicks, per-build engagement, and the gallery's link into the build guide. Gallery visits use the existing pageview inject.
- Update `web/landing-page.md` and `web/STYLE.md` so the homepage spine and nav match the new section.

No database, CMS, accounts, or submission backend. Do not download or reproduce real community photos, descriptions, usernames, or avatars in this change.

## Capabilities

### New Capabilities

- `web-community-builds`: Curated community-build gallery on the public GitHub Pages site, including the homepage section, `/community/`, the JSON content model, the unpublished state, and gallery analytics events.

### Modified Capabilities

- None. Existing `web-build-guide`, `web-shop`, `web-print`, `web-flash`, and `web-status` requirements do not cover the homepage or this gallery.

## Impact

- `web/index.html` — homepage section mount and, when published, hero **Community builds** href.
- `web/community/index.html`, `web/community/builds.json`, `web/media/community/` — page, metadata, placeholder assets.
- `web/js/community-builds.js` — shared renderer for both surfaces.
- `web/js/site-header.js` — **Community** link only in the publish change.
- `web/css/base.css` — gallery layout using existing tokens, type, and tile proportions.
- `web/landing-page.md`, `web/STYLE.md` — section order and nav.
- Umami: `data-umami-event` on renderer-written links. No new analytics dependency and no website id in source. Pages already injects the Umami script into HTML under `web/` except `web/pcba_test/index.html`.
- Out of scope: firmware `ui/`, README build listings, scraping Discussions, a lightbox library, and fetching GitHub avatars at runtime.
