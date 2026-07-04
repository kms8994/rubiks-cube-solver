// ============================================================================
// Vendored from npm package "cubejs" v1.3.2 (MIT License, see ./LICENSE)
// Source: https://unpkg.com/cubejs@1.3.2/lib/worker.js
//
// 이 파일은 Web Worker 전용 스크립트(별도 스레드에서 실행됨)로,
// cube.js/solve.js를 불러와 Cube.initSolver()와 cube.solve()를 백그라운드에서
// 수행한다. main.js는 이 파일을 new Worker(...)로 띄워서 async.js를 통해
// 통신한다 (자세한 이유는 ../async.js 상단 주석 참고).
// ============================================================================
(function() {
  var init, initialized, solve;

  importScripts('cube.js', 'solve.js');

  initialized = false;

  init = function() {
    if (initialized) {
      return;
    }
    Cube.initSolver();
    return initialized = true;
  };

  // ------------------------------------------------------------------------
  // cube.solve()(Kociemba two-phase)는 "어떤 상태든 최대 22수 안에" 답을
  // 찾도록 만들어진 알고리즘이라, 이미 거의 다 맞춰진 큐브(예: 실제로 한
  // 두 번만 돌린 상태)에도 1단계(G1) 진입에 최소 1수를 강제로 소모해서
  // 8~15수짜리 필요 이상으로 긴 해법을 내놓는 경우가 흔하다 (직접 테스트로
  // 확인함: U 한 번만 돌린 큐브를 넣어도 15수짜리 해법이 나옴 — 틀린 건
  // 아니지만 사용자 입장에서는 "왜 이렇게 길게 나오지" 싶은 결과).
  // 그래서 본 탐색 전에 얕은 깊이(최대 SHALLOW_MAX_DEPTH수)까지 먼저
  // 완전탐색(IDA*)해서 최소 해가 있으면 그걸 쓰고, 없으면(=진짜 스크램블된
  // 큐브) 기존 cube.solve()로 넘어간다.
  //
  // [2026-07-04 성능 개선] 처음 버전은 "진짜 스크램블 큐브(가장 흔한 입력)"
  // 에서도 depth 1~5를 전부 무조건 완전탐색해서(약 97만 노드) 매 풀이마다
  // 불필요한 지연을 유발했고, 그 안에서도 문자열 파싱/큐브 복제 같은 무거운
  // 연산을 반복 호출하고 있었다. 아래 4가지를 고쳤다:
  //   1) minFaceTurnsLowerBound로 "5수 안에는 절대 못 푼다"를 값싸게
  //      미리 판별해서, 진짜 스크램블이면 97만 노드 탐색 자체를 스킵.
  //   2) FACE_MOVES를 문자열이 아닌 {faceIdx, power} 정수 쌍으로 바꾸고
  //      cube.multiply(Cube.moves[faceIdx])를 직접 호출해서, move() 안의
  //      parseAlg() 정규식 파싱(노드당 최대 2회, 총 최대 약 200만 회)을 제거.
  //   3) 리프 노드 판정을 cube.isSolved()(내부에서 clone() 2번 + upright()
  //      회전)에서 isIdentityCube()(배열 값만 직접 비교, 할당 없음)로 교체.
  //      이 워커에서 다루는 cube는 항상 face turn만 적용되고 전체회전
  //      (x/y/z, E/M/S)은 쓰지 않으므로 center는 항상 identity라 upright로
  //      정규화할 필요가 없다는 점을 이용함(일반 Cube API에는 없는, 이
  //      호출 지점 한정 가정이라 재사용 시 주의).
  //   4) 마주보는 면(U/D, L/R, F/B)은 서로 교환법칙이 성립해 순서만 다른
  //      동일 상태를 중복 탐색하고 있었는데, "같은 축이면 정해진 순서로만"
  //      가지치기를 추가해 중복 분기를 줄임.
  // ------------------------------------------------------------------------
  var SHALLOW_MAX_DEPTH = 5;

  // face 이름 -> cube.js의 Cube.moves 인덱스(U=0,R=1,F=2,D=3,L=4,B=5).
  // FACE_MOVES는 이제 문자열이 아니라 이 인덱스와 파워(0=정방향 90°,
  // 1=180°, 2=역방향 90°, cube.js의 move() power 인코딩과 동일)를 들고 있어서
  // 탐색 중에는 문자열을 전혀 거치지 않는다. notation은 해가 발견됐을 때
  // (탐색 종료 후 단 한 번) 결과 문자열을 만드는 용도로만 쓰인다.
  var FACE_ORDER = [{ name: 'U', idx: 0 }, { name: 'D', idx: 3 }, { name: 'L', idx: 4 }, { name: 'R', idx: 1 }, { name: 'F', idx: 2 }, { name: 'B', idx: 5 }];
  var POWER_ORDER = [{ suffix: '', power: 0 }, { suffix: "'", power: 2 }, { suffix: '2', power: 1 }];
  var FACE_MOVES = [];
  FACE_ORDER.forEach(function(f) {
    POWER_ORDER.forEach(function(p) {
      FACE_MOVES.push({ faceIdx: f.idx, power: p.power, notation: f.name + p.suffix });
    });
  });

  // faceIdx(0~5: U,R,F,D,L,B) -> 회전축(0: U/D, 1: R/L, 2: F/B)과, 같은 축
  // 안에서의 "정준 순서"(0이 먼저 와야 함). 마주보는 두 면은 회전이 서로
  // 영향을 주지 않아 순서를 바꿔도 결과가 같으므로, rank가 큰 면이 먼저
  // 나온 뒤 rank가 작은 면이 뒤따르는 조합은 이미 반대 순서로 탐색된
  // 것과 동일해 가지치기 대상이다.
  var AXIS_OF_FACE = [0, 1, 2, 0, 1, 2]; // U,R,F,D,L,B
  var RANK_OF_FACE = [0, 0, 0, 1, 1, 1]; // U,R,F(먼저) / D,L,B(나중)

  // 한 번의 얼굴 회전은 코너 4개 + 엣지 4개의 위치/방향만 바꿀 수 있으므로,
  // "제자리가 아닌 코너 수 / 4"와 "제자리가 아닌 엣지 수 / 4"의 올림값은
  // 넘을 수 없는 최소 이동 수 하한이다. 이 값이 SHALLOW_MAX_DEPTH보다 크면
  // 얕은 탐색은 100% 실패가 보장되므로 아예 시도하지 않는다(문제 1번 해결).
  var minFaceTurnsLowerBound = function(cube) {
    var misplacedCorners = 0, misplacedEdges = 0, i;
    for (i = 0; i <= 7; i++) {
      if (cube.cp[i] !== i || cube.co[i] !== 0) misplacedCorners++;
    }
    for (i = 0; i <= 11; i++) {
      if (cube.ep[i] !== i || cube.eo[i] !== 0) misplacedEdges++;
    }
    return Math.max(Math.ceil(misplacedCorners / 4), Math.ceil(misplacedEdges / 4));
  };

  // cube.isSolved()를 대체하는 가벼운 완성 판정(문제 3번 해결). clone()/
  // upright() 없이 cp/co/ep/eo가 항등값인지 배열만 직접 비교한다. center는
  // 이 워커가 다루는 cube에서 항상 identity이므로 검사하지 않는다(위 주석 참고).
  var isIdentityCube = function(cube) {
    var i;
    for (i = 0; i <= 7; i++) {
      if (cube.cp[i] !== i || cube.co[i] !== 0) return false;
    }
    for (i = 0; i <= 11; i++) {
      if (cube.ep[i] !== i || cube.eo[i] !== 0) return false;
    }
    return true;
  };

  // face/power 정수 쌍으로 cube.multiply를 직접 반복 호출(문제 2번 해결).
  // cube.move("U2") 같은 문자열 호출과 결과는 동일하지만 parseAlg()의
  // 정규식 split/파싱을 완전히 건너뛴다.
  var applyQuarterTurns = function(cube, faceIdx, power) {
    for (var t = 0; t <= power; t++) cube.multiply(Cube.moves[faceIdx]);
  };

  // cube를 직접 움직였다가 되돌리며(clone 없이) 깊이제한 탐색.
  // - 같은 면을 연속으로 두 번 돌리는 건 항상 더 짧게 대체 가능하므로 가지치기.
  // - 마주보는 면끼리는 정준 순서를 벗어나면 가지치기(문제 4번 해결).
  var shallowDfs = function(cube, depth, lastFaceIdx) {
    if (depth === 0) {
      return isIdentityCube(cube) ? [] : null;
    }
    for (var i = 0; i < FACE_MOVES.length; i++) {
      var mv = FACE_MOVES[i];
      if (mv.faceIdx === lastFaceIdx) continue;
      if (lastFaceIdx !== null &&
          AXIS_OF_FACE[mv.faceIdx] === AXIS_OF_FACE[lastFaceIdx] &&
          RANK_OF_FACE[mv.faceIdx] < RANK_OF_FACE[lastFaceIdx]) continue;

      applyQuarterTurns(cube, mv.faceIdx, mv.power);
      var rest = shallowDfs(cube, depth - 1, mv.faceIdx);
      applyQuarterTurns(cube, mv.faceIdx, 2 - mv.power); // 역이동 = 남은 파워(0<->2 반전, 1은 그대로)

      if (rest !== null) return [mv.notation].concat(rest);
    }
    return null;
  };

  var findShallowSolution = function(cube) {
    if (isIdentityCube(cube)) return '';
    if (minFaceTurnsLowerBound(cube) > SHALLOW_MAX_DEPTH) return null; // 진짜 스크램블: 97만 노드 탐색 스킵
    for (var depth = 1; depth <= SHALLOW_MAX_DEPTH; depth++) {
      var result = shallowDfs(cube, depth, null);
      if (result !== null) return result.join(' ');
    }
    return null;
  };

  solve = function(args) {
    var cube;
    if (!initialized) {
      return;
    }
    if (args.scramble) {
      cube = new Cube;
      cube.move(args.scramble);
    } else if (args.cube) {
      cube = new Cube(args.cube);
    }
    var shallow = findShallowSolution(cube);
    if (shallow !== null) return shallow;
    return cube.solve();
  };

  self.onmessage = function(event) {
    var args;
    args = event.data;
    switch (args.cmd) {
      case 'init':
        init();
        return self.postMessage({
          cmd: 'init',
          status: 'ok'
        });
      case 'solve':
        return self.postMessage({
          cmd: 'solve',
          algorithm: solve(args)
        });
    }
  };

}).call(this);
