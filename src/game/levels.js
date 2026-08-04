export const GRID_SIZE = 3;

const c = (face, row, col) => ({ face, row, col });
const CUBE_SIZE = 3.2;
const FACE_OFFSET = CUBE_SIZE / 2;
const GRID_SPACING = 0.92;
const FACE_LAYOUTS = {
  front: {
    normal: [0, 0, 1],
    right: [1, 0, 0],
    up: [0, 1, 0]
  },
  back: {
    normal: [0, 0, -1],
    right: [-1, 0, 0],
    up: [0, 1, 0]
  },
  right: {
    normal: [1, 0, 0],
    right: [0, 0, -1],
    up: [0, 1, 0]
  },
  left: {
    normal: [-1, 0, 0],
    right: [0, 0, 1],
    up: [0, 1, 0]
  },
  top: {
    normal: [0, 1, 0],
    right: [1, 0, 0],
    up: [0, 0, -1]
  },
  bottom: {
    normal: [0, -1, 0],
    right: [1, 0, 0],
    up: [0, 0, 1]
  }
};

export const levels = [
  {
    id: "easy-paths",
    name: "Easy Paths",
    gridSize: GRID_SIZE,
    arrows: [
      {
        id: "easy-red-bend",
        direction: "down",
        color: "red",
        cells: [c("top", 0, 2), c("top", 0, 1), c("top", 1, 1), c("top", 1, 2)]
      },
      {
        id: "easy-front-exit",
        direction: "right",
        cells: [c("front", 2, 2), c("front", 2, 1), c("front", 1, 1), c("front", 1, 2)]
      },
      { id: "easy-top-turn", direction: "left", cells: [c("top", 2, 1), c("top", 2, 0)] },
      { id: "easy-right-short", direction: "up", cells: [c("right", 2, 1), c("right", 1, 1), c("right", 1, 0), c("right", 0, 0)] },
      { id: "easy-left-hook", direction: "down", cells: [c("left", 0, 2), c("left", 1, 2), c("left", 1, 1), c("left", 2, 1)] },
      { id: "easy-bottom-run", direction: "left", cells: [c("bottom", 2, 2), c("bottom", 2, 1), c("bottom", 1, 1), c("bottom", 1, 0)] },
      { id: "easy-back-one", direction: "down", cells: [c("back", 0, 2), c("back", 1, 2), c("back", 1, 1)] },
      { id: "easy-back-bend", direction: "up", cells: [c("back", 2, 0), c("back", 1, 0)] }
    ]
  },
  {
    id: "medium-wraps",
    name: "Medium Wraps",
    gridSize: GRID_SIZE,
    arrows: [
      {
        id: "medium-red-corner",
        direction: "right",
        color: "red",
        cells: [c("front", 0, 0), c("front", 0, 1), c("front", 0, 2), c("right", 0, 0)]
      },
      { id: "medium-front-lock", direction: "right", cells: [c("front", 2, 0), c("front", 2, 1), c("front", 1, 1), c("front", 1, 2)] },
      { id: "medium-top-zig", direction: "down", cells: [c("top", 0, 0), c("top", 1, 0), c("top", 1, 1)] },
      { id: "medium-right-drop", direction: "down", cells: [c("right", 0, 2), c("right", 1, 2), c("right", 1, 1), c("right", 2, 1), c("right", 2, 2)] },
      { id: "medium-back-lane", direction: "left", cells: [c("back", 2, 2), c("back", 2, 1), c("back", 2, 0)] },
      {
        id: "medium-left-bottom",
        direction: "up",
        cells: [c("left", 2, 0), c("left", 2, 1), c("bottom", 2, 0), c("bottom", 1, 0)]
      },
      { id: "medium-bottom-hook", direction: "right", cells: [c("bottom", 0, 2), c("bottom", 0, 1), c("bottom", 1, 1), c("bottom", 1, 2)] },
      { id: "medium-back-short", direction: "up", cells: [c("back", 1, 1), c("back", 0, 1)] },
      { id: "medium-left-short", direction: "right", cells: [c("left", 0, 0), c("left", 1, 0), c("left", 1, 1)] }
    ]
  },
  {
    id: "hard-six-face",
    name: "Hard Six-Face Path",
    gridSize: GRID_SIZE,
    arrows: [
      {
        id: "hard-red-six-face",
        direction: "right",
        color: "red",
        cells: [
          c("front", 2, 0),
          c("front", 1, 0),
          c("front", 1, 1),
          c("front", 0, 1),
          c("top", 2, 1),
          c("top", 2, 2),
          c("right", 0, 0),
          c("right", 1, 0),
          c("right", 1, 1),
          c("back", 1, 1),
          c("left", 1, 1),
          c("bottom", 1, 0)
        ]
      },
      { id: "hard-front-wall", direction: "right", cells: [c("front", 1, 2)] },
      { id: "hard-front-key", direction: "right", cells: [c("front", 0, 2)] },
      { id: "hard-top-crook", direction: "left", cells: [c("top", 0, 2), c("top", 0, 1), c("top", 1, 1)] },
      { id: "hard-right-crook", direction: "down", cells: [c("right", 2, 2), c("right", 2, 1), c("right", 2, 0)] },
      { id: "hard-back-crook", direction: "left", cells: [c("back", 0, 2), c("back", 0, 1), c("back", 0, 0)] },
      { id: "hard-left-drop", direction: "down", cells: [c("left", 0, 2), c("left", 1, 2), c("left", 2, 2)] },

      { id: "hard-bottom-snake", direction: "up", cells: [c("bottom", 2, 2), c("bottom", 1, 2), c("bottom", 1, 1), c("bottom", 0, 1)] },
      { id: "hard-bottom-key", direction: "left", cells: [c("bottom", 2, 1), c("bottom", 2, 0)] },

      { id: "hard-back-key", direction: "up", cells: [c("back", 2, 1), c("back", 2, 0)] },
      { id: "hard-left-key", direction: "left", cells: [c("left", 0, 1), c("left", 0, 0)] },
      { id: "hard-top-key", direction: "left", cells: [c("top", 2, 0)] }
    ]
  }
];

