import * as THREE from 'three';
import type { MaterialTextureType } from '../shared/types';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

const cache = new Map<string, ProceduralTextureSet>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isSRGB: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(16, anisotropy || 4);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Generates a tileable tangent-space normal map from a grayscale height canvas using a Sobel filter.
 */
function buildNormalMapCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [out, outCtx] = makeCanvas(w, h);
  const dst = outCtx.createImageData(w, h);
  const dd = dst.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const i = (y * w + x) * 4;
      dd[i] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      dd[i + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      dd[i + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      dd[i + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return out;
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  const key = 'contact_shadow';
  const existing = cache.get(key);
  if (existing) return existing.map;

  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(2, 4, 8, 0.86)');
  grad.addColorStop(0.45, 'rgba(4, 6, 12, 0.46)');
  grad.addColorStop(0.78, 'rgba(6, 8, 14, 0.14)');
  grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cache.set(key, { map: tex });
  return tex;
}

export function getGlowHaloTexture(): THREE.CanvasTexture {
  const key = 'glow_halo';
  const existing = cache.get(key);
  if (existing) return existing.map;

  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(key, { map: tex });
  return tex;
}

/**
 * Tileable rocky strata normal map for smooth high-resolution canyon terrain (eliminates faceted polygons).
 */
export function getTerrainNormalMap(anisotropy: number): THREE.CanvasTexture {
  const key = 'terrain_rock_normal';
  const existing = cache.get(key);
  if (existing?.normalMap) return existing.normalMap;

  const size = 256;
  const [h, hctx] = makeCanvas(size, size);
  const img = hctx.createImageData(size, size);
  const d = img.data;
  // Smooth isotropic tileable value-noise rock surface (zero repeating sine stripes!)
  const tileNoise = (gx: number, gy: number, period: number) => {
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const h = (a: number, b: number) => {
      const wa = ((a % period) + period) % period;
      const wb = ((b % period) + period) % period;
      return hash(wa * 127.1 + wb * 311.7);
    };
    const v00 = h(ix, iy);
    const v10 = h(ix + 1, iy);
    const v01 = h(ix, iy + 1);
    const v11 = h(ix + 1, iy + 1);
    return (v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n =
        tileNoise(u * 4, v * 4, 4) * 0.5 +
        tileNoise(u * 8, v * 8, 8) * 0.28 +
        tileNoise(u * 16, v * 16, 16) * 0.14 +
        tileNoise(u * 32, v * 32, 32) * 0.08;
      const val = Math.max(0, Math.min(255, Math.round(n * 255)));
      const i = (y * size + x) * 4;
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
      d[i + 3] = 255;
    }
  }
  hctx.putImageData(img, 0, 0);
  const nCanvas = buildNormalMapCanvas(h, 1.45);
  const nTex = finalizeTexture(nCanvas, anisotropy, false, 12, 12);
  cache.set(key, { map: nTex, normalMap: nTex });
  return nTex;
}

export function getArenaGroundTextures(anisotropy: number): ProceduralTextureSet {
  const key = 'arena_floor_aaa_v2';
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [b, bctx] = makeCanvas(size, size);
  const [r, rctx] = makeCanvas(size, size);

  // Dark weathered brutalist aerospace concrete / tarmac slab
  ctx.fillStyle = '#363C45';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#CFCFCF'; // realistic matte concrete (~0.81 roughness)
  rctx.fillRect(0, 0, size, size);

  // Broad dust drift & subtle damp weathering streaks
  for (let i = 0; i < 42; i++) {
    const px = hash(i * 3.1) * size;
    const py = hash(i * 7.7) * size;
    const rad = 44 + hash(i * 11.3) * 115;
    const isDust = i % 3 !== 0;
    const grad = ctx.createRadialGradient(px, py, 0, px, py, rad);
    if (isDust) {
      grad.addColorStop(0, 'rgba(138, 114, 92, 0.22)');
      grad.addColorStop(1, 'rgba(138, 114, 92, 0)');
    } else {
      grad.addColorStop(0, 'rgba(16, 18, 24, 0.28)');
      grad.addColorStop(1, 'rgba(16, 18, 24, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);

    if (!isDust) {
      const rgrad = rctx.createRadialGradient(px, py, 0, px, py, rad * 1.2);
      rgrad.addColorStop(0, 'rgba(148, 148, 148, 0.24)');
      rgrad.addColorStop(1, 'rgba(210, 210, 210, 0)');
      rctx.fillStyle = rgrad;
      rctx.fillRect(px - rad * 1.2, py - rad * 1.2, rad * 2.4, rad * 2.4);
    }
  }

  // Dense mineral aggregate & micro-grit
  for (let i = 0; i < 11000; i++) {
    const px = hash(i * 1.37) * size;
    const py = hash(i * 2.91) * size;
    const v = 40 + Math.floor(hash(i * 5.7) * 44);
    ctx.fillStyle = `rgba(${v + 4},${v + 2},${v},0.32)`;
    ctx.fillRect(px, py, 2, 2);
    const bv = 96 + Math.floor(hash(i * 8.3) * 68);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(px, py, 2, 2);
  }

  // Subtle tire rubber skid ribbons for realism
  ctx.strokeStyle = 'rgba(18, 20, 25, 0.14)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.bezierCurveTo(170, 118, 340, 138, size, 128);
  ctx.stroke();

  // Deep tar-filled slab expansion joints
  ctx.strokeStyle = 'rgba(12, 14, 18, 0.88)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  bctx.strokeStyle = '#181818';
  bctx.lineWidth = 7;
  bctx.strokeRect(2, 2, size - 4, size - 4);
  rctx.strokeStyle = '#585858';
  rctx.lineWidth = 5;
  rctx.strokeRect(2, 2, size - 4, size - 4);

  // Inner cast concrete panel seams
  ctx.strokeStyle = 'rgba(18, 20, 26, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(256, size);
  ctx.moveTo(0, 256); ctx.lineTo(size, 256);
  ctx.stroke();
  bctx.strokeStyle = '#323232';
  bctx.lineWidth = 4;
  bctx.beginPath();
  bctx.moveTo(256, 0); bctx.lineTo(256, size);
  bctx.moveTo(0, 256); bctx.lineTo(size, 256);
  bctx.stroke();

  // Corner bevel highlight
  ctx.strokeStyle = 'rgba(220, 210, 195, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, size - 12, size - 12);

  // Worn amber aerospace registration crosshairs
  ctx.fillStyle = 'rgba(235, 152, 42, 0.58)';
  ctx.fillRect(8, 8, 22, 4);
  ctx.fillRect(8, 8, 4, 22);
  ctx.fillRect(246, 254, 20, 4);
  ctx.fillRect(254, 246, 4, 20);

  // Hairline stress cracks
  ctx.strokeStyle = 'rgba(16, 18, 22, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(90, 0); ctx.lineTo(104, 48); ctx.lineTo(98, 92); ctx.lineTo(126, 134);
  ctx.moveTo(392, 512); ctx.lineTo(378, 448); ctx.lineTo(405, 396);
  ctx.stroke();

  const nCanvas = buildNormalMapCanvas(b, 2.2);

  const set: ProceduralTextureSet = {
    map: finalizeTexture(c, anisotropy, true, 12, 12),
    bumpMap: finalizeTexture(b, anisotropy, false, 12, 12),
    normalMap: finalizeTexture(nCanvas, anisotropy, false, 12, 12),
    roughnessMap: finalizeTexture(r, anisotropy, false, 12, 12),
  };
  cache.set(key, set);
  return set;
}

export function getProceduralTextures(
  type: MaterialTextureType | undefined,
  anisotropy: number,
  weathered = false
): ProceduralTextureSet | null {
  if (!type) return null;
  const enamel = weathered && type === 'painted';
  const key = enamel ? 'enamel' : `mat_v2_${type}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const size = enamel ? 512 : 256;
  const [c, ctx] = makeCanvas(size, size);
  const [b, bctx] = makeCanvas(size, size);
  const [r, rctx] = makeCanvas(size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#8A8A8A';
  rctx.fillRect(0, 0, size, size);

  if (enamel) {
    // Use one deterministic pattern in all three channels, so a scratch
    // catches light exactly where pigment has worn off.
    const layers = [ctx, bctx, rctx];
    layers.forEach((layer, channel) => {
      layer.fillStyle = ['#fafaf8', '#808080', '#c5c5c5'][channel];
      layer.fillRect(0,0,size,size);
      let seed = 1;
      const rand = () => hash(seed++);
      for (let i=0; i<2700; ++i) {
        const x = rand()*size, y = rand()*size;
        const width = rand();
        layer.globalAlpha = i<240 ? .028 : .19 + .4*rand();
        layer.fillStyle = ['#635345','#505050','#ffffff'][channel];
        if (i<240) {
          layer.beginPath();
          layer.arc(x,y,4+width*32,0,Math.PI*2);
          layer.fill();
        } else {
          layer.save();
          layer.translate(x,y);
          layer.rotate(rand()-.5);
          layer.fillRect(0,0,1+width**10*22,.4+rand());
          layer.restore();
        }
      }
      layer.globalAlpha = .8;
      layer.fillStyle = ['#655e55','#282828','#ffffff'][channel];
      for (const y of [18,494]) {
        layer.fillRect(0,y,size,1.6);
        for (let x=24;x<size;x+=58) {
          const cy = y<256 ? y+10 : y-10;
          layer.beginPath();
          layer.arc(x,cy,3.2,0,2*Math.PI);
          layer.fill();
          layer.save();
          layer.fillStyle = ['#c6bfb5','#dedede','#909090'][channel];
          layer.fillRect(x-1.6,cy-1.6,3.2,3.2);
          layer.restore();
        }
      }
    });
  } else switch (type) {
    case 'brushed_metal': {
      ctx.fillStyle = '#E4E9F0';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y++) {
        const s = 216 + Math.floor(Math.sin(y * 1.9) * 10 + hash(y * 4.1) * 16);
        ctx.fillStyle = `rgb(${s},${s + 2},${s + 4})`;
        ctx.fillRect(0, y, size, 1);
        const bs = 114 + Math.floor(hash(y * 9.3) * 32);
        bctx.fillStyle = `rgb(${bs},${bs},${bs})`;
        bctx.fillRect(0, y, size, 1);
        const rs = 158 + Math.floor(hash(y * 3.7) * 44);
        rctx.fillStyle = `rgb(${rs},${rs},${rs})`;
        rctx.fillRect(0, y, size, 1);
      }
      break;
    }
    case 'carbon': {
      // Subtle satin aerospace 2x2 weave (no harsh moire barcode stripes at distance!)
      ctx.fillStyle = '#B8C1CE';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#B4B4B4';
      rctx.fillRect(0, 0, size, size);
      const cell = 4;
      for (let y = 0; y < size; y += cell) {
        for (let x = 0; x < size; x += cell) {
          const phase = ((x / cell) + (y / cell)) % 4;
          const bright = phase < 2;
          ctx.fillStyle = bright ? '#BDC5D2' : '#AEB7C6';
          ctx.fillRect(x, y, cell, cell);
          bctx.fillStyle = bright ? '#8B8B8B' : '#777777';
          bctx.fillRect(x, y, cell, cell);
          rctx.fillStyle = bright ? '#B4B4B4' : '#C2C2C2';
          rctx.fillRect(x, y, cell, cell);
        }
      }
      break;
    }
    case 'hazard': {
      ctx.fillStyle = '#D98E1A';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#16181D';
      for (let i = -size; i < size * 2; i += 48) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 24, 0);
        ctx.lineTo(i + 24 + size, size);
        ctx.lineTo(i + size, size);
        ctx.closePath();
        ctx.fill();
      }
      for (let i = 0; i < 850; i++) {
        const px = hash(i * 7.1) * size;
        const py = hash(i * 13.7) * size;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(220,225,232,0.14)' : 'rgba(22,18,14,0.28)';
        ctx.fillRect(px, py, 3, 2);
        rctx.fillStyle = i % 3 === 0 ? '#404040' : '#D0D0D0';
        rctx.fillRect(px, py, 3, 2);
      }
      break;
    }
    case 'chitin':
    case 'ceramic': {
      ctx.fillStyle = type === 'chitin' ? '#D6DAE0' : '#E0E4EB';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#626262';
      rctx.fillRect(0, 0, size, size);

      const seamGrad = ctx.createLinearGradient(0, 0, 0, size);
      seamGrad.addColorStop(0, 'rgba(28, 32, 38, 0.3)');
      seamGrad.addColorStop(0.12, 'rgba(28, 32, 38, 0.0)');
      seamGrad.addColorStop(0.88, 'rgba(28, 32, 38, 0.0)');
      seamGrad.addColorStop(1, 'rgba(28, 32, 38, 0.34)');
      ctx.fillStyle = seamGrad;
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 600; i++) {
        const px = hash(i * 5.2) * size;
        const py = hash(i * 9.8) * size;
        ctx.fillStyle = i % 4 === 0 ? 'rgba(40,42,48,0.14)' : 'rgba(255,255,255,0.12)';
        ctx.fillRect(px, py, 4, 1);
      }

      ctx.strokeStyle = 'rgba(30, 35, 43, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, size - 4, size - 4);
      ctx.beginPath();
      ctx.moveTo(0, size * 0.5); ctx.lineTo(size, size * 0.5);
      ctx.moveTo(size * 0.5, 0); ctx.lineTo(size * 0.5, size);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(30, 35, 43, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 36); ctx.lineTo(36, 0);
      ctx.moveTo(size - 36, size); ctx.lineTo(size, size - 36);
      ctx.stroke();

      bctx.strokeStyle = '#525252';
      bctx.lineWidth = 3;
      bctx.strokeRect(2, 2, size - 4, size - 4);
      bctx.beginPath();
      bctx.moveTo(0, size * 0.5); bctx.lineTo(size, size * 0.5);
      bctx.moveTo(size * 0.5, 0); bctx.lineTo(size * 0.5, size);
      bctx.stroke();

      const pts = [
        [20, 20], [size - 20, 20], [20, size - 20], [size - 20, size - 20],
        [size * 0.5 - 18, 20], [size * 0.5 + 18, 20],
        [size * 0.5 - 18, size - 20], [size * 0.5 + 18, size - 20],
      ];
      for (const [rx, ry] of pts) {
        ctx.fillStyle = '#374151';
        ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#9CA3AF';
        ctx.beginPath(); ctx.arc(rx - 1, ry - 1, 2.2, 0, Math.PI * 2); ctx.fill();
        bctx.fillStyle = '#252525';
        bctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); bctx.fill();
      }
      break;
    }
    case 'rubber': {
      // Neutral-grey rubber tread so tinted tire colors stay legible instead of pure void black
      ctx.fillStyle = '#8F96A2';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#E6E6E6';
      rctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#BDC4CE';
      bctx.fillStyle = '#D4D4D4';
      for (let y = 0; y < size; y += 20) {
        ctx.fillRect(0, y, size * 0.44, 10);
        ctx.fillRect(size * 0.52, y + 10, size * 0.44, 10);
        bctx.fillRect(0, y, size * 0.44, 10);
        bctx.fillRect(size * 0.52, y + 10, size * 0.44, 10);
      }
      break;
    }
    case 'wood': {
      ctx.fillStyle = '#734D31';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#D4D4D4';
      rctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 2) {
        const w = Math.sin(y * 0.16) * 14 + Math.cos(y * 0.44) * 9;
        ctx.fillStyle = `rgb(${115 + w}, ${77 + w * 0.7}, ${49 + w * 0.5})`;
        ctx.fillRect(0, y, size, 2);
        bctx.fillStyle = `rgb(${120 + w * 1.4}, ${120 + w * 1.4}, ${120 + w * 1.4})`;
        bctx.fillRect(0, y, size, 2);
      }
      ctx.strokeStyle = 'rgba(24, 14, 8, 0.7)';
      ctx.lineWidth = 4;
      bctx.strokeStyle = '#2A2A2A';
      bctx.lineWidth = 4;
      for (const py of [85, 170]) {
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(size, py); ctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, py); bctx.lineTo(size, py); bctx.stroke();
      }
      break;
    }
    case 'concrete': {
      ctx.fillStyle = '#6C6B67';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#DCDCDC';
      rctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 3600; i++) {
        const px = hash(i * 6.3) * size;
        const py = hash(i * 11.7) * size;
        const v = 82 + Math.floor(hash(i * 4.1) * 48);
        ctx.fillStyle = `rgba(${v},${v},${v - 4},0.35)`;
        ctx.fillRect(px, py, 3, 3);
        bctx.fillStyle = `rgb(${95 + (i % 65)},${95 + (i % 65)},${95 + (i % 65)})`;
        bctx.fillRect(px, py, 2, 2);
      }
      ctx.strokeStyle = 'rgba(25, 25, 28, 0.52)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, size - 4, size - 4);
      break;
    }
    case 'screen': {
      ctx.fillStyle = '#060D14';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, size - 12, size - 12);
      ctx.fillStyle = '#34D399';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('SYS // ACTIVE', 20, 44);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('G01 X12.4 Y-4.2', 20, 78);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText('RPM 14,500', 20, 114);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.strokeRect(26, 148, size - 52, 74);
      ctx.fillStyle = '#0EA5E9';
      ctx.fillRect(38, 186, 36, 26);
      ctx.fillRect(86, 168, 36, 44);
      ctx.fillRect(134, 178, 36, 34);
      ctx.fillRect(182, 160, 36, 52);
      break;
    }
    case 'leather': {
      ctx.fillStyle = '#E6E2DE';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#9E9E9E';
      rctx.fillRect(0, 0, size, size);
      // Pebbled organic grain + faint diamond stitching
      for (let i = 0; i < 1600; i++) {
        const px = hash(i * 3.7) * size;
        const py = hash(i * 8.1) * size;
        const rad = 2.2 + hash(i * 1.9) * 3.8;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(30,24,20,0.16)';
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
        bctx.fillStyle = i % 2 === 0 ? '#A8A8A8' : '#646464';
        bctx.beginPath(); bctx.arc(px, py, rad, 0, Math.PI * 2); bctx.fill();
      }
      ctx.strokeStyle = 'rgba(22, 18, 15, 0.34)';
      ctx.lineWidth = 2;
      bctx.strokeStyle = '#383838';
      bctx.lineWidth = 3;
      const step = 64;
      for (let i = -size; i < size * 2; i += step) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i + size, 0); ctx.lineTo(i, size); ctx.stroke();
        bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i + size, size); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(i + size, 0); bctx.lineTo(i, size); bctx.stroke();
      }
      // Subtle tuft buttons at intersections
      for (let y = 32; y < size; y += step) {
        for (let x = 32; x < size; x += step) {
          ctx.fillStyle = 'rgba(18,14,12,0.45)';
          ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
          bctx.fillStyle = '#242424';
          bctx.beginPath(); bctx.arc(x, y, 6, 0, Math.PI * 2); bctx.fill();
        }
      }
      break;
    }
    case 'velvet': {
      ctx.fillStyle = '#EFEFEF';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#E0E0E0';
      rctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 2) {
        const wave = Math.sin(y * 0.14) * 14;
        for (let x = 0; x < size; x += 4) {
          const v = 224 + Math.floor(wave + hash(x * 1.3 + y * 5.7) * 20);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 4, 2);
          const bv = 112 + Math.floor(hash(x * 2.1 + y * 7.3) * 38);
          bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
          bctx.fillRect(x, y, 4, 2);
        }
      }
      // Deep vertical cushion seams
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 4;
      bctx.strokeStyle = '#323232';
      bctx.lineWidth = 6;
      for (const sx of [64, 128, 192]) {
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, size); ctx.stroke();
        bctx.beginPath(); bctx.moveTo(sx, 0); bctx.lineTo(sx, size); bctx.stroke();
      }
      break;
    }
    case 'water': {
      ctx.fillStyle = '#A8E6FF';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#181818';
      rctx.fillRect(0, 0, size, size);
      // Soft Voronoi-like caustic light ribbons
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 3;
      bctx.strokeStyle = '#C8C8C8';
      bctx.lineWidth = 4;
      for (let i = 0; i < 24; i++) {
        const cx = hash(i * 4.3) * size;
        const cy = hash(i * 9.1) * size;
        const rad = 18 + hash(i * 2.7) * 34;
        ctx.beginPath(); ctx.ellipse(cx, cy, rad, rad * 0.65, hash(i) * Math.PI, 0, Math.PI * 2); ctx.stroke();
        bctx.beginPath(); bctx.ellipse(cx, cy, rad, rad * 0.65, hash(i) * Math.PI, 0, Math.PI * 2); bctx.stroke();
      }
      break;
    }
    case 'scales': {
      ctx.fillStyle = '#D8DCE0';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#707070';
      rctx.fillRect(0, 0, size, size);
      const rad = 16;
      for (let row = 0; row < size / rad + 2; row++) {
        const y = row * rad * 0.85;
        const xOff = (row % 2) * rad;
        for (let col = -1; col < size / rad + 1; col++) {
          const x = col * rad * 2 + xOff;
          const grad = ctx.createRadialGradient(x, y - 4, 2, x, y, rad * 1.1);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.75, '#B8C0C8');
          grad.addColorStop(1, '#3A424D');
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(x, y, rad * 0.96, 0, Math.PI); ctx.fill();
          const bGrad = ctx.createRadialGradient(x, y - 4, 2, x, y, rad);
          bGrad.addColorStop(0, '#E8E8E8');
          bGrad.addColorStop(1, '#262626');
          bctx.fillStyle = bGrad;
          bctx.beginPath(); bctx.arc(x, y, rad * 0.96, 0, Math.PI); bctx.fill();
        }
      }
      break;
    }
    case 'gold':
    case 'copper': {
      ctx.fillStyle = type === 'gold' ? '#F2D08B' : '#DF9E7B';
      ctx.fillRect(0, 0, size, size);
      rctx.fillStyle = '#383838';
      rctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y++) {
        const delta = Math.sin(y * 1.4) * 14 + hash(y * 6.3) * 18;
        ctx.fillStyle = type === 'gold'
          ? `rgba(255, 240, 190, ${0.12 + (delta > 0 ? 0.14 : 0)})`
          : `rgba(240, 180, 140, ${0.1 + (delta > 0 ? 0.12 : 0)})`;
        ctx.fillRect(0, y, size, 1);
        const bs = 114 + Math.floor(hash(y * 8.1) * 32);
        bctx.fillStyle = `rgb(${bs},${bs},${bs})`;
        bctx.fillRect(0, y, size, 1);
      }
      ctx.strokeStyle = 'rgba(20, 12, 6, 0.24)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, size - 4, size - 4);
      break;
    }
    case 'energy': {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.32, '#FF8C5A');
      grad.addColorStop(1, '#DC2626');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      break;
    }
    default: {
      ctx.fillStyle = '#EAEAEA';
      ctx.fillRect(0, 0, size, size);
      break;
    }
  }

  const skipMaps = type === 'screen' || type === 'energy' || type === 'glass';
  const normalStrength =
    type === 'carbon' ? 0.55 :
    type === 'rubber' ? 2.2 :
    type === 'scales' ? 1.8 :
    type === 'leather' ? 1.4 :
    type === 'water' ? 0.9 :
    type === 'chitin' || type === 'ceramic' ? 1.1 :
    1.0;

  const set: ProceduralTextureSet = {
    map: finalizeTexture(c, anisotropy, true, 1, 1),
    bumpMap: skipMaps ? undefined : finalizeTexture(b, anisotropy, false, 1, 1),
    normalMap: skipMaps ? undefined : finalizeTexture(buildNormalMapCanvas(b, normalStrength), anisotropy, false, 1, 1),
    roughnessMap: skipMaps ? undefined : finalizeTexture(r, anisotropy, false, 1, 1),
  };
  cache.set(key, set);
  return set;
}

export function rescueStencil(anisotropy: number) {
  const old = cache.get('stencil07');
  if (old) return old.map;
  const [canvas, ctx] = makeCanvas(384,256);
  ctx.font = '900 300px Arial, sans-serif';
  ctx.fillStyle = '#fff3d9';
  ctx.textAlign = 'center';
  ctx.fillText('07',192,236,368);
  ctx.clearRect(96,0,9,256);
  ctx.clearRect(258,0,8,91);
  for (let i=0;i<1500;i++) ctx.clearRect(hash(3*i)*384,hash(3*i+1)*256,1+hash(3*i+2)**6*9,1.8);
  const map = finalizeTexture(canvas, anisotropy, true);
  cache.set('stencil07', { map });
  return map;
}
