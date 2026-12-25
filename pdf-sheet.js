/*
 * PDF sheet 1.0: a fillable PDF character sheet, filled in on the page
 * by jpbehan, for Obsidian Portal campaigns.
 *
 * Install: upload this file to your campaign's Media Library (a GM Only
 * folder is best), then load it from the Custom JavaScript - Campaign
 * Members Only box with the few lines in install-snippet.js. It only runs
 * when loaded from a Media Library: see the install steps in README.md.
 *
 * MIT Licence. Copyright (c) 2026 jpbehan.
 * Permission is hereby granted, free of charge, to any person obtaining a
 * copy of this software and associated documentation files (the
 * "Software"), to deal in the Software without restriction, including
 * without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the
 * following conditions: the above copyright notice and this permission
 * notice shall be included in all copies or substantial portions of the
 * Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 * EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
 * NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * On a character, wiki, adventure log or item page whose text holds a link
 * to a fillable PDF (uploaded to the Media Library), this script:
 *
 *   1. hides Obsidian Portal's own embedded PDF viewer, and draws the PDF on
 *      the page with PDF.js (Mozilla's PDF reader), so its boxes can be typed in;
 *   2. fills those boxes from the sheet data saved in the page, if any;
 *   3. for people who can edit the page (a character's player, the GM), adds
 *      "Save sheet" and download buttons under the PDF; saving writes what
 *      was typed into the page's text;
 *   4. keeps that saved data out of sight in view mode.
 *
 * The saved data is one line in the page's text (a character's Description,
 * a wiki page's body…), inside
 *   <div class='pdfsheet-data'>pdfsheet:v1:...</div>
 * The dots are the values written as hexadecimal (0-9 and a-f only), so
 * Obsidian Portal's Textile formatting can't change them. Hidden is not
 * secret: anyone can read it in the page source.
 *
 * Saving works by sending the page's own edit form, exactly as its Edit
 * page would, with every other box left as it was. Obsidian Portal still
 * checks that the person saving may edit the page.
 */
