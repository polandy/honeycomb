<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/**
 * Copies of one photo with the suggested keeper, computed on request and never stored (DUPLICATES-002).
 * @psalm-import-type ListedCopy from DuplicateCopy
 */
final readonly class DuplicateGroup implements \JsonSerializable {
	/**
	 * @param string $id the SHA-256 of the sorted `fileId:etag` list of all its files, comma-separated (ADR 0097)
	 * @param non-empty-list<DuplicateCopy> $copies in lead file id order
	 * @param ?int $keeper the index of the suggested copy, null without one
	 * @param ?string $reason why the group is not clear: `flags-disagree`, `burst-frames`, `raw-differs`, `no-rule`, `other-larger` or `no-capture-time`
	 * @param ?int $savedBytes the bytes of every copy but the keeper and those that stay, null without a keeper
	 * @param list<int> $locked the indices of the copies in a locked folder (DUPLICATES-006)
	 * @param array<int, KeptReason> $kept why a copy stays whatever is kept, by its index (DUPLICATES-006.27)
	 */
	public function __construct(
		public string $id,
		public DuplicateTier $tier,
		public DuplicateStatus $status,
		public ?string $reason,
		public array $copies,
		public ?int $keeper,
		public ?KeeperRule $rule,
		public ?int $savedBytes,
		public array $locked = [],
		public array $kept = [],
	) {
	}

	/**
	 * The group with the copies that stay marked and out of the saving.
	 * @param array<int, KeptReason> $reasons by the copy's lead; one of no copy here is ignored
	 */
	public function withKept(array $reasons): self {
		$kept = array_filter(array_map(static fn (DuplicateCopy $copy): ?KeptReason => $reasons[$copy->lead] ?? null, $this->copies));
		$stays = [...array_keys($kept), ...$this->locked, $this->keeper];
		$goes = array_filter($this->copies, static fn (int $index): bool => !in_array($index, $stays, true), ARRAY_FILTER_USE_KEY);
		$saved = $this->keeper === null ? null : array_sum(array_map(static fn (DuplicateCopy $copy): int => $copy->bytes(), $goes));
		return new self($this->id, $this->tier, $this->status, $this->reason, $this->copies, $this->keeper, $this->rule, $saved, $this->locked, $kept);
	}

	/** @return array{id: string, tier: string, status: string, reason: ?string, keeper: ?int, rule: ?string, savedBytes: ?int, copies: list<ListedCopy>} */
	#[\Override]
	public function jsonSerialize(): array {
		return [
			'id' => $this->id,
			'tier' => $this->tier->value,
			'status' => $this->status->value,
			'reason' => $this->reason,
			'keeper' => $this->keeper,
			'rule' => $this->rule?->value,
			'savedBytes' => $this->savedBytes,
			'copies' => array_map(fn (DuplicateCopy $copy, int $index): array => $copy->listed(KeeperRules::isExport($copy, $this->copies), in_array($index, $this->locked, true), $this->kept[$index] ?? null), $this->copies, array_keys($this->copies)),
		];
	}
}
