#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lints that a pull request comment reruns scripts/check-pr-screenshots.sh and reports on the head, and that the script reads this repository's images through the API (docs/dev/02-workflow.md §2.7).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

workflow=.github/workflows/screenshots-comment.yml
failed=0
expect() {
  local name=$1 pattern=$2
  grep -qE -- "$pattern" "$workflow" 2>/dev/null || { echo "FAIL $name: $workflow lacks /$pattern/"; failed=1; }
}

expect comment-trigger '^  issue_comment:( #.*)?$'
expect created-and-edited '^    types: \[created, edited\]$'
expect pull-requests-only 'if: github\.event\.issue\.pull_request'
expect same-script 'scripts/check-pr-screenshots\.sh$'
expect head-check-run 'repos/\$GITHUB_REPOSITORY/check-runs'
expect head-sha 'head_sha=\$head_sha'
# The check run must carry the job's name, so it replaces the red result of the pull request run.
name=$(grep -A1 '^  screenshots:$' .github/workflows/pull-request-message.yml | sed -n 's/^    name: //p')
[ -n "$name" ] || { echo "FAIL job-name: no screenshots job in pull-request-message.yml"; failed=1; }
expect same-check-name "name=$name"

# Fake gh and curl: the API holds ok.png, ok.svg, stub.webp (a header without a picture), photo.jxl and note.png (text), folds odd paths to ok.png and resolves the tag object 7d786e98 to its commit; the image host refuses every request.
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
cat >"$work/gh" <<'SH'
#!/usr/bin/env bash
case "$*" in
  *git/commits/bb49ede5*) echo bb49ede5c38d6107a6b1900c784332b940a5c111 ;;
  *contents/shots/ok.png\?ref=bb49ede5* | *contents/shots/ok.png\?ref=7d786e98*) echo a1 ;;
  *contents/cut-off.png\?ref=bb49ede5*) echo e5 ;;
  *contents/corrupt.png\?ref=bb49ede5*) echo f6 ;;
  *contents/note.png\?ref=bb49ede5*) echo b2 ;;
  *contents/ok.svg\?ref=bb49ede5* | *contents/shots/icon.svg.in\?ref=bb49ede5*) echo c3 ;;
  *contents/shots/ok.gif\?ref=bb49ede5*) echo a1 ;;
  *contents/stub.webp\?ref=bb49ede5*) echo a7 ;;
  *contents/photo.jxl\?ref=bb49ede5*) echo d4 ;;
  *contents/odd/*) echo a1 ;;
  *git/blobs/a1*) echo iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC ;;
  *git/blobs/a7*) echo UklGRgYAAABXRUJQVlA= ;;
  *git/blobs/c3*) echo PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4K ;;
  *git/blobs/d4*) echo AAAADEpYTCANCocKAAAAFGZ0eXBqeGwgAAAAAGp4bCA= ;;
  *git/blobs/e5*) echo iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC; exit 1 ;;
  *git/blobs/f6*) echo 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC!' ;;
  *git/blobs/b2*) echo bm8gcGljdHVyZQo= ;;
  *) echo 'gh: Not Found (HTTP 404)' >&2; exit 1 ;;
esac
SH
cat >"$work/curl" <<'SH'
#!/usr/bin/env bash
# Answers with the next line of CURL_ANSWERS (the last one stays) as "exit code|output", and counts the asks.
[ -n "${CURL_ANSWERS-}" ] || { printf '404 text/plain'; exit 0; }
echo ask >>"$CURL_ANSWERS.asks"
line=$(sed -n "$(wc -l <"$CURL_ANSWERS.asks")p" "$CURL_ANSWERS")
[ -n "$line" ] || line=$(tail -n 1 "$CURL_ANSWERS")
printf '%s' "${line#*|}"
exit "${line%%|*}"
SH
cat >"$work/wait" <<'SH'
#!/usr/bin/env bash
echo "$1" >>"$CURL_ANSWERS.waits"
SH
chmod +x "$work/gh" "$work/curl" "$work/wait"
own=https://raw.githubusercontent.com/o/r/bb49ede5c38d6107a6b1900c784332b940a5c111
# Runs the check on one image URL; the exit code and output must be the expected ones.
check() {
  local name=$1 url=$2 code=$3 text=$4 out status=0
  out=$(echo src/a.vue | PATH="$work:$PATH" GITHUB_REPOSITORY=${REPOSITORY:-o/r} SCREENSHOT_COMMENTS='' PULL_REQUEST_BODY="## Screenshots
![shot]($url)" scripts/check-pr-screenshots.sh 2>&1) || status=$?
  [ "$status" = "$code" ] && grep -qF -- "$text" <<<"${out:-<none>}" || { echo "FAIL $name: exit $status, output: $out"; failed=1; }
}
check own-image-through-the-api "$own/shots/ok.png" 0 '<none>'
# The API only confirms an image; for anything else the image host answers.
check own-missing-image "$own/gone.png" 1 "$own/gone.png (404 text/plain)"
check own-file-that-is-no-image "$own/note.png" 1 "$own/note.png (404 text/plain)"
check own-svg-the-host-serves-as-text "$own/shots/icon.svg.in" 1 "$own/shots/icon.svg.in (404 text/plain)"
check own-image-under-another-extension "$own/shots/ok.gif" 1 "$own/shots/ok.gif (404 text/plain)"
# The API confirms only a PNG: the first bytes do not prove that the host serves another type as an image.
check own-svg-asks-the-image-host "$own/ok.svg" 1 "$own/ok.svg (404 text/plain)"
check own-webp-stub-without-a-picture "$own/stub.webp" 1 "$own/stub.webp (404 text/plain)"
check own-image-url-inside-another-address "https://example.com/?$own/shots/ok.png" 1 "https://example.com/?$own/shots/ok.png (404 text/plain)"
check own-image-type-the-host-does-not-serve "$own/photo.jxl" 1 "$own/photo.jxl (404 text/plain)"
# A failed or corrupt answer confirms nothing, also when an image came with it.
check own-image-whose-blob-request-fails "$own/cut-off.png" 1 "$own/cut-off.png (404 text/plain)"
check own-image-with-corrupt-base64 "$own/corrupt.png" 1 "$own/corrupt.png (404 text/plain)"
# The API resolves these refs too, but only a full commit SHA counts; the image host does not know a tag object.
tag=https://raw.githubusercontent.com/o/r/7d786e98e6a75ff5b39f2920434bf3cd75c59afb
check own-image-at-a-tag-object "$tag/shots/ok.png" 1 "$tag/shots/ok.png (404 text/plain)"
check own-image-at-a-short-ref "${own%/*}/bb49ede5/shots/ok.png" 1 '/bb49ede5/shots/ok.png (404 text/plain)'
# The API folds these paths, so the image host answers for them.
check own-path-with-a-dot-segment "$own/odd/./ok.png" 1 "$own/odd/./ok.png (404 text/plain)"
check own-path-with-a-parent-segment "$own/odd/../ok.png" 1 "$own/odd/../ok.png (404 text/plain)"
check own-path-with-an-encoded-dot-segment "$own/odd/%2e/ok.png" 1 "$own/odd/%2e/ok.png (404 text/plain)"
check own-path-with-an-encoded-parent-segment "$own/odd/.%2E/ok.png" 1 "$own/odd/.%2E/ok.png (404 text/plain)"
check own-path-with-an-empty-segment "$own/odd//ok.png" 1 "$own/odd//ok.png (404 text/plain)"
check own-path-with-a-trailing-slash "$own/odd/ok.png/" 1 "$own/odd/ok.png/ (404 text/plain)"
# gh fills these placeholders in, so it would ask for another path or repository.
check own-path-with-a-brace-placeholder "$own/odd/{repo}/ok.png" 1 "$own/odd/{repo}/ok.png (404 text/plain)"
check own-path-with-a-colon-placeholder "$own/odd/:repo/ok.png" 1 "$own/odd/:repo/ok.png (404 text/plain)"
REPOSITORY=:owner/:repo check repository-with-a-placeholder "${own/o\/r/:owner/:repo}/shots/ok.png" 1 '/shots/ok.png (404 text/plain)'
# The same commit and path exist here, so a lookup in this repository would accept it.
check foreign-image-at-an-own-commit "${own/o\/r/x/y}/shots/ok.png" 1 'x/y/bb49ede5c38d6107a6b1900c784332b940a5c111/shots/ok.png (404 text/plain)'
check foreign-image-names-the-answer https://raw.githubusercontent.com/x/y/main/a.png 1 'main/a.png (404 text/plain)'

# $1 name, $2 exit, $3 text in the output, $4 asks, $5 waits, then the answers of the image host in order.
asks() {
  local name=$1 code=$2 text=$3 want_asks=$4 want_waits=$5 got_asks got_waits
  shift 5
  rm -f "$work"/answers*
  printf '%s\n' "$@" >"$work/answers"
  CURL_ANSWERS="$work/answers" SCREENSHOT_WAIT=${WAIT:-$work/wait} check "$name" https://example.org/a.png "$code" "$text"
  got_asks=$(cat "$work/answers.asks" 2>/dev/null | wc -l)
  got_waits=$(cat "$work/answers.waits" 2>/dev/null | wc -l)
  [ "$got_asks $got_waits" = "$want_asks $want_waits" ] || { echo "FAIL $name: $got_asks asks, $got_waits waits"; failed=1; }
  ! grep -qvx 5 "$work/answers.waits" 2>/dev/null || { echo "FAIL $name: a wait is not 5 seconds"; failed=1; }
}
gave_up='the host did not answer, asked 3 time(s):'
asks missing-is-red-at-once 1 'a.png (404 text/html)' 1 0 '0|404 text/html' '0|200 image/png'
asks wrong-type-is-red-at-once 1 'a.png (200 text/html)' 1 0 '0|200 text/html' '0|200 image/png'
asks forbidden-is-red-at-once 1 'a.png (403 text/plain)' 1 0 '0|403 text/plain' '0|200 image/png'
asks busy-host-asked-again 0 '<none>' 2 1 '0|429 text/plain' '0|200 image/png'
asks server-error-asked-again 0 '<none>' 3 2 '0|503 text/html' '0|502 text/html' '0|200 image/png'
asks timeout-asked-again 0 '<none>' 2 1 '28|000 ' '0|200 image/png'
asks then-missing 1 'a.png (404 text/html)' 2 1 '0|500 text/html' '0|404 text/html'
asks host-never-answers 1 "a.png ($gave_up no answer: 000 )" 3 2 '28|000 '
asks host-stays-busy 1 "a.png ($gave_up 429 text/plain)" 3 2 '0|429 text/plain'
asks request-timeout 1 "a.png ($gave_up 408 text/plain)" 3 2 '0|408 text/plain'
# An image type from a transfer that failed proves nothing.
asks cut-off-image 1 "a.png ($gave_up no answer: 200 image/png)" 3 2 '18|200 image/png'
# Once one image used up its asks, the next ones are asked once: a silent host must not outlast the job.
rm -f "$work"/answers*
echo '0|429 text/plain' >"$work/answers"
CURL_ANSWERS="$work/answers" SCREENSHOT_WAIT=$work/wait check later-images-asked-once 'https://example.org/a.png) ![b](https://example.org/b.png' 1 "b.png (the host did not answer, asked 1 time(s): 429 text/plain)"
[ "$(wc -l <"$work/answers.asks")" = 4 ] || { echo "FAIL later-images-asked-once: $(wc -l <"$work/answers.asks") asks"; failed=1; }
# The whole run has one allowance of unanswered asks: images that answer late must not add up past the job limit.
many=https://example.org/0.png
for i in 1 2 3 4 5; do many+=") ![b](https://example.org/$i.png"; done
rm -f "$work"/answers*
printf '%s\n' '28|000 ' '28|000 ' '0|200 image/png' '28|000 ' '28|000 ' '0|200 image/png' '28|000 ' '28|000 ' '0|200 image/png' '28|000 ' '28|000 ' '0|200 image/png' >"$work/answers"
CURL_ANSWERS="$work/answers" SCREENSHOT_WAIT=$work/wait check many-slow-images "$many" 1 '5.png (not asked, the host left 8 asks unanswered)'
got="$(wc -l <"$work/answers.asks") $(wc -l <"$work/answers.waits")"
[ "$got" = "11 7" ] || { echo "FAIL many-slow-images: asks and waits $got"; failed=1; }
WAIT=exit asks wait-that-fails 1 "a.png ($gave_up 429 text/plain)" 3 0 '0|429 text/plain'
exit $failed
