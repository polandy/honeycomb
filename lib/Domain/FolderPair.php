<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Two folders that share duplicate groups, with the counts the folder-pair overview shows (DUPLICATES-008, ADR 0119). */
final readonly class FolderPair implements \JsonSerializable {
	/** No pair rule yet; the rule adds its own state in a later step. */
	public const string NO_RULE = 'no-rule';
	/** A side is a selection or slideshow folder, whose copies *Selection folders* handles. */
	public const string SELECTION = 'selection';

	/** @param array{exact: int, same: int} $tiers */
	public function __construct(
		public FolderPairSide $a,
		public FolderPairSide $b,
		public int $groups,
		public int $savedBytes,
		public array $tiers,
		public int $decide,
		public int $check,
		public int $moreFolders,
	) {
	}

	/** The pair's state for the overview. */
	public function state(): string {
		$locked = [FolderKind::Selection, FolderKind::Slideshow];
		return in_array($this->a->kind, $locked, true) || in_array($this->b->kind, $locked, true) ? self::SELECTION : self::NO_RULE;
	}

	/** @return array{id: string, groups: int, copies: int, bytes: int, savedBytes: int, tiers: array{exact: int, same: int}, decide: int, check: int, moreFolders: int, state: string, a: FolderPairSide, b: FolderPairSide} */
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
			'a' => $this->a,
			'b' => $this->b,
		];
	}
}
