import * as THREE from "three";

export const CUBE_SIZE = 3.2;
export const FACE_OFFSET = CUBE_SIZE / 2;
export const GRID_SPACING = 0.92;

export const FACE_LAYOUTS = {
  front: {
    normal: new THREE.Vector3(0, 0, 1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0)
  },
  back: {
    normal: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(-1, 0, 0),
    up: new THREE.Vector3(0, 1, 0)
  },
  right: {
    normal: new THREE.Vector3(1, 0, 0),
    right: new THREE.Vector3(0, 0, -1),
    up: new THREE.Vector3(0, 1, 0)
  },
  left: {
    normal: new THREE.Vector3(-1, 0, 0),
    right: new THREE.Vector3(0, 0, 1),
    up: new THREE.Vector3(0, 1, 0)
  },
  top: {
    normal: new THREE.Vector3(0, 1, 0),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 0, -1)
  },
  bottom: {
    normal: new THREE.Vector3(0, -1, 0),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 0, 1)
  }
};

export function getFacePosition(face, row, col, gridSize) {
  const { x, y } = getFaceLocalCoordinates(row, col, gridSize);

  return getFacePositionFromLocal(face, x, y);
}

export function getFaceLocalCoordinates(row, col, gridSize) {
  const spacing = getGridSpacing(gridSize);

  return {
    x: (col - (gridSize - 1) / 2) * spacing,
    y: ((gridSize - 1) / 2 - row) * spacing
  };
}

export function getGridSpacing(gridSize) {
  if (gridSize <= 1) {
    return 0;
  }

  return CUBE_SIZE / gridSize;
}

export function getFacePositionFromLocal(face, x, y) {
  const layout = FACE_LAYOUTS[face];
  return new THREE.Vector3()
    .addScaledVector(layout.normal, FACE_OFFSET)
    .addScaledVector(layout.right, x)
    .addScaledVector(layout.up, y);
}

export function getFaceQuaternion(face) {
  const layout = FACE_LAYOUTS[face];
  const matrix = new THREE.Matrix4().makeBasis(layout.right, layout.up, layout.normal);
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

export function getArrowCells(arrow) {
  return arrow.cells ?? [{ face: arrow.face, row: arrow.row, col: arrow.col }];
}

export function getArrowHeadCell(arrow) {
  const cells = getArrowCells(arrow);
  return cells[cells.length - 1];
}

export function getWorldDirection(arrow) {
  const headCell = getArrowHeadCell(arrow);
  const layout = FACE_LAYOUTS[headCell.face];

  switch (arrow.direction) {
    case "up":
      return layout.up.clone().normalize();
    case "down":
      return layout.up.clone().multiplyScalar(-1).normalize();
    case "left":
      return layout.right.clone().multiplyScalar(-1).normalize();
    case "right":
      return layout.right.clone().normalize();
    default:
      return new THREE.Vector3();
  }
}

export function getLocalRotation(direction) {
  switch (direction) {
    case "right":
      return -Math.PI / 2;
    case "down":
      return Math.PI;
    case "left":
      return Math.PI / 2;
    case "up":
    default:
      return 0;
  }
}
