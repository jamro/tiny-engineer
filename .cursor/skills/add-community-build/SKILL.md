---
name: add-community-build
description: >-
  Adds one community build to the public site. Inserts an entry in
  date order in web/community/builds.json for a photo already in
  web/media/community.
  Use when the user asks to add, publish, or list a community build, or
  names a file under web/media/community. Suggests a missing title,
  description, alt, profile URL, or date when one can be grounded, and
  asks for confirmation before adding. Does not download, crop, or commit.
---

# Add a community build

If any data is missing, suggest a value where you can and ask for confirmation before adding. Do not write `web/community/builds.json` until the user confirms every field they did not supply. A field they already gave is final. Do not fetch a post, profile, or date.

The photo must already be in `web/media/community`. Do not copy, move, resize, recompress, or download it. If the file is not there, stop and tell the user to copy it there first.

Do not edit `web/gallery/community/index.html`, the homepage, nav, CSS, `published`, or `COMMUNITY_PUBLISHED`. Do not mark the entry `placeholder`. Do not commit unless the user asks.

## Required

- Photo filename already in `web/media/community` (one path segment, `.jpg`, `.jpeg`, `.png`, or `.webp`).
- `title`
- `description` — one short sentence, at most 80 characters. If the user's sentence is longer, ask for a shorter one. Do not cut it yourself.
- `author.username`
- `author.profileUrl` — absolute `http` or `https` URL. A username is not a profile URL.
- `discussionUrl` — absolute URL of that builder's post or comment, not the Show and tell category.
- `publishedAt` — `YYYY-MM-DD`.

Use the user's words for `title`, `description`, and `cover.alt` when they give them.

## Suggest, then wait

For each required field the user did not give, suggest one value when the source below exists. Show the suggestions together. Stop. Add only after the user accepts them or replaces them. If the same message tells you to choose the missing copy and add the build, that is the confirmation.

- `title`, `description`, `cover.alt`: read the photo. Title is a short visual label. Description is one sentence, at most 80 characters. Alt says what is in the picture. Do not invent objects. Match the existing entries: short, factual, dry ([`web/STYLE.md`](../../../web/STYLE.md)). A joke must not replace the subject. If the image cannot be read, ask with no draft.
- `profileUrl`: only when `discussionUrl` has a known host. A GitHub discussion suggests `https://github.com/<username>` with the username's exact case. A Thingiverse make suggests `https://www.thingiverse.com/<username>/designs`. Otherwise ask with no URL.
- `publishedAt`: when the month and day are clear and the year is omitted, suggest that day in the current year. When the day is ambiguous, ask with no date.

Do not suggest a photo, a username, or a discussion URL. Ask for those with no draft.

## Which photo

- If the user names one file, add only that file, and only when it is already in `web/media/community`.
- If they do not name a file and exactly one image in that folder is absent from `builds.json`, use that image.
- If several images are unlisted, ask which one. Do not add them all.
- Skip a file whose `cover.src` is already in `builds.json`. Say so. Do not add a second entry.
- Ignore `.gitkeep` and any non-image file.

## Derived — do not ask

- `id`: lowercase slug of the username, `[a-z0-9-]+` only (runs of other characters become one hyphen, trim hyphens). If that id already exists, stop and ask whether this is another photo of the same builder (`<id>-2`) or a different build. Do not overwrite.
- `featured`: `true`. Insert the new object in `builds` by `publishedAt`, newest date first. If another build has the same date, put the new one after the last build with that date. After the insert, `builds` must stay sorted by `publishedAt`, newest first. Say which featured build leaves the homepage row. The homepage shows the first twelve featured builds, in file order. The gallery page lists every non-placeholder build.
- `cover.width` and `cover.height`: real pixels. Do not guess. On macOS: `sips -g pixelWidth -g pixelHeight <file>`.

The cover frame is 5:4. If `width * 4` is not `height * 5`, stop and ask. Do not crop until the user says to.

No avatar and no `images` array unless the user supplies those files already under `web/media/community/`.

## Entry

Insert into the `builds` array in `web/community/builds.json` by `publishedAt`, newest date first. Keep every other entry as it is. Do not leave the file unsorted.

```json
{
  "id": "loncaster",
  "featured": true,
  "title": "Black and gold desk",
  "description": "Finished robot with a gold head on a black base.",
  "author": {
    "username": "Loncaster",
    "profileUrl": "https://github.com/Loncaster"
  },
  "discussionUrl": "https://github.com/jamro/tiny-engineer/discussions/13#discussioncomment-20159367",
  "publishedAt": "2026-12-05",
  "cover": {
    "src": "media/community/loncaster.jpg",
    "alt": "Tiny Engineer robot with a gold head and blue eyes, sitting on a black desk next to a laptop.",
    "width": 1200,
    "height": 960
  }
}
```

`cover.src` is relative to `web/`, with the filename's exact case.

## Check

From the repo root, regenerate the static list, then check it:

```bash
node scripts/web/make-card-images.js
node scripts/web/render-community-page.js
node scripts/web/check-community-builds.js
```

The card script writes a WebP at most 960 px wide next to the cover. The grid uses that file. The check must print `community-builds: ok`. If it fails, fix the JSON and run the commands again. `builds.json` is the source. The renderer writes the same builds into `web/gallery/community/index.html`.
