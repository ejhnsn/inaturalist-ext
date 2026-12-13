// Locale-dependent values that domContext.js (running in the page's main
// world) reads from window.I18n once it has loaded, then broadcasts. We
// register the listener synchronously at script load — before the async
// chrome.storage.sync.get below — so we don't miss the event.
const inatExtI18n = { timeHours: '' };
document.addEventListener('inatExtI18n', e => {
	const detail = JSON.parse(e.detail);
	if (typeof detail?.timeHours === 'string') {
		inatExtI18n.timeHours = detail.timeHours;
	}
});

chrome.storage.sync.get({
	enableCopyGeo: true,
	enableFilenameDate: true,
	enableFilenameSpecies: true,
	enableLogging: false
}, function(items) {
	const logDebug = window.iNatLogDebug || console.debug;
	const log = window.iNatLog || console.log;

	logDebug('Settings loaded:', items);

	if (items.enableCopyGeo) {
		document.arrive('div.GooglePlacesAutocomplete > input[type="text"]', input => {
			input.addEventListener('paste', e => {
				const pasted = e.clipboardData.getData('Text');
				const matches = pasted.match(/(\-?\d+\.\d+),\s*(\-?\d+\.\d+)/);
				if (matches && matches.length === 3) {
					const lat = matches[1];
					const long = matches[2];
					for (const label of document.querySelectorAll('.label-text')) {
						if (label.innerHTML === 'Latitude' || label.innerHTML === 'Longitude') {
							const labelInput = label.parentNode.querySelector('input');
							const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
							setter.call(labelInput, label.innerHTML === 'Latitude' ? lat : long);
							labelInput.dispatchEvent(new Event('input', { bubbles: true }));
						}
					}
				}
			});
		});
	}

	if (items.enableFilenameDate || items.enableFilenameSpecies) {
		setupFilenameAutopopulation(items, log, logDebug);
	}
});

// Recorder timestamps are local wall time; do not apply a timezone conversion.
// Match anywhere because older uploader markup concatenates duration and filename.
function parseFilenameForDate(text) {
	const match = text.match(/([12]\d{3})[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])[T _-]+([01]\d|2[0-3])[:_-]?([0-5]\d)(?:[:_-]?([0-5]\d))?(?![\d:_-])/);
	if (!match) return null;
	const [year, month, day, hour, minute, second] = match.slice(1).map(value => Number(value || 0));
	// Reject impossible calendar dates, including non-leap-year February 29.
	const date = new Date(Date.UTC(year, month - 1, day));
	if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
	return { year, month, day, hour, minute, second };
}

function parseFilenameForSpecies(filename) {
	// Only infer names from these known export layouts, not arbitrary recorder names.
	const birdnet = filename.match(/^([a-z]+_[a-z]+)_\d{1,3}p_\d{8}T\d{6}\.[a-z0-9]+$/i);
	if (birdnet) return { name: birdnet[1].replace(/_/g, ' '), scientific: true };
	const perch = filename.match(/^(.+)_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.[a-z0-9]+$/i);
	if (perch) return { name: perch[1].replace(/_/g, ' '), scientific: false };
	return null;
}

