<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The folder tree's order of folder paths: depth first, the names of one level naturally and case-insensitively (FOLDERS-009). */
final class TreeOrder {
	/** Negative when the folder at `$a` comes before the one at `$b`, zero for the same path. */
	public static function compare(string $a, string $b): int {
		$left = self::segments($a);
		$right = self::segments($b);
		foreach ($left as $index => $name) {
			if (!isset($right[$index])) {
				return 1;
			}
			$order = strnatcasecmp($name, $right[$index]) ?: strcmp($name, $right[$index]);
			if ($order !== 0) {
				return $order;
			}
		}
		return count($left) <=> count($right);
	}

	/** @return list<string> */
	private static function segments(string $path): array {
		return array_values(array_filter(explode('/', $path), static fn (string $name): bool => $name !== ''));
	}
}
