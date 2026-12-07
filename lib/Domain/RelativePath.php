<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** A path of a request below the user's files: the one rule every endpoint applies (APP-004.10). */
final readonly class RelativePath {
	public const int MAX_BYTES = 4_000;
	public const int MAX_SEGMENT_BYTES = 250;

	/** @param string $value the path without its leading slash; empty for the user folder */
	private function __construct(
		public string $value,
	) {
	}

	/**
	 * A file or folder path with at most one leading slash.
	 * @throws InvalidRequestException with `bad-path`
	 */
	public static function fromRequest(mixed $value): self {
		if (!is_string($value) || strlen($value) > self::MAX_BYTES || $value === '' || $value === '/') {
			throw self::refused('a path must be text of 1 to ' . self::MAX_BYTES . ' bytes');
		}
		$relative = str_starts_with($value, '/') ? substr($value, 1) : $value;
		foreach (explode('/', $relative) as $segment) {
			self::segment($segment);
		}
		return new self($relative);
	}

	/**
	 * A path that starts with a slash.
	 * @throws InvalidRequestException with `bad-path`
	 */
	public static function fromAbsoluteRequest(mixed $value): self {
		if (!is_string($value) || !str_starts_with($value, '/')) {
			throw self::refused('a path must be absolute');
		}
		return self::fromRequest($value);
	}

	/**
	 * A folder path, where `/` and the empty path are the user folder.
	 * @throws InvalidRequestException with `bad-path`
	 */
	public static function fromFolderRequest(mixed $value): self {
		return $value === '' || $value === '/' ? new self('') : self::fromRequest($value);
	}

	/**
	 * `$value` itself: one name, no slash.
	 * @throws InvalidRequestException with `bad-path`
	 */
	public static function segment(mixed $value): string {
		if (!is_string($value) || in_array($value, ['', '.', '..'], true) || strlen($value) > self::MAX_SEGMENT_BYTES
			|| !mb_check_encoding($value, 'UTF-8') || preg_match('/[\/\\\\\x00-\x1f\x7f]/', $value) === 1) {
			throw self::refused('a path segment must be a name of 1 to ' . self::MAX_SEGMENT_BYTES . ' bytes');
		}
		return $value;
	}

	/**
	 * The path with its leading slash; `/` for the user folder.
	 * @return non-empty-string
	 */
	public function absolute(): string {
		return '/' . $this->value;
	}

	private static function refused(string $detail): InvalidRequestException {
		return InvalidRequestException::because(Reason::BadPath, $detail);
	}
}
