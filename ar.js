// 写真の上に動画を重ねる部分（v.html が使う）
// 2026-12-08：写真から外しても、動画はその場（空中）に浮かんだまま流れ続ける。
//   スマホの向き（ジャイロ）を見て、スマホを回した分だけ動画を逆に動かすので、空中に置いてあるように見える。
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

// container: カメラの映像を出す場所 / targetUrl: 写真の目じるし(.mind)のURL / video: 流す動画 / imgRatio: 写真の 縦÷横 / offsetY: カードのまん中から写真のまん中へのずれ
// box: 新しいカード（12/11〜）の写真の部分 {cx, cy, w, h}（カードの横はば＝1）。あると、動画をその部分いっぱいに（はみ出しは切って）重ねる
export async function startAR({ container, targetUrl, video, imgRatio, offsetY = 0, box = null, onFound, onLost }) {
  const mindar = new MindARThree({ container, imageTargetSrc: targetUrl, uiScanning: 'no', uiLoading: 'no' });
  const { renderer, scene, camera } = mindar;
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide }));
  // 写真の横はばを 1 として、動画を写真の中に収める
  const fit = () => {
    const r = (video.videoHeight && video.videoWidth) ? video.videoHeight / video.videoWidth : imgRatio;
    if (box) {
      // 写真の部分いっぱいに。動画の縦横の比がちがう分は、まん中に合わせて切る（cover）
      plane.scale.set(box.w, box.h, 1);
      const rb = box.h / box.w;
      tex.repeat.set(1, 1); tex.offset.set(0, 0);
      if (r > rb) { tex.repeat.y = rb / r; tex.offset.y = (1 - tex.repeat.y) / 2; }
      else { tex.repeat.x = r / rb; tex.offset.x = (1 - tex.repeat.x) / 2; }
      return;
    }
    let w = 1, h = r;
    if (h > imgRatio) { h = imgRatio; w = imgRatio / r; }
    plane.scale.set(w, h, 1);
  };
  video.addEventListener('loadedmetadata', fit); fit();
  if (box) { plane.position.x = box.cx; plane.position.y = box.cy; }
  else plane.position.y = offsetY;   // 古いカード：写真の部分（上のほう）に動画を合わせる

  // 動画は写真の目じるし（anchor）に直接つけず、別の入れ物（holder）に入れる。
  // 写真が見えている間は写真に合わせ、見えなくなったら最後の場所に置いたままにする。
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false; holder.visible = false;
  holder.add(plane); scene.add(holder);
  const anchor = mindar.addAnchor(0);

  let mode = 'search';               // search=探している / track=写真に合わせる / hold=空中に置いておく
  let hasGyro = false;
  const qNow = new THREE.Quaternion(), qLost = new THREE.Quaternion();
  const last = new THREE.Matrix4(), rel = new THREE.Quaternion(), rot = new THREE.Matrix4();
  const onOri = e => { if (e.alpha == null) return; orientQuat(e, qNow); hasGyro = true; };
  window.addEventListener('deviceorientation', onOri);

  anchor.onTargetFound = () => {
    mode = 'track'; holder.visible = true;
    // 音つきで流せないときは、音を消して流す（右上のボタンで音を出せる）
    video.play().catch(() => { video.muted = true; video.play().catch(() => {}); });
    onFound && onFound();
  };
  anchor.onTargetLost = () => { mode = 'hold'; qLost.copy(qNow); onLost && onLost(hasGyro); };  // 止めない

  await mindar.start();

  const tmp = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    if (mode === 'track') {
      last.copy(anchor.group.matrix); holder.matrix.copy(last);
    } else if (mode === 'hold') {
      // スマホが回った分（いま ÷ 見失ったとき）だけ、動画を逆に回す
      rel.copy(qNow).invert().multiply(qLost);
      rot.makeRotationFromQuaternion(rel);
      holder.matrix.multiplyMatrices(rot, last);
    }
    holder.matrixWorldNeedsUpdate = true;
    if (mode !== 'search') {
      // 浮かび上がる動き：写真の面から少し手前へふわっと出る
      plane.material.opacity = Math.min(1, plane.material.opacity + 0.06);
      plane.position.z = Math.min(box ? 0.04 : 0.12, plane.position.z + 0.004);
    }
    renderer.render(scene, camera);
    if (window.__ar) {
      tmp.setFromMatrixPosition(holder.matrixWorld).project(camera);
      window.__ar.mode = mode; window.__ar.gyro = hasGyro;
      window.__ar.sx = +tmp.x.toFixed(3); window.__ar.sy = +tmp.y.toFixed(3);
    }
  });

  // 「前に呼ぶ」：見失った動画を、いまスマホが向いている正面に呼びもどす
  const recall = () => {
    if (mode === 'search') return;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    last.decompose(p, q, s);
    last.compose(new THREE.Vector3(0, 0, -Math.max(p.length(), 1)), new THREE.Quaternion(), s);
    qLost.copy(qNow); mode = 'hold';
  };
  const stop = async () => { window.removeEventListener('deviceorientation', onOri); renderer.setAnimationLoop(null); await mindar.stop(); video.pause(); };
  return { stop, recall };
}
