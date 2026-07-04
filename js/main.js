// ============================================================================
// main.js
// 화면(팔레트 버튼, 초기화/풀이 버튼, 출력창)과 cube3d.js / cubejs 라이브러리를
// 연결하는 진입점입니다.
// ============================================================================

import { initCube3D, FACE_CONFIG } from './cube3d.js';

const container = document.getElementById('cube-container');
const paletteEl = document.getElementById('palette');
const statusEl = document.getElementById('status-line');
const outputEl = document.getElementById('output');
const btnSolve = document.getElementById('btn-solve');
const btnReset = document.getElementById('btn-reset');
const btnScramble = document.getElementById('btn-scramble');
const stepNavEl = document.getElementById('step-nav');
const stepIndicatorEl = document.getElementById('step-indicator');
const stepCurrentEl = document.getElementById('step-current');
const btnPrevStep = document.getElementById('btn-prev-step');
const btnNextStep = document.getElementById('btn-next-step');
const btnResetView = document.getElementById('btn-reset-view');

const cube3d = initCube3D(container);
btnResetView.addEventListener('click', () => cube3d.resetView());

// --- 팔레트 UI 만들기 ---
// FACE_CONFIG에 정의된 6개 면(U/R/F/D/L/B)을 그대로 팔레트 슬롯으로 사용합니다.
// 슬롯을 클릭하면 "칠할 색"이 바뀌고, 옆의 <input type="color">로 그 슬롯의
// 실제 색을 사용자가 원하는 색으로 바꿀 수 있습니다.
let activeKey = 'U';

function toHexString(num) {
  return '#' + num.toString(16).padStart(6, '0');
}

const swatchEls = {};

for (const key of Object.keys(FACE_CONFIG)) {
  const cfg = FACE_CONFIG[key];

  const swatch = document.createElement('div');
  swatch.className = 'swatch' + (key === activeKey ? ' active' : '');

  const colorBox = document.createElement('div');
  colorBox.className = 'swatch-color';
  colorBox.style.background = toHexString(cfg.defaultHex);

  const label = document.createElement('span');
  label.className = 'swatch-label';
  label.textContent = cfg.label;

  const colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.value = toHexString(cfg.defaultHex);

  swatch.appendChild(colorBox);
  swatch.appendChild(label);
  swatch.appendChild(colorInput);
  paletteEl.appendChild(swatch);
  swatchEls[key] = swatch;

  swatch.addEventListener('click', (e) => {
    if (e.target === colorInput) return; // 색상 피커 클릭은 별도 처리
    activeKey = key;
    cube3d.setActiveColor(key);
    for (const k in swatchEls) swatchEls[k].classList.toggle('active', k === key);
  });

  colorInput.addEventListener('input', () => {
    const hex = parseInt(colorInput.value.slice(1), 16);
    colorBox.style.background = colorInput.value;
    cube3d.updatePaletteColor(key, hex);
  });
}

cube3d.setActiveColor(activeKey);

// --- 단계별 강조 표시 내비게이션 ---
// "풀이 시작" 후 계산된 이동 목록을 한 수씩 넘겨보며, 그때마다 cube3d에게
// 실제로 그 이동을 적용시켜(레이어 회전 애니메이션 + 스티커 재배색) 진행
// 상황이 눈에 보이게 하고, 다음에 돌려야 할 면은 강조 표시로 안내한다.
let currentMoves = [];
let currentStepIndex = -1;
let stepAnimating = false; // 애니메이션 중 버튼 연타로 상태가 꼬이는 것 방지

function resetStepNav() {
  currentMoves = [];
  currentStepIndex = -1;
  stepAnimating = false;
  stepNavEl.hidden = true;
  stepIndicatorEl.textContent = '';
  stepCurrentEl.textContent = '';
  cube3d.clearHighlight();
}

function inverseMove(move) {
  if (move.length === 1) return move + "'";
  if (move[1] === "'") return move[0];
  return move; // '2' 이동은 스스로가 역이동
}

