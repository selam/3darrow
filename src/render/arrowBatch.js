import * as THREE from "three";
import {
  CUBE_SIZE,
  FACE_LAYOUTS,
  getArrowCells,
  getFaceLocalCoordinates,
  getFaceQuaternion,
  getLocalRotation
} from "./faceLayout.js";
import { getArrowColorName, getArrowMaterial, getArrowMetrics } from "./arrowMesh.js";

const PATH_SURFACE_OFFSET = 0.0025;
const HEAD_SURFACE_OFFSET = 0.0035;
const COLOR_NAMES = ["black", "red", "blue", "orange"];

const _stub = new THREE.Object3D();
const _bar = new THREE.Object3D();
const _worldFrom = new THREE.Vector3();
const _worldToward = new THREE.Vector3();
const _projected = new THREE.Vector3();
const _cellPos = new THREE.Vector3();
const _headOffset = new THREE.Vector3(0, 0, HEAD_SURFACE_OFFSET);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _headLocalQuat = new THREE.Quaternion();

export function createArrowBatchRoot() {
  const root = new THREE.Group();
  root.userData.batchMeshes = new Map();
  root.userData.matrixPools = Object.fromEntries(
    COLOR_NAMES.map((name) => [name, { bars: [], heads: [] }])
  );
  return root;
}

export function rebuildArrowBatch(root, arrows, gridSize, excludeIds = null) {
  const metrics = getArrowMetrics(gridSize);
  const pools = root.userData.matrixPools;
  const counts = Object.fromEntries(COLOR_NAMES.map((name) => [name, { bars: 0, heads: 0 }]));

  for (const arrow of arrows) {
    if (excludeIds?.has(arrow.id)) {
      continue;
    }

    const colorName = getArrowColorName(arrow);
    collectArrowInstances(arrow, gridSize, metrics, pools[colorName], counts[colorName]);
  }

  for (const colorName of COLOR_NAMES) {
    syncInstancedMesh(
      root,
      `${colorName}-bars`,
      metrics.connectorGeometry,
      colorName,
      pools[colorName].bars,
      counts[colorName].bars
    );
    syncInstancedMesh(
      root,
      `${colorName}-heads`,
      metrics.arrowGeometry,
      colorName,
      pools[colorName].heads,
      counts[colorName].heads
    );
  }
}

export function disposeArrowBatch(root) {
  for (const mesh of root.userData.batchMeshes.values()) {
    root.remove(mesh);
  }

  root.userData.batchMeshes.clear();
}

function syncInstancedMesh(root, key, geometry, colorName, matrices, count) {
  const meshes = root.userData.batchMeshes;
  let mesh = meshes.get(key);

  if (count === 0) {
    if (mesh) {
      mesh.count = 0;
      mesh.visible = false;
    }
    return;
  }

  if (!mesh || mesh.instanceMatrix.array.length < count * 16) {
    if (mesh) {
      root.remove(mesh);
    }

    mesh = new THREE.InstancedMesh(geometry, getArrowMaterial(colorName), Math.max(count, 16));
    mesh.frustumCulled = false;
    meshes.set(key, mesh);
    root.add(mesh);
  }

  for (let index = 0; index < count; index += 1) {
    mesh.setMatrixAt(index, matrices[index]);
  }

  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.visible = true;
}

function collectArrowInstances(arrow, gridSize, metrics, pool, counts) {
  const cells = getArrowCells(arrow);

  if (cells.length === 0) {
    return;
  }

  for (let index = 0; index < cells.length - 1; index += 1) {
    collectConnectorMatrices(cells[index], cells[index + 1], gridSize, metrics, pool, counts);
  }

  const headMatrix = nextMatrix(pool.heads, counts.heads);
  counts.heads += 1;
  writeHeadMatrix(headMatrix, cells[cells.length - 1], arrow.direction, gridSize);
}

function collectConnectorMatrices(startCell, endCell, gridSize, metrics, pool, counts) {
  if (startCell.face === endCell.face) {
    const start = getFaceLocalCoordinates(startCell.row, startCell.col, gridSize);
    const end = getFaceLocalCoordinates(endCell.row, endCell.col, gridSize);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const matrix = nextMatrix(pool.bars, counts.bars);
    counts.bars += 1;
    writeBarMatrix(
      matrix,
      startCell.face,
      (start.x + end.x) / 2,
      (start.y + end.y) / 2,
      Math.hypot(dx, dy) + metrics.connectorOverlap,
      Math.atan2(-dx, dy)
    );
    return;
  }

  if (writeEdgeStubMatrix(nextMatrix(pool.bars, counts.bars), startCell, endCell, gridSize, metrics)) {
    counts.bars += 1;
  }

  if (writeEdgeStubMatrix(nextMatrix(pool.bars, counts.bars), endCell, startCell, gridSize, metrics)) {
    counts.bars += 1;
  }
}

function nextMatrix(pool, index) {
  if (index < pool.length) {
    return pool[index];
  }

  const matrix = new THREE.Matrix4();
  pool.push(matrix);
  return matrix;
}

function writeEdgeStubMatrix(target, fromCell, towardCell, gridSize, metrics) {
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
    writeBarMatrix(
      target,
      fromCell.face,
      (local.x + edgeX) / 2,
      local.y,
      Math.abs(edgeX - local.x) + metrics.connectorOverlap,
      Math.atan2(-(edgeX - local.x), 0)
    );
    return true;
  }

  if (Math.abs(dy) > 0.001) {
    const edgeY = Math.sign(dy) * edgeLimit;
    writeBarMatrix(
      target,
      fromCell.face,
      local.x,
      (local.y + edgeY) / 2,
      Math.abs(edgeY - local.y) + metrics.connectorOverlap,
      Math.atan2(0, edgeY - local.y)
    );
    return true;
  }

  return false;
}

function writeBarMatrix(target, face, localX, localY, length, rotationZ) {
  const layout = FACE_LAYOUTS[face];
  _stub.position
    .set(0, 0, 0)
    .addScaledVector(layout.normal, CUBE_SIZE / 2)
    .addScaledVector(layout.right, localX)
    .addScaledVector(layout.up, localY);
  _stub.quaternion.copy(getFaceQuaternion(face));
  _stub.scale.set(1, 1, 1);
  _stub.updateMatrix();

  _bar.position.set(0, 0, PATH_SURFACE_OFFSET);
  _bar.rotation.set(0, 0, rotationZ);
  _bar.scale.set(1, length, 1);
  _bar.updateMatrix();

  target.multiplyMatrices(_stub.matrix, _bar.matrix);
}

function writeHeadMatrix(target, headCell, direction, gridSize) {
  getFacePositionInto(headCell.face, headCell.row, headCell.col, gridSize, _cellPos);
  _stub.position.copy(_cellPos);
  _stub.quaternion.copy(getFaceQuaternion(headCell.face));
  _stub.scale.set(1, 1, 1);
  _stub.updateMatrix();

  _headLocalQuat.setFromAxisAngle(_zAxis, getLocalRotation(direction));
  _bar.position.copy(_headOffset);
  _bar.quaternion.copy(_headLocalQuat);
  _bar.scale.set(1, 1, 1);
  _bar.updateMatrix();

  target.multiplyMatrices(_stub.matrix, _bar.matrix);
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
