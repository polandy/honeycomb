<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\CopyDrafts;
use OCA\Honeycomb\Domain\DuplicateCopy;

/**
 * The pictures of the library folders one look-up needs, each folder read once and only when asked for (DUPLICATES-009).
 * @psalm-import-type CopyFile from DuplicateCopy
 * @psalm-import-type LibraryFile from CopyDrafts
 * @psalm-type Scan = array{drafts: list<non-empty-list<CopyFile>>, files: array<int, LibraryFile>, pictures: array<string, int>}
 */
final class LibraryPictures {
	/** @var array<int, non-empty-list<CopyFile>> the pictures read so far, by lead */
	private array $drafts = [];
	/** @var array<int, LibraryFile> */
	private array $files = [];

	/**
	 * @param array<int, string> $unread the library's folders by id, those read taken out
	 * @param \Closure(array<int, string>): Scan $read reads the pictures of some of them
	 */
	public function __construct(
		private array $unread,
		private \Closure $read,
	) {
	}

	/**
	 * Reads the pictures of the folders among `$folderIds` that lie in the library and were not read yet.
	 * @param array<array-key, int> $folderIds
	 */
	public function need(array $folderIds): void {
		$folders = array_intersect_key($this->unread, array_flip($folderIds));
		if ($folders === []) {
			return;
		}
		$this->unread = array_diff_key($this->unread, $folders);
		$scan = ($this->read)($folders);
		foreach ($scan['drafts'] as $draft) {
			$this->drafts[$draft[0]['fileId']] = $draft;
		}
		$this->files += $scan['files'];
	}

	/** The lead of the picture that holds the photo file `$fileId`, null when no picture read so far does. */
	public function leadOf(int $fileId): ?int {
		foreach ($this->drafts as $lead => $draft) {
			foreach ($draft as $file) {
				if ($file['fileId'] === $fileId && $file['role'] !== DuplicateCopy::SIDECAR) {
					return $lead;
				}
			}
		}
		return null;
	}

	/**
	 * The pictures read so far whose lead is a key of `$leads`.
	 * @param array<int, mixed> $leads
	 * @return list<non-empty-list<CopyFile>>
	 */
	public function drafts(array $leads): array {
		return array_values(array_intersect_key($this->drafts, $leads));
	}

	/** @return array<int, LibraryFile> the files read so far, by id */
	public function files(): array {
		return $this->files;
	}
}
