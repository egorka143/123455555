const fs = require('fs');
const fsp = require('fs/promises');
const archiver = require('archiver');
const { resolveSafePath } = require('./safePath');

async function buildArchive(res, filesDir, fileNames) {
  const list = Array.isArray(fileNames)
    ? fileNames
    : typeof fileNames === 'string'
      ? [fileNames]
      : [];

  if (list.length === 0) {
    return res.status(400).json({ error: 'Не выбрано ни одного файла' });
  }

  const resolved = [];
  for (const name of list) {
    let fullPath;
    try {
      fullPath = resolveSafePath(filesDir, name);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }

    try {
      const st = await fsp.stat(fullPath);
      if (!st.isFile()) {
        return res.status(404).json({ error: `Файл не является обычным: ${name}` });
      }
    } catch {
      return res.status(404).json({ error: `Файл не найден: ${name}` });
    }

    resolved.push({ name, fullPath });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="bundle.zip"');

  const archive = archiver('zip', { zlib: { level: 9 } });

  archive.on('error', (err) => {
    console.error('Archive error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Ошибка сборки архива' });
    } else {
      res.end();
    }
  });

  let aborted = false;
  res.on('close', () => {
    if (!res.writableEnded && !aborted) {
      aborted = true;
      console.warn('Клиент закрыл соединение — прерываем архив');
      archive.abort();
    }
  });

  const manifest = [
    `Дата сборки: ${new Date().toISOString()}`,
    `Количество файлов: ${resolved.length}`,
    'Список файлов:',
    ...resolved.map((f, i) => `  ${i + 1}. ${f.name}`),
  ].join('\n');
  archive.append(manifest, { name: 'manifest.txt' });

  archive.pipe(res);
  for (const f of resolved) {
    archive.file(f.fullPath, { name: f.name });
  }

  try {
    await archive.finalize();
  } catch (err) {
    console.error('Finalize error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Ошибка финализации архива' });
    else res.end();
  }
}

module.exports = { buildArchive };