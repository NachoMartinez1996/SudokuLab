import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  countSolutions,
  findConflicts,
  generatePuzzle,
  getCandidateMask,
  maskToDigits,
  solveSudoku,
} from '../engine.js';

const sample = [
  5,3,0,0,7,0,0,0,0,
  6,0,0,1,9,5,0,0,0,
  0,9,8,0,0,0,0,6,0,
  8,0,0,0,6,0,0,0,3,
  4,0,0,8,0,3,0,0,1,
  7,0,0,0,2,0,0,0,6,
  0,6,0,0,0,0,2,8,0,
  0,0,0,4,1,9,0,0,5,
  0,0,0,0,8,0,0,7,9,
];
const knownSolution = [
  5,3,4,6,7,8,9,1,2,
  6,7,2,1,9,5,3,4,8,
  1,9,8,3,4,2,5,6,7,
  8,5,9,7,6,1,4,2,3,
  4,2,6,8,5,3,7,9,1,
  7,1,3,9,2,4,8,5,6,
  9,6,1,5,3,7,2,8,4,
  2,8,7,4,1,9,6,3,5,
  3,4,5,2,8,6,1,7,9,
];

assert.equal(countSolutions(sample, 2), 1, 'El sudoku de prueba tiene solución única.');
assert.deepEqual(solveSudoku(sample), knownSolution, 'El solucionador devuelve la grilla completa.');
assert.deepEqual(maskToDigits(getCandidateMask(sample, 2)), [1, 2, 4], 'Los candidatos se calculan correctamente.');
assert.equal(findConflicts(sample).size, 0, 'El tablero de prueba no tiene conflictos.');
const conflictBoard = sample.slice();
conflictBoard[2] = 5;
assert.ok(findConflicts(conflictBoard).has(0) && findConflicts(conflictBoard).has(2), 'Detecta números repetidos en una fila.');

for (const difficulty of Object.keys(DIFFICULTIES)) {
  const start = performance.now();
  const generated = generatePuzzle(difficulty);
  const duration = Math.round(performance.now() - start);
  assert.equal(generated.unique, true, `${difficulty}: el generador confirma unicidad.`);
  assert.equal(countSolutions(generated.puzzle, 2), 1, `${difficulty}: exactamente una solución.`);
  assert.deepEqual(solveSudoku(generated.puzzle), generated.solution, `${difficulty}: el solucionador recupera su solución.`);
  assert.equal(generated.puzzle.every((value, i) => value === 0 || value === generated.solution[i]), true, `${difficulty}: las pistas coinciden con la solución.`);
  console.log(`${DIFFICULTIES[difficulty].label}: ${generated.clues} pistas, solución única, ${duration} ms`);
}

console.log('Todas las pruebas del motor de Sudoku pasaron.');
