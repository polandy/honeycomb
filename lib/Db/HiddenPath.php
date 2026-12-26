<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

/** Tells hidden file cache paths in PHP: Nextcloud's `notLike` carries no `ESCAPE` on SQLite and Oracle, so it misses them below a root named with `_` or `%`. */
final class HiddenPath {
	/** Whether a segment of `$path` below `$root` starts with a dot; the root's own name does not count. */
	public static function below(string $root, string $path): bool {
		return str_contains('/' . ltrim(substr($path, strlen($root)), '/'), '/.');
	}
}
