import {
  DIFFICULTIES,
  countSolutions,
  solveSudoku,
  findConflicts,
  generatePuzzle,
  getCandidateMask,
  maskToDigits,
} from './engine.js';
import { explainHint } from './hints.js';

const STORAGE_KEY = `sudoku-lab-game-v2:${new URL('./', location.href).pathname}`;
const LEGACY_KEY = 'sudoku-lab-game-v1';
const MAX_HISTORY = 120;
const whole = (n) => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const validDigits = (a) => Array.isArray(a) && a.length === 81 && a.every(n => Number.isInteger(n) && n >= 0 && n <= 9);
const wrongIndices = (board, solution) => new Set(board.flatMap((n,i) => n && n !== solution[i] ? [i] : []));
const $ = (selector) => document.querySelector(selector);
const boardElement = $('#sudokuBoard');
const toastElement = $('#toast');
const modalElement = $('#completionModal');
const loadingOverlay = $('#loadingOverlay');

let game = null;
let hintSession = null;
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
    selected: game.selected,
  };
}

function applySnapshot(value) {
  game.board = value.board.slice();
  game.notes = value.notes.slice();
  game.selected = value.selected;
  game.wrongCells = wrongIndices(game.board, game.solution);
}

function pushHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function gamePayload() {
  if (!game) return null;
  return {
      version: 2,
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
      revealed: game.revealed,
      revealedCorrect: game.revealedCorrect,
      legacyComplete: game.legacyComplete,
      selected: game.selected,
      paused: game.paused,
      noteMode, showCandidates, undoStack, redoStack,
    };
}
function saveGame() {
  const payload=gamePayload();
  if (!payload) return;
  try {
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

function loadSavedGame(rawOverride) {
  try {
    const raw = rawOverride ?? (localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY));
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (![1,2].includes(data.version) || !validDigits(data.puzzle) || !validDigits(data.board)
      || !Array.isArray(data.notes) || data.notes.length !== 81) return null;
    if (countSolutions(data.puzzle, 2) !== 1) return null;
    const solution = solveSudoku(data.puzzle);
    if (!solution || !data.puzzle.every((n,i) => !n || data.board[i] === n)) return null;
    const cleanNotes = (notes, board) => notes.map((n,i) => board[i] ? 0 : whole(n) & 0x3fe);
    const validSelected = (n) => Number.isInteger(n) && n >= 0 && n < 81;
    const history = (list) => Array.isArray(list) ? list.slice(-MAX_HISTORY).filter(v => v && validDigits(v.board)
      && data.puzzle.every((n,i) => !n || v.board[i] === n) && Array.isArray(v.notes) && v.notes.length === 81
      && validSelected(v.selected)).map(v => ({board:v.board, notes:cleanNotes(v.notes,v.board), selected:v.selected})) : [];
    const isComplete = data.board.every((n,i) => n === solution[i]);
    // v1 no registraba si una partida terminada fue revelada o jugada.
    return {
      difficulty: Object.hasOwn(DIFFICULTIES,data.difficulty) ? data.difficulty : 'medio',
      puzzle: data.puzzle, solution, board: data.board,
      notes: cleanNotes(data.notes, data.board), elapsed: whole(data.elapsed),
      mistakes: whole(data.mistakes), hints: whole(data.hints),
      isComplete, revealed: isComplete && data.revealed === true,
      legacyComplete: isComplete && (data.version === 1 || data.legacyComplete === true),
      revealedCorrect: Math.min(81-data.puzzle.filter(Boolean).length,whole(data.revealedCorrect)),
      paused: !isComplete && data.paused === true,
      selected: validSelected(data.selected) ? data.selected : undefined,
      noteMode: data.noteMode === true, showCandidates: data.showCandidates === true,
      undoStack: history(data.undoStack), redoStack: history(data.redoStack),
    };
  } catch (error) {
    console.warn('No se pudo recuperar la partida guardada.', error);
    return null;
  }
}

function createGame(data) {
  hintSession = null;
  game = {
    difficulty: data.difficulty,
    puzzle: data.puzzle.slice(),
    solution: data.solution.slice(),
    board: data.board.slice(),
    notes: data.notes ? data.notes.slice() : Array(81).fill(0),
    elapsed: data.elapsed || 0,
    mistakes: data.mistakes || 0,
    hints: data.hints || 0,
    wrongCells: wrongIndices(data.board, data.solution),
    selected: data.selected ?? Math.max(0, data.board.findIndex((value, index) => value === 0 && data.puzzle[index] === 0)),
    paused: Boolean(data.paused),
    isComplete: Boolean(data.isComplete),
    revealed: Boolean(data.revealed),
    revealedCorrect: whole(data.revealedCorrect),
    legacyComplete: Boolean(data.legacyComplete),
    clues: data.clues || data.puzzle.filter(Boolean).length,
  };
  noteMode = Boolean(data.noteMode);
  showCandidates = Boolean(data.showCandidates);
  undoStack = data.undoStack || [];
  redoStack = data.redoStack || [];
  $('#difficultySelect').value = game.difficulty;
  $('#noteButton').classList.toggle('is-active',noteMode);
  $('#noteButton').setAttribute('aria-pressed', String(noteMode));
  $('#candidatesButton').classList.toggle('is-active',showCandidates);
  $('#candidatesButton').setAttribute('aria-pressed', String(showCandidates));
  $('#pauseButton').textContent = 'Pausar';
  $('#pauseButton').setAttribute('aria-pressed', 'false');
  modalElement.hidden = true;
  renderAll();
  saveGame();
  // Al recuperar una partida terminada, mostramos el estado sin reabrir el diálogo.
}

async function startNewGame() {
  if (game && !game.isComplete && !await window.PWADialogs.confirm('¿Empezar una partida nueva? El tablero actual se reemplazará.')) return;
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
  const hadFocus = boardElement.contains(document.activeElement);
  boardElement.classList.toggle('board-paused',game.paused);
  const selectedValue = game.board[game.selected];
  const conflicts = findConflicts(game.board);
  const hint = hintSession?.steps[hintSession.position];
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
    if (hint?.sources?.includes(index)) cell.classList.add('hint-source');
    if (hint?.index === index || hint?.removals?.some(r=>r.index===index) || hint?.errors?.includes(index)) cell.classList.add('hint-target');
    if (game.paused) cell.classList.add('is-paused');
    if (col === 2 || col === 5) cell.classList.add('box-right');
    if (row === 2 || row === 5) cell.classList.add('box-bottom');
    cell.dataset.index = String(index);
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-selected', String(isSelected));
    cell.tabIndex = isSelected ? 0 : -1;
    const cellDescription = value ? `Fila ${row + 1}, columna ${col + 1}, ${value}${isGiven ? ', número inicial' : ''}`
      : `Fila ${row + 1}, columna ${col + 1}, vacía`;
    cell.setAttribute('aria-label', game.paused ? 'Partida en pausa' : cellDescription + (game.wrongCells.has(index) ? ', incorrecto' : ''));
    cell.disabled = game.paused;

    if (game.paused) { /* Oculta números y anotaciones durante la pausa. */ } else if (value) {
      const number = document.createElement('span');
      number.className = 'cell-value';
      number.textContent = String(value);
      cell.append(number);
    } else {
      const noteMask = hint?.masks ? hint.masks[index] : showCandidates ? getCandidateMask(game.board, index) : game.notes[index];
      if (noteMask) {
        const notes = document.createElement('span');
        notes.className = 'cell-notes';
        for (let digit = 1; digit <= 9; digit += 1) {
          const note = document.createElement('span');
          note.textContent = noteMask & (1 << digit) ? String(digit) : '';
          if (hint?.removals?.some(r=>r.index===index && (r.mask & (1<<digit)))) note.classList.add('hint-removed');
          notes.append(note);
        }
        cell.append(notes);
      }
    }
    fragment.append(cell);
  }
  boardElement.replaceChildren(fragment);
  if (hadFocus && !game.paused) boardElement.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
  $('#selectedCellLabel').textContent = `F${Math.floor(game.selected / 9) + 1} · C${(game.selected % 9) + 1}`;
}

