import * as THREE from "three";
import { CUBE_SIZE, FACE_LAYOUTS, getGridSpacing } from "./faceLayout.js";

const _box = new THREE.Box3(
  new THREE.Vector3(-CUBE_SIZE / 2, -CUBE_SIZE / 2, -CUBE_SIZE / 2),
  new THREE.Vector3(CUBE_SIZE / 2, CUBE_SIZE / 2, CUBE_SIZE / 2)
);
const _hitPoint = new THREE.Vector3();
const _local = new THREE.Vector3();

export function pickCellFromRay(ray, gridSize) {
  if (!ray.intersectBox(_box, _hitPoint)) {
    return null;
  }

  const face = getHitFace(_hitPoint);

  if (!face) {
    return null;
  }

  const layout = FACE_LAYOUTS[face];
  _local.copy(_hitPoint).addScaledVector(layout.normal, -CUBE_SIZE / 2);
  const localX = _local.dot(layout.right);
  const localY = _local.dot(layout.up);
  const spacing = getGridSpacing(gridSize);

  if (spacing <= 0) {
    return { face, row: 0, col: 0 };
  }

  const col = Math.round(localX / spacing + (gridSize - 1) / 2);
  const row = Math.round((gridSize - 1) / 2 - localY / spacing);

  if (row < 0 || row >= gridSize || col < 0 || col >= gridSize) {
    return null;
  }

  return { face, row, col };
}

function getHitFace(point) {
  const absX = Math.abs(point.x);
  const absY = Math.abs(point.y);
  const absZ = Math.abs(point.z);
  const half = CUBE_SIZE / 2;
  const edge = half * 0.98;

  if (absX >= absY && absX >= absZ && absX >= edge) {
    return point.x > 0 ? "right" : "left";
  }

  if (absY >= absX && absY >= absZ && absY >= edge) {
    return point.y > 0 ? "top" : "bottom";
  }

  if (absZ >= edge) {
    return point.z > 0 ? "front" : "back";
  }

  return null;
}