function renderStepUI() {
  // currentStepIndex === currentMoves.length: 마지막 이동까지 다 적용해서
  // 큐브가 완성된 상태 (더 이상 강조할 다음 이동이 없음)
  if (currentStepIndex >= currentMoves.length) {
    stepIndicatorEl.textContent = `${currentMoves.length} / ${currentMoves.length}`;
    stepCurrentEl.textContent = '🎉 완성! 모든 이동을 마쳤습니다.';
    cube3d.clearHighlight();
    btnPrevStep.disabled = stepAnimating;
    btnNextStep.disabled = true;
    return;
  }
  const move = currentMoves[currentStepIndex];
  stepIndicatorEl.textContent = `${currentStepIndex + 1} / ${currentMoves.length}`;
  stepCurrentEl.textContent = `${currentStepIndex + 1}단계: ${move} → ${describeMove(move)}`;
  cube3d.highlightMove(move);
  btnPrevStep.disabled = stepAnimating || currentStepIndex === 0;
  btnNextStep.disabled = stepAnimating;
}

function showStep(index) {
  if (currentMoves.length === 0 || stepAnimating) return;
  // target은 currentMoves.length까지 허용 — 그 값이 "마지막 이동까지 재생 완료(완성)" 상태
  const target = Math.max(0, Math.min(index, currentMoves.length));

  if (currentStepIndex === -1) {
    // 최초 표시: 아직 적용된 이동이 없으니 애니메이션 없이 그대로 보여줌
    currentStepIndex = Math.min(target, currentMoves.length - 1);
    renderStepUI();
    return;
  }
  if (target === currentStepIndex) return;

  const forward = target > currentStepIndex;
  // "다음"이면 지금 강조돼 있던 이동을 그대로 적용하고, "이전"이면 되돌아갈
  // 단계에서 했던 이동을 거꾸로 적용해서 원래 배치로 되돌린다.
  const moveToPlay = forward ? currentMoves[currentStepIndex] : inverseMove(currentMoves[target]);

  stepAnimating = true;
  cube3d.clearHighlight();
  btnPrevStep.disabled = true;
  btnNextStep.disabled = true;

  cube3d.applyMoveAnimated(moveToPlay, () => {
    currentStepIndex = target;
    stepAnimating = false;
    renderStepUI();
  });
}

btnPrevStep.addEventListener('click', () => showStep(currentStepIndex - 1));
btnNextStep.addEventListener('click', () => showStep(currentStepIndex + 1));

// --- 초기화 버튼 ---
btnReset.addEventListener('click', () => {
  cube3d.resetToBlank();
  outputEl.textContent = '큐브를 초기화했습니다. 다시 색을 입력해주세요.';
  statusEl.textContent = '';
  statusEl.className = 'hint';
  resetStepNav();
});

// --- 랜덤 섞기 버튼 ---
// 실제 큐브가 없어도 풀이/설명 기능을 바로 테스트해볼 수 있도록, 유효한
// 무작위 큐브 상태(cubejs의 Cube.random())를 만들어 3D 큐브에 그대로
// 입력해준다. Cube.random()은 항상 실제로 존재 가능한 배치만 생성하므로
// findInputProblems 같은 별도 검증이 필요 없다.
btnScramble.addEventListener('click', () => {
  const randomStr = Cube.random().asString();
  cube3d.loadFaceletString(randomStr);
  outputEl.textContent = '큐브를 랜덤으로 섞었습니다. "풀이 시작"을 눌러보세요.';
  statusEl.textContent = '';
  statusEl.className = 'hint';
  resetStepNav();
});

// --- 이동 표기법을 한글 설명으로 바꾸기 (출력용) ---
// 면을 "왼쪽면/오른쪽면" 같은 위치 이름으로 부르면 R/L이 왼쪽/오른쪽과
// 글자 그대로 겹쳐서, 회전 방향 설명("왼쪽/오른쪽으로 90도")과 한 문장에
// 같이 나올 때 헷갈리기 쉽다(예: "오른쪽면을 왼쪽으로 돌리세요"). 그래서
// 면은 위치 대신 지금 실제로 칠해진 색 이름으로 부른다(cube3d.getFaceColorName).
function describeMove(move) {
  const face = move[0];
  const suffix = move.slice(1); // '', "'", '2'
  // 왼쪽/오른쪽 기준: 그 면을 정면으로 마주본 상태에서 시계방향=오른쪽,
  // 반시계방향=왼쪽 (3D 큐브 위 강조 표시의 화살표/라벨과 동일한 기준).
  const dir = suffix === '2' ? '180도(반 바퀴, 방향 무관) 회전'
    : suffix === "'" ? '왼쪽(반시계 방향)으로 90도 회전'
    : '오른쪽(시계 방향)으로 90도 회전';
  return `${cube3d.getFaceLabel(face)}(${face})을(를) ${dir}`;
}

