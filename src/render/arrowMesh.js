import * as THREE from "three";
import {
  CUBE_SIZE,
  FACE_LAYOUTS,
  GRID_SPACING,
  getArrowCells,
  getArrowHeadCell,
  getFaceLocalCoordinates,
  getFacePosition,
  getFacePositionFromLocal,
  getFaceQuaternion,
  getGridSpacing,
  getLocalRotation,
  getWorldDirection
} from "./faceLayout.js";

const ARROW_COLORS = {
  black: 0x07111f,
  red: 0xf30d22,
  blue: 0x0a55ff,
  orange: 0xff8a00
};

const BASE_PATH_WIDTH = 0.26;
const HIT_SURFACE_OFFSET = 0.0015;
const PATH_SURFACE_OFFSET = 0.0025;
const HEAD_SURFACE_OFFSET = 0.0035;
const metricsByGridSize = new Map();

export function createArrowMesh(arrow, gridSize) {
  const group = new THREE.Group();
  const cells = getArrowCells(arrow);
  const anchor = getPathCenter(cells, gridSize);
  const headCell = getArrowHeadCell(arrow);
  const metrics = createArrowMetrics(gridSize);
  const color = ARROW_COLORS[arrow.color] ?? ARROW_COLORS.black;
  const material = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide
  });
  const hitMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    opacity: 0,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  group.position.copy(anchor);
  group.userData = {
    arrowId: arrow.id,
    escapeDirection: getWorldDirection(arrow),
    baseScale: 1
  };

  for (const cell of cells) {
    group.add(createBodyCell(cell, gridSize, anchor, metrics, hitMaterial));
  }

  for (let index = 0; index < cells.length - 1; index += 1) {
    group.add(createConnector(cells[index], cells[index + 1], gridSize, anchor, metrics, material));
  }

  const arrowMesh = new THREE.Mesh(metrics.arrowGeometry, material);
  arrowMesh.position.z = HEAD_SURFACE_OFFSET;
  arrowMesh.rotation.z = getLocalRotation(arrow.direction);

  const headGroup = new THREE.Group();
  headGroup.position.copy(getFacePosition(headCell.face, headCell.row, headCell.col, gridSize).sub(anchor));
  headGroup.quaternion.copy(getFaceQuaternion(headCell.face));
  headGroup.add(arrowMesh);
  group.add(headGroup);

  group.traverse((object) => {
    object.userData.arrowId = arrow.id;
  });

  return group;
}

function createArrowMetrics(gridSize) {
  const cachedMetrics = metricsByGridSize.get(gridSize);

  if (cachedMetrics) {
    return cachedMetrics;
  }

  const scale = getGridSpacing(gridSize) / GRID_SPACING;
  const pathWidth = BASE_PATH_WIDTH * scale;

  const metrics = {
    arrowGeometry: createArrowGeometry(scale),
    connectorGeometry: new THREE.PlaneGeometry(pathWidth, 1),
    hitGeometry: new THREE.PlaneGeometry(getGridSpacing(gridSize) * 0.94, getGridSpacing(gridSize) * 0.94),
    connectorOverlap: pathWidth,
    edgeInset: pathWidth / 2
  };

  metricsByGridSize.set(gridSize, metrics);
  return metrics;
}

function createArrowGeometry(scale) {
  const shape = new THREE.Shape();

  shape.moveTo(-0.13 * scale, -0.08 * scale);
  shape.lineTo(0.13 * scale, -0.08 * scale);
  shape.lineTo(0.13 * scale, 0.08 * scale);
  shape.lineTo(0.34 * scale, 0.08 * scale);
  shape.lineTo(0, 0.42 * scale);
  shape.lineTo(-0.34 * scale, 0.08 * scale);
  shape.lineTo(-0.13 * scale, 0.08 * scale);
  shape.lineTo(-0.13 * scale, -0.08 * scale);

  return new THREE.ShapeGeometry(shape);
}

function createBodyCell(cell, gridSize, anchor, metrics, hitMaterial) {
  const cellGroup = new THREE.Group();
  const hitMesh = new THREE.Mesh(metrics.hitGeometry, hitMaterial);

  hitMesh.position.z = HIT_SURFACE_OFFSET;
  cellGroup.position.copy(getFacePosition(cell.face, cell.row, cell.col, gridSize).sub(anchor));
  cellGroup.quaternion.copy(getFaceQuaternion(cell.face));
  cellGroup.add(hitMesh);

  return cellGroup;
}

