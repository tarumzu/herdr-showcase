// Draws one page of a PDF as a picture; sips only does the first.
// osascript -l JavaScript page.js <file> <out.png> <page, from 1>
ObjC.import("PDFKit");
ObjC.import("AppKit");
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (doc.isNil() || doc.isLocked || !Number(doc.pageCount)) throw new Error("cannot read this PDF");
  const pages = Number(doc.pageCount), page = Math.min(pages, Math.max(1, Number(argv[2]) || 1));
  const picture = doc.pageAtIndex(page - 1).thumbnailOfSizeForBox($.NSMakeSize(1600, 1600), $.kPDFDisplayBoxCropBox);
  const bits = $.NSBitmapImageRep.imageRepWithData(picture.TIFFRepresentation);
  if (!bits.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(argv[1], true)) throw new Error("cannot write the page");
  return `${bits.pixelsWide} ${bits.pixelsHigh} ${page} ${pages}`;
}