function normalizeFilenameTaxonName(name) {
	return name.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
		.replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findFilenameTaxon(data, candidate) {
	const results = data.results || [];
	// A truncated search cannot establish that a common name is unambiguous.
	if (data.total_results > results.length) return null;
	const name = normalizeFilenameTaxonName(candidate.name);
	const matches = results.filter(taxon => {
		if (!taxon.is_active || taxon.rank !== 'species') return false;
		// Perch exports English labels. matched_term can come from any language,
		// even with locale=en (e.g. a tree named "Coyote" in Spanish).
		const names = candidate.scientific ? [taxon.name] : [
			taxon.name, taxon.preferred_common_name,
			...(taxon.names || []).filter(entry => entry.is_valid !== false
				&& (entry.locale === 'en' || entry.lexicon === 'english'))
				.map(entry => entry.name)
		];
		return names.some(value => typeof value === 'string' && normalizeFilenameTaxonName(value) === name);
	});
	const unique = new Map(matches.map(taxon => [taxon.id, taxon]));
	return unique.size === 1 ? unique.values().next().value : null;
}

function setupFilenameAutopopulation(settings, log, logDebug) {
	const processedCards = new WeakSet();
	const taxonLookups = new Map();
	let lookupQueue = Promise.resolve();

	function lookupTaxon(candidate) {
		const key = `${candidate.scientific}:${normalizeFilenameTaxonName(candidate.name)}`;
		if (!taxonLookups.has(key)) {
			// Share lookups for repeated species and keep batches within API rate limits.
			const lookup = lookupQueue.then(async () => {
				const params = new URLSearchParams({
					q: candidate.name, rank: 'species', is_active: 'true',
					per_page: '200', all_names: 'true', locale: 'en'
				});
				// A stalled request must not block every later species in the batch.
				const response = await fetch(`https://api.inaturalist.org/v1/taxa?${params}`, {
					signal: AbortSignal.timeout(15000)
				});
				if (!response.ok) throw new Error(`Taxon lookup failed: HTTP ${response.status}`);
				return findFilenameTaxon(await response.json(), candidate);
			});
			lookupQueue = lookup.catch(() => null).then(() => new Promise(resolve => setTimeout(resolve, 1000)));
			taxonLookups.set(key, lookup);
		}
		return taxonLookups.get(key);
	}

	function pad(n) { return n < 10 ? '0' + n : '' + n; }

	// iNat picks 12-hour vs 24-hour in models/util.js parsableDatetimeFormat()
	// by feeding the *current* moment through I18n.t('momentjs.time_hours') and
	// checking if the rendered output contains AM/PM. We can't render through
	// moment from the isolated world, so we detect from the template directly:
	// moment uses lowercase `h` as the 12-hour hour token and uppercase `H` as
	// the 24-hour token, so the presence of `h` means 12-hour. The template
	// itself is read in domContext.js (main world) and pushed to us via the
	// `inatExtI18n` event; see the listener at the top of this file.
	function isLocale12Hour() {
		return inatExtI18n.timeHours.indexOf('h') !== -1;
	}

	function formatForDateInput(parts) {
		const datePart = `${parts.year}/${pad(parts.month)}/${pad(parts.day)}`;
		if (isLocale12Hour()) {
			const ampm = parts.hour >= 12 ? 'PM' : 'AM';
			let h12 = parts.hour % 12;
			if (h12 === 0) h12 = 12;
			return `${datePart} ${h12}:${pad(parts.minute)} ${ampm}`;
		}
		return `${datePart} ${pad(parts.hour)}:${pad(parts.minute)}`;
	}

	function findDateInput(card) {
		const groups = card.querySelectorAll('.caption .input-group');
		for (const group of groups) {
			const addon = group.querySelector('.input-group-addon');
			if (addon && addon.querySelector('.glyphicon-calendar')) {
				return group.querySelector('input[type="text"]');
			}
		}
		return null;
	}

	function setInputValue(input, value) {
		const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
		setter.call(input, value);
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}

	async function populateSpecies(card, candidate) {
		// A user's edit, even one subsequently cleared, takes precedence over a lookup.
		let touched = false;
		const onEdit = event => {
			if (event.target.matches('input[name="taxon_name"]')) touched = true;
		};
		card.addEventListener('input', onEdit);
		card.addEventListener('change', onEdit);
		card.addEventListener('focusin', onEdit);
		try {
			if (card.querySelector('input[name="taxon_name"]')?.value.trim()
				|| card.querySelector('input[name="taxon_id"]')?.value) return;
			const taxon = await lookupTaxon(candidate);
			if (!taxon || touched || !card.isConnected) return;
			// The main-world bridge calls the uploader's own assignSelection handler,
			// which updates React state as well as the visible field and hidden ID.
			card.dispatchEvent(new CustomEvent('inatExtUploadTaxonRequest', {
				bubbles: true, detail: JSON.stringify({ taxon })
			}));
		} catch (error) {
			logDebug('Could not resolve species from audio filename:', candidate.name, error);
		} finally {
			card.removeEventListener('input', onEdit);
			card.removeEventListener('change', onEdit);
			card.removeEventListener('focusin', onEdit);
		}
	}

	document.arrive('.soundDrag', { existing: true }, sound => {
		const card = sound.closest('.cellDropzone');
		if (!card || processedCards.has(card)) return;

		// Sound renders duration, a <br>, then the original filename in <small>.
		// Avoid including the audio element's localized fallback text in the name.
		const label = sound.querySelector('small');
		const text = (label?.textContent || sound.textContent || '').trim()
			.replace(/^(?:\d+:){1,2}\d{2}/, '').trim();
		const parts = parseFilenameForDate(text);
		if (!parts) {
			logDebug('No datetime pattern in audio filename:', text);
			return;
		}
		processedCards.add(card);
		const candidate = settings.enableFilenameSpecies && parseFilenameForSpecies(text);
		if (candidate) populateSpecies(card, candidate);
		if (!settings.enableFilenameDate) return;

		// Allow for React rendering the date input after the sound preview.
		let attempts = 0;
		let touched = false;
		const onEdit = event => {
			if (event.target === findDateInput(card)) touched = true;
		};
		card.addEventListener('input', onEdit);
		card.addEventListener('change', onEdit);
		card.addEventListener('focusin', onEdit);
		function finish() {
			clearInterval(tick);
			card.removeEventListener('input', onEdit);
			card.removeEventListener('change', onEdit);
			card.removeEventListener('focusin', onEdit);
		}
		const tick = setInterval(() => {
			attempts++;
			if (!card.isConnected || touched) {
				finish();
				return;
			}
			const input = findDateInput(card);
			if (!input) {
				if (attempts >= 30) {
					finish();
					logDebug('Date input not found in card after', attempts, 'attempts');
				}
				return;
			}
			finish();
			if (input.value.trim() || document.activeElement === input) return;
			const formatted = formatForDateInput(parts);
			log('Populated date from audio filename:', text, '->', formatted);
			setInputValue(input, formatted);
		}, 50);
	});
}
