import { DIRECTION_DELTAS, PuzzleState } from "./puzzle.js";
import { validateLevel } from "./levels.js";

const FACES = ["front", "back", "right", "left", "top", "bottom"];
const DIRECTIONS = ["up", "down", "left", "right"];
const OPPOSITE_DIRECTION = {
  up: "down",
  down: "up",
  left: "right",
  right: "left"
};

const DIFFICULTY_PROFILES = {
  "easy-paths": {
    minLength: 2,
    maxLength: 4,
    maxTurns: 1,
    maxWraps: 1,
    shapeWeights: { turn: 0.75, wrap: 0.25 },
    shapedArrowBase: 4,
    shapedArrowPerCell: 0.35,
    shapedArrowMax: 14,
    maxLineSegments: 2
  },
  "medium-wraps": {
    minLength: 2,
    maxLength: 6,
    maxTurns: 2,
    maxWraps: 2,
    shapeWeights: { turn: 0.55, wrap: 0.45 },
    shapedArrowBase: 6,
    shapedArrowPerCell: 0.7,
    shapedArrowMax: 28,
    maxLineSegments: 4
  },
  "hard-six-face": {
    minLength: 3,
    maxLength: 10,
    maxTurns: 4,
    maxWraps: 4,
    shapeWeights: { turn: 0.4, wrap: 0.6 },
    shapedArrowBase: 8,
    shapedArrowPerCell: 1.1,
    shapedArrowMax: 48,
    maxLineSegments: 8
  }
};

const ARROW_COLORS = ["black", "red", "blue", "orange"];
const DEFAULT_PROFILE = DIFFICULTY_PROFILES["medium-wraps"];

let randomLevelCount = 0;

export function generateRandomLevel(templateLevel, gridSize = templateLevel.gridSize) {
  const profile = getDifficultyProfile(templateLevel, gridSize);
  const levelAttempts = gridSize >= 16 ? 2 : 4;

  for (let attempt = 0; attempt < levelAttempts; attempt += 1) {
    try {
      const level = createCandidateLevel(templateLevel, gridSize, profile);
      validateLevel(level);

      // Strip packing + exit-first shaped arrows are solvable by construction.
      // Keep an explicit solver only on tiny boards.
      if (gridSize > 6 || isSolvable(level)) {
        return level;
      }
    } catch {
      // Retry with a fresh candidate board.
    }
  }

  throw new Error(`Could not generate a solvable ${gridSize}x${gridSize} random level from "${templateLevel.name}".`);
}

function createCandidateLevel(templateLevel, gridSize, profile) {
  const occupiedCells = new Set();
  const arrows = [];
  const templateColors = templateLevel.arrows.map((arrow) => arrow.color).filter(Boolean);
  const colors = templateColors.length > 0 ? templateColors : ARROW_COLORS;

  // Sprinkle a bounded number of turns/wraps, then fill the cube with fast edge strips.
  placeShapedArrows(gridSize, profile, occupiedCells, arrows, colors);
  packCubeWithEdgeStrips(gridSize, profile, occupiedCells, arrows, colors);

  if (arrows.length === 0) {
    throw new Error("Could not place any constructive random arrows.");
  }

  randomLevelCount += 1;

  return {
    id: `random-${templateLevel.id}-${randomLevelCount}`,
    name: `Random ${gridSize}x${gridSize} ${templateLevel.name}`,
    gridSize,
    arrows
  };
}

function placeShapedArrows(gridSize, profile, occupiedCells, arrows, colors) {
  const budget = getShapedArrowBudget(profile, gridSize);
  let failures = 0;
  const maxFailures = budget * 2;

  while (arrows.length < budget && failures < maxFailures) {
    const shape = chooseShape(profile);
    const length = chooseShapedLength(profile, gridSize, shape);
    const placed =
      shape === "wrap"
        ? createWrapPath(length, gridSize, occupiedCells)
        : createTurnPath(length, gridSize, occupiedCells);

    if (!placed || !pathHasShape(placed.cells, shape)) {
      failures += 1;
      continue;
    }

    failures = 0;
    arrows.push({
      id: `random-arrow-${arrows.length + 1}`,
      direction: placed.direction,
      color: colors[arrows.length % colors.length],
      cells: cloneCells(placed.cells)
    });

    for (const cell of placed.cells) {
      occupiedCells.add(getCellKey(cell));
    }
  }
}

