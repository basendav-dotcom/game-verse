# The Drowned Halls

The Poolrooms game is included in Game-Verse as the `original-poolrooms` local game. It uses Three.js bundled by Vite; the game does not load external assets or require a separate download.

## Run and publish

```sh
npm install
npm run dev
npm run build
npm run deploy
```

The game is available from the Game-Verse catalog at `/play/original-poolrooms`. The post-build step also emits GitHub Pages' `404.html` SPA fallback so direct links and embedded play routes load correctly. `npm run deploy` publishes the built site to the GitHub Pages destination configured for this repository.

## Embed the game

If another page on your site should display the game, embed the Game-Verse play route:

```html
<iframe
  src="https://basendav-dotcom.github.io/play/original-poolrooms"
  title="The Drowned Halls"
  allow="fullscreen; autoplay"
  allowfullscreen
  style="width: 100%; min-height: 700px; border: 0"
></iframe>
```

Pointer lock is requested only after the player selects **Enter the Poolrooms**. The browser may show its standard pointer-lock prompt. The game is designed for desktop keyboard and mouse controls.
