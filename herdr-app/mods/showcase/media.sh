#!/bin/sh
# Helper for the views. What differs between systems is in platform/<system>/tools.sh. A line
# "needs: <name>" among the errors says which program is missing.
#   media.sh root  <dir>                      repo root of dir (or dir), and "deep" or "shallow"
#   media.sh scan  <dir> <deep|shallow> <skip> <types>...  "mtime<TAB>size<TAB>path", newest first;
#                                             each argument is one kind ("png,jpg") with its own limit.
#                                             Then "busy" if something was left out that Git may just be writing
#   media.sh facts <file>...                  the same for these files, without those that are gone
#   media.sh locate <file>                    the same for one file, by the real path of its folder
#   media.sh folder <path>...                 succeeds if one of them is a folder
#   media.sh same  <file> <file>              succeeds if what is in both is the same
#   media.sh thumb <src> <out.png> <edge>     small picture for the list
#   media.sh full  <src> <out-without-ext>    copy to show: "<file name> <width> <height>"
#   media.sh stash <cache> (<src> <key>)...   copies to compare with later, <cache>/<key>.<type>; not of big files
#   media.sh before <cache> <key> <type>      earlier copies of the same picture, oldest first: "mtime<TAB>name".
#                                             A key is "<name>-<mtime>-<size>"
#   media.sh bitmap <src> <out.bmp> <width> <height>  exactly that size, uncompressed
#   media.sh look  <src> <out.png> <edge> [seconds]  a picture of a video or document:
#                                             "<width> <height>", and of a video its seconds and own size.
#                                             Gives up after so many seconds, or 30
#   media.sh page  <src> <out.png> <n>        one page of a PDF: "<width> <height> <page> <pages>"
#   media.sh text  <src>                      "all" or "cut", then the text as UTF-8
#   media.sh wave  <src> <bars> [copy.wav]    duration in seconds, then peaks from 0 to 100;
#                                             also decodes the sound to copy.wav if asked
#   media.sh play  <src> <from-seconds> <marker> [volume file]  starts playing, prints the pid
#   media.sh stop  <pid> [marker]             stops a player started by "play"; creating the marker
#                                             stops every player that was given it, even a later one
#   media.sh setting <file> [text]            writes the text to the file if there is one, and prints what is in it.
#                                             Players look at the volume file all the time: how loud, 0 to 1,
#                                             then what the view notes
#   media.sh open|reveal <file>               in the default app, or in the file manager
#   media.sh copy  <text>                     to the clipboard
#   media.sh language                         "ja" or "en"
#   media.sh hush                            stops every player
#   media.sh inbox <file> <pane>              notes the pane in <file>.pane; the file's mtime, then its lines
#   media.sh sweep <dir>...                   makes the folders, deletes files in them older than two days
here=$(cd "$(dirname "$0")" && pwd)
LIMIT=30
MOST_MADE=10 # of each kind, from the worktrees of a project
MAX_EDGE=4096
MAX_TEXT=65536
MAX_STASH=10000000
MOST_COPIES=12
tmp=

# shellcheck source=herdr-app/mods/showcase/platform/macos/tools.sh
case "$(uname -s)" in Darwin) . "$here/platform/macos/tools.sh" ;; *) . "$here/platform/linux/tools.sh" ;; esac

