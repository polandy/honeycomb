<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Orders folders by their full path, folder by folder, ignoring case, numbers in numeric order, as the page does (SELFOLDERS-001.11). */
final class FolderPathOrder {
	/** Negative when `$a` comes first, 0 for the same path. */
	public static function compare(string $a, string $b): int {
		$left = self::names($a);
		$right = self::names($b);
		for ($index = 0; $index < min(count($left), count($right)); $index++) {
			$order = strnatcasecmp($left[$index], $right[$index]);
			if ($order !== 0) {
				return $order;
			}
		}
		return count($left) <=> count($right);
	}

	/** @return list<string> */
	private static function names(string $path): array {
		return array_values(array_filter(explode('/', $path), static fn (string $name): bool => $name !== ''));
	}
}
