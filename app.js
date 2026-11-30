import {
  DIFFICULTIES,
  countSolutions,
  findConflicts,
  generatePuzzle,
  getCandidateMask,
  maskToDigits,
} from './engine.js';

const STORAGE_KEY = 'sudoku-lab-game-v1';
const $ = (selector) => document.querySelector(selector);
const boardElement = $('#sudokuBoard');
const toastElement = $('#toast');
const modalElement = $('#completionModal');
const loadingOverlay = $('#loadingOverlay');

let game = null;
let noteMode = false;
let showCandidates = false;
let undoStack = [];
let redoStack = [];
let toastTimer = null;
let installPrompt = null;
let lastSavedAt = 0;
let storageWarningShown = false;

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function showToast(message, kind = 'info') {
  toastElement.textContent = message;
  toastElement.dataset.kind = kind;
  toastElement.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastElement.classList.remove('is-visible'), 2700);
}

function snapshot() {
  return {
    board: game.board.slice(),
    notes: game.notes.slice(),
    mistakes: game.mistakes,
    hints: game.hints,
    wrongCells: [...game.wrongCells],
  };
}

function applySnapshot(value) {
  game.board = value.board.slice();
  game.notes = value.notes.slice();
  game.mistakes = value.mistakes;
  game.hints = value.hints;
  game.wrongCells = new Set(value.wrongCells || []);
}

function pushHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > 120) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function saveGame() {
  if (!game) return;
  try {
    const payload = {
      version: 1,
      difficulty: game.difficulty,
      puzzle: game.puzzle,
      solution: game.solution,
      board: game.board,
      notes: game.notes,
      elapsed: game.elapsed,
      mistakes: game.mistakes,
      hints: game.hints,
      wrongCells: [...game.wrongCells],
      isComplete: game.isComplete,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    lastSavedAt = Date.now();
  } catch (error) {
    console.warn('No se pudo guardar la partida localmente.', error);
    if (!storageWarningShown) {
      showToast('El navegador no permitió guardar la partida.', 'warning');
      storageWarningShown = true;
    }
  }
}

function loadSavedGame() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const validArray = (array) => Array.isArray(array) && array.length === 81;
    if (data.version !== 1 || !validArray(data.puzzle) || !validArray(data.solution)
      || !validArray(data.board) || !validArray(data.notes)
      || !data.puzzle.every((n) => Number.isInteger(n) && n >= 0 && n <= 9)
      || !data.solution.every((n) => Number.isInteger(n) && n >= 1 && n <= 9)
      || !data.board.every((n) => Number.isInteger(n) && n >= 0 && n <= 9)) {
      return null;
    }
    if (countSolutions(data.puzzle, 2) !== 1) return null;
    const givensMatch = data.puzzle.every((value, index) => value === 0 || value === data.solution[index]);
    if (!givensMatch) return null;
    return {
      difficulty: DIFFICULTIES[data.difficulty] ? data.difficulty : 'medio',
      puzzle: data.puzzle.slice(),
      solution: data.solution.slice(),
      board: data.board.slice(),
      notes: data.notes.map((n) => Number.isInteger(n) && n >= 0 ? n & 0x3fe : 0),
      elapsed: Math.max(0, Number(data.elapsed) || 0),
      mistakes: Math.max(0, Number(data.mistakes) || 0),
      hints: Math.max(0, Number(data.hints) || 0),
      wrongCells: new Set(Array.isArray(data.wrongCells) ? data.wrongCells.filter((n) => Number.isInteger(n) && n >= 0 && n < 81) : []),
      isComplete: Boolean(data.isComplete),
      paused: false,
    };
  } catch (error) {
    console.warn('No se pudo recuperar la partida guardada.', error);
    return null;
  }
}

