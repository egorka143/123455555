const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream/promises');

const TMP_DIR = path.join(__dirname, 'tmp');
const BIG_LOG = path.join(TMP_DIR, 'big.log');
const TARGET_SIZE = 50 * 1024 * 1024; // 50 МБ

const getMemoryMb = () => (process.memoryUsage().rss / 1024 / 1024).toFixed(2);

function generateBigFile(filePath, targetBytes) {
  return new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(filePath);
    ws.on('error', reject);
    ws.on('finish', resolve);

    let written = 0;
    let lineNo = 0;

    const writeMore = () => {
      while (written < targetBytes) {
        lineNo++;
        const line =
          `${String(lineNo).padStart(8, '0')} | ` +
          'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(4) +
          '\n';
        const chunk = Buffer.from(line);
        written += chunk.length;

        if (!ws.write(chunk)) {
          ws.once('drain', writeMore);
          return;
        }
      }
      ws.end();
    };

    writeMore();
  });
}

async function compressBuffered(src, dest) {
  const before = getMemoryMb();
  const t0 = process.hrtime.bigint();

  const data = await fsp.readFile(src);
  const gz = zlib.gzipSync(data);
  await fsp.writeFile(dest, gz);

  const t1 = process.hrtime.bigint();
  const after = getMemoryMb();
  const peak = getMemoryMb(); 
  return {
    ms: Number(t1 - t0) / 1e6,
    rssBefore: before,
    rssAfter: after,
    peak,
    size: gz.length,
  };
}

async function compressStreamed(src, dest) {
  const before = getMemoryMb();
  const t0 = process.hrtime.bigint();

  await pipeline(
    fs.createReadStream(src),
    zlib.createGzip(),
    fs.createWriteStream(dest)
  );

  const t1 = process.hrtime.bigint();
  const after = getMemoryMb();

  const stat = await fsp.stat(dest);

  return {
    ms: Number(t1 - t0) / 1e6,
    rssBefore: before,
    rssAfter: after,
    peak: after,
    size: stat.size,
  };
}

(async () => {
  await fsp.mkdir(TMP_DIR, { recursive: true });

  console.log('=== Шаг 1: генерация tmp/big.log (>= 50 МБ) ===');
  if (!fs.existsSync(BIG_LOG) || fs.statSync(BIG_LOG).size < TARGET_SIZE) {
    const t0 = Date.now();
    await generateBigFile(BIG_LOG, TARGET_SIZE);
    console.log(`Файл создан за ${Date.now() - t0} мс, размер: ` +
      (fs.statSync(BIG_LOG).size / 1024 / 1024).toFixed(2) + ' МБ');
  } else {
    console.log('big.log уже существует, пропускаем генерацию');
  }

  console.log('\n=== Шаг 2: буферизация (readFile + gzipSync + writeFile) ===');
  const bufRes = await compressBuffered(
    BIG_LOG,
    path.join(TMP_DIR, 'big-buffer.gz')
  );
  console.log(`Время: ${bufRes.ms.toFixed(2)} мс`);
  console.log(`RSS до: ${bufRes.rssBefore} МБ | после: ${bufRes.rssAfter} МБ`);
  console.log(`Размер .gz: ${(bufRes.size / 1024 / 1024).toFixed(2)} МБ`);

  console.log('\n=== Шаг 3: потоки (pipeline: createReadStream -> gzip -> createWriteStream) ===');
  const streamRes = await compressStreamed(
    BIG_LOG,
    path.join(TMP_DIR, 'big-stream.gz')
  );
  console.log(`Время: ${streamRes.ms.toFixed(2)} мс`);
  console.log(`RSS до: ${streamRes.rssBefore} МБ | после: ${streamRes.rssAfter} МБ`);
  console.log(`Размер .gz: ${(streamRes.size / 1024 / 1024).toFixed(2)} МБ`);

  console.log('\n=== Итог ===');
  const sameSize = bufRes.size === streamRes.size;
  console.log(`Размеры архивов совпадают: ${sameSize ? 'ДА' : 'НЕТ'}`);
  console.log(`Разница RAM (буфер - поток): ` +
    `${(Number(bufRes.rssAfter) - Number(streamRes.rssAfter)).toFixed(2)} МБ`);
})();