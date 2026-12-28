#!/usr/bin/env bash
# send.sh <terminal> <text...>
# hc send, then make sure the turn actually started. Codex in particular often keeps the pasted
# text in its input box (send returns "started":false); one Enter submits it.
# Enter also approves a permission or trust dialog, so it is pressed only when the status is idle or
# done AND the input box holds the sent text. Anything else exits 1 without pressing a key.
set -euo pipefail
[ $# -ge 2 ] || { echo "usage: send.sh <terminal> <text...>" >&2; exit 2; }
t=$1; shift; text="$*"

# The agent's reported status word; empty when there is none.
status() { hc get "$t" --json | grep -o '"status":{[^}]*}' | tail -1 | grep -o '"state":"[a-z_]*"' | cut -d'"' -f4 || true; }
# Without white space (and the no-break space Claude draws), since a narrow pane wraps anywhere.
squash() { LC_ALL=C sed 's/\xc2\xa0//g' | tr -d '[:space:]'; }

# Whether the screen on stdin has the sent text in its input box: what follows the last prompt mark,
# up to a blank line or the box's border, is all (or, when the box scrolls, a piece) of the text, or
# the agent's placeholder for a long paste. A dialog marks its selected option the same way, so its
# options land here and don't match; one without a mark is caught by the words below the box.
holds_text() {
  local screen box below sent name tag
  screen=$(cat); sent=$(printf '%s' "$text" | squash)
  box=$(printf '%s\n' "$screen" | awk '/^[[:space:]]*(›|❯)/ { b=""; on=1; sub(/^[[:space:]]*(›|❯)/, "") } on && /^[[:space:]]*(─|$)/ { on=0 } on { sub(/[[:space:]](↑|↓)[[:space:]]*$/, ""); b = b $0 } END { print b }' | squash)
  below=$(printf '%s\n' "$screen" | awk '/^[[:space:]]*(›|❯)/ { b=""; on=1; next } on == 1 && /^[[:space:]]*(─|$)/ { on=2 } on == 2 { b = b $0 } END { print b }' | squash)
  if printf '%s' "$below" | grep -qiE 'y/n|pressenter|enterto(confirm|select|continue)|esctocancel|doyou(want|trust)|[0-9]\.(yes|no)'; then return 1; fi
  # From an agent, hc types the text inside <hc from="t7 name" ...>text</hc>. A long one scrolls
  # the box (Codex draws an arrow at the edge, dropped above) and can cut that tag: what is left of
  # it is dropped only when it is the end of this sender's own tag, which no menu option is.
  case "$box" in
    '<hcfrom='*'>'*) box=${box#*>} ;;
    *'>'*)
      name=$(hc ls --json | grep -o "{\"address\":\"${HC_TERMINAL_ID:-none}\"[^}]*}" | grep -o '"name":"[^"]*"' | cut -d'"' -f4 || true)
      for tag in "<hcfrom=\"${HC_TERMINAL_ID:-none}$name\">" "<hcfrom=\"${HC_TERMINAL_ID:-none}$name\"reach=\"hcsend${HC_TERMINAL_ID:-none}whendoneorstuck\">"; do
        [[ "$tag" == *"${box%%>*}>" ]] && { box=${box#*>}; break; }
      done ;;
  esac
  box=${box%'</hc>'}
  [ -n "$box" ] || return 1
  [ "$box" = "$sent" ] && return 0
  [ "${#box}" -ge 8 ] && [[ "$sent" == *"$box"* ]] && return 0
  [[ "$box" =~ ^\[Pasted(Content[0-9]+chars|text#[0-9]+(\+[0-9]+lines)?)\](#[0-9]+)?$ ]]
}

refuse() { echo "[$t] $1; no key pressed. Read the pane; a permission or trust dialog is the person's to answer" >&2; exit 1; }

r=$(hc send --json "$t" "$text"); echo "$r"
case "$r" in *'"started":true'*) exit 0 ;; esac
sleep 3
state=$(status)
case "$state" in
  working) echo "[$t] started late: $state"; exit 0 ;;
  idle|done) ;;
  *) refuse "not started, status '${state:-unknown}'" ;;
esac
screen=$(hc read "$t" --lines 0)
echo "[$t] not started ($state); screen tail:"; printf '%s\n' "$screen" | grep -v '^[[:space:]]*$' | tail -4 || true
printf '%s\n' "$screen" | holds_text || refuse "the sent text is not in the input box"
state=$(status) # again: the agent may have moved on while the screen was read
case "$state" in
  working) echo "[$t] started late: $state"; exit 0 ;;
  idle|done) hc keys "$t" enter ;;
  *) refuse "status became '${state:-unknown}'" ;;
esac
sleep 3
state=$(status)
echo "[$t] after Enter: $state"
case "$state" in working) exit 0 ;; *) echo "[$t] still not working; read the pane before doing anything else" >&2; exit 1 ;; esac
