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
    minSegment: 3,
    maxSegmentsPerBand: 2,
    tallBandChance: 0.72,
    deepBandChance: 0.24,
    leftoverBendChance: 0.82,
    shapeWeights: {
      L: 0.08,
      U: 0.12,
      C: 0.08,
      hairpin: 0.12,
      S: 0.1,
      Z: 0.22,
      meander: 0.26,
      spiral: 0.1,
      P: 0.04,
      G: 0.04,
      tallC: 0.06,
      coil: 0.02,
      zigzag: 0.08,
      wrap: 0.12
    }
  },
  "medium-wraps": {
    minSegment: 3,
    maxSegmentsPerBand: 3,
    tallBandChance: 0.86,
    deepBandChance: 0.36,
    leftoverBendChance: 0.9,
    shapeWeights: {
      L: 0.04,
      U: 0.08,
      C: 0.08,
      hairpin: 0.1,
      S: 0.12,
      Z: 0.24,
      meander: 0.36,
      spiral: 0.18,
      P: 0.08,
      G: 0.08,
      tallC: 0.08,
      coil: 0.05,
      zigzag: 0.1,
      wrap: 0.12
    }
  },
  "hard-six-face": {
    minSegment: 4,
    maxSegmentsPerBand: 3,
    tallBandChance: 0.94,
    deepBandChance: 0.55,
    leftoverBendChance: 0.96,
    shapeWeights: {
      L: 0.03,
      U: 0.06,
      C: 0.22,
      hairpin: 0.1,
      S: 0.16,
      Z: 0.28,
      meander: 0.42,
      spiral: 0.24,
      P: 0.12,
      G: 0.16,
      tallC: 0.14,
      coil: 0.1,
      zigzag: 0.12,
      wrap: 0.42
    }
  }
};

const ARROW_COLORS = ["black", "red", "blue", "orange"];
const DEFAULT_PROFILE = DIFFICULTY_PROFILES["medium-wraps"];
const LARGE_GRID_MIN_SIZE = 15;
const LARGE_GRID_PROFILES = {
  "easy-paths": {
    fillRatio: 0.74,
    coverage: 0.88,
    shortWeight: 0.04,
    mediumWeight: 0.3,
    longWeight: 0.22,
    wrapChance: 0.06,
    minInitialFreeRatio: 0.1,
    maxInitialFreeRatio: 0.6
  },
  "medium-wraps": {
    fillRatio: 0.8,
    coverage: 0.93,
    shortWeight: 0.035,
    mediumWeight: 0.28,
    longWeight: 0.25,
    wrapChance: 0.11,
    minInitialFreeRatio: 0.07,
    maxInitialFreeRatio: 0.56
  },
  "hard-six-face": {
    fillRatio: 0.85,
    coverage: 0.97,
    shortWeight: 0.03,
    mediumWeight: 0.27,
    longWeight: 0.27,
    wrapChance: 0.18,
    minInitialFreeRatio: 0.04,
    maxInitialFreeRatio: 0.52
  }
};
const DEFAULT_LARGE_GRID_PROFILE = LARGE_GRID_PROFILES["medium-wraps"];

let randomLevelCount = 0;

export function generateRandomLevel(templateLevel, gridSize = templateLevel.gridSize) {
  if (gridSize >= LARGE_GRID_MIN_SIZE) {
    return generateLargeRandomLevel(templateLevel, gridSize);
  }

  const profile = getDifficultyProfile(templateLevel, gridSize);
  const levelAttempts = gridSize >= 40 ? 2 : 4;

  for (let attempt = 0; attempt < levelAttempts; attempt += 1) {
    try {
      const level = createCandidateLevel(templateLevel, gridSize, profile);
      validateLevel(level);

      if (isSolvable(level)) {
        return level;
      }
    } catch {
      // Retry with a fresh candidate board.
    }
  }

  throw new Error(`Could not generate a solvable ${gridSize}x${gridSize} random level from "${templateLevel.name}".`);
}

function generateLargeRandomLevel(templateLevel, gridSize) {
  const profile = getLargeGridProfile(templateLevel, gridSize);
  let best = null;

  for (let attempt = 0; attempt < profile.candidateAttempts; attempt += 1) {
    try {
      const level = createLargeCandidateLevel(templateLevel, gridSize, profile);
      validateLevel(level);
      const quality = analyzeRandomLevel(level);

      if (!best || quality.score > best.quality.score) {
        best = { level, quality };
      }

      if (isAcceptableLargeLevel(quality, profile)) {
        return level;
      }
    } catch {
      // Try another mask/placement pass.
    }
  }

  if (best?.quality.solved) {
    return best.level;
  }

  throw new Error(`Could not generate a solvable ${gridSize}x${gridSize} random level from "${templateLevel.name}".`);
}

function createLargeCandidateLevel(templateLevel, gridSize, profile) {
  const occupiedCells = new Set();
  const chainTracker = createChainTracker(gridSize);
  occupiedCells.onPlaced = chainTracker.onPlaced;
  occupiedCells.tryChain = chainTracker.tryChain;
  const arrows = [];
  const templateColors = templateLevel.arrows.map((arrow) => arrow.color).filter(Boolean);
  const colors = templateColors.length > 0 ? templateColors : ARROW_COLORS;
  const masks = Object.fromEntries(FACES.map((face) => [face, buildFaceMask(face, gridSize, profile)]));

  // Probe-based buckets run first while the board is sparse (probing gets expensive
  // as density rises); structured packers then fill the rest much more cheaply.
  placeLargeBucket("long", masks, gridSize, profile, occupiedCells, arrows, colors);
  placeLargeBucket("medium", masks, gridSize, profile, occupiedCells, arrows, colors);
  placeLargeBucket("short", masks, gridSize, profile, occupiedCells, arrows, colors);

  packDenseShapePatches(masks, gridSize, profile, occupiedCells, arrows, colors);
  packDenseMaskRuns(masks, gridSize, profile, occupiedCells, arrows, colors);
  fillLargeMaskGaps(masks, gridSize, profile, occupiedCells, arrows, colors);
  packRemainingFreeCells(gridSize, profile, occupiedCells, arrows, colors);

  if (arrows.length < profile.minArrows) {
    throw new Error("Could not place enough large-grid random arrows.");
  }

  randomLevelCount += 1;

  return {
    id: `random-${templateLevel.id}-${randomLevelCount}`,
    name: `Random ${gridSize}x${gridSize} ${templateLevel.name}`,
    gridSize,
    arrows
  };
}

function getLargeGridProfile(templateLevel, gridSize) {
  const base = LARGE_GRID_PROFILES[templateLevel.id] ?? DEFAULT_LARGE_GRID_PROFILE;
  const targetCells = Math.floor(FACES.length * gridSize * gridSize * base.fillRatio);
  const longMin = Math.max(8, Math.floor(gridSize * 0.55));

  return {
    ...base,
    targetCells,
    candidateAttempts: 3,
    minOccupiedCells: Math.floor(targetCells * 0.94),
    maxPlacementAttempts: Math.floor(targetCells * 0.9),
    minArrows: Math.floor(gridSize * 5.2),
    minLongArrows: Math.max(8, Math.floor(gridSize * 0.8)),
    minShortArrows: Math.max(10, Math.floor(gridSize * 0.7)),
    lengths: {
      short: { min: 2, max: 4 },
      medium: { min: 5, max: Math.max(8, Math.floor(gridSize * 0.55)) },
      long: { min: longMin, max: Math.max(longMin + 4, gridSize * 2) }
    }
  };
}

function buildFaceMask(face, gridSize, profile) {
  const target = Math.min(
    gridSize * gridSize,
    Math.floor(gridSize * gridSize * randomBetween(profile.coverage * 0.86, profile.coverage * 1.1))
  );
  const mask = new Set();
  const frontier = [];
  const center = (gridSize - 1) / 2;
  const seed = {
    face,
    row: clamp(Math.floor(center + randomBetween(-gridSize * 0.18, gridSize * 0.18)), 1, gridSize - 2),
    col: clamp(Math.floor(center + randomBetween(-gridSize * 0.18, gridSize * 0.18)), 1, gridSize - 2)
  };

  addMaskCell(seed, mask, frontier, gridSize);

  while (mask.size < target && frontier.length > 0) {
    const index = weightedFrontierIndex(frontier, center);
    const cell = frontier.splice(index, 1)[0];
    addMaskCell(cell, mask, frontier, gridSize);

    if (Math.random() < 0.28) {
      for (const neighbor of shuffle(getSameFaceNeighbors(cell, gridSize))) {
        if (!mask.has(getCellKey(neighbor))) {
          addMaskCell(neighbor, mask, frontier, gridSize);
          break;
        }
      }
    }
  }

  addMaskExitTendrils(face, gridSize, mask, frontier);
  return mask;
}

