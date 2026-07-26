import { PuzzleState } from "./puzzle.js";
import { validateLevel } from "./levels.js";

const FACES = ["front", "back", "right", "left", "top", "bottom"];
const DIRECTIONS = ["up", "down", "left", "right"];
const MAX_LEVEL_ATTEMPTS = 800;
const MAX_ARROW_ATTEMPTS = 160;

let randomLevelCount = 0;

export function generateRandomLevel(templateLevel, gridSize = templateLevel.gridSize) {
  for (let attempt = 0; attempt < MAX_LEVEL_ATTEMPTS; attempt += 1) {
    const level = createCandidateLevel(templateLevel, gridSize);

    try {
      validateLevel(level);
    } catch {
      continue;
    }

    if (isSolvable(level)) {
      return level;
    }
  }

  throw new Error(`Could not generate a solvable ${gridSize}x${gridSize} random level from "${templateLevel.name}".`);
}

function createCandidateLevel(templateLevel, gridSize) {
  const usedCells = new Set();
  const arrows = [];

  for (const [index, templateArrow] of templateLevel.arrows.entries()) {
    const length = Math.max(1, Math.min(templateArrow.cells.length, gridSize - 1));
    const arrow = createRandomArrow(index, templateArrow, length, gridSize, usedCells);

    arrows.push(arrow);
    for (const cell of arrow.cells) {
      usedCells.add(getCellKey(cell));
    }
  }

  randomLevelCount += 1;

  return {
    id: `random-${templateLevel.id}-${randomLevelCount}`,
    name: `Random ${gridSize}x${gridSize} ${templateLevel.name}`,
    gridSize,
    arrows
  };
}

function createRandomArrow(index, templateArrow, length, gridSize, usedCells) {
  for (let attempt = 0; attempt < MAX_ARROW_ATTEMPTS; attempt += 1) {
    const face = choose(FACES);
    const direction = choose(DIRECTIONS);
    const cells = createStraightPath(face, direction, length, gridSize);

    if (cells.every((cell) => !usedCells.has(getCellKey(cell)))) {
      return {
        id: `random-arrow-${index + 1}`,
        direction,
        color: templateArrow.color,
        cells
      };
    }
  }

  throw new Error("Could not place a random arrow without overlap.");
}

function createStraightPath(face, direction, length, gridSize) {
  switch (direction) {
    case "up": {
      const col = randomInt(gridSize);
      const headRow = randomInt(gridSize - length) + 1;
      return range(headRow, headRow + length - 1)
        .reverse()
        .map((row) => ({ face, row, col }));
    }
    case "down": {
      const col = randomInt(gridSize);
      const startRow = randomInt(gridSize - length);
      return range(startRow, startRow + length - 1).map((row) => ({ face, row, col }));
    }
    case "left": {
      const row = randomInt(gridSize);
      const headCol = randomInt(gridSize - length) + 1;
      return range(headCol, headCol + length - 1)
        .reverse()
        .map((col) => ({ face, row, col }));
    }
    case "right":
    default: {
      const row = randomInt(gridSize);
      const startCol = randomInt(gridSize - length);
      return range(startCol, startCol + length - 1).map((col) => ({ face, row, col }));
    }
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

function choose(items) {
  return items[randomInt(items.length)];
}

function randomInt(limit) {
  return Math.floor(Math.random() * limit);
}

function range(start, end) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}
