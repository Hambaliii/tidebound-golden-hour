// Tidebound screenshot staging.
// Composes rich, deterministic scenes for the four judged screenshots by
// resetting the world and writing state fields directly. Canvas-free:
// imports only config data and world constants / shop builder.

import { FIELD, DAY_LENGTH_SEC, SPECIES, WEATHERS, dailyTarget } from './config.js';
import {
  PHASE_IDLE,
  PHASE_FIGHT,
  PHASE_CAUGHT,
  buildShopList,
} from './world.js';

function speciesByName(name) {
  return SPECIES.find((s) => s.name === name) || SPECIES[0];
}

function speciesByRarity(rarity, index) {
  const pool = SPECIES.filter((s) => s.rarity === rarity);
  if (pool.length === 0) return SPECIES[0];
  return pool[index % pool.length];
}

function weatherById(id) {
  if (Array.isArray(WEATHERS)) {
    return WEATHERS.find((w) => w.id === id) || WEATHERS[0];
  }
  if (WEATHERS && WEATHERS[id]) return WEATHERS[id];
  const values = WEATHERS ? Object.values(WEATHERS) : [];
  const found = values.find((w) => w && w.id === id);
  if (found) return found;
  return { id, name: id.charAt(0).toUpperCase() + id.slice(1), biteMult: 1, rareMult: 1 };
}

function kgFor(species, frac) {
  const kg = species.minKg + (species.maxKg - species.minKg) * frac;
  return Math.round(kg * 10) / 10;
}

function logEntry(species, kg, value) {
  return {
    name: species.name,
    rarity: species.rarity,
    kg,
    value: value != null ? value : Math.round(kg * species.coinsPerKg),
    sold: false,
  };
}

function creelEntry(species, kg, value) {
  return {
    speciesId: species.id,
    name: species.name,
    rarity: species.rarity,
    kg,
    value: value != null ? value : Math.round(kg * species.coinsPerKg),
  };
}

function baseState(state, opts) {
  state.day = opts.day;
  state.time = opts.timeOfDay * DAY_LENGTH_SEC;
  state.timeOfDay = opts.timeOfDay;
  state.weather = weatherById(opts.weather);
  state.coins = opts.coins;
  state.rodTier = opts.rodTier != null ? opts.rodTier : 0;
  state.lineTier = opts.lineTier != null ? opts.lineTier : 0;
  state.boatTier = opts.boatTier != null ? opts.boatTier : 0;
  state.baitId = opts.baitId || 'worm';
  state.character = opts.character || 'penguin';
  state.baitCounts = opts.baitCounts || { crumb: 5, worm: 5, shrimp: 2, lure: 0 };
  state.caughtToday = opts.caughtToday || 0;
  state.dayValue = opts.dayValue || 0;
  state.target = dailyTarget(opts.day);
  state.streak = opts.streak || 0;
  state.bestStreak = opts.bestStreak != null ? opts.bestStreak : state.streak;
  state.totalCaught = opts.totalCaught != null ? opts.totalCaught : state.caughtToday;
  state.bestKg = opts.bestKg || 0;
  state.bestName = opts.bestName || '';
  state.aim = { x: opts.aimX != null ? opts.aimX : 460, power: 0.6 };
  state.charging = false;
  state.castCharge = 0;
  state.shopOpen = false;
  state.shopItems = buildShopList();
  state.shopCursor = 0;
  state.fish = null;
  state.lastCatch = null;
  state.message = '';
  state.messageTimer = 0;
  state.particles = [];
  state.bobber = { x: state.aim.x, y: FIELD.waterY, vx: 0, vy: 0, inWater: true };
  state.biteTimer = 0;
  state.biteWindow = 0;
}