function addMaskCell(cell, mask, frontier, gridSize) {
  const key = getCellKey(cell);

  if (mask.has(key)) {
    return;
  }

  mask.add(key);

  for (const neighbor of getSameFaceNeighbors(cell, gridSize)) {
    const neighborKey = getCellKey(neighbor);

    if (!mask.has(neighborKey) && !frontier.some((candidate) => cellsMatch(candidate, neighbor))) {
      frontier.push(neighbor);
    }
  }
}

function weightedFrontierIndex(frontier, center) {
  let bestIndex = randomInt(frontier.length);
  let bestScore = -Infinity;

  for (let sample = 0; sample < 4; sample += 1) {
    const index = randomInt(frontier.length);
    const cell = frontier[index];
    const distance = Math.abs(cell.row - center) + Math.abs(cell.col - center);
    const edgeBias = isEdgeCell(cell, Math.floor(center * 2) + 1) ? 3 : 0;
    const score = randomBetween(0, 1) + distance * 0.025 + edgeBias;

    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestIndex;
}

function addMaskExitTendrils(face, gridSize, mask, frontier) {
  const anchors = shuffle([
    { row: 0, col: randomInt(gridSize) },
    { row: gridSize - 1, col: randomInt(gridSize) },
    { row: randomInt(gridSize), col: 0 },
    { row: randomInt(gridSize), col: gridSize - 1 }
  ]).slice(0, 3);

  for (const anchor of anchors) {
    let cursor = { face, ...anchor };
    const target = {
      face,
      row: clamp(Math.floor(gridSize / 2 + randomBetween(-gridSize * 0.25, gridSize * 0.25)), 0, gridSize - 1),
      col: clamp(Math.floor(gridSize / 2 + randomBetween(-gridSize * 0.25, gridSize * 0.25)), 0, gridSize - 1)
    };

    for (let step = 0; step < gridSize; step += 1) {
      addMaskCell(cursor, mask, frontier, gridSize);

      if (cellsMatch(cursor, target)) {
        break;
      }

      cursor = {
        face,
        row: cursor.row + Math.sign(target.row - cursor.row),
        col: cursor.col + Math.sign(target.col - cursor.col)
      };
    }
  }
}

function placeLargeBucket(bucket, masks, gridSize, profile, occupiedCells, arrows, colors) {
  const budget = Math.floor(profile.targetCells * profile[`${bucket}Weight`]);
  let placedCells = 0;
  let attempts = 0;

  while (placedCells < budget && attempts < profile.maxPlacementAttempts) {
    attempts += 1;
    const placed = tryPlaceLargeArrow(bucket, masks, gridSize, profile, occupiedCells, arrows, colors);

    if (placed > 0) {
      placedCells += placed;
    }
  }
}

function fillLargeMaskGaps(masks, gridSize, profile, occupiedCells, arrows, colors) {
  const buckets = ["short", "medium", "short", "long"];
  let attempts = 0;
  const randomFillAttempts = Math.floor(profile.maxPlacementAttempts * 0.12);

  while (occupiedCells.size < profile.minOccupiedCells && attempts < randomFillAttempts) {
    const bucket = buckets[attempts % buckets.length];
    tryPlaceLargeArrow(bucket, masks, gridSize, profile, occupiedCells, arrows, colors);
    attempts += 1;
  }

  packDenseShapePatches(masks, gridSize, profile, occupiedCells, arrows, colors);
  packDenseMaskRuns(masks, gridSize, profile, occupiedCells, arrows, colors);
}

// Mask-free sweep that packs leftover free cells so the board actually reaches the
// profile fill ratio instead of stalling inside the mask. Landlocked runs (occupied
// cells on both sides) get filled via one-way blocking chains: commitArrow asks the
// chain tracker whether pointing into the current blockers keeps the solve order
// acyclic, so dense boards stay provably solvable.
const LEFTOVER_LINE_PROFILE = { minSegment: 2, maxSegmentsPerBand: 4, leftoverBendChance: 0.85 };

function packRemainingFreeCells(gridSize, profile, occupiedCells, arrows, colors) {
  for (let pass = 0; pass < 4 && occupiedCells.size < profile.targetCells; pass += 1) {
    const before = occupiedCells.size;

    for (const face of shuffle(FACES)) {
      for (const horizontal of shuffle([true, false])) {
        for (const fixed of shuffle([...Array(gridSize).keys()])) {
          if (occupiedCells.size >= profile.targetCells) {
            return;
          }

          packLine(face, fixed, horizontal, gridSize, LEFTOVER_LINE_PROFILE, occupiedCells, arrows, colors);
        }
      }

      fillEdgeLeftovers(face, gridSize, occupiedCells, arrows, colors);
    }

    if (occupiedCells.size === before) {
      break;
    }
  }
}

function packDenseShapePatches(masks, gridSize, profile, occupiedCells, arrows, colors) {
  const shapeNames = ["meander", "spiral", "coil", "tallC", "zigzag", "G", "P", "S", "Z", "C", "U", "hairpin"];
  const attempts = Math.floor(gridSize * FACES.length * 5);

  for (let attempt = 0; attempt < attempts && occupiedCells.size < profile.minOccupiedCells; attempt += 1) {
    const face = FACES[randomInt(FACES.length)];
    const horizontal = Math.random() < 0.5;
    const height = randomIntInclusive(2, Math.min(6, gridSize));
    const width = randomIntInclusive(5, Math.min(18, gridSize));
    const start = randomInt(gridSize - height + 1);
    const segmentStart = randomInt(gridSize - width + 1);
    const segment = { start: segmentStart, end: segmentStart + width - 1 };

    if (!canBuildMaskBandSegment(face, start, height, horizontal, segment, masks[face], occupiedCells)) {
      continue;
    }

    for (const shape of shuffle(shapeNames)) {
      if (
        tryPlaceShape({
          shape,
          face,
          start,
          height,
          horizontal,
          segment,
          exitAtEnd: Math.random() < 0.5,
          gridSize,
          occupiedCells,
          arrows,
          colors
        })
      ) {
        break;
      }
    }
  }
}

function canBuildMaskBandSegment(face, start, height, horizontal, segment, mask, occupiedCells) {
  for (let across = 0; across < height; across += 1) {
    for (let along = segment.start; along <= segment.end; along += 1) {
      const cell = bandCell(face, start, horizontal, along, across);
      const key = getCellKey(cell);

      if (!mask.has(key) || occupiedCells.has(key)) {
        return false;
      }
    }
  }

  return true;
}

function packDenseMaskRuns(masks, gridSize, profile, occupiedCells, arrows, colors) {
  for (const face of shuffle(FACES)) {
    for (const horizontal of shuffle([true, false])) {
      for (const fixed of shuffle([...Array(gridSize).keys()])) {
        const runs = listMaskFreeRuns(face, fixed, horizontal, masks[face], gridSize, occupiedCells);

        for (const run of shuffle(runs)) {
          if (occupiedCells.size >= profile.minOccupiedCells) {
            return;
          }

          packDenseRun(face, fixed, horizontal, run, gridSize, profile, occupiedCells, arrows, colors);
        }
      }
    }
  }
}

function listMaskFreeRuns(face, fixed, horizontal, mask, gridSize, occupiedCells) {
  const runs = [];
  let start = null;

  for (let index = 0; index < gridSize; index += 1) {
    const cell = horizontal ? { face, row: fixed, col: index } : { face, row: index, col: fixed };
    const free = mask.has(getCellKey(cell)) && !occupiedCells.has(getCellKey(cell));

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

function packDenseRun(face, fixed, horizontal, run, gridSize, profile, occupiedCells, arrows, colors) {
  let cursor = run.start;

  while (cursor <= run.end) {
    const remaining = run.end - cursor + 1;
    const length = Math.min(remaining, randomIntInclusive(2, Math.max(3, Math.min(10, profile.lengths.medium.max))));

    if (length < 2) {
      return;
    }

    const segment = { start: cursor, end: cursor + length - 1 };
    const exitAtEnd = Math.random() < 0.5;

    if (
      (length >= 4 &&
        Math.random() < 0.5 &&
        tryPlaceLineStair(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors)) ||
      (length >= 3 &&
        Math.random() < 0.45 &&
        tryPlaceLineL(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors)) ||
      packLineRange(face, fixed, horizontal, segment, true, gridSize, occupiedCells, arrows, colors) ||
      packLineRange(face, fixed, horizontal, segment, false, gridSize, occupiedCells, arrows, colors)
    ) {
      cursor += length;
      continue;
    }

    cursor += 1;
  }
}

function tryPlaceLargeArrow(bucket, masks, gridSize, profile, occupiedCells, arrows, colors) {
  const range = profile.lengths[bucket];
  const desiredLength = randomIntInclusive(range.min, range.max);
  const faces = shuffle(FACES);

  for (const face of faces) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const head = randomFreeMaskCell(face, masks[face], gridSize, occupiedCells);

      if (!head) {
        continue;
      }

      const directions = chooseExitDirectionsForHead(head, bucket, gridSize);

      for (const direction of directions) {
        const pathFromHead = buildLargePathFromHead(
          head,
          direction,
          desiredLength,
          bucket,
          masks,
          gridSize,
          occupiedCells
        );

        if (pathFromHead.length < range.min) {
          continue;
        }

        let cells = pathFromHead.slice().reverse();

        if (Math.random() < profile.wrapChance) {
          cells = maybeAddWrapTail(cells, masks, gridSize, occupiedCells);
        }

        if (hasDuplicateCells(cells) || cells.some((cell) => occupiedCells.has(getCellKey(cell)))) {
          continue;
        }

        if (commitArrow(arrows, colors, direction, cells, occupiedCells, gridSize)) {
          return cells.length;
        }
      }
    }
  }

  return 0;
}

function randomFreeMaskCell(face, mask, gridSize, occupiedCells) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const cell = { face, row: randomInt(gridSize), col: randomInt(gridSize) };

    if (mask.has(getCellKey(cell)) && !occupiedCells.has(getCellKey(cell))) {
      return cell;
    }
  }

  const freeCells = [];

  for (const key of mask) {
    if (!occupiedCells.has(key)) {
      freeCells.push(cellFromKey(key));

      // Sampling only needs a handful of candidates; scanning a full mask on a
      // nearly-packed face once per probe is the main generator hotspot.
      if (freeCells.length >= 240) {
        break;
      }
    }
  }

  return freeCells.length > 0 ? freeCells[randomInt(freeCells.length)] : null;
}

