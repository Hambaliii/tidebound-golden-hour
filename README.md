# Tidebound: Golden Hour Fishing

![make.fun bounty](https://make.fun/badge/best-fishing-game-20261213-1200.svg)
![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Hambaliii/tidebound-golden-hour/rank.svg)
![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Hambaliii/tidebound-golden-hour/reward.svg)

Bounty: [Make the best fishing game on make.fun](https://make.fun/bounty/best-fishing-game-20261213-1200)

## About the game

Tidebound is a cozy dock-fishing game set across one golden day at a time. Cast from a wooden dock, strike the moment a fish bites, and fight it in on a tension meter — reel too hard while it runs and the line snaps. Sell your creel, upgrade your tackle, and chase each day's value target before night falls.

## How to play

- **Mouse / ← →** — aim the cast along the water
- **Hold SPACE / mouse, release** — charge cast power and cast
- **SPACE / click** — strike when the bite flashes
- **Hold SPACE / mouse** — reel in during the fight; release when the fish runs
- **S** — sell the creel for coins
- **B** — open/close the tackle shop (↑↓ choose, Enter buy)
- **1–4** — switch bait (crumb, worm, shrimp, lure)
- **P** — pause
- **Enter** — start the next day after the day-end summary

## Systems

- **Species & rarity** — 14 species across five rarities (common, uncommon, rare, epic, legendary), each with its own weight range, coin value, fight strength, colors, and flavor text.
- **Tension fight** — hooked fish surge and leap; keep tension in the green/yellow zones and back off during runs or the line snaps. Reel progress fills as the fish tires.
- **Bait shop** — four baits (crumb, worm, shrimp, lure) trade price against bite speed and rare-fish odds; stock up between casts.
- **Rod/line upgrades** — four rods add reeling power, three lines raise the maximum safe tension.
- **Day log & daily target** — every catch is logged with rarity, weight, and value; each day sets a coin-value target tracked in the HUD.
- **Weather** — clear, breeze, and rain days shift bite rates and rare odds, with matching skies from dawn rose to golden hour to starry night.
- **Streaks** — consecutive catches build a streak flame; your best streak and best catch are remembered.
- **Save** — progress (coins, gear, records, day) auto-saves to localStorage and restores on reload.

## Run locally

```sh
node serve.ts
# play at http://localhost:8080

MAKEFUN_OUTPUT_DIR=out node main.ts
# builds the make.fun dossier into ./out
```

## License

MIT — see [LICENSE](LICENSE).
