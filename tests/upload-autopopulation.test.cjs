// Run with: node --test tests/upload-autopopulation.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..', 'shared');
const content = fs.readFileSync(path.join(root, 'content-upload.js'), 'utf8');
const main = fs.readFileSync(path.join(root, 'domContext.js'), 'utf8');
const bridge = main.slice(main.indexOf('// Upload filename suggestions'), main.indexOf('// Listen for taxon selection requests'));
const coyote = { id: 42051, name: 'Canis latrans', preferred_common_name: 'Coyote', rank: 'species', is_active: true };
const owl = { id: 19743, name: 'Megascops kennicottii', preferred_common_name: 'Western Screech-Owl', rank: 'species', is_active: true };
const perch = 'Coyote_2026-12-06_00-01-30.wav';
const birdnet = 'megascops_kennicottii_79p_20261206T170928.mp4';
const plain = value => JSON.parse(JSON.stringify(value));

function harness(settings = {}, fetcher = async () => ({ ok: true, json: async () => ({ results: [coyote] }) })) {
  const intervals = new Set();
  const listeners = new Map();
  const requests = [];
  const requestTimeouts = [];
  let arrival;
  class Input extends EventTarget {
    constructor() { super(); this._value = ''; }
    get value() { return this._value; }
    set value(value) { this._value = value; }
    matches(selector) { return selector === 'input[name="taxon_name"]' && this.name === 'taxon_name'; }
  }
  const document = {
    addEventListener(name, handler) { listeners.set(name, handler); },
    dispatchEvent(event) {
      assert.equal(typeof event.detail, 'string');
      listeners.get(event.type)(event);
    },
    arrive(selector, options, handler) { arrival = handler; },
    activeElement: null
  };
  const context = vm.createContext({
    document, console: { debug() {}, log() {} }, Event, CustomEvent, URLSearchParams,
    AbortSignal: { timeout(ms) {
      assert.equal(ms, 15000);
      const controller = new AbortController();
      requestTimeouts.push(() => controller.abort());
      return controller.signal;
    } },
    window: { HTMLInputElement: Input },
    chrome: { storage: { sync: { get(defaults, callback) { callback({ ...defaults, enableCopyGeo: false, ...settings }); } } } },
    fetch: async (url, options) => { requests.push(url); return fetcher(url, options); },
    setInterval(fn) { intervals.add(fn); return fn; },
    clearInterval(fn) { intervals.delete(fn); },
    setTimeout(fn) { queueMicrotask(fn); }
  });
  vm.runInContext(content, context);
  context.window.iNatModels = { Taxon: class { constructor(taxon) { Object.assign(this, taxon); } } };
  context.window.jQuery = input => ({
    data() { return input.ready; },
    trigger(name, [taxon]) {
      assert.equal(name, 'assignSelection');
      input.card.selectedTaxon = taxon;
      input.card.id.value = String(taxon.id);
      input.value = taxon.name;
    }
  });
  vm.runInContext(bridge, context);
  function card(filename) {
    const card = new EventTarget();
    Object.assign(card, { isConnected: true, date: new Input(), species: new Input(), id: new Input(), mounted: true });
    Object.assign(card.species, { name: 'taxon_name', ready: true, card });
    card.closest = () => card;
    card.querySelector = selector => !card.mounted ? null : selector.includes('taxon_name') ? card.species : card.id;
    card.querySelectorAll = () => !card.mounted ? [] : [{ querySelector: selector => selector === '.input-group-addon' ? { querySelector: () => ({}) } : card.date }];
    card.dispatchEvent = event => {
      if (event.type === 'inatExtUploadTaxonRequest') {
        assert.equal(typeof event.detail, 'string');
        listeners.get(event.type)({ target: card, detail: event.detail });
        return true;
      }
      return EventTarget.prototype.dispatchEvent.call(card, event);
    };
    card.edit = (input = card.species, type = 'input') => {
      const event = new Event(type);
      Object.defineProperty(event, 'target', { value: input });
      card.dispatchEvent(event);
    };
    card.sound = { closest: () => card, querySelector: () => ({ textContent: `00:00${filename}` }) };
    return card;
  }
  return { context, card, arrive: card => arrival(card.sound), requests, requestTimeouts, document,
    pendingIntervals: () => intervals.size,
    tick: () => [...intervals].forEach(fn => fn()),
    async settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
  };
}

