/* Sudoku Lab — motor lógico. Sin dependencias externas. */
export const SIZE = 9;
const FULL_MASK = 0x3fe; // bits 1..9

export function boxIndex(row, col) {
  return Math.floor(row / 3) * 3 + Math.floor(col / 3);
}

export function getCandidateMask(board, index) {
  const row = Math.floor(index / 9);
  const col = index % 9;
  let used = 0;
  for (let i = 0; i < 9; i += 1) {
    const rowValue = board[row * 9 + i];
    const colValue = board[i * 9 + col];
    if (rowValue) used |= 1 << rowValue;
    if (colValue) used |= 1 << colValue;
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r += 1) {
    for (let c = boxCol; c < boxCol + 3; c += 1) {
      const value = board[r * 9 + c];
      if (value) used |= 1 << value;
    }
  }
  return FULL_MASK & ~used;
}

export function maskToDigits(mask) {
  const digits = [];
  for (let n = 1; n <= 9; n += 1) {
    if (mask & (1 << n)) digits.push(n);
  }
  return digits;
}

function shuffled(values) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function buildMasks(board) {
  if (!Array.isArray(board) || board.length !== 81 || !board.every(n => Number.isInteger(n) && n >= 0 && n <= 9)) return null;
  const rows = Array(9).fill(0);
  const cols = Array(9).fill(0);
  const boxes = Array(9).fill(0);
  for (let index = 0; index < 81; index += 1) {
    const value = board[index];
    if (!value) continue;
    const row = Math.floor(index / 9);
    const col = index % 9;
    const bit = 1 << value;
    const box = boxIndex(row, col);
    if ((rows[row] & bit) || (cols[col] & bit) || (boxes[box] & bit)) return null;
    rows[row] |= bit;
    cols[col] |= bit;
    boxes[box] |= bit;
  }
  return { rows, cols, boxes };
}

function search(board, masks, limit, randomize) {
  let bestIndex = -1;
  let bestMask = 0;
  let bestCount = 10;

  // Minimum Remaining Values: ramifica primero en la casilla más restringida.
  for (let index = 0; index < 81; index += 1) {
    if (board[index]) continue;
    const row = Math.floor(index / 9);
    const col = index % 9;
    const box = boxIndex(row, col);
    const candidates = FULL_MASK & ~(masks.rows[row] | masks.cols[col] | masks.boxes[box]);
    const count = popcount(candidates);
    if (count === 0) return 0;
    if (count < bestCount) {
      bestCount = count;
      bestIndex = index;
      bestMask = candidates;
      if (count === 1) break;
    }
  }

  if (bestIndex === -1) return 1;

  const row = Math.floor(bestIndex / 9);
  const col = bestIndex % 9;
  const box = boxIndex(row, col);
  let digits = maskToDigits(bestMask);
  if (randomize) digits = shuffled(digits);
  let solutions = 0;

  for (const value of digits) {
    const bit = 1 << value;
    board[bestIndex] = value;
    masks.rows[row] |= bit;
    masks.cols[col] |= bit;
    masks.boxes[box] |= bit;

    solutions += search(board, masks, limit - solutions, randomize);

    board[bestIndex] = 0;
    masks.rows[row] ^= bit;
    masks.cols[col] ^= bit;
    masks.boxes[box] ^= bit;
    if (solutions >= limit) break;
  }
  return solutions;
}

function popcount(value) {
  let count = 0;
  while (value) {
    value &= value - 1;
    count += 1;
  }
  return count;
}

export function countSolutions(input, limit = 2) {
  if (!Array.isArray(input)) return 0;
  const board = input.slice();
  const masks = buildMasks(board);
  if (!masks) return 0;
  return search(board, masks, Math.max(1, limit), false);
}

export function solveSudoku(input, randomize = false) {
  if (!Array.isArray(input)) return null;
  const board = input.slice();
  const masks = buildMasks(board);
  if (!masks) return null;

  function visit() {
    let bestIndex = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let index = 0; index < 81; index += 1) {
      if (board[index]) continue;
      const row = Math.floor(index / 9);
      const col = index % 9;
      const box = boxIndex(row, col);
      const candidates = FULL_MASK & ~(masks.rows[row] | masks.cols[col] | masks.boxes[box]);
      const count = popcount(candidates);
      if (count === 0) return false;
      if (count < bestCount) {
        bestCount = count;
        bestIndex = index;
        bestMask = candidates;
        if (count === 1) break;
      }
    }
    if (bestIndex === -1) return true;

    const row = Math.floor(bestIndex / 9);
    const col = bestIndex % 9;
    const box = boxIndex(row, col);
    for (const value of (randomize ? shuffled(maskToDigits(bestMask)) : maskToDigits(bestMask))) {
      const bit = 1 << value;
      board[bestIndex] = value;
      masks.rows[row] |= bit;
      masks.cols[col] |= bit;
      masks.boxes[box] |= bit;
      if (visit()) return true;
      board[bestIndex] = 0;
      masks.rows[row] ^= bit;
      masks.cols[col] ^= bit;
      masks.boxes[box] ^= bit;
    }
    return false;
  }

  return visit() ? board : null;
}

export const DIFFICULTIES = {
  facil: { label: 'Fácil', targetClues: 40 },
  medio: { label: 'Intermedio', targetClues: 34 },
  dificil: { label: 'Difícil', targetClues: 30 },
  experto: { label: 'Experto', targetClues: 27 },
};

export function generatePuzzle(difficulty = 'medio') {
  if (!Object.hasOwn(DIFFICULTIES, difficulty)) difficulty = 'medio';
  const config = DIFFICULTIES[difficulty];
  const solution = solveSudoku(Array(81).fill(0), true);
  const puzzle = solution.slice();
  const positions = shuffled(Array.from({ length: 81 }, (_, index) => index));
  let clues = 81;

  for (const index of positions) {
    if (clues <= config.targetClues) break;
    const previous = puzzle[index];
    puzzle[index] = 0;
    if (countSolutions(puzzle, 2) === 1) {
      clues -= 1;
    } else {
      puzzle[index] = previous;
    }
  }

  return {
    puzzle,
    solution,
    clues,
    difficulty,
    unique: countSolutions(puzzle, 2) === 1,
  };
}

export function findConflicts(board) {
  const conflicts = new Set();
  const inspectGroup = (indices) => {
    const byValue = new Map();
    for (const index of indices) {
      const value = board[index];
      if (!value) continue;
      if (!byValue.has(value)) byValue.set(value, []);
      byValue.get(value).push(index);
    }
    for (const group of byValue.values()) {
      if (group.length > 1) group.forEach((index) => conflicts.add(index));
    }
  };

  for (let unit = 0; unit < 9; unit += 1) {
    inspectGroup(Array.from({ length: 9 }, (_, offset) => unit * 9 + offset));
    inspectGroup(Array.from({ length: 9 }, (_, offset) => offset * 9 + unit));
    const startRow = Math.floor(unit / 3) * 3;
    const startCol = (unit % 3) * 3;
    inspectGroup(Array.from({ length: 9 }, (_, offset) => (
      (startRow + Math.floor(offset / 3)) * 9 + startCol + (offset % 3)
    )));
  }
  return conflicts;
}
