// Score Image and Crop for CV functionality
// Adds buttons to observation photos for getting computer vision suggestions

chrome.storage.sync.get({
	enableScoreImageTools: true,
	scoreImagePosition: 'below',
	scoreImageColor: 'outlined',
	cropHandleSize: 12
}, function(items) {
	if (!items.enableScoreImageTools) {
		return;
	}

	const buttonPosition = items.scoreImagePosition;
	const buttonColor = items.scoreImageColor;

	// Use shared logging from logging.js
	const log = window.iNatLog || console.log;
	const logError = window.iNatLogError || console.error;
	const logWarn = window.iNatLogWarn || console.warn;

	// Load Cropper.js CSS from extension bundle
	let cropperCssLoaded = false;
	function loadCropperCSS() {
		if (cropperCssLoaded) return;
		cropperCssLoaded = true;

		const css = document.createElement('link');
		css.rel = 'stylesheet';
		css.href = chrome.runtime.getURL('cropper.min.css');
		document.head.appendChild(css);
	}


	// Inject button styles when head is available
	function injectButtonStyles() {
		if (document.getElementById('inat-crop-button-styles')) return;

		const styles = document.createElement('style');
		styles.id = 'inat-crop-button-styles';
		styles.textContent = `
			.inat-crop-trigger-container {
				display: flex;
				justify-content: center;
				gap: 8px;
				padding: 4px 0;
				position: relative;
			}
			.inat-crop-trigger-container + .image-gallery {
				padding-top: 0 !important;
				padding-bottom: 20px !important;
			}
			.inat-crop-trigger {
				padding: 8px 16px;
				border-radius: 4px;
				font-size: 13px;
				font-weight: 500;
				cursor: pointer;
				display: inline-flex;
				align-items: center;
				gap: 6px;
				transition: background 0.2s, border-color 0.2s;
			}
			.inat-crop-trigger:disabled {
				cursor: default;
				opacity: 0.5;
			}
			.inat-crop-trigger svg {
				width: 16px;
				height: 16px;
				fill: currentColor;
			}
			/* Floating results panel for Score Image */
			.inat-score-results {
				position: absolute;
				top: 100%;
				left: 50%;
				transform: translateX(-50%);
				background: #fff;
				border-radius: 8px;
				width: 500px;
				max-height: 70vh;
				overflow-y: auto;
				box-shadow: 0 4px 20px rgba(0,0,0,0.25);
				z-index: 10000;
				display: none;
			}
			.inat-score-results.visible {
				display: block;
			}
			.inat-score-results-header {
				display: flex;
				justify-content: space-between;
				align-items: center;
				padding: 12px 16px;
				background: #f5f5f5;
				border-bottom: 1px solid #e0e0e0;
				font-weight: 600;
				font-size: 14px;
				position: sticky;
				top: 0;
				z-index: 1;
			}
			.inat-score-results-close {
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
				color: #666;
				padding: 0;
				line-height: 1;
			}
			.inat-score-results-close:hover {
				color: #333;
			}
			.inat-score-results-loading {
				font-size: 12px;
				color: #666;
				padding: 12px 16px;
			}
			/* Shared results list styles */
			.inat-crop-results-list {
				list-style: none;
				margin: 0;
				padding: 0;
			}
			.inat-crop-results-list .section-header {
				padding: 8px 16px;
				background: #f0f0f0;
				font-size: 13px;
				color: #333;
				border-bottom: 1px solid #e0e0e0;
			}
			.inat-crop-results-list li.result-item {
				display: flex;
				align-items: center;
				padding: 8px 12px;
				border-bottom: 1px solid #eee;
				gap: 8px;
				cursor: pointer;
				min-height: 64px;
				box-sizing: border-box;
			}
			.inat-crop-results-list li.result-item:hover {
				background-color: #f5f5f5;
			}
			.inat-crop-results-list .result-border {
				width: 6px;
				align-self: stretch;
				flex-shrink: 0;
				border-radius: 3px;
			}
			.inat-crop-results-list .result-photo {
				width: 48px;
				height: 48px;
				border-radius: 4px;
				object-fit: cover;
				flex-shrink: 0;
				background: #e0e0e0;
			}
			.inat-crop-results-list .result-info {
				flex: 1;
				min-width: 0;
				overflow: hidden;
			}
			.inat-crop-results-list .result-name {
				font-weight: 600;
				font-size: 14px;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			}
			.inat-crop-results-list .result-rank {
				font-size: 12px;
				color: #666;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			}
			.inat-crop-results-list .result-rank em {
				font-style: italic;
			}
			.inat-crop-results-list .result-tags {
				font-size: 11px;
				color: #74ac00;
				margin-top: 2px;
			}
			/* Gradient mode: black text for readability */
			.inat-crop-results-list.gradient-mode .result-name,
			.inat-crop-results-list.gradient-mode .result-rank,
			.inat-crop-results-list.gradient-mode .result-tags {
				color: #000;
			}
			.inat-crop-results-list .result-score {
				font-size: 11px;
				font-weight: 600;
				padding: 2px 8px;
				border-radius: 10px;
				background: #74ac00;
				color: white;
				flex-shrink: 0;
				margin-right: 8px;
			}
			.inat-crop-results-list .view-link {
				color: #333;
				font-size: 13px;
				text-decoration: none;
				flex-shrink: 0;
				padding: 4px 8px;
			}
			.inat-crop-results-list .view-link:hover {
				text-decoration: underline;
			}
			/* Color presets — doubled selectors for higher specificity so they
			   always override base button styles regardless of injection order */
			.inat-btn-grey.inat-btn-grey {
				background: #555; color: white; border: none;
			}
			.inat-btn-grey.inat-btn-grey:hover:not(:disabled) { background: #3a3a3a; }
			.inat-btn-grey.inat-btn-grey:disabled { background: #999; }
			.inat-btn-blue.inat-btn-blue {
				background: #4a7298; color: white; border: none;
			}
			.inat-btn-blue.inat-btn-blue:hover:not(:disabled) { background: #385a78; }
			.inat-btn-blue.inat-btn-blue:disabled { background: #8aa8c0; }
			.inat-btn-green.inat-btn-green {
				background: #74ac00; color: white; border: none;
			}
			.inat-btn-green.inat-btn-green:hover:not(:disabled) { background: #5a8a00; }
			.inat-btn-green.inat-btn-green:disabled { background: #a3c964; }
			.inat-btn-outlined.inat-btn-outlined {
				background: #fff; color: #333; border: 1px solid #999;
			}
			.inat-btn-outlined.inat-btn-outlined:hover:not(:disabled) { background: #f0f0f0; border-color: #666; }
			.inat-btn-outlined.inat-btn-outlined:disabled { background: #f5f5f5; color: #999; border-color: #ccc; }
		`;

		const target = document.head || document.documentElement;
		target.appendChild(styles);
	}

	// Create the crop modal UI
	function createCropModal() {
		const modal = document.createElement('div');
		modal.id = 'inat-crop-modal';
		modal.innerHTML = `
			<div class="inat-crop-overlay"></div>
			<div class="inat-crop-wrapper">
				<div class="inat-crop-container">
					<div class="inat-crop-header">
						<h3>Crop Image for Computer Vision</h3>
						<div class="inat-crop-toolbar">
							<button class="inat-crop-btn inat-crop-rotate-left" title="Rotate left">&#x21BA;</button>
							<button class="inat-crop-btn inat-crop-rotate-right" title="Rotate right">&#x21BB;</button>
						</div>
						<button class="inat-crop-close">&times;</button>
					</div>
					<div class="inat-crop-body">
						<div class="inat-crop-loading">
							<div class="inat-crop-spinner"></div>
							<span>Loading image...</span>
						</div>
						<div class="inat-crop-stage">
							<img id="inat-crop-image" crossorigin="anonymous" alt="Crop preview">
						</div>
					</div>
					<div class="inat-crop-footer">
						<div class="inat-crop-instructions">
							<span class="inat-crop-copy-status" role="status"></span>
							<span>Drag to reposition, scroll to zoom, drag handles to resize the crop.</span>
						</div>
						<div class="inat-crop-buttons">
							<button class="inat-crop-btn inat-crop-cancel">Cancel</button>
							<button type="button" class="inat-crop-btn inat-crop-copy" title="Copy cropped image to clipboard" disabled>Copy Cropped Image</button>
							<button class="inat-crop-btn inat-crop-submit">Get CV Suggestions</button>
						</div>
					</div>
				</div>
				<div class="inat-crop-results">
					<div class="inat-crop-results-header">
						<span>CV Suggestions</span>
						<button class="inat-crop-results-close">&times;</button>
					</div>
					<div class="inat-crop-results-loading">Loading suggestions...</div>
					<ul class="inat-crop-results-list"></ul>
				</div>
			</div>
		`;

		modal.querySelector('.inat-crop-submit').classList.add(`inat-btn-${buttonColor}`);

		// Add styles
		const styles = document.createElement('style');
		styles.textContent = `
			#inat-crop-modal {
				display: none;
				position: fixed;
				top: 0;
				left: 0;
				width: 100%;
				height: 100%;
				z-index: 10000;
				font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
			}
			#inat-crop-modal.active {
				display: block;
			}
			.inat-crop-wrapper {
				position: absolute;
				top: 50%;
				left: 50%;
				transform: translate(calc(-50% - 256px), -50%);
			}
			.inat-crop-overlay {
				position: absolute;
				top: 0;
				left: 0;
				width: 100%;
				height: 100%;
				background: rgba(0, 0, 0, 0.8);
			}
			.inat-crop-container {
				position: relative;
				background: #fff;
				border-radius: 8px;
				width: min(700px, 80vw);
				max-height: 85vh;
				overflow: hidden;
				display: flex;
				flex-direction: column;
			}
			.inat-crop-header {
				display: flex;
				justify-content: space-between;
				align-items: center;
				padding: 12px 16px;
				border-bottom: 1px solid #e0e0e0;
				background: #f5f5f5;
			}
			.inat-crop-header h3 {
				margin: 0;
				font-size: 16px;
				font-weight: 600;
			}
			.inat-crop-close {
				background: none;
				border: none;
				font-size: 24px;
				cursor: pointer;
				color: #666;
				padding: 0;
				line-height: 1;
			}
			.inat-crop-close:hover {
				color: #333;
			}
			.inat-crop-body {
				display: flex;
				flex-direction: column;
				padding: 16px;
				max-height: 60vh;
				overflow: hidden;
				background: #1a1a1a;
			}
			/* Cropper measures its parent. Keep the padding for handles outside that box. */
			.inat-crop-stage {
				min-height: 0;
			}
			#inat-crop-image {
				display: block;
				max-width: 100%;
				max-height: 55vh;
			}
			/* Override Cropper's checkerboard background */
			.inat-crop-body .cropper-bg {
				background-image: none;
				background-color: #1a1a1a;
			}
			/* Center all eight handles on the crop boundary, including on narrow screens. */
			#inat-crop-modal .cropper-point {
				width: var(--inat-crop-handle-size);
				height: var(--inat-crop-handle-size);
				inset: 50% auto auto 50%;
				margin: 0;
				transform: translate(-50%, -50%);
				opacity: 1;
				box-shadow: 0 0 0 1px white, 0 0 0 2px #444;
			}
			#inat-crop-modal .cropper-point:is(.point-nw, .point-n, .point-ne) { top: 0; }
			#inat-crop-modal .cropper-point:is(.point-sw, .point-s, .point-se) { top: 100%; }
			#inat-crop-modal .cropper-point:is(.point-nw, .point-w, .point-sw) { left: 0; }
			#inat-crop-modal .cropper-point:is(.point-ne, .point-e, .point-se) { left: 100%; }
			/* Give each handle a little extra room to grab outside the visible square. */
			#inat-crop-modal .cropper-point::before {
				content: "";
				position: absolute;
				inset: -4px;
				width: auto;
				height: auto;
			}
			#inat-crop-image.loading {
				visibility: hidden;
				position: absolute;
			}
			.inat-crop-loading {
				display: none;
				flex-direction: column;
				align-items: center;
				justify-content: center;
				padding: 60px 40px;
				color: #666;
				gap: 12px;
			}
			.inat-crop-loading.active {
				display: flex;
			}
			.inat-crop-spinner {
				width: 32px;
				height: 32px;
				border: 3px solid #e0e0e0;
				border-top-color: #74ac00;
				border-radius: 50%;
				animation: inat-spin 0.8s linear infinite;
			}
			@keyframes inat-spin {
				to { transform: rotate(360deg); }
			}
			.inat-crop-footer {
				padding: 12px 16px;
				border-top: 1px solid #e0e0e0;
				background: #f5f5f5;
			}
			.inat-crop-instructions {
				font-size: 12px;
				color: #666;
				margin-bottom: 12px;
			}
			.inat-crop-copy-status:not(:empty) + span {
				display: none;
			}
			.inat-crop-toolbar {
				display: flex;
				gap: 4px;
				margin-left: auto;
				margin-right: 12px;
			}
			.inat-crop-btn.inat-crop-rotate-left,
			.inat-crop-btn.inat-crop-rotate-right {
				width: 32px;
				height: 32px;
				padding: 0;
				font-size: 18px;
				display: flex;
				align-items: center;
				justify-content: center;
			}
			.inat-crop-buttons {
				display: flex;
				flex-wrap: wrap;
				justify-content: flex-end;
				gap: 8px;
			}
			.inat-crop-btn {
				padding: 8px 16px;
				border-radius: 4px;
				font-size: 14px;
				cursor: pointer;
				border: 1px solid #ccc;
				background: #fff;
			}
			.inat-crop-btn:disabled {
				cursor: default;
				opacity: 0.5;
			}
			.inat-crop-btn:hover:not(:disabled) {
				background: #f0f0f0;
			}
			.inat-crop-submit {
				font-weight: 500;
			}
			.inat-crop-result {
				padding: 16px;
				border-top: 1px solid #e0e0e0;
				text-align: center;
			}
			.inat-crop-result h4 {
				margin: 0 0 12px 0;
				font-size: 14px;
			}
			#inat-crop-result-image {
				max-width: 200px;
				max-height: 200px;
				border: 1px solid #ccc;
			}
			.inat-crop-results {
				position: absolute;
				top: 0;
				left: 100%;
				margin-left: 12px;
				background: #fff;
				border-radius: 8px;
				width: 500px;
				max-height: 85vh;
				overflow-y: auto;
				box-shadow: 0 4px 20px rgba(0,0,0,0.15);
				visibility: hidden;
			}
			.inat-crop-results.visible {
				visibility: visible;
			}
			/* Reserve space beside the crop only when both panels fit. */
			@media (max-width: 1239px) {
				.inat-crop-wrapper {
					transform: translate(-50%, -50%);
				}
				.inat-crop-results {
					left: auto;
					right: 0;
					margin-left: 0;
					max-width: 100%;
				}
			}
			.inat-crop-results-header {
				display: flex;
				justify-content: space-between;
				align-items: center;
				padding: 12px 16px;
				background: #f5f5f5;
				border-bottom: 1px solid #e0e0e0;
				font-weight: 600;
				font-size: 14px;
				position: sticky;
				top: 0;
				z-index: 1;
			}
			.inat-crop-results-close {
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
				color: #666;
				padding: 0;
				line-height: 1;
			}
			.inat-crop-results-close:hover {
				color: #333;
			}
			.inat-crop-results-loading {
				font-size: 12px;
				color: #666;
				padding: 12px 16px;
			}
		`;
		document.head.appendChild(styles);
		document.body.appendChild(modal);
		return modal;
	}

	let modal = null;
	let cropper = null;
	let cvResultsCache = null; // Cache for CV results, invalidated on crop change
	let modalInitialized = false;
	const scoreResultsCache = new Map(); // Cache CV results by image URL
	let scoreResultsVisible = false;

	function applyCropHandleSize() {
		const size = [5, 12, 18, 24].includes(items.cropHandleSize) ? items.cropHandleSize : 12;
		modal.style.setProperty('--inat-crop-handle-size', `${size}px`);
	}

	chrome.storage.onChanged.addListener((changes, area) => {
		if (area === 'sync' && changes.cropHandleSize) {
			items.cropHandleSize = changes.cropHandleSize.newValue;
			if (modal) applyCropHandleSize();
		}
	});

	// Capture observation location from API responses. domContext.js intercepts
	// iNaturalist's fetch calls and dispatches observationFetch with the location
	// string ("lat,lng"). This fires reliably on both observation and identify pages,
	// before MapDetails renders.
	let lastObservationLocation = null;
	document.addEventListener('observationFetch', (event) => {
		lastObservationLocation = JSON.parse(event.detail)?.location || null;
		log('Observation location updated:', lastObservationLocation);
	});

	// Ensure modal exists and event listeners are set up
	function ensureModalExists() {
		if (!modal) {
			modal = createCropModal();
			applyCropHandleSize();
		}

		if (!modalInitialized) {
			modalInitialized = true;

			// Event listeners
			modal.querySelector('.inat-crop-close').addEventListener('click', closeCropModal);
			modal.querySelector('.inat-crop-cancel').addEventListener('click', closeCropModal);
			modal.querySelector('.inat-crop-overlay').addEventListener('click', closeCropModal);
			modal.querySelector('.inat-crop-copy').addEventListener('click', copyCroppedImage);
			modal.querySelector('.inat-crop-submit').addEventListener('click', handleCrop);
			modal.querySelector('.inat-crop-rotate-left').addEventListener('click', () => {
				if (cropper) {
					cropper.rotate(-90);
					cvResultsCache = null;
				}
			});
			modal.querySelector('.inat-crop-rotate-right').addEventListener('click', () => {
				if (cropper) {
					cropper.rotate(90);
					cvResultsCache = null;
				}
			});
			modal.querySelector('.inat-crop-results-close').addEventListener('click', () => {
				modal.querySelector('.inat-crop-results').classList.remove('visible');
			});
		}

		return modal;
	}

	// Escape closes our score-results panel or crop modal. Registered eagerly at
	// init time (not lazily inside ensureModalExists) so it works on the first
	// Score Image click — otherwise it'd only fire after the user had also opened
	// the crop modal at least once in this page lifetime.
	function handleEscapeKey(e) {
		if (e.key !== 'Escape') return;
		if (scoreResultsVisible) {
			e.stopPropagation();
			e.preventDefault();
			closeScoreResults();
			return;
		}
		if (modal && modal.classList.contains('active')) {
			e.stopPropagation();
			e.preventDefault();
			const resultsEl = modal.querySelector('.inat-crop-results');
			if (resultsEl.classList.contains('visible')) {
				resultsEl.classList.remove('visible');
			} else {
				closeCropModal();
			}
		}
	}

	function openCropModal(imageUrl) {
		ensureModalExists();

		const cropImage = modal.querySelector('#inat-crop-image');
		const loadingEl = modal.querySelector('.inat-crop-loading');
		const copyButton = modal.querySelector('.inat-crop-copy');
		const copyStatus = modal.querySelector('.inat-crop-copy-status');
		copyButton.disabled = true;
		copyStatus.textContent = '';

		// Reset results area
		const resultsEl = modal.querySelector('.inat-crop-results');
		resultsEl.classList.remove('visible');
		resultsEl.querySelector('.inat-crop-results-list').innerHTML = '';

		// Show loading state
		loadingEl.classList.add('active');
		cropImage.classList.add('loading');

		// Destroy existing cropper
		if (cropper) {
			cropper.destroy();
			cropper = null;
		}

		// Show modal immediately
		modal.classList.add('active');

		// Initialize cropper when image is ready
		function initCropper() {
			loadingEl.classList.remove('active');
			cropImage.classList.remove('loading');

			cropper = new Cropper(cropImage, {
				viewMode: 1,
				dragMode: 'move',
				aspectRatio: NaN, // Free aspect ratio
				autoCropArea: 0.8,
				restore: false,
				guides: true,
				center: true,
				highlight: false,
				cropBoxMovable: true,
				cropBoxResizable: true,
				toggleDragModeOnDblclick: false,
				// Cropper inherits crossorigin="anonymous" from the preview so Firefox
				// allows canvas export. The data URL needs no cache-busting request.
				checkCrossOrigin: false,
				checkOrientation: false,
				ready() {
					copyButton.disabled = false;
				},
				crop() {
					if (copyStatus.textContent) copyStatus.textContent = '';
				},
				// Invalidate CV cache when crop area changes
				cropend: function() {
					cvResultsCache = null;
					log('Crop changed, cache invalidated');
				}
			});
		}

		// Fetch image via background script (bypasses CORS)
		fetchImageViaBackground(imageUrl)
			.then(dataUrl => {
				cropImage.onload = initCropper;
				cropImage.src = dataUrl;
			})
			.catch(error => {
				logError('Failed to fetch image:', error);
				loadingEl.classList.remove('active');
				alert('Failed to load image: ' + error.message);
				closeCropModal();
			});
	}

	function closeCropModal() {
		if (modal) {
			modal.classList.remove('active');
		}
		// Clear the CV results cache
		cvResultsCache = null;
		if (cropper) {
			cropper.destroy();
			cropper = null;
		}
	}

	// Standalone results panel for Score Image (separate from modal)
	let scoreResultsPanel = null;

	function createScoreResultsPanel() {
		const panel = document.createElement('div');
		panel.id = 'inat-score-results-panel';
		panel.innerHTML = `
			<div class="inat-score-results-header">
				<span>CV Suggestions</span>
				<button class="inat-score-results-close">&times;</button>
			</div>
			<div class="inat-score-results-loading">Loading suggestions...</div>
			<ul class="inat-crop-results-list"></ul>
		`;

		// Add styles for the standalone panel
		const style = document.createElement('style');
		style.textContent = `
			#inat-score-results-panel {
				position: fixed;
				background: #fff;
				border-radius: 8px;
				width: 500px;
				max-height: 70vh;
				overflow-y: auto;
				box-shadow: 0 4px 20px rgba(0,0,0,0.25);
				z-index: 10001;
				display: none;
			}
			#inat-score-results-panel.visible {
				display: block;
			}
			#inat-score-results-panel .inat-score-results-header {
				display: flex;
				justify-content: space-between;
				align-items: center;
				padding: 12px 16px;
				background: #f5f5f5;
				border-bottom: 1px solid #e0e0e0;
				font-weight: 600;
				font-size: 14px;
				position: sticky;
				top: 0;
				z-index: 1;
			}
			#inat-score-results-panel .inat-score-results-close {
				background: none;
				border: none;
				font-size: 20px;
				cursor: pointer;
				color: #666;
				padding: 0;
				line-height: 1;
			}
			#inat-score-results-panel .inat-score-results-close:hover {
				color: #333;
			}
			#inat-score-results-panel .inat-score-results-loading {
				font-size: 12px;
				color: #666;
				padding: 12px 16px;
			}
		`;
		document.head.appendChild(style);

		panel.querySelector('.inat-score-results-close').addEventListener('click', closeScoreResults);

		document.body.appendChild(panel);
		return panel;
	}

	// Score an image without cropping
	async function scoreCurrentImage(imageUrl, buttonContainer) {
		// Create standalone panel if needed
		if (!scoreResultsPanel) {
			scoreResultsPanel = createScoreResultsPanel();
		}

		const loadingEl = scoreResultsPanel.querySelector('.inat-score-results-loading');
		const resultsList = scoreResultsPanel.querySelector('.inat-crop-results-list');

		// Position the panel to the right of the image
		const containerRect = buttonContainer.getBoundingClientRect();
		scoreResultsPanel.style.top = '150px';

		// On identify page, position further right to avoid overlapping the image
		if (isIdentifyPage()) {
			// Find the left-col width to position panel at its right edge
			const leftCol = document.querySelector('.left-col');
			if (leftCol) {
				const leftColRect = leftCol.getBoundingClientRect();
				scoreResultsPanel.style.left = (leftColRect.right + 10) + 'px';
			} else {
				scoreResultsPanel.style.left = (containerRect.right + 100) + 'px';
			}
		} else {
			scoreResultsPanel.style.left = (containerRect.right + 20) + 'px';
		}
		scoreResultsPanel.style.right = 'auto';

		// Show the panel
		scoreResultsPanel.classList.add('visible');
		scoreResultsVisible = true;

		// Check cache for this image URL
		if (scoreResultsCache.has(imageUrl)) {
			log('Using cached score results for', imageUrl);
			loadingEl.style.display = 'none';
			displayCVResults(scoreResultsCache.get(imageUrl), resultsList, closeScoreResults);
			return;
		}

		// Show loading state
		loadingEl.textContent = 'Loading suggestions...';
		loadingEl.style.display = 'block';
		resultsList.innerHTML = '';

		try {
			// Fetch image via background script
			const imageDataUrl = await fetchImageViaBackground(imageUrl);

			// Get observation metadata
			const metadata = getObservationMetadata();

			// Call score_image API
			const data = await callScoreImageAPI(imageDataUrl, metadata);
			log('Score results:', data);

			// Cache the results by image URL
			scoreResultsCache.set(imageUrl, data);

			loadingEl.style.display = 'none';
			displayCVResults(data, resultsList, closeScoreResults);
		} catch (error) {
			logError('Score image error:', error);
			loadingEl.textContent = 'Error: ' + error.message;
		}
	}

	function closeScoreResults() {
		if (scoreResultsPanel) {
			scoreResultsPanel.classList.remove('visible');
		}
		scoreResultsVisible = false;
	}

	// Detect if we're on the /identify page
	function isIdentifyPage() {
		return window.location.pathname.includes('/observations/identify');
	}

	// Apply selected taxon to the identification form via page context (has jQuery access)
	function applyTaxonToForm(taxon) {
		if (isIdentifyPage()) {
			// On /identify page, click the "Add ID" button to open the input
			const addIdButton = document.querySelector('button:has(i.icon-identification)');
			if (addIdButton) {
				log('Clicking Add ID button');
				log('Form before click:', document.querySelector('.IdentificationForm'));
				addIdButton.click();
				log('Form after click:', document.querySelector('.IdentificationForm'));
			} else {
				log('Add ID button not found');
			}
		} else {
			// On observation page, find and click the "Suggest an Identification" tab
			const tabs = document.querySelectorAll('.nav-tabs a');
			for (const tab of tabs) {
				if (tab.textContent.includes('Suggest')) {
					tab.click();
					break;
				}
			}
		}

		// Wait for UI to update (longer delay on /identify page for input to appear)
		const delay = isIdentifyPage() ? 500 : 200;
		log('Waiting', delay, 'ms for UI to update...');
		setTimeout(() => {
			log('After delay - looking for TaxonAutocomplete');
			// On /identify page, target the IdentificationForm specifically (not the SearchBar)
			const containerSelector = isIdentifyPage()
				? '.IdentificationForm .TaxonAutocomplete'
				: '.TaxonAutocomplete';
			const container = document.querySelector(containerSelector);
			log('Using selector:', containerSelector);
			log('Found container:', container);
			const input = container?.querySelector('input');
			log('Found input:', input);
			log('Input value:', input?.value);
			if (container) {
				container.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}

			// Send request to page context (domContext.js) which has jQuery access
			const requestId = Math.random().toString(36).substring(2);

			function handleResponse(event) {
				const detail = JSON.parse(event.detail);
				if (detail.requestId !== requestId) return;
				document.removeEventListener('selectTaxonResponse', handleResponse);

				if (detail.success) {
					log('Taxon selection applied:', taxon.name);
				} else {
					logError('Failed to apply taxon:', detail.error);
					alert('Could not apply selection: ' + detail.error);
				}
			}
			document.addEventListener('selectTaxonResponse', handleResponse);

			document.dispatchEvent(new CustomEvent('selectTaxonRequest', {
				detail: JSON.stringify({ taxon, requestId, isIdentifyPage: isIdentifyPage() })
			}));
		}, delay);
	}

	async function copyCroppedImage() {
		const button = modal.querySelector('.inat-crop-copy');
		const status = modal.querySelector('.inat-crop-copy-status');
		if (!cropper || button.disabled) return;
		if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
			status.textContent = 'This browser does not support copying images to the clipboard.';
			return;
		}

		const currentCropper = cropper;
		button.disabled = true;
		status.textContent = 'Copying image…';
		let message;
		try {
			// Keep the full crop resolution. Only the CV request needs a smaller JPEG.
			const canvas = currentCropper.getCroppedCanvas();
			if (!canvas) throw new Error('Failed to crop image');

			// Start the write during the click, while the PNG is still being encoded.
			const png = new Promise((resolve, reject) => {
				canvas.toBlob(blob => {
					if (blob) resolve(blob);
					else reject(new Error('Failed to encode cropped image'));
				}, 'image/png');
			});
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
			message = 'Cropped image copied to clipboard.';
		} catch (error) {
			logError('Failed to copy cropped image:', error);
			message = error?.name === 'NotAllowedError'
				? 'Could not copy the image. Check clipboard access and try again.'
				: 'Could not copy the image. Please try again.';
		}

		// A new image or a changed crop should not inherit feedback from the old one.
		if (cropper === currentCropper) {
			button.disabled = false;
			if (status.textContent) status.textContent = message;
		}
	}

	async function handleCrop() {
		if (!cropper) return;

		const resultsArea = modal.querySelector('.inat-crop-results');
		const resultsLoading = modal.querySelector('.inat-crop-results-loading');
		const resultsList = modal.querySelector('.inat-crop-results-list');

		// Show results area
		resultsArea.classList.add('visible');

		// Check cache first
		if (cvResultsCache) {
			log('Using cached CV results');
			resultsLoading.style.display = 'none';
			displayCVResults(cvResultsCache, resultsList);
			return;
		}

		// Show loading state
		resultsLoading.textContent = 'Loading suggestions...';
		resultsLoading.style.display = 'block';
		resultsList.innerHTML = '';

		try {
			// Get cropped canvas
			const canvas = cropper.getCroppedCanvas({
				maxWidth: 1024,
				maxHeight: 1024,
				imageSmoothingEnabled: true,
				imageSmoothingQuality: 'high',
			});

			if (!canvas) throw new Error('Failed to crop image');

			const imageDataUrl = canvas.toDataURL('image/jpeg', 0.9);
			const metadata = getObservationMetadata();
			log('Observation metadata:', metadata);
			const data = await callScoreImageAPI(imageDataUrl, metadata);
			log('CV results:', data);

			cvResultsCache = data;
			resultsLoading.style.display = 'none';
			displayCVResults(data, resultsList);
		} catch (error) {
			logError('Failed to score cropped image:', error);
			resultsLoading.textContent = 'Error: ' + error.message;
			resultsLoading.style.display = 'block';
		}
	}

	// Display CV results in the list (styled like iNaturalist's autocomplete)
	function displayCVResults(data, listEl, onClose) {
		if (!data.results || data.results.length === 0) {
			listEl.innerHTML = '<li class="section-header">No suggestions found</li>';
			return;
		}

		// Detect the user's name display preference from iNat's own rendered elements.
		// iNat's SplitTaxon component puts `display-name` on whichever name is primary.
		const splitTaxon = document.querySelector('.SplitTaxon');
		const sciIsDisplay = !!splitTaxon?.querySelector('.sciname.display-name');
		const hasCommon = !!splitTaxon?.querySelector('.comname');
		// "scientific only" = sci is display-name and no common name element rendered
		// "scientific first" = sci is display-name but common name is also shown
		// "common first" = common name is display-name (default)
		const nameStyle = sciIsDisplay
			? (hasCommon ? 'scientific first' : 'scientific only')
			: 'common first';
		log('Name display preference:', nameStyle);

		const fragment = document.createDocumentFragment();

		function appendElement(parent, tag, className, text) {
			const element = document.createElement(tag);
			if (className) element.className = className;
			if (text != null) element.textContent = text;
			parent.appendChild(element);
			return element;
		}

		function appendResult(result, isAncestor = false) {
			const taxon = result.taxon;
			const score = isAncestor ? result.score : result.combined_score;
			const rank = capitalizeRank(taxon.rank);
			const commonName = taxon.preferred_common_name;

			if (isAncestor) {
				appendElement(fragment, 'li', 'section-header', `We're pretty sure this is in the ${rank.toLowerCase()}:`);
			}
			const row = appendElement(fragment, 'li', 'result-item');
			row.dataset.taxonId = taxon.id;
			if (isAncestor) row.dataset.isAncestor = 'true';
			else row.dataset.score = score;

			const border = appendElement(row, 'div', 'result-border');
			border.style.background = isAncestor ? '#74ac00' : `hsl(${score * 1.2}, 50%, 50%)`;

			const photoUrl = taxon.default_photo?.square_url;
			if (typeof photoUrl === 'string' && photoUrl.startsWith('https://')) {
				const photo = appendElement(row, 'img', 'result-photo');
				photo.alt = '';
				photo.src = photoUrl;
			} else {
				appendElement(row, 'div', 'result-photo');
			}

			const info = appendElement(row, 'div', 'result-info');
			const primary = appendElement(info, 'div', 'result-name');
			const secondary = appendElement(info, 'div', 'result-rank');
			if (nameStyle === 'common first' && commonName) {
				primary.textContent = commonName;
				appendElement(secondary, 'em', null, taxon.name);
			} else {
				appendElement(primary, 'em', null, taxon.name);
				secondary.textContent = nameStyle === 'scientific first' && commonName ? commonName : rank;
			}

			if (!isAncestor) {
				const tags = [];
				if (result.vision_score) tags.push('Visually Similar');
				if (result.frequency_score) tags.push('Expected Nearby');
				if (tags.length) appendElement(info, 'div', 'result-tags', tags.join(' / '));
			}
			if (Number.isFinite(score) && (!isAncestor || score)) {
				appendElement(row, 'span', 'result-score', `${score.toFixed(1)}%`);
			}

			const view = appendElement(row, 'a', 'view-link', 'View');
			view.href = `https://www.inaturalist.org/taxa/${encodeURIComponent(taxon.id)}`;
			view.target = '_blank';
			view.rel = 'noopener';
			view.addEventListener('click', event => event.stopPropagation());
			row.addEventListener('click', () => {
				if (onClose) onClose();
				else closeCropModal();
				setTimeout(() => applyTaxonToForm(taxon), 100);
			});
		}

		if (data.common_ancestor) appendResult(data.common_ancestor, true);
		appendElement(fragment, 'li', 'section-header', 'Here are our top suggestions:');
		for (const result of data.results.slice(0, 10)) appendResult(result);
		listEl.replaceChildren(fragment);

		// Apply color display mode, color blind mode, and percentage visibility
		chrome.storage.sync.get({
			enableColorVision: true,
			colorDisplayMode: 'sidebar',
			enableColorBlindMode: false,
			enableCVPercentages: true
		}, function(items) {
			// Hide score badges if percentages are disabled
			if (!items.enableCVPercentages) {
				listEl.querySelectorAll('.result-score').forEach(el => {
					el.style.display = 'none';
				});
			}

			// Skip color styling if color vision is disabled
			if (!items.enableColorVision) {
				// Hide color borders
				listEl.querySelectorAll('.result-border').forEach(el => {
					el.style.display = 'none';
				});
				return;
			}

			// Add class for gradient mode styling
			if (items.colorDisplayMode === 'gradient') {
				listEl.classList.add('gradient-mode');
			} else {
				listEl.classList.remove('gradient-mode');
			}

			listEl.querySelectorAll('li.result-item[data-score]').forEach(li => {
				const score = parseFloat(li.dataset.score);
				let hue = score * 1.2;

				if (items.enableColorBlindMode) {
					hue = hue * -1 + 240;
				}

				const borderEl = li.querySelector('.result-border');
				if (items.colorDisplayMode === 'gradient') {
					// Apply gradient background, hide sidebar
					if (borderEl) {
						borderEl.style.display = 'none';
					}
					li.style.background = `linear-gradient(to right, hsl(${hue}, 50%, 50%), white 90%)`;
				} else {
					// Sidebar mode - update color (for color blind mode)
					if (borderEl) {
						borderEl.style.background = `hsl(${hue}, 50%, 50%)`;
					}
				}
			});

			// Also handle the ancestor row which doesn't have data-score
			const ancestorRow = listEl.querySelector('li.result-item[data-is-ancestor="true"]');
			if (ancestorRow && items.colorDisplayMode === 'gradient') {
				const borderEl = ancestorRow.querySelector('.result-border');
				if (borderEl) {
					borderEl.style.display = 'none';
				}
				ancestorRow.style.background = 'linear-gradient(to right, #74ac00, white 90%)';
			}
		});
	}

	// Helper to capitalize rank names
	function capitalizeRank(rank) {
		if (!rank) return 'Taxon';
		return rank.charAt(0).toUpperCase() + rank.slice(1);
	}

	// Get observation metadata from the page
	function getObservationMetadata() {
		const metadata = {
			lat: null,
			lng: null,
			observed_on: null
		};

		// Use location from the most recent observationFetch event (fired by domContext.js
		// when iNaturalist fetches observation data). Format is "lat,lng".
		if (lastObservationLocation) {
			const match = lastObservationLocation.match(/([-\d.]+),\s*([-\d.]+)/);
			if (match) {
				metadata.lat = match[1];
				metadata.lng = match[2];
				log('getObservationMetadata: coordinates from API:', metadata.lat, metadata.lng);
			}
		} else {
			logWarn('getObservationMetadata: no observation location available');
		}

		// Try to get the observation date from time element's datetime attribute
		const timeEl = document.querySelector('time[datetime]');
		if (timeEl) {
			const datetime = timeEl.getAttribute('datetime');
			if (datetime) {
				metadata.observed_on = datetime;
			}
		}

		// Fallback: try to get from the observed_on span in observation details
		if (!metadata.observed_on) {
			const observedSpan = document.querySelector('.observed_on .date');
			if (observedSpan) {
				metadata.observed_on = observedSpan.textContent.trim();
			}
		}

		// Validate observed_on - should look like a date, not garbage
		if (metadata.observed_on && !/^\d{4}|^\w{3}\s|^\d{1,2}[\/-]/.test(metadata.observed_on)) {
			logWarn('Invalid observed_on value, ignoring:', metadata.observed_on);
			metadata.observed_on = null;
		}

		return metadata;
	}

	// Call the score_image API via page context (has correct Origin)
	function callScoreImageAPI(imageDataUrl, metadata) {
		return new Promise((resolve, reject) => {
			const requestId = Math.random().toString(36).substring(2);

			// Listen for response
			function handleResponse(event) {
				const detail = JSON.parse(event.detail);
				if (detail.requestId !== requestId) return;
				document.removeEventListener('scoreImageResponse', handleResponse);

				if (detail.success) {
					resolve(detail.data);
				} else {
					reject(new Error(detail.error));
				}
			}
			document.addEventListener('scoreImageResponse', handleResponse);

			// Send request to page context (domContext.js)
			document.dispatchEvent(new CustomEvent('scoreImageRequest', {
				detail: JSON.stringify({ imageDataUrl, metadata, requestId })
			}));
		});
	}

	// Get the current photo URL from the visible image in the gallery
	// Returns the original (highest resolution) version
	function getCurrentPhotoUrl() {
		// Try multiple selectors for different page layouts
		const selectors = [
			'.image-gallery-slide.center img',           // Main gallery current slide
			'.image-gallery-slide img',                   // Fallback gallery
			'.PhotoBrowser img',                          // Photo browser
			'.ObservationPhoto img',                      // Observation photo
			'.photo-container img'                        // Photo container
		];

		for (const selector of selectors) {
			const img = document.querySelector(selector);
			if (img && img.src) {
				// Convert to original.jpg for highest resolution
				return img.src.replace(/\/(square|small|medium|large)\./, '/original.');
			}
		}
		return null;
	}

	// Cache for prefetched images (URL -> data URL)
	const imageCache = new Map();
	const pendingFetches = new Map();

	// Fetch image via background script (bypasses CORS)
	function fetchImageViaBackground(url) {
		// Return cached image if available
		if (imageCache.has(url)) {
			return Promise.resolve(imageCache.get(url));
		}

		// Return pending fetch if already in progress
		if (pendingFetches.has(url)) {
			return pendingFetches.get(url);
		}

		const promise = new Promise((resolve, reject) => {
			chrome.runtime.sendMessage({ action: 'fetchImage', url }, response => {
				pendingFetches.delete(url);
				if (chrome.runtime.lastError) {
					reject(new Error(chrome.runtime.lastError.message));
				} else if (response.success) {
					imageCache.set(url, response.dataUrl);
					resolve(response.dataUrl);
				} else {
					reject(new Error(response.error));
				}
			});
		});

		pendingFetches.set(url, promise);
		return promise;
	}

	// Get all gallery image URLs (as original.jpg)
	function getGalleryImageUrls() {
		const urls = [];
		const images = document.querySelectorAll('.image-gallery-thumbnail img, .image-gallery-slide img');
		const seen = new Set();

		images.forEach(img => {
			if (img.src) {
				const originalUrl = img.src.replace(/\/(square|small|medium|large)\./, '/original.');
				if (!seen.has(originalUrl)) {
					seen.add(originalUrl);
					urls.push(originalUrl);
				}
			}
		});

		return urls;
	}

	// Prefetch all gallery images in order
	let prefetchInProgress = false;
	function prefetchGalleryImages() {
		// Skip if already prefetching, but allow new prefetch calls after completion
		if (prefetchInProgress) return;

		const urls = getGalleryImageUrls();
		// Filter to only URLs not already cached
		const urlsToFetch = urls.filter(url => !imageCache.has(url));

		if (urlsToFetch.length === 0) {
			log('All gallery images already cached');
			return;
		}

		prefetchInProgress = true;
		log(`Prefetching ${urlsToFetch.length} gallery images`);

		// Fetch sequentially to avoid overwhelming the network
		urlsToFetch.reduce((chain, url) => {
			return chain.then(() => {
				return fetchImageViaBackground(url).catch(err => {
					logWarn('Failed to prefetch:', url, err);
				});
			});
		}, Promise.resolve()).finally(() => {
			prefetchInProgress = false;
		});
	}

	// Check if user is logged in by looking for API token
	function hasApiToken() {
		const metaToken = document.querySelector('meta[name="inaturalist-api-token"]');
		return metaToken && metaToken.content;
	}

	// Create the button container and buttons (once)
	let buttonContainer = null;
	let scoreButton = null;
	let cropButton = null;

	function createButtons() {
		if (buttonContainer) return buttonContainer;

		buttonContainer = document.createElement('div');
		buttonContainer.className = 'inat-crop-trigger-container';

		const colorClass = `inat-btn-${buttonColor}`;

		scoreButton = document.createElement('button');
		scoreButton.className = `inat-crop-trigger ${colorClass}`;
		scoreButton.innerHTML = `
			<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
				<path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
			</svg>
			Score Image
		`;
		scoreButton.addEventListener('click', function(e) {
			e.preventDefault();
			e.stopPropagation();
			const imageUrl = getCurrentPhotoUrl();
			if (!imageUrl) {
				alert('Could not find photo to score');
				return;
			}
			scoreCurrentImage(imageUrl, buttonContainer);
		});

		cropButton = document.createElement('button');
		cropButton.className = `inat-crop-trigger ${colorClass}`;
		cropButton.innerHTML = `
			<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
				<path d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z"/>
			</svg>
			Crop for CV
		`;
		cropButton.addEventListener('click', function(e) {
			e.preventDefault();
			e.stopPropagation();
			const imageUrl = getCurrentPhotoUrl();
			if (!imageUrl) {
				alert('Could not find photo to crop');
				return;
			}
			closeScoreResults();
			loadCropperCSS();
			openCropModal(imageUrl);
		});

		buttonContainer.appendChild(scoreButton);
		buttonContainer.appendChild(cropButton);

		// Close score results panel when clicking outside
		document.addEventListener('click', (e) => {
			if (scoreResultsVisible && scoreResultsPanel) {
				if (!scoreResultsPanel.contains(e.target) && !buttonContainer.contains(e.target)) {
					closeScoreResults();
				}
			}
		});

		return buttonContainer;
	}

	// Check whether the current slide is a sound and disable/enable buttons accordingly.
	// Sound-only observations have no image slides at all; mixed observations may have
	// the sound slide currently selected.
	function updateButtonState() {
		if (!scoreButton || !cropButton) return;

		const hasImages = !!getCurrentPhotoUrl();
		const centerSlide = document.querySelector('.image-gallery-slide.center');
		const isSoundSlide = centerSlide && !!centerSlide.querySelector('.sound-container');
		const shouldDisable = !hasImages || isSoundSlide;

		scoreButton.disabled = shouldDisable;
		cropButton.disabled = shouldDisable;
	}

	// Place buttons in the DOM and ensure correct position
	function addScoreAndCropButtons() {
		injectButtonStyles();
		const container = createButtons();

		const obsMedia = document.querySelector('.obs-media');
		if (obsMedia) {
			// Identify page
			const photosWrapper = obsMedia.querySelector('.photos-wrapper');
			const sounds = obsMedia.querySelector('.sounds');
			if (buttonPosition === 'above') {
				const target = photosWrapper || sounds;
				if (target) {
					target.before(container);
				} else {
					obsMedia.prepend(container);
				}
			} else {
				const insertAfter = photosWrapper || sounds;
				if (insertAfter) {
					insertAfter.after(container);
				} else {
					obsMedia.prepend(container);
				}
			}
		} else {
			// Observation page
			if (container.parentNode) return; // already placed
			const selectors = ['.image-gallery', '.PhotoBrowser', '.ObservationMedia'];
			for (const selector of selectors) {
				const gallery = document.querySelector(selector);
				if (gallery) {
					if (buttonPosition === 'above') {
						gallery.before(container);
					} else {
						gallery.after(container);
					}
					break;
				}
			}
		}

		updateButtonState();

		// Watch for slide changes (mixed image+audio) to toggle disabled state
		const slidesContainer = document.querySelector('.image-gallery-slides');
		if (slidesContainer && !slidesContainer._inatObserved) {
			slidesContainer._inatObserved = true;
			new MutationObserver(updateButtonState)
				.observe(slidesContainer, { attributes: true, subtree: true, attributeFilter: ['class'] });
		}

		log('Score and Crop buttons positioned');
	}

	// Watch for the photo gallery to appear
	function init() {
		// Check for API token once upfront (user must be logged in)
		if (!hasApiToken()) {
			log('Score Image & Crop tools enabled but require login - buttons not shown');
			return;
		}

		// Close modals on arrow key navigation and prefetch new images
		document.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				closeScoreResults();
				closeCropModal();
				// Prefetch new observation's images after a short delay
				setTimeout(() => prefetchGalleryImages(), 500);
			}
		});

		// Capture phase so we run before iNaturalist's own modal Escape handlers.
		document.addEventListener('keydown', handleEscapeKey, true);

		// Wait for the gallery/photo elements to load, then add our buttons
		const selectors = ['.image-gallery', '.PhotoBrowser', '.ObservationMedia'];
		for (const selector of selectors) {
			document.arrive(selector, { existing: true }, function() {
				setTimeout(() => {
					addScoreAndCropButtons();
					prefetchGalleryImages();
				}, 100);
			});
		}

		// On the identify page, .obs-media is stable but its children get rebuilt on
		// observation navigation. Watch for child changes to reposition buttons and
		// update their enabled/disabled state (handles sound-only observations too).
		document.arrive('.obs-media', { existing: true }, function() {
			const obsMedia = this;
			let repositioning = false;

			addScoreAndCropButtons();

			new MutationObserver((mutations) => {
				if (repositioning) return;
				// Ignore mutations caused by our own button container
				const isOwnMutation = mutations.every(m =>
					[...m.addedNodes, ...m.removedNodes].every(n =>
						n === buttonContainer
					)
				);
				if (isOwnMutation) return;

				repositioning = true;
				setTimeout(() => {
					addScoreAndCropButtons();
					prefetchGalleryImages();
					repositioning = false;
				}, 100);
			}).observe(obsMedia, { childList: true });
		});

		log('Score Image & Crop initialized');
	}

	// Start when DOM is ready
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
});