function getShapedArrowBudget(profile, gridSize) {
  return Math.min(
    profile.shapedArrowMax,
    Math.round(profile.shapedArrowBase + gridSize * profile.shapedArrowPerCell)
  );
}

function chooseShape(profile) {
  const weights = profile.shapeWeights ?? { turn: 1, wrap: 0 };
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let threshold = Math.random() * total;

  for (const [shape, weight] of entries) {
    threshold -= weight;

    if (threshold <= 0) {
      return shape;
    }
  }

  return "turn";
}

function chooseShapedLength(profile, gridSize, shape) {
  const shapeMin = shape === "wrap" ? 4 : 3;
  const minLength = Math.max(shapeMin, profile.minLength);
  const maxLength = Math.max(minLength, Math.min(profile.maxLength, Math.max(gridSize, shapeMin + 2)));
  return minLength + randomInt(maxLength - minLength + 1);
}

function pathHasShape(cells, shape) {
  let turns = 0;
  let wraps = 0;

  for (let index = 1; index < cells.length; index += 1) {
    if (cells[index].face !== cells[index - 1].face) {
      wraps += 1;
    }
  }

  for (let index = 1; index < cells.length - 1; index += 1) {
    const previous = cells[index - 1];
    const current = cells[index];
    const next = cells[index + 1];

    if (previous.face !== current.face || current.face !== next.face) {
      continue;
    }

    const incoming = { row: current.row - previous.row, col: current.col - previous.col };
    const outgoing = { row: next.row - current.row, col: next.col - current.col };

    if (incoming.row !== outgoing.row || incoming.col !== outgoing.col) {
      turns += 1;
    }
  }

  if (shape === "wrap") {
    return wraps > 0;
  }

  if (shape === "turn") {
    return turns > 0 || wraps > 0;
  }

  return true;
}

function packCubeWithEdgeStrips(gridSize, profile, occupiedCells, arrows, colors) {
  for (const face of shuffle(FACES)) {
    // Pack rows, then leftover columns, so shaped-arrow holes still get filled.
    for (let row = 0; row < gridSize; row += 1) {
      packLineSegments({
        face,
        fixed: row,
        axis: "col",
        gridSize,
        profile,
        occupiedCells,
        arrows,
        colors
      });
    }

    for (let col = 0; col < gridSize; col += 1) {
      packLineSegments({
        face,
        fixed: col,
        axis: "row",
        gridSize,
        profile,
        occupiedCells,
        arrows,
        colors
      });
    }
  }
}

function packLineSegments({ face, fixed, axis, gridSize, profile, occupiedCells, arrows, colors }) {
  const freeRuns = listFreeRunsOnLine({ face, fixed, axis, gridSize, occupiedCells });

  for (const run of freeRuns) {
    const exitAtEnd = run.end === gridSize - 1;
    const exitAtStart = run.start === 0;

    if (!exitAtEnd && !exitAtStart) {
      continue;
    }

    const preferEnd = exitAtEnd && (!exitAtStart || Math.random() < 0.5);
    const segments = splitRangeIntoSegments(run.start, run.end, profile);

    for (const segment of preferEnd ? segments : [...segments].reverse()) {
      const cells = [];

      for (let index = segment.start; index <= segment.end; index += 1) {
        cells.push(axis === "col" ? { face, row: fixed, col: index } : { face, row: index, col: fixed });
      }

      if (cells.length === 0) {
        continue;
      }

      const direction =
        axis === "col" ? (preferEnd ? "right" : "left") : preferEnd ? "down" : "up";
      const orderedCells = preferEnd ? cells : [...cells].reverse();
      const headCell = orderedCells[orderedCells.length - 1];

      if (!isExitRayClear(headCell, direction, gridSize, occupiedCells)) {
        continue;
      }

      arrows.push({
        id: `random-arrow-${arrows.length + 1}`,
        direction,
        color: colors[arrows.length % colors.length],
        cells: orderedCells
      });

      for (const cell of orderedCells) {
        occupiedCells.add(getCellKey(cell));
      }
    }
  }
}

