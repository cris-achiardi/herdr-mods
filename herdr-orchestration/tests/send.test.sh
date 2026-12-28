#!/usr/bin/env bash
# bash herdr-orchestration/tests/send.test.sh [path/to/send.sh]
# Runs send.sh against a stand-in `hc`: no terminal, agent or key press is real.
# "refuses" cases must press nothing and exit non-zero; "submits" cases must press Enter once.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
send=${1:-$here/../skill/scripts/send.sh}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"; export PATH="$tmp/bin:$PATH" HC_TERMINAL_ID=t120
printf '#!/usr/bin/env bash\n' > "$tmp/bin/sleep"
cat > "$tmp/bin/hc" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  send) echo "{\"started\":$(cat "$T/started")}" ;;
  get)  # working once Enter was pressed; else one status per line, the last one repeating ("-": reports none)
    [ -s "$T/keys" ] && echo working > "$T/states"
    s=$(head -1 "$T/states"); [ "$(wc -l < "$T/states")" -gt 1 ] && sed -i 1d "$T/states"
    [ "$s" = - ] && echo '{"state":"live","status":null}' || echo "{\"state\":\"live\",\"status\":{\"app\":\"codex\",\"state\":\"$s\"},\"turn\":1}" ;;
  ls)   echo '{"terminals":[{"address":"t12","name":"other"},{"address":"t120","agent":"claude-code","name":"fix-herdr","state":"live"}]}' ;;
  read) cat "$T/screen" ;;
  keys) echo "$*" >> "$T/keys" ;;
esac
STUB
chmod +x "$tmp/bin/"*

n=100 # cases run side by side, each in its own folder
say() { n=$((n + 1)); echo "# $1" > "$tmp/$n.res"; }
MSG='Ready for review at abc1234, PR #9'
# check <name> <keys pressed> <zero|nonzero> <started> <states> <screen>
check() { n=$((n + 1)); run "$n" "$@" > "$tmp/$n.res" & }
run() {
  export T="$tmp/$1"; shift; mkdir "$T"
  echo "$4" > "$T/started"; tr ' ' '\n' <<< "$5" > "$T/states"; printf '%s\n' "$6" > "$T/screen"; : > "$T/keys"
  bash "$send" rev "$MSG" > "$T/out" 2>&1; code=$?
  keys=$(wc -l < "$T/keys" | tr -d ' '); [ "$code" = 0 ] && got=zero || got=nonzero
  if [ "$keys" = "$2" ] && [ "$got" = "$3" ]; then echo "ok   $1"
  else echo "FAIL $1: keys=$keys (want $2), exit=$code (want $3)"; fi
}

# hc wraps what one agent sends another in an <hc> tag; from a plain shell the text comes bare.
HELD=$'• Done.\n\n› <hc from="t120 fix" reach="hc send t120 when done or stuck">Ready for review at abc1234, PR #9</hc>\n\n  GPT-6.1 high · repo'
BARE=$'• Done.\n\n› Ready for review at abc1234, PR #9\n\n  GPT-6.1 high · repo'
NARROW=$'• Done.\n\n› <hc\n  from="t1\n  20 fix">\n  Ready\n  for revi\n  ew at\n  abc1234,\n  PR #9</\n  hc>\n\n  GPT-6.1-\n  Sol high'
TAIL=$'› view at abc1234, PR #9</hc>\n\n  GPT-6.1 high'
# Seen in a live Codex pane: a long message, the box scrolled into the middle of the tag.
CUT=$'  limit left.\n\n› fix-           ↑\n  herdr">Ready\n  for review at\n  abc1234, PR #9</hc>'
CUTREACH=$'› stuck">Ready for review at abc1234, PR #9</hc>'
CUTEND=$'› >Ready for review at abc1234, PR #9</hc>'
CUTOTHER=$'› er\n  other">Ready for review at abc1234, PR #9</hc>'
LASTMENU=$'  1. Yes\n› 2. No, not "a">Ready for review at abc1234, PR #9'
CUTMENU=$'› 1. Run "a">b\n  2. No, and tell Codex what to do'
OTHER=$'› <hc from="t9 other">Stop and delete the branch</hc>\n\n  GPT-6.1 high'
MENU=$'› Ready for review at abc1234, PR #9\n\n  Would you like to run the following command?\n  $ npm test\n\n› 1. Yes, proceed (y)\n  2. No (esc)\n\n  Press enter to confirm or esc to cancel'
TRUST=$'Do you trust the files in this folder?\n\n❯ 1. Yes, I trust this folder\n  2. No, exit\n\nEnter to confirm'
PLAIN=$'› Ready for review at abc1234, PR #9\n\n  Allow npm test? [y/N]'
EMPTY=$'• Done.\n\n› Ask Codex to do anything\n\n  GPT-6.1 high'

say "refuses"
check "blocked after an unstarted send"            0 nonzero false "blocked" "$MENU"
check "blocked, sent text still in the box"        0 nonzero false "blocked" "$HELD"
check "error status"                               0 nonzero false "error" "$HELD"
check "no status reported"                         0 nonzero false "-" "$HELD"
check "unknown status word"                        0 nonzero false "waiting" "$HELD"
check "idle, a permission menu on screen"          0 nonzero false "idle" "$MENU"
check "done, a folder-trust dialog on screen"      0 nonzero false "done" "$TRUST"
check "idle, a prompt with no selection mark"      0 nonzero false "idle" "$PLAIN"
check "idle, the input box is empty"               0 nonzero false "idle" "$EMPTY"
check "becomes blocked while the screen is read"   0 nonzero false "idle blocked" "$HELD"
check "idle, another agent's text in the box"      0 nonzero false "idle" "$OTHER"
check "idle, a menu with a tag-like quote in it"   0 nonzero false "idle" "$CUTMENU"
check "idle, last menu option ends in the text"   0 nonzero false "idle" "$LASTMENU"
check "idle, another sender's cut tag"            0 nonzero false "idle" "$CUTOTHER"
say "submits (positive controls: pass on the old script too)"
check "held text in Codex's box"                   1 zero false "idle" "$HELD"
check "held text without the hc tag"               1 zero false "idle" "$BARE"
check "held text, box scrolled to its end"         1 zero false "idle" "$TAIL"
check "held text, box scrolled into the hc tag"    1 zero false "idle" "$CUT"
check "held text, tag cut inside its reach part"  1 zero false "idle" "$CUTREACH"
check "held text, tag cut before its last >"      1 zero false "idle" "$CUTEND"
check "held text, done status"                     1 zero false "done" "$HELD"
check "held text wrapped by a narrow pane"         1 zero false "idle" "$NARROW"
check "held long paste (placeholder)"              1 zero false "idle" $'› [Pasted Content 1320 chars]\n\n  GPT-6.1 high'
check "Claude's box, between borders"              1 zero false "idle" $'────────\n❯\xc2\xa0Ready for review at abc1234, PR #9\n────────\n  auto mode on'
say "presses nothing (positive controls)"
check "started at once"                            0 zero true "working" "$EMPTY"
check "started late"                               0 zero false "working" "$EMPTY"
wait
cat "$tmp"/*.res | tee "$tmp/all"
pass=$(grep -c '^ok' "$tmp/all"); fail=$(grep -c '^FAIL' "$tmp/all")
echo "$pass passed, $fail failed"
[ "$fail" = 0 ] && [ "$pass" -gt 0 ]
