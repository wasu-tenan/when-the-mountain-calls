[![When the Mountain Calls](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![Rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/wasu-tenan/when-the-mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![Reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/wasu-tenan/when-the-mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

# When the Mountain Calls: The ASCII Roguelike

An original desktop browser ASCII roguelike in nine regions — one `@`, one quest, one way home. Built for the [make.fun bounty](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) "When the Mountain Calls".

## Play it

Open `game/index.html` in a browser, or serve the folder:

```sh
node serve.ts
# game/ is on http://localhost:8080
```

Move with arrows / WASD. One keypress is one turn. `?seed=N` picks the mountain; the same seed always builds the same pass, the same quest, the same clue.

## The climb

Nine connected regions, from the Trailhead of the Low Pines to the Summit Shrine. One quest per seed:

- **Recover the relic** — the Ember of the First Fire, sleeping in a dark cavern.
- **Break the curse** — the Shrine of the Hollow King, which needs the Sunward Charm.
- **Drive out the beast** — the White Maw, scared off by the Goat-Horn or beaten down with the Iron Pick.

The cairn stone (`C`) in region 2 or 3 tells the truth: the exact region your quest lies in. The weathered signs (`?`) lie — they name the wrong region. Gear is placed before the danger that needs it: the Cairn Lantern before the dark, the Climbing Rope before the chasm, the Crampons before the ice.

Every ordinary encounter is a real decision. A snow-wolf runs twice as fast as you in the open — throw a ration (5) to distract it, sound the horn (3) to scatter the pack, lure it onto ice where it slips, or fight it and pay the counterattack. A mountain bandit holds the one-wide pass and never leaves his post — pay his 2-ration toll, fight him, or take the long way round. A storm-wraith cannot be hurt by fists at all until the lantern burns. Rations are the clock: the road eats one every 120 turns, hunger eats you when they run out.

Finish the quest and the pass changes behind you — avalanche rubble blocks old ground, drifts shift, new wolves prowl the high trail, and ration caches wait by the way home. Death ends the run; victory is reaching the trailhead (`H`) alive.

## Files

- `game/index.html` + `game/src/*.js` — the game (canvas ASCII, no network, static files only).
- `main.ts` — the kit entrypoint; copies `game/` and `screenshots/` and writes `dossier.json`.
- `screenshots/` — four real frames from seed 7 (`?shot=start|encounter|gear|end&seed=7`).
- `vendor/makefun-game.ts` — kit code, unchanged.

ASCII art drawn in code; no asset pack used. Original work by [@wasu-tenan](https://github.com/wasu-tenan).
