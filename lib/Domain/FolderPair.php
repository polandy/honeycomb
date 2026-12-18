<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Two folders that share duplicate groups, with the counts the folder-pair overview shows (DUPLICATES-008, ADR 0119). */
final readonly class FolderPair implements \JsonSerializable {
	/** No folder rule keeps either side. */
	public const string NO_RULE = 'no-rule';
	/** A folder rule keeps one side (DUPLICATES-007). */
	public const string RULE = 'rule';
	/** A side is a selection or slideshow folder, whose copies *Selection folders* handles. */
	public const string SELECTION = 'selection';

	/**
	 * @param array{exact: int, same: int} $tiers
	 * @param ?string $keep the side a folder rule keeps, `a` or `b`
	 */
	public function __construct(
		public FolderPairSide $a,
		public FolderPairSide $b,
		public int $groups,
		public int $savedBytes,
		public array $tiers,
		public int $decide,
		public int $check,
		public int $moreFolders,
		public ?string $keep = null,
	) {
	}

	/** The pair's state for the overview. */
	public function state(): string {
		$locked = [FolderKind::Selection, FolderKind::Slideshow];
		if (in_array($this->a->kind, $locked, true) || in_array($this->b->kind, $locked, true)) {
			return self::SELECTION;
		}
		return $this->keep === null ? self::NO_RULE : self::RULE;
	}

	/** @return array{id: string, groups: int, copies: int, bytes: int, savedBytes: int, tiers: array{exact: int, same: int}, decide: int, check: int, moreFolders: int, state: string, keep: ?string, a: FolderPairSide, b: FolderPairSide} */
	#[\Override]
	public function jsonSerialize(): array {
		return [
			'id' => $this->a->folderId . '-' . $this->b->folderId,
			'groups' => $this->groups,
			'copies' => $this->a->copies + $this->b->copies,
			'bytes' => $this->a->bytes + $this->b->bytes,
			'savedBytes' => $this->savedBytes,
			'tiers' => $this->tiers,
			'decide' => $this->decide,
			'check' => $this->check,
			'moreFolders' => $this->moreFolders,
			'state' => $this->state(),
			'keep' => $this->state() === self::SELECTION ? null : $this->keep,
			'a' => $this->a,
			'b' => $this->b,
		];
	}
}
