import * as THREE from "three";
import "./styles.css";
import { levels } from "./game/levels.js";
import { DIRECTION_DELTAS, PuzzleState } from "./game/puzzle.js";
import { generateRandomLevel } from "./game/randomLevel.js";
import { createArrowMesh, pulseBlockedArrow, updateBlockedPulse } from "./render/arrowMesh.js";
import { createGridMesh } from "./render/gridMesh.js";
import { createGameScene } from "./render/scene.js";

const canvas = document.querySelector("#game-canvas");
const movesEl = document.querySelector("#moves");
const remainingEl = document.querySelector("#remaining");
const messageEl = document.querySelector("#message");
const resetButton = document.querySelector("#reset");
const randomButton = document.querySelector("#random");
const toggleGridButton = document.querySelector("#toggle-grid");
const levelSelect = document.querySelector("#level-select");
const gridSizeInput = document.querySelector("#grid-size-input");
const MAX_CLICK_DRAG = 6;
const MIN_RANDOM_GRID_SIZE = 3;
const MAX_RANDOM_GRID_SIZE = 500;
const DEFAULT_STEP_DURATION = 0.18;
const MAX_TOTAL_ANIMATION_DURATION = 1.25;
const MIN_STEP_DURATION = 0.012;

let currentLevelIndex = 0;
let level = levels[currentLevelIndex];
let puzzle = new PuzzleState(level);
const { renderer, scene, camera, controls, resize } = createGameScene(canvas);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clock = new THREE.Clock();
const gridLayer = new THREE.Group();
const arrowLayer = new THREE.Group();
const arrowObjects = new Map();
const activeAnimations = [];
let pointerStart = null;
let showGrid = false;

scene.add(gridLayer, arrowLayer);
populateLevelSelect();
resetButton.addEventListener("click", resetGame);
randomButton.addEventListener("click", handleRandomLevel);
toggleGridButton.addEventListener("click", handleToggleGrid);
levelSelect.addEventListener("change", handleLevelChange);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointerup", handlePointerUp);

resetGame();
animate();

function resetGame() {
  puzzle.reset();
  activeAnimations.length = 0;
  arrowObjects.clear();
  arrowLayer.clear();
  redrawGrid();

  for (const arrow of puzzle.getActiveArrows()) {
    const mesh = createArrowMesh(arrow, level.gridSize);
    arrowObjects.set(arrow.id, mesh);
    arrowLayer.add(mesh);
  }

  updateHud();
  setMessage(`Level: ${level.name}. Click a clear arrow once. Freed arrows leave the cube; blocked arrows return.`);
}

function populateLevelSelect() {
  for (const [index, availableLevel] of levels.entries()) {
    const option = document.createElement("option");
    option.value = index.toString();
    option.textContent = availableLevel.name;
    levelSelect.append(option);
  }
}

function handleLevelChange() {
  currentLevelIndex = Number(levelSelect.value);
  level = levels[currentLevelIndex];
  puzzle = new PuzzleState(level);
  resetGame();
}

function handleRandomLevel() {
  if (activeAnimations.length > 0) {
    return;
  }

  const templateLevel = levels[currentLevelIndex];
  const gridSize = getSelectedRandomGridSize();

  try {
    level = generateRandomLevel(templateLevel, gridSize);
    puzzle = new PuzzleState(level);
    resetGame();
    setMessage(`Generated ${level.name}. Reset keeps this random board; choose Random again for a new one.`);
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Could not generate a random level.");
  }
}

function handleToggleGrid() {
  showGrid = !showGrid;
  redrawGrid();
  updateGridButton();
}

function redrawGrid() {
  gridLayer.clear();

  if (showGrid) {
    gridLayer.add(createGridMesh(level.gridSize));
  }
}

function updateGridButton() {
  toggleGridButton.textContent = showGrid ? "Hide Grid" : "Show Grid";
}

