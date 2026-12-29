#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/check-pr-body.sh and scripts/check-pr-screenshots.sh.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

# A curl stub answers per URL: `*/missing*` 404, `*/page*` 200 text/html, anything else 200 image/png.
curlstub=$(mktemp -d)
trap 'rm -rf "$curlstub"' EXIT
cat >"$curlstub/curl" <<'STUB'
#!/usr/bin/env bash
for last; do :; done
case $last in
  */missing*) printf '404 text/html' ;;
  */page*) printf '200 text/html' ;;
  */unreachable*) exit 6 ;;
  *) printf '200 image/png' ;;
esac
STUB
chmod +x "$curlstub/curl"
export PATH="$curlstub:$PATH"
# Empty title and files: the Whats-New rule reads neither the repository nor the CI event unless a case sets them.
export PULL_REQUEST_TITLE= PULL_REQUEST_FILES= GITHUB_EVENT_PATH=

failed=0
check() {
  local name=$1 want=$2 got=$3
  if [ "$got" != "$want" ]; then
    echo "FAIL $name: want $want got $got"
    failed=1
  fi
}
body() {
  local name=$1 want=$2 text=$3 got
  if PULL_REQUEST_BODY=$text SPEC_HEAD_REF=${HEAD_REF-} ./check-pr-body.sh >/dev/null 2>&1; then got=pass; else got=fail; fi
  check "body $name" "$want" "$got"
}
shots() {
  local name=$1 want=$2 comments=$3 got
  shift 3
  if printf '%s\n' "$@" | SPEC_HEAD_REF=${HEAD_REF-} SCREENSHOT_COMMENTS=$comments SCREENSHOT_WAIT=true PULL_REQUEST_BODY=${SHOTS_BODY-} ./check-pr-screenshots.sh >/dev/null 2>&1
  then got=pass; else got=fail; fi
  check "screenshots $name" "$want" "$got"
}

body what-and-why pass $'Pairs RAW and JPEG case-insensitively.\n\nSpec-Unchanged: pure rename'
body empty fail ''
body blank-lines fail $'\n  \n'
body trailers-only fail 'Spec-Unchanged: pure rename'
body crlf-trailers-only fail $'Spec-Only: wording\r\n'
body co-authored fail $'Pairs files.\n\nCo-Authored-By: someone <a@b.c>'
body co-authored-lowercase fail $'Pairs files.\n\nco-authored-by: someone'
body generated-with fail $'Pairs files.\n\n🤖 Generated with a tool'
body generated-plain fail $'Pairs files.\n\nGenerated with a tool'
body generated-in-prose pass 'The report is generated with the build and read by the viewer.'
body screenshots-section pass $'Pairs files.\n\n## Screenshots\n\n![shot](https://example.org/a.png)'
HEAD_REF=release-please--branches--main--components--honeycomb body release-exempt pass ''
HEAD_REF=dependabot/npm_and_yarn/vite-7 body dependabot-exempt pass ''
HEAD_REF=feat/release-please--branches-- body other-branch-enforced fail ''

