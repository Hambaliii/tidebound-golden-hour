// Tidebound: Golden Hour Fishing — static game configuration.
// Everything here is data: playfield, fish catalogue, shop tiers, weather.
// world.js reads these tables but never mutates them, so the whole game
// can be rebalanced by editing this one file.

/** Logical canvas size; the renderer scales it to fit the viewport.
 *  The waterline sits at about a third of the frame height so most of
 *  the scene is the underwater reef, like a side-view aquarium. */
export const FIELD = { width: 1280, height: 720, waterY: 252 };

/** Fixed simulation step (seconds); the main loop accumulates real time
 *  and advances the world in these slices so physics stays stable. */
export const STEP = 1 / 60;

/** Length of one in-game day, in real seconds of play. */
export const DAY_LENGTH_SEC = 180;

/** localStorage key for the persistent save (coins, gear, records). */
export const SAVE_KEY = 'tidebound-save-v1';

/**
 * Rarity tiers. `weight` is the base encounter weight used when a hooked
 * fish is rolled; bait and weather multipliers bend these weights toward
 * the rarer tiers. `color` tints rarity labels, cards, and glows.
 */
export const RARITY = {
  common: { label: 'Common', color: '#9fb4c7', weight: 100 },
  uncommon: { label: 'Uncommon', color: '#7fd08a', weight: 45 },
  rare: { label: 'Rare', color: '#4db2ff', weight: 18 },
  epic: { label: 'Epic', color: '#c77dff', weight: 6 },
  legendary: { label: 'Legendary', color: '#ffb703', weight: 1.6 },
};

/**
 * The fourteen original species of Tidebound Bay.
 * - minKg/maxKg: weight range; the roll is skewed low, so a near-max
 *   specimen is a genuine trophy.
 * - coinsPerKg: sale value per kilogram before a small random bonus.
 * - fight (0.2..1): drives tension build-up and pull strength in a fight.
 * - color/belly: body and belly hex colors for the drawn fish.
 * - length: base draw length in px (40..150), scaled a little by weight.
 * - zone: minimum boat tier that can reach this species' water. Deeper
 *   zones (unlocked by better boats) hold the richer fish.
 * - blurb: one-line flavour for the catch card and day log.
 */
export const SPECIES = [
  // Common — the everyday catch that funds the early upgrades.
  { id: 'glassfin-minnow', name: 'Glassfin Minnow', rarity: 'common', minKg: 0.05, maxKg: 0.6,
    coinsPerKg: 10, fight: 0.22, color: '#cfe8f5', belly: '#f2fbff', length: 48, zone: 0,
    blurb: 'So clear you can watch its heartbeat.' },
  { id: 'amber-sunperch', name: 'Amber Sunperch', rarity: 'common', minKg: 0.1, maxKg: 1.2,
    coinsPerKg: 11, fight: 0.28, color: '#f2a541', belly: '#ffd98a', length: 64, zone: 0,
    blurb: 'It glows like bottled late-afternoon light.' },
  { id: 'copper-carp', name: 'Copper Carp', rarity: 'common', minKg: 0.3, maxKg: 3.5,
    coinsPerKg: 10, fight: 0.32, color: '#b87333', belly: '#e8b07d', length: 96, zone: 0,
    blurb: 'Old dockhands swear it can hear a dropped coin.' },
  { id: 'reed-darter', name: 'Reed Darter', rarity: 'common', minKg: 0.08, maxKg: 0.8,
    coinsPerKg: 12, fight: 0.25, color: '#6abf69', belly: '#d9f2c2', length: 56, zone: 0,
    blurb: 'It threads the reeds faster than the eye can follow.' },
  // Uncommon — a step up in both fight and payday.
  { id: 'pearl-catfish', name: 'Pearl Catfish', rarity: 'uncommon', minKg: 0.4, maxKg: 5,
    coinsPerKg: 24, fight: 0.48, color: '#d9d3e8', belly: '#ffffff', length: 110, zone: 0,
    blurb: 'Its whiskers are tipped with tiny river pearls.' },
  { id: 'ember-trout', name: 'Ember Trout', rarity: 'uncommon', minKg: 0.3, maxKg: 3,
    coinsPerKg: 26, fight: 0.52, color: '#e4572e', belly: '#ffb59a', length: 88, zone: 1,
    blurb: 'Warm to the touch, as if it swallowed a coal.' },
  { id: 'violet-reefbass', name: 'Violet Reefbass', rarity: 'uncommon', minKg: 0.5, maxKg: 4.5,
    coinsPerKg: 24, fight: 0.45, color: '#7b5ea7', belly: '#cbb8ff', length: 102, zone: 1,
    blurb: 'It haunts the purple shadows under the pier.' },
  // Rare — the fish that make a day.
  { id: 'lantern-pike', name: 'Lantern Pike', rarity: 'rare', minKg: 0.8, maxKg: 7,
    coinsPerKg: 65, fight: 0.68, color: '#f6d365', belly: '#fff3b0', length: 130, zone: 1,
    blurb: 'A living lamp that hunts the dusk shallows.' },
  { id: 'storm-eel', name: 'Storm Eel', rarity: 'rare', minKg: 0.6, maxKg: 6,
    coinsPerKg: 70, fight: 0.72, color: '#3d5a80', belly: '#98c1d9', length: 140, zone: 2,
    blurb: 'It only rises when thunder rolls over the bay.' },
  { id: 'moonfin-koi', name: 'Moonfin Koi', rarity: 'rare', minKg: 0.4, maxKg: 5,
    coinsPerKg: 60, fight: 0.62, color: '#e8e8f0', belly: '#ffffff', length: 108, zone: 2,
    blurb: 'Its fins shimmer like moonlight on still water.' },
  // Epic — heavy, furious, and worth a week of commons.
  { id: 'gilded-sturgeon', name: 'Gilded Sturgeon', rarity: 'epic', minKg: 2, maxKg: 14,
    coinsPerKg: 150, fight: 0.86, color: '#d4af37', belly: '#f7e7a0', length: 148, zone: 2,
    blurb: 'Armoured in gold leaf, older than the harbour itself.' },
  { id: 'crimson-arowana', name: 'Crimson Arowana', rarity: 'epic', minKg: 1, maxKg: 7,
    coinsPerKg: 160, fight: 0.82, color: '#c1121f', belly: '#ff8fa3', length: 132, zone: 3,
    blurb: 'A red ribbon of muscle that leaps for dragonflies.' },
  // Legendary — the two names whispered at the dock.
  { id: 'golden-hour-marlin', name: 'Golden Hour Marlin', rarity: 'legendary', minKg: 8, maxKg: 45,
    coinsPerKg: 340, fight: 0.97, color: '#ffb703', belly: '#ffe29a', length: 150, zone: 3,
    blurb: 'It surfaces only while the sun touches the water.' },
  { id: 'tidebound-leviathan', name: 'Tidebound Leviathan', rarity: 'legendary', minKg: 12, maxKg: 80,
    coinsPerKg: 410, fight: 1, color: '#2a9d8f', belly: '#a7e8e0', length: 150, zone: 3,
    blurb: 'The bay itself, given fins and a heartbeat.' },
];

