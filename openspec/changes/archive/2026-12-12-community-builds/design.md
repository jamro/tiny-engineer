# Design

## Context

Public site is static HTML in `web/`, deployed by GitHub Pages. Shared nav is `web/js/site-header.js` (`data-page`, `data-root`). Page data already lives in JSON beside the page (`cart.json`, `parts.json`) and a script renders it. Photo tiles use a fixed `5 / 4` frame and `object-fit: cover` (`.customise-tile-media`). Homepage `.wrap` is `68rem`. Umami is a pageview script injected at deploy into every HTML file except `web/pcba_test/index.html`. No custom events exist. Hero **Community builds** currently points at Show and tell.

See proposal.md for why. Behavior contract: `specs/web-community-builds/spec.md`.

## Goals / Non-Goals

**Goals:**

- One metadata file, one card renderer, two mounts (homepage and `/community/`).
- Publish is a flag flip plus the header link, kept from drifting by a check script.
- Placeholder samples prove layout and the missing-field paths without ever rendering as real builds.

**Non-Goals:**

- A build step, framework, dialog library, or image pipeline.
- Runtime calls to the GitHub API or `avatars.githubusercontent.com`.
- Listing builds in `README.md`. Discussions stay the submission place.

## Decisions

### 1. JSON file plus one renderer

`web/community/builds.json` is the only content source. `web/js/community-builds.js` renders into a mount on the homepage and on `/community/`. Paths in JSON are relative to `web/`. The script prefixes `data-root`.

```json
{
  "published": false,
  "builds": [
    {
      "id": "sample-desk",
      "placeholder": true,
      "featured": true,
      "title": "Sample build",
      "description": "Sample card for layout. Not a real community build.",
      "author": { "username": "sample-builder" },
      "discussionUrl": "https://github.com/jamro/tiny-engineer/discussions/categories/show-and-tell",
      "publishedAt": "2026-01-15",
      "cover": {
        "src": "media/community/sample-desk.svg",
        "alt": "Placeholder image. Not a photograph of a community build.",
        "width": 1200,
        "height": 960
      },
      "images": []
    }
  ]
}
```

Array order is display order. `featured: true` opts into the homepage. The renderer takes the first twelve featured non-placeholder entries (or placeholder entries when `preview=1`). Optional `description`, `publishedAt`, `author.avatar`, `author.profileUrl`, and `images` are omitted from the card when absent. `author.username` absent omits the whole "Built by" line.

Alternative considered: a second featured array. Rejected because featuring would duplicate records. Alternative considered: an `order` field. Rejected because the shop and print JSON files already use array order.

### 2. What `published` controls, and what the header does not fetch

`published` controls the renderer:

- `false` and no `preview=1`: homepage mount stays empty; `/community/` shows a short note and the Show and tell link. Placeholder entries, when present, stay in the file and stay hidden.
- `true` and no `preview=1`: homepage section and gallery list real entries only. Entries with `placeholder: true` stay hidden.
- `preview=1`: render real entries, and placeholder entries when any exist. The sample notice appears only when a placeholder is on screen. `/community/` stays `noindex`.

The header stays synchronous and does not fetch JSON. A constant at the top of `web/js/site-header.js` gates the Community link:

```js
const COMMUNITY_PUBLISHED = false;
```

When that constant is true, `LINKS` includes `{ id: "community", label: "Community", path: "community/" }` after Customise and before GitHub. `data-page="community"` marks it current. `web/community/index.html` ships with `<meta name="robots" content="noindex">`. The publish edit removes that tag. The renderer adds `noindex` again whenever `preview=1`.

The homepage hero `href` stays on Show and tell in HTML while `published` is false. The publish edit points it at `community/`. The renderer does not rewrite it, so there is no click race.

Alternative considered: header fetches `builds.json` on every page so one flag drives the link. Rejected because the header currently paints before any fetch, and a late link shifts the nav on every page. Alternative considered: the renderer rewrites the hero after fetch. Rejected for the same race.

### 3. Publish latch

`node scripts/web/check-community-builds.js` fails when:

- `COMMUNITY_PUBLISHED` and `builds.json` `published` differ
- `published` is true but the hero still points at Show and tell, or `web/community/index.html` still has `noindex`
- `published` is false but the header includes a Community link, the hero points at `/community/`, or the gallery page lacks `noindex`
- an id is missing or duplicated
- a cover `src` or extra image `src` is missing on disk
- a cover has empty `alt`
- a placeholder entry's title and description both fail to say it is sample content

That is the whole publish procedure: set `published` and `COMMUNITY_PUBLISHED` to true, point the hero at `community/`, remove `noindex`, run the check.

### 4. Layout

The gallery reuses the customise hub grid: one column below 640px, two from 640px, three from 960px. The homepage section is one scrolling row of those same cards, with previous and next controls that move one card. Cover frame is `aspect-ratio: 5 / 4` and `object-fit: cover`, same as `.customise-tile-media`. Caption sits under the photo: title, description, "Built by", optional date, and one **Original post** link (`discussionUrl`). A description is one short sentence, at most 80 characters. Homepage description clamps; the gallery page shows the full description.

Homepage covers link to `/community/#<id>`. Gallery covers are not links. Extra `images` stay in the JSON for later and are not shown. Every link in the homepage section and on `/community/` opens in a new tab (`target="_blank"` `rel="noopener noreferrer"`).

`/community/` uses the homepage wrap width (`68rem`) and the shared header and footer. The first grid tile matches a build card and holds **Share your build** and **Build one**. Build cards follow it. The homepage row contains only build cards and keeps **Explore community builds** under that row.

The shipped file has real builds only. A placeholder entry, if added again for layout checks, must use a generated SVG and copy that says it is sample content. No real community photograph may be marked `placeholder: true`.

### 5. Analytics

Pageviews of `/community/` come from the existing Pages inject (`pages.yml` already globs `web/**/*.html`). Clicks use Umami data attributes so the website id stays out of source:

| Control | Attributes |
| --- | --- |
| Share your build | `data-umami-event="community-share"` `data-umami-event-source="community"` |
| Original post | `data-umami-event="community-build"` `data-umami-event-id="<id>"` |
| Profile link | `data-umami-event="community-author"` `data-umami-event-id="<id>"` |
| Gallery Build one | `data-umami-event="community-build-guide"` |

No impression tracking. Links remain ordinary anchors if the script never loads.

### 6. Docs

Update `web/landing-page.md` (homepage spine, hero CTA once published, drop "community gallery" from the defer list) and `web/STYLE.md` (sitemap and nav). Leave `README.md` pointing at Show and tell.

## Risks / Trade-offs

- [5/4 crop cuts phone photos] → Same rule as customise tiles. Editors can bias the subject toward the center when they export.
- [Publish needs four edits] → The check script fails the commit that flips only one of them. Document the four edits next to the constant.
- [`?preview=1` shows samples on the live origin] → Banner states they are not real builds. The page stays `noindex`. Nothing on the site links to preview.
- [No-JS visitors never see cards] → Same as the header. Unpublished HTML still offers Show and tell from the hero.
- [Manual copy of photos into `web/media/community/`] → Matches the no-backend constraint. Replacing a build is a JSON edit plus files in that folder.

## Migration Plan

New page and section. No data migration. Rollback is reverting the Pages deploy. While `published` is false, production matches today's hero and nav.

## Open Questions

None. Hero versus Share was decided: once published, hero **Community builds** goes to `/community/`, and Show and tell stays on **Share your build**.
