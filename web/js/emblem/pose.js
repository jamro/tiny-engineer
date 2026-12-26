/**
 * PRINT_LAYOUT/AiEmblem from TinyEngineer.f3d.
 * Maps the assembled EmblemBlank (thickness along X) onto stock print pose:
 * back on Z=0, millimetre units.
 *
 * PRINT_LAYOUT also parks the emblem with its wings about 72° off the bed X
 * axis. After that matrix, rotate in XY so the wings sit level and +Y stays
 * the face-up side (the same side the stock AI letters face).
 */
export const PRINT_LAYOUT_AI_EMBLEM = [
  [0.0000, -0.3018, 0.9534, 67.1690],
  [0.0000, -0.9534, -0.3018, -21.4149],
  [1.0000, 0.0000, 0.0000, -84.2000],
  [0.0000, 0.0000, 0.0000, 1.0000],
];

export function transformPoint(matrix, x, y, z) {
  return [
    matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z + matrix[0][3],
    matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z + matrix[1][3],
    matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z + matrix[2][3],
  ];
}

export function transformMeshVertices(vertProperties, matrix = PRINT_LAYOUT_AI_EMBLEM, numProp = 3) {
  for (let i = 0; i < vertProperties.length; i += numProp) {
    const [x, y, z] = transformPoint(
      matrix,
      vertProperties[i],
      vertProperties[i + 1],
      vertProperties[i + 2],
    );
    vertProperties[i] = x;
    vertProperties[i + 1] = y;
    vertProperties[i + 2] = z;
  }
  return vertProperties;
}

export function meshXyCenter(vertProperties, numProp = 3) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < vertProperties.length; i += numProp) {
    const x = vertProperties[i];
    const y = vertProperties[i + 1];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

export function rotateMeshZ(vertProperties, degrees, cx, cy, numProp = 3) {
  const radians = (degrees * Math.PI) / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  for (let i = 0; i < vertProperties.length; i += numProp) {
    const x = vertProperties[i] - cx;
    const y = vertProperties[i + 1] - cy;
    vertProperties[i] = cx + x * c - y * s;
    vertProperties[i + 1] = cy + x * s + y * c;
  }
  return vertProperties;
}

/** Degrees that put the print-layout wing axis on X, face-up side on +Y. */
export function wingLevelDegrees(matrix = PRINT_LAYOUT_AI_EMBLEM) {
  const wingAngleDeg = (Math.atan2(-matrix[1][1], -matrix[0][1]) * 180) / Math.PI;
  return 180 - wingAngleDeg;
}

export function levelBlankWings(vertProperties, matrix = PRINT_LAYOUT_AI_EMBLEM, numProp = 3) {
  const [cx, cy] = meshXyCenter(vertProperties, numProp);
  return rotateMeshZ(vertProperties, wingLevelDegrees(matrix), cx, cy, numProp);
}