function listFreeRunsOnLine({ face, fixed, axis, gridSize, occupiedCells }) {
  const runs = [];
  let start = null;

  for (let index = 0; index < gridSize; index += 1) {
    const cell = axis === "col" ? { face, row: fixed, col: index } : { face, row: index, col: fixed };
    const free = !occupiedCells.has(getCellKey(cell));

    if (free && start === null) {
      start = index;
    } else if (!free && start !== null) {
      runs.push({ start, end: index - 1 });
      start = null;
    }
  }

  if (start !== null) {
    runs.push({ start, end: gridSize - 1 });
  }

  return runs;
}

function splitRangeIntoSegments(rangeStart, rangeEnd, profile) {
  const length = rangeEnd - rangeStart + 1;

  if (length <= 0) {
    return [];
  }

  const maxSegments = Math.max(1, Math.min(length, profile.maxLineSegments ?? 3));
  const segmentCount = 1 + randomInt(maxSegments);
  const cuts = new Set([rangeStart, rangeEnd + 1]);

  while (cuts.size < segmentCount + 1) {
    cuts.add(rangeStart + 1 + randomInt(Math.max(1, length - 1)));
  }

  const points = [...cuts].sort((left, right) => left - right);
  const segments = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1] - 1;

    if (end >= start) {
      segments.push({ start, end });
    }
  }

  return segments;
}

function createTurnPath(length, gridSize, occupiedCells) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const head = pickExitHead(gridSize, occupiedCells);

    if (!head) {
      return null;
    }

    const inward = OPPOSITE_DIRECTION[head.direction];
    const turnDirections = DIRECTIONS.filter(
      (direction) => direction !== inward && direction !== head.direction
    );
    const firstLeg = Math.max(1, Math.min(length - 2, 1 + randomInt(Math.max(1, Math.floor(length / 2)))));
    const secondLeg = Math.max(1, length - firstLeg - 1);

    for (const turnDirection of shuffle(turnDirections)) {
      const used = new Set([getCellKey(head.cell)]);
      const firstCells = walkSameFace(head.cell, inward, firstLeg, gridSize, occupiedCells, used);

      if (firstCells.length < firstLeg) {
        continue;
      }

      const corner = firstCells[firstCells.length - 1];
      const secondCells = walkSameFace(corner, turnDirection, secondLeg, gridSize, occupiedCells, used);

      if (secondCells.length < 1) {
        continue;
      }

      const cells = [...secondCells.slice().reverse(), ...firstCells.slice().reverse(), head.cell];

      if (pathHasShape(cells, "turn")) {
        return { cells, direction: head.direction };
      }
    }
  }

  return null;
}

function createWrapPath(length, gridSize, occupiedCells) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const head = pickExitHead(gridSize, occupiedCells);

    if (!head) {
      return null;
    }

    const inward = OPPOSITE_DIRECTION[head.direction];
    const sideDirections = DIRECTIONS.filter(
      (direction) => direction !== inward && direction !== head.direction
    );
    const beforeWrap = Math.max(1, Math.min(length - 3, 1 + randomInt(Math.max(1, Math.floor(length / 3)))));
    const afterWrap = Math.max(1, length - beforeWrap - 2);

    for (const sideDirection of shuffle(sideDirections)) {
      const used = new Set([getCellKey(head.cell)]);
      const inwardCells = walkSameFace(head.cell, inward, beforeWrap, gridSize, occupiedCells, used);

      if (inwardCells.length < 1) {
        continue;
      }

      let cursor = inwardCells[inwardCells.length - 1];
      const approach = [];

      while (true) {
        const next = stepSameFace(cursor, sideDirection, gridSize);

        if (!next) {
          break;
        }

        const key = getCellKey(next);

        if (used.has(key) || occupiedCells.has(key)) {
          approach.length = 0;
          break;
        }

        approach.push(next);
        used.add(key);
        cursor = next;
      }

      if (approach.length === 0 && !wrapToAdjacentFace(cursor, sideDirection, gridSize)) {
        continue;
      }

      const wrapStep = stepAcrossSurface(cursor, sideDirection, gridSize);

      if (!wrapStep?.wrapped) {
        continue;
      }

      const wrapKey = getCellKey(wrapStep.cell);

      if (used.has(wrapKey) || occupiedCells.has(wrapKey)) {
        continue;
      }

      used.add(wrapKey);
      const continueDirection = inferGrowDirectionAfterWrap(cursor, wrapStep.cell, sideDirection, gridSize);
      const farCells = walkSameFace(
        wrapStep.cell,
        continueDirection,
        afterWrap,
        gridSize,
        occupiedCells,
        used
      );

      const cells = [
        ...farCells.slice().reverse(),
        wrapStep.cell,
        ...approach.slice().reverse(),
        ...inwardCells.slice().reverse(),
        head.cell
      ];

      if (pathHasShape(cells, "wrap") && cells.length >= 3) {
        return { cells, direction: head.direction };
      }
    }
  }

  return null;
}

