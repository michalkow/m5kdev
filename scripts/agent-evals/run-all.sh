#!/bin/sh
# A fresh comparison. Preserve the reference evidence and all incomplete runs.
set -eu
cd "$(dirname "$0")"
out=$(mktemp -d "${TMPDIR:-/tmp}/agent-trials.XXXXXXXX")
printf 'Saving this run under %s\n' "$out"
python3 score.py
python3 -m unittest
for arm in named tools checked; do
  python3 run.py "$arm" --model "${MODEL:-gemma4:12b}" --split all --seeds 102 103 104 > "$out/$arm.jsonl"
done
python3 compare.py "$out/named.jsonl" "$out/tools.jsonl"
python3 compare.py "$out/named.jsonl" "$out/checked.jsonl"
python3 protected.py "$out/checked.jsonl"
