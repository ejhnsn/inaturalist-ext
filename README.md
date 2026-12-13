# iNaturalist Enhancement Suite

## Reproduce the Firefox build for Mozilla review

The build runs offline. All inputs are in `firefox-source.zip`. It requires no Git checkout, npm packages, lockfile, network access, credentials or signing keys.

### Environment

- Mozilla's Ubuntu 24.04 LTS ARM64 environment with Node.js 24.14.0 is suitable. The submission was built on macOS 26.7.1 ARM64 with Node.js 24.18.0, Info-ZIP Zip 3.0 and UnZip 6.00. There are no platform-specific build steps or special hardware requirements.
- Use Node.js 22 or newer. If needed, install the [Node.js 24.18.0 release](https://nodejs.org/dist/v24.18.0/) for your platform using the [Node.js installation instructions](https://nodejs.org/en/download). Confirm that `node --version` works.
- The build uses [Info-ZIP](https://infozip.sourceforge.net/) Zip 3.0. Extraction and comparison use UnZip 6.00 and `diff`. On Ubuntu install these with `sudo apt-get update && sudo apt-get install -y zip unzip diffutils`. macOS includes these utilities.

### Build and compare

In a fresh directory containing the submitted `firefox-source.zip` and unsigned `firefox.zip`, run the following commands.

```sh
unzip -q firefox-source.zip -d source
unzip -q firefox.zip -d submitted
cd source
node scripts/build.mjs
unzip -q dist/firefox.zip -d ../rebuilt
diff -r ../submitted ../rebuilt
```

An empty diff with exit status 0 means every file matches. If you already extracted the source, the entire build command is `node scripts/build.mjs` from the directory containing this README. Only the comparison requires the submitted extension ZIP.

The script generates `manifest.json` by merging common and browser-specific JSON. It copies the remaining runtime files and notices byte for byte. No JavaScript or CSS is transpiled, bundled or minified during the build. Archive metadata can vary between ZIP implementations.

### Third-party libraries for reviewers

The following release files are supplied locally. The build ships the official minified files from `shared/` unchanged. The corresponding readable files in `third-party/` are included only in the source package. The links below identify the upstream versions for [Mozilla review](https://extensionworkshop.com/documentation/publish/third-party-library-usage/).

| Library | Original distribution | Readable source |
| --- | --- | --- |
| [Arrive.js 2.4.1](https://registry.npmjs.org/arrive/-/arrive-2.4.1.tgz) | [arrive.min.js](https://github.com/uzairfarooq/arrive/blob/v2.4.1/minified/arrive.min.js) renamed to `arrive-2.4.1.min.js` | [arrive.js](https://github.com/uzairfarooq/arrive/blob/v2.4.1/src/arrive.js) |
| [Cropper.js 1.6.2](https://registry.npmjs.org/cropperjs/-/cropperjs-1.6.2.tgz) | [cropper.min.js](https://github.com/fengyuanchen/cropperjs/blob/v1.6.2/dist/cropper.min.js) and [cropper.min.css](https://github.com/fengyuanchen/cropperjs/blob/v1.6.2/dist/cropper.min.css) | [cropper.js](https://github.com/fengyuanchen/cropperjs/blob/v1.6.2/dist/cropper.js), [cropper.css](https://github.com/fengyuanchen/cropperjs/blob/v1.6.2/dist/cropper.css) and [source tree](https://github.com/fengyuanchen/cropperjs/tree/v1.6.2/src) |

## Build outputs

- `dist/firefox.zip` is the unsigned Firefox extension. Attach `dist/firefox-source.zip` separately as [Mozilla review source](https://extensionworkshop.com/documentation/publish/source-code-submission/) for the same build.
- `dist/chrome.zip` is the Chrome Web Store package.
- The build also replaces `dist/chrome/` and `dist/firefox/` and keeps versioned copies of both extension ZIPs using the version in `shared/manifest.json`.

Both extensions include `LICENSE` and `THIRD_PARTY_NOTICES.txt`. When adding files, update the explicit input lists in `scripts/build.mjs` and any applicable notices. Only listed files enter the archives. Keep credentials and signing materials outside those inputs.

From a development checkout, run `node --test tests/*.test.cjs` to rebuild and test the packages. Tests are excluded from the reviewer archive.

## Load both extensions

- **Chrome** — Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select `dist/chrome/`.
- **Firefox 140+** — Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. Temporary installs last until Firefox restarts.

After editing, rebuild, reload each extension in its browser, and refresh any open iNaturalist tabs. Each browser stores its own settings.

## Source layout

- `shared/` contains all scripts, styles, icons, options, and common Manifest V3 fields, including the version and site matches.
- `browsers/chrome/manifest.json` registers the background service worker.
- `browsers/firefox/manifest.json` registers the same script as a background event page and supplies the Firefox ID, minimum version, and data declarations.
- `scripts/build.mjs` merges each browser's top-level manifest fields over the common fields and copies runtime assets into `dist/`. Nested fields are replaced as a unit.

Keep the Firefox ID stable across releases for synced settings. The Firefox build requires version 140+ on desktop and 142+ on Android for [built-in data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). The declarations cover site content, observation coordinates and authenticated image scoring requests to iNaturalist.

The page script (`domContext.js`) and isolated content scripts exchange JSON strings in custom events so Firefox can pass the data between execution contexts.