test('parses Perch, BirdNET, and existing recorder timestamps', () => {
  const { context } = harness();
  assert.deepEqual(plain(context.parseFilenameForDate(perch)), { year: 2026, month: 12, day: 6, hour: 0, minute: 1, second: 30 });
  assert.deepEqual(plain(context.parseFilenameForDate(birdnet)), { year: 2026, month: 12, day: 6, hour: 17, minute: 9, second: 28 });
  for (const name of ['20260509 0007 Burbank CA.m4a', 'REC_20260509_0007.wav', '2026-05-09T00:07.m4a', '00:002026-05-09T00:07.m4a']) {
    assert.deepEqual(plain(context.parseFilenameForDate(name)), { year: 2026, month: 5, day: 9, hour: 0, minute: 7, second: 0 });
  }
});

test('rejects invalid calendar dates and malformed times', () => {
  const { context } = harness();
  for (const stamp of ['2026-02-29_00-01-30', '2026-04-31_00-01-30', '2026-12-06_24-01-30', '2026-12-06_00-60-30', '2026-12-06_00-01-60']) {
    assert.equal(context.parseFilenameForDate(`${stamp}.wav`), null, stamp);
  }
  assert.ok(context.parseFilenameForDate('2024-02-29_00-01-30.wav'));
});

test('extracts names only from recognized species export layouts', () => {
  const { context } = harness();
  assert.deepEqual(plain(context.parseFilenameForSpecies(perch)), { name: 'Coyote', scientific: false });
  assert.deepEqual(plain(context.parseFilenameForSpecies(birdnet)), { name: 'megascops kennicottii', scientific: true });
  assert.equal(context.parseFilenameForSpecies('REC_20260509_0007.wav'), null);
});

test('requires one exact active species and accepts common name aliases', () => {
  const { context: c } = harness();
  const common = { name: 'Coyote', scientific: false };
  assert.equal(c.findFilenameTaxon({ results: [coyote] }, common).id, coyote.id);
  for (const results of [[], [{ ...coyote, preferred_common_name: 'Coyote brush' }], [coyote, { ...coyote, id: 2 }], [{ ...coyote, is_active: false }], [{ ...coyote, rank: 'genus' }]]) {
    assert.equal(c.findFilenameTaxon({ results }, common), null);
  }
  assert.equal(c.findFilenameTaxon({ total_results: 201, results: [coyote] }, common), null);
  const alias = { ...owl, names: [{ name: 'Western Screech Owl', locale: 'en', is_valid: true }] };
  assert.equal(c.findFilenameTaxon({ results: [alias] }, { name: 'western_screech-owl', scientific: false }).id, owl.id);
  assert.equal(c.findFilenameTaxon({ results: [owl] }, { name: 'megascops kennicottii', scientific: true }).id, owl.id);
  assert.equal(c.findFilenameTaxon({ results: [owl] }, { name: 'Western Screech-Owl', scientific: true }), null);
});

test('Perch English names ignore foreign and invalid aliases from live API results', () => {
  const { context: c } = harness();
  const candidate = { name: 'Coyote', scientific: false };
  // api.inaturalist.org returns this Spanish tree name even with locale=en.
  const tree = {
    id: 518659, name: 'Platymiscium parviflorum', preferred_common_name: 'Cristobal',
    matched_term: 'Coyote', rank: 'species', is_active: true,
    names: [{ name: 'Coyote', locale: 'es', lexicon: 'spanish', is_valid: true }]
  };
  assert.equal(c.findFilenameTaxon({ results: [coyote, tree] }, candidate).id, coyote.id);
  assert.equal(c.findFilenameTaxon({ results: [tree] }, candidate), null);
  const invalidAlias = { ...tree, names: [{ name: 'Coyote', locale: 'en', is_valid: false }] };
  assert.equal(c.findFilenameTaxon({ results: [invalidAlias] }, candidate), null);
  const englishAlias = { ...tree, names: [{ name: 'Coyote', locale: 'en', is_valid: true }] };
  assert.equal(c.findFilenameTaxon({ results: [coyote, englishAlias] }, candidate), null);
});

test('populates the correct cards, caches species queries, and preserves existing values', async () => {
  const h = harness();
  const first = h.card(perch), second = h.card(perch), existing = h.card(perch);
  existing.date.value = '2020/01/01 01:00';
  existing.species.value = 'Existing identification';
  for (const card of [first, second, existing]) h.arrive(card);
  h.tick(); await h.settle(); h.tick();
  assert.equal(first.date.value, '2026/12/06 00:01');
  assert.equal(first.selectedTaxon.id, coyote.id);
  assert.equal(second.id.value, String(coyote.id));
  assert.equal(existing.date.value, '2020/01/01 01:00');
  assert.equal(existing.species.value, 'Existing identification');
  assert.equal(h.requests.length, 1);
  assert.equal(new URL(h.requests[0]).searchParams.get('q'), 'Coyote');
});