lower_ext() { printf '%s' "${1##*.}" | tr '[:upper:]' '[:lower:]'; }
# A picture takes its place only when it is finished: what is there is never drawn again.
part() { part=${1%.png}.$$.png; }
place() { if [ -s "$part" ]; then mv "$part" "$1"; else rm -f "$part"; return 1; fi; }
# One that is damaged or half written keeps Quick Look and LibreOffice busy for nothing.
real_document() {
  start=$(LC_ALL=C od -An -tx1 -N4 "$1" 2>/dev/null | tr -d ' ')
  case "$(lower_ext "$1")" in
  docx | xlsx | pptx) [ "$start" = 504b0304 ] ;;
  rtf) [ "$start" = 7b5c7274 ] ;;
  esac
}
# When a file was changed and how long it is, as its key ends: 1700000000-1234.
stamp() { printf '%s\0' "$1" | facts | awk -F'\t' '{ print $1 "-" $2 }'; }
# A copy that can be replaced, also if the file itself is read-only. There is none if the file is written meanwhile: it
# has to be <stamp> still, if there is one, or a mix of the old and the new would stay as a version.
keep() { if clone "$1" "$2.$$" && { [ -z "$3" ] || [ "$(stamp "$1")" = "$3" ]; } && chmod u+w "$2.$$" && touch "$2.$$"; then mv -f "$2.$$" "$2"; else rm -f "$2.$$"; return 1; fi; }
# A picture as it can be shown, made of a file that has to be $now still, if that is set: <file> <name>. Says what it is called, and how large the file's is.
full() (
  mkdir -p "$(dirname "$2")"
  ext=$(lower_ext "$1")
  case "$ext" in png | jpg | jpeg | gif | webp | bmp | svg) native=1 ;; *) native=0 ;; esac
  # A copy that was made for this name stays as it is: the file may have changed since, and gets another name then.
  # Only if it was written twice in one second, and as long, the name is the same.
  to=$2 src=$1
  if [ "$native" = 1 ] && [ -s "$to.$ext" ]; then
    src=$to.$ext
    case "$to" in *-"$now") cmp -s "$1" "$src" || keep "$1" "$src" "$now" ;; esac
    touch "$src"
  else # it may have changed since it was listed
    case "${to##*/}" in *[!0-9a-z-]*) ;; *-[0-9]*-[0-9]*) to=${to%-*-*}-$now ;; esac
  fi
  copy=$to.$ext
  if [ "$ext" = svg ]; then
    if [ "$src" = "$1" ]; then keep "$1" "$copy" "$now" || exit 1; fi
    echo "$(basename "$copy") 0 0"
    exit
  fi
  size=$(picture_size "$src") || exit
  read -r w h turned <<EOF