/**
 * Boat tiers. The fisher starts on the rock (tier 0); buying a boat
 * moves the fishing spot onto the water and unlocks a deeper zone:
 * species whose `zone` is at most the boat tier can be hooked, and
 * every catch sells for `valueMult` times its base value (deeper
 * water, fresher fish, better prices at the dock).
 */
export const BOATS = [
  { name: 'Rocky Perch', zone: 'Shallows', valueMult: 1, price: 0 },
  { name: 'Wooden Rowboat', zone: 'Reef Edge', valueMult: 1.15, price: 400 },
  { name: 'Motor Boat', zone: 'Deep Reef', valueMult: 1.3, price: 1200 },
  { name: 'Fishing Trawler', zone: 'Abyssal Trench', valueMult: 1.5, price: 3000 },
];

/** Rod tiers. `power` multiplies reel-in progress speed, so a better
 *  rod shortens fights and leaves less time for the line to snap. */
export const RODS = [
  { name: 'Tidebound Bamboo 180', power: 1, price: 0 },
  { name: 'Tidebound Cedar X7', power: 1.35, price: 180 },
  { name: 'Tidebound Carbon Pro', power: 1.8, price: 650 },
  { name: 'Tidebound Aurora GT', power: 2.5, price: 2200 },
];

/** Playable fisher characters. Purely cosmetic: every fisher casts,
 *  fights, and earns identically. The renderer draws each one
 *  procedurally; `accent` tints the picker ring and name plate. */
export const CHARACTERS = [
  { id: 'penguin', name: 'Penguin', accent: '#ffb703' },
  { id: 'cat', name: 'Cat', accent: '#ff8c2e' },
  { id: 'lion', name: 'Lion', accent: '#d9a83f' },
  { id: 'tiger', name: 'Tiger', accent: '#e4572e' },
  { id: 'bear', name: 'Bear', accent: '#8a5a33' },
];

/** Line tiers. The line snaps the instant tension reaches maxTension,
 *  so stronger line buys headroom against epic and legendary runs. */
export const LINES = [
  { name: 'Hemp Line', maxTension: 100, price: 0 },
  { name: 'Braided Line', maxTension: 130, price: 240 },
  { name: 'Titan Line', maxTension: 170, price: 900 },
];

/** Baits. biteMult shortens the wait for a bite; rareMult bends the
 *  species roll toward rarer fish. One bait is consumed per cast that
 *  lands in the water; shop purchases add five at a time. */
export const BAITS = [
  { id: 'crumb', name: 'Bread Crumb', price: 5, biteMult: 1, rareMult: 1 },
  { id: 'worm', name: 'River Worm', price: 14, biteMult: 1.3, rareMult: 1.4 },
  { id: 'shrimp', name: 'Glow Shrimp', price: 38, biteMult: 1.6, rareMult: 2.2 },
  { id: 'lure', name: 'Golden Lure', price: 120, biteMult: 2, rareMult: 3.5 },
];

/** Daily weather, rolled fresh each morning (weighted toward fair days).
 *  Rougher weather bites faster and draws out rarer fish. */
export const WEATHERS = [
  { id: 'clear', name: 'Clear Skies', biteMult: 1, rareMult: 1 },
  { id: 'breeze', name: 'Soft Breeze', biteMult: 1.15, rareMult: 1.1 },
  { id: 'rain', name: 'Warm Rain', biteMult: 1.35, rareMult: 1.3 },
  { id: 'storm', name: 'Storm Surge', biteMult: 1.6, rareMult: 1.8 },
];

/** Coin target for a day — the number the day-end summary judges the
 *  catch against. It grows 90 coins a day, so gear and bait upgrades
 *  are required to stay ahead of it. */
export function dailyTarget(day) {
  return 120 + day * 90;
}
