<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests;

/** Reads the repository's own fixture and source files for tests. */
final class Fixture {
	/**
	 * The file's bytes.
	 * @psalm-suppress ForbiddenCode Reads a repository file, not a user file.
	 */
	public static function read(string $path): string {
		$bytes = file_get_contents($path);
		if ($bytes === false) {
			throw new \RuntimeException('Unreadable fixture ' . $path);
		}
		return $bytes;
	}
}