validateLevels(levels);

export function validateLevel(level) {
  const occupiedCells = new Map();
  const overlaps = [];

  for (const arrow of level.arrows) {
    for (const cell of getArrowPathCells(arrow, level.gridSize)) {
      const key = getCellKey(cell);
      const occupyingArrowId = occupiedCells.get(key);

      if (occupyingArrowId) {
        overlaps.push(`${key} is used by ${occupyingArrowId} and ${arrow.id}`);
        continue;
      }

      occupiedCells.set(key, arrow.id);
    }
  }

  if (overlaps.length > 0) {
    throw new Error(`Level "${level.id}" has overlapping arrows: ${overlaps.join("; ")}`);
  }
}

function validateLevels(levelsToValidate) {
  for (const level of levelsToValidate) {
    validateLevel(level);
  }
}

function getCellKey(cell) {
  return `${cell.face}:${cell.row}:${cell.col}`;
}

function getArrowPathCells(arrow, gridSize) {
  const cells = [...arrow.cells];

  for (let index = 0; index < arrow.cells.length - 1; index += 1) {
    const startCell = arrow.cells[index];
    const endCell = arrow.cells[index + 1];

    if (startCell.face === endCell.face) {
      cells.push(...getSameFacePathCells(startCell, endCell));
      continue;
    }

    cells.push(...getCrossFaceStubCells(startCell, endCell, gridSize));
    cells.push(...getCrossFaceStubCells(endCell, startCell, gridSize));
  }

  return [...new Map(cells.map((cell) => [getCellKey(cell), cell])).values()];
}

function getSameFacePathCells(startCell, endCell) {
  if (startCell.row === endCell.row) {
    return getRange(startCell.col, endCell.col).map((col) => ({
      face: startCell.face,
      row: startCell.row,
      col
    }));
  }

  if (startCell.col === endCell.col) {
    return getRange(startCell.row, endCell.row).map((row) => ({
      face: startCell.face,
      row,
      col: startCell.col
    }));
  }

  return [];
}

function getCrossFaceStubCells(fromCell, towardCell, gridSize) {
  const projected = subtractVectors(
    getFacePosition(towardCell, gridSize),
    getFacePosition(fromCell, gridSize)
  );
  const layout = FACE_LAYOUTS[fromCell.face];
  const dx = dot(projected, layout.right);
  const dy = dot(projected, layout.up);

  if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.001) {
    const edgeCol = dx > 0 ? gridSize - 1 : 0;

    return getRange(fromCell.col, edgeCol).map((col) => ({
      face: fromCell.face,
      row: fromCell.row,
      col
    }));
  }

  if (Math.abs(dy) > 0.001) {
    const edgeRow = dy > 0 ? 0 : gridSize - 1;

    return getRange(fromCell.row, edgeRow).map((row) => ({
      face: fromCell.face,
      row,
      col: fromCell.col
    }));
  }

  return [];
}

function getFacePosition(cell, gridSize) {
  const layout = FACE_LAYOUTS[cell.face];
  const spacing = getGridSpacing(gridSize);
  const localX = (cell.col - (gridSize - 1) / 2) * spacing;
  const localY = ((gridSize - 1) / 2 - cell.row) * spacing;

  return addVectors(
    addVectors(scaleVector(layout.normal, FACE_OFFSET), scaleVector(layout.right, localX)),
    scaleVector(layout.up, localY)
  );
}

function getGridSpacing(gridSize) {
  if (gridSize <= 1) {
    return 0;
  }

  return CUBE_SIZE / gridSize;
}

function getRange(start, end) {
  const min = Math.min(start, end);
  const max = Math.max(start, end);
  return Array.from({ length: max - min + 1 }, (_, index) => min + index);
}

function addVectors(a, b) {
  return a.map((value, index) => value + b[index]);
}

function subtractVectors(a, b) {
  return a.map((value, index) => value - b[index]);
}

function scaleVector(vector, scalar) {
  return vector.map((value) => value * scalar);
}

function dot(a, b) {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}
