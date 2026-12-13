// Tidebound: Golden Hour Fishing — boot, fixed-step loop, audio, save.
// Wires the simulation (world), input, and renderer together. Supports
// ?seed= for deterministic runs and ?shot= for screenshot staging.

import { SAVE_KEY, STEP, CHARACTERS } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_BITE,
  EVENT_CAUGHT,
  EVENT_SNAPPED,
  EVENT_ESCAPED,
  EVENT_DAYEND,
  EVENT_SOLD,
} from './world.js';
import { createInput } from './input.js';
import {
  createRenderer,
  SCREEN_TITLE,
  SCREEN_PLAY,
  SCREEN_PAUSED,
  SCREEN_DAYEND,
} from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = params.get('seed');
const shotParam = params.get('shot');
const seed =
  seedParam != null && seedParam !== ''
    ? Number.parseInt(seedParam, 10) || 1
    : Math.floor(Math.random() * 2147483647);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

// ---------- screenshot mode: stage, paint twice, signal ready ----------

if (shotParam) {
  const staged = stageShot(shotParam, world);
  setStatus(`Screenshot: ${shotParam}`);
  let frames = 0;
  const paint = () => {
    renderer.draw(world.state, staged.screen, staged.best);
    frames += 1;
    if (frames < 2) {
      window.requestAnimationFrame(paint);
    } else {
      window.__shotReady = true;
    }
  };
  window.requestAnimationFrame(paint);
} else {
  startGame();
}

function startGame() {
  // ---------- save / restore ----------

  function saveGame() {
    try {
      const data = world.serialize();
      window.localStorage.setItem(
        SAVE_KEY,
        typeof data === 'string' ? data : JSON.stringify(data),
      );
    } catch {
      // Storage may be unavailable (private mode); play continues unsaved.
    }
  }

  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      try {
        world.restore(JSON.parse(raw));
      } catch {
        world.restore(raw);
      }
    }
  } catch {
    // Corrupt or unavailable save: start fresh.
  }

  const inputApi = createInput(canvas);
  let screen = SCREEN_TITLE;

  // ---------- tiny WebAudio synth (lazy, gesture-gated) ----------

  let audioCtx = null;

  function ensureAudio() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    } catch {
      audioCtx = null;
    }
  }

  function playTone(freq, dur, type = 'sine', gainValue = 0.07, delay = 0) {
    try {
      if (!audioCtx) return;
      const t0 = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(gainValue, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // Audio is decoration; never let it break the loop.
    }
  }

  function playBite() {
    playTone(880, 0.12, 'sine', 0.09);
    playTone(1174, 0.1, 'sine', 0.06, 0.07);
  }

  function playCaught() {
    playTone(523, 0.14, 'triangle', 0.09);
    playTone(659, 0.14, 'triangle', 0.09, 0.1);
    playTone(784, 0.22, 'triangle', 0.1, 0.2);
  }

  function playSnapped() {
    playTone(140, 0.25, 'sawtooth', 0.08);
  }

  function playPlip() {
    playTone(300, 0.09, 'sine', 0.05);
  }

  // ---------- gestures: title start, pause ----------

  canvas.addEventListener('pointerdown', () => {
    ensureAudio();
    if (screen === SCREEN_TITLE) {
      screen = SCREEN_PLAY;
      setStatus('Cast out: hold Space or mouse to charge, release to cast.');
    }
  });

  window.addEventListener('keydown', (event) => {
    ensureAudio();
    if (event.key === 'p' || event.key === 'P') {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        setStatus('Paused — press P to resume.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        setStatus('Back to fishing.');
      }
    }
  });

  // ---------- event handling ----------

  function handleEvents(events) {
    const state = world.state;
    if (events & EVENT_BITE) {
      setStatus('A fish is biting — strike now!');
      playBite();
    }
    if (events & EVENT_CAUGHT) {
      const c = state.lastCatch;
      if (c) {
        const name = c.name || (c.species && c.species.name) || 'a fish';
        setStatus(`Caught a ${name}, ${Number(c.kg).toFixed(1)} kg, worth ${c.value} coins`);
      } else {
        setStatus('Caught a fish!');
      }
      playCaught();
    }
    if (events & EVENT_SNAPPED) {
      setStatus('The line snapped! Ease off when tension runs red.');
      playSnapped();
    }
    if (events & EVENT_ESCAPED) {
      setStatus('It got away… strike faster next time.');
    }
    if (events & EVENT_SOLD) {
      setStatus(`Creel sold. Coins: ${state.coins}`);
    }
    if (events & EVENT_DAYEND) {
      screen = SCREEN_DAYEND;
      setStatus(
        state.dayValue >= state.target
          ? `Day ${state.day} complete — target met! Press Enter for the next day.`
          : `Day ${state.day} complete — target missed. Press Enter for the next day.`,
      );
    }
    if (events & (EVENT_CAUGHT | EVENT_SOLD | EVENT_DAYEND)) {
      saveGame();
    }
  }

  // ---------- fixed-step loop ----------

  let last = performance.now();
  let accumulator = 0;
  let saveTimer = 0;
  let prevPhase = world.state.phase;

  function frame(now) {
    window.requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (dt < 0) dt = 0;

    const state = world.state;

    if (screen === SCREEN_PAUSED) {
      renderer.draw(state, screen, state.bestKg);
      return;
    }

    const input = inputApi.read();

    if (screen === SCREEN_TITLE) {
      // C cycles the fisher on the title picker without starting play.
      if (input.cycleCharacter) {
        const idx = CHARACTERS.findIndex((c) => c.id === state.character);
        const next = CHARACTERS[(idx + 1 + CHARACTERS.length) % CHARACTERS.length];
        state.character = next.id;
        setStatus(`${next.name} selected — click or press Space to fish.`);
      }
      if (input.castDown || input.castPressed || input.strikePressed) {
        ensureAudio();
        screen = SCREEN_PLAY;
        setStatus('Cast out: hold Space or mouse to charge, release to cast.');
      }
      renderer.draw(state, screen, state.bestKg);
      return;
    }

    accumulator += dt;
    saveTimer += dt;
    let events = 0;
    let firstStep = true;
    while (accumulator >= STEP) {
      events |= world.step(STEP, input);
      accumulator -= STEP;
      if (firstStep) {
        // Edge-triggered presses apply to one step only.
        input.castPressed = false;
        input.strikePressed = false;
        input.toggleShop = false;
        input.sellPressed = false;
        input.nextDayPressed = false;
        input.dismissPressed = false;
        input.cycleCharacter = 0;
        if (input.buyIndex != null && input.buyIndex >= 0) input.buyIndex = -1;
        firstStep = false;
      }
    }

    if (events !== 0) handleEvents(events);

    // Soft plip when the bobber lands and waiting begins.
    if (prevPhase !== 'waiting' && state.phase === 'waiting') {
      playPlip();
      setStatus('Bobber out. Waiting for a bite…');
    }
    prevPhase = state.phase;

    if (state.phase === 'dayend' && screen !== SCREEN_DAYEND) {
      screen = SCREEN_DAYEND;
    } else if (screen === SCREEN_DAYEND && state.phase !== 'dayend') {
      screen = SCREEN_PLAY;
      setStatus(`Day ${state.day} — cast out!`);
    }

    if (saveTimer >= 5) {
      saveTimer = 0;
      saveGame();
    }

    renderer.draw(state, screen, state.bestKg);
  }

  setStatus('Tidebound: Golden Hour Fishing — click or press Space to fish.');
  window.requestAnimationFrame(frame);
}
