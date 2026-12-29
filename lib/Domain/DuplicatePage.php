<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One page of the duplicate groups with the number of all of them (DUPLICATES-002.14, ADR 0110). */
final readonly class DuplicatePage implements \JsonSerializable {
	/** The most groups one page holds, and the default. */
	public const int MAX_LIMIT = 500;

	/**
	 * @param list<DuplicateGroup> $groups
	 * @param int $total the groups of the whole list
	 */
	private function __construct(
		public array $groups,
		public int $total,
	) {
	}

	/**
	 * The page of `$groups` from `$offset` on, at most `$limit` groups.
	 * @param list<DuplicateGroup> $groups
	 * @throws InvalidRequestException when `$offset` is negative or `$limit` lies outside 1 to MAX_LIMIT
	 */
	public static function of(array $groups, int $offset, int $limit): self {
		self::check($offset, $limit);
		return new self(array_slice($groups, $offset, $limit), count($groups));
	}

	/**
	 * Refuses a window no page has, before the groups are computed.
	 * @throws InvalidRequestException when `$offset` is negative or `$limit` lies outside 1 to MAX_LIMIT
	 */
	public static function check(int $offset, int $limit): void {
		if ($offset < 0 || $limit < 1 || $limit > self::MAX_LIMIT) {
			throw InvalidRequestException::because(Reason::BadValue, 'offset must be at least 0 and limit 1 to ' . self::MAX_LIMIT);
		}
	}

	/**
	 * The copies of the page's groups.
	 * @return list<DuplicateCopy>
	 */
	public function copies(): array {
		return array_merge(...array_map(static fn (DuplicateGroup $group): array => $group->copies, $this->groups));
	}

	/**
	 * The page with the copies that stay marked (DUPLICATES-006.27).
	 * @param array<int, KeptReason> $reasons by the copy's lead
	 */
	public function withKept(array $reasons): self {
		return new self(array_map(static fn (DuplicateGroup $group): DuplicateGroup => $group->withKept($reasons), $this->groups), $this->total);
	}

	/** @return array{groups: list<DuplicateGroup>, total: int} */
	#[\Override]
	public function jsonSerialize(): array {
		return ['groups' => $this->groups, 'total' => $this->total];
	}
}
