---
name: add-gallery-photo
description: >-
  Adds robot photos that are already in web/media/gallery to the public
  gallery. Writes a 5:4 JPEG thumb under web/media/gallery-thumbs and appends
  an entry in web/gallery/photos.json. Use when the user asks to add, publish,
  or list a photo in the gallery, or names a file under web/media/gallery.
  Does not copy, move, or convert the original.
---

# Add a gallery photo

The original must already be in `web/media/gallery`. Do not copy, move, resize, recompress, or download it. If the file is not there, stop and tell the user to copy it there first.

The grid does not use that file. Write a separate JPEG thumb in `web/media/gallery-thumbs/`. The lightbox and the Original link keep the file in `web/media/gallery/`.

## Which files

- If the user names files, add only those, and only when each one is already in `web/media/gallery`.
- If the user does not name files, add every jpeg, png, and webp in `web/media/gallery` that is not already listed in `web/gallery/photos.json`.
- Skip a file whose `src` is already in `photos.json`. Say so. Do not add a second entry.
- Ignore `.gitkeep` and any other non-image file. Ignore `web/media/gallery-thumbs/`.

Allowed original names: one path segment, extension `.jpg`, `.jpeg`, `.png`, or `.webp`. No subfolders.

## Thumb

From the repo root, for each new photo:

```bash
node scripts/web/make-gallery-thumbs.js web/media/gallery/<file>
```

The script reads the original and writes `web/media/gallery-thumbs/<stem>.jpg`. It center-crops to 5:4, caps the result at 1200×960, and does not enlarge a smaller crop. It prints:

```text
thumb media/gallery-thumbs/<stem>.jpg <width> <height>
```

Use those pixels for `thumb`, `thumbWidth`, and `thumbHeight`. Do not guess. Do not edit the original. Do not put thumbs inside `web/media/gallery/`. The script needs macOS `sips`. If `sips` is missing, stop and say so.

## Entry

Append to the `photos` array in `web/gallery/photos.json`. Keep existing order. Put a new photo first only when the user asks.

```json
{
  "src": "media/gallery/tiny-engineer-closeup.jpg",
  "thumb": "media/gallery-thumbs/tiny-engineer-closeup.jpg",
  "alt": "Close-up of a red Tiny Engineer: black hand over the chest, blue eyes on the head, and a red button on the desk.",
  "caption": "Close-up",
  "width": 1671,
  "height": 941,
  "thumbWidth": 1176,
  "thumbHeight": 941
}
```

- `src` is relative to `web/`, with the filename's exact case.
- `thumb` is the path the script printed.
- `alt` describes what is in the picture. Read the image. Do not invent objects.
- `caption` is a short label. Dry, slightly sarcastic, same voice as the rest of the site ([`web/STYLE.md`](../../../web/STYLE.md) microcopy). The page lede is "Hello, human. Photos of the desk robot." A joke must not replace the subject.
- Use the user's `alt` or `caption` when they give one.
- `width` and `height` are the original's real pixels. Read them. Do not guess. On macOS: `sips -g pixelWidth -g pixelHeight <file>`. Otherwise import `imageSize` from [`scripts/web/check-gallery.js`](../../../scripts/web/check-gallery.js).
- `thumbWidth` and `thumbHeight` are the pixels the script printed.

Do not hand-edit the gallery grid, nav, or CSS. The renderer writes the grid.

## Page

From the repo root, after the JSON entry:

```bash
node scripts/web/make-card-images.js
node scripts/web/render-gallery-page.js
```

The card script writes a WebP at most 960 px wide next to the thumb. The grid uses that file. The lightbox still opens the original.

## Check

From the repo root:

```bash
node scripts/web/check-gallery.js
```

It must print `gallery: ok`. If it fails, fix the JSON, rerun the thumb script, or regenerate the page, then run the check again. Do not commit unless the user asks.