function chooseExitDirectionsForHead(head, bucket, gridSize) {
  const minExitRun = bucket === "long" ? Math.max(2, Math.floor(gridSize / 5)) : bucket === "medium" ? 1 : 0;
  return shuffle(DIRECTIONS).filter((direction) => distanceToEdge(head, direction, gridSize) >= minExitRun);
}

function buildLargePathFromHead(head, exitDirection, desiredLength, bucket, masks, gridSize, occupiedCells) {
  const cells = [head];
  const localOccupied = new Set([getCellKey(head)]);
  let cursor = head;
  let growDirection = OPPOSITE_DIRECTION[exitDirection];
  const wrapBias = bucket === "long" ? 0.45 : bucket === "medium" ? 0.25 : 0.08;

  while (cells.length < desiredLength) {
    const candidates = getGrowthDirections(growDirection, exitDirection, bucket)
      .map((direction) => ({ direction, step: stepAcrossSurface(cursor, direction, gridSize) }))
      .filter(({ step }) => {
        if (!step) {
          return false;
        }

        const key = getCellKey(step.cell);
        return masks[step.cell.face].has(key) && !occupiedCells.has(key) && !localOccupied.has(key);
      });

    if (candidates.length === 0) {
      break;
    }

    const sameFace = candidates.filter((candidate) => !candidate.step.wrapped);
    const wrapped = candidates.filter((candidate) => candidate.step.wrapped);
    const preferWrap = wrapped.length > 0 && (sameFace.length === 0 || Math.random() < wrapBias);
    const pool = preferWrap ? wrapped : sameFace.length > 0 ? sameFace : wrapped;
    const choice = pool[0];
    cursor = choice.step.cell;
    growDirection = choice.direction;
    localOccupied.add(getCellKey(cursor));
    cells.push(cursor);
  }

  return cells;
}

function getGrowthDirections(currentDirection, exitDirection, bucket) {
  const turnChance = bucket === "long" ? 0.62 : bucket === "medium" ? 0.42 : 0.18;
  const candidates = [currentDirection, ...shuffle(DIRECTIONS.filter((direction) => direction !== exitDirection))];

  if (Math.random() < turnChance) {
    return shuffle(candidates);
  }

  return candidates;
}

function maybeAddWrapTail(cells, masks, gridSize, occupiedCells) {
  const tail = cells[0];

  for (const direction of shuffle(DIRECTIONS)) {
    const wrapped = wrapToAdjacentFace(tail, direction, gridSize);

    if (!wrapped) {
      continue;
    }

    const key = getCellKey(wrapped);

    if (masks[wrapped.face].has(key) && !occupiedCells.has(key)) {
      return [wrapped, ...cells];
    }
  }

  return cells;
}

function isAcceptableLargeLevel(quality, profile) {
  return (
    quality.solved &&
    quality.arrows >= profile.minArrows &&
    quality.shortArrows >= profile.minShortArrows &&
    quality.longArrows >= profile.minLongArrows &&
    quality.occupiedCells >= profile.minOccupiedCells &&
    quality.initialFreeRatio >= profile.minInitialFreeRatio &&
    quality.initialFreeRatio <= profile.maxInitialFreeRatio
  );
}

export function analyzeRandomLevel(level) {
  const lengths = level.arrows.map((arrow) => arrow.cells.length);
  const solution = solveLevelFast(level);
  const arrows = level.arrows.length;
  const shortArrows = lengths.filter((length) => length <= 4).length;
  const longThreshold = Math.max(8, Math.floor(level.gridSize * 0.55));
  const longArrows = lengths.filter((length) => length >= longThreshold).length;
  const wrapArrows = level.arrows.filter((arrow) => new Set(arrow.cells.map((cell) => cell.face)).size > 1).length;
  const occupiedCells = lengths.reduce((sum, length) => sum + length, 0);
  const occupiedRatio = occupiedCells / (FACES.length * level.gridSize * level.gridSize);
  const initialFreeRatio = arrows > 0 ? solution.initialFree / arrows : 0;
  const avgLength = arrows > 0 ? occupiedCells / arrows : 0;
  const score =
    (solution.solved ? 1000 : 0) +
    Math.min(250, solution.moves) +
    Math.min(360, occupiedRatio * 440) +
    Math.min(160, longArrows * 5) +
    Math.min(120, shortArrows * 2) +
    Math.min(80, wrapArrows * 8) -
    Math.abs(initialFreeRatio - 0.34) * 220;

  return {
    arrows,
    minLength: Math.min(...lengths),
    maxLength: Math.max(...lengths),
    avgLength,
    shortArrows,
    longArrows,
    wrapArrows,
    occupiedCells,
    occupiedRatio,
    initialFree: solution.initialFree,
    initialFreeRatio,
    solved: solution.solved,
    moves: solution.moves,
    score
  };
}

function solveLevelFast(level) {
  const active = new Map(level.arrows.map((arrow) => [arrow.id, arrow]));
  const occupied = buildArrowOccupancy(active.values());
  // Self-trapped arrows can never leave no matter what else moves (game rule), so
  // they are computed once here instead of being skipped like other own cells.
  const selfBlocked = new Map();

  for (const arrow of active.values()) {
    selfBlocked.set(arrow.id, isSelfBlocking(arrow.cells, arrow.direction, level.gridSize));
  }

  let initialFree = 0;
  let moves = 0;

  for (const arrow of active.values()) {
    if (isArrowFreeFast(arrow, occupied, level.gridSize, selfBlocked)) {
      initialFree += 1;
    }
  }

  let progressed = true;

  while (active.size > 0 && progressed) {
    progressed = false;

    for (const arrow of active.values()) {
      if (!isArrowFreeFast(arrow, occupied, level.gridSize, selfBlocked)) {
        continue;
      }

      for (const cell of arrow.cells) {
        occupied.delete(getCellKey(cell));
      }

      active.delete(arrow.id);
      moves += 1;
      progressed = true;
      break;
    }
  }

  return {
    solved: active.size === 0,
    moves,
    initialFree
  };
}

function buildArrowOccupancy(arrows) {
  const occupied = new Map();

  for (const arrow of arrows) {
    for (const cell of arrow.cells) {
      occupied.set(getCellKey(cell), arrow.id);
    }
  }

  return occupied;
}

function isArrowFreeFast(arrow, occupied, gridSize, selfBlocked) {
  if (selfBlocked?.get(arrow.id)) {
    return false;
  }

  let cursor = arrow.cells[arrow.cells.length - 1];

  while (true) {
    const next = stepSameFace(cursor, arrow.direction, gridSize);

    if (!next) {
      return true;
    }

    const owner = occupied.get(getCellKey(next));

    if (owner && owner !== arrow.id) {
      return false;
    }

    cursor = next;
  }
}