$size
EOF
  if [ "$w" -eq 0 ] || [ "$h" -eq 0 ]; then echo "not a readable image" >&2; exit 1; fi
  big=0
  if [ "$w" -gt "$MAX_EDGE" ] || [ "$h" -gt "$MAX_EDGE" ]; then big=1; fi
  if [ "$native" = 1 ] && [ "$big" = 0 ] && [ "${turned:-0}" = 0 ]; then
    out=$copy
    if [ "$src" = "$1" ]; then keep "$1" "$out" "$now" || exit 1; fi
  else
    out=$to.png
    if [ "$ext" = png ]; then out=$to.s.png; fi # beside a copy as it is
    if [ "$big" = 1 ]; then edge=$MAX_EDGE; else edge=; fi
    part "$out"
    picture "$src" "$part" $edge || rm -f "$part"
    if [ "$src" = "$1" ] && [ -n "$now" ] && [ "$(stamp "$1")" != "$now" ]; then rm -f "$part"; fi
    place "$out" || exit 1
  fi
  echo "$(basename "$out") $w $h"
)
# The copies of one picture, whatever their times are: <cache> <key> <type>.
# shellcheck disable=SC2010
copies() { LC_ALL=C ls "$1" | LC_ALL=C grep -E "^${2%%-*}-[0-9]+-[0-9]+\\.$3\$" | sort -t- -k2,2n; }
# Says of each, oldest first, whether it is a version of its own: "real x-1-2.png". Those that were only half written or
# only saved again are "same". The last is always real.
judge() {
  while [ $# -gt 1 ]; do
    copy=$1
    shift
    this=${copy#*-} next=${1#*-}
    if [ $((${next%%-*} - ${this%%-*})) -ge 2 ] && ! cmp -s "$copy" "$1"; then echo "real $copy"; else echo "same $copy"; fi
  done
  if [ $# = 1 ]; then echo "real $1"; fi
}
# Those of <key> <type> that are versions of their own, without the file as it is now. That one may have no copy yet.
earlier() (
  now=${1#*-}
  # The names hold nothing that a shell would split.
  # shellcheck disable=SC2046
  set -- "$1.$2" $(copies . "$1" "$2" | awk -F- -v now="${now%%-*}" '$2 <= now')
  new=$1
  shift
  [ "$*" != "$new" ] || exit 0
  judge "$@" | awk -F'[ -]' -v new="$new" -v now="${now%%-*}" '$1 == "real" && substr($0, 6) != new && now - $3 >= 2 { print $3 "\t" substr($0, 6) }' | tail -n 10
)
# Leaves so many copies of the picture that a new one, <cache> <key> <type>, belongs to. First those go that aren't versions.
thin() (
  cd "$1" || exit
  # shellcheck disable=SC2046
  set -- "$2.$3" $(copies . "$2" "$3")
  new=$1
  shift
  [ $# -gt "$MOST_COPIES" ] || exit 0
  { judge "$@" | sed -n 's/^same //p'; printf '%s\n' "$@"; } | grep -vxF "$new" | awk '!seen[$0]++' | head -n $(($# - MOST_COPIES)) |
    while read -r old; do rm -f "$old" "${old%.*}.thumb.png" "${old%.*}.s.png"; done # not what is shown of an earlier one
)
png_size() { LC_ALL=C od -An -tu1 -j16 -N8 "$1" | awk 'NF { print ($1 * 256 + $2) * 65536 + $3 * 256 + $4, ($5 * 256 + $6) * 65536 + $7 * 256 + $8 }'; }
# The path in a file of Git's, which may start from the folder $2, in $to.
lead() {
  to=
  IFS= read -r to 2>/dev/null <"$1"
  to=${to#gitdir: }
  case "$to" in /*) ;; *) to=$2/$to ;; esac
}
# Git's folder for the project $1, in $own, and the one that all its worktrees share, in $shared. In a worktree, .git is a
# file that leads there.
git_of() {
  own=$1/.git
  [ ! -f "$own" ] || { lead "$own" "$1"; own=$to; }
  shared=$own
  [ ! -f "$own/commondir" ] || { lead "$own/commondir" "$own"; shared=$to; }
}
# Whether a Git folder belongs to no files of its own: it is there for worktrees only.
bare() { [ ! -f "$1/index" ] || grep -qsE '^[[:space:]]*bare *= *true' "$1/config" "$1/config.worktree"; }
# A Mac takes a path in other upper and lower case as well, so this isn't a matter of text.
# shellcheck disable=SC3013 # every sh here knows -ef
same_folder() { [ "$1" -ef "$2" ]; }
# Whether the folder $1 is in $2. Then $rest is the way from there.
within() {
  real=$(cd "$1" 2>/dev/null && pwd -P)
  up=$real
  while [ -n "$up" ]; do
    if same_folder "$up" "$2"; then rest=${real#"$up"}; return 0; fi
    up=${up%/*}
  done
  return 1
}
# Asks Git about the folder $tree. This runs nothing that the project's settings name, and fetches nothing.
ask() { GIT_ALLOW_PROTOCOL=none git -C "$tree" --icase-pathspecs -c core.fsmonitor=false -c log.showSignature=false -c log.showRoot=true "$@" 2>/dev/null; }
# What is added there and not in the commit $1. Before the first commit, that is all.
added() { ask diff-index --cached --name-only -z "$1" || ask ls-files -z; }
# Of the .git files in a list, those in other worktrees of the project $1, or of one in it: until when all that is there counts
# as checked out, since when Git is writing there, the folder of the project, and the worktree. If Git can be asked, it isn't
# until some time: then come its files of these <types>..., with the time and size that each had when Git wrote or added it,
# and after a "+" those that were added there.
worktrees() {
  git_of "$1"
  top=$1 project=$shared tab=$(printf '\t') git=
  shift
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
  LC_ALL=C grep '/\.git$' | while IFS=$tab read -r at _ file; do
    tree=${file%/.git} until=$((at + 10)) busy='' from=
    [ "$tree" != "$top" ] || continue
    git_of "$tree"
    case "${own%/*}" in */worktrees) [ ! -d "$own" ] || [ -f "$own/commondir" ] || continue ;; *) continue ;; esac # a submodule has one too
    if same_folder "$shared" "$project"; then from=$top; elif within "$shared" "$top" && ! bare "$shared"; then from=$top${rest%/*}; fi
    case "${file#"$top"}" in
    */.worktrees/* | */.*/worktrees/*) from=${from:-$top} ;; # where tools hide them. Git's folder may have another path here, as in a container.
    *) [ -n "$from" ] || continue ;;
    esac
    if [ -z "$tmp" ]; then
      tmp=$(mktemp -d) || exit
      trap 'rm -rf "$tmp"' EXIT
      echo + >"$tmp/plus"
      ! has_git || git=1
    fi
    # There is a lock while Git writes. One that is older than ten minutes was left behind.
    if [ -f "$own/index.lock" ]; then
      busy=$(changed "$own/index.lock" 2>/dev/null)
      [ $(($(date +%s) - ${busy:-0})) -lt 600 ] || busy=
    fi
    # Without a log it doesn't know what was committed there.
    if [ -n "$git" ] && { [ -s "$own/logs/HEAD" ] || [ -d "$own/reftable" ]; }; then
      ask ls-files -z --debug -- "$@" >"$tmp/has" &
      has=$!
      ask log -g -E --grep-reflog='^commit( \((initial|amend|merge)\))?:' --format= --name-only --no-renames -z -c HEAD >"$tmp/committed" &
      # While a merge or pick isn't done, what it brought in is added, too, and the same as in the other commit.
      other=
      for name in MERGE_HEAD CHERRY_PICK_HEAD; do [ ! -f "$own/$name" ] || other=$name; done
      if [ -z "$other" ]; then added HEAD; else
        for commit in HEAD "$other"; do added "$commit" | tr '\0' '\n' | LC_ALL=C sort -u; done | LC_ALL=C sort | LC_ALL=C uniq -d
      fi >"$tmp/added" &
      ! wait "$has" || until=0
      wait
    fi
    printf '\t%s\t%s\t%s\t%s\n' "$until" "$busy" "$from" "$tree"
    [ "$until" != 0 ] || cat "$tmp/has" "$tmp/plus" "$tmp/committed" "$tmp/added"
  done | tr '\0' '\n'
}

case "$1" in
root)
  dir=$(cd "$2" 2>/dev/null && pwd -P) || exit 1
  # Not with git: on a Mac without Apple's developer tools it asks to install them.
  top=$dir
  while [ -n "$top" ] && [ ! -e "$top/.git" ]; do top=${top%/*}; done
  dir=${top:-$dir}
  home=$(cd "$HOME" && pwd -P)
  mode=deep
  # Never walk a whole home folder or disk.
  case "$home/" in "$dir"/*) mode=shallow ;; esac
  too_big "$dir" && mode=shallow
  printf '%s\n%s\n' "$dir" "$mode"
  ;;
scan)
  dir=$2 skip=$4 depth=10
  ls "$dir" >/dev/null || exit 1 # macOS may not let Herdr in: ls says why
  [ "$3" = shallow ] && depth=1
  shift 4
  kinds=$*
  set --
  for ext in $(echo "$kinds" | tr ',' ' '); do set -- "$@" -o -iname "*.$ext"; done
  # Eight folders deep, or ten where worktrees are kept: there a project only begins after two or three.
  at=$(printf '%s\n' "$dir" | sed 's/[][*?\\]/\\&/g')
  found=$(find "$dir" -mindepth 1 -maxdepth "$depth" \
    -type d \( -name node_modules -o -name .git -o -name .venv -o -name venv -o -name site-packages -o -name __MACOSX \
      -o -name Pods -o -name DerivedData -o -name .gradle -o -name .next -o -name .cache \
      -o -path '*/build/intermediates' -o -path "$skip" \
      -o -path "$at/*/*/*/*/*/*/*/*" ! -path "$at/*worktrees/*" \) -prune -o \
    -type f -size +0 ! -name '._*' ! -name '~$*' \( -name .git "$@" \) -print0 2>/dev/null | facts | sort -rn)
  # Worktrees are whole copies of the project: of them only what was made there is listed. Not in a folder that is there
  # to hold them.
  git_of "$dir"
  holds=
  [ -d "$own" ] && [ "$own" = "$shared" ] && bare "$own" && holds=1
  set --
  for ext in $(echo "$kinds" | tr ',' ' '); do set -- "$@" "*.$ext"; done
  { [ -n "$holds" ] || printf '%s\n' "$found" | worktrees "$dir" "$@"; printf '\t\n%s\n' "$found"; } |
    DIR=$dir MEDIA=$here/media.sh LC_ALL=C awk -v kinds="$kinds" -v limit="$LIMIT" -v more="$MOST_MADE" -v holds="$holds" '
      function quoted(path,  part, n, i, all) { n = split(path, part, "\047"); all = part[1]; for (i = 2; i <= n; i++) all = all "\047\\\047\047" part[i]; return "\047" all "\047" }
      # Whether file i is the same as this one, if any, which is as long. Where five were, a build wrote all of them again:
      # then it looks at no more of that kind. Nor does it read big ones.
      function same(as, i) { return as != "" && (size[i] > 100000000 || alike[is[i]] >= 5 || !system("sh " quoted(ENVIRON["MEDIA"]) " same " quoted(as) " " quoted(file[i])) && ++alike[is[i]]) }
      BEGIN { FS = "\t"; n = split(kinds, list, " "); for (k = 1; k <= n; k++) { m = split(list[k], types, ","); for (i = 1; i <= m; i++) kind[types[i]] = k } }
      # First the worktrees, and what Git has in each. What it has, as it has it, was not made there, unless it was added there.
      !listed {
        if ($0 == "\t") listed = 1
        else if (/^\t/) { until[++trees] = $2; busy[trees] = $3; from[trees] = $4; tree[trees] = substr($0, length($2 $3 $4) + 5) "/"; added = 0 }
        else if ($0 == "+") added = 1
        else if (added) delete has[trees, "/" $0]
        else if (/^  mtime: /) { split($0, part, /[ :]+/); time = part[3] }
        else if (/^  size: /) { split($0, part, /[ :\t]+/); has[trees, name] = time "\t" part[3] }
        else if (!/^  /) name = "/" $0
        next
      }
      {
        path = substr($0, length($1) + length($2) + 3)
        type = tolower(path); sub(/.*\./, "", type)
        if (!(type in kind)) next
        at = 0 # the innermost that it is in
        for (i = 1; i <= trees; i++) if (index(path, tree[i]) == 1 && (!at || length(tree[i]) > length(tree[at]))) at = i
        home = at ? substr(tree[at], 1, length(tree[at]) - 1) : ENVIRON["DIR"]
        place = substr(path, length(home) + 1) # with a slash first
        if (at && ($1 + 0 <= until[at] || has[at, place] == $1 "\t" $2)) next
        if (at && busy[at] != "" && $1 + 0 >= busy[at] + 0) { early = 1; next }
        # Where tools hide them there are also clones, and what is left of a worktree. Git is not asked about those.
        if (!holds && match(place, /\/\.(.*\/)?worktrees\/[^\/]+\//)) to = home substr(place, 1, RSTART - 1) substr(place, RSTART + RLENGTH - 1)
        else if (!at) { to = ""; ours[path] = $2 }
        else to = from[at] place
        line[++count] = $0; file[count] = path; size[count] = $2; is[count] = kind[type]; twin[count] = to
      }
      END {
        for (i = 1; i <= count; i++) {
          k = is[i]
          if (twin[i] == "") { if (seen[k]++ < limit) print line[i]; continue }
          # Made there, unless the project or a newer worktree has the same.
          if (seen[k] >= limit || extra[k] >= more || ours[twin[i]] == size[i] && same(twin[i], i) || same(theirs[twin[i], size[i]], i)) continue
          extra[k]++; print line[i]; theirs[twin[i], size[i]] = file[i]
        }
        if (early) print "busy"
      }'
  exit 0
  ;;
same) on_disk "$2" && on_disk "$3" && cmp -s "$2" "$3" ;;
facts)
  shift
  printf '%s\0' "$@" | facts
  exit 0
  ;;
locate)
  dir=$(cd "$(dirname "$2")" 2>/dev/null && pwd -P) || exit 0
  printf '%s\0' "${dir%/}/$(basename "$2")" | facts
  exit 0
  ;;
folder)
  shift
  for path; do [ ! -d "$path" ] || exit 0; done
  exit 1
  ;;
thumb)
  mkdir -p "$(dirname "$3")"
  if [ -s "$3" ]; then touch "$3"; exit 0; fi
  on_disk "$2" || exit 1
  part "$3"
  picture "$2" "$part" "$4" || rm -f "$part"
  place "$3"
  ;;
bitmap)
  mkdir -p "$(dirname "$3")"
  bitmap "$2" "$3" "$4" "$5"
  ;;
full)
  # An agent may be writing it right now: then it is tried again. If that goes on, it is shown as it happens to be, but
  # not under a name that counts as a version. One that is empty is only begun, however long it stays so.
  for wait in 0.1 0.3 1 0 ''; do
    if [ -n "$wait" ]; then now=$(stamp "$2") name=$3; else now='' name=$3.now; fi
    if said=$(full "$2" "$name"); then echo "$said"; exit 0; else code=$?; fi
    [ -n "$wait" ] || break
    case "$now" in *-0) ;; *) [ "$(stamp "$2")" != "$now" ] || break ;; esac
    sleep "$wait"
  done
  exit "$code"
  ;;
stash)
  to=$2
  shift 2
  mkdir -p "$to"
  while [ $# -gt 1 ]; do
    type=$(lower_ext "$1")
    copy=$to/$2.$type
    if [ ! -s "$copy" ] && [ -r "$1" ] && on_disk "$1" && [ "$(wc -c <"$1")" -le "$MAX_STASH" ] && keep "$1" "$copy" "${2#*-}"; then
      thin "$to" "$2" "$type"
    fi
    shift 2
  done
  exit 0
  ;;
before)
  cd "$2" 2>/dev/null || exit 0
  shift 2
  while [ $# -ge 2 ]; do
    earlier "$1" "$2"
    shift 2
  done
  ;;
look)
  [ "$4" -gt 160 ] || on_disk "$2" || exit 1 # for the list, which shouldn't make iCloud download everything
  mkdir -p "$(dirname "$3")"
  if [ -s "$3" ]; then
    touch "$3"
  else
    tmp=$(mktemp -d) || exit 1
    trap 'rm -rf "$tmp"' EXIT
    part "$3"
    { real_document "$2" && look "$2" "$part" "$4" "${5:-30}"; } || rm -f "$part"
    place "$3" || { echo "can't draw this" >&2; exit 1; }
  fi
  case "$(lower_ext "$2")" in mp4 | mov | m4v | webm) facts=$(video_facts "$2") ;; *) facts= ;; esac
  # The picture is the right way up. A video may be stored on its side, and then its own size is too.
  echo "$(png_size "$3") $facts" | awk '{ if (($1 - $2) * ($4 - $5) < 0) { t = $4; $4 = $5; $5 = t } $1 = $1; print }'
  ;;
