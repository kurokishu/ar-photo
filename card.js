// カードの絵を作る部分（スマホの「つくる」ページと、Mac のカード工房の両方が使う）
// 2026-12-11 作りなおし：
//  ・カード＝コンビニの写真プリント L判（89×127mm・300dpi で 1051×1500）とぴったり同じ大きさ。余白で小さくならない
//  ・写真をカードいっぱいに入れ、まわりに細い白いふち。QR は右下の小さな白い札（約18mm）にまとめる
//  ・動画は写真の部分（ふちの内側）全体にぴったり重なる
//  ・qrcode-generator（グローバルの qrcode）を先に読みこんでおくこと
export const L_SHORT = 1051, L_LONG = 1500;
const FRAME = 40;          // 白いふち（約3.4mm）
const TAG_QR = 236;        // QR の大きさ（約20mm）
const MINCHO = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
const SANS = '-apple-system,"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';

const loadImage = src => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src; });

function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// QR の白黒のマス目を描く（ふちの白は札の余白で取る）
function drawQR(g, text, x, y, size) {
  const qr = qrcode(0, 'L'); qr.addData(text); qr.make();   // L＝マス目を大きくできる（写真プリントはつやがあり汚れにくい）
  const n = qr.getModuleCount(), cell = size / n;
  g.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!qr.isDark(r, c)) continue;
    // 1マスずつ端を整数にそろえて、すき間や にじみが出ないようにする
    const x0 = Math.round(x + c * cell), y0 = Math.round(y + r * cell);
    g.fillRect(x0, y0, Math.round(x + (c + 1) * cell) - x0, Math.round(y + (r + 1) * cell) - y0);
  }
  return n;
}

// photo: 写真の URL か Image / url: QR に入れるアドレス / title: カードに入れる文字（空なら入れない）/ date: 日付の文字（空なら入れない）
export async function drawCard({ photo, url, title = '', date = '' }) {
  const im = typeof photo === 'string' ? await loadImage(photo) : photo;
  const pw = im.naturalWidth || im.width, ph = im.naturalHeight || im.height;
  const land = pw > ph;                          // 横長の写真は横向きのカード
  const W = land ? L_LONG : L_SHORT, H = land ? L_SHORT : L_LONG;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, W, H);

  // 写真：ふちの内側いっぱいに（はみ出す分はまん中に合わせて切る）
  const bx = FRAME, by = FRAME, bw = W - FRAME * 2, bh = H - FRAME * 2;
  const s = Math.max(bw / pw, bh / ph), dw = pw * s, dh = ph * s;
  g.save(); roundRect(g, bx, by, bw, bh, 6); g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);

  // 文字を入れるときだけ、下にうすい影（文字を読みやすくする）
  if (title || date) {
    const gh = Math.round(bh * 0.34);
    const gr = g.createLinearGradient(0, by + bh - gh, 0, by + bh);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = gr; g.fillRect(bx, by + bh - gh, bw, gh);
  }
  g.restore();

  // QR の札（右下）
  const pad = 16, lineH = 30, tw = TAG_QR + pad * 2, th = pad + TAG_QR + 12 + lineH * 2 + 12;
  const tx = bx + bw - 28 - tw, ty = by + bh - 28 - th;
  g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 18; g.shadowOffsetY = 4;
  roundRect(g, tx, ty, tw, th, 18); g.fillStyle = '#fff'; g.fill(); g.restore();
  drawQR(g, url, tx + pad, ty + pad, TAG_QR);
  g.fillStyle = '#1a1a1a'; g.font = `600 21px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  const ly = ty + pad + TAG_QR + 12 + lineH / 2;
  const step = (n, text, y) => {
    g.save(); g.fillStyle = '#b08a3e'; g.beginPath(); g.arc(tx + pad + 11, y, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `700 15px ${SANS}`; g.textAlign = 'center'; g.fillText(n, tx + pad + 11, y + 1); g.restore();
    g.fillText(text, tx + pad + 30, y + 1);
  };
  step('1', 'QR を読む', ly);
  step('2', 'カードにかざす', ly + lineH);

  // タイトルと日付（左下）
  if (title || date) {
    const left = bx + 44, maxW = tx - left - 30;
    let y = by + bh - 52;
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8;
    if (date) {
      g.fillStyle = 'rgba(255,255,255,.88)'; g.font = `500 24px ${SANS}`;
      g.letterSpacing = '3px'; g.fillText(date, left, y); g.letterSpacing = '0px';
      y -= 50;
    }
    if (title) {
      let fs = 64; g.font = `600 ${fs}px ${MINCHO}`;
      while (g.measureText(title).width > maxW && fs > 30) { fs -= 2; g.font = `600 ${fs}px ${MINCHO}`; }
      g.fillStyle = '#fff'; g.fillText(title, left, y);
    }
    g.shadowColor = 'transparent';
  }

  // 動画を重ねる場所：カードの横はば＝1 として、写真の部分のまん中と大きさ（上が＋）
  const box = { cx: 0, cy: 0, w: bw / W, h: bh / W };
  // cardMm＝カードの横はば（mm）。指輪などを「実物大」で出すときに使う（300dpi で印刷する前提）
  return { canvas: cv, W, H, cardRatio: H / W, box, cardMm: +(W / 300 * 25.4).toFixed(1) };
}

// 小さな見本（見る画面の最初と、カメラの枠の中に出す）
export function thumbOf(canvas, width = 480) {
  const t = document.createElement('canvas'); t.width = width; t.height = Math.round(canvas.height * width / canvas.width);
  const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, t.width, t.height);
  return t;
}