function createCandidateLevel(templateLevel, gridSize, profile) {
  const occupiedCells = new Set();
  const arrows = [];
  const templateColors = templateLevel.arrows.map((arrow) => arrow.color).filter(Boolean);
  const colors = templateColors.length > 0 ? templateColors : ARROW_COLORS;

  for (const face of shuffle(FACES)) {
    packFace(face, gridSize, profile, occupiedCells, arrows, colors);
  }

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

function packFace(face, gridSize, profile, occupiedCells, arrows, colors) {
  const horizontal = Math.random() < 0.5;
  let cursor = 0;

  while (cursor < gridSize) {
    let bandHeight = 1;

    if (cursor + 3 < gridSize && Math.random() < (profile.deepBandChance ?? 0)) {
      bandHeight = 4;
    } else if (cursor + 2 < gridSize && Math.random() < profile.tallBandChance) {
      bandHeight = 3;
    } else if (cursor + 1 < gridSize) {
      bandHeight = 2;
    }

    if (bandHeight === 1) {
      packLine(face, cursor, horizontal, gridSize, profile, occupiedCells, arrows, colors);
    } else {
      packBand(face, cursor, bandHeight, horizontal, gridSize, profile, occupiedCells, arrows, colors);
    }

    cursor += bandHeight;
  }

  for (let fixed = 0; fixed < gridSize; fixed += 1) {
    packLine(face, fixed, !horizontal, gridSize, profile, occupiedCells, arrows, colors);
  }

  fillEdgeLeftovers(face, gridSize, occupiedCells, arrows, colors);
}

function packBand(face, start, height, horizontal, gridSize, profile, occupiedCells, arrows, colors) {
  const exitAtEnd = Math.random() < 0.5;
  const segments = splitRangeIntoSegments(0, gridSize - 1, profile);
  const ordered = exitAtEnd ? segments : [...segments].reverse();

  for (const segment of ordered) {
    if (!canBuildBandSegment(face, start, height, horizontal, segment, occupiedCells)) {
      for (let across = 0; across < height; across += 1) {
        packFreeRunsInRange(
          face,
          start + across,
          horizontal,
          segment.start,
          segment.end,
          exitAtEnd,
          gridSize,
          profile,
          occupiedCells,
          arrows,
          colors
        );
      }
      continue;
    }

    const shape = chooseShape(profile, height, segment.end - segment.start + 1);
    const placed = tryPlaceShape({
      shape,
      face,
      start,
      height,
      horizontal,
      segment,
      exitAtEnd,
      gridSize,
      occupiedCells,
      arrows,
      colors
    });

    if (!placed) {
      // Fallback: U on 2 rows or straights.
      if (
        height >= 2 &&
        tryPlaceShape({
          shape: "U",
          face,
          start,
          height: 2,
          horizontal,
          segment,
          exitAtEnd,
          gridSize,
          occupiedCells,
          arrows,
          colors
        })
      ) {
        for (let across = 2; across < height; across += 1) {
          packFreeRunsInRange(
            face,
            start + across,
            horizontal,
            segment.start,
            segment.end,
            exitAtEnd,
            gridSize,
            profile,
            occupiedCells,
            arrows,
            colors
          );
        }
        continue;
      }

      for (let across = 0; across < height; across += 1) {
        packFreeRunsInRange(
          face,
          start + across,
          horizontal,
          segment.start,
          segment.end,
          exitAtEnd,
          gridSize,
          profile,
          occupiedCells,
          arrows,
          colors
        );
      }
      continue;
    }

    // Cover cells the chosen shape left free inside this band segment.
    for (let across = 0; across < height; across += 1) {
      packFreeRunsInRange(
        face,
        start + across,
        horizontal,
        segment.start,
        segment.end,
        exitAtEnd,
        gridSize,
        profile,
        occupiedCells,
        arrows,
        colors
      );
    }
  }
}

function tryPlaceShape(context) {
  const { shape, exitAtEnd, horizontal, gridSize, occupiedCells, arrows, colors } = context;
  const direction = horizontal ? (exitAtEnd ? "right" : "left") : exitAtEnd ? "down" : "up";
  let cells = null;

  switch (shape) {
    case "L":
      cells = buildLCells(context);
      break;
    case "U":
      cells = buildUCells(context);
      break;
    case "C":
      cells = buildCCells(context);
      break;
    case "hairpin":
      cells = buildHairpinCells(context);
      break;
    case "S":
      cells = buildSCells(context);
      break;
    case "Z":
      cells = buildZCells(context);
      break;
    case "meander":
      cells = buildMeanderCells(context);
      break;
    case "spiral":
      cells = buildSpiralCells(context);
      break;
    case "P":
      cells = buildPCells(context);
      break;
    case "G":
      cells = buildGCells(context);
      break;
    case "tallC":
      cells = buildTallCCells(context);
      break;
    case "coil":
      cells = buildCoilCells(context);
      break;
    case "zigzag":
      cells = buildZigzagCells(context);
      break;
    case "wrap":
      return tryPlaceWrapBand(context);
    case "straight":
    default:
      return false;
  }

  if (!cells || cells.length < 3) {
    return false;
  }

  if (cells.some((cell) => occupiedCells.has(getCellKey(cell)))) {
    return false;
  }

  if (hasDuplicateCells(cells)) {
    return false;
  }

  return commitArrow(arrows, colors, direction, cells, occupiedCells, gridSize);
}

function chooseShape(profile, height, width) {
  const weights = { ...profile.shapeWeights };

  // Prefer space-filling serpentine on tall bands (matches dense reference faces).
  if (height >= 3) {
    weights.meander *= 1.6;
    weights.spiral *= 1.2;
  }

  if (height < 4) {
    weights.coil = 0;
  }

  if (height < 3) {
    weights.P = 0;
    weights.G = 0;
    weights.tallC = 0;
    weights.spiral *= 0.25;
    weights.meander *= 0.85;
  }

  if (height < 2) {
    weights.meander = 0;
    weights.spiral = 0;
    weights.hairpin = 0;
    weights.U = 0;
    weights.C = 0;
    weights.Z = 0;
    weights.zigzag = 0;
  }

  if (width < 7) {
    weights.coil = 0;
  }

  if (width < 5) {
    weights.meander *= 0.55;
    weights.spiral = 0;
  }

  if (width < 4) {
    weights.S *= 0.35;
    weights.Z *= 0.45;
    weights.P = 0;
    weights.G = 0;
    weights.C *= 0.5;
    weights.spiral = 0;
    weights.zigzag = 0;
  }

  if (width < 3) {
    weights.U *= 0.5;
    weights.Z = 0;
    weights.hairpin = 0;
    weights.L = (weights.L ?? 0) + 0.2;
  }

  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let threshold = Math.random() * total;

  for (const [shape, weight] of entries) {
    threshold -= weight;

    if (threshold <= 0) {
      return shape;
    }
  }

  return entries[0]?.[0] ?? "U";
}

function bandCell(face, start, horizontal, along, across) {
  return horizontal
    ? { face, row: start + across, col: along }
    : { face, row: along, col: start + across };
}

function buildAlongRange(face, start, horizontal, across, from, to) {
  const cells = [];
  const step = from <= to ? 1 : -1;

  for (let along = from; along !== to + step; along += step) {
    cells.push(bandCell(face, start, horizontal, along, across));
  }

  return cells;
}

function buildLCells({ face, start, horizontal, segment, exitAtEnd }) {
  const { start: rangeStart, end: rangeEnd } = segment;
  // Tip sits on the far side so the long primary arm can still exit cleanly,
  // and leftover secondary cells keep a clear path toward the exit edge.
  const far = exitAtEnd ? rangeStart : rangeEnd;
  const near = exitAtEnd ? rangeEnd : rangeStart;
  return [bandCell(face, start, horizontal, far, 1), ...buildAlongRange(face, start, horizontal, 0, far, near)];
}

function buildUCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  const { start: rangeStart, end: rangeEnd } = segment;
  const primaryAcross = 0;
  const secondaryAcross = Math.min(1, height - 1);
  const primary = buildAlongRange(face, start, horizontal, primaryAcross, rangeStart, rangeEnd);
  const secondary = buildAlongRange(face, start, horizontal, secondaryAcross, rangeStart, rangeEnd);

  if (exitAtEnd) {
    return [...secondary.slice().reverse(), ...primary];
  }

  return [...secondary, ...primary.slice().reverse()];
}

function buildCCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  const width = segment.end - segment.start + 1;
  const arm = Math.max(2, Math.min(width, 2 + randomInt(Math.min(4, width))));
  const subSegment = exitAtEnd
    ? { start: segment.end - arm + 1, end: segment.end }
    : { start: segment.start, end: segment.start + arm - 1 };

  return buildUCells({ face, start, horizontal, segment: subSegment, exitAtEnd, height });
}

function buildHairpinCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  // Tight staple / hook seen all over the reference image (2-cell-wide U).
  const width = segment.end - segment.start + 1;
  const arm = Math.min(2, width);
  const subSegment = exitAtEnd
    ? { start: segment.end - arm + 1, end: segment.end }
    : { start: segment.start, end: segment.start + arm - 1 };

  return buildUCells({
    face,
    start,
    horizontal,
    segment: subSegment,
    exitAtEnd,
    height: Math.min(2, height)
  });
}

function buildSCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (width < 4) {
    return buildLCells({ face, start, horizontal, segment, exitAtEnd });
  }

  if (height >= 3 && Math.random() < 0.55) {
    return buildSCellsTall({ face, start, horizontal, segment, exitAtEnd });
  }

  // 2-row zigzag with two jogs: secondary, primary, secondary tip, primary to exit.
  const a = rangeStart + Math.max(1, Math.floor(width * 0.25));
  const b = rangeStart + Math.max(a + 1, Math.floor(width * 0.55));
  const c = rangeStart + Math.max(b + 1, Math.floor(width * 0.8));

  if (!(rangeStart < a && a < b && b < c && c <= rangeEnd)) {
    return buildUCells({ face, start, horizontal, segment, exitAtEnd, height });
  }

  if (exitAtEnd) {
    return [
      ...buildAlongRange(face, start, horizontal, 1, rangeStart, a),
      ...buildAlongRange(face, start, horizontal, 0, a, b),
      ...buildAlongRange(face, start, horizontal, 1, b, c),
      ...buildAlongRange(face, start, horizontal, 0, c, rangeEnd)
    ];
  }

  return [
    ...buildAlongRange(face, start, horizontal, 1, rangeEnd, c),
    ...buildAlongRange(face, start, horizontal, 0, c, b),
    ...buildAlongRange(face, start, horizontal, 1, b, a),
    ...buildAlongRange(face, start, horizontal, 0, a, rangeStart)
  ];
}

function buildSCellsTall({ face, start, horizontal, segment, exitAtEnd }) {
  const { start: rangeStart, end: rangeEnd } = segment;
  const mid = Math.floor((rangeStart + rangeEnd) / 2);

  if (exitAtEnd) {
    return [
      ...buildAlongRange(face, start, horizontal, 2, rangeStart, rangeEnd),
      bandCell(face, start, horizontal, rangeEnd, 1),
      ...buildAlongRange(face, start, horizontal, 1, rangeEnd, mid),
      bandCell(face, start, horizontal, mid, 0),
      ...buildAlongRange(face, start, horizontal, 0, mid, rangeEnd)
    ];
  }

  return [
    ...buildAlongRange(face, start, horizontal, 2, rangeEnd, rangeStart),
    bandCell(face, start, horizontal, rangeStart, 1),
    ...buildAlongRange(face, start, horizontal, 1, rangeStart, mid),
    bandCell(face, start, horizontal, mid, 0),
    ...buildAlongRange(face, start, horizontal, 0, mid, rangeStart)
  ];
}

function buildZCells(context) {
  const { face, start, horizontal, segment, exitAtEnd, height } = context;
  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (width < 3) {
    return buildLCells(context);
  }

  // Dense unit-step stairs in the reference are space-filling serpentine paths.
  // Use meander so every band cell is covered (thin Z paths strand leftovers).
  if (Math.random() < 0.7) {
    return buildMeanderCells(context);
  }

  const maxSteps = Math.min(height >= 3 ? 5 : 3, Math.max(1, Math.floor((width - 1) / 2)));
  const steps = 1 + randomInt(maxSteps);
  const treads = steps + 1;
  const cuts = [];

  for (let index = 0; index <= treads; index += 1) {
    cuts.push(rangeStart + Math.floor((index * width) / treads));
  }

  cuts[treads] = rangeEnd + 1;

  const cells = [];

  for (let tread = 0; tread < treads; tread += 1) {
    const from = cuts[tread];
    const to = cuts[tread + 1] - 1;

    if (from > to) {
      continue;
    }

    const across = stairAcrossForTread(tread, treads, height);
    const orderedFrom = exitAtEnd ? from : to;
    const orderedTo = exitAtEnd ? to : from;

    if (cells.length === 0) {
      cells.push(...buildAlongRange(face, start, horizontal, across, orderedFrom, orderedTo));
      continue;
    }

    const previous = cells[cells.length - 1];
    const prevAlong = horizontal ? previous.col : previous.row;
    const prevAcross = horizontal ? previous.row - start : previous.col - start;

    // Vertical/horizontal riser at the joint between treads.
    let riserAcross = prevAcross;

    while (riserAcross !== across) {
      riserAcross += Math.sign(across - riserAcross);
      cells.push(bandCell(face, start, horizontal, prevAlong, riserAcross));
    }

    const nextAlong = exitAtEnd ? prevAlong + 1 : prevAlong - 1;
    const canContinue = exitAtEnd ? nextAlong <= to : nextAlong >= from;

    if (canContinue) {
      cells.push(...buildAlongRange(face, start, horizontal, across, nextAlong, orderedTo));
    }
  }

  if (cells.length < 3 || hasDuplicateCells(cells)) {
    return buildLCells(context);
  }

  // Head must sit on the exit edge of the primary row.
  const head = cells[cells.length - 1];
  const headAlong = horizontal ? head.col : head.row;
  const headAcross = horizontal ? head.row - start : head.col - start;
  const exitAlong = exitAtEnd ? rangeEnd : rangeStart;

  if (headAlong === exitAlong && headAcross === 0) {
    return cells;
  }

  // Nudge incomplete stairs into a valid exit-headed path.
  return buildUCells({ ...context, height: Math.min(2, height) });
}

function stairAcrossForTread(tread, treads, height) {
  // Always finish on row 0 so the staircase can exit on the primary line.
  if (tread >= treads - 1) {
    return 0;
  }

  if (height >= 3) {
    return Math.max(0, height - 1 - Math.floor((tread * (height - 1)) / Math.max(1, treads - 1)));
  }

  return tread % 2 === 0 ? 1 : 0;
}

function buildMeanderCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  // Serpentine / boustrophedon fill — the dense winding look from the reference.
  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (height < 2 || width < 2) {
    return buildLCells({ face, start, horizontal, segment, exitAtEnd });
  }

  const cells = [];

  // Walk from the far band row down to row 0, alternating direction so row 0
  // ends at the exit edge (head).
  for (let across = height - 1; across >= 0; across -= 1) {
    const goTowardExit = across % 2 === 0;

    if (exitAtEnd) {
      if (goTowardExit) {
        cells.push(...buildAlongRange(face, start, horizontal, across, rangeStart, rangeEnd));
      } else {
        cells.push(...buildAlongRange(face, start, horizontal, across, rangeEnd, rangeStart));
      }
    } else if (goTowardExit) {
      cells.push(...buildAlongRange(face, start, horizontal, across, rangeEnd, rangeStart));
    } else {
      cells.push(...buildAlongRange(face, start, horizontal, across, rangeStart, rangeEnd));
    }
  }

  return cells;
}

function buildSpiralCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  // Spiral/coil then exit — common nested hooks in the reference image.
  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (height < 3 || width < 5) {
    return buildMeanderCells({ face, start, horizontal, segment, exitAtEnd, height: Math.min(2, height) });
  }

  const inset = Math.max(1, Math.floor(width * 0.2));
  const innerStart = rangeStart + inset;
  const innerEnd = rangeEnd - inset;

  if (innerEnd - innerStart < 2) {
    return buildGCells({ face, start, horizontal, segment, exitAtEnd, height });
  }

  if (exitAtEnd) {
    // Nested hook/coil: outer rail on row 2, return on row 1, exit on row 0.
    return [
      ...buildAlongRange(face, start, horizontal, 2, rangeStart, rangeEnd),
      bandCell(face, start, horizontal, rangeEnd, 1),
      ...buildAlongRange(face, start, horizontal, 1, rangeEnd, innerStart),
      bandCell(face, start, horizontal, innerStart, 0),
      ...buildAlongRange(face, start, horizontal, 0, innerStart, rangeEnd)
    ];
  }

  return [
    ...buildAlongRange(face, start, horizontal, 2, rangeEnd, rangeStart),
    bandCell(face, start, horizontal, rangeStart, 1),
    ...buildAlongRange(face, start, horizontal, 1, rangeStart, innerEnd),
    bandCell(face, start, horizontal, innerEnd, 0),
    ...buildAlongRange(face, start, horizontal, 0, innerEnd, rangeStart)
  ];
}

function buildPCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  if (height < 3) {
    return buildCCells({ face, start, horizontal, segment, exitAtEnd, height });
  }

  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (width < 4) {
    return buildUCells({ face, start, horizontal, segment, exitAtEnd, height: 2 });
  }

  const hinge = exitAtEnd
    ? rangeEnd - Math.max(2, Math.floor(width * 0.4))
    : rangeStart + Math.max(2, Math.floor(width * 0.4));

  // P/D bowl: bump on rows 1-2, then exit along row 0 to the edge head.
  if (exitAtEnd) {
    return [
      ...buildAlongRange(face, start, horizontal, 2, hinge, rangeEnd),
      bandCell(face, start, horizontal, rangeEnd, 1),
      ...buildAlongRange(face, start, horizontal, 1, rangeEnd, hinge),
      bandCell(face, start, horizontal, hinge, 0),
      ...buildAlongRange(face, start, horizontal, 0, hinge, rangeEnd)
    ];
  }

  return [
    ...buildAlongRange(face, start, horizontal, 2, hinge, rangeStart),
    bandCell(face, start, horizontal, rangeStart, 1),
    ...buildAlongRange(face, start, horizontal, 1, rangeStart, hinge),
    bandCell(face, start, horizontal, hinge, 0),
    ...buildAlongRange(face, start, horizontal, 0, hinge, rangeStart)
  ];
}

function buildGCells({ face, start, horizontal, segment, exitAtEnd, height }) {
  if (height < 3) {
    return buildSCells({ face, start, horizontal, segment, exitAtEnd, height });
  }

  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (width < 5) {
    return buildPCells({ face, start, horizontal, segment, exitAtEnd, height });
  }

  const tongue = exitAtEnd
    ? rangeEnd - Math.max(2, Math.floor(width * 0.35))
    : rangeStart + Math.max(2, Math.floor(width * 0.35));

  // G: outer rails with head on the exit edge, plus an inward tongue before the head.
  if (exitAtEnd) {
    return [
      ...buildAlongRange(face, start, horizontal, 2, rangeStart, rangeEnd),
      bandCell(face, start, horizontal, rangeEnd, 1),
      ...buildAlongRange(face, start, horizontal, 1, rangeEnd, tongue),
      bandCell(face, start, horizontal, tongue, 0),
      ...buildAlongRange(face, start, horizontal, 0, tongue, rangeEnd)
    ];
  }

  return [
    ...buildAlongRange(face, start, horizontal, 2, rangeEnd, rangeStart),
    bandCell(face, start, horizontal, rangeStart, 1),
    ...buildAlongRange(face, start, horizontal, 1, rangeStart, tongue),
    bandCell(face, start, horizontal, tongue, 0),
    ...buildAlongRange(face, start, horizontal, 0, tongue, rangeStart)
  ];
}

function buildTallCCells(context) {
  const { face, start, horizontal, segment, exitAtEnd, height } = context;

  if (height < 3) {
    return buildUCells(context);
  }

  const { start: rangeStart, end: rangeEnd } = segment;
  // Full-height C: vertical bar on the far side, rails opening toward the exit edge.
  const bar = exitAtEnd ? rangeStart : rangeEnd;
  const opening = exitAtEnd ? rangeEnd : rangeStart;
  const cells = [...buildAlongRange(face, start, horizontal, height - 1, opening, bar)];

  for (let across = height - 2; across >= 1; across -= 1) {
    cells.push(bandCell(face, start, horizontal, bar, across));
  }

  cells.push(...buildAlongRange(face, start, horizontal, 0, bar, opening));
  return cells;
}

function buildCoilCells(context) {
  const { face, start, horizontal, segment, exitAtEnd, height } = context;
  const { start: rangeStart, end: rangeEnd } = segment;
  const width = rangeEnd - rangeStart + 1;

  if (height < 4 || width < 6) {
    return buildSpiralCells(context);
  }

  // Squared coil: outer rail, down the exit side, inner rail back, then out to the head.
  const exit = exitAtEnd ? rangeEnd : rangeStart;
  const far = exitAtEnd ? rangeStart : rangeEnd;
  const inner = exitAtEnd ? rangeStart + 1 : rangeEnd - 1;
  const cells = [...buildAlongRange(face, start, horizontal, height - 1, far, exit)];

  for (let across = height - 2; across >= 2; across -= 1) {
    cells.push(bandCell(face, start, horizontal, exit, across));
  }

  cells.push(...buildAlongRange(face, start, horizontal, 2, exitAtEnd ? exit - 1 : exit + 1, inner));
  cells.push(bandCell(face, start, horizontal, inner, 1));
  cells.push(...buildAlongRange(face, start, horizontal, 1, exitAtEnd ? inner + 1 : inner - 1, exit));
  cells.push(bandCell(face, start, horizontal, exit, 0));
  return cells;
}

function buildZigzagCells(context) {
  const { face, start, horizontal, segment, exitAtEnd } = context;
  const { start: rangeStart, end: rangeEnd } = segment;

  if (rangeEnd - rangeStart + 1 < 4) {
    return buildLCells(context);
  }

  // Tight square-wave zipper across two rows, head always lands on the exit row.
  const first = exitAtEnd ? rangeStart : rangeEnd;
  const last = exitAtEnd ? rangeEnd : rangeStart;
  const step = exitAtEnd ? 1 : -1;
  const cells = [bandCell(face, start, horizontal, first, 1)];
  let previousRow = 1;
  let columnIndex = 0;

  for (let along = first + step; ; along += step) {
    columnIndex += 1;
    const row = Math.floor(columnIndex / 2) % 2 === 0 ? 1 : 0;

    if (row !== previousRow) {
      cells.push(bandCell(face, start, horizontal, along - step, row));
    }

    cells.push(bandCell(face, start, horizontal, along, row));
    previousRow = row;

    if (along === last) {
      break;
    }
  }

  if (previousRow !== 0) {
    cells.push(bandCell(face, start, horizontal, last, 0));
  }

  return cells;
}

function tryPlaceWrapBand(context) {
  const { face, start, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors, height } =
    context;
  const direction = horizontal ? (exitAtEnd ? "right" : "left") : exitAtEnd ? "down" : "up";
  const edgeIndex = exitAtEnd ? gridSize - 1 : 0;

  if (exitAtEnd ? segment.end !== edgeIndex : segment.start !== edgeIndex) {
    return false;
  }

  const sameFaceCells = buildUCells({
    face,
    start,
    horizontal,
    segment,
    exitAtEnd,
    height: Math.min(2, height)
  });
  const tail = sameFaceCells[0];
  const wrapped = wrapToAdjacentFace(tail, direction, gridSize);

  if (!wrapped || occupiedCells.has(getCellKey(wrapped))) {
    return false;
  }

  const continueDir = inferGrowDirectionAfterWrap(tail, wrapped, direction, gridSize);
  const stubCells = [wrapped];
  let cursor = wrapped;
  const stubLength = Math.max(1, Math.min(3, segment.end - segment.start + 1));

  for (let step = 1; step < stubLength; step += 1) {
    const next = stepSameFace(cursor, continueDir, gridSize);

    if (!next || occupiedCells.has(getCellKey(next))) {
      break;
    }

    stubCells.push(next);
    cursor = next;
  }

  const cells = [...stubCells.slice().reverse(), ...sameFaceCells];
  const head = cells[cells.length - 1];

  if (hasDuplicateCells(cells)) {
    return false;
  }

  return commitArrow(arrows, colors, direction, cells, occupiedCells, gridSize);
}

function packLine(face, fixed, horizontal, gridSize, profile, occupiedCells, arrows, colors) {
  const exitAtEnd = Math.random() < 0.5;
  const runs = listFreeRuns(face, fixed, horizontal, gridSize, occupiedCells);

  for (const run of runs) {
    const segments = splitRangeIntoSegments(run.start, run.end, profile);
    const ordered = exitAtEnd ? segments : [...segments].reverse();

    for (const segment of ordered) {
      const bendChance = profile.leftoverBendChance ?? 0.55;
      const width = segment.end - segment.start + 1;

      // Prefer stairs / L bends on leftovers so faces stay turn-dense like the reference.
      if (
        width >= 4 &&
        Math.random() < bendChance &&
        tryPlaceLineStair(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors)
      ) {
        continue;
      }

      if (
        width >= 3 &&
        Math.random() < bendChance &&
        tryPlaceLineL(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors)
      ) {
        continue;
      }

      packLineRange(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors);
    }
  }
}