// --- 입력 검증: 코너/엣지 조각이 실제로 존재할 수 있는 색 조합인지 확인 ---
// (vendor/cubejs/cube.js의 cornerFacelet/edgeFacelet/cornerColor/edgeColor와
//  정확히 동일한 값. 색 개수만 9개씩 맞는다고 유효한 큐브는 아니고, 예를 들어
//  '흰-노' 처럼 서로 반대쪽 색끼리 한 조각에 같이 있으면 실제 큐브에서는
//  나올 수 없는 조합이라 미리 걸러냄. 이 검증 없이 잘못된 조합을 그대로
//  cubejs에 넘기면 solve()가 답을 못 찾고 수십 초씩 멈추거나 엉뚱한
//  "해법"을 반환하는 문제가 있었음)
const CORNER_GROUPS = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGE_GROUPS = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const VALID_CORNER_SETS = [['U', 'R', 'F'], ['U', 'F', 'L'], ['U', 'L', 'B'], ['U', 'B', 'R'], ['D', 'F', 'R'], ['D', 'L', 'F'], ['D', 'B', 'L'], ['D', 'R', 'B']].map((a) => a.slice().sort().join(''));
const VALID_EDGE_SETS = [['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'], ['D', 'R'], ['D', 'F'], ['D', 'L'], ['D', 'B'], ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R']].map((a) => a.slice().sort().join(''));

function findInputProblems(str) {
  const problems = [];
  const seenCorners = new Set();
  CORNER_GROUPS.forEach((idxs) => {
    const colors = idxs.map((i) => str[i]);
    const key = colors.slice().sort().join('');
    if (!VALID_CORNER_SETS.includes(key)) {
      problems.push(`(${colors.join('')}) 조합의 코너 조각은 실제 큐브에 존재하지 않습니다. 서로 반대쪽 색(흰-노, 빨-주, 초-파)이 한 조각에 섞이지 않았는지 확인해주세요.`);
    } else if (seenCorners.has(key)) {
      problems.push(`(${colors.join('')}) 코너 조합이 큐브에 두 번 이상 나타났습니다. 어딘가 색을 잘못 칠했을 가능성이 높습니다.`);
    } else {
      seenCorners.add(key);
    }
  });
  const seenEdges = new Set();
  EDGE_GROUPS.forEach((idxs) => {
    const colors = idxs.map((i) => str[i]);
    const key = colors.slice().sort().join('');
    if (!VALID_EDGE_SETS.includes(key)) {
      problems.push(`(${colors.join('')}) 조합의 엣지 조각은 실제 큐브에 존재하지 않습니다.`);
    } else if (seenEdges.has(key)) {
      problems.push(`(${colors.join('')}) 엣지 조합이 큐브에 두 번 이상 나타났습니다.`);
    } else {
      seenEdges.add(key);
    }
  });
  return problems;
}

function log(line) {
  outputEl.textContent += '\n' + line;
  console.log(line); // 요청사항: 해결 과정을 print(콘솔)로도 출력
}

const SOLVED_STR = 'U'.repeat(9) + 'R'.repeat(9) + 'F'.repeat(9) + 'D'.repeat(9) + 'L'.repeat(9) + 'B'.repeat(9);

// cube.solve()는 동기 함수라 계산 중 화면이 완전히 멈춘다. 입력 검증을 통과한
// 상태라도(패리티 오류 등 이 검증으로 못 거른 경우) 탐색이 오래 걸릴 수 있어서,
// 실제 탐색은 Web Worker(vendor/cubejs/async.js + worker.js)에서 돌리고
// 일정 시간(15초) 안에 응답이 없으면 포기하고 안내 메시지를 보여준다.
let workerInitPromise = null;

function ensureWorkerReady() {
  if (!workerInitPromise) {
    workerInitPromise = new Promise((resolve) => {
      Cube.asyncInit('vendor/cubejs/worker.js', resolve);
    });
  }
  return workerInitPromise;
}

// 워커 초기화(퍼즐 탐색용 프루닝 테이블 생성)는 몇 초 걸릴 수 있는데, 예전엔
// "풀이 시작"을 처음 눌렀을 때 비로소 시작해서 첫 풀이가 유독 느리게
// 느껴졌다. 페이지 로드 시 미리 백그라운드로 준비해두면 사용자가 색을
// 칠하는 동안 끝나 있어서 첫 풀이도 바로 계산이 시작된다.
ensureWorkerReady();

function solveWithTimeout(cube, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('timeout'));
    }, timeoutMs);

    cube.asyncSolve((algorithm) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(algorithm);
    });
  });
}

