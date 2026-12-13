// Tidebound: Golden Hour Fishing — input translation layer.
// Raw mouse, touch, and keyboard events are folded into the single
// snapshot world.step consumes each tick. Held state (castDown,
// reelHeld) stays true while a button is down; edge flags
// (strikePressed, toggleShop, …) fire for exactly one read() so
// strikes, purchases, and day advances never repeat per frame.
//
// Controls: mouse move = aim · mouse/Space hold = charge cast (idle)
// or reel (fight), press = strike · R hold = reel · B/Tab/Esc = shop
// toggle · S = sell · 1–4 = select bait · C = change fisher character ·
// ↑/↓ = shop cursor · ←/→ = nudge aim · Enter = buy cursor item /
// next day / dismiss card (the world applies whichever fits the phase).

import { FIELD, RODS, LINES, BAITS } from './config.js';

const SHOP_ITEM_COUNT = RODS.length + LINES.length + BAITS.length;
const AIM_NUDGE_PX = 24; // aim movement per Left/Right arrow press

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** Attach input listeners to a canvas. read() returns the per-tick
 *  input object for world.step; dispose() removes every listener. */
export function createInput(canvas) {
  let aimX = FIELD.width * 0.65;
  let mouseDown = false;
  let spaceDown = false;
  let reelKeyDown = false;
  // One-shot edge flags: set by events, cleared by read().
  let castPressedEdge = false;
  let strikePressedEdge = false;
  let toggleShopEdge = false;
  let sellPressedEdge = false;
  let nextDayPressedEdge = false;
  let dismissPressedEdge = false;
  let buyIndexQueued = null;
  let selectBaitQueued = null;
  let cycleCharacterQueued = 0; // +1 per C press, consumed by read()
  let shopCursor = 0; // navigation lives here; world gets the buyIndex

  /** Convert a client X coordinate into logical FIELD coordinates. */
  function toFieldX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return aimX;
    return clamp(((clientX - rect.left) / rect.width) * FIELD.width, 0, FIELD.width);
  }

  // --- Mouse and touch (shared pointer handlers) ---

  function handlePointerDown(clientX) {
    aimX = toFieldX(clientX);
    if (mouseDown) return;
    mouseDown = true;
    // A fresh press starts a cast charge (idle) and attempts a strike
    // (bite); the world uses each only in its own phase.
    castPressedEdge = true;
    strikePressedEdge = true;
    if (typeof canvas.focus === 'function') canvas.focus();
  }

  function handlePointerUp() {
    mouseDown = false; // world sees castDown fall and launches the cast
  }

  function onMouseMove(event) { aimX = toFieldX(event.clientX); }
  function onMouseDown(event) { if (event.button === 0) handlePointerDown(event.clientX); }
  function onMouseUp(event) { if (event.button === 0) handlePointerUp(); }

  function onTouchStart(event) {
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();
    handlePointerDown(touch.clientX);
  }
  function onTouchMove(event) {
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();
    aimX = toFieldX(touch.clientX);
  }
  function onTouchEnd(event) {
    event.preventDefault();
    handlePointerUp();
  }

  // --- Keyboard ---

  function onKeyDown(event) {
    switch (event.code) {
      case 'Space':
        event.preventDefault();
        if (!event.repeat) {
          spaceDown = true;
          castPressedEdge = true;
          strikePressedEdge = true;
          dismissPressedEdge = true; // Space also waves away the catch card
        }
        break;
      case 'KeyR':
        reelKeyDown = true;
        break;
      case 'KeyB':
      case 'Tab':
      case 'Escape': // all three flip the same shop toggle
        event.preventDefault();
        if (!event.repeat) toggleShopEdge = true;
        break;
      case 'KeyS':
        if (!event.repeat) sellPressedEdge = true;
        break;
      case 'KeyC':
        if (!event.repeat) cycleCharacterQueued = 1;
        break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4':
        if (!event.repeat) selectBaitQueued = BAITS[Number(event.code.slice(-1)) - 1].id;
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!event.repeat) shopCursor = (shopCursor - 1 + SHOP_ITEM_COUNT) % SHOP_ITEM_COUNT;
        break;
      case 'ArrowDown':
        event.preventDefault();
        if (!event.repeat) shopCursor = (shopCursor + 1) % SHOP_ITEM_COUNT;
        break;
      case 'ArrowLeft':
        event.preventDefault();
        aimX = clamp(aimX - AIM_NUDGE_PX, 0, FIELD.width);
        break;
      case 'ArrowRight':
        event.preventDefault();
        aimX = clamp(aimX + AIM_NUDGE_PX, 0, FIELD.width);
        break;
      case 'Enter':
        // Context-sensitive: buy in the shop, advance at day-end, or
        // dismiss the catch card. All intents queue; the world applies
        // the one matching its phase and ignores the rest.
        if (!event.repeat) {
          buyIndexQueued = shopCursor;
          nextDayPressedEdge = true;
          dismissPressedEdge = true;
        }
        break;
      default:
        break;
    }
  }

  function onKeyUp(event) {
    if (event.code === 'Space') spaceDown = false;
    if (event.code === 'KeyR') reelKeyDown = false;
  }

  /** Losing window focus must never leave a button stuck down. */
  function onWindowBlur() {
    mouseDown = false;
    spaceDown = false;
    reelKeyDown = false;
  }

  // --- Listener wiring ---

  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: false });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
  // Mouse-up is tracked on the window so releasing outside the canvas
  // still ends the hold (and still launches a charged cast).
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  // --- Public interface ---

  /** Snapshot input for one world.step call. Held fields reflect live
   *  button state; edge fields fire once and are cleared, so each
   *  read() must be consumed by exactly one step. */
  function read() {
    const held = mouseDown || spaceDown;
    const snapshot = {
      aimX,
      castDown: held,
      castPressed: castPressedEdge,
      strikePressed: strikePressedEdge,
      reelHeld: held || reelKeyDown, // mouse/Space hold also reels
      toggleShop: toggleShopEdge,
      sellPressed: sellPressedEdge,
      buyIndex: buyIndexQueued,
      selectBait: selectBaitQueued,
      cycleCharacter: cycleCharacterQueued,
      nextDayPressed: nextDayPressedEdge,
      dismissPressed: dismissPressedEdge,
      shopCursor,
    };
    castPressedEdge = false;
    strikePressedEdge = false;
    toggleShopEdge = false;
    sellPressedEdge = false;
    nextDayPressedEdge = false;
    dismissPressedEdge = false;
    buyIndexQueued = null;
    selectBaitQueued = null;
    cycleCharacterQueued = 0;
    return snapshot;
  }

  /** Remove every listener registered by createInput. */
  function dispose() {
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchEnd);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
  }

  return { read, dispose };
}
