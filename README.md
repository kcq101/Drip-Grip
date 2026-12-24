# Drip Grip

A portrait touch game for phones (Android and iPhone browsers). The roof leaks, and every drip that hits the floor tightens the jumper-cable clamps on his chest. Catch the drips in the bucket, toss it out the window when it gets heavy, and survive each timed night.

## Run it

There is no build step, but it needs a web server because it uses JavaScript modules:

    python3 -m http.server 8000

Then open http://localhost:8000. Three.js and the fonts load from the web, so you need a connection.

To play on a phone, host the folder on any static host, such as GitHub Pages.

## Controls

- Drag anywhere to run left, right, forward and back (arrow keys on a computer).
- Stand in the glowing ring at the back to throw the water out the window.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page, top bars, title and end screens |
| `game.js` | Rules, levels, touch controls, 2D drawing. Difficulty is in `TUNE` and `nightRules` at the top |
| `hero.js` | 3D character, bucket, clamps and chain (Three.js) |
| `hat.js` | His Santa hat |
| `sounds.js` | Synthesised sound effects and music |
| `assets/character.js` | Character model and animations (GLB as base64) |
| `assets/*.jpg` | Loft background and character textures |

## Music

The songs are MP3 files in `assets/`, listed in `SONGS` at the top of `sounds.js`. The first is the default, they loop in order, and the pause screen has a button to switch. To add one:

    { name: 'My song', file: 'assets/my-song.mp3' },
