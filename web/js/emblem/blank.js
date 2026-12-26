import { parseBinaryStl, meshBounds } from "./stl.js";
import { PRINT_LAYOUT_AI_EMBLEM, levelBlankWings, transformMeshVertices } from "./pose.js";

export const BLANK_URL = "EmblemBlank.stl";

export async function fetchBlankBuffer(url = BLANK_URL) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Blank mesh failed to load (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  if (!buffer.byteLength) {
    throw new Error("Blank mesh is empty");
  }
  return buffer;
}

/** Parse the Fusion blank, bake print pose, then level the wings on the bed. */
export function orientBlankMesh(buffer, matrix = PRINT_LAYOUT_AI_EMBLEM) {
  const mesh = parseBinaryStl(buffer);
  transformMeshVertices(mesh.vertProperties, matrix, mesh.numProp);
  levelBlankWings(mesh.vertProperties, matrix, mesh.numProp);
  return mesh;
}

export function blankPrintBounds(mesh) {
  return meshBounds(mesh.vertProperties, mesh.numProp);
}

export function manifoldFromMesh(wasm, mesh) {
  const raw = new wasm.Mesh({
    numProp: mesh.numProp,
    vertProperties: mesh.vertProperties,
    triVerts: mesh.triVerts,
  });
  const merged = raw.merge();
  return wasm.Manifold(merged);
}
