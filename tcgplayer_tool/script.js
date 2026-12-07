// #6 envelope (6.5 x 3.625 inches), in PDF points (72 per inch)
const PAGE_WIDTH = 6.5 * 72;
const PAGE_HEIGHT = 3.625 * 72;
const FONT_SIZE = 12;
const MIN_FONT_SIZE = 8;
const LINE_SPACING = 15;
const RIGHT_MARGIN = 15;

const RETURN_X = 20;
const RETURN_Y = 45;
const RECIPIENT_X = 200;
const RECIPIENT_Y = 160;

// Largest size (up to FONT_SIZE) at which every line fits in maxWidth.
// Throws if a line contains characters the font can't encode.
function fitFontSize(font, lines, maxWidth) {
  const widest = Math.max(...lines.map((line) => font.widthOfTextAtSize(line, FONT_SIZE)));
  if (widest <= maxWidth) return FONT_SIZE;
  return Math.max(MIN_FONT_SIZE, Math.floor((FONT_SIZE * maxWidth / widest) * 10) / 10);
}

function drawLines(page, font, lines, x, y, size) {
  lines.forEach((line, i) => {
    page.drawText(line, { x, y: PAGE_HEIGHT - (y + LINE_SPACING * i), size, font });
  });
}

function parseCsv(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => resolve(results.data),
      error: (error) => reject(error),
    });
  });
}

function downloadPdf(pdfBytes) {
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'envelopes.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();

  const value = (id) => document.getElementById(id).value.trim();
  const returnLines = [
    value('returnName'),
    value('returnStreet'),
    `${value('returnCity')}, ${value('returnStateZip')}`,
  ];

  const file = document.getElementById('file').files[0];
  if (!file) {
    alert('Please upload a CSV file.');
    return;
  }

  try {
    const rows = await parseCsv(file);
    const orders = rows.filter((row) => row['Order #']);
    if (orders.length === 0) {
      alert('No orders were found in this file. Make sure you uploaded the shipping export CSV from TCGPlayer (it needs an "Order #" column).');
      return;
    }

    const pdfDoc = await PDFLib.PDFDocument.create();
    const font = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);

    let returnSize;
    try {
      returnSize = fitFontSize(font, returnLines, PAGE_WIDTH - RETURN_X - RIGHT_MARGIN);
    } catch (e) {
      alert('Your return address contains a character that can\'t be printed. Please use plain letters, numbers and punctuation.');
      return;
    }

    const skipped = [];
    orders.forEach((row) => {
      const { FirstName = '', LastName = '', Address1 = '', Address2 = '', City = '', State = '', PostalCode = '' } = row;
      const recipientLines = [`${FirstName} ${LastName}`.trim(), Address1];
      if (Address2) recipientLines.push(Address2);
      recipientLines.push(`${City}, ${State} ${PostalCode}`);

      // Measure before adding the page, so an unprintable name doesn't leave a half-drawn envelope.
      let recipientSize;
      try {
        recipientSize = fitFontSize(font, recipientLines, PAGE_WIDTH - RECIPIENT_X - RIGHT_MARGIN);
      } catch (e) {
        skipped.push(`${row['Order #']} (${recipientLines[0]})`);
        return;
      }

      const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      drawLines(page, font, returnLines, RETURN_X, RETURN_Y, returnSize);
      drawLines(page, font, recipientLines, RECIPIENT_X, RECIPIENT_Y, recipientSize);
    });

    if (pdfDoc.getPageCount() === 0) {
      alert(`None of the envelopes could be created because the addresses contain characters that can't be printed:\n\n${skipped.join('\n')}`);
      return;
    }

    downloadPdf(await pdfDoc.save());

    if (skipped.length > 0) {
      const created = pdfDoc.getPageCount();
      alert(`${created} ${created === 1 ? 'envelope was' : 'envelopes were'} created. These orders were skipped because their addresses contain characters that can't be printed, so please address them by hand:\n\n${skipped.join('\n')}`);
    }
  } catch (error) {
    console.error(error);
    alert('Something went wrong while creating the PDF. Please check that you uploaded the TCGPlayer shipping export CSV and try again.');
  }
});
