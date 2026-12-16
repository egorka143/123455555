const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { pipeline } = require('stream/promises');

const CHUNK_SIZE = 1024 * 1024; 

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

function getMimeType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}


async function streamMedia(req, res, filePath) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('not a file');
  } catch {
    return res.status(404).json({ error: 'Файл не найден' });
  }

  const fileSize = stat.size;
  const mimeType = getMimeType(filePath);
  const rangeHeader = req.headers.range;

  if (!rangeHeader) {
    res.writeHead(200, {
      'Content-Type': mimeType,
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
    });
    try {
      await pipeline(fs.createReadStream(filePath), res);
    } catch (err) {
      if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.error('Stream error:', err);
      }
    }
    return;
  }

  const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
  if (!match) {
    return res
      .status(416)
      .set('Content-Range', `bytes */${fileSize}`)
      .end();
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : start + CHUNK_SIZE - 1;
  const end = Math.min(requestedEnd, fileSize - 1);

  if (start >= fileSize || start > end || end < 0) {
    return res
      .status(416)
      .set('Content-Range', `bytes */${fileSize}`)
      .end();
  }

  const contentLength = end - start + 1; 

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': contentLength,
    'Content-Type': mimeType,
  });

  const stream = fs.createReadStream(filePath, { start, end });
  stream.on('error', (err) => {
    console.error('Read stream error:', err);
    res.destroy(err);
  });
  res.on('close', () => stream.destroy());

  try {
    await pipeline(stream, res);
  } catch (err) {
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.error('Pipeline error:', err);
    }
  }
}

module.exports = { streamMedia, getMimeType };