test('handles BirdNET scientific names and 12-hour locale formatting', async () => {
  const h = harness({}, async () => ({ ok: true, json: async () => ({ results: [owl] }) }));
  h.context.window.I18n = { t: () => 'h:mm A' };
  const broadcast = main.slice(main.indexOf('function inatExtBroadcastI18n'), main.indexOf('if (document.readyState'));
  vm.runInContext(broadcast + 'inatExtBroadcastI18n();', h.context);
  const card = h.card(birdnet);
  h.arrive(card); h.tick(); await h.settle(); h.tick();
  assert.equal(card.date.value, '2026/12/06 5:09 PM');
  assert.equal(card.selectedTaxon.id, owl.id);
  assert.equal(new URL(h.requests[0]).searchParams.get('q'), 'megascops kennicottii');
});

test('preserves user edits made while a lookup or widget initialization is pending', async () => {
  let resolve;
  const h = harness({}, () => new Promise(done => { resolve = done; }));
  const card = h.card(perch);
  h.arrive(card); await h.settle();
  card.edit(); // An edit subsequently cleared still takes priority.
  resolve({ ok: true, json: async () => ({ results: [coyote] }) });
  await h.settle(); h.tick();
  assert.equal(card.selectedTaxon, undefined);
  const next = h.card(perch);
  next.species.ready = false;
  h.arrive(next); await h.settle(); h.tick();
  next.edit(); next.species.ready = true; h.tick();
  assert.equal(next.selectedTaxon, undefined);
});

test('waits for mounted widgets and ignores removed cards', async () => {
  const h = harness();
  const late = h.card(perch), removed = h.card(perch);
  late.mounted = false;
  h.arrive(late); h.arrive(removed); removed.isConnected = false;
  await h.settle(); h.tick();
  assert.equal(late.selectedTaxon, undefined);
  late.mounted = true; h.tick();
  assert.equal(late.selectedTaxon.id, coyote.id);
  assert.equal(removed.selectedTaxon, undefined);
});

test('date and species settings work independently', async () => {
  for (const [date, species] of [[true, false], [false, true]]) {
    const h = harness({ enableFilenameDate: date, enableFilenameSpecies: species });
    const card = h.card(perch);
    h.arrive(card); h.tick(); await h.settle(); h.tick();
    assert.equal(Boolean(card.date.value), date);
    assert.equal(Boolean(card.selectedTaxon), species);
    assert.equal(h.requests.length, species ? 1 : 0);
  }
});

test('lookup errors and ambiguous results leave species blank while date still populates', async () => {
  for (const fetcher of [async () => { throw new Error('offline'); }, async () => ({ ok: false, status: 429 }), async () => ({ ok: true, json: async () => ({ results: [coyote, { ...coyote, id: 2 }] }) })]) {
    const h = harness({}, fetcher), card = h.card(perch);
    h.arrive(card); h.tick(); await h.settle(); h.tick();
    assert.equal(card.selectedTaxon, undefined);
    assert.equal(card.date.value, '2026/12/06 00:01');
  }
});

test('preserves focused or edited date fields, including edits subsequently cleared', async () => {
  const h = harness();
  const focused = h.card(perch);
  h.document.activeElement = focused.date;
  h.arrive(focused); h.tick();
  assert.equal(focused.date.value, '');
  h.document.activeElement = null;
  for (const type of ['input', 'change', 'focusin']) {
    const card = h.card(perch);
    h.arrive(card);
    card.edit(card.date, type);
    h.tick();
    assert.equal(card.date.value, '');
    await h.settle(); h.tick();
    assert.equal(card.selectedTaxon.id, coyote.id);
  }
  assert.equal(h.pendingIntervals(), 0);
});

test('a timed-out species lookup does not block later species in the batch', async () => {
  const h = harness({}, async (url, { signal }) => {
    if (new URL(url).searchParams.get('q') === 'Coyote') {
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }
    return { ok: true, json: async () => ({ results: [owl] }) };
  });
  const first = h.card(perch), second = h.card(birdnet);
  h.arrive(first); h.arrive(second); h.tick(); await h.settle();
  assert.equal(h.requests.length, 1);
  h.requestTimeouts[0]();
  await h.settle(); h.tick();
  assert.equal(first.selectedTaxon, undefined);
  assert.equal(first.date.value, '2026/12/06 00:01');
  assert.equal(second.selectedTaxon.id, owl.id);
  assert.equal(h.requests.length, 2);
});

test('polling stops when fields never mount or a card is removed', async () => {
  const h = harness();
  const missing = h.card(perch), removed = h.card(perch);
  missing.mounted = false;
  h.arrive(missing); h.arrive(removed);
  await h.settle();
  removed.isConnected = false;
  for (let i = 0; i < 32; i++) h.tick();
  assert.equal(missing.selectedTaxon, undefined);
  assert.equal(removed.selectedTaxon, undefined);
  assert.equal(h.pendingIntervals(), 0);
});
