<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One page of the folder pairs with the number of all of them, paged as the groups are (DUPLICATES-008.18, ADR 0110). */
final readonly class FolderPairPage implements \JsonSerializable {
	/**
	 * @param list<FolderPair> $pairs
	 * @param int $total the pairs of the whole list
	 */
	private function __construct(
		public array $pairs,
		public int $total,
	) {
	}

	/**
	 * The page of `$pairs` from `$offset` on, at most `$limit` pairs.
	 * @param list<FolderPair> $pairs
	 * @throws InvalidRequestException when the window is one no page has (DuplicatePage::check)
	 */
	public static function of(array $pairs, int $offset, int $limit): self {
		DuplicatePage::check($offset, $limit);
		return new self(array_slice($pairs, $offset, $limit), count($pairs));
	}

	/** @return array{pairs: list<FolderPair>, total: int} */
	#[\Override]
	public function jsonSerialize(): array {
		return ['pairs' => $this->pairs, 'total' => $this->total];
	}
}
