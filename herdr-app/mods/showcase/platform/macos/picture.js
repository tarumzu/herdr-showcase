// A photo that was taken upright is often stored lying on its side, with a note to turn it. sips only
// passes the note on, and what shows the picture may not heed it, so pictures are turned here.
//   osascript -l JavaScript picture.js <file>                   "<width> <height> <1 if it is stored turned>"
//   osascript -l JavaScript picture.js <file> <out.png> [edge]  draws it the right way up
ObjC.import("ImageIO");
function run([file, out, edge]) {
  const source = $.CGImageSourceCreateWithURL($.NSURL.fileURLWithPath(file), $());
  const facts = ObjC.deepUnwrap(ObjC.castRefToObject($.CGImageSourceCopyPropertiesAtIndex(source, 0, $()))) ?? {};
  const w = facts.PixelWidth ?? 0, h = facts.PixelHeight ?? 0, note = facts.Orientation ?? 1;
  if (!out) return note > 4 ? `${h} ${w} 1` : `${w} ${h} ${note > 1 ? 1 : 0}`;
  const picture = $.CGImageSourceCreateThumbnailAtIndex(source, 0, $({
    kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
    kCGImageSourceThumbnailMaxPixelSize: Number(edge) || Math.max(w, h),
  }));
  const to = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(out), $("public.png"), 1, $());
  $.CGImageDestinationAddImage(to, picture, $());
  if (!$.CGImageDestinationFinalize(to)) throw new Error("can't draw this");
}
