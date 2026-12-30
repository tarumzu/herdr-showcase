// Plays one sound file from a given second, then exits. afplay can't start partway.
// Also exits once the marker file exists: its view has closed.
// osascript -l JavaScript player.js <file> <from-seconds> [marker] [volume]
ObjC.import("AVFoundation");
function run(argv) {
  const player = $.AVAudioPlayer.alloc.initWithContentsOfURLError($.NSURL.fileURLWithPath(argv[0]), Ref());
  if (player.isNil()) throw new Error("cannot play this file");
  player.volume = Number(argv[3] ?? 1);
  player.currentTime = Number(argv[1] ?? 0);
  const closed = () => Boolean(argv[2]) && $.NSFileManager.defaultManager.fileExistsAtPath(argv[2]);
  if (closed()) return;
  if (!player.play) throw new Error("macOS can't play this format");
  while (player.playing && !closed()) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05));
}