function createGame(data) {
  game = {
    difficulty: data.difficulty,
    puzzle: data.puzzle.slice(),
    solution: data.solution.slice(),
    board: data.board.slice(),
    notes: data.notes ? data.notes.slice() : Array(81).fill(0),
    elapsed: data.elapsed || 0,
    mistakes: data.mistakes || 0,
    hints: data.hints || 0,
    wrongCells: data.wrongCells instanceof Set ? new Set(data.wrongCells) : new Set(),
    selected: Math.max(0, data.board.findIndex((value, index) => value === 0 && data.puzzle[index] === 0)),
    paused: false,
    isComplete: Boolean(data.isComplete),
    clues: data.clues || data.puzzle.filter(Boolean).length,
  };
  noteMode = false;
  showCandidates = false;
  undoStack = [];
  redoStack = [];
  $('#difficultySelect').value = game.difficulty;
  $('#noteButton').classList.remove('is-active');
  $('#noteButton').setAttribute('aria-pressed', 'false');
  $('#candidatesButton').classList.remove('is-active');
  $('#candidatesButton').setAttribute('aria-pressed', 'false');
  $('#pauseButton').textContent = 'Pausar';
  $('#pauseButton').setAttribute('aria-pressed', 'false');
  modalElement.hidden = true;
  renderAll();
  saveGame();
  if (game.isComplete) showCompletion();
}

function startNewGame() {
  if (game && !game.isComplete && !window.confirm('¿Empezar una partida nueva? El tablero actual se reemplazará.')) return;
  const difficulty = $('#difficultySelect').value;
  $('#newGameButton').disabled = true;
  $('#difficultySelect').disabled = true;
  loadingOverlay.hidden = false;
  boardElement.setAttribute('aria-busy', 'true');

  // Deja que el navegador pinte el estado de carga antes de generar el tablero.
  window.setTimeout(() => {
    try {
      const generated = generatePuzzle(difficulty);
      if (!generated.unique || countSolutions(generated.puzzle, 2) !== 1) {
        throw new Error('El generador no pudo verificar la unicidad del tablero.');
      }
      createGame({
        ...generated,
        board: generated.puzzle,
        notes: Array(81).fill(0),
        elapsed: 0,
        mistakes: 0,
        hints: 0,
        wrongCells: new Set(),
        isComplete: false,
      });
      showToast(`Nuevo sudoku ${DIFFICULTIES[difficulty].label.toLowerCase()} listo.`, 'success');
    } catch (error) {
      console.error(error);
      showToast('No se pudo generar el tablero. Probá otra vez.', 'warning');
    } finally {
      loadingOverlay.hidden = true;
      boardElement.removeAttribute('aria-busy');
      $('#newGameButton').disabled = false;
      $('#difficultySelect').disabled = false;
    }
  }, 30);
}

function renderBoard() {
  if (!game) return;
  const selectedValue = game.board[game.selected];
  const conflicts = findConflicts(game.board);
  const fragment = document.createDocumentFragment();

  for (let index = 0; index < 81; index += 1) {
    const row = Math.floor(index / 9);
    const col = index % 9;
    const value = game.board[index];
    const cell = document.createElement('button');
    const isGiven = game.puzzle[index] !== 0;
    const isSelected = index === game.selected;
    const isPeer = !isSelected && (row === Math.floor(game.selected / 9)
      || col === game.selected % 9
      || (Math.floor(row / 3) === Math.floor(game.selected / 9 / 3)
        && Math.floor(col / 3) === Math.floor((game.selected % 9) / 3)));
    const sameValue = Boolean(selectedValue && value === selectedValue && !isSelected);
    cell.type = 'button';
    cell.className = 'sudoku-cell';
    if (isGiven) cell.classList.add('is-given');
    if (isSelected) cell.classList.add('is-selected');
    if (isPeer) cell.classList.add('is-peer');
    if (sameValue) cell.classList.add('same-value');
    if (conflicts.has(index)) cell.classList.add('has-conflict');
    if (game.wrongCells.has(index)) cell.classList.add('is-wrong');
    if (game.paused) cell.classList.add('is-paused');
    if (col === 2 || col === 5) cell.classList.add('box-right');
    if (row === 2 || row === 5) cell.classList.add('box-bottom');
    cell.dataset.index = String(index);
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-selected', String(isSelected));
    cell.tabIndex = isSelected ? 0 : -1;
    const cellDescription = value ? `Fila ${row + 1}, columna ${col + 1}, ${value}${isGiven ? ', número inicial' : ''}`
      : `Fila ${row + 1}, columna ${col + 1}, vacía`;
    cell.setAttribute('aria-label', cellDescription);

    if (value) {
      const number = document.createElement('span');
      number.className = 'cell-value';
      number.textContent = String(value);
      cell.append(number);
    } else {
      const noteMask = showCandidates ? getCandidateMask(game.board, index) : game.notes[index];
      if (noteMask) {
        const notes = document.createElement('span');
        notes.className = 'cell-notes';
        for (let digit = 1; digit <= 9; digit += 1) {
          const note = document.createElement('span');
          note.textContent = noteMask & (1 << digit) ? String(digit) : '';
          notes.append(note);
        }
        cell.append(notes);
      }
    }
    fragment.append(cell);
  }
  boardElement.replaceChildren(fragment);
  $('#selectedCellLabel').textContent = `F${Math.floor(game.selected / 9) + 1} · C${(game.selected % 9) + 1}`;
}

