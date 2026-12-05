<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

/** The hidden name a file waits under in its target folder during a replacing move, and the name it had (MOVE-002.18, ADR 0080). */
final class TemporaryName {
	/** The start of every temporary name, followed by the file id. */
	public const string PREFIX = '.honeycomb-';
	/** Between the file id and the file's name. */
	public const string SEPARATOR = '-';
	/** Leaves room below the 255 bytes most storages allow for a name. */
	private const int MAX_BYTES = 250;

	/** `.honeycomb-<file id>-<name>`, the name cut in its base name, at a whole character, to fit. */
	public static function of(int $fileId, string $name): string {
		$head = self::PREFIX . $fileId . self::SEPARATOR;
		$extension = self::extension($name);
		$base = substr($name, 0, strlen($name) - strlen($extension));
		return $head . mb_strcut($base, 0, max(0, self::MAX_BYTES - strlen($head) - strlen($extension)), 'UTF-8') . $extension;
	}

	/** Whether the name is a temporary name of either form. */
	public static function matches(string $name): bool {
		return preg_match(self::pattern(), $name) === 1;
	}

	/** The name the file had, or null for the older form, which does not keep it. */
	public static function original(string $name): ?string {
		return preg_match(self::pattern(), $name, $match) === 1 && isset($match[1]) ? $match[1] : null;
	}

	/** The name's extension with its dot, or `''`. */
	public static function extension(string $name): string {
		$extension = pathinfo($name, PATHINFO_EXTENSION);
		return $extension === '' ? '' : '.' . $extension;
	}

	/**
	 * The current form with the name, and the older form with the file id only.
	 * @return non-empty-string
	 */
	private static function pattern(): string {
		return '/^' . preg_quote(self::PREFIX, '/') . '\d+(?:' . preg_quote(self::SEPARATOR, '/') . '(.+))?$/s';
	}
}
