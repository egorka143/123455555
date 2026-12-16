const express = require('express');
const fs = require('fs');
const path = require('path');
const { resolveSafePath } = require('./services/safePath');
const { streamMedia } = require('./services/mediaStream');
const { buildArchive } = require('./services/archive');

const app = express();
const PORT = process.env.PORT || 3000;

const MEDIA_DIR = path.join(__dirname, 'media');
const FILES_DIR = path.join(__dirname, 'files');
const PUBLIC_DIR = path.join(__dirname, 'public');

app.use(express.static(PUBLIC_DIR));

app.get('/api/media', async (req, res) => {
  try {
    const entries = await fs.promises.readdir(MEDIA_DIR, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile())
      .map((e) => {
        const st = fs.statSync(path.join(MEDIA_DIR, e.name));
        return { name: e.name, size: st.size };
      });
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/files', async (req, res) => {
  try {
    const entries = await fs.promises.readdir(FILES_DIR, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile())
      .map((e) => {
        const st = fs.statSync(path.join(FILES_DIR, e.name));
        return { name: e.name, size: st.size };
      });
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stream/:filename', async (req, res) => {
  let fullPath;
  try {
    fullPath = resolveSafePath(MEDIA_DIR, req.params.filename);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
  await streamMedia(req, res, fullPath);
});

app.get('/api/archive', async (req, res) => {
  await buildArchive(res, FILES_DIR, req.query.files);
});

app.listen(PORT, () => {
  console.log(`Server running: http://localhost:${PORT}`);
});