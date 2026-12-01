# Rubik's Cube Solver (`rubiks-cube-solver-01-run-20261129`)

Pure Node 22 erasable-TypeScript 3x3x3 Rubik's Cube solver using 6-view (3 symmetry axes x forward/inverse) Kociemba two-phase search with exact BFS coordinate pruning tables (`FlipSlice`, `TwistSlice`, `FlipTwist`, `CPSlice`, `UDESlice`) and deterministic node-budgeted iterative deepening.

## Usage
```bash
node main.ts
```
Reads `/input/<id>/cube.txt` (or `MAKEFUN_INPUT_DIR`) and writes `/output/<id>/solution.txt` (or `MAKEFUN_OUTPUT_DIR`).
