/** Binary STL read/write and axis-aligned bounds. Millimetre units. */

export function parseBinaryStl(buffer) {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer;
  if (bytes.byteLength < 84) {
    throw new Error("STL is too small");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  const expected = 84 + triCount * 50;
  if (bytes.byteLength < expected) {
    throw new Error("STL is truncated");
  }
  const vertProperties = new Float32Array(triCount * 9);
  const triVerts = new Uint32Array(triCount * 3);
  let offset = 84;
  let k = 0;
  for (let tri = 0; tri < triCount; tri += 1) {
    offset += 12;
    for (let v = 0; v < 3; v += 1) {
      vertProperties[k] = view.getFloat32(offset, true);
      vertProperties[k + 1] = view.getFloat32(offset + 4, true);
      vertProperties[k + 2] = view.getFloat32(offset + 8, true);
      triVerts[tri * 3 + v] = tri * 3 + v;
      k += 3;
      offset += 12;
    }
    offset += 2;
  }
  return { numProp: 3, vertProperties, triVerts, triCount };
}

export function meshBounds(vertProperties, numProp = 3) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertProperties.length; i += numProp) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = vertProperties[i + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  return { min, max };
}

function faceNormal(ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/** Write a binary STL from Manifold mesh arrays (triVerts + vertProperties). */
export function writeBinaryStl(mesh, header = "Tiny Engineer emblem") {
  const triCount = mesh.triVerts.length / 3;
  const numProp = mesh.numProp || 3;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const head = new TextEncoder().encode(header.slice(0, 80));
  new Uint8Array(buffer, 0, head.length).set(head);
  view.setUint32(80, triCount, true);
  let offset = 84;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  for (let tri = 0; tri < triCount; tri += 1) {
    const ia = tv[tri * 3] * numProp;
    const ib = tv[tri * 3 + 1] * numProp;
    const ic = tv[tri * 3 + 2] * numProp;
    const n = faceNormal(
      vp[ia], vp[ia + 1], vp[ia + 2],
      vp[ib], vp[ib + 1], vp[ib + 2],
      vp[ic], vp[ic + 1], vp[ic + 2],
    );
    view.setFloat32(offset, n[0], true);
    view.setFloat32(offset + 4, n[1], true);
    view.setFloat32(offset + 8, n[2], true);
    offset += 12;
    for (const base of [ia, ib, ic]) {
      view.setFloat32(offset, vp[base], true);
      view.setFloat32(offset + 4, vp[base + 1], true);
      view.setFloat32(offset + 8, vp[base + 2], true);
      offset += 12;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return buffer;
}
