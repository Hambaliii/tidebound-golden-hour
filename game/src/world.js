// Tidebound: Golden Hour Fishing — the game simulation.
// This module owns every rule and nothing about drawing: the renderer
// reads world.state, input.js feeds world.step one snapshot per tick,
// and the main loop persists world.serialize().
// Day flow: idle →(charge & release) casting →(bobber lands) waiting
// →(bite timer) bite →(strike) fight →(progress 100) caught → idle.
// Snaps, escapes, and missed bites fall back to idle; the day clock
// running out jumps to dayend from any phase. step() returns a bitmask
// of EVENT_* flags so callers can react without re-deriving outcomes.

import {
  FIELD, DAY_LENGTH_SEC, RARITY, SPECIES, RODS, LINES, BAITS, BOATS, WEATHERS, CHARACTERS, dailyTarget,
} from './config.js';

// Phases of the fishing state machine.
export const PHASE_IDLE = 'idle'; // aiming / charging a cast on the dock
export const PHASE_CASTING = 'casting'; // bobber flying through the air
export const PHASE_WAITING = 'waiting'; // bobber in water, fish circling
export const PHASE_BITE = 'bite'; // bobber dipped — strike window open
export const PHASE_FIGHT = 'fight'; // fish hooked, tension tug-of-war
export const PHASE_CAUGHT = 'caught'; // catch card on screen
export const PHASE_DAYEND = 'dayend'; // day summary, awaiting next day

// Event bit flags returned by step().
export const EVENT_BITE = 1;
export const EVENT_CAUGHT = 2;
export const EVENT_SNAPPED = 4;
export const EVENT_ESCAPED = 8;
export const EVENT_DAYEND = 16;
export const EVENT_SOLD = 32;

// Tuning constants. The fisher stands on the right-hand rock (or boat),
// so casts fly left into the open water and hooked fish run left, away
// from the rod.
const ROD_TIP = { x: 1000, y: 120 }; // fixed rod tip; every cast launches here
const WATER_ZONE = { minX: FIELD.width * 0.03, maxX: FIELD.width * 0.67 };
const GRAVITY = 900; // px/s², for the bobber arc and splash droplets
const CHARGE_SPEED = 1.4; // cast-charge ping-pong rate (full sweep ≈ 0.7 s)
const BITE_WINDOW_SEC = 0.9; // time to strike once a fish bites
const CATCH_CARD_SEC = 2.6; // how long the catch card stays up
const BAIT_PACK_SIZE = 5; // bait units per shop purchase
const MAX_PARTICLES = 240; // splash particle cap
const WEATHER_WEIGHTS = [45, 30, 18, 7]; // dawn weather odds, WEATHERS order
// How strongly a rare multiplier bends each tier: common fish are
// unaffected and each rarer tier is boosted more, so the legendary
// weight scales hardest — exactly what good bait is for.
const RARE_BOOST_EXPONENT = { common: 0, uncommon: 0.5, rare: 1, epic: 1.5, legendary: 2 };

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function findBait(baitId) {
  return BAITS.find((bait) => bait.id === baitId) || BAITS[0];
}

/** The combined shop catalogue in buyIndex order: rods, lines, boats,
 *  then bait packs. The renderer draws it; input moves a cursor over it. */
export function buildShopList() {
  const rods = RODS.map((rod, index) => ({
    kind: 'rod', index, name: rod.name, price: rod.price,
    detail: `Reel power ×${rod.power}`,
  }));
  const lines = LINES.map((line, index) => ({
    kind: 'line', index, name: line.name, price: line.price,
    detail: `Snaps at ${line.maxTension} tension`,
  }));
  const boats = BOATS.map((boat, index) => ({
    kind: 'boat', index, name: boat.name, price: boat.price,
    detail: `Zone: ${boat.zone} · catch value ×${boat.valueMult}`,
  }));
  const baits = BAITS.map((bait) => ({
    kind: 'bait', baitId: bait.id, name: bait.name, price: bait.price,
    detail: `+${BAIT_PACK_SIZE} bait · bite ×${bait.biteMult} · rare ×${bait.rareMult}`,
  }));
  return [...rods, ...lines, ...boats, ...baits];
}