function renderStats() {
  if (!game) return;
  const filled = game.board.filter((value, index) => value !== 0 && game.puzzle[index] === 0).length;
  const available = 81 - game.clues;
  const progress = available ? Math.round((filled / available) * 100) : 100;
  $('#timerValue').textContent = formatTime(game.elapsed);
  $('#filledValue').innerHTML = `${filled} <small>/ ${available}</small>`;
  $('#mistakesValue').textContent = String(game.mistakes);
  $('#hintsValue').textContent = String(game.hints);
  $('#progressPercent').textContent = `${progress}%`;
  $('#progressBar').style.width = `${progress}%`;
  $('#clueCount').textContent = `${game.clues} pistas`;
  $('#difficultyLabel').textContent = DIFFICULTIES[game.difficulty].label;
  $('#gameLabel').textContent = game.paused ? 'PARTIDA EN PAUSA' : (game.isComplete ? 'PARTIDA COMPLETADA' : 'PARTIDA EN CURSO');
  $('#pauseButton').disabled = game.isComplete;
  $('#pauseButton').innerHTML = game.paused
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg> Reanudar'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H6v14h3zM18 5h-3v14h3z"/></svg> Pausar';
  $('#pauseButton').setAttribute('aria-pressed', String(game.paused));

  const selectedIsGiven = game.puzzle[game.selected] !== 0;
  $('#numberPad').querySelectorAll('button').forEach((button) => {
    button.disabled = game.paused || game.isComplete || selectedIsGiven;
    button.classList.toggle('is-used', game.board.filter((value) => value === Number(button.dataset.number)).length >= 9);
  });
  $('#eraseButton').disabled = game.paused || game.isComplete || (selectedIsGiven || (!game.board[game.selected] && !game.notes[game.selected]));
  $('#noteButton').disabled = game.paused || game.isComplete || selectedIsGiven;
  $('#hintButton').disabled = game.paused || game.isComplete;
  $('#checkButton').disabled = game.paused || game.isComplete;
  $('#candidatesButton').disabled = game.paused || game.isComplete;
  $('#solveButton').disabled = game.paused || game.isComplete;
  $('#undoButton').disabled = game.paused || undoStack.length === 0 || game.isComplete;
  $('#redoButton').disabled = game.paused || redoStack.length === 0 || game.isComplete;
}

function renderAll() {
  renderBoard();
  renderStats();
  updateHistoryButtons();
}

function updateHistoryButtons() {
  if (!game) return;
  $('#undoButton').disabled = game.paused || undoStack.length === 0 || game.isComplete;
  $('#redoButton').disabled = game.paused || redoStack.length === 0 || game.isComplete;
}

function checkCompletion() {
  if (!game || game.isComplete) return;
  const complete = game.board.every((value, index) => value === game.solution[index]);
  if (complete) {
    game.isComplete = true;
    game.paused = false;
    saveGame();
    renderStats();
    showCompletion();
  }
}

function showCompletion() {
  if (!game) return;
  $('#completionSummary').textContent = `Completaste el sudoku en ${formatTime(game.elapsed)}, con ${game.hints} pistas utilizadas.`;
  modalElement.hidden = false;
  $('#completionNewGame').focus();
}

function selectCell(index) {
  if (!game || index < 0 || index >= 81) return;
  game.selected = index;
  renderAll();
}

