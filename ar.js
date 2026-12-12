// 写真の上に動画を重ねる部分（v.html が使う）
// 2026-12-08：写真から外しても、動画はその場（空中）に浮かんだまま流れ続ける（hold）。
// 2026-12-12：見せ方（look）を4つにした。
//   float  … いままでどおり。写真の上に動画がふわっと重なる（会話・思い出の動画むき）
//   window … のぞき窓。写真の部分がカードの奥へへこんだ箱になり、スマホを動かすと奥行きが見える
//   pop    … 飛び出す。背景が透けた動画（指輪だけ など）が、カードの上に立ち上がって浮かぶ。影つき
//   model  … 立体。指輪などの3Dデータ（.glb）を、カードの上で回して見せる。「実物大」に切りかえられる
//   どの見せ方でも、カードを見失ったら最後の場所に残る（hold）。
import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';

const D = Math.PI / 180;
const zee = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // 画面の裏から見る向きへ
const eul = new THREE.Euler(), qz = new THREE.Quaternion();
// スマホの向き（alpha/beta/gamma）→ カメラの向き
function orientQuat(e, out) {
  const orient = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D;
  eul.set(e.beta * D, e.alpha * D, -e.gamma * D, 'YXZ');
  out.setFromEuler(eul).multiply(q1).multiply(qz.setFromAxisAngle(zee, -orient));
  return out;
}

// iPhone は、ボタンを押したその場で「動きと向き」の許可を聞く必要がある
export function askMotion() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      return DeviceOrientationEvent.requestPermission().then(r => r === 'granted').catch(() => false);
    }
  } catch (e) { return Promise.resolve(false); }
  return Promise.resolve(true);
}

// 動画の材料。alpha='stacked' のときは、動画の上半分が色・下半分が透け具合（白＝見える・黒＝透ける）
function videoMaterial(video, alpha) {
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false });
  let amap = null;
  if (alpha === 'stacked') {
    amap = new THREE.VideoTexture(video);
    mat.alphaMap = amap; mat.depthWrite = false;
  }
  // 見えている部分の 縦÷横
  const ratio = () => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    return alpha === 'stacked' ? vh / 2 / vw : vh / vw;
  };
  // 縦÷横 rb の枠いっぱいに合わせる（はみ出しは まん中に合わせて切る）。rb=null なら動画の形のまま
  const crop = (rb) => {
    const r = ratio(); if (!r) return;
    let rx = 1, ry = 1, ox = 0, oy = 0;
    if (rb) {
      if (r > rb) { ry = rb / r; oy = (1 - ry) / 2; } else { rx = r / rb; ox = (1 - rx) / 2; }
    }
    if (amap) {
      tex.repeat.set(rx, ry / 2); tex.offset.set(ox, 0.5 + oy / 2);
      amap.repeat.set(rx, ry / 2); amap.offset.set(ox, oy / 2);
    } else { tex.repeat.set(rx, ry); tex.offset.set(ox, oy); }
  };
  return { mat, ratio, crop };
}

// カードの上にできる、丸いやわらかい影
function blobShadow() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.5, 'rgba(0,0,0,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  m.renderOrder = 1;
  return m;
}

// 写真スタジオのような明るい部屋（白い大きな照明パネル4枚＋明るい灰色のかべ）。銀や金が明るく映りこむ
function studioEnv(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.22, 0.22, 0.23);
  const panel = (w, h, x, y, z, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(6, 3, 0, 6, 3, 6);      // 上の前
  panel(3, 6, -6, 1, 1, 4);     // 左
  panel(3, 6, 6, 1, -1, 3);     // 右
  panel(8, 2, 0, -1, -6, 2.5);  // うしろ
  panel(10, 10, 0, -6, 0, 0.12);// 床（暗め）
  return new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture;
}

