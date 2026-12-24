#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Fails on a component outside EditedThumb that feeds an image a preview URL (EDIT-007.2, docs/dev/02-workflow.md §2.3).
set -uo pipefail

SHARED=src/edit/EditedThumb.vue

[ $# -gt 0 ] || set -- $(git ls-files 'src/*.vue' 'src/**/*.vue')

failed=0
for file in "$@"; do
  case $file in
    *.vue) ;;
    *) continue ;;
  esac
  [ "${file#./}" != "$SHARED" ] || continue
  # A bound image source is a preview URL, except Immich's own builder; a large view shows its edit through EditedPicture.
  perl -0777 -ne '
    exit 0 if /<EditedPicture\b/;
    my $bad = 0;
    my $report = sub {
      my ($at) = @_;
      my $line = 1 + (substr($_, 0, $at) =~ tr/\n//);
      print "$ARGV:$line: a preview URL in an image; use EditedThumb or SmallPicture (docs/dev/02-workflow.md)\n";
      $bad = 1;
    };
    while (/<img\b((?:"[^"]*"|\x27[^\x27]*\x27|[^>"\x27])*)>/g) {
      my ($attributes, $at) = ($1, $-[0]);
      my @bound = $attributes =~ /(?:(?:^|\s)(?::|v-bind:)(?:src|srcset)\s*=\s*"([^"]*)")/g;
      push @bound, "v-bind" if $attributes =~ /(?:^|\s)v-bind\s*=/;
      $report->($at) if grep { !/\bthumbnailUrl\(/ } @bound;
    }
    while (/backgroundImage|(?:background|background-image)[\x27"]?\s*:\s*`?[^;\n]*url\(\$\{/g) {
      $report->($-[0]);
    }
    exit $bad;
  ' "$file" || failed=1
done
exit $failed