# name, want, title, changed files, description.
news() {
  local name=$1 want=$2 title=$3 files=$4 text=$5 got
  if PULL_REQUEST_BODY=$text PULL_REQUEST_TITLE=$title PULL_REQUEST_FILES=$files SPEC_HEAD_REF=${HEAD_REF-} WHATSNEW_CHECK=${CHECK-true} \
    ./check-pr-body.sh >/dev/null 2>&1; then got=pass; else got=fail; fi
  check "whats-new $name" "$want" "$got"
}
news feat-without fail 'feat(edit): a slider' src/edit/a.ts 'Why.'
news feat-bang fail 'feat!: a slider' src/edit/a.ts 'Why.'
news feat-with-file pass 'feat(edit): a slider' $'src/edit/a.ts\nwhatsnew.md' 'Why.'
news feat-other-file fail 'feat: a slider' docs/whatsnew.md 'Why.'
news feat-with-line pass 'feat: a slider' src/edit/a.ts $'Why.\n\nWhats-New: none (internals only)'
news feat-line-crlf pass 'feat: a slider' src/edit/a.ts $'Why.\r\nWhats-New: none (internals only)\r'
news feat-line-without-reason fail 'feat: a slider' src/edit/a.ts $'Why.\nWhats-New: none'
news feat-line-empty-reason fail 'feat: a slider' src/edit/a.ts $'Why.\nWhats-New: none ()'
news feat-line-only fail 'feat: a slider' whatsnew.md 'Whats-New: none (internals)'
news fix-without pass 'fix: a slider' src/edit/a.ts 'Why.'
news feature-word pass 'chore: feat: not the type' src/edit/a.ts 'Why.'
CHECK=false news invalid-file fail 'docs(whatsnew): the text' whatsnew.md 'Why.'
CHECK=false news invalid-file-untouched pass 'fix: a slider' src/edit/a.ts 'Why.'
HEAD_REF=release-please--branches--main--components--honeycomb news release-exempt pass 'feat: x' src/a.ts ''

# Without the seams the title and files come from the CI event and the merge commit, else from the branch.
repo=$(mktemp -d)
printf '{"pull_request":{"title":"feat: from the event"}}' >"$repo/.git-event.json"
git -C "$repo" init -q -b main
record() { git -C "$repo" -c user.name=t -c user.email=t@example.org -c commit.gpgsign=false "$@"; }
record commit -qm 'chore: base' --allow-empty
record checkout -qb topic
mkdir "$repo/src"
touch "$repo/src/a.ts"
record add src
record commit -qm 'feat: from the branch'
touch "$repo/whatsnew.md"
derived() {
  local name=$1 want=$2 got
  shift 2
  if (cd "$repo" && env -u PULL_REQUEST_TITLE -u PULL_REQUEST_FILES PULL_REQUEST_BODY='Why.' SPEC_HEAD_REF= WHATSNEW_CHECK=true "$@" "$OLDPWD/check-pr-body.sh") >/dev/null 2>&1
  then got=pass; else got=fail; fi
  check "derived $name" "$want" "$got"
}
derived branch-feat-without fail BASE_REF=main
derived no-base pass BASE_REF=nowhere
# An event of another checkout (a fixture repository inside a CI run) is not read.
foreign=0000000000000000000000000000000000000000
derived foreign-event-ignored pass BASE_REF=nowhere GITHUB_EVENT_PATH="$repo/.git-event.json" GITHUB_SHA=$foreign
derived foreign-event-branch-judged fail BASE_REF=main GITHUB_EVENT_PATH="$repo/.git-event.json" GITHUB_SHA=$foreign
shallow=$(mktemp -d)
git clone -q --depth=1 "file://$repo" "$shallow/clone"
git -C "$shallow/clone" remote remove origin
touch "$shallow/clone/whatsnew.md"
repo=$shallow/clone derived event-without-merge-commit fail GITHUB_EVENT_PATH="$repo/.git-event.json" GITHUB_SHA="$(git -C "$shallow/clone" rev-parse HEAD)"
rm -rf "${shallow:?}"
record checkout -q main
record merge -q --no-ff topic -m 'chore: merge'
derived event-merge-without fail GITHUB_EVENT_PATH="$repo/.git-event.json" GITHUB_SHA="$(git -C "$repo" rev-parse HEAD)"
rm "$repo/whatsnew.md"
derived repository-without-the-file pass BASE_REF=main

# A changed whatsnew.md is checked against the base (R5), on the branch and on CI's merge commit.
printf '#!/usr/bin/env bash\nprintf %%s "$*" >"${0%%/*}/args"\n' >"$curlstub/record-args"
chmod +x "$curlstub/record-args"
based() {
  local name=$1 want=$2
  shift 2
  : >"$curlstub/args"
  derived "$name" pass WHATSNEW_CHECK="$curlstub/record-args" "$@"
  check "arguments $name" "$want" "$(cat "$curlstub/args")"
}
record checkout -qb news
touch "$repo/whatsnew.md"
record add whatsnew.md
record commit -qm 'docs: the release text'
based branch-base '--base main' BASE_REF=main
record checkout -q main
record merge -q --no-ff news -m 'chore: merge news'
merge=$(git -C "$repo" rev-parse HEAD)
based merge-commit-base "--base $merge^1" GITHUB_EVENT_PATH="$repo/.git-event.json" GITHUB_SHA="$merge"
rm -rf "${repo:?}"

