# flower · three.js

An interactive Three.js WebGL experience that gathers **22,000** instances of *"I love you Aanya"* in **English and Hindi** (`I love you Aanya` & `मैं तुमसे प्यार करता हूँ आन्या`) into a blooming 3D layered flower above a wind-swaying meadow, paired with a frosted-glass audio deck.

## Features

- **22,000 Instanced Phrases in 1 Draw Call:** Rendered via a mipmapped `CanvasTexture` atlas (`1024×256`) and GPU-animated `InstancedBufferGeometry` + custom GLSL `ShaderMaterial`.
- **Two-Stage Bud-to-Bloom Animation:** Phrases swirl inward from a dark-silhouette ribbon storm into a closed upright bud before all 6 petal tiers unfurl layer by layer.
- **Sculpted 3D Petals & Meadow:** Smooth rounded petal backing meshes with clipped parallel text weaves, plus a stationary base meadow of `1,800` wind-swaying grass blades and `95` wildflowers.
- **Frosted-Glass Audio Deck:** Right-side glass player looping the `2:15–2:45` segment of `public/tu.mp3` with Play/Pause, live progress scrubber, and animated equalizer bars.
- **Interactive Controls:** Drag to orbit, scroll/pinch to zoom right up to individual phrases, right-drag/two-finger pan, and press **`R`** to replay the assembly and bloom animation.

## Tech Stack

- **Three.js** (`^0.174.0`) — `WebGLRenderer`, `OrbitControls`, `InstancedBufferGeometry`, custom GLSL shaders
- **Vite** (`^6.2.0`) — Dev server & production bundler
- Vanilla JavaScript (ES modules) & CSS

## Project Structure

```text
├── index.html
├── package.json
├── public/
│   └── tu.mp3                # Audio track for the glass deck
└── src/
    ├── audioDeck.js          # Play/pause, seek bar & 2:15–2:45 clip loop
    ├── flowerGeometry.js     # Sculpted 6-tier petals, stem, leaves & 22k instances
    ├── flowerShader.js       # GPU scatter, bud-to-bloom & text clipping shaders
    ├── languages.js          # English & Hindi "I love you Aanya" phrases
    ├── main.js               # Scene, camera, OrbitControls & HUD counters
    ├── meadow.js             # Instanced wind-swaying grass & wildflowers
    ├── style.css             # Dark stage layout & frosted-glass audio deck
    └── textAtlas.js          # Crisp offscreen canvas text atlas generator
```

## Local Development

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173/`).

### Production Build

```bash
npm run build
npm run preview
```

## Deploy on Vercel

1. Push this repository to GitHub (or run `npx vercel --prod` directly from the project root).
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Use the default Vite settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
