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
has_image() { sections "$1" | grep -qE '!\[|<img[ >]'; }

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
# The URL of every image in the sections: Markdown `![alt](url)` and `<img src="url">`.
image_urls() {
  sections "$1" | grep -oE '!\[[^]]*\]\([^) ]+|<img[^>]* src="[^"]+' | sed -E 's/^!\[[^]]*\]\(//; s/^.* src="//'
}
# Prints the content type of an image a commit of this repository holds, else the API's error; the image host refuses shared runners at times.
own_image_type() {
  local blob content
  # As base64: gh does not pass binary answers through unchanged.
  blob=$(gh api "repos/$GITHUB_REPOSITORY/contents/$2?ref=$1" --jq .sha 2>&1) &&
    content=$(gh api "repos/$GITHUB_REPOSITORY/git/blobs/$blob" --jq .content 2>&1) || { echo "${content-$blob}"; return; }
  base64 -d <<<"$content" | file --brief --mime-type -
}
# Whether the path has no `.`, `..` or empty segment, also encoded: the API folds those, so the image host answers for them.
plain_path() { ! grep -qiE '%2[ef]|//|/\.\.?/' <<<"/$1/"; }
# Prints the URLs that are not an image answering 200, each with the answer.
broken_urls() {
  local url answer own="^https://raw\.githubusercontent\.com/${GITHUB_REPOSITORY:-/}/([0-9a-f]{40})/([^?#]+)$"
  while IFS= read -r url; do
    [ -n "$url" ] || continue
    answer='no web address'
    if [[ $url =~ $own ]] && plain_path "${BASH_REMATCH[2]}"; then
      answer=$(own_image_type "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}")
      case $answer in image/png | image/jpeg | image/gif | image/webp | image/svg+xml) continue ;; esac
    elif [[ $url =~ ^https?:// ]]; then
      answer=$(curl -sSL --max-time 20 -o /dev/null -w '%{http_code} %{content_type}' "$url" 2>/dev/null) || answer="no answer: $answer"
      case $answer in "200 image/"*) continue ;; esac
    fi
    echo "$url ($answer)"
  done
}
if has_image "${PULL_REQUEST_BODY-}" || has_image "${SCREENSHOT_COMMENTS-}"; then
  broken=$({ image_urls "${PULL_REQUEST_BODY-}"; image_urls "${SCREENSHOT_COMMENTS-}"; } | sort -u | broken_urls)
  [ -z "$broken" ] && exit 0
  echo "A '## Screenshots' image does not answer 200 with an image content type (push it, or fix the URL):"
  printf '  %s\n' "$broken"
  exit 1
fi
echo "UI paths changed but no '## Screenshots' section with an image in the description or a comment."
echo "Post 2-3 PNGs cropped to the change under '## Screenshots' in a PR comment (docs/dev/02-workflow.md §2.7)."
exit 1
