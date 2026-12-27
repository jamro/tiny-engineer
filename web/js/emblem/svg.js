/** Parse a filled SVG into polygons. Strokes, live text, and rasters are rejected. */

const SKIP = new Set([
  "defs", "clippath", "mask", "symbol", "style", "script", "title", "desc",
  "metadata", "lineargradient", "radialgradient", "pattern", "filter",
  "marker", "switch",
]);
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "polygon", "polyline"]);
const TAU = Math.PI * 2;

function fail(message) {
  const error = new Error(message);
  error.code = "svg";
  throw error;
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseXml(source) {
  const text = String(source || "").replace(/^\uFEFF/, "");
  let i = 0;
  const len = text.length;

  function skipMisc() {
    while (i < len) {
      if (text.startsWith("<!--", i)) {
        const end = text.indexOf("-->", i + 4);
        if (end < 0) fail("SVG comments are truncated");
        i = end + 3;
        continue;
      }
      if (text.startsWith("<![CDATA[", i)) {
        const end = text.indexOf("]]>", i + 9);
        if (end < 0) fail("SVG CDATA is truncated");
        i = end + 3;
        continue;
      }
      if (text.startsWith("<?", i) || text.startsWith("<!", i)) {
        const end = text.indexOf(">", i + 2);
        if (end < 0) fail("SVG declaration is truncated");
        i = end + 1;
        continue;
      }
      if (/\s/.test(text[i])) {
        i += 1;
        continue;
      }
      break;
    }
  }

  function parseAttrs() {
    const attrs = {};
    while (i < len) {
      while (i < len && /\s/.test(text[i])) i += 1;
      if (text[i] === ">" || text[i] === "/" || i >= len) break;
      const start = i;
      while (i < len && /[^\s=/>]/.test(text[i])) i += 1;
      const name = text.slice(start, i).toLowerCase();
      while (i < len && /\s/.test(text[i])) i += 1;
      let value = "";
      if (text[i] === "=") {
        i += 1;
        while (i < len && /\s/.test(text[i])) i += 1;
        const quote = text[i];
        if (quote === '"' || quote === "'") {
          i += 1;
          const end = text.indexOf(quote, i);
          if (end < 0) fail("SVG attribute is truncated");
          value = decodeEntities(text.slice(i, end));
          i = end + 1;
        } else {
          const vstart = i;
          while (i < len && /[^\s>]/.test(text[i])) i += 1;
          value = decodeEntities(text.slice(vstart, i));
        }
      }
      if (name) attrs[name] = value;
    }
    return attrs;
  }

  function parseNode() {
    skipMisc();
    if (text[i] !== "<") fail("SVG markup is not well formed");
    i += 1;
    if (text[i] === "/") fail("SVG has an unexpected closing tag");
    const start = i;
    while (i < len && /[^\s/>]/.test(text[i])) i += 1;
    const rawName = text.slice(start, i);
    const name = rawName.replace(/^.*:/, "").toLowerCase();
    const attrs = parseAttrs();
    while (i < len && /\s/.test(text[i])) i += 1;
    const self = text[i] === "/";
    if (self) i += 1;
    if (text[i] !== ">") fail("SVG tag is truncated");
    i += 1;
    const children = [];
    if (!self) {
      while (i < len) {
        skipMisc();
        if (text.startsWith("</", i)) {
          i += 2;
          while (i < len && text[i] !== ">") i += 1;
          if (text[i] === ">") i += 1;
          break;
        }
        if (text[i] === "<") children.push(parseNode());
        else {
          while (i < len && text[i] !== "<") i += 1;
        }
      }
    }
    return { name, attrs, children };
  }

  skipMisc();
  if (i >= len || text[i] !== "<") fail("File is not a usable SVG");
  const root = parseNode();
  if (root.name !== "svg") fail("File is not a usable SVG");
  return root;
}

function parseStyle(style) {
  const out = {};
  for (const part of String(style || "").split(";")) {
    const idx = part.indexOf(":");
    if (idx < 0) continue;
    out[part.slice(0, idx).trim().toLowerCase()] = part.slice(idx + 1).trim();
  }
  return out;
}

function paint(attrs, inherited, key) {
  const style = parseStyle(attrs.style);
  if (style[key] != null && style[key] !== "") return style[key];
  if (attrs[key] != null && attrs[key] !== "") return attrs[key];
  return inherited[key];
}

function localProp(attrs, key) {
  const style = parseStyle(attrs.style);
  if (style[key] != null && style[key] !== "") return style[key];
  if (attrs[key] != null && attrs[key] !== "") return attrs[key];
  return undefined;
}

function isNone(value) {
  if (value == null) return false;
  const v = String(value).trim().toLowerCase();
  return v === "none" || v === "transparent";
}

function opacityNumber(raw, fallback) {
  if (raw == null || raw === "") return fallback;
  const text = String(raw).trim();
  const pct = text.endsWith("%");
  const n = Number(pct ? text.slice(0, -1) : text);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, pct ? n / 100 : n));
}

