// ============================================================================
// cube3d.js
// Three.js로 "만질 수 있는" 3x3 큐브를 렌더링하고, 사용자가 클릭한 스티커에
// 팔레트 색을 칠해서 최종적으로 cubejs가 이해하는 54칸 facelet 문자열을
// 만들어내는 모듈입니다.
//
// facelet 문자열 규칙(cubejs 라이브러리의 규칙, vendor/cubejs/cube.js의
// cornerFacelet/edgeFacelet 테이블을 직접 확인해서 아래 좌표 변환식을 도출함):
//   U(0~8) R(9~17) F(18~26) D(27~35) L(36~44) B(45~53) 순서, 각 면은
//   1~9번을 아래처럼 매김 (자기 면을 정면으로 봤을 때 왼쪽 위부터 오른쪽 아래로):
//     1 2 3
//     4 5 6
//     7 8 9
// ============================================================================

import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';

// 6개 면의 기하학적 정의 + 기본(WCA 표준) 색상.
// normalAxis/normalSign: 이 면이 큐브 중심에서 어느 방향을 보는가 (+x, -y 등)
// rowAxis/rowSign, colAxis/colSign: 그 면 위에서 "몇 번째 줄/칸"인지 계산하기 위한 축
// offset: 54자 facelet 문자열에서 이 면이 시작하는 위치
export const FACE_CONFIG = {
  U: { normalAxis: 'y', normalSign:  1, rowAxis: 'z', rowSign:  1, colAxis: 'x', colSign:  1, offset:  0, defaultHex: 0xffffff, label: '하양(U, 윗면)' },
  D: { normalAxis: 'y', normalSign: -1, rowAxis: 'z', rowSign: -1, colAxis: 'x', colSign:  1, offset: 27, defaultHex: 0xffd500, label: '노랑(D, 아랫면)' },
  F: { normalAxis: 'z', normalSign:  1, rowAxis: 'y', rowSign: -1, colAxis: 'x', colSign:  1, offset: 18, defaultHex: 0x009e60, label: '초록(F, 앞면)' },
  B: { normalAxis: 'z', normalSign: -1, rowAxis: 'y', rowSign: -1, colAxis: 'x', colSign: -1, offset: 45, defaultHex: 0x0051ba, label: '파랑(B, 뒷면)' },
  R: { normalAxis: 'x', normalSign:  1, rowAxis: 'y', rowSign: -1, colAxis: 'z', colSign: -1, offset:  9, defaultHex: 0xc41e3a, label: '빨강(R, 오른쪽)' },
  L: { normalAxis: 'x', normalSign: -1, rowAxis: 'y', rowSign: -1, colAxis: 'z', colSign:  1, offset: 36, defaultHex: 0xff5800, label: '주황(L, 왼쪽)' },
};

const UNFILLED_HEX = 0x555562; // 아직 색이 입력되지 않은 스티커
const INNER_HEX = 0x101014;    // 큐브 안쪽(보이지 않는 플라스틱) 색

// 풀이 단계를 "R면"처럼 URFDLB 표기나 "오른쪽면"처럼 위치로 설명하면, 실제
// 회전 방향 설명("왼쪽/오른쪽으로 90도")과 단어가 겹쳐 헷갈릴 수 있다(R/L이
// 곧 왼쪽/오른쪽이라 "오른쪽면을 왼쪽으로 돌리세요" 같은 문장이 나옴).
// 그래서 면은 항상 실제로 칠해진 색 이름으로 설명한다. 팔레트는 사용자가
// 색을 바꿀 수 있어(updatePaletteColor) 기본 6색으로 고정하면 실제 화면
// 색과 어긋날 수 있으므로, 지금 그 슬롯에 실제로 칠해진 hex와 가장 가까운
// 이름을 찾아 반환한다(정확한 색명 판별이 아니라 사람이 알아볼 수 있는
// 근사 이름이면 충분).
const NAMED_COLORS = [
  { name: '하양', hex: 0xffffff },
  { name: '노랑', hex: 0xffd500 },
  { name: '초록', hex: 0x009e60 },
  { name: '파랑', hex: 0x0051ba },
  { name: '빨강', hex: 0xc41e3a },
  { name: '주황', hex: 0xff5800 },
  { name: '검정', hex: 0x000000 },
  { name: '회색', hex: 0x808080 },
  { name: '보라', hex: 0x800080 },
  { name: '분홍', hex: 0xffc0cb },
  { name: '갈색', hex: 0x8b4513 },
  { name: '하늘색', hex: 0x00b7eb },
];