function walkSameFace(startCell, direction, steps, gridSize, occupiedCells, used) {
  const cells = [];
  let cursor = startCell;

  for (let index = 0; index < steps; index += 1) {
    const next = stepSameFace(cursor, direction, gridSize);

    if (!next) {
      break;
    }

    const key = getCellKey(next);

    if (used.has(key) || occupiedCells.has(key)) {
      break;
    }

    cells.push(next);
    used.add(key);
    cursor = next;
  }

  return cells;
}

function inferGrowDirectionAfterWrap(fromCell, toCell, requestedDirection, gridSize) {
  for (const direction of DIRECTIONS) {
    const previous = stepAcrossSurface(toCell, OPPOSITE_DIRECTION[direction], gridSize)?.cell;

    if (previous && cellsMatch(previous, fromCell)) {
      return direction;
    }
  }

  return requestedDirection;
}

function pickExitHead(gridSize, occupiedCells) {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const head = makeOutwardEdgeHead(randomEdgeCell(gridSize), gridSize, occupiedCells);

    if (head) {
      return head;
    }
  }

  return null;
}

function makeOutwardEdgeHead(cell, gridSize, occupiedCells) {
  if (occupiedCells.has(getCellKey(cell))) {
    return null;
  }

  const outwardDirections = getOutwardDirections(cell, gridSize).filter((direction) =>
    isExitRayClear(cell, direction, gridSize, occupiedCells)
  );

  if (outwardDirections.length === 0) {
    return null;
  }

  return {
    cell,
    direction: choose(outwardDirections)
  };
}

function getOutwardDirections(cell, gridSize) {
  const last = gridSize - 1;
  const directions = [];

  if (cell.row === 0) {
    directions.push("up");
  }

  if (cell.row === last) {
    directions.push("down");
  }

  if (cell.col === 0) {
    directions.push("left");
  }

  if (cell.col === last) {
    directions.push("right");
  }

  return directions;
}

function randomEdgeCell(gridSize) {
  const face = choose(FACES);
  const edge = choose(["row0", "rowLast", "col0", "colLast"]);
  const last = gridSize - 1;

  switch (edge) {
    case "row0":
      return { face, row: 0, col: randomInt(gridSize) };
    case "rowLast":
      return { face, row: last, col: randomInt(gridSize) };
    case "col0":
      return { face, row: randomInt(gridSize), col: 0 };
    case "colLast":
    default:
      return { face, row: randomInt(gridSize), col: last };
  }
}

function getDifficultyProfile(templateLevel, gridSize) {
  const base = DIFFICULTY_PROFILES[templateLevel.id] ?? DEFAULT_PROFILE;
  const scaledMaxLength = Math.min(
    Math.max(base.maxLength, Math.floor(gridSize * 0.45)),
    Math.max(base.minLength, gridSize)
  );

  return {
    ...base,
    maxLength: scaledMaxLength,
    maxWraps: Math.min(base.maxWraps, Math.max(1, Math.floor(gridSize / 3)))
  };
}

function isExitRayClear(headCell, direction, gridSize, occupiedCells) {
  let current = headCell;

  while (true) {
    const next = stepSameFace(current, direction, gridSize);

    if (!next) {
      return true;
    }

    if (occupiedCells.has(getCellKey(next))) {
      return false;
    }

    current = next;
  }
}

function stepSameFace(cell, direction, gridSize) {
  const delta = DIRECTION_DELTAS[direction];
  const next = {
    face: cell.face,
    row: cell.row + delta.row,
    col: cell.col + delta.col
  };

  return isOutsideGrid(next, gridSize) ? null : next;
}