function token(value, fallback) {
  if (value == null || value === "") return fallback;
  return String(value).trim().toLowerCase();
}

function parseNumbers(text) {
  const out = [];
  const re = /[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g;
  let match;
  while ((match = re.exec(String(text || "")))) out.push(Number(match[0]));
  return out;
}

function matIdentity() {
  return [1, 0, 0, 1, 0, 0];
}

function matMul(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function applyMat(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function parseTransform(text) {
  let matrix = matIdentity();
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  let match;
  while ((match = re.exec(String(text || "")))) {
    const kind = match[1].toLowerCase();
    const n = parseNumbers(match[2]);
    let next = matIdentity();
    if (kind === "matrix" && n.length >= 6) next = n.slice(0, 6);
    else if (kind === "translate") next = [1, 0, 0, 1, n[0] || 0, n[1] || 0];
    else if (kind === "scale") {
      const sx = n[0] == null ? 1 : n[0];
      const sy = n[1] == null ? sx : n[1];
      next = [sx, 0, 0, sy, 0, 0];
    } else if (kind === "rotate") {
      const a = ((n[0] || 0) * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      next = [c, s, -s, c, 0, 0];
      if (n.length >= 3) {
        next = matMul([1, 0, 0, 1, n[1], n[2]], matMul(next, [1, 0, 0, 1, -n[1], -n[2]]));
      }
    } else if (kind === "skewx") {
      next = [1, 0, Math.tan(((n[0] || 0) * Math.PI) / 180), 1, 0, 0];
    } else if (kind === "skewy") {
      next = [1, Math.tan(((n[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    matrix = matMul(matrix, next);
  }
  return matrix;
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function flattenCubic(p0, p1, p2, p3, out, depth = 0) {
  const size = Math.max(
    dist(p0, p3),
    dist(p0, p1) + dist(p1, p2) + dist(p2, p3),
  );
  const tol = Math.max(size * 0.012, 1e-8);
  const flat =
    dist(p0, p1) + dist(p1, p2) + dist(p2, p3) - dist(p0, p3) < tol || depth > 12;
  if (flat) {
    out.push(p3);
    return;
  }
  const p01 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
  const p12 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
  const p23 = [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2];
  const p012 = [(p01[0] + p12[0]) / 2, (p01[1] + p12[1]) / 2];
  const p123 = [(p12[0] + p23[0]) / 2, (p12[1] + p23[1]) / 2];
  const mid = [(p012[0] + p123[0]) / 2, (p012[1] + p123[1]) / 2];
  flattenCubic(p0, p01, p012, mid, out, depth + 1);
  flattenCubic(mid, p123, p23, p3, out, depth + 1);
}

function flattenQuad(p0, p1, p2, out) {
  const c1 = [p0[0] + (2 / 3) * (p1[0] - p0[0]), p0[1] + (2 / 3) * (p1[1] - p0[1])];
  const c2 = [p2[0] + (2 / 3) * (p1[0] - p2[0]), p2[1] + (2 / 3) * (p1[1] - p2[1])];
  flattenCubic(p0, c1, c2, p2, out);
}

function vectorAngle(ux, uy, vx, vy) {
  const sign = ux * vy - uy * vx < 0 ? -1 : 1;
  const dot = ux * vx + uy * vy;
  const n = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
  return sign * Math.acos(Math.min(1, Math.max(-1, dot / n)));
}

function flattenArc(p0, rx, ry, phiDeg, large, sweep, p1, out) {
  if (rx === 0 || ry === 0) {
    out.push(p1);
    return;
  }
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = ((phiDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (p0[0] - p1[0]) / 2;
  const dy = (p0[1] - p1[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  let rxs = rx * rx;
  let rys = ry * ry;
  const x1s = x1 * x1;
  const y1s = y1 * y1;
  const lambda = x1s / rxs + y1s / rys;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
    rxs = rx * rx;
    rys = ry * ry;
  }
  const sign = large === sweep ? -1 : 1;
  const num = rxs * rys - rxs * y1s - rys * x1s;
  const den = rxs * y1s + rys * x1s || 1;
  const coef = sign * Math.sqrt(Math.max(0, num / den));
  const cx1 = coef * ((rx * y1) / ry);
  const cy1 = coef * (-(ry * x1) / rx);
  const cx = cos * cx1 - sin * cy1 + (p0[0] + p1[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (p0[1] + p1[1]) / 2;
  const theta1 = vectorAngle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dtheta = vectorAngle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dtheta > 0) dtheta -= TAU;
  if (sweep && dtheta < 0) dtheta += TAU;
  const steps = Math.max(4, Math.ceil(Math.abs(dtheta) / (Math.PI / 12)));
  for (let s = 1; s <= steps; s += 1) {
    const t = theta1 + (dtheta * s) / steps;
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    out.push([cos * x - sin * y + cx, sin * x + cos * y + cy]);
  }
}

function tokenizePath(d) {
  const tokens = [];
  const re = /([MmZzLlHhVvCcSsQqTtAa])|([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/g;
  let match;
  while ((match = re.exec(String(d || "")))) tokens.push(match[1] || Number(match[2]));
  return tokens;
}

function mapPoint(matrix, x, y) {
  return applyMat(matrix, x, y);
}

function pathToPolygons(d, matrix = matIdentity()) {
  const tokens = tokenizePath(d);
  const polygons = [];
  let i = 0;
  let cmd = "M";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastC = null;
  let lastQ = null;
  let current = [];

  const take = (n) => {
    const vals = [];
    for (let k = 0; k < n; k += 1) {
      if (i >= tokens.length || typeof tokens[i] !== "number") fail("SVG path data is incomplete");
      vals.push(tokens[i]);
      i += 1;
    }
    return vals;
  };

  const startPoly = (x, y) => {
    if (current.length > 1) polygons.push(current);
    current = [mapPoint(matrix, x, y)];
    sx = x;
    sy = y;
  };

  while (i < tokens.length) {
    if (typeof tokens[i] === "string") {
      cmd = tokens[i];
      i += 1;
      if (cmd === "Z" || cmd === "z") {
        if (current.length) {
          current.push(mapPoint(matrix, sx, sy));
          polygons.push(current);
          current = [];
        }
        cx = sx;
        cy = sy;
        lastC = lastQ = null;
        continue;
      }
    }
    const rel = cmd === cmd.toLowerCase();
    const kind = cmd.toUpperCase();
    if (kind === "M") {
      const [x, y] = take(2);
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      startPoly(cx, cy);
      cmd = rel ? "l" : "L";
      lastC = lastQ = null;
    } else if (kind === "L") {
      const [x, y] = take(2);
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      current.push(mapPoint(matrix, cx, cy));
      lastC = lastQ = null;
    } else if (kind === "H") {
      const [x] = take(1);
      cx = rel ? cx + x : x;
      current.push(mapPoint(matrix, cx, cy));
      lastC = lastQ = null;
    } else if (kind === "V") {
      const [y] = take(1);
      cy = rel ? cy + y : y;
      current.push(mapPoint(matrix, cx, cy));
      lastC = lastQ = null;
    } else if (kind === "C") {
      const [x1, y1, x2, y2, x, y] = take(6);
      const p1 = [rel ? cx + x1 : x1, rel ? cy + y1 : y1];
      const p2 = [rel ? cx + x2 : x2, rel ? cy + y2 : y2];
      const p3 = [rel ? cx + x : x, rel ? cy + y : y];
      flattenCubic(
        mapPoint(matrix, cx, cy),
        mapPoint(matrix, p1[0], p1[1]),
        mapPoint(matrix, p2[0], p2[1]),
        mapPoint(matrix, p3[0], p3[1]),
        current,
      );
      lastC = p2;
      lastQ = null;
      cx = p3[0];
      cy = p3[1];
    } else if (kind === "S") {
      const [x2, y2, x, y] = take(4);
      const p1 = lastC ? [2 * cx - lastC[0], 2 * cy - lastC[1]] : [cx, cy];
      const p2 = [rel ? cx + x2 : x2, rel ? cy + y2 : y2];
      const p3 = [rel ? cx + x : x, rel ? cy + y : y];
      flattenCubic(
        mapPoint(matrix, cx, cy),
        mapPoint(matrix, p1[0], p1[1]),
        mapPoint(matrix, p2[0], p2[1]),
        mapPoint(matrix, p3[0], p3[1]),
        current,
      );
      lastC = p2;
      lastQ = null;
      cx = p3[0];
      cy = p3[1];
    } else if (kind === "Q") {
      const [x1, y1, x, y] = take(4);
      const p1 = [rel ? cx + x1 : x1, rel ? cy + y1 : y1];
      const p2 = [rel ? cx + x : x, rel ? cy + y : y];
      flattenQuad(
        mapPoint(matrix, cx, cy),
        mapPoint(matrix, p1[0], p1[1]),
        mapPoint(matrix, p2[0], p2[1]),
        current,
      );
      lastQ = p1;
      lastC = null;
      cx = p2[0];
      cy = p2[1];
    } else if (kind === "T") {
      const [x, y] = take(2);
      const p1 = lastQ ? [2 * cx - lastQ[0], 2 * cy - lastQ[1]] : [cx, cy];
      const p2 = [rel ? cx + x : x, rel ? cy + y : y];
      flattenQuad(
        mapPoint(matrix, cx, cy),
        mapPoint(matrix, p1[0], p1[1]),
        mapPoint(matrix, p2[0], p2[1]),
        current,
      );
      lastQ = p1;
      lastC = null;
      cx = p2[0];
      cy = p2[1];
    } else if (kind === "A") {
      const [rx, ry, rot, large, sweep, x, y] = take(7);
      const p1 = [rel ? cx + x : x, rel ? cy + y : y];
      const arc = [];
      flattenArc([cx, cy], rx, ry, rot, large !== 0, sweep !== 0, p1, arc);
      for (const point of arc) current.push(mapPoint(matrix, point[0], point[1]));
      cx = p1[0];
      cy = p1[1];
      lastC = lastQ = null;
    } else {
      fail("SVG path uses an unsupported command");
    }
  }
  if (current.length > 1) polygons.push(current);
  return polygons.filter((poly) => poly.length >= 3);
}

function rectRadii(attrs, w, h) {
  const rxRaw = attrs.rx;
  const ryRaw = attrs.ry;
  let rx = rxRaw == null || rxRaw === "" ? null : Number(rxRaw);
  let ry = ryRaw == null || ryRaw === "" ? null : Number(ryRaw);
  if (rx == null && ry == null) return { rx: 0, ry: 0 };
  if (rx == null) rx = ry;
  if (ry == null) ry = rx;
  if (!(rx > 0) || !(ry > 0)) return { rx: 0, ry: 0 };
  return { rx: Math.min(rx, w / 2), ry: Math.min(ry, h / 2) };
}

function rectPoly(attrs) {
  const x = Number(attrs.x || 0);
  const y = Number(attrs.y || 0);
  const w = Number(attrs.width || 0);
  const h = Number(attrs.height || 0);
  if (!(w > 0 && h > 0)) return [];
  const { rx, ry } = rectRadii(attrs, w, h);
  if (!(rx > 0 && ry > 0)) {
    return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]];
  }
  const poly = [[x + rx, y]];
  poly.push([x + w - rx, y]);
  flattenArc([x + w - rx, y], rx, ry, 0, false, true, [x + w, y + ry], poly);
  poly.push([x + w, y + h - ry]);
  flattenArc([x + w, y + h - ry], rx, ry, 0, false, true, [x + w - rx, y + h], poly);
  poly.push([x + rx, y + h]);
  flattenArc([x + rx, y + h], rx, ry, 0, false, true, [x, y + h - ry], poly);
  poly.push([x, y + ry]);
  flattenArc([x, y + ry], rx, ry, 0, false, true, [x + rx, y], poly);
  return [poly];
}

function ellipsePoly(cx, cy, rx, ry) {
  if (!(rx > 0 && ry > 0)) return [];
  const steps = 48;
  const poly = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * TAU;
    poly.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return [poly];
}

function pointsPoly(text, close) {
  const n = parseNumbers(text);
  const poly = [];
  for (let i = 0; i + 1 < n.length; i += 2) poly.push([n[i], n[i + 1]]);
  if (poly.length < 3) return [];
  if (close) poly.push(poly[0]);
  return [poly];
}

function transformPolys(polys, matrix) {
  return polys.map((poly) => poly.map(([x, y]) => applyMat(matrix, x, y)));
}

function shapePolygons(node, matrix = matIdentity()) {
  if (node.name === "path") return pathToPolygons(node.attrs.d, matrix);
  if (node.name === "rect") return rectPoly(node.attrs);
  if (node.name === "circle") {
    const r = Number(node.attrs.r || 0);
    return ellipsePoly(Number(node.attrs.cx || 0), Number(node.attrs.cy || 0), r, r);
  }
  if (node.name === "ellipse") {
    return ellipsePoly(
      Number(node.attrs.cx || 0),
      Number(node.attrs.cy || 0),
      Number(node.attrs.rx || 0),
      Number(node.attrs.ry || 0),
    );
  }
  if (node.name === "polygon") return pointsPoly(node.attrs.points, true);
  if (node.name === "polyline") return pointsPoly(node.attrs.points, false);
  return [];
}

function walk(node, inherited, matrix, filled, strokes) {
  if (SKIP.has(node.name)) return;
  if (token(localProp(node.attrs, "display"), "") === "none") return;
  if (node.name === "image" || node.name === "foreignobject") {
    fail("This SVG embeds a raster image. Use filled paths instead.");
  }
  if (node.name === "text" || node.name === "tspan" || node.name === "textpath") {
    fail("This SVG still has live text. Convert text to filled paths.");
  }
  if (node.name === "use") {
    fail("This SVG uses <use>. Expand instances to filled paths.");
  }

  const visibility = token(localProp(node.attrs, "visibility"), inherited.visibility || "visible");
  const opacity = (inherited.opacity ?? 1) * opacityNumber(localProp(node.attrs, "opacity"), 1);
  const fillOpacity = opacityNumber(
    localProp(node.attrs, "fill-opacity"),
    inherited["fill-opacity"] ?? 1,
  );
  const nextInherited = {
    fill: paint(node.attrs, inherited, "fill") ?? inherited.fill,
    stroke: paint(node.attrs, inherited, "stroke") ?? inherited.stroke,
    "fill-opacity": fillOpacity,
    "fill-rule": paint(node.attrs, inherited, "fill-rule") ?? inherited["fill-rule"],
    opacity,
    visibility,
  };
  const nextMatrix = matMul(matrix, parseTransform(node.attrs.transform));
  const visible = visibility !== "hidden" && visibility !== "collapse";
  const opaque = opacity * fillOpacity !== 0;

  if (SHAPES.has(node.name) && visible && opaque) {
    const fill = paint(node.attrs, nextInherited, "fill") ?? "#000";
    const stroke = paint(node.attrs, nextInherited, "stroke");
    const filledShape = !isNone(fill);
    const stroked = stroke && !isNone(stroke);
    if (filledShape) {
      const local = shapePolygons(node, nextMatrix);
      filled.push({
        polygons: node.name === "path" ? local : transformPolys(local, nextMatrix),
        fillRule: (paint(node.attrs, nextInherited, "fill-rule") || "nonzero").toLowerCase(),
      });
    } else if (stroked) {
      strokes.count += 1;
    }
  }

  for (const child of node.children) walk(child, nextInherited, nextMatrix, filled, strokes);
}

export function polygonBounds(polygons) {
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  for (const poly of polygons) {
    for (const [x, y] of poly) {
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
    }
  }
  return { min, max };
}

export function parseFilledSvg(svgText) {
  const trimmed = String(svgText || "").trim();
  if (!trimmed) fail("Choose an SVG file.");
  if (!/<svg[\s>]/i.test(trimmed)) fail("File is not a usable SVG");
  const root = parseXml(trimmed);
  const filled = [];
  const strokes = { count: 0 };
  walk(
    root,
    { fill: "#000", stroke: "none", "fill-rule": "nonzero", "fill-opacity": 1, opacity: 1, visibility: "visible" },
    matIdentity(),
    filled,
    strokes,
  );
  // SVG y grows down. Flip to print Y-up so the preview matches the drawing.
  const shapes = filled
    .map((item) => ({
      polygons: item.polygons
        .filter((poly) => poly.length >= 3)
        .map((poly) => poly.map(([x, y]) => [x, -y])),
      fillRule: item.fillRule === "evenodd" ? "evenodd" : "nonzero",
    }))
    .filter((item) => item.polygons.length);
  const polygons = shapes.flatMap((item) => item.polygons);
  if (!polygons.length) {
    if (strokes.count) fail("This SVG has strokes but no filled shapes. Convert strokes to filled paths.");
    fail("This SVG has no filled shapes.");
  }
  return { shapes, polygons, bounds: polygonBounds(polygons) };
}
