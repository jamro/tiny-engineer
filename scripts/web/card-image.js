/**
 * Card photos in the gallery, community, and customise grids.
 * The grid src is a WebP at most 960 px wide. A wider JPEG stays in srcset
 * for a slot wider than 960 px. Lightbox originals and mod-page heroes
 * keep the full JPEG. The homepage carousel uses the same WebP.
 */

export const CARD_MAX = 960;
export const SIZES = "(min-width: 960px) 17rem, (min-width: 640px) 26rem, calc(100vw - 2rem)";

export function cardWebpRel(src) {
  return String(src).replace(/\.(jpe?g|png)$/i, "-960.webp");
}

export function cardPicture(src, width) {
  const webp = cardWebpRel(src);
  if (Number(width) > CARD_MAX) {
    return {
      src: webp,
      srcset: `${webp} ${CARD_MAX}w, ${src} ${width}w`,
      sizes: SIZES,
    };
  }
  return { src: webp, srcset: "", sizes: "" };
}

export function prefixSrcset(srcset, prefix) {
  if (!srcset) return "";
  return srcset
    .split(", ")
    .map((part) => {
      const splitAt = part.lastIndexOf(" ");
      return `${prefix}${part.slice(0, splitAt)} ${part.slice(splitAt + 1)}`;
    })
    .join(", ");
}
