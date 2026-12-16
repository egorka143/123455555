const path = require('path');

function resolveSafePath(baseDir, filename) {
  if (typeof filename !== 'string' || filename.length === 0) {
    const err = new Error('Имя файла не указано');
    err.status = 400;
    throw err;
  }

  if (filename !== path.basename(filename)) {
    const err = new Error('Недопустимое имя файла');
    err.status = 400;
    throw err;
  }

  const baseResolved = path.resolve(baseDir);
  const targetResolved = path.resolve(baseDir, filename);

  const rel = path.relative(baseResolved, targetResolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    const err = new Error('Path traversal detected');
    err.status = 400;
    throw err;
  }

  return targetResolved;
}

module.exports = { resolveSafePath };