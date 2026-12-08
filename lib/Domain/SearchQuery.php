<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The words of a photo search: case-folded, all of them must occur in a base name (SEARCH-001). */
final readonly class SearchQuery {
	public const int MIN_LENGTH = 2;
	public const int MAX_LENGTH = 200;

	/** @param non-empty-list<string> $words */
	private function __construct(
		public array $words,
	) {
	}

	/**
	 * The query of the trimmed text `$q`.
	 * @throws InvalidRequestException with `bad-value` for fewer than 2 or more than 200 characters
	 */
	public static function fromRequest(string $q): self {
		$text = trim($q);
		$length = mb_strlen($text);
		if ($length < self::MIN_LENGTH || $length > self::MAX_LENGTH || !mb_check_encoding($text, 'UTF-8')) {
			throw InvalidRequestException::because(Reason::BadValue, 'q must have 2 to 200 characters');
		}
		$words = preg_split('/\s+/u', mb_strtolower($text)) ?: [mb_strtolower($text)];
		return new self($words);
	}

	/** Whether every word occurs in `$name`, case-folded. */
	public function matches(string $name): bool {
		$folded = mb_strtolower($name);
		foreach ($this->words as $word) {
			if (!str_contains($folded, $word)) {
				return false;
			}
		}
		return true;
	}
}
