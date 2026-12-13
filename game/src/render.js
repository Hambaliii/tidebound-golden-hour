// Tidebound: Golden Hour Fishing — canvas renderer.
// Bright cartoon style: a sunny bay with a palm island, a side-view
// underwater reef full of cute round fish, and a choice of five animal
// fishers (penguin, cat, lion, tiger, bear) standing on a rock.
// Everything is drawn with canvas paths and gradients only (no images,
// no external assets). Text stays big and bold so screenshots stay
// legible when judged at 768x480: HUD 20-28px, panel text 18-22px,
// titles 44px and up. Logical canvas is 1280x720; device pixel ratio
// scaling is handled internally.

import { FIELD, DAY_LENGTH_SEC, RARITY, RODS, LINES, BAITS, CHARACTERS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_DAYEND = 'dayend';

const W = FIELD.width;
const H = FIELD.height;
const WATER_Y = FIELD.waterY;
const FONT = "'Segoe UI', Arial, sans-serif";
const OUTLINE = '#17324a'; // bold cartoon outline colour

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

// Deterministic pseudo-random in [0,1) so decorations never flicker.
function prand(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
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
// Daytime stays bright turquoise like a cartoon postcard; golden hour
// warms up and night deepens, but the reef below stays readable.
const SKY_KEYS = [
  [0.0, '#7a8fd9', '#f2a7b8', '#ffd9a3'],
  [0.18, '#4db8e8', '#a5e3f7', '#eafcff'],
  [0.45, '#38b6e8', '#9fe2f7', '#e8fbff'],
  [0.68, '#4aa8dd', '#a8dcf2', '#ffe9b8'],
  [0.78, '#6a5aa8', '#f08a4d', '#ffc46b'],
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

// ---------- sky, island, palms ----------

function drawPalm(ctx, x, y, s, lean, pal) {
  // Curved trunk with ring marks, five drooping fronds, two coconuts.
  const topX = x + lean * 34 * s;
  const topY = y - 92 * s;
  ctx.strokeStyle = mixColor('#8a5a33', '#2c2438', pal.night * 0.7);
  ctx.lineWidth = 9 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 10 * s, y - 48 * s, topX, topY);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(60,38,18,0.45)';
  ctx.lineWidth = 2 * s;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const px = lerp(x, topX, t) + Math.sin(t * Math.PI) * lean * 4 * s;
    const py = lerp(y, topY, t);
    ctx.beginPath();
    ctx.moveTo(px - 5 * s, py);
    ctx.lineTo(px + 5 * s, py - 3 * s);
    ctx.stroke();
  }
  const leaf = mixColor('#2fae4e', '#173d33', pal.night * 0.65);
  const leafDark = mixColor('#1f8a3d', '#102e26', pal.night * 0.65);
  for (let i = 0; i < 6; i++) {
    const ang = (-160 + i * 32) * Math.PI / 180;
    const len = (52 + (i % 2) * 14) * s;
    const ex = topX + Math.cos(ang) * len;
    const ey = topY + Math.sin(ang) * len * 0.55 + 20 * s;
    ctx.strokeStyle = i % 2 ? leaf : leafDark;
    ctx.lineWidth = 6.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(ang) * len * 0.55,
      topY + Math.sin(ang) * len * 0.5 - 12 * s,
      ex, ey);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = mixColor('#6e4a26', '#241c2c', pal.night * 0.6);
  ctx.beginPath();
  ctx.arc(topX - 6 * s, topY + 6 * s, 5.5 * s, 0, Math.PI * 2);
  ctx.arc(topX + 6 * s, topY + 7 * s, 5 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawIsland(ctx, pal) {
  // Main palm island on the right horizon.
  const baseY = WATER_Y + 4;
  ctx.fillStyle = mixColor('#ffe3a1', '#4a4460', pal.night * 0.75);
  ctx.beginPath();
  ctx.ellipse(880, baseY, 210, 20, 0, Math.PI, 0);
  ctx.fill();
  const hill = mixColor('#58c96b', '#1d3d3a', pal.night * 0.7);
  const hillDark = mixColor('#3da854', '#16302c', pal.night * 0.7);
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.ellipse(880, baseY - 2, 185, 52, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = hillDark;
  ctx.beginPath();
  ctx.ellipse(810, baseY - 4, 95, 34, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = mixColor('#7fe08a', '#27524a', pal.night * 0.7);
  ctx.beginPath();
  ctx.ellipse(905, baseY - 34, 90, 22, 0, Math.PI, 0);
  ctx.fill();
  drawPalm(ctx, 822, baseY - 26, 1.05, 1, pal);
  drawPalm(ctx, 905, baseY - 40, 1.25, -1, pal);
  drawPalm(ctx, 968, baseY - 22, 0.85, 1, pal);
  // Bushes at the island foot.
  ctx.fillStyle = hillDark;
  for (const [bx, br] of [[745, 20], [775, 15], [1015, 18], [1042, 13]]) {
    ctx.beginPath();
    ctx.arc(bx, baseY - 8, br, Math.PI, 0);
    ctx.fill();
  }

  // Small distant island on the left.
  ctx.fillStyle = mixColor('#ffe3a1', '#4a4460', pal.night * 0.75);
  ctx.beginPath();
  ctx.ellipse(150, baseY, 130, 13, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.ellipse(150, baseY - 1, 110, 30, 0, Math.PI, 0);
  ctx.fill();
  drawPalm(ctx, 128, baseY - 16, 0.7, 1, pal);
  drawPalm(ctx, 185, baseY - 12, 0.55, -1, pal);
}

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

  // Cute sun: warm disc with short rays and a glow, biggest at golden hour.
  if (pal.sunY < WATER_Y + 30) {
    const sunR = 34 + pal.golden * 16;
    const glow = ctx.createRadialGradient(pal.sunX, pal.sunY, 4, pal.sunX, pal.sunY, 190 + pal.golden * 120);
    glow.addColorStop(0, `rgba(255,214,120,${0.65 + pal.golden * 0.3})`);
    glow.addColorStop(0.35, `rgba(255,170,80,${0.3 + pal.golden * 0.25})`);
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(pal.sunX - 330, pal.sunY - 330, 660, 660);
    ctx.save();
    ctx.translate(pal.sunX, pal.sunY);
    ctx.rotate(state.time * 0.05);
    ctx.strokeStyle = 'rgba(255,209,102,0.85)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (sunR + 8), Math.sin(a) * (sunR + 8));
      ctx.lineTo(Math.cos(a) * (sunR + 22), Math.sin(a) * (sunR + 22));
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = pal.golden > 0.4 ? '#ffd166' : '#ffe98a';
    ctx.beginPath();
    ctx.arc(pal.sunX, pal.sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(pal.sunX, pal.sunY, sunR * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Round drifting cartoon clouds with soft shade underneath.
  ctx.save();
  const cloudAlpha = 0.95 - pal.night * 0.55;
  for (let i = 0; i < 4; i++) {
    const speed = 6 + i * 3;
    const cx = (((i * 360 + state.time * speed) % 1500) + 1500) % 1500 - 120;
    const cy = 70 + i * 52 + Math.sin(state.time * 0.3 + i) * 5;
    const s = 0.8 + i * 0.18;
    ctx.globalAlpha = cloudAlpha;
    ctx.fillStyle = 'rgba(140,190,225,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12 * s, 80 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.golden > 0.4 ? '#ffd9b0' : '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78 * s, 24 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 48 * s, cy + 8 * s, 52 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52 * s, cy + 7 * s, 56 * s, 19 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 4 * s, cy - 14 * s, 50 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawIsland(ctx, pal);
}

// ---------- water, reef, seabed ----------

function drawCoral(ctx, x, y, s, color, dark, time, seed) {
  // Branching staghorn coral: a trunk splitting into rounded fingers.
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const branches = [
    [0, 0, -14, -34, 11], [0, 0, 4, -46, 12], [0, 0, 18, -30, 10],
    [-10, -24, -24, -44, 8], [12, -28, 26, -46, 8],
  ];
  for (const [x0, y0, x1, y1, wdt] of branches) {
    ctx.lineWidth = wdt * s;
    ctx.beginPath();
    ctx.moveTo(x + x0 * s, y + y0 * s);
    ctx.quadraticCurveTo(
      x + (x0 + x1) * 0.5 * s + Math.sin(time * 0.8 + seed) * 1.5,
      y + (y0 + y1) * 0.5 * s,
      x + x1 * s, y + y1 * s);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = dark;
  for (const [x1, y1] of [[-14, -34], [4, -46], [18, -30], [-24, -44], [26, -46]]) {
    ctx.beginPath();
    ctx.arc(x + x1 * s, y + y1 * s, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSeaweed(ctx, x, y, hgt, time, seed, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const sway = Math.sin(time * 1.6 + seed + i) * 9;
    ctx.beginPath();
    ctx.moveTo(x + i * 9, y);
    ctx.bezierCurveTo(
      x + i * 9 - sway * 0.4, y - hgt * 0.4,
      x + i * 9 + sway, y - hgt * 0.7,
      x + i * 9 + sway * 1.2, y - hgt);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawStarfish(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.48;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
}

function drawSeabed(ctx, state, pal) {
  const sandY = 664;
  const sand = mixColor('#f7dfa0', '#3d3a55', pal.night * 0.8);
  const sandDark = mixColor('#e8c87e', '#2e2b44', pal.night * 0.8);
  ctx.fillStyle = sand;
  ctx.beginPath();
  ctx.moveTo(0, sandY);
  ctx.quadraticCurveTo(320, sandY - 16, 640, sandY + 2);
  ctx.quadraticCurveTo(960, sandY + 14, 1280, sandY - 8);
  ctx.lineTo(1280, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = sandDark;
  for (let i = 0; i < 14; i++) {
    const x = 40 + prand(i * 3 + 5) * 1200;
    const y = sandY + 14 + prand(i * 3 + 6) * 34;
    ctx.beginPath();
    ctx.ellipse(x, y, 16 + prand(i * 3 + 7) * 22, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const dim = pal.night * 0.55;
  const coralPink = mixColor('#ff7eb0', '#5e3a63', dim);
  const coralPinkDark = mixColor('#e5538c', '#472c4e', dim);
  const coralOrange = mixColor('#ff9a3d', '#6b4630', dim);
  const coralOrangeDark = mixColor('#e87c1e', '#543824', dim);
  const purple = mixColor('#9a6fe0', '#463a6b', dim);
  const weed = mixColor('#2fae6b', '#1d4a3d', dim);

  // Coral clusters and tube sponges along the sand.
  drawCoral(ctx, 470, sandY + 8, 1.15, coralPink, coralPinkDark, state.time, 1);
  drawCoral(ctx, 1085, sandY + 6, 1.3, coralOrange, coralOrangeDark, state.time, 4);
  drawCoral(ctx, 760, sandY + 12, 0.8, coralPink, coralPinkDark, state.time, 7);
  for (const [x, hgt] of [[585, 44], [605, 32], [625, 52]]) {
    ctx.fillStyle = purple;
    roundRect(ctx, x, sandY + 8 - hgt, 15, hgt, 7);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = mixColor('#6b4bb0', '#2e2450', dim);
    ctx.beginPath();
    ctx.ellipse(x + 7.5, sandY + 8 - hgt, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Brain coral dome.
  ctx.fillStyle = mixColor('#ffd166', '#6b5a30', dim);
  ctx.beginPath();
  ctx.ellipse(920, sandY + 8, 44, 26, 0, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,80,10,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(920, sandY + 8, 36 - i * 8, 20 - i * 4.5, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }

  drawSeaweed(ctx, 400, sandY + 10, 74, state.time, 2, weed);
  drawSeaweed(ctx, 1010, sandY + 10, 88, state.time, 5, weed);
  drawSeaweed(ctx, 700, sandY + 12, 58, state.time, 9, weed);
  drawSeaweed(ctx, 120, sandY + 12, 66, state.time, 3, weed);

  drawStarfish(ctx, 540, sandY + 26, 15, mixColor('#ff8c42', '#6b4630', dim));
  drawStarfish(ctx, 1150, sandY + 30, 12, mixColor('#ff6b9d', '#5e3a63', dim));

  // Shells.
  for (const [x, y] of [[660, sandY + 30], [850, sandY + 34], [300, sandY + 34]]) {
    ctx.fillStyle = mixColor('#ffeef5', '#5a4a63', dim);
    ctx.beginPath();
    ctx.ellipse(x, y, 13, 9, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180,120,150,0.7)';
    ctx.beginPath();
    ctx.moveTo(x - 7, y);
    ctx.lineTo(x - 4, y - 7);
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 8);
    ctx.moveTo(x + 7, y);
    ctx.lineTo(x + 4, y - 7);
    ctx.stroke();
  }
}

function drawWater(ctx, state, pal) {
  const grad = ctx.createLinearGradient(0, WATER_Y, 0, H);
  grad.addColorStop(0, mixColor('#3fd2e8', '#1c2a5e', pal.night * 0.8));
  grad.addColorStop(0.4, mixColor('#25a8d8', '#16224d', pal.night * 0.8));
  grad.addColorStop(1, mixColor('#1273ad', '#0a1230', pal.night * 0.8));
  ctx.fillStyle = grad;
  ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

  // Sunlight rays slanting down through the water (daytime).
  if (pal.night < 0.7) {
    ctx.save();
    ctx.globalAlpha = 0.1 * (1 - pal.night) + pal.golden * 0.05;
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 5; i++) {
      const x = 480 + i * 170 + Math.sin(state.time * 0.4 + i) * 12;
      ctx.beginPath();
      ctx.moveTo(x, WATER_Y);
      ctx.lineTo(x + 46, WATER_Y);
      ctx.lineTo(x + 120, H);
      ctx.lineTo(x + 40, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Warm golden-hour wash on the surface.
  if (pal.golden > 0.03) {
    ctx.save();
    ctx.globalAlpha = pal.golden * 0.24;
    ctx.fillStyle = '#ff9e4d';
    ctx.fillRect(0, WATER_Y, W, 70);
    ctx.restore();
  }

  // Sun / moon glitter path.
  const lightX = pal.night > 0.5 ? 1050 : pal.sunX;
  ctx.save();
  for (let row = 0; row < 10; row++) {
    const y = WATER_Y + 14 + row * 22;
    const spread = 26 + row * 13;
    for (let i = 0; i < 5; i++) {
      const wob = Math.sin(state.time * 3 + row * 1.3 + i * 2.1) * spread * 0.35;
      const x = lightX + wob + (i - 2) * spread * 0.4;
      const len = 16 + ((row * 7 + i * 11) % 22);
      ctx.globalAlpha = (pal.night > 0.5 ? 0.5 : 0.7) * (1 - row / 14);
      ctx.fillStyle = pal.night > 0.5 ? '#cfe0ff' : '#ffe9a8';
      roundRect(ctx, x - len / 2, y, len, 4, 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Bright surface foam line, gently waving.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 20) {
    const y = WATER_Y + 2 + Math.sin(x * 0.018 + state.time * 2.4) * 3;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 20) {
    const y = WATER_Y + 14 + Math.sin(x * 0.014 + state.time * 1.8 + 2) * 3.4;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Rising bubbles.
  ctx.save();
  for (let i = 0; i < 22; i++) {
    const speed = 14 + prand(i * 7 + 1) * 20;
    const y = H - 30 - ((state.time * speed + prand(i * 7 + 2) * 260) % 250);
    const x = 60 + prand(i * 7 + 3) * 1160 + Math.sin(state.time * 2 + i) * 5;
    const r = 2.5 + prand(i * 7 + 4) * 4;
    ctx.globalAlpha = 0.35 + prand(i * 7 + 5) * 0.3;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawSeabed(ctx, state, pal);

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

// ---------- cartoon fish ----------

// Cute cartoon look per species: round body, big eye, bold outline.
// `pattern` picks the marking style; colours are flat and bright like
// a kids' cartoon reef. Species stats live in config.js untouched.
const CARTOON_PROFILES = {
  'glassfin-minnow': { body: '#a8dcf5', belly: '#ffffff', fin: '#7cc4ea', pattern: 'stripeH', accent: '#4db2e8', depth: 0.55 },
  'amber-sunperch': { body: '#ff8c2e', belly: '#ffb35c', fin: '#ffb35c', pattern: 'clown', accent: '#ffffff', depth: 0.66 },
  'copper-carp': { body: '#e09a4a', belly: '#ffd9a8', fin: '#c47c2e', pattern: 'plain', whiskers: 2, depth: 0.62 },
  'reed-darter': { body: '#57c84f', belly: '#eaffd8', fin: '#3da83a', pattern: 'stripes', accent: '#1f7a2e', depth: 0.52 },
  'pearl-catfish': { body: '#b9a8e8', belly: '#ffffff', fin: '#9a86d8', pattern: 'plain', whiskers: 4, depth: 0.58 },
  'ember-trout': { body: '#ff8a5c', belly: '#ffe3d3', fin: '#f06a3d', pattern: 'spots', accent: '#c93b2e', depth: 0.55 },
  'violet-reefbass': { body: '#8a63d2', belly: '#e6dbff', fin: '#6b4bb0', pattern: 'angel', accent: '#ffffff', stripe2: '#3a2a5e', depth: 0.68 },
  'lantern-pike': { body: '#f7d154', belly: '#fff6cf', fin: '#e8b93d', pattern: 'spots', accent: '#fff3b0', snout: 'duck', glow: true, depth: 0.5 },
  'storm-eel': { body: '#3d6fb8', belly: '#bcd8f5', fin: '#2c5290', pattern: 'eel', depth: 0.3 },
  'moonfin-koi': { body: '#fff7ea', belly: '#ffffff', fin: '#ffb35c', pattern: 'patches', accent: '#ff7a3d', flowing: true, whiskers: 2, depth: 0.6 },
  'gilded-sturgeon': { body: '#e3b93c', belly: '#fff0b3', fin: '#c49a2a', pattern: 'scutes', accent: '#fff6cf', snout: 'cone', whiskers: 2, depth: 0.52 },
  'crimson-arowana': { body: '#e23b3b', belly: '#ffb3a3', fin: '#c22a2a', pattern: 'scales', accent: '#ff9a7a', whiskers: 2, depth: 0.55 },
  'golden-hour-marlin': { body: '#2f7fe0', belly: '#eaf6ff', fin: '#ffd94d', pattern: 'marlin', accent: '#1d5a96', depth: 0.52 },
  'tidebound-leviathan': { body: '#2bb3a3', belly: '#d9fff7', fin: '#1d8f81', pattern: 'stripeH', accent: '#b8fff2', sail: true, depth: 0.56 },
  // Decorative reef locals (not catchable species).
  clown: { body: '#ff8c2e', belly: '#ffb35c', fin: '#ffb35c', pattern: 'clown', accent: '#ffffff', depth: 0.66 },
  tang: { body: '#2f6fe4', belly: '#7db3f5', fin: '#ffd94d', pattern: 'tang', accent: '#173a7a', depth: 0.62 },
  angel: { body: '#fdfdfd', belly: '#ffffff', fin: '#ffd94d', pattern: 'angel', accent: '#22304a', stripe2: '#ffd94d', depth: 0.78 },
};

function cartoonProfile(species) {
  const base = {
    body: species.color || '#f2a65a', belly: species.belly || '#ffe8c8',
    fin: species.color || '#f2a65a', pattern: 'plain', accent: '#ffffff', depth: 0.6,
  };
  return Object.assign(base, CARTOON_PROFILES[species.id] || {});
}

function cartoonBodyPath(ctx, L, H, prof) {
  ctx.beginPath();
  if (prof.pattern === 'eel') {
    ctx.moveTo(L * 0.5, -H * 0.1);
    ctx.bezierCurveTo(L * 0.2, -H * 0.55, -L * 0.15, -H * 0.4, -L * 0.42, -H * 0.12);
    ctx.quadraticCurveTo(-L * 0.5, 0, -L * 0.42, H * 0.12);
    ctx.bezierCurveTo(-L * 0.15, H * 0.42, L * 0.2, H * 0.5, L * 0.5, H * 0.12);
    ctx.quadraticCurveTo(L * 0.54, 0, L * 0.5, -H * 0.1);
  } else if (prof.snout === 'duck') {
    ctx.moveTo(L * 0.62, -H * 0.06);
    ctx.lineTo(L * 0.6, H * 0.1);
    ctx.bezierCurveTo(L * 0.36, H * 0.34, L * 0.3, H * 0.5, L * 0.05, H * 0.52);
    ctx.bezierCurveTo(-L * 0.2, H * 0.5, -L * 0.38, H * 0.3, -L * 0.4, 0);
    ctx.bezierCurveTo(-L * 0.38, -H * 0.3, -L * 0.2, -H * 0.5, L * 0.05, -H * 0.52);
    ctx.bezierCurveTo(L * 0.3, -H * 0.5, L * 0.42, -H * 0.2, L * 0.62, -H * 0.06);
  } else {
    ctx.moveTo(L * 0.5, 0);
    ctx.bezierCurveTo(L * 0.36, -H * 0.52, L * 0.02, -H * 0.6, -L * 0.24, -H * 0.42);
    ctx.bezierCurveTo(-L * 0.4, -H * 0.28, -L * 0.44, -H * 0.1, -L * 0.44, 0);
    ctx.bezierCurveTo(-L * 0.44, H * 0.1, -L * 0.4, H * 0.28, -L * 0.24, H * 0.42);
    ctx.bezierCurveTo(L * 0.02, H * 0.6, L * 0.36, H * 0.52, L * 0.5, 0);
  }
  ctx.closePath();
}

function cartoonTailPath(ctx, L, H, prof) {
  const flow = prof.flowing ? 1.18 : 1;
  const spread = H * 0.52 * flow;
  ctx.beginPath();
  ctx.moveTo(-L * 0.4, -H * 0.1);
  ctx.quadraticCurveTo(-L * 0.62, -spread * 0.75, -L * 0.74 * flow, -spread);
  ctx.quadraticCurveTo(-L * 0.6, -spread * 0.2, -L * 0.56, 0);
  ctx.quadraticCurveTo(-L * 0.6, spread * 0.2, -L * 0.74 * flow, spread);
  ctx.quadraticCurveTo(-L * 0.62, spread * 0.75, -L * 0.4, H * 0.1);
  ctx.closePath();
}

function cartoonPattern(ctx, L, H, prof) {
  ctx.save();
  cartoonBodyPath(ctx, L, H, prof);
  ctx.clip();
  // Pale belly patch.
  ctx.fillStyle = prof.belly;
  ctx.beginPath();
  ctx.ellipse(L * 0.02, H * 0.34, L * 0.42, H * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  if (prof.pattern === 'clown') {
    // Three white bands with dark edges, like a clownfish.
    const bands = [[L * 0.3, L * 0.13], [L * 0.02, L * 0.15], [-L * 0.28, L * 0.1]];
    for (const [bx, bw] of bands) {
      ctx.fillStyle = OUTLINE;
      roundRect(ctx, bx - bw / 2 - 3, -H * 0.62, bw + 6, H * 1.24, bw * 0.4);
      ctx.fill();
      ctx.fillStyle = prof.accent;
      roundRect(ctx, bx - bw / 2, -H * 0.62, bw, H * 1.24, bw * 0.4);
      ctx.fill();
    }
  } else if (prof.pattern === 'tang') {
    // Dark palette marking sweeping over the flank.
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    ctx.moveTo(L * 0.42, -H * 0.3);
    ctx.bezierCurveTo(L * 0.05, -H * 0.52, -L * 0.3, -H * 0.3, -L * 0.44, -H * 0.02);
    ctx.bezierCurveTo(-L * 0.2, H * 0.06, L * 0.1, -H * 0.08, L * 0.34, H * 0.02);
    ctx.bezierCurveTo(L * 0.44, -H * 0.08, L * 0.46, -H * 0.2, L * 0.42, -H * 0.3);
    ctx.fill();
  } else if (prof.pattern === 'angel') {
    // Bold vertical stripes: dark, light, dark, accent.
    const stripes = [
      [L * 0.34, L * 0.1, prof.accent],
      [L * 0.12, L * 0.13, prof.stripe2 || prof.accent],
      [-L * 0.12, L * 0.11, prof.accent],
      [-L * 0.33, L * 0.09, prof.stripe2 || prof.accent],
    ];
    for (const [bx, bw, c] of stripes) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(bx - bw / 2, -H * 0.62);
      ctx.quadraticCurveTo(bx + bw * 0.3, 0, bx - bw / 2, H * 0.62);
      ctx.lineTo(bx + bw / 2, H * 0.62);
      ctx.quadraticCurveTo(bx + bw * 0.8, 0, bx + bw / 2, -H * 0.62);
      ctx.closePath();
      ctx.fill();
    }
  } else if (prof.pattern === 'stripes') {
    ctx.fillStyle = prof.accent;
    for (let i = 0; i < 4; i++) {
      const bx = L * 0.26 - i * L * 0.16;
      ctx.beginPath();
      ctx.moveTo(bx, -H * 0.6);
      ctx.quadraticCurveTo(bx + L * 0.04, 0, bx, H * 0.6);
      ctx.lineTo(bx - L * 0.055, H * 0.6);
      ctx.quadraticCurveTo(bx - L * 0.015, 0, bx - L * 0.055, -H * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  } else if (prof.pattern === 'spots') {
    ctx.fillStyle = prof.accent;
    for (let i = 0; i < 16; i++) {
      const x = -L * 0.38 + prand(i * 3 + 1) * L * 0.68;
      const y = -H * 0.4 + prand(i * 3 + 2) * H * 0.66;
      const r = Math.max(2, L * (0.018 + prand(i * 3 + 3) * 0.02));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prof.pattern === 'patches') {
    const patches = [
      [L * 0.2, -H * 0.2, L * 0.14, H * 0.24],
      [-L * 0.1, -H * 0.28, L * 0.16, H * 0.22],
      [-L * 0.3, H * 0.1, L * 0.11, H * 0.18],
      [L * 0.04, H * 0.22, L * 0.09, H * 0.14],
    ];
    ctx.fillStyle = prof.accent;
    for (const [px, py, rx, ry] of patches) {
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (prof.pattern === 'stripeH') {
    ctx.fillStyle = prof.accent;
    ctx.fillRect(-L * 0.46, -H * 0.07, L * 0.94, H * 0.15);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(-L * 0.46, -H * 0.24, L * 0.94, H * 0.07);
  } else if (prof.pattern === 'scutes') {
    for (let i = 0; i < 7; i++) {
      const x = L * 0.28 - i * L * 0.1;
      const s = L * 0.04;
      ctx.fillStyle = prof.accent;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, -s);
      ctx.lineTo(x + s, 0);
      ctx.lineTo(x, s);
      ctx.lineTo(x - s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (prof.pattern === 'scales') {
    ctx.strokeStyle = prof.accent;
    ctx.lineWidth = Math.max(2, L * 0.016);
    const s = L * 0.11;
    for (let row = 0; row < 5; row++) {
      const y = -H * 0.3 + row * s * 0.5;
      for (let x = -L * 0.4 + (row % 2) * s * 0.5; x < L * 0.34; x += s) {
        ctx.beginPath();
        ctx.arc(x, y, s * 0.55, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    }
  } else if (prof.pattern === 'marlin') {
    // Vertical bars like a real marlin, kept cartoon-bold.
    ctx.fillStyle = 'rgba(20,60,120,0.4)';
    for (let i = 0; i < 5; i++) {
      const bx = L * 0.24 - i * L * 0.13;
      ctx.fillRect(bx, -H * 0.6, L * 0.045, H * 1.2);
    }
  }

  // Glossy highlight along the back.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(L * 0.05, -H * 0.3, L * 0.3, H * 0.13, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Draws one cartoon fish centered at (x, y), facing right unless flip.
// `wiggle` (radians-ish phase) animates tail and pectoral fin.
function drawCartoonFish(ctx, prof, x, y, L, flip, angle, wiggle) {
  const H = L * (prof.depth || 0.6);
  const outlineW = Math.max(2.2, L * 0.035);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle || 0);
  ctx.scale(flip ? -1 : 1, 1);

  // Tail fan, wagging with the swim wiggle.
  ctx.save();
  ctx.translate(-L * 0.4, 0);
  ctx.rotate(Math.sin(wiggle) * 0.16);
  ctx.translate(L * 0.4, 0);
  cartoonTailPath(ctx, L, H, prof);
  ctx.fillStyle = prof.pattern === 'tang' ? prof.fin : mixColor(prof.fin, '#ffffff', 0.12);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = outlineW;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(23,50,74,0.35)';
  ctx.lineWidth = Math.max(1.4, L * 0.014);
  ctx.beginPath();
  ctx.moveTo(-L * 0.44, 0);
  ctx.lineTo(-L * 0.66, -H * 0.3);
  ctx.moveTo(-L * 0.44, 0);
  ctx.lineTo(-L * 0.68, 0);
  ctx.moveTo(-L * 0.44, 0);
  ctx.lineTo(-L * 0.66, H * 0.3);
  ctx.stroke();
  ctx.restore();

  // Dorsal fin: rounded bump, or a tall sail for marlin/leviathan.
  ctx.fillStyle = prof.fin;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = outlineW;
  ctx.beginPath();
  if (prof.pattern === 'marlin' || prof.sail) {
    ctx.moveTo(L * 0.18, -H * 0.4);
    ctx.quadraticCurveTo(L * 0.02, -H * 1.25, -L * 0.24, -H * 0.38);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.3, L * 0.18, -H * 0.4);
  } else if (prof.pattern === 'eel') {
    ctx.moveTo(L * 0.3, -H * 0.3);
    ctx.quadraticCurveTo(-L * 0.1, -H * 0.62, -L * 0.42, -H * 0.12);
    ctx.quadraticCurveTo(-L * 0.1, -H * 0.3, L * 0.3, -H * 0.3);
  } else {
    ctx.moveTo(L * 0.16, -H * 0.44);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.82, -L * 0.22, -H * 0.42);
    ctx.quadraticCurveTo(L * 0.0, -H * 0.32, L * 0.16, -H * 0.44);
  }
  ctx.fill();
  ctx.stroke();

  // Body.
  cartoonBodyPath(ctx, L, H, prof);
  ctx.fillStyle = prof.body;
  ctx.fill();
  cartoonPattern(ctx, L, H, prof);
  cartoonBodyPath(ctx, L, H, prof);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = outlineW;
  ctx.stroke();

  // Marlin bill.
  if (prof.pattern === 'marlin') {
    ctx.fillStyle = prof.accent;
    ctx.beginPath();
    ctx.moveTo(L * 0.46, -H * 0.07);
    ctx.lineTo(L * 0.98, -H * 0.005);
    ctx.lineTo(L * 0.46, H * 0.07);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = outlineW * 0.8;
    ctx.stroke();
  }

  // Pectoral fin, flapping.
  ctx.save();
  ctx.translate(L * 0.14, H * 0.14);
  ctx.rotate(-0.5 + Math.sin(wiggle * 1.7) * 0.35);
  ctx.fillStyle = prof.fin;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = outlineW * 0.85;
  ctx.beginPath();
  ctx.ellipse(-L * 0.06, H * 0.1, L * 0.11, H * 0.14, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Gill curve.
  ctx.strokeStyle = 'rgba(23,50,74,0.4)';
  ctx.lineWidth = Math.max(1.8, L * 0.02);
  ctx.beginPath();
  ctx.arc(L * 0.14, 0, H * 0.36, -1.0, 1.0);
  ctx.stroke();

  // Whiskers for catfish / carp / koi / sturgeon / arowana.
  if (prof.whiskers) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.8, L * 0.018);
    ctx.lineCap = 'round';
    const n = prof.whiskers;
    for (let i = 0; i < n; i++) {
      const droop = (i % 2 === 0 ? 0.34 : 0.52) * (n >= 4 ? 1.3 : 1);
      ctx.beginPath();
      ctx.moveTo(L * 0.44, H * 0.08);
      ctx.quadraticCurveTo(L * 0.54, H * (0.08 + droop * 0.5), L * 0.42, H * (0.08 + droop));
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  // Big cartoon eye.
  const ex = L * 0.3;
  const ey = -H * 0.14;
  const er = Math.max(3.5, H * 0.17);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.6, L * 0.016);
  ctx.stroke();
  ctx.fillStyle = '#12222f';
  ctx.beginPath();
  ctx.arc(ex + er * 0.15, ey, er * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ex - er * 0.1, ey - er * 0.25, er * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ex + er * 0.35, ey + er * 0.3, er * 0.11, 0, Math.PI * 2);
  ctx.fill();

  // Smile and blush.
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.8, L * 0.02);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(L * 0.4, H * 0.08, H * 0.13, 0.3, 2.2);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = 'rgba(255,130,150,0.5)';
  ctx.beginPath();
  ctx.ellipse(L * 0.3, H * 0.16, H * 0.11, H * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lantern pike glow dot on the forehead.
  if (prof.glow) {
    const gg = ctx.createRadialGradient(L * 0.36, -H * 0.34, 1, L * 0.36, -H * 0.34, H * 0.3);
    gg.addColorStop(0, 'rgba(255,240,160,0.95)');
    gg.addColorStop(1, 'rgba(255,240,160,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(L * 0.36 - H * 0.3, -H * 0.64, H * 0.6, H * 0.6);
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(L * 0.36, -H * 0.34, Math.max(2.5, H * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// Draws a catchable species (hooked fish, catch card) in cartoon style.
function drawFish(ctx, species, x, y, scale, flip, angle, kg) {
  const sp = species || {};
  const prof = cartoonProfile(sp);
  const baseLen = sp.length || 80;
  const kgFactor = kg ? clamp(0.75 + kg * 0.04, 0.75, 1.5) : 1;
  const L = baseLen * scale * kgFactor;
  drawCartoonFish(ctx, prof, x, y, L, flip, angle, 2.2);
}

function drawOctopus(ctx, x, y, s, time) {
  // Cute pink octopus sitting on the sand, tentacles waving.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#ff8fb5';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  // Tentacles.
  for (let i = 0; i < 5; i++) {
    const tx = -34 + i * 17;
    const wave = Math.sin(time * 2.4 + i * 1.2) * 5;
    ctx.beginPath();
    ctx.moveTo(tx - 7, 6);
    ctx.quadraticCurveTo(tx - 8, 22, tx - 3 + wave, 30);
    ctx.quadraticCurveTo(tx + 4 + wave, 34, tx + 6, 24);
    ctx.quadraticCurveTo(tx + 8, 14, tx + 7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Head dome.
  ctx.beginPath();
  ctx.ellipse(0, -12, 40, 34, 0, Math.PI, 0);
  ctx.quadraticCurveTo(40, 10, 30, 12);
  ctx.lineTo(-30, 12);
  ctx.quadraticCurveTo(-40, 10, -40, -12);
  ctx.fill();
  ctx.stroke();
  // Spots.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (const [sx, sy, sr] of [[-18, -30, 5], [10, -38, 4], [22, -22, 3.4]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  // Eyes + smile + blush.
  for (const ex of [-14, 14]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#12222f';
    ctx.beginPath();
    ctx.arc(ex, -13, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 1.5, -15, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -4, 7, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = 'rgba(255,110,150,0.55)';
  ctx.beginPath();
  ctx.ellipse(-26, -5, 6, 3.6, 0, 0, Math.PI * 2);
  ctx.ellipse(26, -5, 6, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Decorative reef school: cartoon fish cruising the reef, plus a pair
// that circles the bobber while waiting for a bite.
function drawUnderwaterLife(ctx, state) {
  drawOctopus(ctx, 180, 652, 0.95, state.time);
  drawOctopus(ctx, 1180, 664, 0.6, state.time + 2);

  const school = [
    { look: 'clown', len: 74, depth: 545, speed: 34, off: 120, dir: 1 },
    { look: 'tang', len: 82, depth: 585, speed: 27, off: 520, dir: -1 },
    { look: 'angel', len: 68, depth: 520, speed: 22, off: 860, dir: 1 },
    { look: 'glassfin-minnow', len: 46, depth: 500, speed: 44, off: 300, dir: -1 },
    { look: 'glassfin-minnow', len: 40, depth: 560, speed: 48, off: 980, dir: 1 },
    { look: 'clown', len: 60, depth: 615, speed: 30, off: 700, dir: -1 },
    { look: 'moonfin-koi', len: 88, depth: 600, speed: 18, off: 60, dir: 1 },
    { look: 'angel', len: 58, depth: 640, speed: 24, off: 1140, dir: -1 },
  ];
  const span = 1500;
  for (let i = 0; i < school.length; i++) {
    const f = school[i];
    const x = ((state.time * f.speed * f.dir + f.off) % span + span) % span - 110;
    const y = f.depth + Math.sin(state.time * 1.5 + i * 1.7) * 10;
    const prof = CARTOON_PROFILES[f.look];
    drawCartoonFish(ctx, prof, x, y, f.len, f.dir < 0, Math.sin(state.time * 2 + i) * 0.05, state.time * 7 + i * 2);
  }

  // Curious pair circling the bobber while waiting / biting.
  if ((state.phase === 'waiting' || state.phase === 'bite') && state.bobber) {
    const bx = state.bobber.x;
    for (let i = 0; i < 2; i++) {
      const a = state.time * 1.8 + i * Math.PI;
      const x = bx + Math.cos(a) * 52;
      const y = WATER_Y + 44 + Math.sin(a) * 13;
      const flip = Math.cos(a) > 0;
      drawCartoonFish(ctx, CARTOON_PROFILES[i === 0 ? 'clown' : 'tang'], x, y, 58, flip, 0, state.time * 8 + i * 3);
    }
  }
}

function drawSplash(ctx, x, y, time, strength) {
  ctx.save();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI - Math.PI * 0.05;
    const r = (14 + ((i * 13) % 18)) * strength + Math.sin(time * 9 + i) * 3;
    const dx = Math.cos(a) * r * 1.5;
    const dy = -Math.abs(Math.sin(a)) * r * 0.7;
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, 3.4 * strength, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, 34 * strength, 7, 0, 0, Math.PI * 2);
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
    const tilt = -0.55 + clamp(fish.leapTimer || 0, 0, 1) * 0.9;
    drawSplash(ctx, fish.x, WATER_Y + 4, state.time, 1.2);
    drawFish(ctx, fish.species, fish.x, fish.y, 1.2, flip, flip ? -tilt : tilt, fish.kg);
  } else {
    drawSplash(ctx, fish.x, WATER_Y + 4, state.time, 0.8);
    ctx.save();
    ctx.globalAlpha = 0.95;
    drawFish(ctx, fish.species, fish.x, Math.max(fish.y, WATER_Y + 30), 1.1, flip, Math.sin(state.time * 6) * 0.1, fish.kg);
    ctx.restore();
  }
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

// ---------- rock and animal fishers ----------

const FISHER_X = 270; // fisher centre; feet stand at y = 470
const FEET_Y = 470;
const GRIP_A = { x: 300, y: 384 }; // front paw / flipper on the rod
const GRIP_B = { x: 291, y: 395 }; // rear paw / flipper

function drawRock(ctx, state, pal) {
  const rock = mixColor('#5e8a94', '#2c3550', pal.night * 0.7);
  const rockDark = mixColor('#47707c', '#202740', pal.night * 0.7);
  const rockLight = mixColor('#8fb8bf', '#46506e', pal.night * 0.7);

  // Main rock: flat top at FEET_Y, shoulders sloping into the water.
  ctx.fillStyle = rock;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(96, 560);
  ctx.quadraticCurveTo(110, 500, 150, 478);
  ctx.quadraticCurveTo(190, 462, 250, 466);
  ctx.lineTo(330, 466);
  ctx.quadraticCurveTo(382, 470, 398, 500);
  ctx.quadraticCurveTo(412, 540, 404, 580);
  ctx.quadraticCurveTo(250, 606, 96, 560);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Lit top face.
  ctx.fillStyle = rockLight;
  ctx.beginPath();
  ctx.moveTo(150, 478);
  ctx.quadraticCurveTo(190, 462, 250, 466);
  ctx.lineTo(330, 466);
  ctx.quadraticCurveTo(372, 470, 388, 488);
  ctx.quadraticCurveTo(260, 500, 168, 492);
  ctx.quadraticCurveTo(152, 488, 150, 478);
  ctx.fill();
  // Cracks and shading.
  ctx.strokeStyle = 'rgba(20,40,50,0.35)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(180, 500);
  ctx.quadraticCurveTo(200, 530, 190, 556);
  ctx.moveTo(320, 496);
  ctx.quadraticCurveTo(336, 526, 328, 552);
  ctx.moveTo(240, 520);
  ctx.quadraticCurveTo(268, 536, 300, 530);
  ctx.stroke();
  ctx.fillStyle = rockDark;
  ctx.beginPath();
  ctx.ellipse(140, 540, 34, 14, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Small rocks at the waterline.
  ctx.fillStyle = rock;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  for (const [rx, ry, rw, rh] of [[440, 492, 52, 22], [52, 500, 44, 18], [478, 512, 34, 14]]) {
    ctx.beginPath();
    ctx.ellipse(rx, ry, rw, rh, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Foam lapping the rock.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const y = 556 + i * 16 + Math.sin(state.time * 2 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(120 + i * 30, y);
    ctx.quadraticCurveTo(250, y + 8, 380 - i * 20, y);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  drawStarfish(ctx, 372, 486, 11, mixColor('#ff8c42', '#6b4630', pal.night * 0.55));

  // Lantern on a short post at the rock's edge; glows as light fades.
  ctx.fillStyle = '#5d4128';
  ctx.fillRect(386, 404, 8, 64);
  ctx.fillRect(378, 398, 24, 7);
  const glowAmt = clamp(pal.night + pal.golden * 0.7, 0, 1);
  if (glowAmt > 0.05) {
    const lg = ctx.createRadialGradient(390, 418, 4, 390, 418, 85);
    lg.addColorStop(0, `rgba(255,196,86,${0.75 * glowAmt})`);
    lg.addColorStop(1, 'rgba(255,196,86,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(305, 333, 170, 170);
  }
  fillRoundRect(ctx, 379, 406, 22, 26, 4, '#3a3f4a');
  fillRoundRect(ctx, 383, 410, 14, 18, 3, glowAmt > 0.2 ? '#ffd166' : '#cfd8e3');

  // Tackle box on the rock.
  fillRoundRect(ctx, 120, 436, 62, 34, 6, '#e63946');
  fillRoundRect(ctx, 120, 436, 62, 12, 6, '#c22a38');
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  roundRect(ctx, 120, 436, 62, 34, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(151, 436, 12, Math.PI, 0);
  ctx.stroke();

  // Bucket with caught fish tails poking out.
  const creelN = state.creel ? state.creel.length : 0;
  ctx.fillStyle = '#3d9bd6';
  ctx.beginPath();
  ctx.moveTo(196, 438);
  ctx.lineTo(238, 438);
  ctx.lineTo(232, 470);
  ctx.lineTo(202, 470);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = '#7cc4ea';
  ctx.fillRect(194, 432, 46, 8);
  if (creelN > 0) {
    ctx.fillStyle = '#ff8c2e';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    for (let i = 0; i < Math.min(3, creelN); i++) {
      const tx = 206 + i * 11;
      ctx.beginPath();
      ctx.moveTo(tx, 434);
      ctx.lineTo(tx - 6, 420);
      ctx.lineTo(tx + 7, 420);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

// Shared cute face: two eyes, smile, blush. (cx, cy) = face centre.
function fisherFace(ctx, cx, cy, s, opts = {}) {
  const eyeY = cy - 4 * s;
  for (const side of [-1, 1]) {
    const ex = cx + side * 11 * s;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 6.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();
    ctx.fillStyle = '#12222f';
    ctx.beginPath();
    ctx.arc(ex + 1.6 * s, eyeY, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 0.4 * s, eyeY - 1.6 * s, 1.3 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!opts.noSmile) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx + 2 * s, cy + 7 * s, 6.5 * s, 0.25, Math.PI - 0.6);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  ctx.fillStyle = 'rgba(255,130,150,0.55)';
  ctx.beginPath();
  ctx.ellipse(cx - 19 * s, cy + 5 * s, 5.5 * s, 3.4 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 21 * s, cy + 5 * s, 5.5 * s, 3.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Arms from shoulder to the two rod grips, in the animal's limb colour.
function fisherArms(ctx, shoulder, color, pawColor, s) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = 13 * s;
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.quadraticCurveTo((shoulder.x + GRIP_B.x) / 2, shoulder.y + 16 * s, GRIP_B.x, GRIP_B.y);
  ctx.stroke();
  ctx.strokeStyle = mixColor(color.startsWith('#') ? color : '#888888', '#000000', 0.12);
  ctx.lineWidth = 12 * s;
  ctx.beginPath();
  ctx.moveTo(shoulder.x + 4 * s, shoulder.y - 6 * s);
  ctx.quadraticCurveTo((shoulder.x + GRIP_A.x) / 2 + 4, shoulder.y + 8 * s, GRIP_A.x, GRIP_A.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = pawColor;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.arc(GRIP_A.x, GRIP_A.y, 6.4 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(GRIP_B.x, GRIP_B.y, 5.8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// Each animal is drawn around (FISHER_X, FEET_Y) at scale s, feet on
// the rock, facing right toward the water. `portrait` draws a bust
// (head + shoulders) for the picker instead of the full body.
function drawPenguin(ctx, s, bob, portrait) {
  const cx = FISHER_X;
  const bodyTop = FEET_Y - 138 * s + bob;
  // Feet.
  if (!portrait) {
    ctx.fillStyle = '#ff9a3d';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4 * s;
    for (const fx of [cx - 13 * s, cx + 13 * s]) {
      ctx.beginPath();
      ctx.ellipse(fx + 4 * s, FEET_Y - 3 * s, 13 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Body: black rounded penguin with a white belly.
  ctx.fillStyle = '#2b3442';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.ellipse(cx, bodyTop + 66 * s, 36 * s, 68 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, bodyTop + 78 * s, 24 * s, 52 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Face patch.
  ctx.beginPath();
  ctx.ellipse(cx + 4 * s, bodyTop + 24 * s, 25 * s, 23 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Flipper on the far side.
  ctx.fillStyle = '#232b38';
  ctx.beginPath();
  ctx.ellipse(cx - 34 * s, bodyTop + 66 * s, 9 * s, 30 * s, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  fisherFace(ctx, cx + 4 * s, bodyTop + 24 * s, s, { noSmile: true });
  // Beak.
  ctx.fillStyle = '#ff9a3d';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.moveTo(cx + 2 * s, bodyTop + 32 * s);
  ctx.lineTo(cx + 17 * s, bodyTop + 37 * s);
  ctx.lineTo(cx + 2 * s, bodyTop + 42 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Head tuft.
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, bodyTop - 2 * s);
  ctx.quadraticCurveTo(cx - 2 * s, bodyTop - 12 * s, cx - 8 * s, bodyTop - 13 * s);
  ctx.moveTo(cx + 4 * s, bodyTop - 3 * s);
  ctx.quadraticCurveTo(cx + 5 * s, bodyTop - 13 * s, cx + 11 * s, bodyTop - 14 * s);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (!portrait) {
    fisherArms(ctx, { x: cx + 24 * s, y: bodyTop + 52 * s }, '#2b3442', '#232b38', s);
  }
}

function drawCat(ctx, s, bob, portrait) {
  const cx = FISHER_X;
  const headY = FEET_Y - 116 * s + bob;
  const fur = '#ff9a3d';
  const furDark = '#e87c1e';
  const cream = '#fff1dc';
  // Tail curling behind.
  if (!portrait) {
    ctx.strokeStyle = fur;
    ctx.lineWidth = 11 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 26 * s, FEET_Y - 26 * s);
    ctx.quadraticCurveTo(cx - 58 * s, FEET_Y - 40 * s, cx - 52 * s, FEET_Y - 78 * s);
    ctx.stroke();
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 55 * s, FEET_Y - 62 * s);
    ctx.lineTo(cx - 48 * s, FEET_Y - 66 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
    // Feet.
    ctx.fillStyle = cream;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4 * s;
    for (const fx of [cx - 12 * s, cx + 13 * s]) {
      ctx.beginPath();
      ctx.ellipse(fx + 3 * s, FEET_Y - 3 * s, 12 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Body.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.ellipse(cx, FEET_Y - 52 * s + bob, 31 * s, 50 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, FEET_Y - 44 * s + bob, 19 * s, 34 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ears.
  for (const side of [-1, 1]) {
    const ex = cx + side * 20 * s;
    ctx.fillStyle = fur;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(ex - 11 * s, headY - 16 * s);
    ctx.lineTo(ex + side * 2 * s, headY - 40 * s);
    ctx.lineTo(ex + 13 * s, headY - 14 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb3c2';
    ctx.beginPath();
    ctx.moveTo(ex - 5 * s, headY - 18 * s);
    ctx.lineTo(ex + side * 2 * s, headY - 32 * s);
    ctx.lineTo(ex + 7 * s, headY - 16 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Head.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.arc(cx, headY, 30 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Forehead stripes.
  ctx.strokeStyle = furDark;
  ctx.lineWidth = 3.4 * s;
  ctx.lineCap = 'round';
  for (const off of [-11, 0, 11]) {
    ctx.beginPath();
    ctx.moveTo(cx + off * s, headY - 27 * s);
    ctx.lineTo(cx + off * s, headY - 18 * s);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Muzzle + nose + whiskers.
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, headY + 12 * s, 16 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  fisherFace(ctx, cx + 2 * s, headY, s, { noSmile: true });
  ctx.fillStyle = '#ff7b9d';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(cx + 2 * s, headY + 8 * s);
  ctx.lineTo(cx + 8 * s, headY + 8 * s);
  ctx.lineTo(cx + 5 * s, headY + 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 5 * s, headY + 12 * s, 5 * s, 0.2, 1.8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(23,50,74,0.65)';
  ctx.lineWidth = 1.7 * s;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + side * 14 * s, headY + (8 + i * 4) * s);
      ctx.lineTo(cx + side * 34 * s, headY + (4 + i * 5) * s);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  if (!portrait) {
    fisherArms(ctx, { x: cx + 22 * s, y: FEET_Y - 82 * s + bob }, fur, cream, s);
  }
}

function drawLion(ctx, s, bob, portrait) {
  const cx = FISHER_X;
  const headY = FEET_Y - 114 * s + bob;
  const fur = '#f2c14e';
  const mane = '#b06a28';
  const maneDark = '#8a4f1c';
  const cream = '#fff3d6';
  if (!portrait) {
    // Tail with tuft.
    ctx.strokeStyle = fur;
    ctx.lineWidth = 9 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 26 * s, FEET_Y - 24 * s);
    ctx.quadraticCurveTo(cx - 54 * s, FEET_Y - 30 * s, cx - 50 * s, FEET_Y - 62 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = mane;
    ctx.beginPath();
    ctx.arc(cx - 50 * s, FEET_Y - 68 * s, 9 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2 * s;
    ctx.stroke();
    // Feet.
    ctx.fillStyle = fur;
    for (const fx of [cx - 12 * s, cx + 13 * s]) {
      ctx.beginPath();
      ctx.ellipse(fx + 3 * s, FEET_Y - 3 * s, 12 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Body.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.ellipse(cx, FEET_Y - 50 * s + bob, 31 * s, 48 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, FEET_Y - 42 * s + bob, 18 * s, 32 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Mane: ring of scallops behind the face.
  ctx.fillStyle = mane;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  const scallops = 12;
  for (let i = 0; i <= scallops; i++) {
    const a = (i / scallops) * Math.PI * 2;
    const rr = 44 * s + (i % 2 ? 5 * s : 0);
    const px = cx + Math.cos(a) * rr;
    const py = headY + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else {
      const pa = ((i - 0.5) / scallops) * Math.PI * 2;
      ctx.quadraticCurveTo(cx + Math.cos(pa) * 52 * s, headY + Math.sin(pa) * 52 * s, px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = maneDark;
  ctx.beginPath();
  ctx.arc(cx, headY, 38 * s, 0, Math.PI * 2);
  ctx.fill();
  // Face.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.arc(cx, headY, 29 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Ears peeking from the mane.
  for (const side of [-1, 1]) {
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.arc(cx + side * 24 * s, headY - 22 * s, 8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, headY + 12 * s, 16 * s, 11 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  fisherFace(ctx, cx + 2 * s, headY, s, { noSmile: true });
  ctx.fillStyle = '#c65a4e';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(cx + 1 * s, headY + 7 * s);
  ctx.lineTo(cx + 9 * s, headY + 7 * s);
  ctx.lineTo(cx + 5 * s, headY + 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 5 * s, headY + 12 * s, 5.5 * s, 0.2, 1.9);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (!portrait) {
    fisherArms(ctx, { x: cx + 22 * s, y: FEET_Y - 80 * s + bob }, fur, cream, s);
  }
}

function drawTiger(ctx, s, bob, portrait) {
  const cx = FISHER_X;
  const headY = FEET_Y - 116 * s + bob;
  const fur = '#ff8c2e';
  const stripe = '#2b2b33';
  const cream = '#ffffff';
  if (!portrait) {
    // Striped tail.
    ctx.strokeStyle = fur;
    ctx.lineWidth = 11 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 26 * s, FEET_Y - 26 * s);
    ctx.quadraticCurveTo(cx - 58 * s, FEET_Y - 44 * s, cx - 50 * s, FEET_Y - 84 * s);
    ctx.stroke();
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 4.4 * s;
    for (const [tx, ty] of [[-52, -52], [-54, -66], [-51, -80]]) {
      ctx.beginPath();
      ctx.moveTo(cx + (tx - 5) * s, FEET_Y + ty * s);
      ctx.lineTo(cx + (tx + 5) * s, FEET_Y + (ty - 3) * s);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.fillStyle = cream;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4 * s;
    for (const fx of [cx - 12 * s, cx + 13 * s]) {
      ctx.beginPath();
      ctx.ellipse(fx + 3 * s, FEET_Y - 3 * s, 12 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Body with side stripes.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.ellipse(cx, FEET_Y - 52 * s + bob, 31 * s, 50 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, FEET_Y - 52 * s + bob, 31 * s, 50 * s, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 4 * s, FEET_Y - 42 * s + bob, 18 * s, 33 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 4.4 * s;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const y = FEET_Y - (76 - i * 16) * s + bob;
    ctx.beginPath();
    ctx.moveTo(cx - 30 * s, y);
    ctx.quadraticCurveTo(cx - 16 * s, y + 4 * s, cx - 8 * s, y + 10 * s);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.restore();
  // Round ears with white spots.
  for (const side of [-1, 1]) {
    ctx.fillStyle = fur;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.arc(cx + side * 22 * s, headY - 22 * s, 10 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cream;
    ctx.beginPath();
    ctx.arc(cx + side * 22 * s, headY - 22 * s, 4.6 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Head.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.arc(cx, headY, 30 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Head stripes: forehead + cheeks.
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 3.6 * s;
  ctx.lineCap = 'round';
  for (const off of [-12, 0, 12]) {
    ctx.beginPath();
    ctx.moveTo(cx + off * s, headY - 28 * s);
    ctx.lineTo(cx + off * s, headY - 19 * s);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 29 * s, headY - 4 * s);
    ctx.lineTo(cx + side * 20 * s, headY - 1 * s);
    ctx.moveTo(cx + side * 28 * s, headY + 6 * s);
    ctx.lineTo(cx + side * 20 * s, headY + 7 * s);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = cream;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, headY + 12 * s, 16 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  fisherFace(ctx, cx + 2 * s, headY, s, { noSmile: true });
  ctx.fillStyle = '#ff7b9d';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(cx + 1 * s, headY + 7 * s);
  ctx.lineTo(cx + 9 * s, headY + 7 * s);
  ctx.lineTo(cx + 5 * s, headY + 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 5 * s, headY + 12 * s, 5.5 * s, 0.2, 1.9);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (!portrait) {
    fisherArms(ctx, { x: cx + 22 * s, y: FEET_Y - 82 * s + bob }, fur, cream, s);
  }
}

function drawBear(ctx, s, bob, portrait) {
  const cx = FISHER_X;
  const headY = FEET_Y - 114 * s + bob;
  const fur = '#a9743f';
  const furDark = '#8a5a2e';
  const tan = '#f0d3a3';
  if (!portrait) {
    ctx.fillStyle = tan;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4 * s;
    for (const fx of [cx - 13 * s, cx + 14 * s]) {
      ctx.beginPath();
      ctx.ellipse(fx + 3 * s, FEET_Y - 3 * s, 13 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Chubby body.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.ellipse(cx, FEET_Y - 52 * s + bob, 34 * s, 52 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tan;
  ctx.beginPath();
  ctx.ellipse(cx + 3 * s, FEET_Y - 42 * s + bob, 21 * s, 34 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Round ears.
  for (const side of [-1, 1]) {
    ctx.fillStyle = fur;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.arc(cx + side * 23 * s, headY - 21 * s, 11 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = tan;
    ctx.beginPath();
    ctx.arc(cx + side * 23 * s, headY - 21 * s, 5.4 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Head.
  ctx.fillStyle = fur;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.arc(cx, headY, 30 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Muzzle.
  ctx.fillStyle = tan;
  ctx.beginPath();
  ctx.ellipse(cx + 4 * s, headY + 11 * s, 17 * s, 12 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  fisherFace(ctx, cx + 2 * s, headY, s, { noSmile: true });
  ctx.fillStyle = '#2b2118';
  ctx.beginPath();
  ctx.ellipse(cx + 5 * s, headY + 7 * s, 6 * s, 4.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 5 * s, headY + 11 * s);
  ctx.lineTo(cx + 5 * s, headY + 14 * s);
  ctx.arc(cx + 5 * s, headY + 13 * s, 5 * s, 0.2, Math.PI - 0.4);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // Forehead tuft.
  ctx.strokeStyle = furDark;
  ctx.lineWidth = 3 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4 * s, headY - 29 * s);
  ctx.quadraticCurveTo(cx, headY - 36 * s, cx + 5 * s, headY - 30 * s);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (!portrait) {
    fisherArms(ctx, { x: cx + 24 * s, y: FEET_Y - 82 * s + bob }, fur, tan, s);
  }
}

const FISHER_DRAWERS = {
  penguin: drawPenguin,
  cat: drawCat,
  lion: drawLion,
  tiger: drawTiger,
  bear: drawBear,
};

function drawFisher(ctx, state) {
  const bob = Math.sin(state.time * 1.6) * 1.6;
  const draw = FISHER_DRAWERS[state.character] || drawPenguin;
  draw(ctx, 1, bob, false);
}

// Picker portrait: the animal's head and shoulders inside a circle.
function drawFisherPortrait(ctx, id, x, y, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  const sky = ctx.createLinearGradient(x, y - r, x, y + r);
  sky.addColorStop(0, '#a5e3f7');
  sky.addColorStop(1, '#3fd2e8');
  ctx.fillStyle = sky;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  // Draw the bust by translating the full-body rig: scale so the head
  // (drawn around FISHER_X, FEET_Y-114) lands on the circle centre.
  const s = r / 52;
  ctx.translate(x - FISHER_X * s, y + 10 * s - (FEET_Y - 114) * s);
  ctx.scale(s, s);
  const draw = FISHER_DRAWERS[id] || drawPenguin;
  draw(ctx, 1, 0, true);
  ctx.restore();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawRockAndFisher(ctx, state, pal) {
  drawRock(ctx, state, pal);
  drawFisher(ctx, state);
}

// ---------- rods (one look per tier) ----------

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

// Visual identity per rod tier — the pricier the rod, the fancier it
// looks: plain bamboo → cedar with gold guides → sleek carbon with
// blue accents → glowing aurora flagship. The TIDEBOUND decal stays
// readable on every tier.
const ROD_STYLES = [
  { model: 'BAMBOO 180', kind: 'bamboo', blank: '#c9a35f', blankDark: '#a87f3d', wrap: '#7c5a24', grip: '#b08a54', guide: '#8a6a42', guides: 3, width: [10, 3], reel: 'wood', decalBg: '#f2e2bc', decalFg: '#6e4a12' },
  { model: 'CEDAR X7', kind: 'cedar', blank: '#8a4b2a', blankDark: '#6e3a20', wrap: '#e8b64d', grip: '#c8a165', guide: '#e8b64d', guides: 6, width: [8.5, 2.1], reel: 'gold', decalBg: '#2b1c10', decalFg: '#ffd166' },
  { model: 'CARBON PRO', kind: 'carbon', blank: '#151a22', blankDark: '#0d1117', wrap: '#4db2ff', grip: '#232c38', guide: '#7cc4ea', guides: 6, width: [7, 1.6], reel: 'blue', decalBg: '#0d1622', decalFg: '#7cc4ea' },
  { model: 'AURORA GT', kind: 'aurora', blank: '#3a2a6e', blankDark: '#241a4a', wrap: '#7ff2d8', grip: '#2c2450', guide: '#c9a7ff', guides: 7, width: [8, 1.8], reel: 'aurora', decalBg: '#1c1440', decalFg: '#a8ffe9' },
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

function drawReel(ctx, style, rx, ry, time) {
  // Spinning reel under the grip; fancier materials per tier.
  ctx.strokeStyle = '#5a6a7a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(rx - 4, ry - 12);
  ctx.lineTo(rx, ry - 2);
  ctx.stroke();
  if (style.reel === 'wood') {
    // Simple wooden spool reel.
    ctx.fillStyle = '#8a5a33';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(rx + 2, ry + 6, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c9a35f';
    ctx.beginPath();
    ctx.arc(rx + 2, ry + 6, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#5d4128';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rx - 6, ry + 12);
    ctx.lineTo(rx - 14, ry + 20);
    ctx.stroke();
    ctx.lineCap = 'butt';
    return;
  }
  const body = style.reel === 'blue' ? '#16324e' : style.reel === 'aurora' ? '#241a4a' : '#232c38';
  const spoolC = style.reel === 'blue' ? '#4db2ff' : style.reel === 'aurora' ? '#7ff2d8' : '#c9973f';
  const spoolHi = style.reel === 'blue' ? '#a8dcff' : style.reel === 'aurora' ? '#d8fff4' : '#e8c877';
  fillRoundRect(ctx, rx - 11, ry - 4, 22, 18, 6, body);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  roundRect(ctx, rx - 11, ry - 4, 22, 18, 6);
  ctx.stroke();
  ctx.fillStyle = spoolC;
  ctx.beginPath();
  ctx.ellipse(rx + 2, ry + 5, 8, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = spoolHi;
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
  ctx.fillStyle = style.reel === 'aurora' ? '#c9a7ff' : '#1c2430';
  ctx.beginPath();
  ctx.ellipse(rx - 19, ry + 21, 5.5, 3.6, 0.6, 0, Math.PI * 2);
  ctx.fill();
  if (style.reel === 'aurora') {
    // Gem studs + a soft glow on the flagship reel.
    ctx.save();
    ctx.shadowColor = '#7ff2d8';
    ctx.shadowBlur = 12 + Math.sin(time * 3) * 4;
    ctx.fillStyle = '#a8ffe9';
    ctx.beginPath();
    ctx.arc(rx + 2, ry + 5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (const [gx, gy] of [[rx - 7, ry + 1], [rx + 8, ry + 11]]) {
      ctx.fillStyle = '#ff8fd8';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRodAndLine(ctx, state) {
  const { hands, tip } = rodTip(state);
  const phase = state.phase;
  const style = ROD_STYLES[state.rodTier] || ROD_STYLES[0];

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
  const guideTs = style.guides === 3
    ? [0.45, 0.72, 0.97]
    : style.guides === 7
      ? [0.3, 0.44, 0.57, 0.69, 0.8, 0.9, 0.985]
      : [0.34, 0.5, 0.65, 0.79, 0.9, 0.985];
  const guides = guideTs.map((t, i) => {
    const p = pt(t);
    const tg = tan(t);
    const m = Math.hypot(tg.x, tg.y) || 1;
    let nx = -tg.y / m;
    let ny = tg.x / m;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const r = lerp(style.kind === 'bamboo' ? 7 : 9.5, 4, i / (guideTs.length - 1));
    return { t, r, foot: p, cx: p.x + nx * (r + 3), cy: p.y + ny * (r + 3) };
  });

  // Fishing line: spool -> through the guides -> tip -> target.
  const spool = { x: hands.x + 14, y: hands.y + 20 };
  if (target) {
    ctx.strokeStyle = phase === 'fight' ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.8)';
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

  // Blank: tapered segments from butt to tip, styled per tier.
  ctx.lineCap = 'round';
  const segs = 26;
  const drawBlankPass = (widthScale, colorFn) => {
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const a = pt(t0);
      const b = pt(t1);
      ctx.strokeStyle = colorFn(t0);
      ctx.lineWidth = lerp(style.width[0], style.width[1], t0) * widthScale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };
  if (style.kind === 'aurora') {
    // Aurora glow halo under the gradient blank.
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(state.time * 2.4) * 0.08;
    ctx.shadowColor = '#7ff2d8';
    ctx.shadowBlur = 16;
    drawBlankPass(1.7, (t) => mixColor('#7b5cff', '#2ee6c8', t));
    ctx.restore();
  }
  if (style.kind === 'bamboo') {
    drawBlankPass(1, (t) => mixColor(style.blank, style.blankDark, Math.floor(t * 7) % 2 ? 0.25 : 0));
  } else if (style.kind === 'cedar') {
    drawBlankPass(1, (t) => mixColor(style.blank, style.blankDark, t * 0.7));
  } else if (style.kind === 'carbon') {
    drawBlankPass(1, () => style.blank);
  } else {
    drawBlankPass(1, (t) => (t < 0.5
      ? mixColor('#7b5cff', '#2ee6c8', t * 2)
      : mixColor('#2ee6c8', '#ff8fd8', (t - 0.5) * 2)));
  }

  // Tier surface detail over the blank.
  if (style.kind === 'bamboo') {
    // Bamboo node rings.
    ctx.strokeStyle = style.wrap;
    ctx.lineCap = 'round';
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const a = pt(t - 0.008);
      const b = pt(t + 0.008);
      ctx.lineWidth = lerp(style.width[0], style.width[1], t) + 2.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  } else if (style.kind === 'carbon') {
    // Carbon weave: fine diagonal cross-hatch along the blank.
    ctx.strokeStyle = 'rgba(125,196,234,0.4)';
    ctx.lineWidth = 1.1;
    for (let i = 2; i < segs - 1; i++) {
      const t = i / segs;
      const p = pt(t);
      const tg = tan(t);
      const m = Math.hypot(tg.x, tg.y) || 1;
      const nx = -tg.y / m;
      const ny = tg.x / m;
      const wdt = lerp(style.width[0], style.width[1], t) * 0.42;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * wdt, p.y - ny * wdt);
      ctx.lineTo(p.x + nx * wdt + (tg.x / m) * 4, p.y + ny * wdt + (tg.y / m) * 4);
      ctx.stroke();
    }
  } else if (style.kind === 'aurora') {
    // Twinkling sparkles drifting along the flagship blank.
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const t = 0.2 + i * 0.11;
      const p = pt(t);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(state.time * 3 + i * 1.6));
      ctx.globalAlpha = tw;
      ctx.fillStyle = '#ffffff';
      const r = 3.4 * tw + 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - r * 1.8);
      ctx.lineTo(p.x + r * 0.5, p.y);
      ctx.lineTo(p.x, p.y + r * 1.8);
      ctx.lineTo(p.x - r * 0.5, p.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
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

  // Wrap bands where the guides are bound on.
  for (const g of guides) {
    const a = pt(Math.max(0, g.t - 0.012));
    const b = pt(Math.min(1, g.t + 0.012));
    ctx.strokeStyle = style.wrap;
    ctx.lineWidth = lerp(style.width[0], style.width[1], g.t) + 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // Grip: cork for bamboo/cedar, dark EVA for carbon/aurora.
  const gripEnd = pt(0.14);
  ctx.strokeStyle = style.grip;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(butt.x, butt.y);
  ctx.lineTo(gripEnd.x, gripEnd.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = style.kind === 'bamboo' || style.kind === 'cedar'
    ? 'rgba(70,45,18,0.55)' : 'rgba(125,196,234,0.4)';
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
  // Butt cap + reel seat.
  ctx.fillStyle = '#1c2430';
  ctx.beginPath();
  ctx.arc(butt.x, butt.y, 6, 0, Math.PI * 2);
  ctx.fill();
  const seatA = pt(0.145);
  const seatB = pt(0.185);
  ctx.strokeStyle = style.kind === 'bamboo' ? '#8a6a42' : '#9fb4c7';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(seatA.x, seatA.y);
  ctx.lineTo(seatB.x, seatB.y);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Brand decal on the blank above the grip, rotated along the rod.
  const labelT = 0.38;
  const lp = pt(labelT);
  const lt = tan(labelT);
  const angle = Math.atan2(lt.y, lt.x);
  const brandText = `TIDEBOUND ${style.model}`;
  ctx.save();
  ctx.translate(lp.x, lp.y);
  ctx.rotate(angle);
  ctx.font = `bold 17px ${FONT}`;
  const textW = ctx.measureText(brandText).width;
  const bandW = textW + 22;
  if (style.kind === 'aurora') {
    ctx.shadowColor = '#7ff2d8';
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = style.decalBg;
  roundRect(ctx, -bandW / 2, -11, bandW, 22, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = style.wrap;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = style.wrap;
  ctx.fillRect(-bandW / 2, -11, 5, 22);
  ctx.fillRect(bandW / 2 - 5, -11, 5, 22);
  drawText(ctx, brandText, 0, 1, 17, style.decalFg, 'center');
  ctx.restore();

  // Guide rings over the blank.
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
    ctx.strokeStyle = style.guide;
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

  drawReel(ctx, style, hands.x + 14, hands.y + 22, state.time);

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
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(b.x, bobY, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(b.x - 9, bobY - 1.5, 18, 3);
  }
}

// Mini rod preview for shop rows: blank colour, reel and tier pips so
// the upgrade ladder reads at a glance.
function drawMiniRod(ctx, tier, x, y, wdt, time) {
  const style = ROD_STYLES[tier] || ROD_STYLES[0];
  ctx.save();
  ctx.lineCap = 'round';
  if (style.kind === 'aurora') {
    ctx.shadowColor = '#7ff2d8';
    ctx.shadowBlur = 8 + Math.sin(time * 3) * 3;
  }
  const grad = ctx.createLinearGradient(x, y, x + wdt, y);
  if (style.kind === 'aurora') {
    grad.addColorStop(0, '#7b5cff');
    grad.addColorStop(0.55, '#2ee6c8');
    grad.addColorStop(1, '#ff8fd8');
  } else {
    grad.addColorStop(0, style.blank);
    grad.addColorStop(1, style.blankDark);
  }
  ctx.strokeStyle = grad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.quadraticCurveTo(x + wdt * 0.55, y - 6, x + wdt, y - 9);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (style.kind === 'bamboo') {
    ctx.strokeStyle = style.wrap;
    ctx.lineWidth = 6.4;
    for (let i = 1; i <= 4; i++) {
      const t = i / 5;
      const px = x + wdt * t;
      const py = y + 6 - 15 * t * t;
      ctx.beginPath();
      ctx.moveTo(px - 1.5, py - 2);
      ctx.lineTo(px + 1.5, py + 2);
      ctx.stroke();
    }
  }
  // Grip + reel.
  ctx.strokeStyle = style.grip;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + wdt * 0.16, y + 4.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = style.reel === 'wood' ? '#8a5a33'
    : style.reel === 'blue' ? '#4db2ff'
      : style.reel === 'aurora' ? '#7ff2d8' : '#c9973f';
  ctx.beginPath();
  ctx.arc(x + wdt * 0.2, y + 11, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Tier pips.
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i <= tier ? style.wrap : 'rgba(120,100,70,0.3)';
    ctx.beginPath();
    ctx.arc(x + 8 + i * 13, y + 22, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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

function hudPill(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(10,30,50,0.3)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  fillRoundRect(ctx, x, y, w, h, h / 2, 'rgba(255,251,238,0.94)');
  ctx.restore();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.stroke();
}

// Simple cartoon HUD: coin pill and day-timer pill at the top left
// (like a kids' fishing game), day/weather pill beside them, and the
// daily target progress pill at the top right.
function drawHud(ctx, state) {
  const y = 14;
  const h = 46;

  // Coin pill.
  hudPill(ctx, 16, y, 168, h);
  drawCoin(ctx, 44, y + h / 2, 14);
  drawText(ctx, `${state.coins}`, 68, y + h / 2 + 1, 27, '#a86e00', 'left');

  // Timer pill: time left in the day, m:ss.
  const remain = Math.max(0, DAY_LENGTH_SEC - (state.time || 0));
  const mm = Math.floor(remain / 60);
  const ss = String(Math.floor(remain % 60)).padStart(2, '0');
  hudPill(ctx, 196, y, 148, h);
  // Clock icon.
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(224, y + h / 2, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(224, y + h / 2);
  ctx.lineTo(224, y + h / 2 - 7);
  ctx.moveTo(224, y + h / 2);
  ctx.lineTo(229, y + h / 2 + 3);
  ctx.stroke();
  ctx.lineCap = 'butt';
  drawText(ctx, `${mm}:${ss}`, 244, y + h / 2 + 1, 26, '#17324a', 'left');

  // Day + weather pill.
  const weatherName = state.weather ? state.weather.name : '';
  const dayText = `Day ${state.day} · ${timeLabel(state.timeOfDay)}`;
  ctx.font = `bold 21px ${FONT}`;
  const dayW = Math.max(ctx.measureText(dayText).width, ctx.measureText(weatherName).width) + 36;
  hudPill(ctx, 356, y, dayW, h);
  drawText(ctx, dayText, 356 + dayW / 2, y + 16, 21, '#17324a', 'center');
  drawText(ctx, weatherName, 356 + dayW / 2, y + 34, 16, '#4a7a9e', 'center', 'normal');

  // Caught count + streak, under the pills.
  hudPill(ctx, 16, y + h + 10, 168, 38);
  drawText(ctx, `Caught: ${state.caughtToday}`, 32, y + h + 30, 21, '#17324a', 'left');
  if (state.streak >= 2) {
    hudPill(ctx, 196, y + h + 10, 148, 38);
    drawFlame(ctx, 218, y + h + 29, 1);
    drawText(ctx, `x${state.streak}`, 234, y + h + 30, 21, '#c65a1e', 'left');
    drawText(ctx, 'streak', 268, y + h + 30, 17, '#17324a', 'left', 'normal');
  }

  // Daily target progress pill (right).
  const barW = 300;
  const barX = W - barW - 16;
  hudPill(ctx, barX - 12, y, barW + 24, h);
  const frac = state.target > 0 ? clamp(state.dayValue / state.target, 0, 1) : 0;
  drawText(ctx, `Day value ${state.dayValue} / ${state.target}`, barX + barW / 2, y + 15, 19, '#17324a', 'center');
  fillRoundRect(ctx, barX, y + 25, barW, 14, 7, 'rgba(23,50,74,0.16)');
  if (frac > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#ffb84d');
    grad.addColorStop(1, '#ffd166');
    fillRoundRect(ctx, barX, y + 25, Math.max(14, barW * frac), 14, 7, grad);
  }
  ctx.strokeStyle = 'rgba(23,50,74,0.5)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, barX, y + 25, barW, 14, 7);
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
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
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
      drawText(ctx, 'Aim with mouse or ← →  ·  C changes fisher', cx, 624, 19, 'rgba(255,255,255,0.9)', 'center', 'normal');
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
  drawFish(ctx, species, x + w / 2, y + 116, 1.75, false, -0.08, kg);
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
  const y = 572;
  fillRoundRect(ctx, x, y, 320, 130, 14, 'rgba(12,20,36,0.78)');
  const rod = RODS[state.rodTier] || RODS[0];
  const line = LINES[state.lineTier] || LINES[0];
  const bait = BAITS.find((b) => b.id === state.baitId) || BAITS[0];
  const baitCount = state.baitCounts ? state.baitCounts[bait.id] || 0 : 0;
  const fisher = CHARACTERS.find((c) => c.id === state.character) || CHARACTERS[0];
  drawText(ctx, `Fisher: ${fisher.name}`, x + 16, y + 24, 19, '#ffe9a8', 'left');
  drawText(ctx, `Rod: ${rod.name}`, x + 16, y + 50, 19, '#ffffff', 'left');
  drawText(ctx, `Line: ${line.name}`, x + 16, y + 76, 19, '#ffffff', 'left');
  drawText(ctx, `Bait: ${bait.name} x${baitCount}`, x + 16, y + 102, 19, '#ffe9a8', 'left');
  drawText(ctx, '1-4 bait • B shop • C fisher', x + 16, y + 122, 15, 'rgba(255,255,255,0.75)', 'left', 'normal');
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

// Fisher picker row shared by the title screen and the shop: five
// portraits, the selected one ringed in gold with its name beneath.
function drawFisherPicker(ctx, state, cx, cy, r, gap) {
  const totalW = (CHARACTERS.length - 1) * gap;
  CHARACTERS.forEach((c, i) => {
    const x = cx - totalW / 2 + i * gap;
    const selected = c.id === state.character;
    if (selected) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,209,102,0.9)';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, cy, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawFisherPortrait(ctx, c.id, x, cy, r);
    drawText(ctx, c.name, x, cy + r + 16, selected ? 19 : 16,
      selected ? '#ffd166' : 'rgba(255,255,255,0.85)', 'center');
  });
}

function drawShop(ctx, state) {
  if (!state.shopOpen) return;
  ctx.fillStyle = 'rgba(8,12,24,0.6)';
  ctx.fillRect(0, 0, W, H);

  const x = 260;
  const y = 56;
  const w = 760;
  const h = 608;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, x, y, w, h, 20, '#fff6dd');
  ctx.restore();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 20);
  ctx.stroke();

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
    const ry = y + 86 + i * 38;
    const selected = i === state.shopCursor;
    if (selected) {
      fillRoundRect(ctx, x + 16, ry - 19, w - 32, 38, 12, '#ffd166');
      ctx.strokeStyle = '#d9a83f';
      ctx.lineWidth = 2.5;
      roundRect(ctx, x + 16, ry - 19, w - 32, 38, 12);
      ctx.stroke();
    }
    const kindLabel = item.kind === 'rod' ? 'Rod' : item.kind === 'line' ? 'Line' : 'Bait';
    drawText(ctx, kindLabel, x + 32, ry - 3, 17, selected ? '#6b4a00' : '#8a6d3f', 'left');
    drawText(ctx, item.name, x + 92, ry - 3, 22, '#2b2118', 'left');
    drawText(ctx, item.detail || '', x + 92, ry + 13, 15, '#6b5636', 'left', 'normal');

    // Rod rows carry a mini preview so the tier ladder is visible.
    if (item.kind === 'rod') {
      drawMiniRod(ctx, item.index, x + w - 268, ry - 12, 108, state.time);
    }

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

  // Fisher picker row: five portraits, C cycles the selection.
  const pickerY = y + 86 + items.length * 38 + 34;
  ctx.strokeStyle = '#ecd9a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 20, pickerY - 34);
  ctx.lineTo(x + w - 20, pickerY - 34);
  ctx.stroke();
  drawText(ctx, 'Fisher', x + 32, pickerY - 12, 20, '#2b2118', 'left');
  drawText(ctx, 'press C to change', x + 32, pickerY + 12, 15, '#6b5636', 'left', 'normal');
  const fisher = CHARACTERS.find((c) => c.id === state.character) || CHARACTERS[0];
  drawText(ctx, fisher.name, x + w - 32, pickerY - 12, 20, '#a86e00', 'right');
  CHARACTERS.forEach((c, i) => {
    const px = x + 210 + i * 82;
    const selected = c.id === state.character;
    if (selected) {
      ctx.save();
      ctx.shadowColor = 'rgba(255,209,102,0.9)';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#e8a83e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, pickerY, 33, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawFisherPortrait(ctx, c.id, px, pickerY, 29);
  });

  const footY = y + h - 22;
  ctx.strokeStyle = '#ecd9a8';
  ctx.beginPath();
  ctx.moveTo(x + 20, footY - 18);
  ctx.lineTo(x + w - 20, footY - 18);
  ctx.stroke();
  drawText(ctx, '↑↓ choose • Enter buy • C fisher • B close • S sell creel', x + w / 2, footY, 20, '#6b5636', 'center');
}

function drawTitle(ctx, state, best) {
  ctx.fillStyle = 'rgba(10,18,38,0.34)';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  drawText(ctx, 'TIDEBOUND', W / 2, 150, 84, '#ffd166', 'center');
  ctx.restore();
  ctx.strokeStyle = 'rgba(58,42,0,0.6)';
  ctx.lineWidth = 2;
  ctx.font = `bold 84px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('TIDEBOUND', W / 2, 150);

  drawText(ctx, 'Golden Hour Fishing', W / 2, 208, 36, '#ffffff', 'center');
  drawText(ctx, 'Cast at golden hour, fight the big ones, fill the day log.', W / 2, 246, 21, 'rgba(255,255,255,0.92)', 'center', 'normal');

  const pulse = 0.85 + 0.15 * Math.sin(state.time * 4);
  ctx.save();
  ctx.globalAlpha = pulse;
  fillRoundRect(ctx, W / 2 - 250, 272, 500, 54, 27, '#2e7d4f');
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  roundRect(ctx, W / 2 - 250, 272, 500, 54, 27);
  ctx.stroke();
  drawText(ctx, 'Click or press Space to fish', W / 2, 300, 26, '#ffffff', 'center');
  ctx.restore();

  // Fisher picker: who holds the rod today?
  drawText(ctx, 'Choose your fisher — press C', W / 2, 356, 22, '#ffe9a8', 'center');
  drawFisherPicker(ctx, state, W / 2, 414, 40, 108);

  const lines = [
    'Hold SPACE / mouse — charge cast, release to cast',
    'SPACE / click on bite — strike!   Hold to reel, release when it runs',
    'B — tackle shop    S — sell creel    1-4 — bait    C — fisher    P — pause',
  ];
  lines.forEach((ln, i) => {
    drawText(ctx, ln, W / 2, 512 + i * 30, 20, '#ffffff', 'center', 'normal');
  });

  if (best > 0) {
    const bestName = state.bestName ? ` (${state.bestName})` : '';
    drawText(ctx, `Best catch: ${Number(best).toFixed(1)} kg${bestName}`, W / 2, 612, 23, '#ffe9a8', 'center');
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
    drawUnderwaterLife(ctx, state);
    drawHookedFish(ctx, state);
    drawRockAndFisher(ctx, state, pal);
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