btnSolve.addEventListener('click', async () => {
  const result = cube3d.getFaceletString();
  outputEl.textContent = '';
  console.clear();
  resetStepNav();

  if (!result.ok) {
    if (result.reason === 'incomplete') {
      statusEl.textContent = '아직 색이 입력되지 않은 스티커가 있습니다.';
    } else {
      const detail = Object.entries(result.counts).map(([k, v]) => `${k}:${v}개`).join(', ');
      statusEl.textContent = `각 색은 9개씩이어야 합니다. 현재 → ${detail}`;
    }
    statusEl.className = 'error';
    return;
  }

  const problems = findInputProblems(result.str);
  if (problems.length > 0) {
    statusEl.textContent = '입력에 실제로 존재할 수 없는 색 조합이 있습니다. 아래 내용을 확인해주세요.';
    statusEl.className = 'error';
    log('색 입력을 다시 확인해주세요:');
    problems.forEach((p) => log('- ' + p));
    return;
  }

  statusEl.textContent = '';
  statusEl.className = 'ok';
  log('입력된 큐브 상태: ' + result.str);
  log('Kociemba 알고리즘(cubejs)을 별도 스레드(Web Worker)에서 준비 중... (최초 1회, 몇 초 걸릴 수 있습니다)');

  try {
    await ensureWorkerReady();

    const cube = Cube.fromString(result.str);
    log('풀이를 계산하는 중...');
    const solution = await solveWithTimeout(cube, 15000); // 예: "D2 B' R' B L' B ..."

    if (!solution) {
      log('이미 맞춰진 큐브입니다. 풀이가 필요하지 않습니다!');
      return;
    }

    // 검증: 계산된 해법을 실제로 적용했을 때 정말 완성 상태가 되는지 다시 확인.
    // (색을 잘못 클릭해서 "실제로는 존재할 수 없는 배치"가 됐는데도 cubejs가
    //  예외 없이 엉뚱한 해법을 뱉는 경우가 있어서, 결과를 그대로 믿지 않고
    //  한 번 더 스스로 채점함)
    const verifyCube = Cube.fromString(result.str);
    verifyCube.move(solution);
    if (verifyCube.asString() !== SOLVED_STR) {
      statusEl.textContent = '입력한 색 배치가 실제 큐브에서는 나올 수 없는 상태로 보입니다. 스티커를 잘못 클릭했을 가능성이 높아요 — 색을 다시 확인해주세요.';
      statusEl.className = 'error';
      log('⚠ 계산된 해법을 적용해봤지만 완성되지 않았습니다. 입력을 다시 확인해주세요.');
      return;
    }

    const moves = solution.trim().split(/\s+/);
    log(`총 ${moves.length}수 만에 풀 수 있습니다. (해법 검증 완료)\n`);
    moves.forEach((move, i) => {
      log(`${i + 1}단계: ${move}  →  ${describeMove(move)}`);
    });
    log('\n완료! 위 "이전/다음" 버튼으로 한 수씩 넘기면 3D 큐브에 해당 면과 방향이 표시됩니다.');

    currentMoves = moves;
    stepNavEl.hidden = false;
    showStep(0);
  } catch (err) {
    if (err.message === 'timeout') {
      statusEl.textContent = '15초 안에 풀이를 찾지 못했습니다. 입력한 색이 실제 큐브 상태와 정확히 일치하는지 다시 확인해주세요.';
      statusEl.className = 'error';
      log('⚠ 시간 초과: 이 색 조합은 유효하지 않은 큐브 상태일 가능성이 높습니다.');
    } else {
      // fromString은 색 개수는 맞지만 물리적으로 존재할 수 없는 배치일 때 예외를 던짐
      statusEl.textContent = '입력한 색 배치가 실제로 존재할 수 없는 큐브 상태입니다. 색을 다시 확인해주세요.';
      statusEl.className = 'error';
      log('오류: ' + err.message);
    }
  }
});
