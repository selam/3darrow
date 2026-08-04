import * as THREE from "three";
import "./styles.css";
import { levels } from "./game/levels.js";
import { DIRECTION_DELTAS, PuzzleState } from "./game/puzzle.js";
import { generateRandomLevel } from "./game/randomLevel.js";
import { createArrowBatchRoot, disposeArrowBatch, rebuildArrowBatch } from "./render/arrowBatch.js";
import { createArrowMesh, disposeArrowMesh, pulseBlockedArrow, syncArrowMesh, updateBlockedPulse } from "./render/arrowMesh.js";
import { createGridMesh } from "./render/gridMesh.js";
import { pickCellFromRay } from "./render/pickCell.js";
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
const hud = document.querySelector(".hud");
const menuToggle = document.querySelector("#menu-toggle");
const MAX_CLICK_DRAG = 6;
const MAX_TOUCH_DRAG = 14;
const MIN_RANDOM_GRID_SIZE = 15;
const MAX_RANDOM_GRID_SIZE = 30;
const DEFAULT_STEP_DURATION = 0.18;
const MAX_TOTAL_ANIMATION_DURATION = 1.0;
const MIN_STEP_DURATION = 0.01;

let currentLevelIndex = 0;
let level = levels[currentLevelIndex];
let puzzle = new PuzzleState(level);
const { renderer, scene, camera, controls, resize } = createGameScene(canvas);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clock = new THREE.Clock();
const gridLayer = new THREE.Group();
const staticArrowLayer = createArrowBatchRoot();
const liveArrowLayer = new THREE.Group();
const liveArrowMeshes = new Map();
const liveArrowIds = new Set();
const cellOwnerByKey = new Map();
const activeAnimations = [];
let pointerStart = null;
let showGrid = false;
let hasActivePulse = false;

scene.add(gridLayer, staticArrowLayer, liveArrowLayer);
populateLevelSelect();
resetButton.addEventListener("click", resetGame);
randomButton.addEventListener("click", handleRandomLevel);
toggleGridButton.addEventListener("click", handleToggleGrid);
levelSelect.addEventListener("change", handleLevelChange);
menuToggle.addEventListener("click", handleMenuToggle);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointerup", handlePointerUp);
canvas.addEventListener("pointercancel", handlePointerCancel);
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

resetGame();
animate();

function resetGame() {
  puzzle.reset();
  activeAnimations.length = 0;
  hasActivePulse = false;
  clearLiveArrows();
  disposeArrowBatch(staticArrowLayer);
  redrawGrid();
  rebuildStaticArrowBatch();
  rebuildCellOwnerIndex();
  updateRendererBudget();
  updateHud();
  closeMenu();
  setMessage(`Level: ${level.name}. Click a clear arrow once. Freed arrows leave the cube; blocked arrows return.`);
}

function handleMenuToggle() {
  const isOpen = hud.classList.toggle("menu-open");
  menuToggle.setAttribute("aria-expanded", isOpen.toString());
  menuToggle.textContent = isOpen ? "Close" : "Menu";
}

function closeMenu() {
  hud.classList.remove("menu-open");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.textContent = "Menu";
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
  closeMenu();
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
  if (!event.isPrimary) {
    pointerStart = null;
    return;
  }

  pointerStart = {
    x: event.clientX,
    y: event.clientY,
    maxDrag: event.pointerType === "touch" ? MAX_TOUCH_DRAG : MAX_CLICK_DRAG
  };
}

