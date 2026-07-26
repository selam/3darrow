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
    maxSegmentsPerBand: 3,
    tallBandChance: 0.4,
    deepBandChance: 0.12,
    leftoverBendChance: 0.4,
    shapeWeights: {
      L: 0.16,
      U: 0.1,
      C: 0.06,
      hairpin: 0.1,
      S: 0.06,
      Z: 0.16,
      meander: 0.16,
      spiral: 0.06,
      P: 0.04,
      G: 0.03,
      wrap: 0.07
    }
  },
  "medium-wraps": {
    minSegment: 3,
    maxSegmentsPerBand: 4,
    tallBandChance: 0.65,
    deepBandChance: 0.22,
    leftoverBendChance: 0.5,
    shapeWeights: {
      L: 0.08,
      U: 0.06,
      C: 0.05,
      hairpin: 0.1,
      S: 0.08,
      Z: 0.18,
      meander: 0.22,
      spiral: 0.1,
      P: 0.05,
      G: 0.04,
      wrap: 0.04
    }
  },
  "hard-six-face": {
    minSegment: 4,
    maxSegmentsPerBand: 5,
    tallBandChance: 0.85,
    deepBandChance: 0.35,
    leftoverBendChance: 0.55,
    shapeWeights: {
      L: 0.1,
      U: 0.03,
      C: 0.2,
      hairpin: 0.1,
      S: 0.1,
      Z: 0.2,
      meander: 0.26,
      spiral: 0.1,
      P: 0.05,
      G: 0.1,
      wrap: 0.3
    }
  }
};

const ARROW_COLORS = ["black", "red", "blue", "orange"];
const DEFAULT_PROFILE = DIFFICULTY_PROFILES["medium-wraps"];

let randomLevelCount = 0;

export function generateRandomLevel(templateLevel, gridSize = templateLevel.gridSize) {
  const profile = getDifficultyProfile(templateLevel, gridSize);
  const levelAttempts = gridSize >= 40 ? 2 : 4;

  for (let attempt = 0; attempt < levelAttempts; attempt += 1) {
    try {
      const level = createCandidateLevel(templateLevel, gridSize, profile);
      validateLevel(level);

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

  const head = cells[cells.length - 1];

  if (!isExitRayClear(head, direction, gridSize, occupiedCells)) {
    return false;
  }

  pushArrow(arrows, colors, direction, cells, occupiedCells);
  return true;
}

function chooseShape(profile, height, width) {
  const weights = { ...profile.shapeWeights };

  // Prefer space-filling serpentine on tall bands (matches dense reference faces).
  if (height >= 3) {
    weights.meander *= 1.6;
    weights.spiral *= 1.2;
  }

  if (height < 3) {
    weights.P = 0;
    weights.G = 0;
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

  if (!isExitRayClear(head, direction, gridSize, occupiedCells) || hasDuplicateCells(cells)) {
    return false;
  }

  pushArrow(arrows, colors, direction, cells, occupiedCells);
  return true;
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
  const head = tip;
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

  if (!isExitRayClear(head, useDirection, gridSize, occupiedCells)) {
    return false;
  }

  pushArrow(arrows, colors, useDirection, path, occupiedCells);
  return true;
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
    const head = cells[cells.length - 1];

    if (!isExitRayClear(head, direction, gridSize, occupiedCells)) {
      continue;
    }

    pushArrow(arrows, colors, direction, cells, occupiedCells);
    return true;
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
      // Keep band leftovers as straight runs so neighboring free lines stay exit-clear.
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
  const head = orderedCells[orderedCells.length - 1];

  if (!isExitRayClear(head, direction, gridSize, occupiedCells)) {
    return false;
  }

  pushArrow(arrows, colors, direction, orderedCells, occupiedCells);
  return true;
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

      if (!isExitRayClear(cell, direction, gridSize, occupiedCells)) {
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

      pushArrow(arrows, colors, direction, [...inwardCells.slice().reverse(), cell], occupiedCells);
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

function cloneCells(cells) {
  return cells.map((cell) => ({ ...cell }));
}

function isOutsideGrid(cell, gridSize) {
  return cell.row < 0 || cell.row >= gridSize || cell.col < 0 || cell.col >= gridSize;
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
