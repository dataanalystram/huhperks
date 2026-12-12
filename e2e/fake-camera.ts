/** Fake camera for Chromium: a Y4M video file showing one QR code (see camera*.spec.ts). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';

export const Y4M = path.join(os.tmpdir(), 'hp-fake-camera.y4m');
/** 640x480 I420 frames: the QR centred on white, 12 identical frames (Chromium loops the file). */
export function writeQrVideo(text: string) {
  const W = 640, H = 480;
  const q = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = q.modules.size;
  const scale = Math.floor(300 / (n + 8));
  const off = (k: number) => Math.floor((k - (n + 8) * scale) / 2) + 4 * scale;
  const y = Buffer.alloc(W * H, 235);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (q.modules.get(r, c))
        for (let dy = 0; dy < scale; dy++) y.fill(16, (off(H) + r * scale + dy) * W + off(W) + c * scale, (off(H) + r * scale + dy) * W + off(W) + (c + 1) * scale);
  const uv = Buffer.alloc((W / 2) * (H / 2) * 2, 128);
  const frames = [Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < 12; i++) frames.push(Buffer.from('FRAME\n'), y, uv);
  fs.writeFileSync(Y4M, Buffer.concat(frames));
}
if (!fs.existsSync(Y4M)) writeQrVideo('HP0000000000'); // the file must exist when the browser starts

