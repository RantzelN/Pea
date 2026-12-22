import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { tick } from './process.js';

const port = process.env.API_PORT || 4000;
const app = createApp();

// `npm run build && npm start` serves the compiled UI from the same process.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
setInterval(tick, 36e5); // reminders, closing and retries also run when nobody is using the app
app.listen(port, () => console.log(`PEA reference API (sample data) on http://localhost:${port}`));
