import { getArrowCells } from "../render/faceLayout.js";

export const DIRECTION_DELTAS = {
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 }
};

export class PuzzleState {
  constructor(level) {
    this.level = level;
    this.reset();
  }

  reset() {
    this.moves = 0;
    this.arrows = new Map(
      this.level.arrows.map((arrow) => [
        arrow.id,
        normalizeArrow(arrow)
      ])
    );
  }

  getActiveArrows() {
    return [...this.arrows.values()].filter((arrow) => arrow.active);
  }

  getArrow(id) {
    return this.arrows.get(id);
  }

  get remaining() {
    return this.getActiveArrows().length;
  }

  get isWon() {
    return this.remaining === 0;
  }

  tryFreeArrow(id) {
    const arrow = this.arrows.get(id);

    if (!arrow || !arrow.active) {
      return { status: "ignored" };
    }

    let steps = 0;
    let blockers = [];
    const frames = [];
    const originalCells = cloneCells(arrow.cells);

    while (arrow.active) {
      const nextCell = getNextCell(arrow, this.level.gridSize);
      blockers = this.getBlockers(arrow, nextCell);

      if (blockers.length > 0) {
        break;
      }

      moveSnakeOneStep(arrow, nextCell, this.level.gridSize);
      steps += 1;
      frames.push(cloneCells(arrow.cells));
    }

    if (steps === 0) {
      return {
        status: "blocked",
        arrow,
        blockers
      };
    }

    if (arrow.active) {
      const returnFrames = [...frames, ...frames.slice(0, -1).reverse(), originalCells];
      restoreArrowCells(arrow, originalCells);

      return {
        status: "returned",
        arrow,
        steps,
        frames: returnFrames,
        blockers
      };
    }

    this.moves += 1;

    return {
      status: "freed",
      arrow,
      steps,
      frames,
      won: this.isWon
    };
  }

  getBlockers(arrow, nextCell = getNextCell(arrow, this.level.gridSize)) {
    if (!nextCell || isOutsideGrid(nextCell, this.level.gridSize)) {
      return [];
    }

    const blockers = new Map();
    const nextKey = getCellKey(nextCell);
    const tailKey = getCellKey(arrow.cells[0]);

    for (const candidate of this.getActiveArrows()) {
      for (const candidateCell of getArrowCells(candidate)) {
        const candidateKey = getCellKey(candidateCell);

        if (candidate.id === arrow.id && candidateKey === tailKey) {
          continue;
        }

        if (candidateKey === nextKey) {
          blockers.set(candidate.id, candidate);
        }
      }
    }

    return [...blockers.values()];
  }
}

function normalizeArrow(arrow) {
  const cells = getArrowCells(arrow).map((cell) => ({ ...cell }));

  const normalized = {
    ...arrow,
    cells,
    active: true
  };

  updateHeadFields(normalized);
  return normalized;
}

function getNextCell(arrow, gridSize) {
  const delta = DIRECTION_DELTAS[arrow.direction];
  const headCell = arrow.cells[arrow.cells.length - 1];

  if (!delta || !headCell) {
    return null;
  }

  const next = {
    face: headCell.face,
    row: headCell.row + delta.row,
    col: headCell.col + delta.col
  };

  return next;
}

function moveSnakeOneStep(arrow, nextCell, gridSize) {
  arrow.cells = arrow.cells.slice(1);

  if (nextCell) {
    arrow.cells.push(nextCell);
  }

  if (arrow.cells.length === 0 || arrow.cells.every((cell) => isOutsideGrid(cell, gridSize))) {
    arrow.active = false;
    return;
  }

  updateHeadFields(arrow);
}

function updateHeadFields(arrow) {
  const headCell = arrow.cells[arrow.cells.length - 1];

  if (!headCell) {
    return;
  }

  arrow.face = headCell.face;
  arrow.row = headCell.row;
  arrow.col = headCell.col;
}

function restoreArrowCells(arrow, cells) {
  arrow.cells = cloneCells(cells);
  arrow.active = true;
  updateHeadFields(arrow);
}

function getCellKey(cell) {
  return `${cell.face}:${cell.row}:${cell.col}`;
}

function cloneCells(cells) {
  return cells.map((cell) => ({ ...cell }));
}

function isOutsideGrid(cell, gridSize) {
  return cell.row < 0 || cell.row >= gridSize || cell.col < 0 || cell.col >= gridSize;
}
