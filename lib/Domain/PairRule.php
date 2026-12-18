<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One stored folder rule by folder file ids: a pair rule, or a migrated rule over every partner (ADR 0121). */
final readonly class PairRule {
	/** The partner of a migrated rule: the folder wins over every other folder. */
	public const int EVERY_PARTNER = 0;

	/**
	 * @param int $folderId the lower folder id of a pair, the kept folder of a migrated rule
	 * @param int $partnerId the higher folder id of a pair, `EVERY_PARTNER` for a migrated rule
	 * @param ?int $keepId the kept folder, null for *Decide per group*
	 * @param int $position the place in the old list of a migrated rule
	 */
	public function __construct(
		public int $folderId,
		public int $partnerId,
		public ?int $keepId,
		public int $position,
	) {
	}

	/** The rule of the pair of two folders, keeping `$keepId` or none. */
	public static function pair(int $one, int $other, ?int $keepId): self {
		return new self(min($one, $other), max($one, $other), $keepId, 0);
	}

	/** Whether the rule names a folder over every partner. */
	public function isMigrated(): bool {
		return $this->partnerId === self::EVERY_PARTNER;
	}
}
