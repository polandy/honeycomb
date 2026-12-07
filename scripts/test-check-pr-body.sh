#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Table test for scripts/check-pr-body.sh and scripts/check-pr-screenshots.sh.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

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
  if printf '%s\n' "$@" | SPEC_HEAD_REF=${HEAD_REF-} SCREENSHOT_COMMENTS=$comments PULL_REQUEST_BODY=${SHOTS_BODY-} ./check-pr-screenshots.sh >/dev/null 2>&1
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

shots no-ui pass '' src/logic/cull.ts lib/Service/Trash/TrashService.php docs/dev/plan.md
shots ui-without-comment fail '' src/components/Grid.vue
shots ui-unrelated-comment fail $'## 🤖 PR quality review\nready' src/components/Grid.vue
shots ui-with-comment pass $'## Screenshots\n\n![a](https://example.org/a.png)' src/components/Grid.vue
shots ui-comment-among-others pass $'first\n## Screenshots\n![a](x.png)' src/components/Grid.vue
shots ui-comment-without-image fail $'## Screenshots\nimages follow' src/components/Grid.vue
shots ui-comment-html-image pass $'## Screenshots\n<img src="x.png">' src/components/Grid.vue
shots ui-comment-image-after-next-heading fail $'## Screenshots\ntext\n## Notes\n![a](x.png)' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\n![a](x.png)' shots ui-body-only pass '' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\nsoon' shots ui-body-without-image fail '' src/components/Grid.vue
SHOTS_BODY=$'Why.\n\n## Screenshots\n\nsoon' shots ui-body-section-comment-image pass $'## Screenshots\n![a](x.png)' src/components/Grid.vue
SHOTS_BODY='Why only.' shots ui-body-no-section fail 'prose' src/components/Grid.vue
SHOTS_BODY=$'## Screenshots\n![a](x.png)' shots no-ui-body pass '' src/logic/cull.ts
shots heading-in-prose fail 'see ## Screenshots later' src/components/Grid.vue
shots css fail '' src/css/grid.css
shots scss fail '' src/styles/grid.scss
shots template fail '' templates/main.php
shots root-css fail '' css/app.css
shots test-vue-ignored pass '' tests/js/components/Grid.test.ts
shots ts-logic-ignored pass '' src/logic/cull.ts
HEAD_REF=release-please--branches--main--components--honeycomb shots release-exempt pass '' src/components/Grid.vue
HEAD_REF=dependabot/npm_and_yarn/vite-7 shots dependabot-exempt pass '' src/components/Grid.vue

# With PR set the check lists the comments through gh itself; a stub stands in for the API.
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT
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
listed ui-with-comment 0 '' $'## Screenshots\n![a](x.png)' 0 src/components/Grid.vue
listed ui-without-comment 1 "no '## Screenshots' section with an image" 'just prose' 0 src/components/Grid.vue
listed no-ui 0 '' '' 0 src/logic/cull.ts
listed listing-fails 2 'could not list the comments' '## Screenshots' 1 src/components/Grid.vue

# Without a comment list (the local run, no PR yet) the check passes and names what is owed.
out=$(printf 'src/components/Grid.vue\n' | env -u SCREENSHOT_COMMENTS ./check-pr-screenshots.sh 2>&1) || { echo "FAIL screenshots local run failed"; failed=1; }
case $out in *Screenshots*) ;; *) echo "FAIL screenshots local run did not name the owed comment"; failed=1 ;; esac
exit $failed
