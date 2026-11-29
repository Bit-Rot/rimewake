# Rimewake

A five-battle winter deckbuilder. Defend the ward with spells, delay enemy countdowns with Snow, and upgrade individual cards at charm shrines.

[Play Rimewake](https://bit-rot.github.io/rimewake/)

## Controls

- Select a spell and then a highlighted target, or drag it onto a target.
- Press **1–5** to select a spell, the **arrow keys** to choose a target, **Enter** to cast, and **Esc** to cancel.
- Click the redraw bell or press **R**. A lit redraw bell spends zero beats. The wave bell calls the next wave early.
- The title screen can resume the last route, battle entry, or pending reward. Starting a new expedition replaces the current checkpoint.

## Development

Node 22 and npm are required. In a Docker development checkout at `/workspace`:

```sh
npm ci
npm run dev -- --port 4319
```

To check a production build under the Pages subpath:

```sh
npm run check
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:browser
```

The browser suite drives the fixed-seed five-battle victory, charms, rewards, checkpoint reload, loss, desktop controls, and touch. Captures are written to `out/browser`.

The rules reducer in `src/rules.ts` accepts commands and returns a new battle state plus ordered presentation events. The browser controller handles input and node checkpoints. Three.js renders the illustrated stage with orthographic sprites, layered motion, and snow. Keyboard and touch controls use HTML buttons over the stage.

Pages publishes the static Vite build from `main` using GitHub Actions. Browser saves live on the device. See [art provenance](ART.md) for source and packaging details.