function enterNumber(value) {
  if (!game || game.paused || game.isComplete) return;
  const index = game.selected;
  if (game.puzzle[index] !== 0) return;

  if (noteMode) {
    if (game.board[index]) return;
    const bit = 1 << value;
    pushHistory();
    game.notes[index] ^= bit;
    game.wrongCells.delete(index);
  } else {
    if (game.board[index] === value) return;
    pushHistory();
    game.board[index] = value;
    game.notes[index] = 0;
    game.wrongCells.delete(index);
    checkCompletion();
  }
  renderAll();
  saveGame();
}

function eraseSelected() {
  if (!game || game.paused || game.isComplete) return;
  const index = game.selected;
  if (game.puzzle[index] !== 0 || (!game.board[index] && !game.notes[index])) return;
  pushHistory();
  game.board[index] = 0;
  game.notes[index] = 0;
  game.wrongCells.delete(index);
  renderAll();
  saveGame();
}

function undo() {
  if (!game || !undoStack.length || game.paused || game.isComplete) return;
  redoStack.push(snapshot());
  applySnapshot(undoStack.pop());
  renderAll();
  saveGame();
}

function redo() {
  if (!game || !redoStack.length || game.paused || game.isComplete) return;
  undoStack.push(snapshot());
  applySnapshot(redoStack.pop());
  renderAll();
  saveGame();
}

function toggleNotes() {
  if (!game || game.paused || game.isComplete || game.puzzle[game.selected] !== 0) return;
  noteMode = !noteMode;
  $('#noteButton').classList.toggle('is-active', noteMode);
  $('#noteButton').setAttribute('aria-pressed', String(noteMode));
  showToast(noteMode ? 'Modo anotaciones activado.' : 'Modo anotaciones desactivado.');
}

function revealHint() {
  if (!game || game.paused || game.isComplete) return;
  let index = game.selected;
  if (game.puzzle[index] !== 0 || game.board[index] !== 0) {
    const empty = game.board.map((value, i) => value === 0 ? i : -1).filter((i) => i >= 0);
    if (!empty.length) return;
    index = empty.sort((a, b) => {
      const countA = maskToDigits(getCandidateMask(game.board, a)).length;
      const countB = maskToDigits(getCandidateMask(game.board, b)).length;
      return countA - countB;
    })[0];
  }
  pushHistory();
  game.selected = index;
  game.board[index] = game.solution[index];
  game.notes[index] = 0;
  game.wrongCells.delete(index);
  game.hints += 1;
  renderAll();
  saveGame();
  checkCompletion();
  showToast('Una casilla correcta, un paso más cerca.', 'success');
}

function checkBoard() {
  if (!game || game.paused || game.isComplete) return;
  const wrong = [];
  game.board.forEach((value, index) => {
    if (value && value !== game.solution[index]) wrong.push(index);
  });
  const newlyFound = wrong.filter((index) => !game.wrongCells.has(index));
  newlyFound.forEach((index) => game.wrongCells.add(index));
  if (newlyFound.length) game.mistakes += newlyFound.length;
  renderAll();
  saveGame();
  if (wrong.length) {
    showToast(`${wrong.length} ${wrong.length === 1 ? 'casilla necesita' : 'casillas necesitan'} revisión.`, 'warning');
  } else if (game.board.every(Boolean)) {
    showToast('El tablero está completo y correcto. ¡Excelente!', 'success');
  } else {
    showToast('Todo lo que completaste hasta ahora está bien.', 'success');
  }
}

function toggleCandidates() {
  if (!game || game.paused || game.isComplete) return;
  showCandidates = !showCandidates;
  $('#candidatesButton').classList.toggle('is-active', showCandidates);
  $('#candidatesButton').setAttribute('aria-pressed', String(showCandidates));
  renderBoard();
  showToast(showCandidates ? 'Candidatos posibles visibles.' : 'Candidatos posibles ocultos.');
}

function solveGame() {
  if (!game || game.paused || game.isComplete) return;
  if (!window.confirm('¿Querés completar el tablero y ver la solución?')) return;
  pushHistory();
  game.board = game.solution.slice();
  game.notes = Array(81).fill(0);
  game.wrongCells.clear();
  game.selected = game.board.findIndex((_, index) => game.puzzle[index] === 0);
  game.isComplete = true;
  renderAll();
  saveGame();
  showCompletion();
}