function renderStats() {
  if (!game) return;
  const filled = game.revealed ? game.revealedCorrect : game.board.filter((value, index) => value === game.solution[index] && game.puzzle[index] === 0).length;
  $('#progressLabel').textContent = game.revealed ? 'Progreso antes de revelar' : 'Progreso';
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
  $('#gameLabel').textContent = game.paused ? 'PARTIDA EN PAUSA' : (game.revealed ? 'SOLUCIÓN REVELADA' : game.legacyComplete ? 'PARTIDA FINALIZADA (V1)' : game.isComplete ? (game.hints ? 'RESUELTO CON PISTAS' : 'PARTIDA COMPLETADA') : 'PARTIDA EN CURSO');
  $('#pauseButton').disabled = game.isComplete;
  $('#pauseButton').innerHTML = game.paused
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg> Reanudar'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H6v14h3zM18 5h-3v14h3z"/></svg> Pausar';
  $('#pauseButton').setAttribute('aria-pressed', String(game.paused));

  const selectedIsGiven = game.puzzle[game.selected] !== 0;
  $('#numberPad').querySelectorAll('button').forEach((button) => {
    button.disabled = game.paused || game.isComplete || selectedIsGiven;
    button.classList.toggle('is-used', game.board.filter((value,i) => value === Number(button.dataset.number) && value === game.solution[i]).length >= 9);
  });
  $('#eraseButton').disabled = game.paused || game.isComplete || (selectedIsGiven || (!game.board[game.selected] && !game.notes[game.selected]));
  $('#noteButton').disabled = game.paused || game.isComplete;
  $('#hintButton').disabled = game.paused || game.isComplete;
  $('#checkButton').disabled = game.paused || game.isComplete;
  $('#candidatesButton').disabled = game.paused || game.isComplete;
  $('#solveButton').disabled = game.paused || game.isComplete;
  $('#undoButton').disabled = game.paused || undoStack.length === 0 || game.isComplete;
  $('#redoButton').disabled = game.paused || redoStack.length === 0 || game.isComplete;
}

