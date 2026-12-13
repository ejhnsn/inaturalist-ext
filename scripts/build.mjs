import { execFileSync } from 'node:child_process';
import { copyFile, lstat, mkdir, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const dist = join(root, 'dist');
const browsers = ['chrome', 'firefox'];
const notices = ['LICENSE', 'THIRD_PARTY_NOTICES.txt'];

// Only package known inputs. Never walk the checkout or include unrelated local files.
const assets = [
  'arrive-2.4.1.min.js', 'background.js', 'content-observation.js',
  'content-score-crop.js', 'content-taxa.js', 'content-upload.js',
  'cropper.min.css', 'cropper.min.js', 'domContext.js', 'gradient.css',
  'icon128.png', 'icon16.png', 'icon48.png', 'logging.js', 'options.html',
  'options.js', 'sidebar.css',
];
const sources = [
  'README.md', ...notices, 'scripts/build.mjs', 'shared/manifest.json',
  ...assets.map(name => `shared/${name}`),
  ...browsers.map(browser => `browsers/${browser}/manifest.json`),
  'third-party/arrive-2.4.1/arrive.js',
  'third-party/cropperjs-1.6.2/cropper.js',
  'third-party/cropperjs-1.6.2/cropper.css',
];

for (const name of sources) {
  const path = join(root, name);
  if (!(await lstat(path)).isFile() || await realpath(path) !== path) {
    throw new Error(`Expected a regular source file without symlinks: ${name}`);
  }
}

async function pack(name, cwd, files) {
  const archive = join(dist, name);
  // Info-ZIP otherwise updates old archives in place, retaining obsolete entries.
  await rm(archive, { force: true });
  execFileSync('zip', ['-q', '-X', '-9', archive, ...files], {
    cwd, env: { PATH: process.env.PATH, TZ: 'UTC' },
  });
  console.log(`Packaged ${archive}`);
}

const readManifest = async dir => JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
const shared = join(root, 'shared');
const common = await readManifest(shared);
for (const browser of browsers) {
  const specific = await readManifest(join(root, 'browsers', browser));
  const output = join(dist, browser);
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const name of assets) {
    await copyFile(join(shared, name), join(output, name));
  }
  for (const name of notices) {
    await copyFile(join(root, name), join(output, name));
  }
  const manifest = { ...common, ...specific };
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const files = ['manifest.json', ...notices, ...assets];
  // Normalize ZIP timestamps on generated copies only.
  const timestamp = new Date('2000-01-01T00:00:00Z');
  for (const name of files) await utimes(join(output, name), timestamp, timestamp);
  await pack(`${browser}.zip`, output, files);
  await copyFile(join(dist, `${browser}.zip`),
    join(dist, `inaturalist-enhancement-suite-${browser}-${manifest.version}.zip`));
}

await pack('firefox-source.zip', root, sources);
