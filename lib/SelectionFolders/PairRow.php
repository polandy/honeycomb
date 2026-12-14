<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** What the match found for one copy picture, and the user's *Exclude* and *Not a copy* (ADR 0104 `pairs`). */
final readonly class PairRow {
	public const string PIXELS_EQUAL = 'equal';
	public const string PIXELS_DIFFER = 'differ';
	public const string NOT_COMPARABLE = 'not-comparable';

	/** @param list<int> $originals the picture ids the rule found */
	public function __construct(
		public int $copyId,
		public int $folderId,
		public string $scanId,
		public ?MatchRule $rule,
		public array $originals,
		public ?string $pixels,
		public bool $excluded = false,
		public bool $notACopy = false,
	) {
	}
}