const clamp01 = t => Math.min(1, Math.max(0, t));
const ease = t => 1 - Math.pow(1 - clamp01(t), 3);
const easeBack = t => { t = clamp01(t); const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// container: カメラの映像を出す場所 / targetUrl: 写真の目じるし(.mind)のURL / video: 流す動画（model のときは無くてもよい）
// imgRatio, offsetY: 古いカード用 / box: 写真の部分 {cx, cy, w, h}（カードの横はば＝1・上が＋）
// look: 見せ方 / alpha: 'stacked'＝透ける動画 / modelUrl: 3Dデータ(.glb) / modelMm: 実物の大きさ(mm) / cardMm: カードの横はば(mm)
// popW: pop の動画の横はば（カードの横はば＝1）
export async function startAR({ container, targetUrl, video = null, imgRatio = 1, offsetY = 0, box = null,
  look = 'float', alpha = null, modelUrl = null, modelMm = 20, cardMm = 89, popW = null, onFound, onLost }) {
  const mindar = new MindARThree({ container, imageTargetSrc: targetUrl, uiScanning: 'no', uiLoading: 'no' });
  const { renderer, scene, camera } = mindar;
  if (!box) box = { cx: 0, cy: offsetY, w: 1, h: imgRatio };   // 古いカード：写真の部分
  if (look === 'pop' && alpha !== 'stacked') look = 'float';   // 透けない動画は立ち上げない（四角い板が立つだけになるため）
  if (look === 'model' && !modelUrl) look = 'float';
  if (!video && look !== 'model') throw new Error('動画がありません');

  // 動画や立体は、写真の目じるし（anchor）に直接つけず、別の入れ物（holder）に入れる。
  // 写真が見えている間は写真に合わせ、見えなくなったら最後の場所に置いたままにする。
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false; holder.visible = false;
  scene.add(holder);
  const anchor = mindar.addAnchor(0);
  const vm = video ? videoMaterial(video, alpha) : null;

  let t0 = 0;                  // 見つけた時刻（出てくる動きに使う）
  let tick = () => {};         // 毎回の動き（見せ方ごと）
  const camLocal = new THREE.Vector3(), camW = new THREE.Vector3(), inv = new THREE.Matrix4();
  const N = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  const center = new THREE.Vector3(box.cx, box.cy, 0);
  const api = {};

  // ── float：写真の上にふわっと重なる ──
  if (look === 'float') {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), vm.mat);
    plane.position.set(box.cx, box.cy, 0);
    plane.scale.set(box.w, box.h, 1);
    holder.add(plane);
    const fit = () => vm.crop(box.h / box.w);
    video.addEventListener('loadedmetadata', fit); fit();
    tick = () => {
      vm.mat.opacity = Math.min(1, vm.mat.opacity + 0.06);
      plane.position.z = Math.min(0.04, plane.position.z + 0.004);
    };
  }

  // ── window：のぞき窓 ──
  //  写真の部分に穴のあいた「見えない板」を置く（カメラの映像は見えたまま、板のうしろのものだけ隠す）。
  //  穴の奥に動画と箱のかべを置くので、スマホを動かすと、かべと動画がずれて奥行きが見える。
  if (look === 'window') {
    const { cx, cy, w, h } = box;
    const DEPTH = 0.13 * Math.min(1, Math.max(w, h));   // 深すぎるとトンネルに見えるので、額縁の箱くらい（横はばの1割強）
    const R = 4, sh = new THREE.Shape();
    sh.moveTo(-R, -R); sh.lineTo(R, -R); sh.lineTo(R, R); sh.lineTo(-R, R); sh.closePath();
    const hole = new THREE.Path();
    hole.moveTo(cx - w / 2, cy - h / 2); hole.lineTo(cx - w / 2, cy + h / 2); hole.lineTo(cx + w / 2, cy + h / 2); hole.lineTo(cx + w / 2, cy - h / 2); hole.closePath();
    sh.holes.push(hole);
    const occ = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
    occ.renderOrder = -1;
    holder.add(occ);
    // 箱のかべ（手前は少し明るく、奥は暗く）
    const xs = [cx - w / 2, cx + w / 2], ys = [cy - h / 2, cy + h / 2];
    const corners = [[xs[0], ys[0]], [xs[1], ys[0]], [xs[1], ys[1]], [xs[0], ys[1]]];
    const shade = [0.035, 0.025, 0.07, 0.03];  // 下・右・上・左（色は「光の量」で書くので小さめ。上のかべを少し明るく＝上から光が入る感じ）
    const pos = [], col = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4], s = shade[i];
      const quad = [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -1], [a[0], a[1], 0], [b[0], b[1], -1], [a[0], a[1], -1]];
      for (const p of quad) { pos.push(...p); const k = p[2] === 0 ? s : s * 0.35; col.push(k, k * 0.97, k * 0.92); }
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const walls = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
    walls.scale.z = 0.001;
    holder.add(walls);
    vm.mat.opacity = 1; vm.mat.transparent = false;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), vm.mat);
    plane.position.set(cx, cy, -0.001);
    holder.add(plane);
    // 奥の動画のふちを少し暗くする（かべの影）
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d');
    for (const [x0, y0, x1, y1] of [[0, 0, 0, 44], [0, 256, 0, 212], [0, 0, 44, 0], [256, 0, 212, 0]]) {
      const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
    const vig = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, toneMapped: false }));
    vig.renderOrder = 2;
    holder.add(vig);
    const fit = () => vm.crop(h / w);
    video.addEventListener('loadedmetadata', fit); fit();
    tick = (t) => {
      // 見つけたら 0.9 秒かけて、カードの奥へすっと開く
      const d = Math.max(0.001, DEPTH * ease((t - t0) / 900));
      walls.scale.z = d;
      plane.position.z = -d;
      vig.position.set(cx, cy, -d + 0.0005);
    };
  }

  // pop と model は「どちらを上にして立てるか」を、見ている角度で決める：
  //  カードを机に置いてななめから見る → カードから上（手前）に立ち上がる
  //  カードを手で持って正面から見る → カードの上の方向を上にして、こちらを向く
  const upNow = new THREE.Vector3(0, 0, 1);
  let wNow = 0;
  const updateUp = () => {
    camera.getWorldPosition(camW);
    inv.copy(holder.matrixWorld).invert();
    camLocal.copy(camW).applyMatrix4(inv);
    const view = camLocal.clone().sub(center).normalize();
    const wY = smooth(0.62, 0.93, Math.abs(view.z));   // 1＝真正面から見ている
    const wT = window.__forceW != null ? window.__forceW : wY;   // 試すとき用（机に置いた見え方を出す）
    wNow += (wT - wNow) * 0.08;                          // ゆっくり追いかける（ガタつかないように）
    upNow.copy(N).multiplyScalar(1 - wNow).addScaledVector(Y, wNow).normalize();
    if (window.__ar) window.__ar.wY = +wNow.toFixed(2);
    return wNow;
  };

  // ── pop：透ける動画がカードの上に立ち上がる ──
  if (look === 'pop') {
    const bb = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), vm.mat);
    bb.add(plane); holder.add(bb);
    const shadow = blobShadow(); holder.add(shadow);
    shadow.position.set(box.cx, box.cy, 0.002);
    const W = popW || Math.min(box.w, box.h) * 0.9;
    let H = W;
    const fit = () => { const r = vm.ratio(); if (r) { H = W * r; vm.crop(null); } };
    video.addEventListener('loadedmetadata', fit); fit();
    const m = new THREE.Matrix4();
    tick = (t) => {
      const w = updateUp();
      const k = (t - t0) / 1000;
      const s = easeBack(k);                     // ぽんっと少し大きくなってから落ち着く
      plane.scale.set(W * s, H * s, 1);
      vm.mat.opacity = ease(k * 1.6);
      const bob = Math.sin(t / 900) * 0.008 * ease(k);
      // 立っているときは下のはしがカードにつき、正面のときはカードの少し手前に浮かぶ
      bb.position.copy(center).addScaledVector(N, (1 - w) * (H * s / 2 + 0.01) + w * 0.03 + bob);
      m.lookAt(camLocal, bb.position, upNow);    // カメラの方を向く
      bb.quaternion.setFromRotationMatrix(m);
      const sw = W * s * 0.9;
      shadow.scale.set(sw, sw * 0.45, 1);
      shadow.material.opacity = 0.9 * (1 - w) * ease(k);
    };
  }

  // ── model：3Dデータをカードの上で回す ──
  if (look === 'model') {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    // 金属が映りこむように、まわりに明るい部屋の光をつくる（カメラの映像の色は変えない）
    scene.environment = studioEnv(renderer);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
    const keyL = new THREE.DirectionalLight(0xffffff, 1.4); keyL.position.set(0.5, 1, 1.2); scene.add(keyL);
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    const obj = gltf.scene;
    // 大きさを測って、まん中を原点に・いちばん長い辺を 1 にそろえる
    const bx = new THREE.Box3().setFromObject(obj), c = bx.getCenter(new THREE.Vector3()), sz = bx.getSize(new THREE.Vector3());
    const longest = Math.max(sz.x, sz.y, sz.z) || 1;
    obj.position.sub(c);
    const unit = new THREE.Group(); unit.add(obj); unit.scale.setScalar(1 / longest);
    const spin = new THREE.Group(); spin.add(unit);
    const mg = new THREE.Group(); mg.add(spin); holder.add(mg);
    const shadow = blobShadow(); holder.add(shadow);
    shadow.position.set(box.cx, box.cy, 0.002);
    const HERO = Math.min(box.w, box.h) * 0.62;          // 大きく見せるとき
    const REAL = modelMm / cardMm;                        // 実物大（カードの横はば＝1）
    let realSize = false, sizeNow = 0;
    const qa = new THREE.Quaternion(), qs = new THREE.Quaternion();
    tick = (t) => {
      const w = updateUp();
      const k = (t - t0) / 1100;
      const want = realSize ? REAL : HERO;
      sizeNow = k < 1 ? want * easeBack(k) : sizeNow + (want - sizeNow) * 0.12;
      mg.scale.setScalar(Math.max(0.0001, sizeNow));
      const bob = Math.sin(t / 900) * 0.06 * sizeNow;
      // 立っているときはカードから少し浮かせ、正面のときはカードの手前に浮かぶ
      mg.position.copy(center).addScaledVector(N, (1 - w) * (sizeNow * 0.55 + 0.015) + w * (sizeNow * 0.4 + 0.03) + bob);
      // 上の向きを upNow にそろえ、その軸でゆっくり回す（1周 7 秒）
      mg.quaternion.copy(qa.setFromUnitVectors(Y, upNow));
      spin.quaternion.copy(qs.setFromAxisAngle(Y, (t / 7000) * Math.PI * 2));
      const sw = sizeNow * 1.1;
      shadow.scale.set(sw, sw * 0.5, 1);
      shadow.material.opacity = 0.85 * (1 - w) * ease(k);
      if (window.__ar) { window.__ar.size = +sizeNow.toFixed(3); window.__ar.real = realSize; }
    };
    api.setRealSize = v => { realSize = !!v; };
  }

  let mode = 'search';               // search=探している / track=写真に合わせる / hold=空中に置いておく
  let hasGyro = false;
  const qNow = new THREE.Quaternion(), qLost = new THREE.Quaternion();
  const last = new THREE.Matrix4(), rel = new THREE.Quaternion(), rot = new THREE.Matrix4();
  const onOri = e => { if (e.alpha == null) return; orientQuat(e, qNow); hasGyro = true; };
  window.addEventListener('deviceorientation', onOri);

  anchor.onTargetFound = () => {
    if (mode === 'search') t0 = performance.now();
    mode = 'track'; holder.visible = true;
    // 音つきで流せないときは、音を消して流す（右上のボタンで音を出せる）
    if (video) video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
    onFound && onFound();
  };
  anchor.onTargetLost = () => { mode = 'hold'; qLost.copy(qNow); onLost && onLost(hasGyro); };  // 止めない

  await mindar.start();

  const tmp = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const t = performance.now();
    if (mode === 'track') {
      last.copy(anchor.group.matrix); holder.matrix.copy(last);
    } else if (mode === 'hold') {
      // スマホが回った分（いま ÷ 見失ったとき）だけ、逆に回す
      rel.copy(qNow).invert().multiply(qLost);
      rot.makeRotationFromQuaternion(rel);
      holder.matrix.multiplyMatrices(rot, last);
    }
    holder.matrixWorldNeedsUpdate = true;
    holder.updateMatrixWorld(true);
    if (mode !== 'search') tick(t);
    renderer.render(scene, camera);
    if (window.__ar) {
      tmp.setFromMatrixPosition(holder.matrixWorld).project(camera);
      window.__ar.mode = mode; window.__ar.gyro = hasGyro; window.__ar.look = look;
      window.__ar.sx = +tmp.x.toFixed(3); window.__ar.sy = +tmp.y.toFixed(3);
    }
  });

  // 「前に呼ぶ」：見失ったものを、いまスマホが向いている正面に呼びもどす
  const recall = () => {
    if (mode === 'search') return;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    last.decompose(p, q, s);
    last.compose(new THREE.Vector3(0, 0, -Math.max(p.length(), 1)), new THREE.Quaternion(), s);
    qLost.copy(qNow); mode = 'hold';
  };
  const stop = async () => { window.removeEventListener('deviceorientation', onOri); renderer.setAnimationLoop(null); await mindar.stop(); if (video) video.pause(); };
  return { stop, recall, look, ...api };
}