function getSelectedRandomGridSize() {
  const value = Math.trunc(Number(gridSizeInput.value));
  const gridSize = Number.isFinite(value)
    ? Math.min(Math.max(value, MIN_RANDOM_GRID_SIZE), MAX_RANDOM_GRID_SIZE)
    : MIN_RANDOM_GRID_SIZE;

  gridSizeInput.value = gridSize.toString();
  return gridSize;
}

function handlePointerDown(event) {
  pointerStart = {
    x: event.clientX,
    y: event.clientY
  };
}

function handlePointerUp(event) {
  if (!pointerStart) {
    return;
  }

  const dragDistance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;

  if (dragDistance > MAX_CLICK_DRAG) {
    return;
  }

  if (activeAnimations.length > 0) {
    return;
  }

  const arrowId = pickArrowId(event);

  if (!arrowId) {
    return;
  }

  const arrowMesh = arrowObjects.get(arrowId);

  if (!arrowMesh) {
    return;
  }

  const startCells = cloneCells(puzzle.getArrow(arrowId).cells);
  const result = puzzle.tryFreeArrow(arrowId);

  if (result.status === "blocked") {
    pulseBlockedArrow(arrowMesh);
    setMessage(`Blocked by ${result.blockers.length} arrow${result.blockers.length === 1 ? "" : "s"}.`);
    return;
  }

  if (result.status !== "returned" && result.status !== "freed") {
    return;
  }

  playSnakeAnimation(result, startCells);
  updateHud();
  setMessage(
    result.won
      ? "You solved the cube!"
      : result.status === "freed"
        ? `Arrow freed in ${result.steps} cell${result.steps === 1 ? "" : "s"}.`
        : `Arrow returned after ${result.steps} cell${result.steps === 1 ? "" : "s"}; path is blocked.`
  );
}

function pickArrowId(event) {
  const bounds = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -(((event.clientY - bounds.top) / bounds.height) * 2 - 1);

  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(scene.children, true);

  for (const { object } of intersections) {
    if (object.userData.blocksArrowPicking) {
      return null;
    }

    const arrowId = getObjectArrowId(object);

    if (arrowId) {
      return arrowId;
    }
  }

  return null;
}

function getObjectArrowId(object) {
  let current = object;

  while (current) {
    if (current.userData.arrowId) {
      return current.userData.arrowId;
    }

    current = current.parent;
  }

  return null;
}

function updateHud() {
  movesEl.textContent = puzzle.moves.toString();
  remainingEl.textContent = puzzle.remaining.toString();
}

function setMessage(message) {
  messageEl.textContent = message;
}

function redrawArrow(arrow) {
  redrawArrowCells(arrow, arrow.cells);
}

function redrawArrowCells(arrow, cells) {
  const currentMesh = arrowObjects.get(arrow.id);

  if (currentMesh) {
    arrowLayer.remove(currentMesh);
    arrowObjects.delete(arrow.id);
  }

  if (cells.length === 0) {
    return;
  }

  const nextMesh = createArrowMesh(
    {
      ...arrow,
      active: true,
      cells
    },
    level.gridSize
  );
  arrowObjects.set(arrow.id, nextMesh);
  arrowLayer.add(nextMesh);
}

function playSnakeAnimation(result, startCells) {
  if (!result.frames || result.frames.length === 0) {
    redrawArrow(result.arrow);
    return;
  }

  activeAnimations.push({
    arrow: result.arrow,
    elapsed: 0,
    keyframes: [startCells, ...result.frames],
    transitionDuration: getStepDuration(result.frames.length),
    transitionIndex: 0
  });
}

function getStepDuration(frameCount) {
  return Math.max(
    MIN_STEP_DURATION,
    Math.min(DEFAULT_STEP_DURATION, MAX_TOTAL_ANIMATION_DURATION / Math.max(frameCount, 1))
  );
}

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.04);
  resize();
  controls.update();
  updateArrows(delta);
  renderer.render(scene, camera);
}

