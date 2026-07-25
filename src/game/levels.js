export const GRID_SIZE = 3;

const c = (face, row, col) => ({ face, row, col });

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
      { id: "easy-front-exit", direction: "right", cells: [c("front", 1, 2)] },
      { id: "easy-top-turn", direction: "left", cells: [c("top", 2, 1), c("top", 2, 0)] },
      { id: "easy-right-short", direction: "up", cells: [c("right", 1, 1), c("right", 0, 1)] },
      { id: "easy-left-hook", direction: "down", cells: [c("left", 0, 2), c("left", 1, 2)] },
      { id: "easy-bottom-run", direction: "left", cells: [c("bottom", 2, 2), c("bottom", 2, 1)] },
      { id: "easy-back-one", direction: "right", cells: [c("back", 0, 2)] },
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
      { id: "medium-front-lock", direction: "right", cells: [c("front", 1, 1), c("front", 1, 2)] },
      { id: "medium-top-zig", direction: "down", cells: [c("top", 0, 0), c("top", 1, 0), c("top", 1, 1)] },
      { id: "medium-right-drop", direction: "down", cells: [c("right", 0, 2), c("right", 1, 2), c("right", 2, 2)] },
      { id: "medium-back-lane", direction: "left", cells: [c("back", 2, 2), c("back", 2, 1), c("back", 2, 0)] },
      {
        id: "medium-left-bottom",
        direction: "up",
        cells: [c("left", 2, 0), c("left", 2, 1), c("bottom", 2, 0), c("bottom", 1, 0)]
      },
      { id: "medium-bottom-hook", direction: "right", cells: [c("bottom", 0, 0), c("bottom", 0, 1)] },
      { id: "medium-back-short", direction: "up", cells: [c("back", 1, 1), c("back", 0, 1)] },
      { id: "medium-left-short", direction: "left", cells: [c("left", 0, 0)] }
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
          c("bottom", 1, 1)
        ]
      },
      { id: "hard-front-wall", direction: "right", cells: [c("front", 1, 2)] },
      { id: "hard-front-key", direction: "right", cells: [c("front", 0, 2)] },
      { id: "hard-top-crook", direction: "left", cells: [c("top", 0, 2), c("top", 0, 1), c("top", 1, 1)] },
      { id: "hard-right-crook", direction: "down", cells: [c("right", 0, 2), c("right", 1, 2), c("right", 2, 2)] },
      { id: "hard-back-crook", direction: "left", cells: [c("back", 0, 2), c("back", 0, 1), c("back", 0, 0)] },
      { id: "hard-left-drop", direction: "down", cells: [c("left", 0, 0), c("left", 1, 0), c("left", 2, 0)] },
      { id: "hard-bottom-snake", direction: "up", cells: [c("bottom", 2, 0), c("bottom", 1, 0), c("bottom", 0, 0)] },
      { id: "hard-bottom-key", direction: "left", cells: [c("bottom", 0, 2), c("bottom", 0, 1)] },
      { id: "hard-back-key", direction: "up", cells: [c("back", 2, 2), c("back", 1, 2)] },
      { id: "hard-left-key", direction: "left", cells: [c("left", 2, 2), c("left", 2, 1)] },
      { id: "hard-top-key", direction: "left", cells: [c("top", 2, 0)] }
    ]
  }
];
