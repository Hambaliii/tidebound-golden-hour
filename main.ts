// Tidebound: Golden Hour Fishing — make.fun entry program.
//
// A cozy golden-hour fishing game: charge a cast from the dock, strike on
// the bite, fight fish on a tension meter, sell the creel, upgrade rods,
// lines, and bait, and chase the daily target across changing weather.
//
// Run locally:
//   node serve.ts                                  (play at http://localhost:8080)
//   MAKEFUN_OUTPUT_DIR=out node main.ts            (build the dossier into ./out)
//
// This program copies the static game and screenshots into the output
// directory and writes dossier.json via the vendored make.fun kit.
// Standard library only; Node 22.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyGame(): void {
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
}

function copyScreenshots(): void {
  const shotsOut = join(out, 'screenshots');
  mkdirSync(shotsOut, { recursive: true });
  const shotsIn = join(root, 'screenshots');
  if (existsSync(shotsIn)) {
    cpSync(shotsIn, shotsOut, { recursive: true });
  }
}

function writeDossier(): void {
  // buildDossier returns raw bytes; write them as-is, never stringify.
  const bytes = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), bytes);
}

function main(): void {
  copyGame();
  copyScreenshots();
  writeDossier();
  console.log(`Tidebound dossier written to ${join(out, 'dossier.json')}`);
}

try {
  main();
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`Dossier error: ${error.message}`);
    console.error(
      'Hint: run locally with `MAKEFUN_OUTPUT_DIR=out node main.ts` ' +
        'and make sure game/ plus at least 3 screenshots are present.',
    );
    process.exitCode = 1;
  } else {
    throw error;
  }
}
