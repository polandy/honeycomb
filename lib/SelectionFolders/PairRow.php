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

	/**
	 * The pixel comparison as far as its hashes still prove it: *equal* counts only while the copy has a pixel hash of the current format (SELFOLDERS-002.47).
	 * @param list<FileRow> $copyRows the files of the copy picture
	 */
	public function provenPixels(array $copyRows): ?string {
		$hashed = array_filter($copyRows, static fn (FileRow $row): bool => $row->pixelHash !== null && $row->hasPixelHash() && !$row->isPixelTryOpen());
		return $this->pixels === self::PIXELS_EQUAL && $hashed === [] ? self::NOT_COMPARABLE : $this->pixels;
	}
}
