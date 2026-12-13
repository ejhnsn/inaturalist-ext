const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../shared/content-score-crop.js'), 'utf8');

test('Cropper preview opts into anonymous loading for Firefox canvas export', () => {
  const preview = source.match(/<img\b[^>]*id="inat-crop-image"[^>]*>/);
  assert.match(preview[0], /crossorigin="anonymous"/);
});

test('a blocked JPEG export replaces the loading message and skips scoring', async () => {
  const handler = source.slice(source.indexOf('async function handleCrop()'), source.indexOf('// Display CV results'));
  const loading = { style: {} };
  let requests = 0;
  const handleCrop = vm.runInNewContext('(' + handler + ')', {
    cropper: { getCroppedCanvas: () => ({
      toDataURL() { throw new DOMException('Canvas export blocked', 'SecurityError'); }
    }) },
    modal: { querySelector: selector => selector === '.inat-crop-results-loading'
      ? loading : { classList: { add() {} } } },
    cvResultsCache: null,
    logError() {},
    callScoreImageAPI() { requests++; }
  });
  await handleCrop();
  assert.equal(loading.textContent, 'Error: Canvas export blocked');
  assert.equal(loading.style.display, 'block');
  assert.equal(requests, 0);
});
