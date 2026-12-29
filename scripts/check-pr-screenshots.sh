#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails when the changed paths on stdin touch the UI and neither the description (PULL_REQUEST_BODY) nor a comment (SCREENSHOT_COMMENTS, else PR's via gh) has a `## Screenshots` section with an image (docs/dev/02-workflow.md §2.7), and every linked image answers 200 with an image content type.
set -uo pipefail

# Stdin is drained first so the producer is not killed by SIGPIPE.
case ${SPEC_HEAD_REF-} in release-please--branches--* | dependabot/*) cat >/dev/null; exit 0 ;; esac

ui=false
while IFS= read -r path; do
  case $path in
    tests/*) ;;
    *.vue | *.css | *.scss | templates/* | css/*) ui=true ;;
  esac
done
$ui || exit 0

# The lines of every `## Screenshots` section: up to the next heading, so an image elsewhere does not count.
sections() {
  awk '/^## Screenshots/ { on = 1; next } /^#/ { on = 0 } on' <<<"${1//$'\r'/}"
}
# The opening of an image, the tag in any case and however its name ends.
image_start='!\[|<img([[:space:]/>]|$)'
has_image() { grep -qiE "$image_start" <<<"$1"; }

if [ -z "${SCREENSHOT_COMMENTS+x}" ] && [ -n "${PR-}" ]; then
  SCREENSHOT_COMMENTS=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$PR/comments" --jq '.[].body') || {
    echo "UI paths changed but could not list the comments of pull request $PR."
    exit 2
  }
fi
if [ -z "${SCREENSHOT_COMMENTS+x}" ] && [ -z "${PULL_REQUEST_BODY+x}" ]; then
  echo "UI paths changed: post a '## Screenshots' section with an image in a PR comment (§2.7)."
  exit 0
fi
# Markdown `![alt](url)` and `<img src="url">`, up to the end of the URL.
with_url='!\[[^]]*\]\([^) ]+|<img[^>]* src="[^"]+'
# The src of every <img> as a browser reads the tag, the first such attribute: its URL, or ! when that is not in double quotes.
# A line with a tag over the limit is not read and marked with a quote, which no URL holds.
MAX_IMAGE_LINE=2000
first_sources() {
  awk -v max="$MAX_IMAGE_LINE" '{
    rest = $0
    if (length(rest) > max && tolower(rest) ~ /<img/) { print "\""; next }
    while (match(tolower(rest), /<img[[:space:]\/]/)) {
      rest = substr(rest, RSTART + RLENGTH)
      tag = rest
      for (;;) {
        sub(/^[[:space:]\/]+/, "", tag)
        if (!match(tag, /^[^[:space:]\/>][^[:space:]\/>=]*/)) break
        name = tolower(substr(tag, 1, RLENGTH))
        tag = substr(tag, RLENGTH + 1)
        value = "!"
        if (match(tag, /^[[:space:]]*=[[:space:]]*/)) {
          tag = substr(tag, RLENGTH + 1)
          if (match(tag, /^"[^"]*"/)) value = RLENGTH > 2 ? substr(tag, 2, RLENGTH - 2) : "!"
          else if (!match(tag, /^\047[^\047]*\047/)) match(tag, /^[^[:space:]>]*/)
          tag = substr(tag, RLENGTH + 1)
        }
        if (name == "src") { print value; break }
      }
    }
  }' <<<"$1"
}
# The URL of every image: what each match ends in, and the first src of each tag.
image_urls() {
  grep -oiE "$with_url" <<<"$1" | sed -E 's/^!\[[^]]*\]\(//; s/^.* src="//I'
  local status=("${PIPESTATUS[@]}")
  # grep answers 1 without a match, more when it did not finish.
  [ "${status[0]}" -le 1 ] && [ "${status[1]}" -eq 0 ] && printf '%s\n' "$2"
}
# Whether an image has no URL to check: the longest match at its start is then the bare opening, or its first src is unusable.
lacks_url() {
  local found
  grep -qx '!' <<<"$2" && return 0
  found=$(grep -oiE "$with_url|$image_start" <<<"$1") && grep -qixE "$image_start" <<<"$found"
}
# Prints the content type the bytes of a file at a commit of this repository have, nothing without an answer.
own_type() {
  local blob content
  # The contents API also resolves a tag object, which the image host does not know.
  gh api "repos/$GITHUB_REPOSITORY/git/commits/$1" --jq .sha >/dev/null 2>&1 || return
  # As base64: gh does not pass binary answers through unchanged.
  blob=$(gh api "repos/$GITHUB_REPOSITORY/contents/$2?ref=$1" --jq .sha 2>/dev/null) || return
  content=$(gh api "repos/$GITHUB_REPOSITORY/git/blobs/$blob" --jq .content 2>/dev/null) || return
  base64 -d <<<"$content" >/dev/null 2>&1 || return
  base64 -d <<<"$content" | file --brief --mime-type -
}
# Whether the URL is a PNG at a commit of this repository, by the API, as the image host refuses shared runners at times.
# Only for a plain path, and no other type, as the first bytes do not prove what the host serves; gh fills placeholders in and the API folds dot and empty segments.
own_image() {
  local own='^https://raw\.githubusercontent\.com/([A-Za-z0-9._-]+/[A-Za-z0-9._-]+)/([0-9a-f]{40})/([A-Za-z0-9._/-]+)$'
  [[ $1 =~ $own ]] && [ "${BASH_REMATCH[1]}" = "${GITHUB_REPOSITORY-}" ] || return 1
  local commit=${BASH_REMATCH[2]} path=${BASH_REMATCH[3]}
  [[ /$path/ =~ //|/\.\.?/ ]] && return 1
  [[ $path == *.png ]] || return 1
  [ "$(own_type "$commit" "$path")" = image/png ]
}
# The image host's status and content type; a transfer that failed proves neither.
ask_host() {
  local answer
  answer=$(curl -sSL --max-time 20 -o /dev/null -w '%{http_code} %{content_type}' "$1" 2>/dev/null) || answer="no answer: $answer"
  echo "$answer"
}
# Whether the answer says nothing about the image, so the host is asked again.
unanswered() { [[ $1 =~ ^(no\ answer|(408|429|5[0-9][0-9])\ ) ]]; }
ASKS=3
WAIT_SECONDS=5
# For the whole run: each costs up to 25 seconds, and the job ends after 5 minutes without posting an answer.
UNANSWERED_ALLOWED=8
# Prints the URLs that are not an image answering 200, each with the image host's answer.
broken_urls() {
  local url answer asked asks=$ASKS unanswered_left=$UNANSWERED_ALLOWED
  while IFS= read -r url; do
    [ -n "$url" ] || continue
    own_image "$url" && continue
    answer='no web address'
    case $url in
      http://* | https://*)
        if [ "$unanswered_left" -eq 0 ]; then
          echo "$url (not asked, the host left $UNANSWERED_ALLOWED asks unanswered)"
          continue
        fi
        for ((asked = 1; ; asked++)); do
          answer=$(ask_host "$url")
          unanswered "$answer" || break
          unanswered_left=$((unanswered_left - 1))
          [ "$asked" -lt "$asks" ] && [ "$unanswered_left" -gt 0 ] || break
          # A subshell, and no stdin: the injected wait can neither end this loop nor eat its URLs.
          ("${SCREENSHOT_WAIT:-sleep}" "$WAIT_SECONDS" </dev/null)
        done
        case $answer in "200 image/"*) continue ;; esac
        if unanswered "$answer"; then
          answer="the host did not answer, asked $asked time(s): $answer"
          asks=1 # a silent host must not outlast the job
        fi
        ;;
    esac
    echo "$url ($answer)"
  done
}
# Each text is read once: a failed read must not pass for a section without images.
if ! { body=$(sections "${PULL_REQUEST_BODY-}") && comments=$(sections "${SCREENSHOT_COMMENTS-}") &&
  text=$body$'\n'$comments && sources=$(first_sources "$text"); }; then
  echo "Could not read the ## Screenshots sections."
  exit 2
fi
if grep -qx '"' <<<"$sources"; then
  echo "A '## Screenshots' line with an <img tag is longer than $MAX_IMAGE_LINE characters: put each image on its own line."
  exit 1
fi
if has_image "$text"; then
  if lacks_url "$text" "$sources"; then
    echo "A '## Screenshots' image has no URL to check: write ![alt](url) or <img src=\"url\">."
    exit 1
  fi
  if ! broken=$(image_urls "$text" "$sources" | sort -u | broken_urls); then
    echo "Could not list the image URLs of the ## Screenshots sections."
    exit 2
  fi
  [ -z "$broken" ] && exit 0
  echo "A '## Screenshots' image does not answer 200 with an image content type (push it or fix the URL, unless the host did not answer):"
  printf '  %s\n' "$broken"
  exit 1
fi
echo "UI paths changed but no '## Screenshots' section with an image in the description or a comment."
echo "Post 2-3 PNGs cropped to the change under '## Screenshots' in a PR comment (docs/dev/02-workflow.md §2.7)."
exit 1