function handlePointerUp(event) {
  if (!pointerStart) {
    return;
  }

  const dragDistance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  const maxDrag = pointerStart.maxDrag;
  pointerStart = null;

  if (dragDistance > maxDrag) {
    return;
  }

  if (activeAnimations.length > 0) {
    return;
  }

  const arrowId = pickArrowId(event);

  if (!arrowId) {
    return;
  }

  const arrow = puzzle.getArrow(arrowId);

  if (!arrow) {
    return;
  }

  const startCells = cloneCells(arrow.cells);
  const result = puzzle.tryFreeArrow(arrowId);

  if (result.status === "blocked") {
    const arrowMesh = promoteLiveArrow(arrow);
    pulseBlockedArrow(arrowMesh);
    hasActivePulse = true;
    setMessage(`Blocked by ${result.blockers.length} arrow${result.blockers.length === 1 ? "" : "s"}.`);
    return;
  }

  if (result.status !== "returned" && result.status !== "freed") {
    return;
  }

  promoteLiveArrow(result.arrow);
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

function handlePointerCancel() {
  pointerStart = null;
}

function pickArrowId(event) {
  const bounds = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -(((event.clientY - bounds.top) / bounds.height) * 2 - 1);

  raycaster.setFromCamera(pointer, camera);
  const cell = pickCellFromRay(raycaster.ray, level.gridSize);

  if (!cell) {
    return null;
  }

  return cellOwnerByKey.get(getCellKey(cell)) ?? null;
}

function rebuildCellOwnerIndex() {
  cellOwnerByKey.clear();

  for (const arrow of puzzle.getActiveArrows()) {
    for (const cell of arrow.cells) {
      cellOwnerByKey.set(getCellKey(cell), arrow.id);
    }
  }
}

function getCellKey(cell) {
  return `${cell.face}:${cell.row}:${cell.col}`;
}

function updateRendererBudget() {
  const arrowCount = puzzle.getActiveArrows().length;
  const pixelRatio =
    arrowCount > 400 ? 1 : arrowCount > 180 ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
}

function rebuildStaticArrowBatch() {
  rebuildArrowBatch(staticArrowLayer, puzzle.getActiveArrows(), level.gridSize, liveArrowIds);
}

function promoteLiveArrow(arrow) {
  const existing = liveArrowMeshes.get(arrow.id);

  if (existing) {
    syncArrowMesh(existing, arrow, arrow.cells, level.gridSize);
    return existing;
  }

  liveArrowIds.add(arrow.id);
  rebuildStaticArrowBatch();

  const mesh = createArrowMesh(arrow, level.gridSize);
  liveArrowMeshes.set(arrow.id, mesh);
  liveArrowLayer.add(mesh);
  return mesh;
}

function demoteLiveArrow(arrowId) {
  const mesh = liveArrowMeshes.get(arrowId);

  if (mesh) {
    disposeArrowMesh(mesh);
    liveArrowMeshes.delete(arrowId);
  }

  liveArrowIds.delete(arrowId);
}

function clearLiveArrows() {
  for (const mesh of liveArrowMeshes.values()) {
    disposeArrowMesh(mesh);
  }

  liveArrowMeshes.clear();
  liveArrowIds.clear();
  liveArrowLayer.clear();
}

function isAnimatingArrow(arrowId) {
  return activeAnimations.some((animation) => animation.arrow.id === arrowId);
}

function updateHud() {
  movesEl.textContent = puzzle.moves.toString();
  remainingEl.textContent = puzzle.remaining.toString();
}

function setMessage(message) {
  messageEl.textContent = message;
}

function redrawArrowCells(arrow, cells) {
  const currentMesh = liveArrowMeshes.get(arrow.id);

  if (cells.length === 0) {
    demoteLiveArrow(arrow.id);
    return;
  }

  const arrowState = {
    ...arrow,
    active: true,
    cells
  };

  if (currentMesh) {
    syncArrowMesh(currentMesh, arrowState, cells, level.gridSize);
    return;
  }

  liveArrowIds.add(arrow.id);
  const nextMesh = createArrowMesh(arrowState, level.gridSize);
  liveArrowMeshes.set(arrow.id, nextMesh);
  liveArrowLayer.add(nextMesh);
}

function playSnakeAnimation(result, startCells) {
  if (!result.frames || result.frames.length === 0) {
    demoteLiveArrow(result.arrow.id);
    rebuildStaticArrowBatch();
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
  // Keep long exit paths on large grids from feeling sluggish.
  const totalBudget = Math.max(0.45, MAX_TOTAL_ANIMATION_DURATION * (10 / Math.max(level.gridSize, 10)));
  return Math.max(
    MIN_STEP_DURATION,
    Math.min(DEFAULT_STEP_DURATION, totalBudget / Math.max(frameCount, 1))
  );
}

function animate() {
  requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05);
  resize();
  controls.update();
  updateArrows(delta);
  renderer.render(scene, camera);
}

function updateArrows(delta) {
  let batchNeedsRefresh = false;

  if (hasActivePulse) {
    let pulseStillActive = false;

    for (const [arrowId, group] of liveArrowMeshes.entries()) {
      if (updateBlockedPulse(group)) {
        pulseStillActive = true;
        continue;
      }

      if (!isAnimatingArrow(arrowId)) {
        demoteLiveArrow(arrowId);
        batchNeedsRefresh = true;
      }
    }

    hasActivePulse = pulseStillActive;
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
        demoteLiveArrow(animation.arrow.id);
        activeAnimations.splice(index, 1);
        batchNeedsRefresh = true;
        rebuildCellOwnerIndex();
        updateRendererBudget();
      }
    }
  }

  if (batchNeedsRefresh) {
    rebuildStaticArrowBatch();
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