function moveSelection(rowDelta, colDelta) {
  if (!game) return;
  const row = Math.floor(game.selected / 9);
  const col = game.selected % 9;
  const nextRow = Math.max(0, Math.min(8, row + rowDelta));
  const nextCol = Math.max(0, Math.min(8, col + colDelta));
  selectCell(nextRow * 9 + nextCol);
}

boardElement.addEventListener('click', (event) => {
  const cell = event.target.closest('.sudoku-cell');
  if (!cell) return;
  selectCell(Number(cell.dataset.index));
});

$('#numberPad').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-number]');
  if (button && !button.disabled) enterNumber(Number(button.dataset.number));
});

$('#newGameButton').addEventListener('click', startNewGame);
$('#difficultySelect').addEventListener('change', () => {
  showToast(`Dificultad seleccionada: ${DIFFICULTIES[$('#difficultySelect').value].label}.`);
});
$('#noteButton').addEventListener('click', toggleNotes);
$('#eraseButton').addEventListener('click', eraseSelected);
$('#hintButton').addEventListener('click', revealHint);
$('#checkButton').addEventListener('click', checkBoard);
$('#candidatesButton').addEventListener('click', toggleCandidates);
$('#solveButton').addEventListener('click', solveGame);
$('#undoButton').addEventListener('click', undo);
$('#redoButton').addEventListener('click', redo);
$('#pauseButton').addEventListener('click', () => {
  if (!game || game.isComplete) return;
  game.paused = !game.paused;
  renderAll();
  saveGame();
  showToast(game.paused ? 'Cronómetro pausado.' : '¡A seguir pensando!');
});
$('#completionClose').addEventListener('click', () => { modalElement.hidden = true; });
$('#completionNewGame').addEventListener('click', () => {
  modalElement.hidden = true;
  startNewGame();
});

window.addEventListener('keydown', (event) => {
  if (!game) return;
  if (event.target instanceof HTMLElement && event.target.closest('select, input, textarea, [contenteditable="true"]')) return;
  if (event.key === 'Escape' && !modalElement.hidden) {
    modalElement.hidden = true;
    return;
  }
  if (event.ctrlKey || event.metaKey) {
    if (event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    } else if (event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
    }
    return;
  }
  if (!modalElement.hidden) return;
  if (/^[1-9]$/.test(event.key)) {
    event.preventDefault();
    enterNumber(Number(event.key));
  } else if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
    event.preventDefault();
    eraseSelected();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveSelection(-1, 0);
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveSelection(1, 0);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    moveSelection(0, -1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    moveSelection(0, 1);
  } else if (event.key.toLowerCase() === 'n') {
    event.preventDefault();
    toggleNotes();
  }
});

window.addEventListener('online', updateConnectionStatus);
window.addEventListener('offline', updateConnectionStatus);
function updateConnectionStatus() {
  const element = $('#connectionStatus');
  element.classList.toggle('is-offline', !navigator.onLine);
  element.querySelector('span').textContent = navigator.onLine ? 'Listo para jugar' : 'Modo sin conexión';
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('#installButton').hidden = false;
});
$('#installButton').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('#installButton').hidden = true;
});
window.addEventListener('appinstalled', () => {
  $('#installButton').hidden = true;
  showToast('Sudoku Lab quedó instalado.', 'success');
});

window.setInterval(() => {
  if (!game || game.paused || game.isComplete || document.hidden) return;
  game.elapsed += 1;
  $('#timerValue').textContent = formatTime(game.elapsed);
  if (Date.now() - lastSavedAt > 10000) saveGame();
}, 1000);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveGame();
});
window.addEventListener('pagehide', saveGame);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('No se pudo registrar el service worker.', error);
    });
  });
}

updateConnectionStatus();
const restored = loadSavedGame();
if (restored) {
  createGame(restored);
  showToast('Partida anterior recuperada.', 'success');
} else {
  const initial = generatePuzzle('medio');
  createGame({
    ...initial,
    board: initial.puzzle,
    notes: Array(81).fill(0),
    elapsed: 0,
    mistakes: 0,
    hints: 0,
    wrongCells: new Set(),
    isComplete: false,
  });
}