shots no-ui pass '' src/logic/cull.ts lib/Service/Trash/TrashService.php docs/dev/plan.md
shots ui-without-comment fail '' src/components/Grid.vue
shots ui-unrelated-comment fail $'## 🤖 PR quality review\nready' src/components/Grid.vue
shots ui-with-comment pass $'## Screenshots\n\n![a](https://example.org/a.png)' src/components/Grid.vue
shots ui-comment-among-others pass $'first\n## Screenshots\n![a](https://example.org/x.png)' src/components/Grid.vue
shots ui-comment-without-image fail $'## Screenshots\nimages follow' src/components/Grid.vue
shots ui-comment-html-image pass $'## Screenshots\n<img src="https://example.org/x.png">' src/components/Grid.vue
shots ui-comment-image-after-next-heading fail $'## Screenshots\ntext\n## Notes\n![a](https://example.org/x.png)' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\n![a](https://example.org/x.png)' shots ui-body-only pass '' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\nsoon' shots ui-body-without-image fail '' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\nsoon' shots ui-body-section-comment-image pass $'## Screenshots\n![a](https://example.org/x.png)' src/components/Grid.vue
SHOTS_BODY='Why only.' shots ui-body-no-section fail 'prose' src/components/Grid.vue
SHOTS_BODY=$'## Screenshots\n![a](https://example.org/x.png)' shots no-ui-body pass '' src/logic/cull.ts
shots ui-image-404 fail $'## Screenshots\n![a](https://example.org/ok.png)\n![b](https://example.org/missing.png)' src/components/Grid.vue
shots ui-image-not-an-image fail $'## Screenshots\n![a](https://example.org/page)' src/components/Grid.vue
shots ui-image-unreachable fail $'## Screenshots\n<img src="https://example.org/unreachable.png">' src/components/Grid.vue
shots ui-image-relative-url fail $'## Screenshots\n![a](x.png)' src/components/Grid.vue
shots ui-images-all-reachable pass $'## Screenshots\n![a](https://example.org/a.png)\n<img alt="b" src="https://example.org/b.png">' src/components/Grid.vue
SHOTS_BODY=$'## Screenshots\n![a](https://example.org/missing.png)' shots ui-body-image-404 fail '' src/components/Grid.vue
# The first src attribute of a tag is the one a browser shows; every src asked before stays asked.
img() { shots "$1" "$2" $'## Screenshots\n'"$3" src/components/Grid.vue; }
ok=https://example.org/a.png gone=https://example.org/missing.png
img first-src-broken fail "<img src=\"$gone\" src=\"$ok\">"
img first-src-broken-any-case fail "<IMG src=\"$gone\" SRC=\"$ok\">"
img first-src-broken-after-slash fail "<img/Src=\"$gone\" src=\"$ok\">"
img first-src-beside-src-in-alt fail "<img src=\"$gone\" alt='a SRC=\"$ok\"'>"
img first-src-single-quoted fail "<img src='$gone' src=\"$ok\">"
img first-src-unquoted fail "<img src=$gone src=\"$ok\">"
img first-src-empty fail "<img src=\"\" src=\"$ok\">"
img second-tag-first-src-broken fail "<img src=\"$ok\"> <img src=\"$gone\" src=\"$ok\">"
img later-src-broken fail "<img src=\"$ok\" src=\"$gone\">"
img later-src-broken-any-case fail "<img src=\"$ok\" SRC=\"$gone\">"
img two-good-src pass "<img src=\"$ok\" SRC=\"$ok\">"
img src-text-in-alt-before-src pass "<img alt='see src=\"x\"' src=\"$ok\">"

# A section reader that fails at one call is red, never a list without that text's URLs; call 4 does not exist.
real_awk=$(command -v awk)
mkdir "$curlstub/awk-fails"
cat >"$curlstub/awk-fails/awk" <<STUB
#!/usr/bin/env bash
echo call >>"$curlstub/awk-calls"
[ "\$(wc -l <"$curlstub/awk-calls")" -ne "\$AWK_FAILS_AT" ] || exit 3
exec "$real_awk" "\$@"
STUB
chmod +x "$curlstub/awk-fails/awk"
good=$'## Screenshots\n![a](https://example.org/a.png)' bad=$'## Screenshots\n![a](https://example.org/missing.png)'
for at in 1 2 3 4; do
  want='2 Could not read the ## Screenshots sections.' description=$good comment=$good
  case $at in 1) description=$bad ;; 2) comment=$bad ;; 4) want='0 ' ;; esac
  rm -f "$curlstub/awk-calls"
  status=0
  out=$(echo src/components/Grid.vue | PATH="$curlstub/awk-fails:$PATH" AWK_FAILS_AT=$at SCREENSHOT_COMMENTS=$comment \
    PULL_REQUEST_BODY=$description ./check-pr-screenshots.sh 2>&1) || status=$?
  check "screenshots reader-fails-at-call-$at" "$want" "$status $out"
