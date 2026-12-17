import * as THREE from 'three';
import { LANGUAGES } from './languages.js';

/**
 * Renders all phrases in LANGUAGES into a crisp mipmapped power-of-two alpha atlas.
 * For 2 languages (English & Hindi), uses a 1024x256 atlas (1024x128 per phrase) for ultra-sharp text.
 */
export function createTextAtlas(maxTextureSize = 4096) {
  const count = LANGUAGES.length;
  const cols = count <= 4 ? 1 : 4;
  const rows = Math.ceil(count / cols);

  const atlasW = count <= 4 ? Math.min(1024, maxTextureSize) : maxTextureSize >= 4096 ? 4096 : 2048;
  const rawH = rows * 128;
  // Next power of two height for clean WebGL mipmapping
  let atlasH = 256;
  while (atlasH < rawH) atlasH *= 2;
  atlasH = Math.min(atlasH, maxTextureSize);

  const cellW = atlasW / cols;
  const cellH = Math.floor(atlasH / rows);

  const canvas = document.createElement('canvas');
  canvas.width = atlasW;
  canvas.height = atlasH;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, atlasW, atlasH);

  const fontStack =
    '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Kohinoor Devanagari", "Noto Sans Devanagari", "Noto Sans", sans-serif';

  const glyphs = [];

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';

  for (let i = 0; i < count; i++) {
    const [language, phrase] = LANGUAGES[i];
    const col = i % cols;
    const row = Math.floor(i / cols);

    const cellX = col * cellW;
    const cellY = row * cellH;

    let fontSize = count <= 4 ? 54 : 36;
    const maxW = cellW - 40;
    ctx.font = `500 ${fontSize}px ${fontStack}`;
    let measured = ctx.measureText(phrase);

    while (measured.width > maxW && fontSize > 16) {
      fontSize -= 2;
      ctx.font = `500 ${fontSize}px ${fontStack}`;
      measured = ctx.measureText(phrase);
    }

    const centerX = cellX + cellW * 0.5;
    const centerY = cellY + cellH * 0.52;
    ctx.fillText(phrase, centerX, centerY);

    const padX = 14;
    const padY = 10;
    const drawW = Math.min(cellW - 6, Math.max(60, measured.width + padX * 2));
    const drawH = Math.min(cellH - 6, fontSize * 1.42 + padY);

    const pxLeft = centerX - drawW * 0.5;
    const pxTop = centerY - drawH * 0.5;

    const u0 = pxLeft / atlasW;
    const uSize = drawW / atlasW;
    const v0 = 1.0 - (pxTop + drawH) / atlasH;
    const vSize = drawH / atlasH;

    glyphs.push({
      index: i,
      language,
      phrase,
      uvRect: [u0, v0, uSize, vSize],
      aspect: drawW / drawH,
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  return { texture, glyphs };
}
