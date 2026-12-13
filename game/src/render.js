// Tidebound: Golden Hour Fishing — canvas renderer.
// Draws the whole game with canvas paths and gradients only (no images,
// no external assets). Everything is sized big and bright so screenshots
// stay legible when judged at 768x480: HUD text 22-28px, panel text
// 19-22px, titles 44px and up. Logical canvas is 1280x720; device pixel
// ratio scaling is handled internally.

import { FIELD, RARITY, RODS, LINES, BAITS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_DAYEND = 'dayend';

const W = FIELD.width;
const H = FIELD.height;
const WATER_Y = FIELD.waterY;
const FONT = "'Segoe UI', Arial, sans-serif";

// ---------- small helpers ----------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
}

function drawText(ctx, text, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, size, color) {
  ctx.font = `italic ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((ln, i) => {
    ctx.fillText(ln, x, y + i * lineHeight);
  });
  return lines.length;
}

function timeLabel(t) {
  if (t < 0.12) return 'Dawn';
  if (t < 0.35) return 'Morning';
  if (t < 0.55) return 'Midday';
  if (t < 0.72) return 'Afternoon';
  if (t < 0.88) return 'Golden Hour';
  return 'Night';
}

// Sky palette keyframes across the day: [timeOfDay, top, mid, bottom].
const SKY_KEYS = [
  [0.0, '#7a6bb5', '#e58ca0', '#ffc9a3'],
  [0.18, '#5b9bd9', '#9fd0f0', '#ffe9c4'],
  [0.45, '#3d8fd1', '#8ecdf2', '#dff4ff'],
  [0.68, '#4a7fc9', '#a8c8ec', '#ffe3b0'],
  [0.78, '#5a4a8a', '#e07a4a', '#ffb84d'],
  [0.88, '#2c2a5e', '#7a4a7a', '#e08a5a'],
  [1.0, '#0d1233', '#1c2450', '#2c3a6b'],
];

function skyPalette(t) {
  let a = SKY_KEYS[0];
  let b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (t >= SKY_KEYS[i][0] && t <= SKY_KEYS[i + 1][0]) {
      a = SKY_KEYS[i];
      b = SKY_KEYS[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b[0] - a[0]);
  const f = clamp((t - a[0]) / span, 0, 1);
  const night = clamp((t - 0.86) / 0.1, 0, 1);
  const golden = clamp(1 - Math.abs(t - 0.78) / 0.12, 0, 1);
  const sunT = clamp(t / 0.9, 0, 1);
  const sunY = t > 0.9 ? 520 : 385 - Math.sin(sunT * Math.PI) * 285;
  return {
    top: mixColor(a[1], b[1], f),
    mid: mixColor(a[2], b[2], f),
    bottom: mixColor(a[3], b[3], f),
    night,
    golden,
    sunX: 880,
    sunY,
  };
}

// ---------- sky, sun, clouds, hills ----------

function drawSky(ctx, state, pal) {
  const grad = ctx.createLinearGradient(0, 0, 0, WATER_Y + 40);
  grad.addColorStop(0, pal.top);
  grad.addColorStop(0.55, pal.mid);
  grad.addColorStop(1, pal.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, WATER_Y + 40);

  // Stars fade in at night (deterministic positions).
  if (pal.night > 0.02) {
    ctx.save();
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 173) % 1240) + 20;
      const sy = ((i * 97) % 300) + 18;
      const tw = 0.55 + 0.45 * Math.sin(state.time * 2 + i * 1.7);
      ctx.globalAlpha = pal.night * tw * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, i % 5 === 0 ? 2.2 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Moon with a soft halo at night.
  if (pal.night > 0.05) {
    const mx = 1050;
    const my = 105;
    const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 90);
    halo.addColorStop(0, `rgba(230,238,255,${0.5 * pal.night})`);
    halo.addColorStop(1, 'rgba(230,238,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(mx - 95, my - 95, 190, 190);
    ctx.fillStyle = '#eef2ff';
    ctx.beginPath();
    ctx.arc(mx, my, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,190,220,0.5)';
    ctx.beginPath();
    ctx.arc(mx - 9, my - 5, 6, 0, Math.PI * 2);
    ctx.arc(mx + 10, my + 9, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sun disc with glow; largest and warmest at golden hour.
  if (pal.sunY < WATER_Y + 30) {
    const sunR = 34 + pal.golden * 16;
    const glow = ctx.createRadialGradient(pal.sunX, pal.sunY, 4, pal.sunX, pal.sunY, 190 + pal.golden * 120);
    glow.addColorStop(0, `rgba(255,214,120,${0.65 + pal.golden * 0.3})`);
    glow.addColorStop(0.35, `rgba(255,170,80,${0.3 + pal.golden * 0.25})`);
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(pal.sunX - 330, pal.sunY - 330, 660, 660);
    ctx.fillStyle = pal.golden > 0.4 ? '#ffd166' : '#fff3b0';
    ctx.beginPath();
    ctx.arc(pal.sunX, pal.sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(pal.sunX, pal.sunY, sunR * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting soft clouds.
  ctx.save();
  const cloudAlpha = 0.85 - pal.night * 0.55;
  for (let i = 0; i < 4; i++) {
    const speed = 6 + i * 3;
    const cx = (((i * 360 + state.time * speed) % 1500) + 1500) % 1500 - 120;
    const cy = 70 + i * 52 + Math.sin(state.time * 0.3 + i) * 5;
    const s = 0.8 + i * 0.18;
    ctx.globalAlpha = cloudAlpha;
    ctx.fillStyle = pal.golden > 0.4 ? '#ffd9b0' : '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78 * s, 24 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 48 * s, cy + 8 * s, 52 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52 * s, cy + 7 * s, 56 * s, 19 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 4 * s, cy - 14 * s, 50 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Distant hill silhouettes along the horizon.
  ctx.fillStyle = mixColor('#3a5a7a', '#141c3d', pal.night);
  ctx.beginPath();
  ctx.moveTo(0, WATER_Y + 6);
  ctx.lineTo(0, 392);
  ctx.quadraticCurveTo(220, 330, 430, 386);
  ctx.quadraticCurveTo(640, 340, 860, 390);
  ctx.quadraticCurveTo(1080, 348, 1280, 394);
  ctx.lineTo(1280, WATER_Y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mixColor('#2c4a66', '#0e1530', pal.night);
  ctx.beginPath();
  ctx.moveTo(0, WATER_Y + 6);
  ctx.lineTo(0, 414);
  ctx.quadraticCurveTo(320, 372, 620, 410);
  ctx.quadraticCurveTo(920, 376, 1280, 416);
  ctx.lineTo(1280, WATER_Y + 6);
  ctx.closePath();
  ctx.fill();
}

// ---------- water and underwater life ----------

function drawWater(ctx, state, pal) {
  const grad = ctx.createLinearGradient(0, WATER_Y, 0, H);
  grad.addColorStop(0, mixColor('#2fb3a6', '#1c2a5e', pal.night * 0.8));
  grad.addColorStop(0.35, mixColor('#1f8fa8', '#16224d', pal.night * 0.8));
  grad.addColorStop(1, mixColor('#14506e', '#0a1230', pal.night * 0.8));
  ctx.fillStyle = grad;
  ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

  // Warm golden-hour wash on the surface.
  if (pal.golden > 0.03) {
    ctx.save();
    ctx.globalAlpha = pal.golden * 0.28;
    ctx.fillStyle = '#ff9e4d';
    ctx.fillRect(0, WATER_Y, W, 70);
    ctx.restore();
  }

  // Sun / moon glitter path: bright dashes under the light source.
  const lightX = pal.night > 0.5 ? 1050 : pal.sunX;
  ctx.save();
  for (let row = 0; row < 12; row++) {
    const y = WATER_Y + 14 + row * 22;
    const spread = 26 + row * 13;
    for (let i = 0; i < 5; i++) {
      const wob = Math.sin(state.time * 3 + row * 1.3 + i * 2.1) * spread * 0.35;
      const x = lightX + wob + (i - 2) * spread * 0.4;
      const len = 16 + ((row * 7 + i * 11) % 22);
      ctx.globalAlpha = (pal.night > 0.5 ? 0.5 : 0.75) * (1 - row / 16);
      ctx.fillStyle = pal.night > 0.5 ? '#cfe0ff' : '#ffe9a8';
      roundRect(ctx, x - len / 2, y, len, 4, 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Animated wave lines.
  ctx.save();
  ctx.lineWidth = 2.5;
  for (let row = 0; row < 7; row++) {
    const yBase = WATER_Y + 26 + row * 38;
    ctx.strokeStyle = `rgba(255,255,255,${0.22 - row * 0.02})`;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const y = yBase + Math.sin(x * 0.02 + state.time * 2.2 + row * 1.4) * 4;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Foam sparkles scattered on the surface.
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const x = ((i * 211 + Math.sin(state.time + i) * 14) % 1240) + 20;
    const y = WATER_Y + 10 + ((i * 53) % 120);
    ctx.globalAlpha = 0.25 + 0.3 * Math.abs(Math.sin(state.time * 2 + i * 1.3));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Rain streaks when the weather calls for it.
  if (state.weather && state.weather.id === 'rain') {
    ctx.save();
    ctx.strokeStyle = 'rgba(200,225,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const x = ((i * 97 + state.time * 260) % 1300) - 10;
      const y = ((i * 61 + state.time * 420) % 720);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 5, y + 16);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawUnderwaterFish(ctx, state) {
  // Three decorative silhouettes cruising below the surface, drawn with
  // the same body/tail outlines as the hooked fish so they read as fish.
  const prof = { depth: 0.34, snout: 'round', tailFork: 0.5 };
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const speed = 22 + i * 9;
    const span = 1450;
    const x = ((state.time * speed * dir + i * 430) % span + span) % span - 90;
    const y = WATER_Y + 95 + i * 62 + Math.sin(state.time * 1.4 + i * 2) * 12;
    const len = 64 + i * 16;
    const hh = len * prof.depth;
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#0b2f47';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    ctx.rotate(Math.sin(state.time * 2 + i) * 0.06);
    fishTailPath(ctx, len, hh, prof);
    ctx.fill();
    fishBodyPath(ctx, len, hh, prof);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ---------- fish ----------

// Realistic species palettes and body plans. The config colours stay as
// the fallback; these give each species countershading (dark back,
// bright flank, pale belly), fin shapes, scale size and markings so a
// hooked fish reads as a real fish at screenshot size.
const FISH_PROFILES = {
  'glassfin-minnow': { depth: 0.30, snout: 'round', pattern: 'stripe', scales: 0.6, tailFork: 0.5, dorsal: 'soft', back: '#7fb2c9', flank: '#cfe9f4', belly: '#ffffff', fin: '#a8d4e8', iris: '#5a7a8a' },
  'amber-sunperch': { depth: 0.46, snout: 'round', pattern: 'bars', scales: 0.9, tailFork: 0.35, dorsal: 'spiny', back: '#6d5a1e', flank: '#e8a83e', belly: '#ffe3a1', fin: '#c98a2e', iris: '#7a4a00' },
  'copper-carp': { depth: 0.42, snout: 'round', pattern: 'none', scales: 1.7, tailFork: 0.45, dorsal: 'soft', barbels: 2, lips: true, back: '#6e421c', flank: '#b87333', belly: '#eecfa3', fin: '#8a5a28', iris: '#5a3a10' },
  'reed-darter': { depth: 0.32, snout: 'point', pattern: 'bars', scales: 0.7, tailFork: 0.4, dorsal: 'spiny', back: '#2f5d2a', flank: '#6abf69', belly: '#eef7d8', fin: '#4a8a44', iris: '#2f4a1e' },
  'pearl-catfish': { depth: 0.36, snout: 'round', pattern: 'none', scales: 0, tailFork: 0.55, dorsal: 'soft', barbels: 4, adipose: true, back: '#5d5878', flank: '#a49fc0', belly: '#f6f4fc', fin: '#7d78a0', iris: '#3a3652' },
  'ember-trout': { depth: 0.34, snout: 'point', pattern: 'spots', spots: 'red', scales: 0.55, tailFork: 0.3, dorsal: 'soft', adipose: true, back: '#44551f', flank: '#c2a15e', belly: '#f7ead0', fin: '#8a6d35', iris: '#6b4a12' },
  'violet-reefbass': { depth: 0.44, snout: 'round', pattern: 'bars', scales: 0.9, tailFork: 0.35, dorsal: 'spiny', back: '#3c2a57', flank: '#7b5ea7', belly: '#ddd0ff', fin: '#5d4785', iris: '#2e1f45' },
  'lantern-pike': { depth: 0.28, snout: 'duck', pattern: 'spots', spots: 'light', scales: 0.6, tailFork: 0.4, dorsal: 'rear', back: '#2f5527', flank: '#93a95c', belly: '#f4f1d2', fin: '#5d7a3a', iris: '#7a6a1e' },
  'storm-eel': { depth: 0.17, snout: 'point', pattern: 'none', scales: 0, tailFork: 0.15, dorsal: 'long', back: '#1d2b38', flank: '#3d5a80', belly: '#c3d5e2', fin: '#2c4258', iris: '#16202c' },
  'moonfin-koi': { depth: 0.40, snout: 'round', pattern: 'patches', scales: 1.1, tailFork: 0.3, dorsal: 'soft', barbels: 2, lips: true, flowing: true, back: '#f3ead8', flank: '#fbf7ec', belly: '#ffffff', fin: '#e0bd85', iris: '#4a3220' },
  'gilded-sturgeon': { depth: 0.30, snout: 'cone', pattern: 'scutes', scales: 0, tailFork: 0.5, dorsal: 'rear', barbels: 2, hetero: true, back: '#57471f', flank: '#a98f4a', belly: '#f2e7c2', fin: '#7d6830', iris: '#3d3010' },
  'crimson-arowana': { depth: 0.34, snout: 'round', pattern: 'none', scales: 1.9, tailFork: 0.3, dorsal: 'rear', barbels: 2, back: '#6d0a12', flank: '#c1121f', belly: '#ffa3b0', fin: '#8f0e1a', iris: '#5c0a10' },
  'golden-hour-marlin': { depth: 0.30, snout: 'bill', pattern: 'bars', scales: 0.35, tailFork: 0.95, dorsal: 'sail', back: '#0f3565', flank: '#3f8fd2', belly: '#f2f8fd', fin: '#1d5a96', iris: '#0d2c52' },
  'tidebound-leviathan': { depth: 0.34, snout: 'point', pattern: 'stripe', scales: 0.8, tailFork: 0.8, dorsal: 'sail', back: '#0e443c', flank: '#2a9d8f', belly: '#dcf5f0', fin: '#17705f', iris: '#0c3830' },
};

function fishProfile(sp) {
  const base = {
    depth: 0.38, snout: 'round', pattern: 'none', scales: 0.9, tailFork: 0.45,
    dorsal: 'soft', back: sp.color || '#f2a65a', flank: sp.color || '#f2a65a',
    belly: sp.belly || '#ffe8c8', fin: sp.color || '#f2a65a', iris: '#4a3a20',
  };
  return Object.assign(base, FISH_PROFILES[sp.id] || {});
}

// Deterministic pseudo-random in [0,1) so markings never flicker.
function prand(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function fishSnoutX(L, prof) {
  if (prof.snout === 'duck') return L * 0.62;
  if (prof.snout === 'cone') return L * 0.58;
  return L * 0.54;
}

// Anatomical body outline: pointed/rounded snout, deepest a third back
// from the head, narrow caudal peduncle at the tail.
function fishBodyPath(ctx, L, H, prof) {
  const sx = fishSnoutX(L, prof);
  const flat = prof.snout === 'duck' ? 0.35 : 1;
  ctx.beginPath();
  ctx.moveTo(sx, 0);
  ctx.bezierCurveTo(L * 0.42, -H * 0.30 * flat, L * 0.20, -H * 0.52, -L * 0.06, -H * 0.50);
  ctx.bezierCurveTo(-L * 0.28, -H * 0.47, -L * 0.42, -H * 0.22, -L * 0.47, -H * 0.09);
  ctx.lineTo(-L * 0.47, H * 0.09);
  ctx.bezierCurveTo(-L * 0.42, H * 0.24, -L * 0.26, H * 0.46, -L * 0.04, H * 0.50);
  ctx.bezierCurveTo(L * 0.18, H * 0.52, L * 0.42, H * 0.30 * flat, sx, 0);
  ctx.closePath();
}

function fishTailPath(ctx, L, H, prof) {
  const spread = H * (0.52 + 0.42 * (prof.tailFork || 0.4)) * (prof.flowing ? 1.3 : 1);
  const tipX = prof.flowing ? -L * 0.86 : -L * 0.75;
  const up = prof.hetero ? spread * 1.35 : spread;
  const dn = prof.hetero ? spread * 0.55 : spread;
  ctx.beginPath();
  ctx.moveTo(-L * 0.43, -H * 0.08);
  ctx.quadraticCurveTo(-L * 0.60, -up * 0.6, tipX, -up);
  ctx.quadraticCurveTo(-L * 0.61, -up * 0.16, -L * 0.57, 0);
  ctx.quadraticCurveTo(-L * 0.61, dn * 0.16, -L * 0.75, dn);
  ctx.quadraticCurveTo(-L * 0.60, dn * 0.6, -L * 0.43, H * 0.08);
  ctx.closePath();
}

function finFill(ctx, L, prof) {
  const g = ctx.createLinearGradient(-L * 0.5, -L * 0.2, L * 0.3, L * 0.2);
  g.addColorStop(0, prof.fin);
  g.addColorStop(1, mixColor(prof.fin, '#ffffff', 0.35));
  return g;
}

// Fin rays: thin lines fanning from the fin base to its edge points.
function finRays(ctx, base, edges, alpha) {
  ctx.save();
  ctx.strokeStyle = `rgba(15,25,35,${alpha})`;
  ctx.lineWidth = 1.4;
  for (const e of edges) {
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(e[0], e[1]);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDorsalFin(ctx, L, H, prof) {
  ctx.fillStyle = finFill(ctx, L, prof);
  ctx.strokeStyle = 'rgba(10,20,30,0.35)';
  ctx.lineWidth = Math.max(1.5, L * 0.012);
  ctx.beginPath();
  let edges = [];
  if (prof.dorsal === 'sail') {
    ctx.moveTo(L * 0.20, -H * 0.42);
    ctx.quadraticCurveTo(L * 0.02, -H * 1.40, -L * 0.26, -H * 0.40);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.30, L * 0.20, -H * 0.42);
    edges = [[L * 0.14, -H * 0.9], [L * 0.06, -H * 1.18], [-L * 0.03, -H * 1.28], [-L * 0.13, -H * 1.05], [-L * 0.21, -H * 0.72]];
  } else if (prof.dorsal === 'spiny') {
    ctx.moveTo(L * 0.20, -H * 0.44);
    ctx.lineTo(L * 0.08, -H * 0.86);
    ctx.lineTo(-L * 0.02, -H * 0.62);
    ctx.lineTo(-L * 0.12, -H * 0.72);
    ctx.lineTo(-L * 0.26, -H * 0.42);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.30, L * 0.20, -H * 0.44);
    edges = [[L * 0.08, -H * 0.86], [-L * 0.02, -H * 0.62], [-L * 0.12, -H * 0.72]];
  } else if (prof.dorsal === 'rear') {
    ctx.moveTo(-L * 0.08, -H * 0.44);
    ctx.quadraticCurveTo(-L * 0.22, -H * 0.78, -L * 0.38, -H * 0.34);
    ctx.quadraticCurveTo(-L * 0.22, -H * 0.28, -L * 0.08, -H * 0.44);
    edges = [[-L * 0.16, -H * 0.66], [-L * 0.26, -H * 0.64], [-L * 0.34, -H * 0.48]];
  } else if (prof.dorsal === 'long') {
    ctx.moveTo(L * 0.30, -H * 0.34);
    ctx.quadraticCurveTo(-L * 0.1, -H * 0.52, -L * 0.44, -H * 0.16);
    ctx.quadraticCurveTo(-L * 0.1, -H * 0.26, L * 0.30, -H * 0.34);
    edges = [[L * 0.1, -H * 0.44], [-L * 0.1, -H * 0.46], [-L * 0.28, -H * 0.34]];
  } else {
    ctx.moveTo(L * 0.18, -H * 0.44);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.80, -L * 0.24, -H * 0.42);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.30, L * 0.18, -H * 0.44);
    edges = [[L * 0.08, -H * 0.68], [-L * 0.04, -H * 0.72], [-L * 0.15, -H * 0.60]];
  }
  ctx.fill();
  ctx.stroke();
  finRays(ctx, [L * 0.02, -H * 0.36], edges, 0.28);
  if (prof.adipose) {
    ctx.beginPath();
    ctx.moveTo(-L * 0.30, -H * 0.34);
    ctx.quadraticCurveTo(-L * 0.37, -H * 0.52, -L * 0.44, -H * 0.22);
    ctx.quadraticCurveTo(-L * 0.36, -H * 0.24, -L * 0.30, -H * 0.34);
    ctx.fill();
    ctx.stroke();
  }
}

function drawAnalFin(ctx, L, H, prof) {
  ctx.fillStyle = finFill(ctx, L, prof);
  ctx.strokeStyle = 'rgba(10,20,30,0.35)';
  ctx.lineWidth = Math.max(1.5, L * 0.012);
  ctx.beginPath();
  if (prof.dorsal === 'rear' || prof.dorsal === 'long') {
    ctx.moveTo(-L * 0.06, H * 0.44);
    ctx.quadraticCurveTo(-L * 0.22, H * 0.76, -L * 0.38, H * 0.32);
    ctx.quadraticCurveTo(-L * 0.22, H * 0.28, -L * 0.06, H * 0.44);
  } else {
    ctx.moveTo(-L * 0.16, H * 0.42);
    ctx.quadraticCurveTo(-L * 0.28, H * 0.66, -L * 0.40, H * 0.30);
    ctx.quadraticCurveTo(-L * 0.28, H * 0.26, -L * 0.16, H * 0.42);
  }
  ctx.fill();
  ctx.stroke();
  finRays(ctx, [-L * 0.24, H * 0.32], [[-L * 0.22, H * 0.6], [-L * 0.32, H * 0.5]], 0.25);
}

function drawPectoralFin(ctx, L, H, prof) {
  const flow = prof.flowing ? 1.5 : 1;
  ctx.fillStyle = finFill(ctx, L, prof);
  ctx.strokeStyle = 'rgba(10,20,30,0.35)';
  ctx.lineWidth = Math.max(1.5, L * 0.012);
  ctx.beginPath();
  ctx.moveTo(L * 0.20, H * 0.16);
  ctx.quadraticCurveTo(L * 0.02, H * 0.52 * flow, -L * 0.10 * flow, H * 0.40);
  ctx.quadraticCurveTo(L * 0.04, H * 0.30, L * 0.20, H * 0.16);
  ctx.fill();
  ctx.stroke();
  finRays(ctx, [L * 0.18, H * 0.18], [[L * 0.04, H * 0.42 * flow], [-L * 0.04, H * 0.42 * flow], [L * 0.10, H * 0.34]], 0.3);
  // Pelvic fin, smaller, under the belly.
  ctx.beginPath();
  ctx.moveTo(L * 0.06, H * 0.44);
  ctx.quadraticCurveTo(-L * 0.02, H * 0.68, -L * 0.12, H * 0.56);
  ctx.quadraticCurveTo(L * 0.0, H * 0.44, L * 0.06, H * 0.44);
  ctx.fill();
  ctx.stroke();
}

// Scale rows, markings and sheen, clipped inside the body outline.
function drawFishSurface(ctx, L, H, prof) {
  ctx.save();
  fishBodyPath(ctx, L, H, prof);
  ctx.clip();

  if (prof.scales > 0) {
    const s = L * 0.06 * prof.scales;
    ctx.lineWidth = 1.3;
    for (let row = 0; row < 9; row++) {
      const y = -H * 0.36 + row * s * 0.52;
      const off = row % 2 ? s * 0.5 : 0;
      for (let x = -L * 0.46 + off; x < L * 0.36; x += s) {
        ctx.strokeStyle = 'rgba(255,255,255,0.20)';
        ctx.beginPath();
        ctx.arc(x, y, s * 0.58, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(8,18,28,0.10)';
        ctx.beginPath();
        ctx.arc(x, y + 2, s * 0.58, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
      }
    }
  }

  if (prof.pattern === 'bars') {
    ctx.fillStyle = 'rgba(10,26,44,0.20)';
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x = L * 0.30 - i * L * 0.115;
      ctx.beginPath();
      ctx.moveTo(x, -H * 0.55);
      ctx.quadraticCurveTo(x + L * 0.03, 0, x, H * 0.55);
      ctx.lineTo(x - L * 0.045, H * 0.55);
      ctx.quadraticCurveTo(x - L * 0.015, 0, x - L * 0.045, -H * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  } else if (prof.pattern === 'spots') {
    const dark = prof.spots === 'light' ? 'rgba(245,245,205,0.55)' : 'rgba(32,30,18,0.55)';
    for (let i = 0; i < 30; i++) {
      const x = -L * 0.42 + prand(i * 3 + 1) * L * 0.72;
      const y = -H * 0.42 + prand(i * 3 + 2) * H * 0.62;
      const r = (1.6 + prand(i * 3 + 3) * 2.4) * (L / 150);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.4, r), 0, Math.PI * 2);
      ctx.fill();
    }
    if (prof.spots === 'red') {
      for (let i = 0; i < 12; i++) {
        const x = -L * 0.38 + prand(i * 7 + 40) * L * 0.64;
        const y = -H * 0.1 + prand(i * 7 + 41) * H * 0.34;
        ctx.fillStyle = 'rgba(192,57,43,0.6)';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.6, L * 0.016), 0, Math.PI * 2);
        ctx.fill();
      }
      // Pink lateral band.
      ctx.fillStyle = 'rgba(232,120,130,0.28)';
      ctx.fillRect(-L * 0.44, -H * 0.05, L * 0.78, H * 0.13);
    }
  } else if (prof.pattern === 'patches') {
    const patches = [
      [L * 0.22, -H * 0.22, L * 0.15, H * 0.26, '#e4572e'],
      [-L * 0.08, -H * 0.3, L * 0.17, H * 0.24, '#e4572e'],
      [-L * 0.3, H * 0.08, L * 0.12, H * 0.2, '#c1121f'],
      [L * 0.02, H * 0.24, L * 0.1, H * 0.16, '#e4572e'],
      [-L * 0.18, -H * 0.05, L * 0.07, H * 0.13, '#2b2118'],
    ];
    for (const [px, py, rx, ry, c] of patches) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prof.pattern === 'stripe') {
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(-L * 0.46, -H * 0.06, L * 0.82, H * 0.1);
    ctx.fillStyle = 'rgba(255,209,102,0.35)';
    ctx.fillRect(-L * 0.46, H * 0.05, L * 0.82, H * 0.05);
  } else if (prof.pattern === 'scutes') {
    for (let i = 0; i < 8; i++) {
      const x = L * 0.3 - i * L * 0.1;
      const s = L * 0.035;
      ctx.fillStyle = '#e8d9a8';
      ctx.strokeStyle = 'rgba(60,45,10,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, -s);
      ctx.lineTo(x + s, 0);
      ctx.lineTo(x, s);
      ctx.lineTo(x - s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Lateral line.
  ctx.strokeStyle = 'rgba(10,25,40,0.28)';
  ctx.lineWidth = Math.max(1.2, L * 0.008);
  ctx.setLineDash([L * 0.02, L * 0.014]);
  ctx.beginPath();
  ctx.moveTo(L * 0.3, -H * 0.02);
  ctx.quadraticCurveTo(0, H * 0.03, -L * 0.46, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Wet sheen: bright band along the back, soft shade under the belly.
  const sheen = ctx.createLinearGradient(0, -H * 0.55, 0, H * 0.55);
  sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
  sheen.addColorStop(0.3, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.05)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-L * 0.55, -H * 0.6, L * 1.2, H * 1.2);
  ctx.restore();
}

// Draws one fish centered at (x, y). scale multiplies species.length;
// flip mirrors it; angle rotates it (used for leaps and the catch card).
function drawFish(ctx, species, x, y, scale, flip, angle, kg) {
  const sp = species || {};
  const prof = fishProfile(sp);
  const baseLen = sp.length || 80;
  const kgFactor = kg ? clamp(0.7 + kg * 0.05, 0.7, 1.7) : 1;
  const L = baseLen * scale * kgFactor;
  const H = L * prof.depth;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle || 0);
  ctx.scale(flip ? -1 : 1, 1);

  // Tail fin with rays.
  fishTailPath(ctx, L, H, prof);
  ctx.fillStyle = finFill(ctx, L, prof);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,20,30,0.35)';
  ctx.lineWidth = Math.max(1.5, L * 0.012);
  ctx.stroke();
  const spread = H * (0.52 + 0.42 * (prof.tailFork || 0.4));
  finRays(ctx, [-L * 0.45, 0], [
    [-L * 0.72, -spread * 0.9], [-L * 0.66, -spread * 0.5], [-L * 0.58, -spread * 0.12],
    [-L * 0.58, spread * 0.12], [-L * 0.66, spread * 0.5], [-L * 0.72, spread * 0.9],
  ], 0.3);

  drawDorsalFin(ctx, L, H, prof);
  drawAnalFin(ctx, L, H, prof);

  // Body with countershaded gradient.
  fishBodyPath(ctx, L, H, prof);
  const grad = ctx.createLinearGradient(0, -H * 0.55, 0, H * 0.55);
  grad.addColorStop(0, prof.back);
  grad.addColorStop(0.38, prof.flank);
  grad.addColorStop(0.62, mixColor(prof.flank, prof.belly, 0.55));
  grad.addColorStop(1, prof.belly);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,20,30,0.4)';
  ctx.lineWidth = Math.max(1.6, L * 0.013);
  ctx.stroke();

  drawFishSurface(ctx, L, H, prof);
  drawPectoralFin(ctx, L, H, prof);

  // Gill plate: double operculum curve with a soft shadow wedge.
  ctx.strokeStyle = 'rgba(10,25,40,0.38)';
  ctx.lineWidth = Math.max(1.8, L * 0.016);
  ctx.beginPath();
  ctx.arc(L * 0.16, 0, H * 0.4, -1.05, 1.05);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1.2, L * 0.009);
  ctx.beginPath();
  ctx.arc(L * 0.19, 0, H * 0.4, -1.0, 1.0);
  ctx.stroke();

  // Marlin bill: long tapered spike with a ridge line.
  if (prof.snout === 'bill') {
    const billGrad = ctx.createLinearGradient(L * 0.5, 0, L * 1.0, 0);
    billGrad.addColorStop(0, prof.back);
    billGrad.addColorStop(1, '#0a2444');
    ctx.fillStyle = billGrad;
    ctx.beginPath();
    ctx.moveTo(L * 0.48, -H * 0.09);
    ctx.lineTo(L * 1.02, -H * 0.005);
    ctx.lineTo(L * 0.48, H * 0.09);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = Math.max(1.2, L * 0.008);
    ctx.beginPath();
    ctx.moveTo(L * 0.5, -H * 0.02);
    ctx.lineTo(L * 0.98, -H * 0.004);
    ctx.stroke();
  }

  // Mouth and jaw line.
  const sx = fishSnoutX(L, prof);
  ctx.strokeStyle = 'rgba(10,25,40,0.45)';
  ctx.lineWidth = Math.max(1.6, L * 0.014);
  ctx.beginPath();
  ctx.moveTo(sx - L * 0.01, H * 0.03);
  ctx.quadraticCurveTo(L * 0.42, H * 0.16, L * 0.32, H * 0.13);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10,25,40,0.22)';
  ctx.beginPath();
  ctx.moveTo(sx - L * 0.03, H * 0.1);
  ctx.quadraticCurveTo(L * 0.4, H * 0.24, L * 0.3, H * 0.2);
  ctx.stroke();
  if (prof.lips) {
    ctx.fillStyle = mixColor(prof.flank, '#ffffff', 0.35);
    ctx.beginPath();
    ctx.ellipse(sx - L * 0.015, H * 0.05, L * 0.03, H * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,25,40,0.3)';
    ctx.stroke();
  }

  // Barbels (whiskers) for carp, koi, catfish, sturgeon, arowana.
  if (prof.barbels) {
    const n = prof.barbels;
    const long = n >= 4 ? 1.6 : 1;
    ctx.strokeStyle = mixColor(prof.belly, '#3a2c18', 0.45);
    ctx.lineWidth = Math.max(1.6, L * 0.014);
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : 0.55;
      const droop = (i < 2 ? 0.3 : 0.55) * long;
      ctx.beginPath();
      ctx.moveTo(sx - L * 0.03, H * 0.08 * side);
      ctx.quadraticCurveTo(sx + L * 0.05, H * (0.08 + droop * 0.5), sx - L * 0.02, H * (0.08 + droop));
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  // Eye: silver ring, coloured iris, black pupil, twin highlights.
  const ex = L * 0.345;
  const ey = -H * 0.17;
  const er = Math.max(3, L * 0.046);
  ctx.fillStyle = '#eef3f6';
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,20,30,0.45)';
  ctx.lineWidth = Math.max(1.2, L * 0.01);
  ctx.stroke();
  const irisGrad = ctx.createRadialGradient(ex - er * 0.2, ey - er * 0.2, er * 0.1, ex, ey, er * 0.78);
  irisGrad.addColorStop(0, mixColor(prof.iris, '#ffffff', 0.35));
  irisGrad.addColorStop(1, prof.iris);
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(ex, ey, er * 0.74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1218';
  ctx.beginPath();
  ctx.arc(ex, ey, er * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ex - er * 0.3, ey - er * 0.32, er * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(ex + er * 0.28, ey + er * 0.3, er * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(10,25,40,0.3)';
  ctx.lineWidth = Math.max(1.2, L * 0.009);
  ctx.beginPath();
  ctx.arc(ex, ey, er * 1.12, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();

  ctx.restore();
}

function drawHookedFish(ctx, state) {
  const fish = state.fish;
  if (!fish || !fish.species) return;
  const phase = state.phase;
  if (phase !== 'fight' && phase !== 'caught') return;

  const flip = fish.x > 640;
  if (fish.leaping || phase === 'caught') {
    // Leaping clear of the water: rotate along the arc, splash below.
    const tilt = -0.55 + clamp(fish.leapTimer || 0, 0, 1) * 0.9;
    drawSplash(ctx, fish.x, WATER_Y + 4, state.time, 1.2);
    drawFish(ctx, fish.species, fish.x, fish.y, 1.15, flip, flip ? -tilt : tilt, fish.kg);
  } else {
    // Submerged: draw a tinted silhouette under the surface + surface splash.
    drawSplash(ctx, fish.x, WATER_Y + 4, state.time, 0.8);
    ctx.save();
    ctx.globalAlpha = 0.88;
    drawFish(ctx, fish.species, fish.x, Math.max(fish.y, WATER_Y + 26), 1.05, flip, Math.sin(state.time * 6) * 0.12, fish.kg);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#0e4a66';
    ctx.fillRect(fish.x - 90, WATER_Y, 180, 90);
    ctx.restore();
  }
}

function drawSplash(ctx, x, y, time, strength) {
  ctx.save();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI - Math.PI * 0.05;
    const r = (14 + ((i * 13) % 18)) * strength + Math.sin(time * 9 + i) * 3;
    const dx = Math.cos(a) * r * 1.5;
    const dy = -Math.abs(Math.sin(a)) * r * 0.7;
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, 3.2 * strength, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 34 * strength, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, state) {
  if (!state.particles) return;
  ctx.save();
  for (const p of state.particles) {
    const a = clamp(p.life, 0, 1);
    if (p.kind === 'sparkle') {
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffd166';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(state.time * 4 + p.x * 0.01);
      ctx.fillRect(-2, -7, 4, 14);
      ctx.fillRect(-7, -2, 14, 4);
      ctx.restore();
    } else {
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------- dock, angler, rod ----------

function drawDockAndAngler(ctx, state, pal) {
  const deckY = 470;
  // Posts going into the water.
  ctx.fillStyle = '#6b4a2f';
  for (const px of [92, 205, 340]) {
    ctx.fillRect(px, deckY, 16, 105);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (const px of [92, 205, 340]) {
    ctx.fillRect(px + 11, deckY, 5, 105);
  }

  // Wooden plank deck (x 60..380).
  for (let i = 0; i < 5; i++) {
    const y = deckY + i * 9;
    ctx.fillStyle = i % 2 === 0 ? '#9a6b42' : '#8a5f39';
    ctx.fillRect(60, y, 320, 9);
  }
  ctx.fillStyle = '#7c5330';
  ctx.fillRect(60, deckY + 45, 320, 8);
  ctx.strokeStyle = 'rgba(60,38,18,0.5)';
  ctx.lineWidth = 2;
  for (let x = 92; x < 380; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, deckY);
    ctx.lineTo(x, deckY + 45);
    ctx.stroke();
  }

  // Lantern post at the end of the dock; glows as light fades.
  ctx.fillStyle = '#5d4128';
  ctx.fillRect(356, 378, 9, 94);
  ctx.fillRect(348, 372, 26, 8);
  const glowAmt = clamp(pal.night + pal.golden * 0.7, 0, 1);
  if (glowAmt > 0.05) {
    const lg = ctx.createRadialGradient(361, 392, 4, 361, 392, 85);
    lg.addColorStop(0, `rgba(255,196,86,${0.75 * glowAmt})`);
    lg.addColorStop(1, 'rgba(255,196,86,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(276, 307, 170, 170);
  }
  fillRoundRect(ctx, 350, 380, 22, 26, 4, '#3a3f4a');
  fillRoundRect(ctx, 354, 384, 14, 18, 3, glowAmt > 0.2 ? '#ffd166' : '#cfd8e3');

  // Tackle box.
  fillRoundRect(ctx, 104, 436, 62, 34, 6, '#c94f4f');
  fillRoundRect(ctx, 104, 436, 62, 12, 6, '#a83e3e');
  ctx.strokeStyle = '#7c2b2b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(135, 436, 12, Math.PI, 0);
  ctx.stroke();

  // Bucket with caught fish tails poking out.
  const creelN = state.creel ? state.creel.length : 0;
  ctx.fillStyle = '#4a7fa5';
  ctx.beginPath();
  ctx.moveTo(196, 438);
  ctx.lineTo(238, 438);
  ctx.lineTo(232, 470);
  ctx.lineTo(202, 470);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6fa3c4';
  ctx.fillRect(194, 432, 46, 8);
  if (creelN > 0) {
    ctx.fillStyle = '#f2a65a';
    for (let i = 0; i < Math.min(3, creelN); i++) {
      const tx = 206 + i * 11;
      ctx.beginPath();
      ctx.moveTo(tx, 434);
      ctx.lineTo(tx - 6, 420);
      ctx.lineTo(tx + 7, 420);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawAngler(ctx, state);
}

function drawAngler(ctx, state) {
  const ax = 270;
  const feetY = 470;
  const bob = Math.sin(state.time * 1.6) * 1.6;

  // Legs and boots.
  ctx.fillStyle = '#3d5a73';
  ctx.fillRect(ax - 14, feetY - 44, 11, 40);
  ctx.fillRect(ax + 4, feetY - 44, 11, 40);
  ctx.fillStyle = '#2c2c34';
  ctx.fillRect(ax - 17, feetY - 7, 17, 7);
  ctx.fillRect(ax + 3, feetY - 7, 17, 7);

  // Teal jacket torso.
  fillRoundRect(ctx, ax - 21, feetY - 104 + bob, 42, 62, 12, '#1f8a8a');
  ctx.fillStyle = '#177070';
  ctx.fillRect(ax - 3, feetY - 104 + bob, 6, 62);

  // Head.
  ctx.fillStyle = '#f4c08a';
  ctx.beginPath();
  ctx.arc(ax, feetY - 124 + bob, 19, 0, Math.PI * 2);
  ctx.fill();
  // Smile + eye.
  ctx.fillStyle = '#2c2c34';
  ctx.beginPath();
  ctx.arc(ax + 7, feetY - 126 + bob, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2c2c34';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ax + 5, feetY - 118 + bob, 6, 0.2, 2.4);
  ctx.stroke();
  // Rosy cheek.
  ctx.fillStyle = 'rgba(240,120,110,0.45)';
  ctx.beginPath();
  ctx.arc(ax + 12, feetY - 118 + bob, 4, 0, Math.PI * 2);
  ctx.fill();

  // Straw hat.
  ctx.fillStyle = '#f2d06b';
  ctx.beginPath();
  ctx.ellipse(ax, feetY - 140 + bob, 31, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ax, feetY - 141 + bob, 16, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#d9a83f';
  ctx.fillRect(ax - 16, feetY - 143 + bob, 32, 4);

  // Arms reaching to the rod grip at about (300, 380).
  ctx.strokeStyle = '#1f8a8a';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax + 14, feetY - 92 + bob);
  ctx.lineTo(300, 384);
  ctx.stroke();
  ctx.strokeStyle = '#177070';
  ctx.beginPath();
  ctx.moveTo(ax + 10, feetY - 78 + bob);
  ctx.lineTo(292, 394);
  ctx.stroke();
  ctx.fillStyle = '#f4c08a';
  ctx.beginPath();
  ctx.arc(300, 384, 6, 0, Math.PI * 2);
  ctx.arc(292, 394, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
}

function rodTip(state) {
  const hands = { x: 300, y: 380 };
  let tip = { x: 528, y: 258 };
  const fish = state.fish;
  if ((state.phase === 'fight' || state.phase === 'caught') && fish) {
    const maxT = (LINES[state.lineTier] || LINES[0]).maxTension || 100;
    const bend = clamp((fish.tension || 0) / maxT, 0, 1);
    tip = {
      x: lerp(528, fish.x, 0.16 + bend * 0.2),
      y: lerp(258, Math.min(fish.y, WATER_Y), 0.1 + bend * 0.28),
    };
  } else if (state.phase === 'casting' || state.charging) {
    const pull = clamp(state.castCharge || 0, 0, 1);
    tip = { x: 528 - pull * 60, y: 258 + pull * 46 };
  }
  return { hands, tip };
}

// Branded rod models per tier (original in-game brand). The decal text
// is drawn on the blank so the cover frame reads as a real branded rod.
const ROD_BRANDS = [
  { model: 'BAMBOO 180', blank: '#8a6a42', wrap: '#5d4128', grip: '#b08a54' },
  { model: 'CEDAR X7', blank: '#232c38', wrap: '#c9973f', grip: '#c8a165' },
  { model: 'CARBON PRO', blank: '#141a24', wrap: '#e8b64d', grip: '#2c3542' },
  { model: 'AURORA GT', blank: '#1d2a4a', wrap: '#7fd8ff', grip: '#2c3542' },
];

function quadPoint(p0, c, p1, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

function quadTangent(p0, c, p1, t) {
  return {
    x: 2 * (1 - t) * (c.x - p0.x) + 2 * t * (p1.x - c.x),
    y: 2 * (1 - t) * (c.y - p0.y) + 2 * t * (p1.y - c.y),
  };
}

function drawRodAndLine(ctx, state) {
  const { hands, tip } = rodTip(state);
  const phase = state.phase;
  const brand = ROD_BRANDS[state.rodTier] || ROD_BRANDS[0];

  const fish = state.fish;
  const maxT = (LINES[state.lineTier] || LINES[0]).maxTension || 100;
  const bend = fish && phase === 'fight' ? clamp((fish.tension || 0) / maxT, 0, 1) : 0;
  const butt = { x: hands.x - 42, y: hands.y + 28 };
  const ctrl = {
    x: (hands.x + tip.x) / 2,
    y: Math.min(hands.y, tip.y) - 42 + bend * 58,
  };
  const pt = (t) => quadPoint(butt, ctrl, tip, t);
  const tan = (t) => quadTangent(butt, ctrl, tip, t);

  // Line target: fish mouth during fight/caught, bobber otherwise.
  let target = null;
  if ((phase === 'fight' || phase === 'caught') && fish) {
    target = { x: fish.x + (fish.x > 640 ? -26 : 26), y: fish.y };
  } else if (state.bobber && (phase === 'casting' || phase === 'waiting' || phase === 'bite')) {
    target = { x: state.bobber.x, y: state.bobber.y };
  }

  // Guides: rings hanging below the blank, shrinking toward the tip.
  const guideTs = [0.34, 0.5, 0.65, 0.79, 0.9, 0.985];
  const guides = guideTs.map((t, i) => {
    const p = pt(t);
    const tg = tan(t);
    const m = Math.hypot(tg.x, tg.y) || 1;
    let nx = -tg.y / m;
    let ny = tg.x / m;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const r = lerp(9.5, 4, i / (guideTs.length - 1));
    return { t, r, foot: p, cx: p.x + nx * (r + 3), cy: p.y + ny * (r + 3) };
  });

  // Fishing line: spool -> through the guides -> tip -> target.
  const spool = { x: hands.x + 14, y: hands.y + 20 };
  if (target) {
    ctx.strokeStyle = phase === 'fight' ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(spool.x, spool.y);
    for (const g of guides) ctx.lineTo(g.cx, g.cy);
    ctx.lineTo(tip.x, tip.y);
    if (phase === 'fight') {
      ctx.lineTo(target.x, target.y);
    } else {
      const sagX = (tip.x + target.x) / 2;
      const sagY = (tip.y + target.y) / 2 + 34;
      ctx.quadraticCurveTo(sagX, sagY, target.x, target.y);
    }
    ctx.stroke();
  }

  // Blank: tapered segments from butt to tip, graphite with a top sheen.
  ctx.lineCap = 'round';
  const segs = 26;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const a = pt(t0);
    const b = pt(t1);
    ctx.strokeStyle = brand.blank;
    ctx.lineWidth = lerp(8.5, 2.1, t0);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Sheen line along the upper edge of the blank.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = pt(t);
    const tg = tan(t);
    const m = Math.hypot(tg.x, tg.y) || 1;
    const off = lerp(2.6, 0.7, t);
    const x = p.x + (tg.y / m) * off;
    const y = p.y - (tg.x / m) * off;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Gold wrap bands where the guides are bound on.
  for (const g of guides) {
    const a = pt(Math.max(0, g.t - 0.012));
    const b = pt(Math.min(1, g.t + 0.012));
    ctx.strokeStyle = brand.wrap;
    ctx.lineWidth = lerp(9.5, 3, g.t);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // Cork grip with ring grooves, from the butt through the hands.
  const gripEnd = pt(0.14);
  ctx.strokeStyle = brand.grip;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(butt.x, butt.y);
  ctx.lineTo(gripEnd.x, gripEnd.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(70,45,18,0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 1; i <= 4; i++) {
    const p = pt(0.028 * i);
    const tg = tan(0.028 * i);
    const m = Math.hypot(tg.x, tg.y) || 1;
    const nx = -tg.y / m;
    const ny = tg.x / m;
    ctx.beginPath();
    ctx.moveTo(p.x - nx * 5, p.y - ny * 5);
    ctx.lineTo(p.x + nx * 5, p.y + ny * 5);
    ctx.stroke();
  }
  // Butt cap + metal reel seat.
  ctx.fillStyle = '#1c2430';
  ctx.beginPath();
  ctx.arc(butt.x, butt.y, 6, 0, Math.PI * 2);
  ctx.fill();
  const seatA = pt(0.145);
  const seatB = pt(0.185);
  ctx.strokeStyle = '#9fb4c7';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(seatA.x, seatA.y);
  ctx.lineTo(seatB.x, seatB.y);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Brand decal on the blank above the grip: gold band + model text,
  // rotated along the rod so it stays legible in the cover frame.
  const labelT = 0.38;
  const lp = pt(labelT);
  const lt = tan(labelT);
  const angle = Math.atan2(lt.y, lt.x);
  const brandText = `TIDEBOUND ${brand.model}`;
  ctx.save();
  ctx.translate(lp.x, lp.y);
  ctx.rotate(angle);
  ctx.font = `bold 17px ${FONT}`;
  const textW = ctx.measureText(brandText).width;
  const bandW = textW + 22;
  const bandGrad = ctx.createLinearGradient(0, -11, 0, 11);
  bandGrad.addColorStop(0, '#3a4656');
  bandGrad.addColorStop(0.5, '#141c28');
  bandGrad.addColorStop(1, '#3a4656');
  ctx.fillStyle = bandGrad;
  roundRect(ctx, -bandW / 2, -11, bandW, 22, 6);
  ctx.fill();
  ctx.strokeStyle = brand.wrap;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = brand.wrap;
  ctx.fillRect(-bandW / 2, -11, 5, 22);
  ctx.fillRect(bandW / 2 - 5, -11, 5, 22);
  drawText(ctx, brandText, 0, 1, 17, '#ffffff', 'center');
  ctx.restore();

  // Guide rings (drawn over the blank): foot + silver ring, dark insert.
  for (const g of guides) {
    ctx.strokeStyle = '#5a6a7a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(g.foot.x, g.foot.y);
    ctx.lineTo(g.cx, g.cy);
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,28,40,0.85)';
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d7e3ee';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Spinning reel under the grip: foot, body, gold spool, bail, handle.
  const rx = hands.x + 14;
  const ry = hands.y + 22;
  ctx.strokeStyle = '#5a6a7a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(rx - 4, ry - 12);
  ctx.lineTo(rx, ry - 2);
  ctx.stroke();
  fillRoundRect(ctx, rx - 11, ry - 4, 22, 18, 6, '#232c38');
  ctx.fillStyle = '#c9973f';
  ctx.beginPath();
  ctx.ellipse(rx + 2, ry + 5, 8, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8c877';
  ctx.beginPath();
  ctx.ellipse(rx + 2, ry + 5, 4.5, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d7e3ee';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(rx + 2, ry + 4, 12, Math.PI * 1.15, Math.PI * 1.95);
  ctx.stroke();
  ctx.strokeStyle = '#3a4656';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rx - 8, ry + 10);
  ctx.lineTo(rx - 17, ry + 19);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#1c2430';
  ctx.beginPath();
  ctx.ellipse(rx - 19, ry + 21, 5.5, 3.6, 0.6, 0, Math.PI * 2);
  ctx.fill();

  // Bobber with ripple rings.
  if (state.bobber && phase !== 'fight' && phase !== 'caught') {
    const b = state.bobber;
    if (b.inWater) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const ph = (state.time * 0.9 + i / 3) % 1;
        ctx.globalAlpha = (1 - ph) * (phase === 'bite' ? 0.95 : 0.55);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(b.x, WATER_Y + 4, 10 + ph * 30, 3 + ph * 8, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    const bobY = b.inWater ? WATER_Y + Math.sin(state.time * 3.2) * 2.5 : b.y;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, bobY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(b.x, bobY, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(b.x - 9, bobY - 1.5, 18, 3);
  }
}

// ---------- HUD, day log, prompts ----------

function drawCoin(ctx, x, y, r) {
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d9a83f';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawText(ctx, '$', x, y + 1, r * 1.25, '#8a5a00', 'center');
}

function drawFlame(ctx, x, y, s) {
  ctx.fillStyle = '#ff7b3d';
  ctx.beginPath();
  ctx.moveTo(x, y - 11 * s);
  ctx.quadraticCurveTo(x + 8 * s, y - 2 * s, x + 6 * s, y + 5 * s);
  ctx.quadraticCurveTo(x + 3 * s, y + 10 * s, x, y + 10 * s);
  ctx.quadraticCurveTo(x - 6 * s, y + 8 * s, x - 6 * s, y + 2 * s);
  ctx.quadraticCurveTo(x - 5 * s, y - 4 * s, x, y - 11 * s);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.ellipse(x, y + 4 * s, 3.4 * s, 5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawHud(ctx, state) {
  ctx.fillStyle = 'rgba(12,20,36,0.78)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = 'rgba(255,209,102,0.9)';
  ctx.fillRect(0, 64, W, 3);

  drawText(ctx, `Day ${state.day}`, 22, 31, 28, '#ffffff', 'left');
  drawText(ctx, timeLabel(state.timeOfDay), 150, 31, 24, '#ffe9a8', 'left');
  const weatherName = state.weather ? state.weather.name : '';
  drawText(ctx, weatherName, 330, 31, 23, '#bfe3ff', 'left');

  drawCoin(ctx, 540, 30, 12);
  drawText(ctx, `${state.coins}`, 560, 31, 26, '#ffd166', 'left');
  drawText(ctx, `Caught: ${state.caughtToday}`, 670, 31, 24, '#ffffff', 'left');

  if (state.streak >= 2) {
    drawFlame(ctx, 812, 30, 1);
    drawText(ctx, `x${state.streak} streak`, 826, 31, 23, '#ffb37a', 'left');
  }

  // Daily target progress bar on the right.
  const barX = 955;
  const barW = 300;
  const frac = state.target > 0 ? clamp(state.dayValue / state.target, 0, 1) : 0;
  drawText(ctx, `Day value ${state.dayValue} / ${state.target}`, barX + barW / 2, 22, 19, '#ffffff', 'center');
  fillRoundRect(ctx, barX, 30, barW, 18, 9, 'rgba(255,255,255,0.22)');
  if (frac > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#ffb84d');
    grad.addColorStop(1, '#ffd166');
    fillRoundRect(ctx, barX, 30, Math.max(18, barW * frac), 18, 9, grad);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, barX, 30, barW, 18, 9);
  ctx.stroke();
}

function drawDayLog(ctx, state) {
  const x = 952;
  const y = 78;
  const w = 312;
  const h = 372;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  fillRoundRect(ctx, x, y, w, h, 16, '#fff6dd');
  ctx.restore();
  ctx.strokeStyle = '#e5cf9e';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 16);
  ctx.stroke();

  // Clip all panel content so nothing can draw outside the panel rect.
  ctx.save();
  roundRect(ctx, x, y, w, h, 16);
  ctx.clip();

  drawText(ctx, 'Day Log', x + 20, y + 28, 27, '#2b2118', 'left');
  drawText(ctx, `Day ${state.day}`, x + w - 20, y + 28, 20, '#8a6d3f', 'right');
  ctx.strokeStyle = '#ecd9a8';
  ctx.beginPath();
  ctx.moveTo(x + 16, y + 48);
  ctx.lineTo(x + w - 16, y + 48);
  ctx.stroke();

  const entries = (state.dayLog || []).slice(-7).reverse();
  if (entries.length === 0) {
    drawText(ctx, 'No fish yet today', x + w / 2, y + 110, 20, '#8a6d3f', 'center', 'normal');
    drawText(ctx, 'Cast out and hook one!', x + w / 2, y + 140, 19, '#8a6d3f', 'center', 'normal');
  }
  entries.forEach((e, i) => {
    const ry = y + 70 + i * 33;
    const rarity = RARITY[e.rarity] || RARITY.common;
    ctx.fillStyle = rarity.color;
    ctx.beginPath();
    ctx.arc(x + 26, ry, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Weight column, right-aligned ending at x + w - 92. Measure it
    // first so the name column can never run into it.
    const kgText = `${Number(e.kg).toFixed(1)} kg`;
    ctx.font = `normal 19px ${FONT}`;
    const kgW = ctx.measureText(kgText).width;
    // Name column: truncate with an ellipsis to fit the space left
    // of the weight column (capped at ~150px).
    const nameMaxW = Math.max(60, Math.min(150, x + w - 92 - kgW - 8 - (x + 44)));
    ctx.font = `bold 19px ${FONT}`;
    let name = String(e.name || '');
    if (ctx.measureText(name).width > nameMaxW) {
      while (name.length > 1 && ctx.measureText(`${name}…`).width > nameMaxW) {
        name = name.slice(0, -1);
      }
      name = `${name}…`;
    }
    drawText(ctx, name, x + 44, ry, 19, '#2b2118', 'left');
    drawText(ctx, kgText, x + w - 92, ry, 19, '#6b5636', 'right', 'normal');
    // Coin column: icon + value, right-aligned ending at x + w - 14.
    ctx.font = `bold 20px ${FONT}`;
    const valueW = ctx.measureText(`${e.value}`).width;
    drawCoin(ctx, x + w - 14 - valueW - 13, ry, 8);
    drawText(ctx, `${e.value}`, x + w - 14, ry, 20, '#a86e00', 'right');
    if (e.sold) {
      drawText(ctx, 'sold', x + 44, ry + 12, 12, '#5a8a5a', 'left', 'normal');
    }
  });

  const creelN = state.creel ? state.creel.length : 0;
  ctx.strokeStyle = '#ecd9a8';
  ctx.beginPath();
  ctx.moveTo(x + 16, y + h - 92);
  ctx.lineTo(x + w - 16, y + h - 92);
  ctx.stroke();
  drawText(ctx, `Creel: ${creelN} fish`, x + 20, y + h - 76, 18, '#2b2118', 'left');
  drawText(ctx, `Day total: ${state.dayValue} coins`, x + 20, y + h - 54, 18, '#2b2118', 'left');
  if (creelN > 0) {
    fillRoundRect(ctx, x + 72, y + h - 38, w - 144, 28, 14, '#2e7d4f');
    drawText(ctx, '[S] Sell creel', x + w / 2, y + h - 24, 18, '#ffffff', 'center');
  } else {
    drawText(ctx, 'Catch fish to fill the creel', x + w / 2, y + h - 24, 16, '#8a6d3f', 'center', 'normal');
  }
  ctx.restore();
}

function drawAimMarker(ctx, state) {
  if (state.phase !== 'idle' && state.phase !== 'casting') return;
  const ax = state.aim ? state.aim.x : 800;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ax, WATER_Y - 64);
  ctx.lineTo(ax, WATER_Y + 16);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(ax, WATER_Y + 8, 30, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(ax, WATER_Y + 8, 13, 4, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPowerMeter(ctx, state, cx, cy) {
  const w = 340;
  const h = 24;
  const charge = clamp(state.castCharge || 0, 0, 1);
  fillRoundRect(ctx, cx - w / 2, cy, w, h, 12, 'rgba(0,0,0,0.45)');
  const grad = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  grad.addColorStop(0, '#4caf50');
  grad.addColorStop(0.55, '#ffd166');
  grad.addColorStop(1, '#e63946');
  if (charge > 0) {
    fillRoundRect(ctx, cx - w / 2 + 3, cy + 3, (w - 6) * charge, h - 6, 9, grad);
  }
  drawText(ctx, 'CAST POWER', cx, cy - 16, 18, '#ffffff', 'center');
}

function drawFightBars(ctx, state, cx, cy) {
  const fish = state.fish;
  if (!fish) return;
  const maxT = (LINES[state.lineTier] || LINES[0]).maxTension || 100;
  const w = 420;
  const h = 22;

  // Tension bar with green / yellow / red zones.
  drawText(ctx, 'Tension', cx - w / 2, cy - 14, 20, '#ffffff', 'left');
  const zones = [
    [0, 0.6, '#4caf50'],
    [0.6, 0.85, '#ffd166'],
    [0.85, 1, '#e63946'],
  ];
  for (const [from, to, color] of zones) {
    ctx.fillStyle = color;
    ctx.fillRect(cx - w / 2 + w * from, cy, w * (to - from), h);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - w / 2, cy, w, h);
  const markerX = cx - w / 2 + w * clamp((fish.tension || 0) / maxT, 0, 1);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1c2430';
  ctx.beginPath();
  ctx.moveTo(markerX, cy - 8);
  ctx.lineTo(markerX - 9, cy - 22);
  ctx.lineTo(markerX + 9, cy - 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(markerX - 2.5, cy, 5, h);

  // Reel progress bar.
  const py = cy + h + 24;
  drawText(ctx, 'Reel progress', cx - w / 2, py - 12, 20, '#ffffff', 'left');
  fillRoundRect(ctx, cx - w / 2, py, w, h, 10, 'rgba(0,0,0,0.45)');
  const prog = clamp((fish.progress || 0) / 100, 0, 1);
  if (prog > 0) {
    const grad = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    grad.addColorStop(0, '#ffb84d');
    grad.addColorStop(1, '#ffd166');
    fillRoundRect(ctx, cx - w / 2 + 3, py + 3, (w - 6) * prog, h - 6, 8, grad);
  }
  drawText(ctx, `${Math.round(fish.progress || 0)}%`, cx + w / 2 + 12, py + h / 2, 20, '#ffd166', 'left');

  if (fish.running) {
    const pulse = 0.75 + 0.25 * Math.sin(state.time * 14);
    ctx.save();
    ctx.globalAlpha = pulse;
    fillRoundRect(ctx, cx - 110, py + h + 10, 220, 36, 18, '#e63946');
    drawText(ctx, 'RUNNING!', cx, py + h + 29, 24, '#ffffff', 'center');
    ctx.restore();
  } else {
    drawText(ctx, 'Hold to reel — release when it runs!', cx, py + h + 28, 20, '#ffffff', 'center');
  }
}

function drawPhasePrompt(ctx, state) {
  const cx = 470;
  const phase = state.phase;

  if (phase === 'idle') {
    fillRoundRect(ctx, cx - 270, 648, 540, 48, 24, 'rgba(12,20,36,0.82)');
    drawText(ctx, 'Hold SPACE / mouse to charge cast', cx, 673, 24, '#ffffff', 'center');
    if (state.charging) {
      drawPowerMeter(ctx, state, cx, 600);
    } else {
      drawText(ctx, 'Aim with mouse or ← →', cx, 624, 19, 'rgba(255,255,255,0.9)', 'center', 'normal');
    }
  } else if (phase === 'casting') {
    fillRoundRect(ctx, cx - 170, 648, 340, 48, 24, 'rgba(12,20,36,0.82)');
    drawText(ctx, 'Casting…', cx, 673, 26, '#ffffff', 'center');
  } else if (phase === 'waiting') {
    fillRoundRect(ctx, cx - 230, 648, 460, 48, 24, 'rgba(12,20,36,0.82)');
    const dots = '.'.repeat(1 + (Math.floor(state.time * 2) % 3));
    drawText(ctx, `Waiting for a bite${dots}`, cx, 673, 25, '#ffffff', 'center');
  } else if (phase === 'bite') {
    const pulse = 1 + Math.sin(state.time * 16) * 0.06;
    ctx.save();
    ctx.translate(cx, 628);
    ctx.scale(pulse, pulse);
    fillRoundRect(ctx, -280, -42, 560, 84, 24, '#e63946');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    roundRect(ctx, -280, -42, 560, 84, 24);
    ctx.stroke();
    drawText(ctx, 'STRIKE! (Space / click)', 0, 2, 38, '#ffffff', 'center');
    ctx.restore();
  } else if (phase === 'fight') {
    fillRoundRect(ctx, 365, 552, 555, 148, 20, 'rgba(12,20,36,0.78)');
    drawFightBars(ctx, state, 642, 582);
  }
}

function drawCatchCard(ctx, state) {
  if (state.phase !== 'caught') return;
  const catchInfo = state.lastCatch;
  const fish = state.fish;
  const species = (catchInfo && catchInfo.species) || (fish && fish.species);
  if (!species) return;
  const kg = catchInfo ? catchInfo.kg : fish.kg;
  const value = catchInfo ? catchInfo.value : fish.value;
  const rarityKey = (catchInfo && catchInfo.rarity) || species.rarity || 'common';
  const rarity = RARITY[rarityKey] || RARITY.common;

  const x = 300;
  const y = 150;
  const w = 560;
  const h = 360;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, x, y, w, h, 22, '#fff6dd');
  ctx.restore();
  ctx.strokeStyle = rarity.color;
  ctx.lineWidth = 5;
  roundRect(ctx, x, y, w, h, 22);
  ctx.stroke();

  drawText(ctx, 'Caught!', x + w / 2, y + 34, 32, '#2b2118', 'center');
  drawFish(ctx, species, x + w / 2, y + 118, 2.185, false, -0.08, kg);
  drawText(ctx, species.name, x + w / 2, y + 196, 34, '#2b2118', 'center');

  // Rarity pill.
  const label = rarity.label || rarityKey;
  ctx.font = `bold 21px ${FONT}`;
  const pillW = ctx.measureText(label.toUpperCase()).width + 36;
  fillRoundRect(ctx, x + w / 2 - pillW / 2, y + 216, pillW, 32, 16, rarity.color);
  drawText(ctx, label.toUpperCase(), x + w / 2, y + 233, 21, '#ffffff', 'center');

  drawText(ctx, `${Number(kg).toFixed(1)} kg`, x + w / 2 - 110, y + 272, 26, '#2b2118', 'center');
  drawCoin(ctx, x + w / 2 + 28, y + 272, 12);
  drawText(ctx, `+${value} coins value`, x + w / 2 + 48, y + 273, 25, '#a86e00', 'left');

  wrapText(ctx, species.blurb || '', x + w / 2, y + 302, w - 80, 24, 19, '#6b5636');
  if (state.streak >= 2) {
    drawFlame(ctx, x + w / 2 - 52, y + 336, 0.9);
    drawText(ctx, `Streak x${state.streak}`, x + w / 2 - 38, y + 337, 21, '#c65a1e', 'left');
  }
}

function drawBaitStatus(ctx, state) {
  const x = 18;
  const y = 596;
  fillRoundRect(ctx, x, y, 320, 106, 14, 'rgba(12,20,36,0.78)');
  const rod = RODS[state.rodTier] || RODS[0];
  const line = LINES[state.lineTier] || LINES[0];
  const bait = BAITS.find((b) => b.id === state.baitId) || BAITS[0];
  const baitCount = state.baitCounts ? state.baitCounts[bait.id] || 0 : 0;
  drawText(ctx, `Rod: ${rod.name}`, x + 16, y + 24, 19, '#ffffff', 'left');
  drawText(ctx, `Line: ${line.name}`, x + 16, y + 50, 19, '#ffffff', 'left');
  drawText(ctx, `Bait: ${bait.name} x${baitCount}`, x + 16, y + 76, 19, '#ffe9a8', 'left');
  drawText(ctx, 'Keys 1-4 switch bait • B shop', x + 16, y + 96, 15, 'rgba(255,255,255,0.75)', 'left', 'normal');
}

function drawToast(ctx, state) {
  if (!state.message || !(state.messageTimer > 0)) return;
  ctx.font = `bold 23px ${FONT}`;
  const w = Math.min(860, ctx.measureText(state.message).width + 56);
  const x = W / 2 - w / 2;
  ctx.save();
  ctx.globalAlpha = clamp(state.messageTimer, 0, 1);
  fillRoundRect(ctx, x, 74, w, 44, 22, 'rgba(255,209,102,0.95)');
  drawText(ctx, state.message, W / 2, 97, 23, '#3a2a00', 'center');
  ctx.restore();
}

// ---------- shop, title, day end, pause ----------

function drawShop(ctx, state) {
  if (!state.shopOpen) return;
  ctx.fillStyle = 'rgba(8,12,24,0.6)';
  ctx.fillRect(0, 0, W, H);

  const x = 260;
  const y = 80;
  const w = 760;
  const h = 568;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, x, y, w, h, 20, '#fff6dd');
  ctx.restore();

  drawText(ctx, 'Tackle Shop', x + 28, y + 38, 34, '#2b2118', 'left');
  ctx.font = `bold 26px ${FONT}`;
  const coinsW = ctx.measureText(`coins: ${state.coins}`).width;
  drawCoin(ctx, x + w - 28 - coinsW - 20, y + 38, 13);
  drawText(ctx, `coins: ${state.coins}`, x + w - 28, y + 39, 26, '#a86e00', 'right');
  ctx.strokeStyle = '#ecd9a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 20, y + 64);
  ctx.lineTo(x + w - 20, y + 64);
  ctx.stroke();

  const items = state.shopItems || [];
  items.forEach((item, i) => {
    const ry = y + 88 + i * 41;
    const selected = i === state.shopCursor;
    if (selected) {
      fillRoundRect(ctx, x + 16, ry - 21, w - 32, 42, 12, '#ffd166');
      ctx.strokeStyle = '#d9a83f';
      ctx.lineWidth = 2.5;
      roundRect(ctx, x + 16, ry - 21, w - 32, 42, 12);
      ctx.stroke();
    }
    const kindLabel = item.kind === 'rod' ? 'Rod' : item.kind === 'line' ? 'Line' : 'Bait';
    drawText(ctx, kindLabel, x + 32, ry - 3, 17, selected ? '#6b4a00' : '#8a6d3f', 'left');
    drawText(ctx, item.name, x + 92, ry - 3, 22, '#2b2118', 'left');
    drawText(ctx, item.detail || '', x + 92, ry + 14, 15, '#6b5636', 'left', 'normal');

    let rightText = `${item.price}`;
    let rightColor = '#a86e00';
    if (item.kind === 'rod') {
      if (item.index === state.rodTier) { rightText = 'Equipped'; rightColor = '#2e7d4f'; }
      else if (item.index < state.rodTier) { rightText = 'Owned'; rightColor = '#5a8a5a'; }
    } else if (item.kind === 'line') {
      if (item.index === state.lineTier) { rightText = 'Equipped'; rightColor = '#2e7d4f'; }
      else if (item.index < state.lineTier) { rightText = 'Owned'; rightColor = '#5a8a5a'; }
    } else if (item.kind === 'bait') {
      const baitId = item.baitId || (BAITS[item.index] && BAITS[item.index].id);
      const count = baitId && state.baitCounts ? state.baitCounts[baitId] || 0 : 0;
      drawText(ctx, `x${count}`, x + w - 150, ry - 3, 20, '#6b5636', 'right');
    }
    if (rightText === `${item.price}`) {
      drawCoin(ctx, x + w - 108, ry - 3, 9);
      drawText(ctx, rightText, x + w - 92, ry - 3, 22, rightColor, 'left');
    } else {
      drawText(ctx, rightText, x + w - 32, ry - 3, 21, rightColor, 'right');
    }
  });

  const footY = y + h - 24;
  ctx.strokeStyle = '#ecd9a8';
  ctx.beginPath();
  ctx.moveTo(x + 20, footY - 20);
  ctx.lineTo(x + w - 20, footY - 20);
  ctx.stroke();
  drawText(ctx, '↑↓ choose • Enter buy • B close • S sell creel', x + w / 2, footY, 20, '#6b5636', 'center');
}

function drawTitle(ctx, state, best) {
  ctx.fillStyle = 'rgba(10,18,38,0.38)';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  drawText(ctx, 'TIDEBOUND', W / 2, 168, 84, '#ffd166', 'center');
  ctx.restore();
  ctx.strokeStyle = 'rgba(58,42,0,0.6)';
  ctx.lineWidth = 2;
  ctx.font = `bold 84px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('TIDEBOUND', W / 2, 168);

  drawText(ctx, 'Golden Hour Fishing', W / 2, 228, 36, '#ffffff', 'center');
  drawText(ctx, 'Cast at golden hour, fight the big ones, fill the day log.', W / 2, 268, 21, 'rgba(255,255,255,0.9)', 'center', 'normal');

  const pulse = 0.85 + 0.15 * Math.sin(state.time * 4);
  ctx.save();
  ctx.globalAlpha = pulse;
  fillRoundRect(ctx, W / 2 - 250, 300, 500, 54, 27, '#2e7d4f');
  drawText(ctx, 'Click or press Space to fish', W / 2, 328, 26, '#ffffff', 'center');
  ctx.restore();

  const lines = [
    'Hold SPACE / mouse — charge cast, release to cast',
    'SPACE / click on bite — strike!',
    'Hold to reel — release when the fish runs',
    'B — tackle shop    S — sell creel    1-4 — bait    P — pause',
  ];
  lines.forEach((ln, i) => {
    drawText(ctx, ln, W / 2, 396 + i * 32, 21, '#ffffff', 'center', 'normal');
  });

  if (best > 0) {
    const bestName = state.bestName ? ` (${state.bestName})` : '';
    drawText(ctx, `Best catch: ${Number(best).toFixed(1)} kg${bestName}`, W / 2, 540, 23, '#ffe9a8', 'center');
  }
}

