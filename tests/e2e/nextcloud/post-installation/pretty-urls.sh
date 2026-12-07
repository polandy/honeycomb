#!/bin/sh
# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# With HONEYCOMB_E2E_PRETTY_URLS=1 the instance serves URLs without /index.php, as a production one does (docs/dev/release-acceptance.md).
set -eu
[ "${HONEYCOMB_E2E_PRETTY_URLS:-}" = 1 ] || exit 0
php /var/www/html/occ config:system:set htaccess.RewriteBase --value=/
php /var/www/html/occ maintenance:update:htaccess