function updateArrows(delta) {
  for (const group of arrowObjects.values()) {
    updateBlockedPulse(group);
  }

  for (let index = activeAnimations.length - 1; index >= 0; index -= 1) {
    const animation = activeAnimations[index];
    animation.elapsed += delta;

    const fromCells = animation.keyframes[animation.transitionIndex];
    const toCells = animation.keyframes[animation.transitionIndex + 1];
    const progress = Math.min(animation.elapsed / animation.transitionDuration, 1);

    redrawArrowCells(animation.arrow, interpolateCells(fromCells, toCells, progress, animation.arrow.direction));

    if (progress >= 1) {
      animation.transitionIndex += 1;
      animation.elapsed = 0;

      if (animation.transitionIndex >= animation.keyframes.length - 1) {
        redrawArrowCells(animation.arrow, animation.arrow.active ? animation.keyframes.at(-1) : []);
        activeAnimations.splice(index, 1);
      }
    }
  }
}

function interpolateCells(fromCells, toCells, progress, direction) {
  const eased = easeInOut(progress);

  if (progress >= 1) {
    return cloneCells(toCells);
  }

  if (isForwardSnakeStep(fromCells, toCells)) {
    return interpolateForwardSnakeStep(fromCells, toCells, eased);
  }

  if (isBackwardSnakeStep(fromCells, toCells)) {
    return interpolateForwardSnakeStep(toCells, fromCells, 1 - eased);
  }

  const maxLength = Math.max(fromCells.length, toCells.length);
  const cells = [];

  for (let index = 0; index < maxLength; index += 1) {
    const fromCell = fromCells[index] ?? toCells[index];
    const toCell = toCells[index] ?? getProjectedCell(fromCell, direction);

    if (!fromCell || !toCell) {
      continue;
    }

    if (fromCell.face !== toCell.face) {
      cells.push(eased < 0.5 ? { ...fromCell } : { ...toCell });
      continue;
    }

    cells.push({
      face: fromCell.face,
      row: lerp(fromCell.row, toCell.row, eased),
      col: lerp(fromCell.col, toCell.col, eased)
    });
  }

  return cells;
}

function interpolateForwardSnakeStep(fromCells, toCells, progress) {
  const path = [...fromCells, toCells.at(-1)];
  const headDistance = fromCells.length - 1 + progress;

  return compactPathCells([
    getPathPoint(path, progress),
    ...path.slice(1, -1).map((cell) => ({ ...cell })),
    getPathPoint(path, headDistance)
  ]);
}

function getPathPoint(path, distance) {
  const segmentIndex = Math.min(Math.floor(distance), path.length - 2);
  const amount = distance - segmentIndex;

  return interpolateCell(path[segmentIndex], path[segmentIndex + 1], amount);
}

function interpolateCell(fromCell, toCell, amount) {
  if (fromCell.face !== toCell.face) {
    return amount < 0.5 ? { ...fromCell } : { ...toCell };
  }

  return {
    face: fromCell.face,
    row: lerp(fromCell.row, toCell.row, amount),
    col: lerp(fromCell.col, toCell.col, amount)
  };
}

function isForwardSnakeStep(fromCells, toCells) {
  if (fromCells.length !== toCells.length || fromCells.length < 2) {
    return false;
  }

  return fromCells.slice(1).every((cell, index) => cellsMatch(cell, toCells[index]));
}

function isBackwardSnakeStep(fromCells, toCells) {
  if (fromCells.length !== toCells.length || fromCells.length < 2) {
    return false;
  }

  return toCells.slice(1).every((cell, index) => cellsMatch(cell, fromCells[index]));
}

function compactPathCells(cells) {
  return cells.filter((cell, index) => index === 0 || !cellsMatch(cell, cells[index - 1]));
}

function cellsMatch(a, b) {
  return a.face === b.face && a.row === b.row && a.col === b.col;
}

function getProjectedCell(cell, direction) {
  const delta = DIRECTION_DELTAS[direction];

  if (!delta) {
    return { ...cell };
  }

  return {
    face: cell.face,
    row: cell.row + delta.row,
    col: cell.col + delta.col
  };
}

function cloneCells(cells) {
  return cells.map((cell) => ({ ...cell }));
}

function easeInOut(value) {
  return value * value * (3 - 2 * value);
}

function lerp(start, end, amount) {
  return start + (end - start) * amount;
}
