import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SOURCE_LOGO =
  process.env.LOGO_SOURCE ||
  'C:/Users/DELL/.gemini/antigravity/brain/55193eb4-6e10-4fb2-bcc9-fe05832c12d5/.user_uploaded/media_1796059686853_c7f420a2.webp';

const ASSETS_BRAND_DIR = path.resolve(process.cwd(), 'assets/brand');
const WEB_BRAND_DIR = path.resolve(process.cwd(), 'apps/web/public/brand');
const WEB_PUBLIC_DIR = path.resolve(process.cwd(), 'apps/web/public');

function isCreamPixel(r, g, b) {
  // Cream emblem background in the screenshot is warm cream (~245-255 R, ~235-250 G, ~215-240 B)
  return r > 220 && g > 210 && b > 185 && r - b < 55;
}

async function run() {
  if (!fs.existsSync(SOURCE_LOGO)) {
    throw new Error(`Logo source not found at ${SOURCE_LOGO}`);
  }

  fs.mkdirSync(ASSETS_BRAND_DIR, { recursive: true });
  fs.mkdirSync(WEB_BRAND_DIR, { recursive: true });
  fs.mkdirSync(WEB_PUBLIC_DIR, { recursive: true });

  const img = sharp(SOURCE_LOGO).ensureAlpha();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  // Scan central region (exclude phone status bar at top and bottom action buttons)
  const yStart = Math.floor(height * 0.2);
  const yEnd = Math.floor(height * 0.75);
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (isCreamPixel(r, g, b)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const diameter = Math.min(boxW, boxH);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const radius = diameter / 2;

  const cropLeft = Math.max(0, Math.round(cx - radius));
  const cropTop = Math.max(0, Math.round(cy - radius));
  const cropSize = Math.min(
    Math.round(diameter),
    width - cropLeft,
    height - cropTop,
  );

  console.log(
    JSON.stringify({
      sourceWidth: width,
      sourceHeight: height,
      detectedBox: { minX, maxX, minY, maxY, boxW, boxH },
      crop: { left: cropLeft, top: cropTop, size: cropSize },
    }),
  );

  // Extract untouched interior square around the circular logo
  const croppedRaw = await sharp(SOURCE_LOGO)
    .extract({ left: cropLeft, top: cropTop, width: cropSize, height: cropSize })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Apply anti-aliased circular alpha mask strictly outside the emblem edge (no interior pixel altered)
  const maskedBuf = Buffer.from(croppedRaw.data);
  const rCenter = cropSize / 2;
  const maskRadius = cropSize / 2 - 2.5;

  for (let y = 0; y < cropSize; y++) {
    for (let x = 0; x < cropSize; x++) {
      const dx = x + 0.5 - rCenter;
      const dy = y + 0.5 - rCenter;
      const dist = Math.hypot(dx, dy);
      const idx = (y * cropSize + x) * 4;
      if (dist > maskRadius + 1) {
        maskedBuf[idx + 3] = 0;
      } else if (dist > maskRadius) {
        const alpha = Math.max(0, Math.min(1, maskRadius + 1 - dist));
        maskedBuf[idx + 3] = Math.round(maskedBuf[idx + 3] * alpha);
      }
    }
  }

  const masterPng = await sharp(maskedBuf, {
    raw: { width: cropSize, height: cropSize, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

  // Save crisp square/circular assets (preserving aspect ratio 1:1)
  await fs.promises.writeFile(path.join(ASSETS_BRAND_DIR, 'logo-circle.png'), masterPng);
  await fs.promises.writeFile(path.join(WEB_BRAND_DIR, 'logo-circle.png'), masterPng);

  await sharp(masterPng)
    .webp({ lossless: true })
    .toFile(path.join(ASSETS_BRAND_DIR, 'logo-circle.webp'));
  await sharp(masterPng)
    .webp({ lossless: true })
    .toFile(path.join(WEB_BRAND_DIR, 'logo-circle.webp'));

  // Clean white-backed version for thermal / A4 PDF receipts
  await sharp(masterPng)
    .flatten({ background: '#FFFFFF' })
    .png()
    .toFile(path.join(ASSETS_BRAND_DIR, 'logo-receipt.png'));

  // PWA & Favicon icons
  await sharp(masterPng).resize(192, 192).png().toFile(path.join(WEB_BRAND_DIR, 'icon-192.png'));
  await sharp(masterPng).resize(512, 512).png().toFile(path.join(WEB_BRAND_DIR, 'icon-512.png'));
  await sharp(masterPng).resize(180, 180).png().toFile(path.join(WEB_PUBLIC_DIR, 'apple-touch-icon.png'));
  await sharp(masterPng).resize(64, 64).png().toFile(path.join(WEB_PUBLIC_DIR, 'favicon.png'));

  // Minimal multi-size ICO wrapper containing 32x32 PNG for browser favicon.ico
  const png32 = await sharp(masterPng).resize(32, 32).png().toBuffer();
  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0); // reserved
  icoHeader.writeUInt16LE(1, 2); // icon type
  icoHeader.writeUInt16LE(1, 4); // 1 image
  const icoEntry = Buffer.alloc(16);
  icoEntry.writeUInt8(32, 0);
  icoEntry.writeUInt8(32, 1);
  icoEntry.writeUInt8(0, 2);
  icoEntry.writeUInt8(0, 3);
  icoEntry.writeUInt16LE(1, 4);
  icoEntry.writeUInt16LE(32, 6);
  icoEntry.writeUInt32LE(png32.length, 8);
  icoEntry.writeUInt32LE(22, 12);
  await fs.promises.writeFile(
    path.join(WEB_PUBLIC_DIR, 'favicon.ico'),
    Buffer.concat([icoHeader, icoEntry, png32]),
  );

  console.log('Brand logo assets extracted and written successfully.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
