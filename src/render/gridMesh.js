import * as THREE from "three";
import { FACE_LAYOUTS, FACE_OFFSET, getGridSpacing, getFaceQuaternion } from "./faceLayout.js";

const GRID_LINE_OFFSET = 0.001;

export function createGridMesh(gridSize) {
  const group = new THREE.Group();
  const material = new THREE.LineBasicMaterial({
    color: 0x63d7ff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });

  for (const face of Object.keys(FACE_LAYOUTS)) {
    const faceGrid = createFaceGrid(face, gridSize, material);
    group.add(faceGrid);
  }

  return group;
}

function createFaceGrid(face, gridSize, material) {
  const spacing = getGridSpacing(gridSize);
  const min = -(gridSize * spacing) / 2;
  const max = (gridSize * spacing) / 2;
  const positions = [];

  for (let index = 0; index <= gridSize; index += 1) {
    const offset = min + index * spacing;

    positions.push(offset, min, GRID_LINE_OFFSET, offset, max, GRID_LINE_OFFSET);
    positions.push(min, offset, GRID_LINE_OFFSET, max, offset, GRID_LINE_OFFSET);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

  const lines = new THREE.LineSegments(geometry, material);
  lines.position.copy(FACE_LAYOUTS[face].normal.clone().multiplyScalar(FACE_OFFSET));
  lines.quaternion.copy(getFaceQuaternion(face));

  return lines;
}
