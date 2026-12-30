#!/bin/sh
# Plays one sound file from a given second, then ends. Also ends once the marker file exists: its
# view has closed.
#   sh player.sh <file> <from-seconds> [marker] [volume, 0 to 1]
closed() { [ -n "$marker" ] && [ -e "$marker" ]; }
marker=$3
closed && exit
# Set before it starts, or a stop in between leaves it playing. Again and again, as a program that is
# just starting may miss the first one.
trap 'while kill $! 2>/dev/null; do sleep 0.05; done; exit' TERM INT HUP
ffplay -nodisp -autoexit -loglevel quiet -volume "$(awk "BEGIN { print int(100 * ${4:-1}) }")" -ss "${2:-0}" "file:$1" </dev/null >/dev/null 2>&1 &
while kill -0 $! 2>/dev/null; do
  closed && kill $!
  sleep 0.1
done
wait $!
