#!/bin/sh
# Plays one sound file from a given second, then ends. Also ends once the marker file exists: its
# view has closed. The volume file says how loud, 0 to 1, and may change while it plays.
#   sh player.sh <file> <from-seconds> [marker] [volume file]
file=$1 from=${2:-0} marker=$3 volume=$4 loud=1
closed() { [ -n "$marker" ] && [ -e "$marker" ]; }
ticks() { up=0; { read -r up _ </proc/uptime; } 2>/dev/null; echo "$up"; }
wanted() {
  level=
  if [ -n "$volume" ]; then { read -r level _ <"$volume"; } 2>/dev/null; fi
  case "$level" in 0 | 1 | [01].[0-9]*) echo "$level" ;; *) echo "$loud" ;; esac # it may be half written
}
start() { ffplay -nodisp -autoexit -loglevel quiet -af "volume=$loud" -ss "$1" "file:$file" </dev/null >/dev/null 2>&1 & }
# Again and again, as a program that is just starting may miss the first one.
end() { while kill $! 2>/dev/null; do sleep 0.05; done; }

closed && exit
# Set before it starts, or a stop in between leaves it playing.
trap 'end; exit' TERM INT HUP
loud=$(wanted) want=$loud since=$(ticks)
start "$from"
while kill -0 $! 2>/dev/null; do
  closed && kill $!
  # ffplay can't be told while it plays, so it starts again where it would be by now. Not before the
  # volume has stayed the same for a moment: a slider gives many on its way.
  before=$want want=$(wanted)
  if [ "$want" != "$loud" ] && [ "$want" = "$before" ]; then
    loud=$want
    end
    start "$(awk "BEGIN { print $from + $(ticks) - $since }")"
  fi
  sleep 0.2
done
wait $!