function createConnector(startCell, endCell, gridSize, anchor, metrics, material) {
  const group = new THREE.Group();

  if (startCell.face === endCell.face) {
    group.add(createSameFaceConnector(startCell, endCell, gridSize, anchor, metrics, material));
    return group;
  }

  const startStub = createEdgeStub(startCell, endCell, gridSize, anchor, metrics, material);
  const endStub = createEdgeStub(endCell, startCell, gridSize, anchor, metrics, material);

  if (startStub) {
    group.add(startStub);
  }

  if (endStub) {
    group.add(endStub);
  }

  return group;
}

function getPathCenter(cells, gridSize) {
  const center = new THREE.Vector3();

  for (const cell of cells) {
    center.add(getFacePosition(cell.face, cell.row, cell.col, gridSize));
  }

  return center.multiplyScalar(1 / cells.length);
}

function createSameFaceConnector(startCell, endCell, gridSize, anchor, metrics, material) {
  const start = getFaceLocalCoordinates(startCell.row, startCell.col, gridSize);
  const end = getFaceLocalCoordinates(endCell.row, endCell.col, gridSize);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) + metrics.connectorOverlap;

  return createSurfaceBar(
    startCell.face,
    (start.x + end.x) / 2,
    (start.y + end.y) / 2,
    length,
    getAngleFromLocalVector(dx, dy),
    anchor,
    metrics,
    material
  );
}

function createEdgeStub(fromCell, towardCell, gridSize, anchor, metrics, material) {
  const local = getFaceLocalCoordinates(fromCell.row, fromCell.col, gridSize);
  const worldFrom = getFacePosition(fromCell.face, fromCell.row, fromCell.col, gridSize);
  const worldToward = getFacePosition(towardCell.face, towardCell.row, towardCell.col, gridSize);
  const projected = worldToward.sub(worldFrom);
  const layout = FACE_LAYOUTS[fromCell.face];
  const dx = projected.dot(layout.right);
  const dy = projected.dot(layout.up);
  const edgeLimit = CUBE_SIZE / 2 - metrics.edgeInset;

  if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.001) {
    const edgeX = Math.sign(dx) * edgeLimit;

    return createSurfaceBar(
      fromCell.face,
      (local.x + edgeX) / 2,
      local.y,
      Math.abs(edgeX - local.x) + metrics.connectorOverlap,
      getAngleFromLocalVector(edgeX - local.x, 0),
      anchor,
      metrics,
      material
    );
  }

  if (Math.abs(dy) > 0.001) {
    const edgeY = Math.sign(dy) * edgeLimit;

    return createSurfaceBar(
      fromCell.face,
      local.x,
      (local.y + edgeY) / 2,
      Math.abs(edgeY - local.y) + metrics.connectorOverlap,
      getAngleFromLocalVector(0, edgeY - local.y),
      anchor,
      metrics,
      material
    );
  }

  return null;
}

function createSurfaceBar(face, localX, localY, length, rotationZ, anchor, metrics, material) {
  const barGroup = new THREE.Group();
  const bar = new THREE.Mesh(metrics.connectorGeometry, material);

  bar.position.z = PATH_SURFACE_OFFSET;
  bar.scale.y = length;
  bar.rotation.z = rotationZ;
  barGroup.position.copy(getFacePositionFromLocal(face, localX, localY).sub(anchor));
  barGroup.quaternion.copy(getFaceQuaternion(face));
  barGroup.add(bar);

  return barGroup;
}

function getAngleFromLocalVector(dx, dy) {
  return Math.atan2(-dx, dy);
}

export function pulseBlockedArrow(group) {
  group.userData.blockedUntil = performance.now() + 320;
}

export function updateBlockedPulse(group) {
  const blockedUntil = group.userData.blockedUntil ?? 0;
  const now = performance.now();

  if (blockedUntil <= now) {
    group.scale.setScalar(group.userData.baseScale ?? 1);
    return;
  }

  const t = 1 - (blockedUntil - now) / 320;
  group.scale.setScalar(1 + Math.sin(t * Math.PI * 4) * 0.08);
}
