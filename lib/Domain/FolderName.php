<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The name of a folder the user creates (MOVE-005.15); the browser checks the same rules. */
final class FolderName {
	// The whitespace JavaScript's trim() strips, so both sides agree.
	private const string EDGE_SPACE = '/^[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]|[\x{0009}-\x{000D}\x{0020}\x{00A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]$/u';

	/**
	 * `$name` itself.
	 * @throws InvalidRequestException for a name the files cannot hold on every storage
	 */
	public static function checked(string $name): string {
		try {
			RelativePath::segment($name);
		} catch (InvalidRequestException) {
			throw InvalidRequestException::because(Reason::BadValue, 'folder name');
		}
		$invalid = preg_match(self::EDGE_SPACE, $name) !== 0 || str_starts_with($name, '.') || preg_match('/[:*?"<>|]/', $name) === 1;
		return $invalid ? throw InvalidRequestException::because(Reason::BadValue, 'folder name') : $name;
	}
}
