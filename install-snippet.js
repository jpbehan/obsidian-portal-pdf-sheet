/* PDF sheet loader. Put the address of pdf-sheet.js in YOUR campaign's Media Library between the quotes below. */
(function () {
	var address = 'PASTE THE ADDRESS HERE';
	if (!/^https:\/\/db4sgowjqfwig\.cloudfront\.net\/campaigns\/\d+\/assets\/\d+\/[\w.\-]+\.js(\?\d+)?$/.test(address)) {
		window.console && console.warn('PDF sheet: the address must be pdf-sheet.js in your campaign\'s Media Library.');
		return;
	}
	var tag = document.createElement('script');
	tag.src = address;
	document.head.appendChild(tag);
})();
