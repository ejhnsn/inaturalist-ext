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
  const tool = cropTool();
  await tool.open();
  tool.canvas = { toDataURL() { throw new DOMException('Canvas export blocked', 'SecurityError'); } };
  await tool.modal.querySelector('.inat-crop-submit').click();
  const loading = tool.modal.querySelector('.inat-crop-results-loading');
  assert.equal(loading.textContent, 'Error: Canvas export blocked');
  assert.equal(loading.style.display, 'block');
  assert.equal(tool.requests, 0);
});

// Exercise the real modal listeners with the gallery, Cropper and clipboard supplied by the test.
function cropTool(settings = {}) {
  const elements = new Map();
  const tool = { copies: [], requests: 0 };
  function element() {
    return {
      classList: { add() {}, remove() {} },
      style: { setProperty(name, value) { this[name] = value; } },
      addEventListener(type, listener) { this[type] = listener; },
      appendChild(child) { if (child.innerHTML?.includes('Crop for CV')) tool.trigger = child; },
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, element());
        return elements.get(selector);
      }
    };
  }
  const document = {
    createElement: element, head: element(), body: { appendChild(modal) { tool.modal = modal; } },
    addEventListener() {}, getElementById() {}, querySelectorAll: () => [],
    arrive(selector, options, callback) { if (selector === '.image-gallery') callback(); },
    querySelector(selector) {
      if (selector === 'meta[name="inaturalist-api-token"]') return { content: 'fixture' };
      if (selector === '.image-gallery') return { after() {} };
      if (selector === '.image-gallery-slide.center img') return { src: 'photo.jpg' };
    },
    dispatchEvent(event) { if (event.type === 'scoreImageRequest') tool.requests++; }
  };
  const chrome = {
    storage: {
      sync: { get(defaults, callback) { callback({ ...defaults, ...settings }); } },
      onChanged: { addListener(listener) { tool.change = listener; } }
    },
    runtime: {
      getURL: name => name,
      sendMessage(request, callback) { callback({ success: true, dataUrl: 'data:image/jpeg;base64,' }); }
    }
  };
  tool.clipboard = { async write([item]) { tool.copies.push(await item['image/png']); } };
  vm.runInNewContext(source, {
    chrome, document, CustomEvent, window: {}, console: { log() {}, error() {}, warn() {} }, setTimeout: fn => fn(),
    navigator: { clipboard: tool.clipboard },
    ClipboardItem: class { constructor(data) { Object.assign(this, data); } },
    Cropper: class {
      constructor(image, options) { tool.options = options; }
      getCroppedCanvas(...args) { tool.cropArgs = args; return tool.canvas; }
      destroy() {}
    }
  });
  tool.open = async () => {
    tool.trigger.click({ preventDefault() {}, stopPropagation() {} });
    await Promise.resolve();
    tool.copy = elements.get('.inat-crop-copy');
    tool.status = elements.get('.inat-crop-copy-status');
    elements.get('#inat-crop-image').onload();
    assert.equal(tool.copy.disabled, true);
    tool.options.ready();
  };
  return tool;
}

test('handle size defaults to 12px, respects saved sizes and updates an open crop', async () => {
  const tool = cropTool();
  await tool.open();
  const size = () => tool.modal.style['--inat-crop-handle-size'];
  assert.equal(size(), '12px');
  tool.change({ cropHandleSize: { newValue: 5 } }, 'local');
  assert.equal(size(), '12px');
  for (const newValue of [5, 12, 18, 24]) {
    tool.change({ cropHandleSize: { newValue } }, 'sync');
    assert.equal(size(), newValue + 'px');
  }
  tool.change({ cropHandleSize: { newValue: -1 } }, 'sync');
  assert.equal(size(), '12px');
  const saved = cropTool({ cropHandleSize: 24 });
  await saved.open();
  assert.equal(saved.modal.style['--inat-crop-handle-size'], '24px');
});

test('copy starts during the click and writes a full-size PNG without scoring', async () => {
  const tool = cropTool();
  await tool.open();
  let encode;
  tool.canvas = { toBlob(callback, type) { assert.equal(type, 'image/png'); encode = callback; } };
  let writing = false;
  const write = tool.clipboard.write;
  tool.clipboard.write = items => { writing = true; return write(items); };
  const pending = tool.copy.click();
  assert.equal(writing, true);
  assert.equal(tool.copy.disabled, true);
  assert.deepEqual(tool.cropArgs, []);
  const image = new Blob(['crop'], { type: 'image/png' });
  encode(image);
  await pending;
  assert.deepEqual(tool.copies, [image]);
  assert.match(tool.status.textContent, /copied/);
  assert.equal(tool.copy.disabled, false);
  tool.options.crop();
  assert.equal(tool.status.textContent, '');
  assert.equal(tool.requests, 0);
});

test('copy failures allow retry and leave CV suggestions alone', async () => {
  const tool = cropTool();
  await tool.open();
  for (const canvas of [null, { toBlob(cb) { cb(null); } }, { toBlob() { throw new Error('Blocked'); } }]) {
    tool.canvas = canvas;
    await tool.copy.click();
    assert.match(tool.status.textContent, /Could not copy/);
    assert.equal(tool.copy.disabled, false);
  }
  tool.canvas = { toBlob(cb) { cb(new Blob()); } };
  tool.clipboard.write = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  await tool.copy.click();
  assert.match(tool.status.textContent, /clipboard access/);
  assert.equal(tool.copy.disabled, false);
  delete tool.clipboard.write;
  await tool.copy.click();
  assert.match(tool.status.textContent, /does not support/);
  assert.equal(tool.requests, 0);
  assert.deepEqual(tool.copies, []);
});

test('a pending copy cannot mark a different crop as copied', async () => {
  const tool = cropTool();
  await tool.open();
  let finish;
  tool.canvas = { toBlob(cb) { finish = () => cb(new Blob()); } };
  const pending = tool.copy.click();
  tool.options.crop();
  finish();
  await pending;
  assert.equal(tool.status.textContent, '');
  assert.equal(tool.copy.disabled, false);
});
