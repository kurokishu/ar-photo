// 写真の上に動画を重ねる部分（v.html が使う）
import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';

// container: カメラの映像を出す場所 / targetUrl: 写真の目じるし(.mind)のURL / video: 流す動画 / imgRatio: 写真の 縦÷横
export async function startAR({ container, targetUrl, video, imgRatio, onFound, onLost }) {
  const mindar = new MindARThree({ container, imageTargetSrc: targetUrl, uiScanning: 'no', uiLoading: 'no' });
  const { renderer, scene, camera } = mindar;
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0 }));
  // 写真の横はばを 1 として、動画を写真の中に収める
  const fit = () => {
    const r = (video.videoHeight && video.videoWidth) ? video.videoHeight / video.videoWidth : imgRatio;
    let w = 1, h = r;
    if (h > imgRatio) { h = imgRatio; w = imgRatio / r; }
    plane.scale.set(w, h, 1);
  };
  video.addEventListener('loadedmetadata', fit); fit();
  const anchor = mindar.addAnchor(0);
  anchor.group.add(plane);
  let showing = false;
  anchor.onTargetFound = () => { showing = true; video.play().catch(() => {}); onFound && onFound(); };
  anchor.onTargetLost = () => { showing = false; video.pause(); plane.material.opacity = 0; plane.position.z = 0; onLost && onLost(); };
  await mindar.start();
  // 浮かび上がる動き：見つけた瞬間に、写真の面から少し手前へふわっと出る
  renderer.setAnimationLoop(() => {
    if (showing) {
      plane.material.opacity = Math.min(1, plane.material.opacity + 0.06);
      plane.position.z = Math.min(0.08, plane.position.z + 0.005);
    }
    renderer.render(scene, camera);
  });
  return async () => { renderer.setAnimationLoop(null); await mindar.stop(); video.pause(); };
}