function stageCover(state) {
  // Frame 1: bright midday reef scene, penguin on the tier-2 motor
  // boat, marlin leaping on a taut line, day log open.
  baseState(state, {
    day: 3,
    timeOfDay: 0.45,
    weather: 'breeze',
    coins: 3240,
    rodTier: 3,
    lineTier: 1,
    boatTier: 2,
    character: 'penguin',
    baitId: 'shrimp',
    baitCounts: { crumb: 4, worm: 6, shrimp: 3, lure: 1 },
    caughtToday: 7,
    dayValue: 486,
    streak: 3,
    bestStreak: 5,
    totalCaught: 23,
    bestKg: 12.4,
    bestName: 'Gilded Sturgeon',
    aimX: 660,
  });

  const commonA = speciesByRarity('common', 0);
  const commonB = speciesByRarity('common', 1);
  const commonC = speciesByRarity('common', 2);
  const uncommonA = speciesByRarity('uncommon', 0);
  const uncommonB = speciesByRarity('uncommon', 1);
  const lanternPike = speciesByName('Lantern Pike');
  const sturgeon = speciesByName('Gilded Sturgeon');

  const entries = [
    { sp: commonA, kg: kgFor(commonA, 0.4), value: 24 },
    { sp: commonB, kg: kgFor(commonB, 0.55), value: 31 },
    { sp: uncommonA, kg: kgFor(uncommonA, 0.45), value: 36 },
    { sp: commonC, kg: kgFor(commonC, 0.6), value: 38 },
    { sp: uncommonB, kg: kgFor(uncommonB, 0.5), value: 43 },
    { sp: lanternPike, kg: 2.3, value: 128 },
    { sp: sturgeon, kg: 12.4, value: 186 },
  ];
  state.dayLog = entries.map((e) => logEntry(e.sp, e.kg, e.value));
  state.creel = entries.slice(-3).map((e) => creelEntry(e.sp, e.kg, e.value));

  const marlin = speciesByName('Golden Hour Marlin');
  state.phase = PHASE_FIGHT;
  state.fish = {
    species: marlin,
    kg: 18.6,
    value: 540,
    x: 660,
    y: FIELD.waterY - 34,
    stamina: 46,
    progress: 58,
    tension: 62,
    running: false,
    leaping: true,
    leapTimer: 0.3,
  };
  state.bobber = { x: 660, y: FIELD.waterY, vx: 0, vy: 0, inWater: true };
  state.message = 'A Golden Hour Marlin is on the line!';
  state.messageTimer = 4;
}

function stageFight(state) {
  baseState(state, {
    day: 2,
    timeOfDay: 0.45,
    weather: 'clear',
    coins: 420,
    rodTier: 0,
    lineTier: 0,
    boatTier: 1,
    character: 'tiger',
    baitId: 'worm',
    baitCounts: { crumb: 3, worm: 4, shrimp: 1, lure: 0 },
    caughtToday: 4,
    dayValue: 210,
    streak: 2,
    bestStreak: 3,
    totalCaught: 11,
    bestKg: 3.4,
    bestName: 'Lantern Pike',
    aimX: 520,
  });

  const commonA = speciesByRarity('common', 0);
  const commonB = speciesByRarity('common', 1);
  const uncommonA = speciesByRarity('uncommon', 0);
  const uncommonB = speciesByRarity('uncommon', 1);
  const entries = [
    { sp: commonA, kg: kgFor(commonA, 0.5), value: 28 },
    { sp: uncommonA, kg: kgFor(uncommonA, 0.4), value: 42 },
    { sp: commonB, kg: kgFor(commonB, 0.65), value: 35 },
    { sp: uncommonB, kg: kgFor(uncommonB, 0.55), value: 105 },
  ];
  state.dayLog = entries.map((e) => logEntry(e.sp, e.kg, e.value));
  state.creel = entries.slice(-2).map((e) => creelEntry(e.sp, e.kg, e.value));

  const pike = speciesByName('Lantern Pike');
  state.phase = PHASE_FIGHT;
  state.fish = {
    species: pike,
    kg: 2.8,
    value: 154,
    x: 520,
    y: FIELD.waterY + 40,
    stamina: 70,
    progress: 35,
    tension: 78,
    running: true,
    leaping: false,
    leapTimer: 0,
  };
  state.bobber = { x: 520, y: FIELD.waterY, vx: 0, vy: 0, inWater: true };
  state.message = "It's running — ease off!";
  state.messageTimer = 4;
}