/** Create a world. Every roll goes through the supplied seeded random
 *  generator (random.js), keeping runs reproducible from their seed. */
export function createWorld(random) {
  const shopList = buildShopList();
  const state = {}; // the single mutable object the renderer reads

  function freshState() {
    return {
      // Day clock. timeOfDay = time/DAY_LENGTH_SEC: 0 dawn, 0.5 midday,
      // ~0.78 golden hour, 0.9+ night; the renderer maps it to palettes.
      phase: PHASE_IDLE, time: 0, day: 1, timeOfDay: 0,
      weather: pickWeather(), target: dailyTarget(1),
      // Economy and gear.
      coins: 40, rodTier: 0, lineTier: 0, boatTier: 0, baitId: 'crumb',
      // Cosmetic fisher character (see CHARACTERS); no rule reads it.
      character: 'penguin',
      baitCounts: { crumb: 8, worm: 0, shrimp: 0, lure: 0 },
      // Casting: aim.x is the pointed target, aim.power the charge meter.
      aim: { x: FIELD.width * 0.35, power: 0 },
      castCharge: 0, charging: false, chargeDirection: 1,
      bobber: { x: ROD_TIP.x, y: ROD_TIP.y, vx: 0, vy: 0, inWater: false },
      // Bite timing plus the multipliers of the bait now in the water.
      biteTimer: 0, biteWindow: 0, activeBiteMult: 1, activeRareMult: 1,
      // Hooked fish (null when the line is empty) and the latest catch,
      // kept so the catch card can draw it after the fight ends.
      fish: null, lastCatch: null, catchCardTimer: 0,
      // Today's haul: creel = unsold fish; dayLog = every catch, sold or not.
      creel: [], dayLog: [], caughtToday: 0, dayValue: 0,
      // Lifetime records and the current unbroken catch streak.
      totalCaught: 0, bestKg: 0, bestName: '', streak: 0, bestStreak: 0,
      // Presentation state consumed by the renderer.
      shopOpen: false, shopItems: shopList, shopCursor: 0,
      message: 'Day 1 — aim with the mouse, hold to charge your cast.',
      messageTimer: 5, particles: [],
    };
  }

  function reset() {
    Object.assign(state, freshState());
  }

  // --- Rolls: weather and species ---

  function pickWeather() {
    const total = WEATHER_WEIGHTS.reduce((sum, w) => sum + w, 0);
    let roll = random.next() * total;
    for (let i = 0; i < WEATHERS.length; i += 1) {
      roll -= WEATHER_WEIGHTS[i];
      if (roll <= 0) return WEATHERS[i];
    }
    return WEATHERS[0];
  }

  /** Roll which species took the bait: base rarity weights bent by the
   *  combined bait × weather rare multiplier, per tier exponent. Only
   *  species living in zones the current boat can reach are eligible. */
  function rollSpecies() {
    const rareMult = state.activeRareMult * state.weather.rareMult;
    const pool = SPECIES.filter((species) => (species.zone || 0) <= state.boatTier);
    const weights = pool.map((species) =>
      RARITY[species.rarity].weight *
      Math.pow(rareMult, RARE_BOOST_EXPONENT[species.rarity]));
    let roll = random.next() * weights.reduce((sum, w) => sum + w, 0);
    for (let i = 0; i < pool.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[0] || SPECIES[0];
  }

  // --- Feedback helpers ---

  function setMessage(text, seconds = 3) {
    state.message = text;
    state.messageTimer = seconds;
  }

  /** Spray splash droplets from a point on the water surface. */
  function spawnSplash(x, y, count, kind = 'splash') {
    for (let i = 0; i < count; i += 1) {
      state.particles.push({
        x: x + random.range(-6, 6), y,
        vx: random.range(-130, 130), vy: random.range(-240, -50),
        life: random.range(0.35, 0.85), maxLife: 0.85, kind,
      });
    }
    if (state.particles.length > MAX_PARTICLES) {
      state.particles.splice(0, state.particles.length - MAX_PARTICLES);
    }
  }

  function updateParticles(dt) {
    for (const p of state.particles) {
      p.vy += GRAVITY * 0.55 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }

  /** Park the bobber back at the rod tip, ready for the next cast. */
  function resetBobber() {
    state.bobber.x = ROD_TIP.x;
    state.bobber.y = ROD_TIP.y;
    state.bobber.vx = 0;
    state.bobber.vy = 0;
    state.bobber.inWater = false;
  }

  // --- Casting ---

  /** Consume one bait for the cast that just landed and arm the bite
   *  timer. With none of the selected bait left, plain crumbs are used
   *  at a reduced bite rate. */
  function consumeBaitAndArmBite() {
    const selected = findBait(state.baitId);
    if (state.baitCounts[state.baitId] > 0) {
      state.baitCounts[state.baitId] -= 1;
      state.activeBiteMult = selected.biteMult;
      state.activeRareMult = selected.rareMult;
    } else {
      state.activeBiteMult = 0.6;
      state.activeRareMult = 0.6;
      setMessage('Out of bait — using crumbs');
    }
    const biteRate = state.activeBiteMult * state.weather.biteMult;
    state.biteTimer = random.range(1.2, 4.5) / biteRate;
  }

  /** Launch the bobber from the rod tip. The landing spot interpolates
   *  between tip and aim by charge power (floored so a soft tap still
   *  reaches water); velocity is solved so the arc lands exactly there. */
  function launchCast() {
    const power = clamp(state.castCharge, 0, 1);
    state.aim.power = power;
    const reach = 0.25 + 0.75 * power;
    const landingX = ROD_TIP.x + (state.aim.x - ROD_TIP.x) * reach;
    const flightTime = 0.65 + power * 0.5;
    state.bobber.x = ROD_TIP.x;
    state.bobber.y = ROD_TIP.y;
    state.bobber.vx = (landingX - ROD_TIP.x) / flightTime;
    state.bobber.vy =
      (FIELD.waterY - ROD_TIP.y - 0.5 * GRAVITY * flightTime ** 2) / flightTime;
    state.bobber.inWater = false;
    state.castCharge = 0;
    state.phase = PHASE_CASTING;
  }

  function updateCasting(dt) {
    const bobber = state.bobber;
    bobber.vy += GRAVITY * dt;
    bobber.x += bobber.vx * dt;
    bobber.y += bobber.vy * dt;
    if (bobber.y >= FIELD.waterY) {
      bobber.y = FIELD.waterY;
      bobber.vx = 0;
      bobber.vy = 0;
      bobber.inWater = true;
      spawnSplash(bobber.x, FIELD.waterY, 14);
      consumeBaitAndArmBite();
      state.phase = PHASE_WAITING;
      if (state.messageTimer <= 0) setMessage('Waiting for a bite…');
    }
  }

  // --- Bite and fight ---

  function updateWaiting(dt, events) {
    state.bobber.y = FIELD.waterY + Math.sin(state.time * 3) * 2;
    state.biteTimer -= dt;
    if (state.biteTimer <= 0) {
      state.phase = PHASE_BITE;
      state.biteWindow = BITE_WINDOW_SEC;
      spawnSplash(state.bobber.x, FIELD.waterY, 10);
      setMessage('A bite! Strike now!', BITE_WINDOW_SEC + 0.4);
      return events | EVENT_BITE;
    }
    return events;
  }

  /** Turn a successful strike into a hooked fish and start the fight. */
  function hookFish() {
    const species = rollSpecies();
    const skew = random.next(); // r² weight roll: big fish stay special
    const kg = Math.round(
      (species.minKg + (species.maxKg - species.minKg) * skew * skew) * 100) / 100;
    const boat = BOATS[state.boatTier] || BOATS[0];
    const value = Math.round(
      kg * species.coinsPerKg * boat.valueMult * (0.9 + 0.2 * random.next()));
    state.fish = {
      species, speciesId: species.id, kg, value,
      x: state.bobber.x, y: FIELD.waterY + 46,
      stamina: 100, progress: 12, tension: 45,
      runTimer: random.range(0.8, 2), running: true,
      leaping: false, leapTimer: 0,
    };
    state.phase = PHASE_FIGHT;
    spawnSplash(state.bobber.x, FIELD.waterY, 12);
    setMessage(`Hooked a ${species.name}! Reel it in — watch the tension!`);
  }

  function loseFish(events, eventFlag, message) {
    state.streak = 0;
    state.fish = null;
    resetBobber();
    state.phase = PHASE_IDLE;
    setMessage(message);
    return events | eventFlag;
  }

  function updateBite(dt, input, events) {
    state.bobber.y = FIELD.waterY + 6 + Math.sin(state.time * 20) * 1.5;
    if (input.strikePressed) {
      hookFish();
      return events;
    }
    state.biteWindow -= dt;
    if (state.biteWindow <= 0) {
      return loseFish(events, EVENT_ESCAPED, 'It slipped away…');
    }
    return events;
  }

  /** Land the fish: record it, update streaks/records, show the card. */
  function landFish(events) {
    const fish = state.fish;
    const record = {
      speciesId: fish.speciesId, name: fish.species.name,
      rarity: fish.species.rarity, kg: fish.kg, value: fish.value,
    };
    state.creel.push(record);
    state.dayLog.push({ ...record, sold: false });
    state.lastCatch = { ...record, species: fish.species };
    state.caughtToday += 1;
    state.dayValue += fish.value;
    state.totalCaught += 1;
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    if (fish.kg > state.bestKg) {
      state.bestKg = fish.kg;
      state.bestName = fish.species.name;
    }
    fish.progress = 100;
    fish.tension = 0;
    fish.y = FIELD.waterY + 10;
    state.catchCardTimer = CATCH_CARD_SEC;
    state.phase = PHASE_CAUGHT;
    spawnSplash(fish.x, FIELD.waterY, 18);
    setMessage(
      `Caught a ${fish.species.name} — ${fish.kg.toFixed(2)} kg, worth ${fish.value} coins!`,
      CATCH_CARD_SEC);
    return events | EVENT_CAUGHT;
  }

  /** The tension tug-of-war. The fish alternates runs and rests; runs
   *  build tension and pull it away. Reeling gains progress but adds
   *  tension and drains stamina; easing off sheds tension while the
   *  fish takes line back. Tension at the line maximum snaps it. */
  function updateFight(dt, input, events) {
    const fish = state.fish;
    const rod = RODS[state.rodTier];
    const line = LINES[state.lineTier];
    const previousTension = fish.tension;

    fish.runTimer -= dt;
    if (fish.runTimer <= 0) {
      fish.running = !fish.running;
      fish.runTimer = random.range(0.8, 2);
    }
    if (fish.running) {
      fish.tension += (14 + 26 * fish.species.fight) * dt * (fish.stamina / 100 + 0.3);
      fish.x -= (30 + 70 * fish.species.fight) * dt; // runs left, away from the rod
    } else {
      fish.x += 8 * dt;
    }
    if (input.reelHeld) {
      const efficiency = fish.tension < 85 ? 1 : 0.35; // screaming line barely gains
      fish.progress += 7 * rod.power * dt * efficiency;
      fish.tension += 10 * dt;
      fish.stamina -= 6 * dt;
      fish.x += 18 * rod.power * dt; // reeling draws it back toward the boat
    } else {
      fish.progress -= 2.2 * dt;
      fish.tension -= 16 * dt;
    }
    fish.stamina = clamp(fish.stamina, 0, 100);
    fish.progress = clamp(fish.progress, 0, 100);
    fish.tension = clamp(fish.tension, 0, line.maxTension + 20);
    fish.x = clamp(fish.x, WATER_ZONE.minX, WATER_ZONE.maxX + 80);

    // A leap when tension first surges past 70 — drama the renderer arcs.
    if (previousTension < 70 && fish.tension >= 70 && fish.leapTimer <= 0) {
      fish.leaping = true;
      fish.leapTimer = 0.5;
      spawnSplash(fish.x, FIELD.waterY, 10);
    }
    if (fish.leapTimer > 0) {
      fish.leapTimer -= dt;
      fish.leaping = fish.leapTimer > 0;
      const arc = Math.sin(((0.5 - Math.max(fish.leapTimer, 0)) / 0.5) * Math.PI);
      fish.y = FIELD.waterY + 46 - arc * 72;
    } else {
      fish.y = FIELD.waterY + 46 + Math.sin(state.time * 2 + fish.x * 0.01) * 4;
    }
    state.bobber.x = fish.x;
    state.bobber.y = FIELD.waterY + Math.sin(state.time * 6) * 2;

    if (fish.tension >= line.maxTension) {
      spawnSplash(fish.x, FIELD.waterY, 12);
      return loseFish(events, EVENT_SNAPPED,
        `The line snapped! The ${fish.species.name} got away.`);
    }
    if (fish.progress >= 100) return landFish(events);
    if (fish.progress <= 0) {
      return loseFish(events, EVENT_ESCAPED,
        `The ${fish.species.name} shook free and vanished.`);
    }
    return events;
  }

  // --- Shop and economy ---

  /** Sell every unsold fish in the creel. Returns EVENT_SOLD or 0. */
  function sellCreel(auto = false) {
    if (state.creel.length === 0) {
      if (!auto) setMessage('The creel is empty — catch something first.');
      return 0;
    }
    const total = state.creel.reduce((sum, entry) => sum + entry.value, 0);
    state.coins += total;
    for (const entry of state.dayLog) entry.sold = true;
    state.creel = [];
    setMessage(`Sold the day's catch for ${total} coins`);
    return EVENT_SOLD;
  }

  /** Buy the shop item at `index` in the combined shop list. */
  function buyItem(index) {
    const item = shopList[index];
    if (!item) return;
    if (item.kind === 'rod' || item.kind === 'line' || item.kind === 'boat') {
      const ownedTier = item.kind === 'rod' ? state.rodTier
        : item.kind === 'line' ? state.lineTier : state.boatTier;
      if (item.index <= ownedTier) {
        setMessage(`You already own that ${item.kind} or a better one.`);
        return;
      }
      if (state.coins < item.price) {
        setMessage(`Not enough coins — the ${item.name} costs ${item.price}.`);
        return;
      }
      state.coins -= item.price;
      if (item.kind === 'rod') {
        state.rodTier = item.index;
        setMessage(`Bought the ${item.name}! Reel power ×${RODS[item.index].power}.`);
      } else if (item.kind === 'line') {
        state.lineTier = item.index;
        setMessage(`Bought the ${item.name}! It holds ${LINES[item.index].maxTension} tension.`);
      } else {
        state.boatTier = item.index;
        const boat = BOATS[item.index];
        setMessage(`Bought the ${boat.name}! New zone unlocked: ${boat.zone} (catch value ×${boat.valueMult}).`, 4);
      }
      return;
    }
    if (state.coins < item.price) { // bait pack: top up and equip it
      setMessage(`Not enough coins — ${item.name} costs ${item.price}.`);
      return;
    }
    state.coins -= item.price;
    state.baitCounts[item.baitId] += BAIT_PACK_SIZE;
    state.baitId = item.baitId;
    setMessage(`Bought ${BAIT_PACK_SIZE} × ${item.name}. Bait equipped.`);
  }

  function selectBait(baitId) {
    const bait = BAITS.find((entry) => entry.id === baitId);
    if (!bait) return;
    if (state.baitCounts[baitId] > 0 || baitId === 'crumb') {
      state.baitId = baitId;
      setMessage(`${bait.name} selected.`);
    } else {
      setMessage(`No ${bait.name} left — buy more in the shop (B).`);
    }
  }

  // --- Day cycle ---

  /** Close the day: auto-sell the creel and present the summary. */
  function endDay(events) {
    state.time = DAY_LENGTH_SEC;
    state.timeOfDay = 1;
    state.shopOpen = false;
    state.charging = false;
    state.fish = null;
    resetBobber();
    events |= sellCreel(true);
    state.phase = PHASE_DAYEND;
    const verdict = state.dayValue >= state.target
      ? 'Target beaten — the dock is impressed!'
      : 'Target missed — better bait and gear tomorrow.';
    setMessage(
      `Day ${state.day} complete: ${state.caughtToday} fish, ` +
      `${state.dayValue} coins of value. ${verdict}`, 8);
    return events | EVENT_DAYEND;
  }

  function startNextDay() {
    state.day += 1;
    state.time = 0;
    state.timeOfDay = 0;
    state.caughtToday = 0;
    state.dayValue = 0;
    state.dayLog = [];
    state.creel = [];
    state.lastCatch = null;
    state.weather = pickWeather();
    state.target = dailyTarget(state.day);
    state.phase = PHASE_IDLE;
    resetBobber();
    setMessage(`Day ${state.day} — ${state.weather.name}. Target: ${state.target} coins.`, 5);
  }

  // --- Remaining phase updates ---

  function updateIdle(dt, input) {
    if (input.aimX != null && Number.isFinite(input.aimX)) {
      state.aim.x = clamp(input.aimX, WATER_ZONE.minX, WATER_ZONE.maxX);
    }
    if (input.castDown) {
      if (!state.charging) {
        state.charging = true;
        state.castCharge = 0;
        state.chargeDirection = 1;
      }
      state.castCharge += state.chargeDirection * CHARGE_SPEED * dt; // ping-pong
      if (state.castCharge >= 1) { state.castCharge = 1; state.chargeDirection = -1; }
      else if (state.castCharge <= 0) { state.castCharge = 0; state.chargeDirection = 1; }
      state.aim.power = state.castCharge;
    } else if (state.charging) {
      state.charging = false; // release edge: the cast flies
      launchCast();
    }
    resetBobber();
  }

  function updateCaught(dt, input) {
    state.catchCardTimer -= dt;
    if (state.catchCardTimer <= 0 || input.dismissPressed) {
      state.fish = null;
      resetBobber();
      state.phase = PHASE_IDLE;
    }
  }

  // --- Main step ---

  /** Advance the simulation by dt under one input snapshot.
   *  Returns a bitmask of EVENT_* flags raised during this tick. */
  function step(dt, input = {}) {
    const delta = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    let events = 0;
    if (Number.isInteger(input.shopCursor)) {
      state.shopCursor = clamp(input.shopCursor, 0, shopList.length - 1);
    }
    // Fisher character selection (cosmetic): direct set or cycle,
    // honoured in every phase including the shop and title staging.
    if (typeof input.setCharacter === 'string' &&
        CHARACTERS.some((c) => c.id === input.setCharacter)) {
      state.character = input.setCharacter;
    }
    if (input.cycleCharacter) {
      const idx = CHARACTERS.findIndex((c) => c.id === state.character);
      const stepBy = input.cycleCharacter > 0 ? 1 : -1;
      const next = CHARACTERS[(idx + stepBy + CHARACTERS.length) % CHARACTERS.length];
      state.character = next.id;
      setMessage(`${next.name} takes the rod!`, 2);
    }
    // The shop may only open from the dock (idle) or the catch card.
    if (input.toggleShop && (state.phase === PHASE_IDLE || state.phase === PHASE_CAUGHT)) {
      state.shopOpen = !state.shopOpen;
      state.charging = false;
      state.castCharge = 0;
    }
    // While shopping the day clock pauses; only shop actions run.
    if (state.shopOpen) {
      if (Number.isInteger(input.buyIndex)) buyItem(input.buyIndex);
      if (input.sellPressed) events |= sellCreel();
      if (input.selectBait) selectBait(input.selectBait);
      if (state.messageTimer > 0) state.messageTimer -= delta;
      updateParticles(delta);
      return events;
    }
    // Dock-side actions available outside the shop.
    if (state.phase === PHASE_IDLE || state.phase === PHASE_CAUGHT) {
      if (input.sellPressed) events |= sellCreel();
      if (input.selectBait) selectBait(input.selectBait);
    }
    // Day clock: runs in every phase except dayend (and the shop, above).
    if (state.phase !== PHASE_DAYEND) {
      state.time += delta;
      state.timeOfDay = clamp(state.time / DAY_LENGTH_SEC, 0, 1);
      if (state.time >= DAY_LENGTH_SEC) {
        events = endDay(events);
        updateParticles(delta);
        return events;
      }
    }
    switch (state.phase) {
      case PHASE_IDLE: updateIdle(delta, input); break;
      case PHASE_CASTING: updateCasting(delta); break;
      case PHASE_WAITING: events = updateWaiting(delta, events); break;
      case PHASE_BITE: events = updateBite(delta, input, events); break;
      case PHASE_FIGHT: events = updateFight(delta, input, events); break;
      case PHASE_CAUGHT: updateCaught(delta, input); break;
      case PHASE_DAYEND: if (input.nextDayPressed) startNextDay(); break;
      default: break;
    }
    if (state.messageTimer > 0) state.messageTimer -= delta;
    updateParticles(delta);
    return events;
  }

  // --- Persistence ---

  /** The durable slice of state: money, gear, bait, and records. */
  function serialize() {
    return {
      coins: state.coins, rodTier: state.rodTier, lineTier: state.lineTier,
      boatTier: state.boatTier,
      character: state.character,
      baitCounts: { ...state.baitCounts }, baitId: state.baitId,
      day: state.day, totalCaught: state.totalCaught, bestKg: state.bestKg,
      bestName: state.bestName, bestStreak: state.bestStreak,
    };
  }

  /** Apply a saved snapshot with clamps so corrupt data cannot break play. */
  function restore(data) {
    if (!data || typeof data !== 'object') return false;
    state.coins = Math.max(0, Math.floor(Number(data.coins) || 0));
    state.rodTier = clamp(Math.floor(Number(data.rodTier) || 0), 0, RODS.length - 1);
    state.lineTier = clamp(Math.floor(Number(data.lineTier) || 0), 0, LINES.length - 1);
    state.boatTier = clamp(Math.floor(Number(data.boatTier) || 0), 0, BOATS.length - 1);
    if (data.baitCounts && typeof data.baitCounts === 'object') {
      for (const bait of BAITS) {
        state.baitCounts[bait.id] =
          Math.max(0, Math.floor(Number(data.baitCounts[bait.id]) || 0));
      }
    }
    state.baitId = BAITS.some((bait) => bait.id === data.baitId) ? data.baitId : 'crumb';
    state.character = CHARACTERS.some((c) => c.id === data.character)
      ? data.character : 'penguin';
    state.day = Math.max(1, Math.floor(Number(data.day) || 1));
    state.totalCaught = Math.max(0, Math.floor(Number(data.totalCaught) || 0));
    state.bestKg = Math.max(0, Number(data.bestKg) || 0);
    state.bestName = typeof data.bestName === 'string' ? data.bestName : '';
    state.bestStreak = Math.max(0, Math.floor(Number(data.bestStreak) || 0));
    state.target = dailyTarget(state.day);
    state.time = 0;
    state.timeOfDay = 0;
    state.phase = PHASE_IDLE;
    state.shopOpen = false;
    state.fish = null;
    resetBobber();
    return true;
  }

  reset();
  return { state, step, reset, serialize, restore };
}
