# 3x3 큐브 풀이 도우미

3D로 렌더링된 큐브를 마우스로 돌려가며 실제 큐브와 똑같이 색을 칠하면,
완성까지 필요한 이동을 한 수씩 알려주는 웹 앱입니다.

**라이브 데모: https://kms8994.github.io/rubiks-cube-solver/**

## 실행 방법

빌드 과정이 없는 순수 정적 웹 프로젝트지만, `js/main.js`가 ES 모듈
(`<script type="module">`)이라 브라우저 보안 정책상 `file://`로 직접 열면
동작하지 않습니다. 간단한 로컬 서버로 열어주세요.

```bash
git clone <이 저장소 URL>
cd rubiks-cube-solver
python -m http.server 8080
# 브라우저에서 http://localhost:8080 접속
```

## 사용한 라이브러리

- **[Three.js](https://threejs.org/)** — WebGL을 직접 다루지 않고도 3D 렌더링,
  카메라 회전(`OrbitControls`), 클릭한 물체 판별(`Raycaster`)을 제공하는
  표준 3D 라이브러리. CDN(jsdelivr)에서 ES 모듈로 바로 불러와 사용하며 별도
  빌드 과정은 없습니다. 큐브는 26개의 큐블릿(정중앙 1개 제외)으로 구성되고,
  겉면 중 실제로 바깥을 향하는 면만 클릭 가능한 "스티커"로 취급합니다.
- **[cubejs](https://github.com/ldez/cubejs)** — Kociemba's two-phase
  algorithm을 구현한 라이브러리로, 어떤 큐브 상태든 22수 이내로 풀이를
  계산해줍니다. 빌드 도구 없이 `<script>` 태그로 바로 쓸 수 있는 UMD
  형태라 프로젝트 구성을 단순하게 유지하기 위해 선택했습니다. `vendor/cubejs/`에
  파일을 그대로 복사해 포함시켜 오프라인에서도 동작합니다.

## 데이터 흐름

1. **색칠 (`js/cube3d.js`)** — 사용자가 팔레트에서 색을 고르고 3D 큐브의
   스티커를 클릭하면, 클릭된 큐블릿 면의 3D 좌표를 cubejs가 쓰는 54자
   facelet 문자열(U면 9칸 + R면 9칸 + F/D/L/B 순서로 각 9칸)의 인덱스로
   변환해 저장합니다.
2. **입력 검증 (`js/main.js`)** — "풀이 시작"을 누르면 먼저 54칸이 모두
   채워졌고 각 색이 9개씩인지 확인한 뒤, 코너/엣지 조각의 색 조합이
   실제 큐브에서 나올 수 있는 조합인지 검사합니다(`findInputProblems`).
   여기서 걸러지지 않는 잘못된 배치(패리티 오류 등)까지 대비해, 실제 풀이
   탐색은 별도 스레드인 Web Worker(`vendor/cubejs/async.js` + `worker.js`)에서
   실행하고 15초 안에 답을 못 찾으면 포기합니다.
3. **풀이 계산 (`vendor/cubejs`)** — 검증을 통과한 facelet 문자열을
   `Cube.fromString()`으로 큐브 상태 객체로 만들고, Kociemba
   two-phase algorithm(`cube.solve()`)으로 이동 시퀀스(예: `D2 B' R' ...`)를
   계산합니다. 계산된 해법은 실제로 적용해봐서 완성 상태가 되는지 다시 한 번
   검증한 뒤에만 사용합니다.
4. **단계별 출력 (`js/main.js` → `js/cube3d.js`)** — 검증된 이동 시퀀스를
   한 수씩 잘라 텍스트 출력창과 콘솔에 표시하고, "이전/다음" 버튼으로
   넘길 때마다 해당 면을 3D 큐브 위에 강조 표시(테두리 + 회전 방향 화살표)와
   회전 애니메이션으로 보여줍니다.

## 프로젝트 구조

```
rubiks-cube-solver/
├── index.html              # 페이지 구조, 팔레트/버튼/출력창 배치
├── css/style.css
├── js/
│   ├── cube3d.js            # Three.js 3D 큐브 렌더링, 클릭 색칠, facelet 문자열 추출
│   └── main.js              # 팔레트 UI 연결, 풀이 버튼 → cubejs 호출 → 단계별 출력
└── vendor/cubejs/
    ├── cube.js               # (외부 라이브러리) 큐브 상태 표현/회전
    ├── solve.js               # (외부 라이브러리) Kociemba two-phase 탐색 알고리즘
    ├── async.js               # (외부 라이브러리) 메인 스레드 ↔ Worker 통신
    ├── worker.js               # (외부 라이브러리) Web Worker에서 실제 탐색 수행
    └── LICENSE
```

설계 과정과 각 결정의 이유는 [DESIGN.md](DESIGN.md)에 더 자세히 정리되어 있습니다.