function stageShop(state) {
  baseState(state, {
    day: 4,
    timeOfDay: 0.5,
    weather: 'clear',
    coins: 1500,
    rodTier: 1,
    lineTier: 0,
    boatTier: 1,
    character: 'cat',
    baitId: 'worm',
    baitCounts: { crumb: 9, worm: 7, shrimp: 2, lure: 0 },
    caughtToday: 5,
    dayValue: 340,
    streak: 1,
    bestStreak: 4,
    totalCaught: 29,
    bestKg: 12.4,
    bestName: 'Gilded Sturgeon',
    aimX: 520,
  });

  const commonA = speciesByRarity('common', 0);
  const commonB = speciesByRarity('common', 1);
  const uncommonA = speciesByRarity('uncommon', 0);
  const uncommonB = speciesByRarity('uncommon', 1);
  const rareA = speciesByRarity('rare', 0);
  const entries = [
    { sp: commonA, kg: kgFor(commonA, 0.45), value: 30 },
    { sp: uncommonA, kg: kgFor(uncommonA, 0.5), value: 48 },
    { sp: commonB, kg: kgFor(commonB, 0.6), value: 36 },
    { sp: uncommonB, kg: kgFor(uncommonB, 0.45), value: 66 },
    { sp: rareA, kg: kgFor(rareA, 0.5), value: 160 },
  ];
  state.dayLog = entries.map((e) => logEntry(e.sp, e.kg, e.value));
  state.creel = entries.slice(-2).map((e) => creelEntry(e.sp, e.kg, e.value));

  state.phase = PHASE_IDLE;
  state.shopOpen = true;
  state.shopItems = buildShopList();
  // Cursor on the Motor Boat row (rods 0-3, lines 4-6, boats 7-10):
  // rowboat owned, motor boat is the affordable next upgrade.
  state.shopCursor = 9;
  state.aim = { x: 520, power: 0.6 };
}

function stageNight(state) {
  baseState(state, {
    day: 5,
    timeOfDay: 0.96,
    weather: 'rain',
    coins: 1730,
    rodTier: 2,
    lineTier: 1,
    boatTier: 3,
    character: 'bear',
    baitId: 'lure',
    baitCounts: { crumb: 2, worm: 3, shrimp: 2, lure: 2 },
    caughtToday: 9,
    dayValue: 720,
    streak: 4,
    bestStreak: 6,
    totalCaught: 41,
    bestKg: 18.6,
    bestName: 'Golden Hour Marlin',
    aimX: 480,
  });

  const commonA = speciesByRarity('common', 0);
  const commonB = speciesByRarity('common', 1);
  const commonC = speciesByRarity('common', 2);
  const uncommonA = speciesByRarity('uncommon', 0);
  const uncommonB = speciesByRarity('uncommon', 1);
  const rareA = speciesByRarity('rare', 0);
  const koi = speciesByName('Moonfin Koi');
  const entries = [
    { sp: commonA, kg: kgFor(commonA, 0.5), value: 32 },
    { sp: uncommonA, kg: kgFor(uncommonA, 0.5), value: 54 },
    { sp: commonB, kg: kgFor(commonB, 0.6), value: 38 },
    { sp: rareA, kg: kgFor(rareA, 0.45), value: 140 },
    { sp: commonC, kg: kgFor(commonC, 0.55), value: 34 },
    { sp: uncommonB, kg: kgFor(uncommonB, 0.5), value: 226 },
    { sp: koi, kg: 3.1, value: 196 },
  ];
  state.dayLog = entries.map((e) => logEntry(e.sp, e.kg, e.value));
  state.creel = entries.slice(-3).map((e) => creelEntry(e.sp, e.kg, e.value));

  state.phase = PHASE_CAUGHT;
  state.fish = {
    species: koi,
    kg: 3.1,
    value: 196,
    x: 480,
    y: FIELD.waterY - 10,
    stamina: 0,
    progress: 100,
    tension: 0,
    running: false,
    leaping: true,
    leapTimer: 0.4,
  };
  state.lastCatch = {
    species: koi,
    speciesId: koi.id,
    name: koi.name,
    rarity: koi.rarity,
    kg: 3.1,
    value: 196,
  };
  state.bobber = { x: 480, y: FIELD.waterY, vx: 0, vy: 0, inWater: true };
  state.message = 'Caught a Moonfin Koi!';
  state.messageTimer = 4;
}

export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  const key = String(name || 'cover').toLowerCase();
  if (key === 'fight') {
    stageFight(state);
  } else if (key === 'shop') {
    stageShop(state);
  } else if (key === 'night') {
    stageNight(state);
  } else {
    stageCover(state);
  }
  // Do not step the world here: fight/caught scenes would advance and
  // spoil the composed frame. state.time already sets the animation phase.
  return { screen: 'play', best: state.bestKg };
}