done

# A tool killed while the URL list is built is red, never a shorter list. The grep stub dies only on the URL search.
mkdir "$curlstub/killed-grep" "$curlstub/killed-sed" "$curlstub/killed-sort"
cat >"$curlstub/killed-grep/grep" <<STUB
#!/usr/bin/env bash
[[ \$1 == -oiE && \$2 == *'"]+' ]] && exit 137
exec "$(command -v grep)" "\$@"
STUB
printf '#!/usr/bin/env bash\nexit 137\n' | tee "$curlstub/killed-sed/sed" >"$curlstub/killed-sort/sort"
chmod +x "$curlstub"/killed-*/*
for tool in grep sed sort; do
  status=0
  out=$(echo src/components/Grid.vue | PATH="$curlstub/killed-$tool:$PATH" SCREENSHOT_COMMENTS=$bad ./check-pr-screenshots.sh 2>&1) || status=$?
  check "screenshots killed-$tool" '2 Could not list the image URLs of the ## Screenshots sections.' "$status $out"
done

# A line with an <img tag has a length limit, as reading such a line takes time with the square of its length.
tagged='<img src="https://example.org/a.png">'
pad=$(printf '%*s' $((2000 - ${#tagged})) '')
img image-line-at-the-limit pass "$tagged$pad"
img image-line-over-the-limit fail "$tagged$pad "
img long-line-without-a-tag pass "![a]($ok)$pad$pad"
out=$(echo src/components/Grid.vue | SCREENSHOT_COMMENTS=$'## Screenshots\n'"$(printf '<img %.0s' {1..13000})" ./check-pr-screenshots.sh 2>&1)
check 'screenshots many-unclosed-tags' "1 A '## Screenshots' line with an <img tag is longer than 2000 characters: put each image on its own line." "$? $out"

shots heading-in-prose fail 'see ## Screenshots later' src/components/Grid.vue
shots css fail '' src/css/grid.css
shots scss fail '' src/styles/grid.scss
shots template fail '' templates/main.php
shots root-css fail '' css/app.css
shots test-vue-ignored pass '' tests/js/components/Grid.test.ts
shots ts-logic-ignored pass '' src/logic/cull.ts
HEAD_REF=release-please--branches--main--components--honeycomb shots release-exempt pass '' src/components/Grid.vue
HEAD_REF=dependabot/npm_and_yarn/vite-7 shots dependabot-exempt pass '' src/components/Grid.vue

# An image without a URL is red, also next to a good one.
for image in '![x]()' '![x]( )' '<img src="">' '<img alt="x">' '![x][ref]' "<img alt=' src=\"\"'>"; do
  shots "ui-image-without-url $image" fail $'## Screenshots\n'"$image" src/components/Grid.vue
  shots "ui-image-without-url-beside-a-good-one $image" fail $'## Screenshots\n![a](https://example.org/a.png) '"$image" src/components/Grid.vue
done
SHOTS_BODY=$'## Screenshots\n![x]()' shots ui-body-image-without-url fail $'## Screenshots\n![a](https://example.org/a.png)' src/components/Grid.vue
shots ui-linked-image pass $'## Screenshots\n[![a](https://example.org/a.png)](https://example.org/page)' src/components/Grid.vue

# An HTML tag is an image in any case and however its name ends.
for image in '<IMG SRC="">' $'<img\nsrc="">' $'<img\tsrc="">' '<img/src="">' '<Img>' '<img/alt="x">' '<img/>' $'<img\talt="x">'; do
  shots "ui-image-tag-without-url $image" fail $'## Screenshots\n![a](https://example.org/a.png)\n'"$image" src/components/Grid.vue
done
shots ui-upper-case-image-tag pass $'## Screenshots\n<IMG SRC="https://example.org/a.png">' src/components/Grid.vue
shots ui-upper-case-image-tag-404 fail $'## Screenshots\n<IMG SRC="https://example.org/missing.png">' src/components/Grid.vue

# A section reader that fails proves no image, whatever it printed first.
broken=$(mktemp -d)
printf '#!/usr/bin/env bash\necho "![a](https://example.org/a.png)"\nexit 1\n' >"$broken/awk"
chmod +x "$broken/awk"
PATH="$broken:$PATH" shots section-reader-fails fail $'## Screenshots\n![a](https://example.org/a.png)' src/components/Grid.vue
rm -rf "${broken:?}"

# A long section must not read as one without an image.
long=$'## Screenshots\n![a](https://example.org/x.png)\n'$(seq 1 22000)
SHOTS_BODY=$long shots long-section-with-image pass '' src/components/Grid.vue

# With PR set the check lists the comments through gh itself; a stub stands in for the API.
stub=$(mktemp -d)
trap 'rm -rf "$stub" "$curlstub"' EXIT
listed() {
  local name=$1 want=$2 hint=$3 comments=$4 status=$5 out code
  shift 5
  printf '#!/usr/bin/env bash\nprintf %%s %q\nexit %s\n' "$comments" "$status" >"$stub/gh"
  chmod +x "$stub/gh"
  out=$(printf '%s\n' "$@" | env -u SCREENSHOT_COMMENTS PATH="$stub:$PATH" PR=7 GITHUB_REPOSITORY=o/r \
    SPEC_HEAD_REF= ./check-pr-screenshots.sh 2>&1)
  code=$?
  check "listed $name exit" "$want" "$code"
  case $out in *"$hint"*) ;; *) echo "FAIL listed $name: output lacks '$hint': $out"; failed=1 ;; esac
}
listed ui-with-comment 0 '' $'## Screenshots\n![a](https://example.org/x.png)' 0 src/components/Grid.vue
listed ui-without-comment 1 "in a PR comment" 'just prose' 0 src/components/Grid.vue
listed image-404-named 1 'https://example.org/missing.png' $'## Screenshots\n![a](https://example.org/missing.png)' 0 src/components/Grid.vue
listed no-ui 0 '' '' 0 src/logic/cull.ts
listed listing-fails 2 'could not list the comments' '## Screenshots' 1 src/components/Grid.vue

# Without a comment list (the local run, no PR yet) the check passes and names what is owed.
out=$(printf 'src/components/Grid.vue\n' | env -u SCREENSHOT_COMMENTS ./check-pr-screenshots.sh 2>&1) || { echo "FAIL screenshots local run failed"; failed=1; }
case $out in *"## Screenshots"*"PR comment"*) ;; *) echo "FAIL screenshots local run did not name the owed PR comment"; failed=1 ;; esac
exit $failed