function stepAcrossSurface(cell, direction, gridSize) {
  const sameFace = stepSameFace(cell, direction, gridSize);

  if (sameFace) {
    return {
      cell: sameFace,
      wrapped: false
    };
  }

  const wrapped = wrapToAdjacentFace(cell, direction, gridSize);

  if (!wrapped) {
    return null;
  }

  return {
    cell: wrapped,
    wrapped: true
  };
}

function wrapToAdjacentFace(cell, direction, gridSize) {
  const last = gridSize - 1;
  const { face, row, col } = cell;

  switch (face) {
    case "front":
      if (direction === "right" && col === last) {
        return { face: "right", row, col: 0 };
      }
      if (direction === "left" && col === 0) {
        return { face: "left", row, col: last };
      }
      if (direction === "up" && row === 0) {
        return { face: "top", row: last, col };
      }
      if (direction === "down" && row === last) {
        return { face: "bottom", row: 0, col };
      }
      return null;
    case "back":
      if (direction === "right" && col === last) {
        return { face: "left", row, col: 0 };
      }
      if (direction === "left" && col === 0) {
        return { face: "right", row, col: last };
      }
      if (direction === "up" && row === 0) {
        return { face: "top", row: 0, col: last - col };
      }
      if (direction === "down" && row === last) {
        return { face: "bottom", row: last, col: last - col };
      }
      return null;
    case "right":
      if (direction === "right" && col === last) {
        return { face: "back", row, col: 0 };
      }
      if (direction === "left" && col === 0) {
        return { face: "front", row, col: last };
      }
      if (direction === "up" && row === 0) {
        return { face: "top", row: last - col, col: last };
      }
      if (direction === "down" && row === last) {
        return { face: "bottom", row: col, col: last };
      }
      return null;
    case "left":
      if (direction === "right" && col === last) {
        return { face: "front", row, col: 0 };
      }
      if (direction === "left" && col === 0) {
        return { face: "back", row, col: last };
      }
      if (direction === "up" && row === 0) {
        return { face: "top", row: col, col: 0 };
      }
      if (direction === "down" && row === last) {
        return { face: "bottom", row: last - col, col: 0 };
      }
      return null;
    case "top":
      if (direction === "right" && col === last) {
        return { face: "right", row: 0, col: last - row };
      }
      if (direction === "left" && col === 0) {
        return { face: "left", row: 0, col: row };
      }
      if (direction === "up" && row === 0) {
        return { face: "back", row: 0, col: last - col };
      }
      if (direction === "down" && row === last) {
        return { face: "front", row: 0, col };
      }
      return null;
    case "bottom":
      if (direction === "right" && col === last) {
        return { face: "right", row: last, col: row };
      }
      if (direction === "left" && col === 0) {
        return { face: "left", row: last, col: last - row };
      }
      if (direction === "up" && row === 0) {
        return { face: "front", row: last, col };
      }
      if (direction === "down" && row === last) {
        return { face: "back", row: last, col: last - col };
      }
      return null;
    default:
      return null;
  }
}

function isSolvable(level) {
  const puzzle = new PuzzleState(level);
  let freedAnyArrow = true;

  while (!puzzle.isWon && freedAnyArrow) {
    freedAnyArrow = false;

    for (const arrow of puzzle.getActiveArrows()) {
      const result = puzzle.tryFreeArrow(arrow.id);

      if (result.status === "freed") {
        freedAnyArrow = true;
        break;
      }
    }
  }

  return puzzle.isWon;
}

function getCellKey(cell) {
  return `${cell.face}:${cell.row}:${cell.col}`;
}

function cellsMatch(a, b) {
  return Boolean(a && b && a.face === b.face && a.row === b.row && a.col === b.col);
}

function cloneCells(cells) {
  return cells.map((cell) => ({ ...cell }));
}

function isOutsideGrid(cell, gridSize) {
  return cell.row < 0 || cell.row >= gridSize || cell.col < 0 || cell.col >= gridSize;
}

function choose(items) {
  return items[randomInt(items.length)];
}

function shuffle(items) {
  const clone = [...items];

  for (let index = clone.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [clone[index], clone[swapIndex]] = [clone[swapIndex], clone[index]];
  }

  return clone;
}

function randomInt(limit) {
  return Math.floor(Math.random() * limit);
}
