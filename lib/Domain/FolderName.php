<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The name of a folder the user creates (MOVE-005.15); the browser checks the same rules. */
final class FolderName {
	private const int MAX_LENGTH = 255;

	/**
	 * `$name` itself.
	 * @throws InvalidRequestException for a name the files cannot hold on every storage
	 */
	public static function checked(string $name): string {
		$invalid = $name === '' || $name !== trim($name) || str_starts_with($name, '.')
			|| mb_strlen($name) > self::MAX_LENGTH || preg_match('/[\/\\\\:*?"<>|\x00-\x1f\x7f]/', $name) === 1;
		return $invalid ? throw InvalidRequestException::because(Reason::BadValue, 'folder name') : $name;
	}
}
