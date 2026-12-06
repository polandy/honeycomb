<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\ListedFile;

/** The listed files read so far: every id and path, and the files themselves while the set is small enough to hold (LISTING-001.25). */
final class ListedRows {
	/** @var list<int> */
	public array $ids = [];
	/** @var list<string> */
	public array $paths = [];
	/** @var ?list<ListedFile> null once the set is too large to hold */
	public ?array $held = [];

	public function __construct(
		private int $listedLimit,
	) {
	}

	/**
	 * @param list<ListedFile> $page
	 * @throws ListingTooLargeException when more files than the listed file limit are listed
	 */
	public function add(array $page): void {
		foreach ($page as $file) {
			$this->ids[] = $file->fileId;
			$this->paths[] = $file->path;
		}
		if (count($this->ids) > $this->listedLimit) {
			throw new ListingTooLargeException();
		}
		if ($this->held === null) {
			return;
		}
		array_push($this->held, ...$page);
		if (count($this->held) > Limits::HELD_FILES) {
			$this->held = null;
		}
	}
}