function tryPlaceLineL(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors) {
  const neighbor = fixed > 0 && Math.random() < 0.5 ? fixed - 1 : fixed + 1;

  if (neighbor < 0 || neighbor >= gridSize) {
    return false;
  }

  const tipAlong = exitAtEnd ? segment.end : segment.start;
  const tip = horizontal
    ? { face, row: neighbor, col: tipAlong }
    : { face, row: tipAlong, col: neighbor };

  if (occupiedCells.has(getCellKey(tip))) {
    return false;
  }

  const cells = [];

  for (let index = segment.start; index <= segment.end; index += 1) {
    const cell = horizontal ? { face, row: fixed, col: index } : { face, row: index, col: fixed };

    if (occupiedCells.has(getCellKey(cell))) {
      return false;
    }

    cells.push(cell);
  }

  const direction = horizontal ? (exitAtEnd ? "right" : "left") : exitAtEnd ? "down" : "up";
  const ordered = exitAtEnd ? cells : [...cells].reverse();
  // Put tip as the new head so the L bends at the exit end.
  const path = [...ordered, tip];
  const headDirection = horizontal
    ? tip.row < fixed
      ? "up"
      : "down"
    : tip.col < fixed
      ? "left"
      : "right";

  // Keep exiting in the original band direction when the tip sits on the exit edge.
  const useDirection =
    (exitAtEnd && ((horizontal && tip.col === gridSize - 1) || (!horizontal && tip.row === gridSize - 1))) ||
    (!exitAtEnd && ((horizontal && tip.col === 0) || (!horizontal && tip.row === 0)))
      ? direction
      : headDirection;

  return commitArrow(arrows, colors, useDirection, path, occupiedCells, gridSize);
}

function tryPlaceLineStair(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors) {
  // Pack a dense unit-step Z across this line and a free neighbor (no checkerboard holes).
  const neighborCandidates = shuffle(
    [fixed - 1, fixed + 1].filter((line) => line >= 0 && line < gridSize)
  );

  for (const neighbor of neighborCandidates) {
    const start = Math.min(fixed, neighbor);

    if (!canBuildBandSegment(face, start, 2, horizontal, segment, occupiedCells)) {
      continue;
    }

    const cells = buildZCells({
      face,
      start,
      height: 2,
      horizontal,
      segment,
      exitAtEnd
    });

    if (!cells || cells.length < 3 || hasDuplicateCells(cells)) {
      continue;
    }

    if (cells.some((cell) => occupiedCells.has(getCellKey(cell)))) {
      continue;
    }

    const direction = horizontal ? (exitAtEnd ? "right" : "left") : exitAtEnd ? "down" : "up";

    if (commitArrow(arrows, colors, direction, cells, occupiedCells, gridSize)) {
      return true;
    }
  }

  return false;
}

function packFreeRunsInRange(
  face,
  fixed,
  horizontal,
  rangeStart,
  rangeEnd,
  exitAtEnd,
  gridSize,
  profile,
  occupiedCells,
  arrows,
  colors
) {
  const runs = listFreeRunsInBounds(face, fixed, horizontal, rangeStart, rangeEnd, occupiedCells);

  for (const run of runs) {
    const preferEnd = exitAtEnd;
    const segments = splitRangeIntoSegments(run.start, run.end, profile);
    const ordered = preferEnd ? segments : [...segments].reverse();

    for (const segment of ordered) {
      const width = segment.end - segment.start + 1;

      if (
        width >= 4 &&
        tryPlaceLineStair(face, fixed, horizontal, segment, preferEnd, gridSize, occupiedCells, arrows, colors)
      ) {
        continue;
      }

      if (
        width >= 3 &&
        tryPlaceLineL(face, fixed, horizontal, segment, preferEnd, gridSize, occupiedCells, arrows, colors)
      ) {
        continue;
      }

      if (packLineRange(face, fixed, horizontal, segment, preferEnd, gridSize, occupiedCells, arrows, colors)) {
        continue;
      }

      // If the preferred exit is blocked, try the opposite way.
      packLineRange(face, fixed, horizontal, segment, !preferEnd, gridSize, occupiedCells, arrows, colors);
    }
  }
}

function packLineRange(face, fixed, horizontal, segment, exitAtEnd, gridSize, occupiedCells, arrows, colors) {
  const cells = [];

  for (let index = segment.start; index <= segment.end; index += 1) {
    const cell = horizontal ? { face, row: fixed, col: index } : { face, row: index, col: fixed };

    if (occupiedCells.has(getCellKey(cell))) {
      return false;
    }

    cells.push(cell);
  }

  if (cells.length === 0) {
    return false;
  }

  const direction = horizontal ? (exitAtEnd ? "right" : "left") : exitAtEnd ? "down" : "up";
  const orderedCells = exitAtEnd ? cells : [...cells].reverse();
  return commitArrow(arrows, colors, direction, orderedCells, occupiedCells, gridSize);
}

function listFreeRunsInBounds(face, fixed, horizontal, rangeStart, rangeEnd, occupiedCells) {
  const runs = [];
  let start = null;

  for (let index = rangeStart; index <= rangeEnd; index += 1) {
    const cell = horizontal ? { face, row: fixed, col: index } : { face, row: index, col: fixed };
    const free = !occupiedCells.has(getCellKey(cell));

    if (free && start === null) {
      start = index;
    } else if (!free && start !== null) {
      runs.push({ start, end: index - 1 });
      start = null;
    }
  }

  if (start !== null) {
    runs.push({ start, end: rangeEnd });
  }

  return runs;
}

function canBuildBandSegment(face, start, height, horizontal, segment, occupiedCells) {
  for (let across = 0; across < height; across += 1) {
    for (let along = segment.start; along <= segment.end; along += 1) {
      if (occupiedCells.has(getCellKey(bandCell(face, start, horizontal, along, across)))) {
        return false;
      }
    }
  }

  return segment.end >= segment.start;
}

function fillEdgeLeftovers(face, gridSize, occupiedCells, arrows, colors) {
  const last = gridSize - 1;

  for (let index = 0; index < gridSize; index += 1) {
    const edgeCells = [
      { cell: { face, row: 0, col: index }, direction: "up" },
      { cell: { face, row: last, col: index }, direction: "down" },
      { cell: { face, row: index, col: 0 }, direction: "left" },
      { cell: { face, row: index, col: last }, direction: "right" }
    ];

    for (const { cell, direction } of edgeCells) {
      if (occupiedCells.has(getCellKey(cell))) {
        continue;
      }

      const inward = OPPOSITE_DIRECTION[direction];
      const inwardCells = [];
      let cursor = cell;

      while (inwardCells.length < 4) {
        const next = stepSameFace(cursor, inward, gridSize);

        if (!next || occupiedCells.has(getCellKey(next))) {
          break;
        }

        inwardCells.push(next);
        cursor = next;
      }

      if (inwardCells.length === 0) {
        continue;
      }

      commitArrow(arrows, colors, direction, [...inwardCells.slice().reverse(), cell], occupiedCells, gridSize);
    }
  }
}

