import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as engine from '../engine.js';

const source = readFileSync(new URL('../app.js',import.meta.url),'utf8');
const validator = source.slice(source.indexOf('const MAX_HISTORY'),source.indexOf('const $ =')) +
  source.slice(source.indexOf('function loadSavedGame('),source.indexOf('function createGame('));
const load = new Function('countSolutions','solveSudoku','DIFFICULTIES',validator+';return loadSavedGame')(
  engine.countSolutions,engine.solveSudoku,engine.DIFFICULTIES);
const board = Array.from({length:81},(_,i) => {
  const row = Math.floor(i/9);
  return (row*3 + Math.floor(row/3) + i%9)%9+1;
});
const saved = {version:2,puzzle:board.slice(),board,notes:Array(81).fill(0),paused:true};
saved.puzzle[0] = 0;
const restore = changes => load(JSON.stringify({...saved,...changes}));
assert.equal(restore({}).isComplete,true);
assert.equal(restore({version:1}).legacyComplete,true);
assert.equal(restore({board:saved.puzzle}).paused,true);
assert.equal(restore({version:99}),null);
assert.equal(restore({board:Array(81).fill(0)}),null);
assert.equal(restore({puzzle:Array(81).fill(0)}),null);
assert.equal(restore({notes:[]}),null);
console.log('OK recuperación, pausa, legado y partidas inválidas');