(function () {
	'use strict';

	// Is this address a .js file in an Obsidian Portal campaign's Media
	// Library? (What the Media Library gives an upload:
	// https://db4sgowjqfwig.cloudfront.net/campaigns/123/assets/456/pdf-sheet.js?789)
	function fromMediaLibrary(address) {
		return /^https:\/\/db4sgowjqfwig\.cloudfront\.net\/campaigns\/\d+\/assets\/\d+\/[\w.\-]+\.js(\?\d+)?$/.test(String(address || ''));
	}

	// The script only runs when it was loaded from a campaign's own Media
	// Library, so a copy on GitHub (or served from it by another site) does
	// nothing. document.currentScript is the <script> tag running now.
	var me = document.currentScript;
	if (!me || !fromMediaLibrary(me.src)) {
		if (window.console) {
			window.console.warn('PDF sheet: upload pdf-sheet.js to your campaign\'s Media Library and load it from there (see the install steps). It was not started.');
		}
		return;
	}

	// Where PDF.js comes from. One fixed version, so an update can't change
	// how the sheet behaves without us knowing.
	var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
	// pdf-lib writes the values into a downloaded copy. Also one fixed version,
	// from the same place, and only loaded when someone downloads.
	var PDFLIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';

	// The marker at the start of the saved data, and the box that holds it
	var DATA_PREFIX = 'pdfsheet:v1:';
	var DATA_CLASS = 'pdfsheet-data';

	// The page types a sheet can be on, and where each is edited. They all
	// save the same way: an edit form with a text box holding the PDF link.
	var PAGE_TYPES = [
		{ view: /^\/characters\/([^\/]+)\/?$/, edit: '/characters/SLUG/edit' },
		{ view: /^\/wikis\/([^\/]+)\/?$/, edit: '/wiki_pages/SLUG/edit' },
		{ view: /^\/adventure-log\/([^\/]+)\/?$/, edit: '/posts/SLUG/edit' },
		{ view: /^\/items\/([^\/]+)\/?$/, edit: '/items/SLUG/edit' }
	];

	// Which page this is: { slug, edit } (the page's address name and its edit
	// page), or null on any other page (lists, edit pages, the forum…)
	function pageOf(pathname) {
		for (var i = 0; i < PAGE_TYPES.length; i++) {
			var found = String(pathname || '').match(PAGE_TYPES[i].view);
			if (found) {
				return { slug: found[1], edit: PAGE_TYPES[i].edit.replace('SLUG', found[1]) };
			}
		}
		return null;
	}

	var page = pageOf(window.location.pathname);
	if (!page) {
		return;
	}
	var slug = page.slug;

	// The saved data is hidden at once by a style rule, before anything else
	// runs, so it never flashes up while the page loads
	var style = document.createElement('style');
	style.textContent =
		'.' + DATA_CLASS + ', .pdfsheet-replaced { display: none !important; }' +
		'.pdfsheet { margin: 8px 0 16px; }' +
		'.pdfsheet .pdfViewer { padding: 0; }' +
		'.pdfsheet .pdfViewer .page { margin: 0 auto 10px; border: 1px solid #8888; box-sizing: content-box; }' +
		// PDF.js puts each box in a <section> pinned to its spot on the page.
		// Obsidian Portal styles every <section> with padding, a bottom margin
		// and "position: relative", which made the boxes stack down the page
		// instead of sitting on the drawing. Put PDF.js's own placing back.
		'.pdfsheet .annotationLayer section { position: absolute !important; margin: 0 !important;' +
		' padding: 0 !important; background: none !important;' +
		' box-shadow: none !important; min-height: 0 !important; }' +
		// A box with its own border in the PDF gets it from PDF.js on that
		// <section>; only the others have any site border taken away
		'.pdfsheet .annotationLayer section:not([style*="border-style"]) { border: 0 !important; }' +
		// PDF.js hides some boxes (a read-only box, whose value the PDF draws
		// itself) with the "hidden" mark. Obsidian Portal's styles show them
		// anyway, so the value appeared twice. Keep them hidden.
		'.pdfsheet .annotationLayer [hidden] { display: none !important; }' +
		// The boxes show the sheet's own drawing through them; a faint wash marks
		// where to type, stronger on the box being typed in. PDF.js lays its
		// wash as a picture over the box's own fill colour, so setting the wash
		// here keeps any fill the PDF gives a box.
		'.pdfsheet { --annotation-unfocused-field-background:' +
		' linear-gradient(rgba(255, 255, 255, 0.05), rgba(255, 255, 255, 0.05)); }' +
		'.pdfsheet .annotationLayer :is(input, textarea, select):is(:hover, :focus)' +
		' { background-image: linear-gradient(rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.14)) !important; }' +
		'.pdfsheet .annotationLayer :is(input, textarea, select):disabled' +
		' { background-image: none !important; }' +
		// A chosen picture fills its picture place, cropped to its shape
		'.pdfsheet .pdfsheet-pic { position: absolute; inset: 0; width: 100%; height: 100%;' +
		' object-fit: cover; pointer-events: none; }' +
		'.pdfsheet-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 6px; }' +
		'.pdfsheet-bar button { cursor: pointer; padding: 6px 14px; border-radius: 6px; border: 1px solid #c8963a;' +
		' background: #c8963a; color: #1a1408; font-weight: bold; }' +
		'.pdfsheet-bar button:disabled { opacity: .5; cursor: default; }' +
		'.pdfsheet-msg { opacity: .85; font-size: 13px; }' +
		'.pdfsheet-msg.pdfsheet-bad { color: #c0392b; opacity: 1; }' +
		// "Choose picture" over each picture place, for editors: faint until
		// pointed at. The site styles buttons, so the look is fixed here.
		'.pdfsheet .pdfsheet-pick { position: absolute !important; inset: 0 !important; width: 100% !important;' +
		' height: 100% !important; margin: 0 !important; padding: 2px !important; border: 0 !important;' +
		' border-radius: 0 !important; background: rgba(0, 0, 0, 0.45) !important; color: #fff !important;' +
		' font: bold 11px sans-serif !important; text-transform: none !important; overflow: hidden;' +
		' opacity: 0; cursor: pointer; z-index: 5; }' +
		'.pdfsheet .pdfsheet-pick:hover, .pdfsheet .pdfsheet-pick:focus { opacity: 1; }' +
		// The panel of Media Library pictures, over the whole page
		'.pdfsheet-back { position: fixed; inset: 0; z-index: 100000; background: rgba(0, 0, 0, 0.55);' +
		' display: flex; align-items: center; justify-content: center; padding: 16px; }' +
		'.pdfsheet-panel { background: #fff; color: #222; width: 100%; max-width: 680px; max-height: 85vh;' +
		' display: flex; flex-direction: column; border-radius: 8px; font: 14px sans-serif; }' +
		'.pdfsheet-panel-head { padding: 12px 16px; font-weight: bold; border-bottom: 1px solid #ddd; }' +
		'.pdfsheet-panel-body { padding: 8px 16px; overflow-y: auto; }' +
		'.pdfsheet-panel-folder { margin: 10px 0 6px; font-weight: bold; color: #666; font-size: 12px; }' +
		'.pdfsheet-panel-grid { display: flex; flex-wrap: wrap; gap: 10px; }' +
		'.pdfsheet-panel .pdfsheet-thumb { width: 104px !important; margin: 0 !important; padding: 4px !important;' +
		' border: 1px solid #ccc !important; border-radius: 6px !important; background: #f6f6f6 !important;' +
		' color: #222 !important; font: 11px sans-serif !important; text-transform: none !important;' +
		' cursor: pointer; text-align: center; overflow-wrap: anywhere; }' +
		'.pdfsheet-panel .pdfsheet-thumb:hover, .pdfsheet-panel .pdfsheet-thumb:focus { border-color: #c8963a !important; }' +
		'.pdfsheet-panel .pdfsheet-thumb img { display: block; width: 94px; height: 94px; object-fit: cover; margin-bottom: 4px; }' +
		'.pdfsheet-panel-foot { padding: 10px 16px; border-top: 1px solid #ddd; display: flex; gap: 10px; justify-content: flex-end; }' +
		'.pdfsheet-panel-foot button { cursor: pointer; padding: 6px 14px !important; border-radius: 6px !important;' +
		' border: 1px solid #999 !important; background: #fff !important; color: #222 !important;' +
		' font: 13px sans-serif !important; text-transform: none !important; }';
	document.head.appendChild(style);

	// Is a web address a PDF? (ignoring anything after ? or #)
	function isPdf(address) {
		return /\.pdf$/i.test(String(address || '').split(/[?#]/)[0]);
	}

	// Load a script from PDFJS, and call back when it has run
	function loadScript(file) {
		return new Promise(function (resolve, reject) {
			var s = document.createElement('script');
			s.src = PDFJS + file;
			s.onload = resolve;
			s.onerror = function () { reject(new Error('could not load ' + file)); };
			document.head.appendChild(s);
		});
	}

	// Load pdf-lib, once, the first time a filled PDF is downloaded
	var pdfLibReady = null;
	function loadPdfLib() {
		if (!pdfLibReady) {
			pdfLibReady = new Promise(function (resolve, reject) {
				var s = document.createElement('script');
				s.src = PDFLIB;
				s.onload = function () {
					resolve(window.PDFLib);
				};
				s.onerror = function () {
					pdfLibReady = null; // so the next press tries again
					reject(new Error('could not load pdf-lib'));
				};
				document.head.appendChild(s);
			});
		}
		return pdfLibReady;
	}

	// Load PDF.js and its page viewer (with its stylesheet), once
	var pdfjsReady = null;
	function loadPdfjs() {
		if (!pdfjsReady) {
			var css = document.createElement('link');
			css.rel = 'stylesheet';
			css.href = PDFJS + 'pdf_viewer.min.css';
			document.head.appendChild(css);
			pdfjsReady = loadScript('pdf.min.js').then(function () {
				// The worker does the heavy reading in the background
				window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
				return loadScript('pdf_viewer.min.js');
			});
		}
		return pdfjsReady;
	}

	// Download a file from the Media Library, as a Blob (a file's contents
	// held in the page). The Media Library's server (CloudFront) keeps copies
	// of each file, and a copy made when the page showed the file (Obsidian
	// Portal's PDF viewer, or a picture on the sheet) doesn't let page scripts
	// read it. So the script asks under a slightly different address (an
	// extra "pdfsheet=" part) that only it uses; that copy can be read. If
	// even that fails, it asks once more under an address never used before.
	function fetchFile(address) {
		var joiner = address.indexOf('?') === -1 ? '?' : '&';
		function get(tag) {
			return fetch(address + joiner + 'pdfsheet=' + encodeURIComponent(tag), { credentials: 'omit' })
				.then(function (response) {
					if (!response.ok) {
						throw new Error('the file answered ' + response.status);
					}
					return response.blob();
				});
		}
		return get(window.location.hostname).catch(function () {
			return get(window.location.hostname + '-' + new Date().getTime());
		});
	}

	// Download the PDF's bytes from the Media Library
	function fetchPdf(address) {
		return fetchFile(address).then(function (blob) {
			return blob.arrayBuffer();
		}).then(function (buffer) {
			return new Uint8Array(buffer);
		}, function () {
			throw new Error('the PDF could not be downloaded');
		});
	}

	// Hand the browser a file to save, named fileName, as if a download link
	// had been clicked. The temporary address made for it is let go after.
	function downloadBlob(blob, fileName) {
		var link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = fileName;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		setTimeout(function () {
			URL.revokeObjectURL(link.href);
		}, 10000);
	}

	// Redraw a picture (a Blob) for a picture place boxW × boxH points big:
	// cropped to the place's shape and sized for printing (coverCrop,
	// targetSize), as PNG or JPEG (pictureKind). Uses a canvas, the
	// browser's drawing surface, so any picture it can show (SVG, GIF,
	// WebP…) comes out as one pdf-lib can use.
	// Resolves with { bytes, kind }.
	function redrawPicture(blob, boxW, boxH, address) {
		var kind = pictureKind(blob.type, address);
		// An SVG is drawn from shapes, so it stays sharp at any size: it is
		// never held back to its own pixel size, as photos are
		var scalable = /svg/i.test(String(blob.type || '')) ||
			/\.svg$/i.test(String(address || '').split(/[?#]/)[0]);
		var url = URL.createObjectURL(blob);
		return new Promise(function (resolve, reject) {
			var img = new Image();
			img.onload = function () {
				var canvas = document.createElement('canvas');
				var srcW = img.naturalWidth;
				var srcH = img.naturalHeight;
				var size;
				if (srcW && srcH) {
					var crop = coverCrop(srcW, srcH, boxW, boxH);
					size = scalable ? targetSize(boxW, boxH, Infinity, Infinity) : targetSize(boxW, boxH, crop.w, crop.h);
					canvas.width = size.w;
					canvas.height = size.h;
					canvas.getContext('2d').drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, size.w, size.h);
				} else {
					// An SVG with no size of its own: draw it to fill the place
					size = targetSize(boxW, boxH, Infinity, Infinity);
					canvas.width = size.w;
					canvas.height = size.h;
					canvas.getContext('2d').drawImage(img, 0, 0, size.w, size.h);
				}
				canvas.toBlob(function (out) {
					if (!out) {
						reject(new Error('the picture could not be redrawn'));
						return;
					}
					out.arrayBuffer().then(function (buffer) {
						resolve({ bytes: new Uint8Array(buffer), kind: kind });
					}, reject);
				}, kind === 'jpg' ? 'image/jpeg' : 'image/png', 0.9);
			};
			img.onerror = function () {
				reject(new Error('the picture could not be read'));
			};
			img.src = url;
		}).then(function (picture) {
			URL.revokeObjectURL(url);
			return picture;
		}, function (error) {
			URL.revokeObjectURL(url);
			throw error;
		});
	}

	// Wait a moment (ms thousandths of a second); used between downloads so
	// the browser takes each one
	function pause(ms) {
		return new Promise(function (resolve) {
			setTimeout(resolve, ms);
		});
	}

	/* ---------- Saved data: text <-> values ---------- */

	// Values -> 'pdfsheet:v1:' + hexadecimal of their JSON (UTF-8)
	function encodeData(values) {
		var bytes = new TextEncoder().encode(JSON.stringify(values));
		var hex = '';
		for (var i = 0; i < bytes.length; i++) {
			hex += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
		}
		return DATA_PREFIX + hex;
	}

	// The reverse. Anything that isn't valid gives null, never an error.
	function decodeData(text) {
		var at = String(text || '').indexOf(DATA_PREFIX);
		if (at === -1) {
			return null;
		}
		var hex = text.slice(at + DATA_PREFIX.length).match(/^[0-9a-f\s]*/i)[0].replace(/\s/g, '');
		if (hex.length % 2) {
			return null;
		}
		var bytes = new Uint8Array(hex.length / 2);
		for (var i = 0; i < bytes.length; i++) {
			bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
		}
		try {
			var values = JSON.parse(new TextDecoder().decode(bytes));
			return (values && typeof values === 'object') ? values : null;
		} catch (e) {
			return null;
		}
	}

	// The saved data box as it is written into the Description
	function dataBlock(values) {
		return "<div class='" + DATA_CLASS + "'>" + encodeData(values) + '</div>';
	}

	// Put the data box into the Description text: in place of an old one,
	// or at the end
	var BLOCK_PATTERN = new RegExp("<div class=['\"]" + DATA_CLASS + "['\"]>[\\s\\S]*?<\\/div>");
	function withBlock(description, values) {
		var block = dataBlock(values);
		if (BLOCK_PATTERN.test(description)) {
			return description.replace(BLOCK_PATTERN, function () { return block; });
		}
		return description.replace(/\s*$/, '') + '\n\n' + block;
	}

	/* ---------- Pictures from the Media Library ---------- */

	// The start of a Media Library address, which names the campaign's own
	// folder on the Media Library's server: from
	// https://SERVER/campaigns/376287/assets/1599570/sheet.pdf it gives
	// https://SERVER/campaigns/376287/assets/ (null if it isn't one)
	function libraryOf(address) {
		var found = String(address || '').match(/^https:\/\/[^\/?#]+\/campaigns\/\d+\/assets\//i);
		return found ? found[0] : null;
	}

	// A saved picture value, if it is safe to show: an address that starts
	// with this campaign's own Media Library (same server, same campaign).
	// Anything else (an old "Off", a link to another site) gives '' and is
	// treated as "no picture".
	function pictureAddress(value, library) {
		var text = String(value || '');
		if (!library || text.slice(0, library.length).toLowerCase() !== library.toLowerCase()) {
			return '';
		}
		return text;
	}

	// Every picture in the Media Library's data (the folder tree the /files
	// page carries), folder by folder: [{ folder, name, address, thumb }]
	function imagesFromAssets(folder) {
		var found = [];
		function visit(here) {
			(here.assets || []).forEach(function (file) {
				if (file.isimage !== true) {
					return;
				}
				// Obsidian Portal's thumbnails of SVG pictures come out blank;
				// an SVG is small and draws at any size, so it is its own thumbnail
				var isSvg = /\.svg$/i.test(String(file.filename || ''));
				var thumb = String((!isSvg && file.thumbnail_url) || file.public_filename || '');
				found.push({
					folder: String(here.name || ''),
					name: String(file.filename || ''),
					address: String(file.public_filename || ''),
					thumb: thumb.indexOf('//') === 0 ? 'https:' + thumb : thumb
				});
			});
			(here.child_asset_folders || []).forEach(visit);
		}
		visit(folder || {});
		return found;
	}

	/* ---------- The form boxes in the PDF ---------- */

	// Every box in the PDF, by name: the list PDF.js gives of its parts
	// (a name can have several parts: radio buttons, or the same box twice).
	// Push buttons (such as "click to add a picture") hold nothing to save,
	// so they are left out.
	function widgetsOf(fields, name) {
		return (fields[name] || []).filter(function (part) {
			return part.id && part.type && part.type !== 'button';
		});
	}

	// The files to download for the chosen pictures: for each picture place
	// in the PDF's order that holds a picture, a name such as
	// kaveh-picture-1.png (numbered from 1, keeping the picture's own file
	// type, png if it has none) and the picture's address
	function pictureFiles(order, pictures, slug) {
		var files = [];
		order.forEach(function (name) {
			var address = pictures[name];
			if (!address) {
				return;
			}
			var type = String(address).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i);
			files.push({
				name: slug + '-picture-' + (files.length + 1) + '.' + (type ? type[1].toLowerCase() : 'png'),
				address: address
			});
		});
		return files;
	}

	// The part of a picture (srcW × srcH pixels) to keep so it has the same
	// shape as its place (boxW × boxH): the middle, as the sheet shows it.
	// { x, y, w, h } in the picture's pixels.
	function coverCrop(srcW, srcH, boxW, boxH) {
		var shape = boxW / boxH;
		if (srcW / srcH > shape) {
			var w = srcH * shape;
			return { x: (srcW - w) / 2, y: 0, w: w, h: srcH };
		}
		var h = srcW / shape;
		return { x: 0, y: (srcH - h) / 2, w: srcW, h: h };
	}

	// How many pixels to make a picture for a place boxW × boxH points big
	// (72 points to the inch): 200 dots per inch for clear printing, but
	// never more than the cropped picture has (no enlarging), and at most
	// 2000 pixels on the longer side. { w, h }, whole pixels.
	function targetSize(boxW, boxH, cropW, cropH) {
		var w = boxW * 200 / 72;
		var h = boxH * 200 / 72;
		var scale = Math.min(1, cropW / w, cropH / h, 2000 / Math.max(w, h));
		return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
	}

	// Which kind of picture to put into the PDF: photos (JPEG) stay JPEG to
	// keep the file small; everything else becomes PNG, which keeps any
	// see-through parts
	function pictureKind(type, address) {
		var file = String(address || '').split(/[?#]/)[0];
		return /jpe?g/i.test(String(type || '')) || /\.jpe?g$/i.test(file) ? 'jpg' : 'png';
	}

	// A filled-in copy of the sheet's PDF, made with pdf-lib (passed in as
	// lib): every form field gets its value from values ({ name: value }, as
	// the sheet saves them), written into the field itself so any PDF
	// program reads it. images ({ picture place name: { bytes, kind } },
	// kind 'png' or 'jpg') go into their picture places. A picture that
	// can't be used is left out. Resolves with the new PDF's bytes.
	function fillForm(lib, bytes, values, images) {
		images = images || {};
		return lib.PDFDocument.load(bytes).then(function (pdf) {
			pdf.getForm().getFields().forEach(function (field) {
				var name = field.getName();
				if (!Object.prototype.hasOwnProperty.call(values, name)) {
					return;
				}
				var value = String(values[name] === undefined || values[name] === null ? '' : values[name]);
				try {
					if (field instanceof lib.PDFTextField) {
						// A box with a character limit gets only what fits
						var limit = field.getMaxLength();
						field.setText(limit !== undefined && value.length > limit ? value.slice(0, limit) : value);
					} else if (field instanceof lib.PDFCheckBox) {
						if (value !== '') {
							field.check();
						} else {
							field.uncheck();
						}
					} else if (field instanceof lib.PDFRadioGroup) {
						// Saved as the button's export value; pdf-lib names the
						// choices, and numbers their export values 0, 1, 2…
						var choices = field.getOptions();
						if (value === '') {
							field.clear();
						} else if (choices.indexOf(value) !== -1) {
							field.select(value);
						} else if (/^\d+$/.test(value) && choices[Number(value)] !== undefined) {
							field.select(choices[Number(value)]);
						}
					} else if (field instanceof lib.PDFDropdown || field instanceof lib.PDFOptionList) {
						if (value === '') {
							field.clear();
						} else {
							field.select(value.indexOf('\n') === -1 ? value : value.split('\n'));
						}
					}
				} catch (e) {
					// A value this box can't take (not one of its choices): the
					// box stays as the PDF had it
				}
			});
			// Each picture is added to the PDF once, then shown in every part
			// of its picture place
			var placed = Object.keys(images).map(function (name) {
				var picture = images[name];
				var embed = picture.kind === 'jpg' ? pdf.embedJpg(picture.bytes) : pdf.embedPng(picture.bytes);
				return embed.then(function (image) {
					pdf.getForm().getButton(name).setImage(image);
				}).catch(function () {
					// Not a picture place in this PDF, or not a usable picture
				});
			});
			return Promise.all(placed).then(function () {
				// Draw every box's look with the standard PDF font. If a value has
				// characters that font lacks (Greek, emoji…), save without drawing
				// and ask the PDF reader to draw the boxes itself, so no value is lost.
				return pdf.save().catch(function () {
					pdf.getForm().acroForm.dict.set(lib.PDFName.of('NeedAppearances'), lib.PDFBool.True);
					return pdf.save({ updateFieldAppearances: false });
				});
			});
		});
	}

	// The picture places in the PDF: its push buttons (what Acrobat calls
	// "image fields"), by name, each with its parts on the page.
	// { name: [part, ...] }, empty if the PDF has none.
	function buttonsOf(fields) {
		var found = {};
		Object.keys(fields).forEach(function (name) {
			var parts = (fields[name] || []).filter(function (part) {
				return part.id && part.type === 'button';
			});
			if (parts.length) {
				found[name] = parts;
			}
		});
		return found;
	}

	// The word a tick box or choice button stands for when it is on.
	// PDF.js (3.11) gives it as "exportValues" for both kinds; "buttonValue"
	// is only there in some versions, so it is the fallback.
	function onValue(part) {
		var word = part.exportValues !== undefined ? part.exportValues : part.buttonValue;
		return word === undefined || word === null ? '' : String(word);
	}

	// What a box holds now, as plain text ('' for empty or unticked).
	// PDF.js keeps what has been typed in its "annotation storage";
	// a box nobody has touched still has the value the PDF came with.
	function readBox(storage, parts) {
		var value = '';
		parts.forEach(function (part) {
			if (value !== '') {
				return;
			}
			if (part.type === 'checkbox' || part.type === 'radiobutton') {
				var start = part.value !== 'Off' && String(part.value) === onValue(part);
				var on = storage.getValue(part.id, { value: start }).value;
				if (on) {
					value = onValue(part);
				}
			} else {
				var got = storage.getValue(part.id, { value: part.value }).value;
				if (Array.isArray(got)) {
					got = got.join('\n');
				}
				value = got === undefined || got === null ? '' : String(got);
			}
		});
		return value;
	}

	// Put a saved value into a box, before the page is drawn
	function fillBox(storage, parts, value) {
		parts.forEach(function (part) {
			if (part.type === 'checkbox' || part.type === 'radiobutton') {
				storage.setValue(part.id, { value: value !== '' && value === onValue(part) });
			} else {
				storage.setValue(part.id, { value: value });
			}
		});
	}

	// Every box's value, by name, and the address of the picture chosen for
	// each picture place ('' for none)
	function readAll(doc, fields, pictures) {
		var values = {};
		Object.keys(fields).forEach(function (name) {
			var parts = widgetsOf(fields, name);
			if (parts.length) {
				values[name] = readBox(doc.annotationStorage, parts);
			}
		});
		Object.keys(buttonsOf(fields)).forEach(function (name) {
			values[name] = pictures[name] || '';
		});
		return values;
	}

	/* ---------- Saving: the page's own edit form ---------- */

	// Which of the edit form's text boxes (given as their texts) to save
	// into: the one already holding the sheet's data line, or else the one
	// holding this PDF's Media Library address. -1 if none does.
	function boxIndexFor(texts, pdfAddress) {
		var i;
		for (i = 0; i < texts.length; i++) {
			if (BLOCK_PATTERN.test(texts[i])) {
				return i;
			}
		}
		var path = String(pdfAddress || '').split(/[?#]/)[0];
		var file = path.match(/\/assets\/\d+\/[^\/]+$/);
		var look = file ? file[0] : path;
		for (i = 0; i < texts.length; i++) {
			if (look && String(texts[i]).indexOf(look) !== -1) {
				return i;
			}
		}
		return -1;
	}

	// Send the page's edit form with the data line written into the text box
	// that holds this sheet, everything else unchanged. Resolves when
	// Obsidian Portal has saved it; rejects with a reason.
	function saveDescription(values, pdfAddress) {
		return fetch(page.edit, { credentials: 'same-origin' }).then(function (response) {
			if (!response.ok) {
				throw new Error('the edit page answered ' + response.status);
			}
			return response.text();
		}).then(function (html) {
			var editPage = new DOMParser().parseFromString(html, 'text/html');
			var boxes = [].slice.call(editPage.querySelectorAll('form textarea[name]'));
			var box = boxes[boxIndexFor(boxes.map(function (one) { return one.value; }), pdfAddress)];
			var form = box && box.form;
			if (!form) {
				throw new Error('the edit page has no box holding this sheet (signed out?)');
			}
			// FormData collects the form as the browser would send it:
			// every box, tick and hidden security token as it stands
			var data = new FormData(form);
			var commit = form.querySelector('[name="commit"]');
			if (commit && !data.has('commit')) {
				data.append('commit', commit.value);
			}
			data.set(box.name, withBlock(box.value, values));
			return fetch(form.getAttribute('action'), {
				method: 'POST',
				body: data,
				credentials: 'same-origin'
			});
		}).then(function (response) {
			return response.text().then(function (html) {
				// Saved means: we were sent back to the character page, and it
				// now carries the new data
				var landed = response.url.split(/[?#]/)[0].replace(/\/$/, '');
				if (!response.ok || /\/edit$/.test(landed) || html.indexOf(encodeData(values)) === -1) {
					throw new Error('Obsidian Portal did not accept the save');
				}
			});
		});
	}

	/* ---------- The sheet on the page ---------- */

	// Can the person looking at the page edit it?
	// (Obsidian Portal only shows them the page's Edit link if so.)
	function canEdit() {
		return !!document.querySelector('a[href$="' + page.edit + '"]');
	}

	// The pictures in the campaign's Media Library, as the person looking
	// sees it (Obsidian Portal leaves GM-only folders out for players).
	// The /files page carries the whole library as data on its file list;
	// it is read once per page visit.
	var mediaLibrary = null;
	function loadMediaLibrary() {
		if (!mediaLibrary) {
			mediaLibrary = fetch('/files', { credentials: 'same-origin' }).then(function (response) {
				if (!response.ok) {
					throw new Error();
				}
				return response.text();
			}).then(function (html) {
				var page = new DOMParser().parseFromString(html, 'text/html');
				var list = page.querySelector('div.file-list[data-campaign-assets]');
				return imagesFromAssets(JSON.parse(list.getAttribute('data-campaign-assets')));
			}).catch(function () {
				mediaLibrary = null; // so the next try asks again
				throw new Error('Couldn\'t read the Media Library.');
			});
		}
		return mediaLibrary;
	}

	// Find the PDF in the Description: Obsidian Portal's link, or the
	// viewer it swaps the link for. Returns { address, element } or null.
	function findPdf(content) {
		var candidates = content.querySelectorAll('a[href], iframe[src], embed[src], object[data]');
		for (var i = 0; i < candidates.length; i++) {
			var el = candidates[i];
			var address = el.getAttribute('href') || el.getAttribute('src') || el.getAttribute('data');
			if (isPdf(address)) {
				return { address: address, element: el.closest('.oembed') || el };
			}
		}
		return null;
	}

	// Draw the PDF just after the anchor element, fill it from the saved
	// values, and add the button
	function buildSheet(anchor, address, saved) {
		var editable = canEdit();
		var sheet = document.createElement('div');
		sheet.className = 'pdfsheet';
		var pages = document.createElement('div');
		pages.className = 'pdfViewer singlePageView';
		var bar = document.createElement('div');
		bar.className = 'pdfsheet-bar';
		var message = document.createElement('span');
		message.className = 'pdfsheet-msg';
		message.textContent = 'Loading the sheet…';
		bar.appendChild(message);
		sheet.appendChild(pages);
		sheet.appendChild(bar);
		anchor.parentNode.insertBefore(sheet, anchor.nextSibling);

		function say(text, bad) {
			message.textContent = text;
			message.className = 'pdfsheet-msg' + (bad ? ' pdfsheet-bad' : '');
		}

		// The pictures chosen for the picture places, by name. Only pictures
		// from this campaign's own Media Library are shown.
		var library = libraryOf(address);
		var pictures = {};
		var buttons = {};

		// Put a picture (or none, for '') in every part of a picture place
		function showPicture(name, picture) {
			pictures[name] = picture;
			(buttons[name] || []).forEach(function (part) {
				var place = pages.querySelector('section[data-annotation-id="' + part.id + '"]');
				if (!place) {
					return;
				}
				var old = place.querySelector('img.pdfsheet-pic');
				if (old) {
					old.parentNode.removeChild(old);
				}
				if (picture) {
					var img = document.createElement('img');
					img.className = 'pdfsheet-pic';
					img.alt = '';
					img.src = picture;
					place.appendChild(img);
				}
			});
		}

		// For editors: a "Choose picture" button over every part of every
		// picture place
		function addPickButtons() {
			Object.keys(buttons).forEach(function (name) {
				buttons[name].forEach(function (part) {
					var place = pages.querySelector('section[data-annotation-id="' + part.id + '"]');
					if (!place) {
						return;
					}
					var pick = document.createElement('button');
					pick.type = 'button';
					pick.className = 'pdfsheet-pick';
					pick.textContent = 'Choose picture';
					pick.addEventListener('click', function () {
						openPicker(name);
					});
					place.appendChild(pick);
				});
			});
		}

		// The panel listing the Media Library's pictures for one picture
		// place. Choosing one, or Remove picture, changes the sheet at once;
		// Save sheet keeps it.
		function openPicker(name) {
			var back = document.createElement('div');
			back.className = 'pdfsheet-back';
			var panel = document.createElement('div');
			panel.className = 'pdfsheet-panel';
			panel.setAttribute('role', 'dialog');
			var head = document.createElement('div');
			head.className = 'pdfsheet-panel-head';
			head.textContent = 'Choose a picture for ' + name.trim();
			var body = document.createElement('div');
			body.className = 'pdfsheet-panel-body';
			body.textContent = 'Loading the Media Library…';
			var foot = document.createElement('div');
			foot.className = 'pdfsheet-panel-foot';
			panel.appendChild(head);
			panel.appendChild(body);
			panel.appendChild(foot);
			back.appendChild(panel);

			// Close the panel and stop listening for the Escape key
			function close() {
				document.removeEventListener('keydown', onKey);
				if (back.parentNode) {
					back.parentNode.removeChild(back);
				}
			}
			// Escape closes the panel, like Cancel
			function onKey(event) {
				if (event.key === 'Escape') {
					close();
				}
			}
			// A button in the panel's foot
			function footButton(text, action) {
				var button = document.createElement('button');
				button.type = 'button';
				button.textContent = text;
				button.addEventListener('click', action);
				foot.appendChild(button);
				return button;
			}
			if (pictures[name]) {
				footButton('Remove picture', function () {
					showPicture(name, '');
					close();
				});
			}
			var cancel = footButton('Cancel', close);
			back.addEventListener('click', function (event) {
				if (event.target === back) {
					close();
				}
			});
			document.addEventListener('keydown', onKey);
			document.body.appendChild(back);
			cancel.focus();

			if (!library) {
				body.textContent = 'Pictures need the sheet\'s PDF to be in this campaign\'s Media Library.';
				return;
			}
			loadMediaLibrary().then(function (images) {
				// Only pictures that will still show after Save and a reload
				images = images.filter(function (image) {
					return pictureAddress(image.address, library) !== '';
				});
				body.textContent = '';
				if (!images.length) {
					body.textContent = 'No pictures in the Media Library yet.';
					return;
				}
				var grid = null;
				var folder = null;
				images.forEach(function (image) {
					if (image.folder !== folder || !grid) {
						folder = image.folder;
						var title = document.createElement('div');
						title.className = 'pdfsheet-panel-folder';
						title.textContent = folder;
						body.appendChild(title);
						grid = document.createElement('div');
						grid.className = 'pdfsheet-panel-grid';
						body.appendChild(grid);
					}
					var thumb = document.createElement('button');
					thumb.type = 'button';
					thumb.className = 'pdfsheet-thumb';
					thumb.title = image.name;
					var img = document.createElement('img');
					img.alt = '';
					img.loading = 'lazy';
					// Obsidian Portal makes no thumbnail for some pictures (SVGs);
					// show the picture itself instead
					img.onerror = function () {
						img.onerror = null;
						img.src = image.address;
					};
					img.src = image.thumb;
					thumb.appendChild(img);
					thumb.appendChild(document.createTextNode(image.name));
					thumb.addEventListener('click', function () {
						showPicture(name, image.address);
						close();
					});
					grid.appendChild(thumb);
				});
			}, function (error) {
				body.textContent = error.message;
			});
		}

		var doc, fields;
		Promise.all([loadPdfjs(), fetchPdf(address)]).then(function (both) {
			return window.pdfjsLib.getDocument({ data: both[1] }).promise;
		}).then(function (loaded) {
			doc = loaded;
			return doc.getFieldObjects();
		}).then(function (found) {
			fields = found || {};
			buttons = buttonsOf(fields);
			// Saved values go into the boxes before anything is drawn
			if (saved) {
				Object.keys(saved).forEach(function (name) {
					fillBox(doc.annotationStorage, widgetsOf(fields, name), String(saved[name]));
				});
				Object.keys(buttons).forEach(function (name) {
					pictures[name] = pictureAddress(saved[name], library);
				});
			}
			return drawPages(doc, pages, fields);
		}).then(function () {
			Object.keys(buttons).forEach(function (name) {
				showPicture(name, pictures[name] || '');
			});
			// Only now does Obsidian Portal's own viewer go
			anchor.classList.add('pdfsheet-replaced');
			if (!editable) {
				// Visitors see the sheet, but can't type in it
				[].forEach.call(pages.querySelectorAll('input, textarea, select, button'), function (box) {
					box.disabled = true;
				});
				say(saved ? '' : 'This sheet has not been filled in yet.');
				return;
			}
			addPickButtons();
			addSaveButton();
		}).catch(function (error) {
			// Leave Obsidian Portal's viewer as it was, and say what went wrong
			say('The sheet could not be shown here: ' + error.message, true);
		});

		// The Save and Download buttons, and the guard against leaving with
		// unsaved typing
		function addSaveButton() {
			var allButtons = [];
			// A button in the bar, before the message line
			function barButton(text, action) {
				var button = document.createElement('button');
				button.type = 'button';
				button.textContent = text;
				button.addEventListener('click', function () {
					// Every button waits while any of them is busy
					allButtons.forEach(function (one) { one.disabled = true; });
					action().catch(function () {
						// saveNow and the downloads have already said what went wrong
					}).then(function () {
						allButtons.forEach(function (one) { one.disabled = false; });
					});
				});
				bar.insertBefore(button, message);
				allButtons.push(button);
			}

			var savedText = JSON.stringify(readAll(doc, fields, pictures));
			function changed() {
				return JSON.stringify(readAll(doc, fields, pictures)) !== savedText;
			}
			say(saved ? 'Type in the boxes, then Save sheet.' : 'Fill in the sheet, then Save sheet to keep it.');
			window.addEventListener('beforeunload', function (event) {
				if (changed()) {
					event.preventDefault();
					event.returnValue = '';
				}
			});

			// Save the sheet into the Description. Resolves when saved; on a
			// failure says why and rejects, so nothing after it runs.
			function saveNow() {
				var values = readAll(doc, fields, pictures);
				say('Saving…');
				return saveDescription(values, address).then(function () {
					savedText = JSON.stringify(values);
					say('Saved ' + new Date().toLocaleTimeString() + '.');
				}, function (error) {
					say('Not saved: ' + error.message + '. Your typing is still here; try again.', true);
					throw error;
				});
			}

			// Every chosen picture, fetched and redrawn to fit its picture
			// place. Resolves with { images, missed }: the pictures by place
			// name, and how many couldn't be fetched or redrawn.
			function gatherPictures() {
				var images = {};
				var missed = 0;
				var names = Object.keys(buttons).filter(function (name) {
					return pictures[name];
				});
				return Promise.all(names.map(function (name) {
					// The place's size in points, from its first part on the page
					var rect = buttons[name][0].rect || [0, 0, 100, 100];
					var width = Math.abs(rect[2] - rect[0]) || 100;
					var height = Math.abs(rect[3] - rect[1]) || 100;
					return fetchFile(pictures[name]).then(function (blob) {
						return redrawPicture(blob, width, height, pictures[name]);
					}).then(function (picture) {
						images[name] = picture;
					}, function () {
						missed++;
					});
				})).then(function () {
					return { images: images, missed: missed };
				});
			}

			// Download the filled-in PDF: a copy of the sheet's own PDF with
			// every box's current value written into its form field, and every
			// chosen picture in its picture place, by pdf-lib; still fillable.
			// Resolves with how many pictures had to be left out.
			function downloadPdf() {
				var values = readAll(doc, fields, pictures);
				var missed = 0;
				return Promise.all([loadPdfLib(), doc.getData(), gatherPictures()]).then(function (all) {
					missed = all[2].missed;
					return fillForm(all[0], all[1], values, all[2].images);
				}).then(function (bytes) {
					downloadBlob(new Blob([bytes], { type: 'application/pdf' }), slug + '.pdf');
					return missed;
				});
			}

			// The words added to the message when pictures were left out
			function leftOut(missed) {
				return missed ? '; ' + missed + ' picture' + (missed === 1 ? ' was' : 's were') + ' left out of the PDF' : '';
			}

			// Download each chosen picture as its own file, one after another.
			// Resolves with how many couldn't be downloaded.
			function downloadPictures(files) {
				var failed = 0;
				var chain = Promise.resolve();
				files.forEach(function (file) {
					chain = chain.then(function () {
						return pause(400);
					}).then(function () {
						return fetchFile(file.address);
					}).then(function (blob) {
						downloadBlob(blob, file.name);
					}, function () {
						failed++;
					});
				});
				return chain.then(function () {
					return failed;
				});
			}

			// Say a download went wrong, and pass the failure on
			function downloadFailed(error) {
				say('Saved, but the download failed: ' + (error && error.message ? error.message : 'unknown reason') + '.', true);
				throw error;
			}

			barButton('Save sheet', saveNow);
			barButton('Download filled PDF', function () {
				return saveNow().then(function () {
					return downloadPdf().catch(downloadFailed);
				}).then(function (missed) {
					say('Saved and downloaded' + leftOut(missed) + '.', missed > 0);
				});
			});
			barButton('Download PDF and pictures', function () {
				var files = [];
				var missed = 0;
				return saveNow().then(function () {
					files = pictureFiles(Object.keys(buttons), pictures, slug);
					return downloadPdf().catch(downloadFailed);
				}).then(function (inPdf) {
					missed = inPdf;
					return downloadPictures(files);
				}).then(function (failed) {
					if (!files.length) {
						say('Saved and downloaded. No pictures to download.');
					} else if (failed) {
						say('Saved and downloaded' + leftOut(missed) + '; ' + failed + ' picture file' +
							(failed === 1 ? '' : 's') + ' couldn\'t be downloaded.', true);
					} else {
						say('Saved and downloaded, with ' + files.length + ' picture' + (files.length === 1 ? '' : 's') +
							leftOut(missed) + '.', missed > 0);
					}
				});
			});
		}
	}

	// Draw every page of the PDF, as wide as the Description allows
	function drawPages(doc, holder, fields) {
		var viewerLib = window.pdfjsViewer;
		var eventBus = new viewerLib.EventBus();
		var width = Math.max(300, holder.clientWidth || holder.parentNode.clientWidth || 600);
		// The boxes' typing goes into the document's own storage, where readAll
		// looks for it
		var layers = function () {
			return {
				annotationStorage: doc.annotationStorage,
				fieldObjectsPromise: Promise.resolve(fields),
				hasJSActionsPromise: Promise.resolve(false),
				enableScripting: false,
				linkService: new viewerLib.SimpleLinkService(),
				downloadManager: null,
				findController: null,
				annotationEditorUIManager: null
			};
		};
		var chain = Promise.resolve();
		for (var n = 1; n <= doc.numPages; n++) {
			(function (number) {
				chain = chain.then(function () {
					return doc.getPage(number);
				}).then(function (page) {
					var natural = page.getViewport({ scale: 1 });
					// PDF.js counts in CSS pixels at 96 per inch; PDFs at 72
					var scale = (width - 2) / natural.width / window.pdfjsLib.PixelsPerInch.PDF_TO_CSS_UNITS;
					var view = new viewerLib.PDFPageView({
						container: holder,
						id: number,
						scale: scale,
						defaultViewport: natural,
						eventBus: eventBus,
						annotationMode: window.pdfjsLib.AnnotationMode.ENABLE_FORMS,
						textLayerMode: 0,
						layerProperties: layers
					});
					view.setPdfPage(page);
					return view.draw();
				});
			})(n);
		}
		// Each page's boxes are added once its drawing is done: fix their size
		// then, and once more at the end in case a page was quicker than this
		eventBus.on('annotationlayerrendered', function () {
			fitMultiline(holder);
		});
		return chain.then(function () {
			fitMultiline(holder);
		});
	}

	// A multi-line box with "automatic" text size gets text as tall as the
	// whole box from PDF.js, so even one line overflows and shows a
	// scrollbar. Any multi-line box that can't fit two lines at its size
	// goes back to the usual 10 point text instead.
	function fitMultiline(holder) {
		[].forEach.call(holder.querySelectorAll('.annotationLayer textarea'), function (box) {
			var size = parseFloat(window.getComputedStyle(box).fontSize) || 0;
			if (box.clientHeight && size * 2.4 > box.clientHeight) {
				box.style.fontSize = 'calc(10px * var(--scale-factor))';
			}
		});
	}

	// The page's main text, where a sheet's PDF and data line are: a
	// character's or item's Description, or a wiki page's or log post's body
	var CONTENT = '.description .content, .post-content, .post-main, .description';
	function contentOf(doc) {
		var parts = CONTENT.split(', ');
		for (var i = 0; i < parts.length; i++) {
			var found = doc.querySelector(parts[i]);
			if (found) {
				return found;
			}
		}
		return null;
	}

	// Start: find the page's main text, hide its data, and draw any PDF in it
	function start() {
		var content = contentOf(document);
		if (!content) {
			return;
		}
		var block = content.querySelector('.' + DATA_CLASS);
		var saved = block ? decodeData(block.textContent) : null;
		var pdf = findPdf(content);
		if (pdf) {
			buildSheet(pdf.element, pdf.address, saved);
			return;
		}
		// Obsidian Portal's viewer sometimes empties itself. If the PDF's box
		// is there but empty, read the link from the page as it was sent.
		var emptyBox = content.querySelector('.oembed');
		if (!emptyBox) {
			return;
		}
		fetch(window.location.pathname, { credentials: 'same-origin' }).then(function (response) {
			return response.text();
		}).then(function (html) {
			var sent = new DOMParser().parseFromString(html, 'text/html');
			var sentContent = contentOf(sent);
			var found = sentContent && findPdf(sentContent);
			if (found) {
				buildSheet(emptyBox, found.address, saved);
			}
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', start);
	} else {
		start();
	}

	// For testing from the console
	window.pdfSheet = {
		encodeData: encodeData, decodeData: decodeData, withBlock: withBlock,
		libraryOf: libraryOf, pictureAddress: pictureAddress, imagesFromAssets: imagesFromAssets,
		buttonsOf: buttonsOf, pictureFiles: pictureFiles, fillForm: fillForm,
		pageOf: pageOf, boxIndexFor: boxIndexFor, fromMediaLibrary: fromMediaLibrary,
		coverCrop: coverCrop, targetSize: targetSize, pictureKind: pictureKind
	};
})();