function listFreeRuns(face, fixed, horizontal, gridSize, occupiedCells) {
  const runs = [];
  let start = null;

  for (let index = 0; index < gridSize; index += 1) {
    const cell = horizontal ? { face, row: fixed, col: index } : { face, row: index, col: fixed };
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

  const minSegment = Math.max(1, profile.minSegment ?? 1);
  const maxSegments = Math.max(
    1,
    Math.min(profile.maxSegmentsPerBand ?? 3, Math.floor(length / minSegment) || 1)
  );
  const segmentCount = 1 + randomInt(maxSegments);
  const cuts = new Set([rangeStart, rangeEnd + 1]);
  let guard = 0;

  while (cuts.size < segmentCount + 1 && guard < segmentCount * 12) {
    guard += 1;
    const cut = rangeStart + minSegment + randomInt(Math.max(1, length - minSegment));

    if (cut > rangeStart && cut < rangeEnd + 1) {
      cuts.add(cut);
    }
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

  return mergeTinySegments(segments, minSegment);
}

function mergeTinySegments(segments, minSegment) {
  if (segments.length <= 1) {
    return segments;
  }

  const merged = [];

  for (const segment of segments) {
    if (merged.length > 0 && segment.end - segment.start + 1 < minSegment) {
      merged[merged.length - 1].end = segment.end;
    } else {
      merged.push({ ...segment });
    }
  }

  if (merged.length >= 2) {
    const last = merged[merged.length - 1];

    if (last.end - last.start + 1 < minSegment) {
      merged[merged.length - 2].end = last.end;
      merged.pop();
    }
  }

  return merged;
}

function hasDuplicateCells(cells) {
  const seen = new Set();

  for (const cell of cells) {
    const key = getCellKey(cell);

    if (seen.has(key)) {
      return true;
    }

    seen.add(key);
  }

  return false;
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

function getDifficultyProfile(templateLevel, gridSize) {
  const base = DIFFICULTY_PROFILES[templateLevel.id] ?? DEFAULT_PROFILE;

  return {
    ...base,
    minSegment: Math.min(base.minSegment, Math.max(2, Math.floor(gridSize / 8))),
    shapeWeights: { ...base.shapeWeights }
  };
}

// Tracks blocking relationships while a board is being filled and keeps an explicit
// topological solve order. Strict placements (clear exit ray) simply go to the front
// of the order. Chained placements (exit ray blocked) are only accepted when every
// blocker on their ray sits earlier in the order than every arrow whose ray crosses
// their cells — so blocking edges can never form a cycle and every generated board is
// solvable by construction (solveLevelFast still verifies it before accepting).
function createChainTracker(gridSize) {
  const tracker = {
    order: [],
    positions: new Map(),
    occupiedBy: new Map(),
    rayCover: new Map(),
    nextSeq: 0,
    pendingInsertIndex: null
  };

  tracker.onPlaced = (direction, cells) => {
    const seq = tracker.nextSeq;
    tracker.nextSeq += 1;

    for (const cell of cells) {
      tracker.occupiedBy.set(getCellKey(cell), seq);
    }

    let cursor = cells[cells.length - 1];

    while (true) {
      const next = stepSameFace(cursor, direction, gridSize);

      if (!next) {
        break;
      }

      const key = getCellKey(next);
      let bucket = tracker.rayCover.get(key);

      if (!bucket) {
        bucket = new Set();
        tracker.rayCover.set(key, bucket);
      }

      bucket.add(seq);
      cursor = next;
    }

    const insertIndex = tracker.pendingInsertIndex ?? 0;
    tracker.pendingInsertIndex = null;
    tracker.order.splice(insertIndex, 0, seq);

    for (let index = insertIndex; index < tracker.order.length; index += 1) {
      tracker.positions.set(tracker.order[index], index);
    }
  };

  tracker.tryChain = (direction, cells) => {
    let maxBlockerPosition = -1;
    let cursor = cells[cells.length - 1];

    while (true) {
      const next = stepSameFace(cursor, direction, gridSize);

      if (!next) {
        break;
      }

      const owner = tracker.occupiedBy.get(getCellKey(next));

      if (owner !== undefined) {
        maxBlockerPosition = Math.max(maxBlockerPosition, tracker.positions.get(owner));
      }

      cursor = next;
    }

    let minCrosserPosition = Infinity;

    for (const cell of cells) {
      const bucket = tracker.rayCover.get(getCellKey(cell));

      if (!bucket) {
        continue;
      }

      for (const seq of bucket) {
        minCrosserPosition = Math.min(minCrosserPosition, tracker.positions.get(seq));
      }
    }

    if (maxBlockerPosition >= minCrosserPosition) {
      return false;
    }

    tracker.pendingInsertIndex = maxBlockerPosition + 1;
    return true;
  };

  return tracker;
}

// The game blocks an arrow on its own body (every own cell except the tail). While
// sliding, the body vacates one path-cell per move, so an own cell on the exit ray
// only blocks when the head reaches it before it slides away: with the cell at path
// index i and ray distance d, the arrow is stuck iff i >= d. The tail (i = 0) never
// blocks, matching PuzzleState.getBlockers.
function isSelfBlocking(cells, direction, gridSize) {
  const indexByKey = new Map();

  for (let index = 0; index < cells.length; index += 1) {
    indexByKey.set(getCellKey(cells[index]), index);
  }

  let cursor = cells[cells.length - 1];
  let distance = 0;

  while (true) {
    const next = stepSameFace(cursor, direction, gridSize);

    if (!next) {
      return false;
    }

    distance += 1;
    const ownIndex = indexByKey.get(getCellKey(next));

    if (ownIndex !== undefined && ownIndex >= distance) {
      return true;
    }

    cursor = next;
  }
}

// Places an arrow when it provably keeps the board solvable: it must not trap its
// head behind its own body, and either its exit ray is clear right now or the chain
// tracker accepts it as a one-way blocking chain.
function commitArrow(arrows, colors, direction, cells, occupiedCells, gridSize) {
  if (isSelfBlocking(cells, direction, gridSize)) {
    return false;
  }

  if (isExitRayClear(cells[cells.length - 1], direction, gridSize, occupiedCells)) {
    pushArrow(arrows, colors, direction, cells, occupiedCells);
    return true;
  }

  if (occupiedCells.tryChain?.(direction, cells)) {
    pushArrow(arrows, colors, direction, cells, occupiedCells);
    return true;
  }

  return false;
}

function pushArrow(arrows, colors, direction, cells, occupiedCells) {
  arrows.push({
    id: `random-arrow-${arrows.length + 1}`,
    direction,
    color: colors[arrows.length % colors.length],
    cells: cloneCells(cells)
  });

  for (const cell of cells) {
    occupiedCells.add(getCellKey(cell));
  }

  occupiedCells.onPlaced?.(direction, cells);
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
    return { cell: sameFace, wrapped: false };
  }

  const wrapped = wrapToAdjacentFace(cell, direction, gridSize);
  return wrapped ? { cell: wrapped, wrapped: true } : null;
}

function wrapToAdjacentFace(cell, direction, gridSize) {
  const last = gridSize - 1;
  const { face, row, col } = cell;

  switch (face) {
    case "front":
      if (direction === "right" && col === last) return { face: "right", row, col: 0 };
      if (direction === "left" && col === 0) return { face: "left", row, col: last };
      if (direction === "up" && row === 0) return { face: "top", row: last, col };
      if (direction === "down" && row === last) return { face: "bottom", row: 0, col };
      return null;
    case "back":
      if (direction === "right" && col === last) return { face: "left", row, col: 0 };
      if (direction === "left" && col === 0) return { face: "right", row, col: last };
      if (direction === "up" && row === 0) return { face: "top", row: 0, col: last - col };
      if (direction === "down" && row === last) return { face: "bottom", row: last, col: last - col };
      return null;
    case "right":
      if (direction === "right" && col === last) return { face: "back", row, col: 0 };
      if (direction === "left" && col === 0) return { face: "front", row, col: last };
      if (direction === "up" && row === 0) return { face: "top", row: last - col, col: last };
      if (direction === "down" && row === last) return { face: "bottom", row: col, col: last };
      return null;
    case "left":
      if (direction === "right" && col === last) return { face: "front", row, col: 0 };
      if (direction === "left" && col === 0) return { face: "back", row, col: last };
      if (direction === "up" && row === 0) return { face: "top", row: col, col: 0 };
      if (direction === "down" && row === last) return { face: "bottom", row: last - col, col: 0 };
      return null;
    case "top":
      if (direction === "right" && col === last) return { face: "right", row: 0, col: last - row };
      if (direction === "left" && col === 0) return { face: "left", row: 0, col: row };
      if (direction === "up" && row === 0) return { face: "back", row: 0, col: last - col };
      if (direction === "down" && row === last) return { face: "front", row: 0, col };
      return null;
    case "bottom":
      if (direction === "right" && col === last) return { face: "right", row: last, col: row };
      if (direction === "left" && col === 0) return { face: "left", row: last, col: last - row };
      if (direction === "up" && row === 0) return { face: "front", row: last, col };
      if (direction === "down" && row === last) return { face: "back", row: last, col: last - col };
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

function cellFromKey(key) {
  const [face, row, col] = key.split(":");
  return {
    face,
    row: Number(row),
    col: Number(col)
  };
}

function cloneCells(cells) {
  return cells.map((cell) => ({ ...cell }));
}

function isOutsideGrid(cell, gridSize) {
  return cell.row < 0 || cell.row >= gridSize || cell.col < 0 || cell.col >= gridSize;
}

function isEdgeCell(cell, gridSize) {
  return cell.row === 0 || cell.row === gridSize - 1 || cell.col === 0 || cell.col === gridSize - 1;
}

function getSameFaceNeighbors(cell, gridSize) {
  return DIRECTIONS.map((direction) => stepSameFace(cell, direction, gridSize)).filter(Boolean);
}

function distanceToEdge(cell, direction, gridSize) {
  switch (direction) {
    case "up":
      return cell.row;
    case "down":
      return gridSize - 1 - cell.row;
    case "left":
      return cell.col;
    case "right":
      return gridSize - 1 - cell.col;
    default:
      return 0;
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function shuffle(items) {
  const clone = [...items];

  for (let index = clone.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [clone[index], clone[swapIndex]] = [clone[swapIndex], clone[index]];
  }

  return clone;
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function randomIntInclusive(min, max) {
  return min + randomInt(max - min + 1);
}

function randomInt(limit) {
  return Math.floor(Math.random() * limit);
}