page)
  mkdir -p "$(dirname "$3")"
  page "$2" "$3" "$4"
  ;;
text)
  tmp=$(mktemp -d) || exit 1
  trap 'rm -rf "$tmp"' EXIT
  head -c "$MAX_TEXT" "$2" >"$tmp/t" || exit 1
  if [ "$(wc -c <"$2")" -gt "$MAX_TEXT" ]; then state='cut'; else state=all; fi
  # CP932 is Excel's CSV on Japanese systems, and CP1252 on Western ones. As CP932 takes much of what is written in
  # the other too, there have to be kana or two common kanji in a row, or three half-width kana.
  # After a cut the last character may lack some bytes.
  kanji=$(printf '[\210-\227][\100-\176\200-\374]')
  if LC_ALL=C grep -aqE "$(printf '\202[\237-\361]|\203[\100-\226]')|$kanji$kanji|$(printf '[\246-\337]{3}')" "$tmp/t"; then tries='CP932:0 CP932:1 CP1252:0'; else tries='CP1252:0 CP932:0 CP932:1'; fi
  if [ "$state" = all ]; then tries="UTF-8:0 $(echo "$tries" | sed 's/ CP932:1//')"; else tries="UTF-8:0 UTF-8:1 UTF-8:2 UTF-8:3 $tries"; fi
  case "$(head -c 2 "$tmp/t" | LC_ALL=C od -An -tx1 | tr -d ' ')" in
  fffe | feff) tries='UTF-16:0 UTF-16:2' ;;
  *) if [ "$(LC_ALL=C tr -d '\000' <"$tmp/t" | wc -c)" -ne "$(wc -c <"$tmp/t")" ]; then echo "not text" >&2; exit 1; fi ;;
  esac
  from=
  for try in $tries; do
    if head -c $(($(wc -c <"$tmp/t") - ${try#*:})) "$tmp/t" | iconv -f "${try%:*}" -t UTF-8 >"$tmp/u" 2>/dev/null; then from=$try; break; fi
  done
  [ -n "$from" ] || [ ! -s "$tmp/t" ] || { echo "unknown encoding" >&2; exit 1; }
  if [ "$state" != all ]; then # without the line that was cut, unless that is most of the text
    LC_ALL=C sed '$d' "$tmp/u" >"$tmp/v"
    if [ $(($(wc -c <"$tmp/v") * 2)) -gt "$(wc -c <"$tmp/u")" ]; then mv "$tmp/v" "$tmp/u"; fi
  fi
  echo "$state"
  cat "$tmp/u"
  ;;
wave)
  tmp=$(mktemp -d) || exit 1
  trap 'rm -rf "$tmp"' EXIT
  seconds=$(sound_seconds "$2") || seconds=
  # A FLAC that was written into a pipe doesn't say how long it is. The outline has 8000 bytes a second.
  if [ -z "$seconds" ] && sound_outline "$2" "$tmp/w"; then seconds=$(wc -c <"$tmp/w" | awk '$1 { print $1 / 8000 }'); fi
  [ -n "$seconds" ] || { echo "not a readable sound" >&2; exit 1; }
  if [ -s "$4" ]; then
    touch "$4"
  elif [ -n "$4" ]; then
    mkdir -p "$(dirname "$4")"
    if ! sound_copy "$2" "$tmp/copy.wav" || ! mv "$tmp/copy.wav" "$4"; then
      echo "can't decode this sound" >&2
      exit 1
    fi
  fi
  echo "$seconds"
  # 8-bit mono at 8 kHz is plenty for an outline.
  if [ -s "$tmp/w" ] || sound_outline "$2" "$tmp/w"; then
    LC_ALL=C od -An -v -tu1 "$tmp/w" | LC_ALL=C awk -v B="$3" -v N="$(wc -c <"$tmp/w")" '
      { for (i = 1; i <= NF; i++) { v = $i - 128; if (v < 0) v = -v; b = int(k++ * B / N); if (v > p[b]) p[b] = v } }
      END { for (b = 0; b < B; b++) if (p[b] > top) top = p[b]
            for (b = 0; b < B; b++) printf "%d ", top ? p[b] * 100 / top : 0 }'
  fi
  ;;
play)
  can_play
  player "$2" "${3:-0}" "$4" "$5" </dev/null >/dev/null 2>&1 &
  echo $!
  ;;
stop)
  if [ -n "$3" ]; then mkdir -p "$(dirname "$3")"; : >"$3"; fi
  # Only ever kill our own player, even if the pid was reused.
  case "$(ps -o command= -p "$2" 2>/dev/null)" in *"$PLAYER"*) kill "$2" ;; esac
  exit 0
  ;;
setting)
  if [ -n "$3" ]; then mkdir -p "$(dirname "$2")" && printf '%s\n' "$3" >"$2" || exit 1; fi
  cat "$2" 2>/dev/null
  exit 0
  ;;
hush)
  pkill -f "$PLAYER"
  exit 0
  ;;
open) open_file "$2" ;;
reveal) reveal_file "$2" ;;
copy) copy_text "$2" ;;
language) language ;;
inbox)
  if [ -n "$3" ] && [ "$3" != "$(cat "$2.pane" 2>/dev/null)" ]; then printf %s "$3" >"$2.pane"; fi
  [ -e "$2" ] || exit 0
  changed "$2"
  cat "$2"
  ;;
sweep)
  shift
  mkdir -p "$@" && find "$@" -type f -mmin +2880 -delete 2>/dev/null # -mtime +2 would be three days
  exit 0
  ;;
*) echo "usage: media.sh root|scan|facts|locate|folder|thumb|stash|before|bitmap|full|look|page|text|wave|play|stop|setting|hush|open|reveal|copy|language|inbox|sweep" >&2; exit 2 ;;
esac
