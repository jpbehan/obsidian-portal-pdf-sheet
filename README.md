# PDF sheet for Obsidian Portal

Turn any **fillable PDF** into a character sheet that your players fill in **on the character's page** on Obsidian Portal, with no DST and no approval needed.

- The PDF is drawn on the page, with boxes you can type in.
- **Save sheet** keeps what was typed, inside the character's own Description.
- **Download filled PDF** gives a copy of the PDF with everything filled in.
- A PDF's push buttons become picture places, filled from your Media Library.
- It works on character, wiki, adventure log and item pages.

Who can type: anyone Obsidian Portal shows the page's **Edit** link to (for a character, the GM and its player). Other members see the filled-in sheet but can't change it.

By jpbehan. MIT Licence (see `LICENSE`).

> **This repository is for downloading only.** Don't load the script from GitHub, or from any site that serves GitHub files. Put it in **your own campaign's Media Library** and load it from there. The script checks, and does nothing when it was loaded from anywhere else.

---

## Install

You need to be the campaign's GM, and your campaign's **Settings** page needs an **Advanced** tab with the Custom JavaScript boxes.

### 1. Download the script

On this page, open **`pdf-sheet.js`** and press the **Download raw file** button (the arrow pointing down, top right of the file). Keep the name `pdf-sheet.js`.

### 2. Upload it to a GM Only folder in your Media Library

1. In your campaign, click **Media Library** in the left-hand menu.
2. Click **Add New Folder** (the yellow button on the right).
3. In **Name**, type `Scripts`, tick **GM Only?**, and press **Save**.
4. In the **Folders** list, click **Scripts (GM Only)**.
5. Press **Select files** (or drop the file on the dotted box) and choose `pdf-sheet.js`.

*GM Only* means players can't browse the folder. Their pages can still load the script.

### 3. Copy the script's address

In the file's row there are four yellow buttons. **Right-click** the second one (the chain link, "View File") and choose **Copy link address** (Chrome, Edge, Brave) or **Copy Link** (Firefox).

The address looks like this, with your own numbers:

```
https://db4sgowjqfwig.cloudfront.net/campaigns/123456/assets/1234567/pdf-sheet.js?1798217453
```

### 4. Paste the loader into your Members Only box

1. Click **Settings** in the left-hand menu, then the **Advanced** tab.
2. Find the box **Custom JavaScript - Campaign Members Only**.
3. Paste these lines into it. If the box already holds something, put them at the end, on a new line:

   ```js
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
   ```

   (The same lines are in `install-snippet.js`.)

4. Select `PASTE THE ADDRESS HERE`, but **not the quotes around it**, and paste the address you copied in step 3. The line should then read like:

   ```js
   	var address = 'https://db4sgowjqfwig.cloudfront.net/campaigns/123456/assets/1234567/pdf-sheet.js?1798217453';
   ```

### 5. Hide the saved data line from visitors

Still on the Advanced tab, in the **Custom CSS** box, add this line (at the end, if the box already holds something):

```css
.pdfsheet-data { display: none; }
```

The script hides that line for members. This line also hides it for visitors, who don't get Members Only scripts.

Now press **Save** at the bottom of the page.

### 6. Put a PDF on a character

1. Upload a fillable PDF to the **Media Library** (any folder players may see, or the main library).
2. Open a character and press **Edit**.
3. In the **Description** box's toolbar, press **Media/PDF Embed** and choose the PDF. Leave the line it adds as it is.
4. Press **Save**.

### 7. Try it

Open the character's page. The first time, Obsidian Portal asks each member to **Allow Custom JavaScript** for the campaign: say yes, or nothing will run. The sheet appears where the PDF was (a large PDF can take 10–15 seconds). Type in it, then press **Save sheet**.

To try it before using your own sheet, `test-form.pdf` in this repository is a small form with one box of each kind.

---

## Updating to a new version

1. Download the new `pdf-sheet.js` and upload it to the same **Scripts (GM Only)** folder.
2. Copy its address (step 3). It will be different: each upload gets a new number.
3. In the **Custom JavaScript - Campaign Members Only** box, replace the old address with the new one, keeping the quotes, and press **Save**.
4. Check a sheet still works, then delete the old `pdf-sheet.js` from the folder (the bin button in its row).

Saved sheets are not touched by an update.

## If nothing appears

- **Did you allow Custom JavaScript?** Obsidian Portal asks each member once per campaign. Without it, members see only an empty box.
- **Visitors** (people not in the campaign) never see the sheet: Members Only scripts don't run for them.
- **Open the browser's console** (F12, then Console) on the character's page:
  - "PDF sheet: the address must be pdf-sheet.js…": the address in step 4 isn't right. Copy it again, and keep the quotes.
  - "PDF sheet: upload pdf-sheet.js to your campaign's Media Library…": the script was loaded from somewhere other than a Media Library.
- **A red line under the PDF** says what went wrong with that sheet.
- **Is the PDF really fillable?** See "Which PDFs work" below.

## Which PDFs work

The script reads ordinary fillable PDFs (AcroForm), the kind made by Acrobat, LibreOffice, InDesign and most form tools.

| Works | Doesn't |
|---|---|
| Text boxes, single- and multi-line | XFA forms (Adobe LiveCycle, some government forms) |
| Tick boxes, choice (radio) groups | Scanned or "flattened" PDFs with no real boxes |
| Drop-down and list boxes | Password-protected PDFs |
| The same box in several places | The PDF's own scripts (sums, auto-fill): switched off |
| Push buttons, as picture places | Signature boxes: shown, but not saved |

Tips for making your own:

- **Give every box a clear, unique name** (`strength`, `weapon_1_damage`). What is typed is saved under the box's name, so **renaming a box in a new version of the PDF loses what was saved in it**.
- **See-through boxes** (no fill, no border) over the sheet's printed art look best.
- Keep the file small: a 350 KB sheet takes 10–15 seconds to appear.

## Pictures

A PDF's **push buttons** are picture places. People who can edit the page see **Choose picture** when they point at one, and pick from the campaign's **Media Library** (only pictures they're allowed to see there). Only pictures from your own campaign's Media Library are ever shown.

## What is saved, and where

Everything typed is saved as one line at the end of the character's Description:

```html
<div class='pdfsheet-data'>pdfsheet:v1:7b22...</div>
```

The values are written as hexadecimal (numbers and the letters a–f) so Obsidian Portal's text formatting can't change them. The line is hidden on the page, but it is **not secret**: anyone who can see the page can read it in the page source. Don't put secrets in a sheet.

Saving sends the character's own edit form back to Obsidian Portal, exactly as the Edit page would, with only the Description changed. Obsidian Portal still checks that the person may edit it.

## What the script loads from elsewhere

- **PDF.js 3.11.174** (Mozilla's PDF reader), from cdnjs.cloudflare.com, to draw the sheet.
- **pdf-lib 1.17.1**, from cdnjs.cloudflare.com, only when someone presses a download button.

Both are fixed versions, so an update elsewhere can't change how the sheet behaves. The script itself, your PDFs and your pictures all stay in your own Media Library.

## Limits

- One PDF per page: the first PDF in the page's main text is the sheet.
- The sheet is as wide as the Description column, so text can be small. Widen the column with your campaign's CSS if you like.
- It works on character, wiki, adventure log and item pages, not on the forum, maps or calendar.

## Licence

MIT: use it, change it and share it, keeping the copyright notice. See `LICENSE`.
