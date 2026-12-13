const { before, test } = require('node:test');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
before(() => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs')]);
});

test('both builds share the same features and ship all referenced files', () => {
  const common = require('../shared/manifest.json');

  for (const browser of ['chrome', 'firefox']) {
    const dir = path.join(root, 'dist', browser);
    const { background, browser_specific_settings, ...manifest } =
      JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest, common);

    if (browser === 'firefox') {
      assert.deepEqual(background, { scripts: ['background.js'] });
      assert.ok(browser_specific_settings.gecko.id);
      assert.equal(browser_specific_settings.gecko.strict_min_version, '140.0');
      assert.equal(browser_specific_settings.gecko_android.strict_min_version, '142.0');
    } else {
      assert.deepEqual(background, { service_worker: 'background.js' });
      assert.equal(browser_specific_settings, undefined);
    }

    const assets = new Set([
      ...Object.values(manifest.icons),
      manifest.options_ui.page, 'options.js', 'background.js',
      ...manifest.content_scripts.flatMap(script => script.js),
      ...manifest.web_accessible_resources.flatMap(entry => entry.resources)
    ]);
    const notices = ['LICENSE', 'THIRD_PARTY_NOTICES.txt'];
    assert.deepEqual(fs.readdirSync(dir).sort(), ['manifest.json', ...notices, ...assets].sort());
    for (const name of notices) {
      assert.deepEqual(fs.readFileSync(path.join(dir, name)), fs.readFileSync(path.join(root, name)));
    }
    const archive = path.join(root, 'dist', `${browser}.zip`);
    const versioned = path.join(root, 'dist', `inaturalist-enhancement-suite-${browser}-${common.version}.zip`);
    assert.deepEqual(fs.readFileSync(archive), fs.readFileSync(versioned));
    const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n');
    assert.deepEqual(entries.sort(), fs.readdirSync(dir).sort());
    for (const name of entries) {
      assert.deepEqual(execFileSync('unzip', ['-p', archive, name]), fs.readFileSync(path.join(dir, name)));
    }
    for (const name of assets) {
      assert.deepEqual(fs.readFileSync(path.join(dir, name)), fs.readFileSync(path.join(root, 'shared', name)));
    }
  }
});

test('AMO sources rebuild the submitted Firefox files outside the checkout', t => {
  const work = fs.mkdtempSync(path.join(tmpdir(), 'amo-review-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const archive = path.join(root, 'dist', 'firefox-source.zip');
  const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n');
  const shared = fs.readdirSync(path.join(root, 'dist/firefox'))
    .filter(name => !['LICENSE', 'THIRD_PARTY_NOTICES.txt'].includes(name));
  assert.deepEqual(entries.sort(), [
    'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'scripts/build.mjs',
    'browsers/chrome/manifest.json', 'browsers/firefox/manifest.json',
    'third-party/arrive-2.4.1/arrive.js',
    'third-party/cropperjs-1.6.2/cropper.js', 'third-party/cropperjs-1.6.2/cropper.css',
    ...shared.map(name => `shared/${name}`),
  ].sort());
  execFileSync('unzip', ['-q', archive, '-d', work]);
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: work, env: { PATH: process.env.PATH } });
  execFileSync('unzip', ['-q', path.join(root, 'dist/firefox.zip'), '-d', 'submitted'], { cwd: work });
  execFileSync('unzip', ['-q', 'dist/firefox.zip', '-d', 'rebuilt'], { cwd: work });
  execFileSync('diff', ['-r', 'submitted', 'rebuilt'], { cwd: work });
});
