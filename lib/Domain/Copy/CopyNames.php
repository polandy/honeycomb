<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** The names a photo's copies take when the target holds their names: one ` (n)` after each stem (MOVE-006.9). */
final class CopyNames {
	private const string SIDECAR = '.xmp';

	/** `A.RAF` → `A (2).RAF`, `A.RAF.xmp` → `A (2).RAF.xmp`, `A` → `A (2)`. */
	public static function suffixed(string $name, int $n): string {
		$stem = self::stem($name);
		return $stem . ' (' . $n . ')' . substr($name, strlen($stem));
	}

	/** The name without its sidecar ending and its extension. */
	public static function stem(string $name): string {
		$base = str_ends_with(strtolower($name), self::SIDECAR) && strlen($name) > strlen(self::SIDECAR) ? substr($name, 0, -strlen(self::SIDECAR)) : $name;
		$dot = strrpos($base, '.');
		return $dot === false || $dot === 0 ? $base : substr($base, 0, $dot);
	}
}
