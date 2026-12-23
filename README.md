<div align="center">

# LOWPASS

**Fly a jet low and fast through a canyon that never ends.**
Dodge falling rocks, thread bridges and dams, skim the water. The closer you cut it, the more it pays.

[![CI](https://github.com/JoelDin/lowpass/actions/workflows/ci.yml/badge.svg)](https://github.com/JoelDin/lowpass/actions/workflows/ci.yml)
![Windows · macOS · Linux · Web](https://img.shields.io/badge/Windows%20·%20macOS%20·%20Linux%20·%20Web-ff5b1f?labelColor=121a21)
![Three.js](https://img.shields.io/badge/Three.js-WebGL%202-f4ecdf?labelColor=121a21)
![MIT](https://img.shields.io/badge/license-MIT-7cc7b2?labelColor=121a21)

[Español](README.es.md)

<a href="docs/trailer.mp4"><img src="docs/trailer.webp" alt="Gameplay: a jet under a road bridge, through a rock tunnel and stone needles in a red canyon, race gates in the jungle, lava walls, cherry blossoms and a night with northern lights" width="800"></a>

<sub><a href="docs/trailer.mp4">▶ Trailer in full quality (MP4)</a></sub>

<a href="https://joeldin.github.io/lowpass/"><img src="https://img.shields.io/badge/▶%20Play%20in%20your%20browser-ff5b1f?style=for-the-badge&labelColor=121a21" alt="Play in your browser" height="46"></a>

</div>

## Download

| | |
|---|---|
| **Windows** | [Installer](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-windows-setup.exe) · [Portable, no install](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-windows-portable.exe) |
| **macOS** | [Apple Silicon](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-macos-arm64.dmg) · [Intel](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-macos-x64.dmg) |
| **Linux** | [AppImage](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.AppImage) · [.deb](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.deb) · [.rpm](https://github.com/JoelDin/lowpass/releases/latest/download/LOWPASS-linux.rpm) |

The game works offline and is not signed with a paid certificate, so the first time your system will ask:

- **Windows**: "Windows protected your PC" → *More info* → *Run anyway*.
- **macOS**: open it once, then *System Settings → Privacy & Security → Open Anyway*.
- **Linux AppImage**: `chmod +x LOWPASS-linux.AppImage && ./LOWPASS-linux.AppImage`. If Ubuntu 24.04 or newer blocks its sandbox, use the `.deb`.

## How it plays

The stick points the nose: bank hard across the canyon, or push over into a steep dive and trade height for
speed. Let go and the jet settles back along the river. Dive at the water and it pulls out into a skim instead of
crashing. That leaves your head free for the fun part.

- **Close is good.** Near misses, bridges, wall rides and skims raise a multiplier up to ×12 and refill your boost.
- **Low is good.** Fly above the rim and the radar sees you. Then comes the missile.
- **Rocks warn you.** Dust on the wall, a ring of light where it will land. There is always a way through.
- **Barrel rolls** dash sideways, and shrug off rocks and missiles.

| Mode | |
|---|---|
| **Endless** | As far as you can. It never stops getting faster. |
| **Time Rush** | Every gate buys seconds. The centre buys more. |
| **Rockfall** | The mountains come down and you have one hull point. |
| **Daily Canyon** | One canyon a day, the same for everybody. |
| **Zen** | No damage, no clock, no radar. |

### Seven landscapes, endless canyon

The canyon is generated as you fly, from a seed, and moves through seven regions:
alpine morning, red canyon, emerald karst, blossom valley, glacier fjord, ember rift and aurora night.

<img src="docs/biomes.jpg" alt="Six of the seven regions: alpine, desert, blossom, volcanic, night and jungle" width="800">

### Eight jets

Named after winds, each with its own handling and three or four liveries. Two are yours from the start, the rest you
earn with score, distance or coins.

<img src="docs/jets.jpg" alt="Brisa, Levante, Galerna, Tramontana, Siroco, Ostro, Calima and Solano" width="800">

## Controls

| | Keyboard | Mouse | Gamepad |
|---|---|---|---|
| Steer | <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows | move | left stick |
| Boost | <kbd>Space</kbd> or <kbd>Shift</kbd> | left button | <kbd>A</kbd> or right trigger |
| Barrel roll | <kbd>Q</kbd> <kbd>E</kbd>, or double tap left/right | right button | bumpers |
| Camera | <kbd>C</kbd> | | <kbd>Y</kbd> |
| Restart · Pause · Mute · Fullscreen | <kbd>R</kbd> · <kbd>Esc</kbd> · <kbd>M</kbd> · <kbd>F</kbd> | | Start |

Up climbs by default; you can invert it in Settings, along with sensitivity, quality, units, screen shake and
language (English and Spanish). On a phone there are touch controls: hold it sideways and the
picture follows, even with the auto-rotation switched off.

## Run it from source

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/JoelDin/lowpass.git
cd lowpass
npm install
npm run dev      # in the browser
npm start        # as a desktop app
npm test
npm run dist     # installers for your system, in release/
```

## Under the hood

There are no asset files. Every mountain, jet, livery, texture, sound effect and piece of music is generated by code
in this repository, even the typeface.

- **One function shapes the world.** Terrain, collisions, obstacles and plants all read
  [`canyon.js`](src/world/canyon.js), so what you see is what you hit.
- **Obstacles are written like music**, in phrases of tension and rest, and tests fly a jet-sized box through every
  opening to prove it can be done.
- **A bot plays the game.** `tools/playtest.mjs` flies every mode faster than real time and reports crashes, scores
  and slow frames.
- More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Inspired by the closeness of *Superflight*, the flow of *Race the Sun* and the swagger of *Star Fox*.

## License

[MIT](LICENSE)
