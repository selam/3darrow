import * as THREE from "three";
import {
  CUBE_SIZE,
  FACE_LAYOUTS,
  GRID_SPACING,
  getArrowCells,
  getArrowHeadCell,
  getFaceLocalCoordinates,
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
const PATH_SURFACE_OFFSET = 0.0025;
const HEAD_SURFACE_OFFSET = 0.0035;
const metricsByGridSize = new Map();
const materialsByColor = new Map();

const _anchor = new THREE.Vector3();
const _cellPos = new THREE.Vector3();
const _worldFrom = new THREE.Vector3();
const _worldToward = new THREE.Vector3();
const _projected = new THREE.Vector3();

export function createArrowMesh(arrow, gridSize) {
  const group = new THREE.Group();
  const color = ARROW_COLORS[arrow.color] ?? ARROW_COLORS.black;

  group.userData = {
    arrowId: arrow.id,
    escapeDirection: getWorldDirection(arrow),
    baseScale: 1,
    pulseActive: false,
    material: getSharedMaterial(color),
    connectorPool: [],
    headGroup: null,
    headMesh: null
  };

  syncArrowMesh(group, arrow, getArrowCells(arrow), gridSize);
  return group;
}

export function syncArrowMesh(group, arrow, cells, gridSize) {
  const metrics = createArrowMetrics(gridSize);
  const material = group.userData.material;
  const connectorCount = Math.max(0, cells.length - 1);

  ensureArrowParts(group, connectorCount, metrics, material);
  getPathCenterInto(cells, gridSize, _anchor);
  group.position.copy(_anchor);

  const connectors = group.userData.connectorPool;

  for (let index = 0; index < connectorCount; index += 1) {
    placeConnector(connectors[index], cells[index], cells[index + 1], gridSize, _anchor, metrics);
  }

  for (let index = connectorCount; index < connectors.length; index += 1) {
    connectors[index].visible = false;
  }

  const headGroup = group.userData.headGroup;
  headGroup.visible = cells.length > 0;

  if (cells.length > 0) {
    const headCell = cells[cells.length - 1];
    headGroup.position.copy(getFacePositionInto(headCell.face, headCell.row, headCell.col, gridSize, _cellPos).sub(_anchor));
    headGroup.quaternion.copy(getFaceQuaternion(headCell.face));
    group.userData.headMesh.rotation.z = getLocalRotation(arrow.direction);
  }

  group.userData.escapeDirection = getWorldDirection({ direction: arrow.direction, cells });
  group.userData.arrowId = arrow.id;
}

export function disposeArrowMesh(group) {
  group.removeFromParent();
}

function ensureArrowParts(group, connectorCount, metrics, material) {
  const pool = group.userData.connectorPool;

  while (pool.length < connectorCount) {
    const wrapper = new THREE.Group();
    wrapper.userData.arrowId = group.userData.arrowId;
    wrapper.userData.stubs = [createStubGroup(metrics, material, group.userData.arrowId)];
    wrapper.add(wrapper.userData.stubs[0]);
    pool.push(wrapper);
    group.add(wrapper);
  }

  if (!group.userData.headGroup) {
    const headMesh = new THREE.Mesh(metrics.arrowGeometry, material);
    headMesh.position.z = HEAD_SURFACE_OFFSET;
    headMesh.userData.arrowId = group.userData.arrowId;

    const headGroup = new THREE.Group();
    headGroup.userData.arrowId = group.userData.arrowId;
    headGroup.add(headMesh);
    group.add(headGroup);

    group.userData.headGroup = headGroup;
    group.userData.headMesh = headMesh;
  }
}

function createStubGroup(metrics, material, arrowId) {
  const bar = new THREE.Mesh(metrics.connectorGeometry, material);
  bar.position.z = PATH_SURFACE_OFFSET;
  bar.userData.arrowId = arrowId;

  const stub = new THREE.Group();
  stub.userData.arrowId = arrowId;
  stub.userData.bar = bar;
  stub.add(bar);
  return stub;
}

function placeConnector(wrapper, startCell, endCell, gridSize, anchor, metrics) {
  const stubs = wrapper.userData.stubs;

  if (startCell.face === endCell.face) {
    stubs[0].visible = true;

    if (stubs[1]) {
      stubs[1].visible = false;
    }

    placeSameFaceConnector(stubs[0], startCell, endCell, gridSize, anchor, metrics);
    wrapper.visible = true;
    return;
  }

  if (!stubs[1]) {
    const second = createStubGroup(metrics, stubs[0].userData.bar.material, wrapper.userData.arrowId);
    stubs.push(second);
    wrapper.add(second);
  }

  const startOk = placeEdgeStub(stubs[0], startCell, endCell, gridSize, anchor, metrics);
  const endOk = placeEdgeStub(stubs[1], endCell, startCell, gridSize, anchor, metrics);
  stubs[0].visible = startOk;
  stubs[1].visible = endOk;
  wrapper.visible = startOk || endOk;
}

function placeSameFaceConnector(stub, startCell, endCell, gridSize, anchor, metrics) {
  const start = getFaceLocalCoordinates(startCell.row, startCell.col, gridSize);
  const end = getFaceLocalCoordinates(endCell.row, endCell.col, gridSize);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) + metrics.connectorOverlap;

  placeSurfaceBar(
    stub,
    startCell.face,
    (start.x + end.x) / 2,
    (start.y + end.y) / 2,
    length,
    getAngleFromLocalVector(dx, dy),
    anchor
  );
}

