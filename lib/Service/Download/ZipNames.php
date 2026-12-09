<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

/** Unique, flat names for the files of a ZIP, numbered per picture so a pair keeps one stem (DOWNLOAD-001.3). */
final class ZipNames {
	private const string SIDECAR_EXTENSION = '.xmp';

	/**
	 * Each picture's names, with ` (n)` before the extension where a name is taken, compared without case.
	 * @param list<list<string>> $pictures
	 * @return list<list<string>>
	 */
	public static function unique(array $pictures): array {
		$taken = [];
		$unique = [];
		foreach ($pictures as $names) {
			$number = 1;
			while (array_filter($names, static fn (string $name): bool => isset($taken[self::key(self::numbered($name, $number))])) !== []) {
				$number++;
			}
			$picked = [];
			foreach ($names as $name) {
				$own = $number;
				while (isset($taken[self::key(self::numbered($name, $own))])) {
					$own++;
				}
				$taken[self::key(self::numbered($name, $own))] = true;
				$picked[] = self::numbered($name, $own);
			}
			$unique[] = $picked;
		}
		return $unique;
	}

	private static function key(string $name): string {
		return mb_strtolower($name);
	}

	/** The name with ` (n)` before its extension, before both of a sidecar's `.NEF.xmp`; the first is the name itself. */
	private static function numbered(string $name, int $number): string {
		if ($number === 1) {
			return $name;
		}
		$dot = strrpos($name, '.');
		if ($dot === false || $dot === 0) {
			return "$name ($number)";
		}
		if (strcasecmp(substr($name, $dot), self::SIDECAR_EXTENSION) === 0) {
			$inner = strrpos(substr($name, 0, $dot), '.');
			$dot = $inner === false || $inner === 0 ? $dot : $inner;
		}
		return substr($name, 0, $dot) . " ($number)" . substr($name, $dot);
	}
}
