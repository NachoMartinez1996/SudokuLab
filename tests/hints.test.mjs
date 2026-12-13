import assert from 'node:assert/strict';
import {explainHint} from '../hints.js';

const solution = Array.from({length:81},(_,i) => {
  const row = Math.floor(i/9);
  return (row*3 + Math.floor(row/3) + i%9)%9+1;
});
for (let index=0; index<81; index++) {
  const board = solution.slice();
  board[index] = 0;
  const [step] = explainHint(board,index);
  assert.equal(step.kind,'place');
  assert.equal(step.index,index);
  assert.equal(step.value,solution[index]);
  assert.equal(board[index],0);
}
assert.deepEqual(explainHint(solution),[]);
console.log('OK pistas en 81 posiciones y tablero completo');