function renderAll() {
  if (hintSession && (game.paused || game.isComplete || game.board.some((n,i)=>n!==hintSession.board[i]))) hintSession = null;
  renderHintPanel();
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
    game.revealed = false;
    game.paused = false;
    saveGame();
    renderStats();
    showCompletion();
  }
}

function showCompletion() {
  if (!game) return;
  $('#completionTitle').textContent = game.revealed ? 'Solución revelada' : game.hints ? '¡Sudoku resuelto con pistas!' : '¡Sudoku resuelto!';
  $('#completionEyebrow').textContent = game.revealed ? 'FIN DE LA PARTIDA' : 'DESAFÍO SUPERADO';
  $('#completionSummary').textContent = game.revealed ? 'El tablero se completó automáticamente. No cuenta como una resolución jugada.' : `Completaste el sudoku en ${formatTime(game.elapsed)}, con ${game.hints} pistas y ${game.mistakes} errores.`;
  modalElement.hidden = false;
  $('#completionNewGame').focus();
}

function selectCell(index) {
  if (!game || game.paused || index < 0 || index >= 81) return;
  game.selected = index;
  renderAll();
  saveGame();
}

function enterNumber(value) {
  if (!game || game.paused || game.isComplete) return;
  if (!Number.isInteger(value) || value < 1 || value > 9) return;
  const index = game.selected;
  if (game.puzzle[index] !== 0) return;

  if (noteMode) {
    if (game.board[index]) return;
    const bit = 1 << value;
    pushHistory();
    game.notes[index] ^= bit;
    if (showCandidates) {
      showCandidates = false;
      $('#candidatesButton').classList.remove('is-active');
      $('#candidatesButton').setAttribute('aria-pressed', 'false');
    }
    game.wrongCells.delete(index);
  } else {
    if (game.board[index] === value) return;
    pushHistory();
    game.board[index] = value;
    game.notes[index] = 0;
    if (value !== game.solution[index]) {
      game.mistakes += 1;
      game.wrongCells.add(index);
    } else {
      game.wrongCells.delete(index);
    }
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
  if (!game || game.paused || game.isComplete) return;
  noteMode = !noteMode;
  $('#noteButton').classList.toggle('is-active', noteMode);
  $('#noteButton').setAttribute('aria-pressed', String(noteMode));
  saveGame();
  showToast(noteMode ? 'Modo anotaciones activado.' : 'Modo anotaciones desactivado.');
}

function renderHintPanel() {
  const panel = $('#hintPanel');
  panel.hidden = !hintSession;
  if (!hintSession) return;
  const {steps, position} = hintSession;
  const step = steps[position];
  $('#hintStepLabel').textContent = `PISTA RAZONADA · ${position+1}/${steps.length}`;
  $('#hintTitle').textContent = step.title;
  $('#hintExplanation').textContent = step.explanation;
  const coord = i=>`F${Math.floor(i/9)+1}C${i%9+1}`;
  $('#hintDetail').textContent = step.kind === 'eliminate'
    ? 'Descartá: '+step.removals.map(r=>`${coord(r.index)}: ${maskToDigits(r.mask).join(', ')}`).join(' · ')
    : step.kind === 'place' ? 'La casilla amarilla es la deducción. Podés ingresar el número por tu cuenta.'
    : '';
  $('#hintPrevious').hidden = position === 0;
  $('#hintNext').hidden = position === steps.length-1;
  $('#hintApply').hidden = step.kind !== 'place';
  if(step.kind==='place') $('#hintApply').textContent=`Colocar ${step.value} en ${coord(step.index)}`;
}
function revealHint() {
  if (!game || game.paused || game.isComplete) return;
  if (hintSession) { $('#hintPanel').scrollIntoView?.({block:'nearest'}); return; }
  let steps;
  const errors = [...wrongIndices(game.board,game.solution)];
  if (errors.length) {
    steps = [{kind:'warning',title:'Revisá los números ingresados',explanation:'Hay números incorrectos en las casillas marcadas en amarillo. Corregilos o borralos antes de deducir candidatos: una premisa incorrecta puede invalidar todo el razonamiento.',errors}];
  } else {
    steps = explainHint(game.board,game.selected);
    if (!steps.length || steps.at(-1).kind !== 'place') steps.push({kind:'unavailable',title:'Sin deducción adicional disponible',explanation:'El motor no encontró otra deducción con las técnicas implementadas. Esto no significa que el sudoku necesite adivinanzas. Podés seguir buscando por tu cuenta; no vamos a inventar una explicación ni revelar un número.'});
  }
  hintSession = {board:game.board.slice(),steps,position:0};
  game.hints += 1;
  if(steps[0].kind==='place') game.selected=steps[0].index;
  renderAll();
  saveGame();
  $('#hintPanel').scrollIntoView?.({block:'nearest'});
}
function moveHint(delta) {
  if(!hintSession||game.paused||game.isComplete)return;
  hintSession.position=Math.max(0,Math.min(hintSession.steps.length-1,hintSession.position+delta));
  const step=hintSession.steps[hintSession.position];
  if(step.kind==='place') game.selected=step.index;
  renderAll();saveGame();
}
function applyHint() {
  if(!hintSession||game.paused||game.isComplete)return;
  const step=hintSession.steps[hintSession.position];
  if(step.kind!=='place'||game.board[step.index]||game.puzzle[step.index]||step.value!==game.solution[step.index])return;
  pushHistory();
  game.selected=step.index;game.board[step.index]=step.value;game.notes[step.index]=0;
  game.wrongCells.delete(step.index);hintSession=null;
  checkCompletion();renderAll();saveGame();
}

function checkBoard() {
  if (!game || game.paused || game.isComplete) return;
  const wrong = [];
  game.board.forEach((value, index) => {
    if (value && value !== game.solution[index]) wrong.push(index);
  });
  game.wrongCells = new Set(wrong);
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
  saveGame();
  showToast(showCandidates ? 'Candidatos posibles visibles.' : 'Candidatos posibles ocultos.');
}

async function solveGame() {
  if (!game || game.paused || game.isComplete) return;
  if (!await window.PWADialogs.confirm('¿Querés revelar la solución? Esto finalizará la partida sin contarla como resuelta por vos.')) return;
  undoStack = [];
  redoStack = [];
  game.revealedCorrect = game.board.filter((n,i) => !game.puzzle[i] && n === game.solution[i]).length;
  game.board = game.solution.slice();
  game.notes = Array(81).fill(0);
  game.wrongCells.clear();
  game.selected = game.board.findIndex((_, index) => game.puzzle[index] === 0);
  game.isComplete = true;
  game.revealed = true;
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
$('#hintClose').addEventListener('click', ()=>{hintSession=null;renderAll();});
$('#hintPrevious').addEventListener('click',()=>moveHint(-1));
$('#hintNext').addEventListener('click',()=>moveHint(1));
$('#hintApply').addEventListener('click',applyHint);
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
  if (!modalElement.hidden || game.paused || game.isComplete || event.repeat) return;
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
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) { saveGame(); location.reload(); }
    hadController = true;
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.warn('No se pudo registrar el service worker.', error);
    });
  });
}


