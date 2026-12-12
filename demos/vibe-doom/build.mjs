import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const FILES = [
  'src/config.js',
  'src/assets.js',
  'src/audio.js',
  'src/levels.js',
  'src/world.js',
  'src/ai.js',
  'src/renderer.js',
  'src/input.js',
  'src/game.js',
];

const bundle = FILES.map((rel) => {
  const fullPath = path.join(__dirname, rel);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing source file: ${rel}`);
  }
  const code = fs.readFileSync(fullPath, 'utf8');
  return `// === ${rel} ===\n${code}`;
}).join('\n\n');

const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>DOOM - HTML5 Autónomo</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 100%;
      height: 100%;
      background: #050507;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
      -webkit-user-select: none;
    }
    #game {
      display: block;
      width: min(100vw, calc(100vh * 16 / 10));
      height: auto;
      aspect-ratio: 16 / 10;
      max-width: 100vw;
      max-height: 100vh;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
      background: #000;
      box-shadow: 0 0 32px rgba(0, 0, 0, 0.9);
      cursor: crosshair;
    }
  </style>
</head>
<body>
  <canvas id="game" width="480" height="300"></canvas>
  <script>
${bundle}
  </script>
</body>
</html>
`;

const outPath = path.join(__dirname, 'doom.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built ${outPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