function placeEdgeStub(stub, fromCell, towardCell, gridSize, anchor, metrics) {
  const local = getFaceLocalCoordinates(fromCell.row, fromCell.col, gridSize);
  getFacePositionInto(fromCell.face, fromCell.row, fromCell.col, gridSize, _worldFrom);
  getFacePositionInto(towardCell.face, towardCell.row, towardCell.col, gridSize, _worldToward);
  _projected.copy(_worldToward).sub(_worldFrom);

  const layout = FACE_LAYOUTS[fromCell.face];
  const dx = _projected.dot(layout.right);
  const dy = _projected.dot(layout.up);
  const edgeLimit = CUBE_SIZE / 2 - metrics.edgeInset;

  if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.001) {
    const edgeX = Math.sign(dx) * edgeLimit;
    placeSurfaceBar(
      stub,
      fromCell.face,
      (local.x + edgeX) / 2,
      local.y,
      Math.abs(edgeX - local.x) + metrics.connectorOverlap,
      getAngleFromLocalVector(edgeX - local.x, 0),
      anchor
    );
    return true;
  }

  if (Math.abs(dy) > 0.001) {
    const edgeY = Math.sign(dy) * edgeLimit;
    placeSurfaceBar(
      stub,
      fromCell.face,
      local.x,
      (local.y + edgeY) / 2,
      Math.abs(edgeY - local.y) + metrics.connectorOverlap,
      getAngleFromLocalVector(0, edgeY - local.y),
      anchor
    );
    return true;
  }

  return false;
}

function placeSurfaceBar(stub, face, localX, localY, length, rotationZ, anchor) {
  const bar = stub.userData.bar;
  const layout = FACE_LAYOUTS[face];
  bar.scale.y = length;
  bar.rotation.z = rotationZ;
  stub.position
    .set(0, 0, 0)
    .addScaledVector(layout.normal, CUBE_SIZE / 2)
    .addScaledVector(layout.right, localX)
    .addScaledVector(layout.up, localY)
    .sub(anchor);
  stub.quaternion.copy(getFaceQuaternion(face));
}

export function getArrowMaterial(colorName) {
  const color = ARROW_COLORS[colorName] ?? ARROW_COLORS.black;
  let material = materialsByColor.get(color);

  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide
    });
    materialsByColor.set(color, material);
  }

  return material;
}

export function getArrowMetrics(gridSize) {
  return createArrowMetrics(gridSize);
}

export function getArrowColorName(arrow) {
  return arrow.color && ARROW_COLORS[arrow.color] ? arrow.color : "black";
}

function getSharedMaterial(color) {
  let material = materialsByColor.get(color);

  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide
    });
    materialsByColor.set(color, material);
  }

  return material;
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

function getPathCenterInto(cells, gridSize, target) {
  target.set(0, 0, 0);

  if (cells.length === 0) {
    return target;
  }

  for (const cell of cells) {
    target.add(getFacePositionInto(cell.face, cell.row, cell.col, gridSize, _cellPos));
  }

  return target.multiplyScalar(1 / cells.length);
}

function getFacePositionInto(face, row, col, gridSize, target) {
  const { x, y } = getFaceLocalCoordinates(row, col, gridSize);
  const layout = FACE_LAYOUTS[face];
  return target
    .set(0, 0, 0)
    .addScaledVector(layout.normal, CUBE_SIZE / 2)
    .addScaledVector(layout.right, x)
    .addScaledVector(layout.up, y);
}

function getAngleFromLocalVector(dx, dy) {
  return Math.atan2(-dx, dy);
}

export function pulseBlockedArrow(group) {
  group.userData.blockedUntil = performance.now() + 320;
  group.userData.pulseActive = true;
}

export function updateBlockedPulse(group) {
  const blockedUntil = group.userData.blockedUntil ?? 0;
  const now = performance.now();

  if (blockedUntil <= now) {
    if (group.userData.pulseActive) {
      group.scale.setScalar(group.userData.baseScale ?? 1);
      group.userData.pulseActive = false;
    }
    return false;
  }

  const t = 1 - (blockedUntil - now) / 320;
  group.scale.setScalar(1 + Math.sin(t * Math.PI * 4) * 0.08);
  return true;
}
