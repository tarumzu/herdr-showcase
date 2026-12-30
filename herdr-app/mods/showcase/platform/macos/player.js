// Plays one sound file from a given second, then exits. afplay can't start partway.
// Also exits once the marker file exists: its view has closed. The volume file says how loud, 0 to 1,
// and may change while it plays.
// osascript -l JavaScript player.js <file> <from-seconds> [marker] [volume file]
ObjC.import("AVFoundation");
function run(argv) {
  const player = $.AVAudioPlayer.alloc.initWithContentsOfURLError($.NSURL.fileURLWithPath(argv[0]), Ref());
  if (player.isNil()) throw new Error("cannot play this file");
  const loud = () => {
    const text = argv[3] ? $.NSString.stringWithContentsOfFileEncodingError(argv[3], $.NSUTF8StringEncoding, Ref()) : $();
    return text.isNil() ? NaN : parseFloat(text.js);
  };
  const adjust = () => { const to = loud(); if (to >= 0 && to <= 1 && to !== now) { now = to; player.volume = to; } };
  let now = 1;
  adjust();
  player.currentTime = Number(argv[1] ?? 0);
  const closed = () => Boolean(argv[2]) && $.NSFileManager.defaultManager.fileExistsAtPath(argv[2]);
  if (closed()) return;
  if (!player.play) throw new Error("macOS can't play this format");
  while (player.playing && !closed()) {
    adjust();
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
  }
}