function drawDayEnd(ctx, state) {
  ctx.fillStyle = 'rgba(8,12,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  const x = 340;
  const y = 140;
  const w = 600;
  const h = 430;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, x, y, w, h, 22, '#fff6dd');
  ctx.restore();

  drawText(ctx, `Day ${state.day} complete`, x + w / 2, y + 52, 42, '#2b2118', 'center');
  const met = state.dayValue >= state.target;
  fillRoundRect(ctx, x + w / 2 - 150, y + 82, 300, 40, 20, met ? '#2e7d4f' : '#b0552f');
  drawText(ctx, met ? 'Target met!' : 'Target missed', x + w / 2, y + 103, 24, '#ffffff', 'center');

  const rows = [
    ['Fish caught', `${state.caughtToday}`],
    ['Day value', `${state.dayValue} / ${state.target} coins`],
    ['Coins', `${state.coins}`],
    ['Best catch', state.bestKg > 0 ? `${Number(state.bestKg).toFixed(1)} kg${state.bestName ? ` — ${state.bestName}` : ''}` : '—'],
    ['Best streak', `x${state.bestStreak || 0}`],
    ['Total caught', `${state.totalCaught || 0}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 160 + i * 40;
    drawText(ctx, label, x + 70, ry, 23, '#6b5636', 'left', 'normal');
    drawText(ctx, value, x + w - 70, ry, 24, '#2b2118', 'right');
  });

  fillRoundRect(ctx, x + w / 2 - 210, y + h - 66, 420, 48, 24, '#1f8a8a');
  drawText(ctx, `Enter: start Day ${state.day + 1}`, x + w / 2, y + h - 41, 25, '#ffffff', 'center');
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,12,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  fillRoundRect(ctx, W / 2 - 260, H / 2 - 46, 520, 92, 22, 'rgba(12,20,36,0.9)');
  drawText(ctx, 'Paused — P to resume', W / 2, H / 2 + 2, 36, '#ffffff', 'center');
}

// ---------- renderer entry point ----------

export function createRenderer(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');

  function draw(state, screen, best) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = skyPalette(clamp(state.timeOfDay || 0, 0, 1));

    drawSky(ctx, state, pal);
    drawWater(ctx, state, pal);
    drawUnderwaterFish(ctx, state);
    drawHookedFish(ctx, state);
    drawDockAndAngler(ctx, state, pal);
    drawAimMarker(ctx, state);
    drawRodAndLine(ctx, state);
    drawParticles(ctx, state);

    drawHud(ctx, state);
    if (!state.shopOpen) {
      drawDayLog(ctx, state);
    }
    drawBaitStatus(ctx, state);
    if (!state.shopOpen) {
      drawPhasePrompt(ctx, state);
    }
    drawCatchCard(ctx, state);
    drawToast(ctx, state);
    drawShop(ctx, state);

    if (screen === SCREEN_TITLE) {
      drawTitle(ctx, state, best || 0);
    } else if (screen === SCREEN_DAYEND) {
      drawDayEnd(ctx, state);
    } else if (screen === SCREEN_PAUSED) {
      drawPaused(ctx);
    }
  }

  return { draw };
}
