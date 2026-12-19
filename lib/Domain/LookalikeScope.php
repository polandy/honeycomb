<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Which folders the similar photos of the look-up come from: the photo's own, its siblings, its parent (DUPLICATES-009, ADR 0123). */
final readonly class LookalikeScope {
	public const string OWN = 'own';
	public const string SIBLINGS = 'siblings';
	public const string PARENT = 'parent';
	private const array WORDS = [self::OWN, self::SIBLINGS, self::PARENT];

	private function __construct(
		public bool $own,
		public bool $siblings,
		public bool $parent,
	) {
	}

	/**
	 * The scope of a comma list of `own`, `siblings` and `parent`, each at most once; all three without one.
	 * @throws InvalidRequestException with `bad-value` for an empty, unknown or repeated word
	 */
	public static function fromRequest(?string $scope): self {
		if ($scope === null) {
			return new self(true, true, true);
		}
		$words = explode(',', $scope);
		if (array_diff($words, self::WORDS) !== [] || count(array_unique($words)) !== count($words)) {
			throw InvalidRequestException::because(Reason::BadValue, 'scope must be a comma list of own, siblings and parent, each once');
		}
		return new self(in_array(self::OWN, $words, true), in_array(self::SIBLINGS, $words, true), in_array(self::PARENT, $words, true));
	}

	/**
	 * The words asked for, in their fixed order.
	 * @return list<string>
	 */
	public function words(): array {
		return array_values(array_filter(self::WORDS, fn (string $word): bool => match ($word) {
			self::OWN => $this->own,
			self::SIBLINGS => $this->siblings,
			default => $this->parent,
		}));
	}
}
