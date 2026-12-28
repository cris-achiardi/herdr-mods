#!/usr/bin/env bash
# bash herdr-orchestration/tests/send.test.sh [path/to/send.sh]
# Runs send.sh against a stand-in `hc`: no terminal, agent or key press is real.
# "refuses" cases must press nothing and exit non-zero; "submits" cases must press Enter once.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
send=${1:-$here/../skill/scripts/send.sh}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"; export T="$tmp" PATH="$tmp/bin:$PATH"
printf '#!/usr/bin/env bash\n' > "$tmp/bin/sleep"
cat > "$tmp/bin/hc" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  send) echo "{\"started\":$(cat "$T/started")}" ;;
  get)  # working once Enter was pressed; else one status per line, the last one repeating ("-": reports none)
    [ -s "$T/keys" ] && echo working > "$T/states"
    s=$(head -1 "$T/states"); [ "$(wc -l < "$T/states")" -gt 1 ] && sed -i 1d "$T/states"
    [ "$s" = - ] && echo '{"state":"live","status":null}' || echo "{\"state\":\"live\",\"status\":{\"app\":\"codex\",\"state\":\"$s\"},\"turn\":1}" ;;
  read) cat "$T/screen" ;;
  keys) echo "$*" >> "$T/keys" ;;
esac
STUB
chmod +x "$tmp/bin/"*

pass=0 fail=0
MSG='Ready for review at abc1234, PR #9'
# check <name> <keys pressed> <zero|nonzero> <started> <states> <screen> [text]
check() {
  echo "$4" > "$tmp/started"; tr ' ' '\n' <<< "$5" > "$tmp/states"; printf '%s\n' "$6" > "$tmp/screen"; : > "$tmp/keys"
  bash "$send" rev "${7:-$MSG}" > "$tmp/out" 2>&1; code=$?
  keys=$(wc -l < "$tmp/keys" | tr -d ' '); [ "$code" = 0 ] && got=zero || got=nonzero
  if [ "$keys" = "$2" ] && [ "$got" = "$3" ]; then pass=$((pass + 1)); echo "ok   $1"
  else fail=$((fail + 1)); echo "FAIL $1: keys=$keys (want $2), exit=$code (want $3)"; fi
}

HELD=$'• Done.\n\n› Ready for review at abc1234, PR #9\n\n  GPT-6.1 high · repo'
NARROW=$'• Done.\n\n› Ready\n  for revi\n  ew at\n  abc1234,\n  PR #9\n\n  GPT-6.1-\n  Sol high'
MENU=$'› Ready for review at abc1234, PR #9\n\n  Would you like to run the following command?\n  $ npm test\n\n› 1. Yes, proceed (y)\n  2. No (esc)\n\n  Press enter to confirm or esc to cancel'
TRUST=$'Do you trust the files in this folder?\n\n❯ 1. Yes, I trust this folder\n  2. No, exit\n\nEnter to confirm'
PLAIN=$'› Ready for review at abc1234, PR #9\n\n  Allow npm test? [y/N]'
EMPTY=$'• Done.\n\n› Ask Codex to do anything\n\n  GPT-6.1 high'

echo "# refuses"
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
echo "# submits (positive controls: pass on the old script too)"
check "held text in Codex's box"                   1 zero false "idle" "$HELD"
check "held text, done status"                     1 zero false "done" "$HELD"
check "held text wrapped by a narrow pane"         1 zero false "idle" "$NARROW"
check "held long paste (placeholder)"              1 zero false "idle" $'› [Pasted Content 1320 chars]\n\n  GPT-6.1 high'
check "Claude's box, between borders"              1 zero false "idle" $'────────\n❯\xc2\xa0Ready for review at abc1234, PR #9\n────────\n  auto mode on'
echo "# presses nothing (positive controls)"
check "started at once"                            0 zero true "working" "$EMPTY"
check "started late"                               0 zero false "working" "$EMPTY"
echo "$pass passed, $fail failed"
[ "$fail" = 0 ]