const backupStatus=$('#gameBackupStatus');
$('#exportGameBackup').onclick=()=>{
  try{
    const payload=gamePayload();if(!payload)throw Error('Todavía no hay una partida.');
    const blob=new Blob([JSON.stringify({format:'sudoku-lab-backup',version:1,game:payload},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SudokuLab-partida-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);backupStatus.textContent='Archivo de partida preparado.';
  }catch(e){backupStatus.textContent=e.message;}
};
$('#importGameBackup').onclick=()=>$('#gameBackupFile').click();
$('#gameBackupFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>2000000)throw Error('El archivo supera los 2 MB.');
    const backup=JSON.parse(await file.text());
    if(backup?.format!=='sudoku-lab-backup'||backup.version!==1||!backup.game)throw Error('No es una copia de Sudoku Lab.');
    const restored=loadSavedGame(JSON.stringify(backup.game));if(!restored)throw Error('La partida del archivo es inválida.');
    if(!await window.PWADialogs.confirm('Esta copia reemplazará tu partida actual. Si querés conservarla, cancelá y exportala primero. ¿Importar?'))return;
    // Persistir primero: si el navegador no permite escribir, conservar la partida actual.
    localStorage.setItem(STORAGE_KEY,JSON.stringify({...restored,version:2}));
    createGame(restored);backupStatus.textContent='Partida importada y recuperada.';showToast('Partida importada.','success');
  }catch(e){backupStatus.textContent='No se pudo importar: '+e.message;}
};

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