function nearestColorName(hex) {
  const r = (hex >> 16) & 0xff, g = (hex >> 8) & 0xff, b = hex & 0xff;
  let best = NAMED_COLORS[0];
  let bestDist = Infinity;
  for (const c of NAMED_COLORS) {
    const cr = (c.hex >> 16) & 0xff, cg = (c.hex >> 8) & 0xff, cb = c.hex & 0xff;
    const dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best.name;
}

// three.js BoxGeometry의 재질 그룹 순서: 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z
const MATERIAL_DIRS = [
  { axis: 'x', sign:  1 },
  { axis: 'x', sign: -1 },
  { axis: 'y', sign:  1 },
  { axis: 'y', sign: -1 },
  { axis: 'z', sign:  1 },
  { axis: 'z', sign: -1 },
];

function faceKeyForNormal(axis, sign) {
  for (const key in FACE_CONFIG) {
    const cfg = FACE_CONFIG[key];
    if (cfg.normalAxis === axis && cfg.normalSign === sign) return key;
  }
  return null;
}

// 큐블릿의 그리드 좌표(gx,gy,gz ∈ {-1,0,1})와 면 설정으로부터
// 54자 facelet 문자열에서의 인덱스(0~53)를 계산.
function faceletIndex(cfg, gx, gy, gz) {
  const coord = { x: gx, y: gy, z: gz };
  const row = 1 + cfg.rowSign * coord[cfg.rowAxis];
  const col = 1 + cfg.colSign * coord[cfg.colAxis];
  return cfg.offset + row * 3 + col;
}

export function initCube3D(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14151c);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(5.5, 5, 6.5);
  camera.up.set(0, 1, 0);

  // powerPreference: 내장+외장(하이브리드) GPU 노트북에서 브라우저가 저전력
  // 내장 GPU를 골라 3D가 버벅이는 경우가 흔해서, 가능하면 고성능 GPU를
  // 쓰도록 힌트를 준다.
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  container.appendChild(renderer.domElement);

  // OrbitControls는 위/아래 극(pole) 근처에서 회전이 그 이상 진행되지 않고
  // "막히는" 느낌을 주는 한계가 있다(구면좌표계상 극점이라 azimuth/polar
  // 축이 꼬임). 실제 손으로 큐브를 쥐고 아무 방향으로나 돌리는 느낌을 주기
  // 위해 극 제한이 없는 TrackballControls로 교체했다. 대신 팬(이동)은
  // 막아서 큐브가 항상 화면 중앙에 있도록 유지한다.
  const controls = new TrackballControls(camera, renderer.domElement);
  controls.rotateSpeed = 2.0;
  controls.zoomSpeed = 1.1;
  controls.noPan = true;
  controls.minDistance = 4;
  controls.maxDistance = 14;
  // staticMoving=true: 관성(감쇠) 없이 마우스 이동량과 회전을 1:1로 맞춘다.
  // 관성 모드(false)는 프레임 사이 마우스 이벤트가 고르게 안 들어오면 매
  // 프레임 목표 각도의 일부(dynamicDampingFactor)만 따라가다 말아서
  // "가다 서다"를 반복하며 끊겨 보이는 문제가 있었음(직접 재현/원인 확인).
  controls.staticMoving = true;

  // "정렬" 버튼: 위 camera.position/controls.target 초기값으로 되돌아간다.
  function resetView() {
    controls.reset();
  }

  // --- 필요할 때만 렌더링 ---
  // 카메라도 안 움직이고 애니메이션도 없을 때조차 매 프레임 renderer.render()를
  // 계속 호출하면 GPU를 불필요하게 계속 쓰게 되어(특히 저사양/배터리 상황에서
  // 다른 끊김의 원인이 되기도 함) 실제로 뭔가 바뀌었을 때만 다시 그리도록 한다.
  // requestAnimationFrame 루프 자체는 계속 돌리되(가벼움), renderer.render()
  // 호출만 필요할 때로 제한.
  let needsRender = true;
  function requestRender() {
    needsRender = true;
  }
  controls.addEventListener('change', requestRender);

  // facelet 문자열 상태: 54칸, 채워지지 않은 칸은 null
  const faceletState = new Array(54).fill(null);
  // 각 팔레트 슬롯의 실제 표시 색(사용자가 바꿀 수 있음)
  const paletteHex = {};
  for (const key in FACE_CONFIG) paletteHex[key] = FACE_CONFIG[key].defaultHex;

  // 면(U/R/F/D/L/B)을 지금 실제로 칠해진 색 이름으로 알려준다 (풀이 단계
  // 설명용 — 자세한 이유는 NAMED_COLORS 주석 참고).
  function getFaceColorName(key) {
    return nearestColorName(paletteHex[key]);
  }

  // "빨강색 면"처럼 출력/3D 라벨에 바로 쓸 수 있는 문구를 만든다. "회색",
  // "갈색", "하늘색"처럼 이름 자체가 이미 "색"으로 끝나는 경우 "회색색 면"
  // 같은 중복이 생기지 않도록 처리.
  function getFaceLabel(key) {
    const name = getFaceColorName(key);
    return name.endsWith('색') ? `${name} 면` : `${name}색 면`;
  }

  // facelet 인덱스(0~53) -> 그 자리 스티커의 재질. 풀이 단계를 진행시킬 때
  // "이 위치는 이제 무슨 색이어야 하는가"를 바로 칠하기 위한 역방향 조회表.
  const stickerByFaceletIdx = new Array(54).fill(null);

  const cubeGroup = new THREE.Group();
  scene.add(cubeGroup);

  const cubeletMeshes = [];

  const GAP = 1.03; // 큐블릿 사이 간격
  const SIZE = 0.96;
  // 큐블릿 26개가 전부 같은 모양이라 지오메트리를 하나만 만들어 공유한다
  // (26번 따로 만들 필요 없음 — 재질만 큐블릿/면마다 다르면 됨).
  const cubeletGeometry = new THREE.BoxGeometry(SIZE, SIZE, SIZE);

  // 안쪽(보이지 않는) 면은 색이 절대 바뀌지 않으므로 큐블릿마다 새로 만들지
  // 않고 이 인스턴스 하나만 모든 안쪽 면이 공유한다 (26큐블릿 * 평균 4면 =
  // 100개 넘는 중복 머티리얼 생성을 방지).
  // 스티커/이너 모두 조명(라이팅) 계산이 필요 없는 단색 평면이라 PBR
  // 셰이더(MeshStandardMaterial)보다 훨씬 가벼운 MeshBasicMaterial을 쓴다.
  const innerMaterial = new THREE.MeshBasicMaterial({ color: INNER_HEX });

  buildCube();

  function buildCube() {
    faceletState.fill(null);
    for (let gx = -1; gx <= 1; gx++) {
      for (let gy = -1; gy <= 1; gy++) {
        for (let gz = -1; gz <= 1; gz++) {
          if (gx === 0 && gy === 0 && gz === 0) continue;

          const geometry = cubeletGeometry;
          const materials = [];
          const stickers = {};

          for (let i = 0; i < MATERIAL_DIRS.length; i++) {
            const dir = MATERIAL_DIRS[i];
            const coordAlongAxis = { x: gx, y: gy, z: gz }[dir.axis];
            const isSticker = coordAlongAxis === dir.sign;

            if (!isSticker) {
              materials.push(innerMaterial);
              continue;
            }

            const faceKey = faceKeyForNormal(dir.axis, dir.sign);
            const cfg = FACE_CONFIG[faceKey];
            const idx = faceletIndex(cfg, gx, gy, gz);
            const coord = { x: gx, y: gy, z: gz };
            const isCenter = coord[cfg.rowAxis] === 0 && coord[cfg.colAxis] === 0;

            if (isCenter) faceletState[idx] = faceKey;

            const mat = new THREE.MeshBasicMaterial({
              color: isCenter ? paletteHex[faceKey] : UNFILLED_HEX,
            });
            materials.push(mat);
            stickers[i] = { faceletIdx: idx, isCenter, faceKey, mat };
            stickerByFaceletIdx[idx] = mat;
          }

          const mesh = new THREE.Mesh(geometry, materials);
          mesh.position.set(gx * GAP, gy * GAP, gz * GAP);
          mesh.userData.stickers = stickers;
          cubeGroup.add(mesh);
          cubeletMeshes.push(mesh);
        }
      }
    }
  }

  // --- 클릭으로 칠하기 ---
  let activeColorKey = 'U';

  function setActiveColor(key) {
    activeColorKey = key;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos = null;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    // 드래그(카메라 회전)와 클릭(색칠)을 구분: 마우스가 거의 안 움직였을 때만 클릭으로 처리
    if (!pointerDownPos) return;
    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    pointerDownPos = null;
    if (Math.hypot(dx, dy) > 5) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(cubeletMeshes);
    if (hits.length === 0) return;

    const hit = hits[0];
    const materialIndex = hit.face.materialIndex;
    const sticker = hit.object.userData.stickers[materialIndex];
    if (!sticker || sticker.isCenter) return; // 센터는 클릭해도 바뀌지 않음

    sticker.mat.color.setHex(paletteHex[activeColorKey]);
    faceletState[sticker.faceletIdx] = activeColorKey;
    requestRender();
  });

  function updatePaletteColor(key, hex) {
    paletteHex[key] = hex;
    // 이미 이 색으로 칠해진 스티커들도 새 색으로 다시 칠함
    for (const mesh of cubeletMeshes) {
      for (const idx in mesh.userData.stickers) {
        const sticker = mesh.userData.stickers[idx];
        if (sticker.faceKey === key && faceletState[sticker.faceletIdx] === key) {
          sticker.mat.color.setHex(hex);
        }
      }
    }
    requestRender();
  }

  function resetToBlank() {
    clearHighlight();
    for (const mesh of cubeletMeshes) {
      for (const idx in mesh.userData.stickers) {
        const sticker = mesh.userData.stickers[idx];
        if (sticker.isCenter) continue;
        sticker.mat.color.setHex(UNFILLED_HEX);
        faceletState[sticker.faceletIdx] = null;
      }
    }
    requestRender();
  }

  // --- 풀이 단계 강조 표시 ---
  // 사용자가 마우스로 큐브를 자유롭게 돌려봐도 "지금 어느 면을, 어느 방향으로
  // 돌려야 하는지"를 화면만 보고 알 수 있도록, 해당 레이어의 큐블릿 테두리를
  // 밝은 색으로 감싸고 + 회전 방향 화살표 + 이동 표기(예: "D2")를 큐브 좌표계
  // 기준으로 그려 넣는다. 큐브 자체를 실제로 돌리는 애니메이션은 아니고
  // (DESIGN.md에서 이번 단계는 하지 않기로 한 항목), 어디를 돌릴지 가리키는
  // 정적인 안내 표시만 추가한다.
  const HIGHLIGHT_COLOR = 0xffe400;
  let highlightGroup = null;

  function clearHighlight() {
    if (!highlightGroup) return;
    cubeGroup.remove(highlightGroup);
    highlightGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && obj.material.map) obj.material.map.dispose();
      if (obj.material) obj.material.dispose();
    });
    highlightGroup = null;
    requestRender();
  }

  // 회전 방향 화살표: 그 면을 정면으로 바라볼 때(면이 카메라 쪽을 향하게)
  // 시계방향으로 도는 호를 기본으로 그리고, '(프라임) 이동이면 반대(반시계)로
  // 그린다. 큐브 표기법 규칙(예: R은 R면을 마주본 상태에서 시계방향)과
  // 동일한 기준이라 실제 손으로 돌릴 때 헷갈리지 않는다.
  function buildRotationArrow(cfg, isCCW, isDouble) {
    const group = new THREE.Group();
    const normal = new THREE.Vector3();
    normal[cfg.normalAxis] = cfg.normalSign;

    const worldUpRef = Math.abs(normal.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const forward = normal.clone().negate(); // 면을 정면으로 바라볼 때의 시선 방향
    const right = new THREE.Vector3().crossVectors(forward, worldUpRef).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const outward = normal.clone().multiplyScalar(1.95); // 면 바로 바깥쪽
    const arcRadius = 0.85;

    const sweepDeg = isDouble ? 180 : 260;
    const startDeg = isDouble ? -90 : -130;
    const dir = isCCW ? -1 : 1; // dir=1(각도 증가)이 화면상 시계방향이 되도록 위에서 basis를 잡음

    const segments = 32;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const rad = THREE.MathUtils.degToRad(startDeg + dir * sweepDeg * t);
      points.push(
        outward.clone()
          .add(up.clone().multiplyScalar(Math.cos(rad) * arcRadius))
          .add(right.clone().multiplyScalar(Math.sin(rad) * arcRadius))
      );
    }

    const curve = new THREE.CatmullRomCurve3(points);
    const tubeMat = new THREE.MeshBasicMaterial({ color: HIGHLIGHT_COLOR, depthTest: false });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.045, 8, false), tubeMat);
    tube.renderOrder = 999;
    group.add(tube);

    function addArrowHead(atStart) {
      const tip = atStart ? points[0] : points[points.length - 1];
      const prev = atStart ? points[1] : points[points.length - 2];
      const dirVec = tip.clone().sub(prev).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 12), tubeMat);
      cone.position.copy(tip);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirVec);
      cone.renderOrder = 999;
      group.add(cone);
    }
    addArrowHead(false);
    if (isDouble) addArrowHead(true); // 180도 회전은 방향이 의미 없으니 양끝에 화살촉

    return group;
  }

  // 텍스트가 maxWidth를 넘으면 폰트 크기를 줄여서 상자 안에 들어오게 한다.
  function fitFontSize(ctx, text, maxWidth, weight, startSize, minSize) {
    let size = startSize;
    while (size > minSize) {
      ctx.font = `${weight} ${size}px sans-serif`;
      if (ctx.measureText(text).width <= maxWidth) break;
      size -= 2;
    }
    return size;
  }

  // "빨강색 면", 각도(90°/180°), 방향(왼쪽/오른쪽)을 3D 공간에 작은 라벨로
  // 띄워서, 출력창의 텍스트 설명과 큐브 위 강조 표시를 바로 연결해서 볼 수
  // 있게 한다. 면은 U/R/F/D/L/B 표기 대신 지금 실제로 칠해진 색 이름으로
  // 부른다(main.js의 describeMove와 같은 이유 — R/L이 왼쪽/오른쪽 방향
  // 표기와 글자가 겹쳐 헷갈리는 것을 피하기 위함). 방향 기준: 그 면을
  // 정면으로 마주본 상태에서 시계방향 = "오른쪽", 반시계방향 = "왼쪽"
  // (buildRotationArrow와 동일한 기준 — 실제로 손으로 쥐고 돌릴 때 그대로 적용됨).
  function buildMoveLabel(faceKey, cfg, isCCW, isDouble) {
    const canvas = document.createElement('canvas');
    canvas.width = 140;
    canvas.height = 168;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(20,21,28,0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, 132, 160, 20);
    ctx.fill();
    ctx.strokeStyle = '#ffe400';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#ffe400';
    ctx.textAlign = 'center';

    const BOX_TEXT_MAX_WIDTH = 116; // 132px 상자 - 좌우 여백

    // 1줄: 색 이름 + "면" (예: "빨강색 면"). 색 이름 길이가 다양해서
    // (하양~하늘색 등) 상자 폭을 넘으면 폰트를 줄여 넣는다.
    const faceLabel = getFaceLabel(faceKey);
    const faceLabelSize = fitFontSize(ctx, faceLabel, BOX_TEXT_MAX_WIDTH, 'bold', 40, 20);
    ctx.font = `bold ${faceLabelSize}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(faceLabel, 70, 14);

    // 2줄: 각도 (90° / 180°)
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(isDouble ? '180°' : '90°', 70, 68);

    // 3줄: 방향 (180도는 방향이 의미 없으므로 생략)
    ctx.fillStyle = '#fff5b8';
    const dirText = isDouble ? '방향 무관' : isCCW ? '◀ 왼쪽' : '오른쪽 ▶';
    const dirTextSize = fitFontSize(ctx, dirText, BOX_TEXT_MAX_WIDTH, '600', 24, 16);
    ctx.font = `600 ${dirTextSize}px sans-serif`;
    ctx.fillText(dirText, 70, 116);

    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.renderOrder = 1000;
    sprite.scale.set(0.95, 1.14, 1);

    const normal = new THREE.Vector3();
    normal[cfg.normalAxis] = cfg.normalSign;
    sprite.position.copy(normal.multiplyScalar(2.7));
    return sprite;
  }

  // cfg가 가리키는 면의 바깥쪽 한 줄(9개 큐블릿) 목록.
  function getLayerMeshes(cfg) {
    return cubeletMeshes.filter((m) => m.position[cfg.normalAxis] * cfg.normalSign > 0.5);
  }

  // move 표기(예: "D2", "R'")를 받아 해당 레이어 큐블릿 테두리 강조 + 회전
  // 방향 화살표 + 이동 라벨을 큐브 위에 표시. move가 없으면 강조만 지운다.
  function highlightMove(move) {
    clearHighlight();
    if (!move) return;

    const faceKey = move[0];
    const suffix = move.slice(1);
    const cfg = FACE_CONFIG[faceKey];
    if (!cfg) return;

    const isCCW = suffix === "'";
    const isDouble = suffix === '2';

    highlightGroup = new THREE.Group();

    for (const mesh of getLayerMeshes(cfg)) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({ color: HIGHLIGHT_COLOR })
      );
      edges.position.copy(mesh.position);
      highlightGroup.add(edges);
    }

    highlightGroup.add(buildRotationArrow(cfg, isCCW, isDouble));
    highlightGroup.add(buildMoveLabel(faceKey, cfg, isCCW, isDouble));

    cubeGroup.add(highlightGroup);
    requestRender();
  }

  // 54칸 facelet 문자열(U/R/F/D/L/B 조합)대로 모든 스티커 색을 즉시 다시
  // 칠한다 (애니메이션 없이 "지금 이 상태"로 스냅). 이동 애니메이션이 끝난
  // 직후 색을 새 배치로 바꿔 넣는 데 사용.
  function applyFaceletString(str) {
    for (let i = 0; i < 54; i++) {
      const key = str[i];
      faceletState[i] = key;
      const mat = stickerByFaceletIdx[i];
      if (mat) mat.color.setHex(paletteHex[key]);
    }
  }

  // "랜덤 섞기" 같은 외부 호출용: applyFaceletString은 렌더 요청을 스스로
  // 하지 않으므로(애니메이션 루프 안에서만 쓰이던 함수라 그 안에서 이미
  // requestRender가 따로 호출됨), 여기서 강조 표시 정리 + 렌더 요청까지
  // 묶어서 한 번에 처리한다.
  function loadFaceletString(str) {
    clearHighlight();
    applyFaceletString(str);
    requestRender();
  }

  // move 한 수(예: "R'")를 실제로 큐브에 적용: 해당 레이어를 부드럽게 돌리는
  // 애니메이션을 재생하고, 끝나면 스티커 색을 새 배치로 다시 칠해서 "실제로
  // 색이 바뀌는" 것을 보여준다. 조각(큐블릿) 자체를 다른 자리로 옮기는 대신,
  // 회전 애니메이션이 끝나면 큐블릿은 원래 격자 위치로 되돌리고 스티커
  // 색만 새로 칠하는 방식이라(실제 큐브가 도는 것처럼 보이지만 내부적으로는
  // 항상 격자 정렬 상태 유지), FACE_CONFIG의 좌표<->facelet 매핑이 다음
  // 이동에도 그대로 유효하다.
  function applyMoveAnimated(move, onDone) {
    const faceKey = move[0];
    const suffix = move.slice(1);
    const cfg = FACE_CONFIG[faceKey];
    if (!cfg) {
      if (onDone) onDone();
      return;
    }

    const isCCW = suffix === "'";
    const magnitude = suffix === '2' ? Math.PI : Math.PI / 2;
    // 부호 규칙은 buildRotationArrow/buildMoveLabel과 동일: 면을 정면으로
    // 봤을 때 시계방향(오른쪽, no suffix)이 기본, '는 반시계(왼쪽).
    // THREE 축-각 회전은 axis 쪽에서 원점을 바라볼 때 양의 각도가 반시계이므로
    // 시계방향을 표현하려면 음의 각도를 준다.
    const angle = isCCW ? magnitude : -magnitude;

    const axis = new THREE.Vector3();
    axis[cfg.normalAxis] = cfg.normalSign;

    const layerMeshes = getLayerMeshes(cfg);
    const originalPositions = layerMeshes.map((m) => m.position.clone());
    const originalQuaternions = layerMeshes.map((m) => m.quaternion.clone());

    const pivot = new THREE.Group();
    cubeGroup.add(pivot);
    for (const m of layerMeshes) pivot.add(m);

    const DURATION_MS = 260;
    const start = performance.now();

    function step(now) {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out
      pivot.quaternion.setFromAxisAngle(axis, angle * eased);
      requestRender(); // 이 애니메이션은 카메라 이동이 아니라서 controls의 'change'로 안 잡힘

      if (t < 1) {
        requestAnimationFrame(step);
        return;
      }

      // 애니메이션 종료: 큐블릿을 pivot에서 빼서 원래 격자 위치/자세로 복귀
      for (let i = 0; i < layerMeshes.length; i++) {
        cubeGroup.add(layerMeshes[i]);
        layerMeshes[i].position.copy(originalPositions[i]);
        layerMeshes[i].quaternion.copy(originalQuaternions[i]);
      }
      cubeGroup.remove(pivot);

      // cubejs로 이 한 수를 적용한 뒤의 facelet 배치를 계산해서 그대로 칠한다.
      const simCube = Cube.fromString(faceletState.join(''));
      simCube.move(move);
      applyFaceletString(simCube.asString());

      if (onDone) onDone();
    }
    requestAnimationFrame(step);
  }

  // 54칸이 모두 채워졌는지, 각 색이 정확히 9개인지 확인 후 facelet 문자열 반환
  function getFaceletString() {
    if (faceletState.some((v) => v === null)) return { ok: false, reason: 'incomplete' };

    const counts = {};
    for (const v of faceletState) counts[v] = (counts[v] || 0) + 1;
    const bad = Object.keys(counts).filter((k) => counts[k] !== 9);
    if (bad.length > 0) return { ok: false, reason: 'count', counts };

    return { ok: true, str: faceletState.join('') };
  }

  function onResize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    controls.handleResize();
    requestRender();
  }
  // 창을 드래그로 리사이즈하는 동안 resize 이벤트가 초당 수십 번 발생하는데,
  // 그때마다 renderer.setSize()(프레임버퍼 재할당)를 바로 호출하면 불필요하게
  // 무겁다. 한 프레임에 여러 번 들어온 이벤트는 rAF로 한 번만 처리하도록 묶는다.
  let resizeScheduled = false;
  window.addEventListener('resize', () => {
    if (resizeScheduled) return;
    resizeScheduled = true;
    requestAnimationFrame(() => {
      resizeScheduled = false;
      onResize();
    });
  });
  onResize();

  // requestAnimationFrame 루프 자체는 가벼우니 항상 돌리되(TrackballControls가
  // 드래그 중인지 계속 감지해야 해서 controls.update()는 매 프레임 필요함),
  // 실제로 화면이 바뀌었을 때만(needsRender) GPU를 쓰는 renderer.render()를 호출한다.
  (function animate() {
    requestAnimationFrame(animate);
    controls.update();
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
  })();

  return { setActiveColor, updatePaletteColor, resetToBlank, getFaceletString, FACE_CONFIG, highlightMove, clearHighlight, resetView, applyMoveAnimated, getFaceColorName, getFaceLabel, loadFaceletString };
}
