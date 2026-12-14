<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The first rule that found a library picture, and every picture it found. */
final readonly class MatchResult {
	/** @param list<int> $pictures the picture ids, ascending */
	public function __construct(
		public ?MatchRule $rule,
		public array $pictures,
	) {
	}
}
