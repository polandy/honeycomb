<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCP\Files\Folder;

/** A file cache in memory: the library folders below any root, their photo files and the decision rows per user. */
final class FakeLibraryFiles implements LibraryFiles {
	/** @var list<LibraryFolder> */
	public array $folders = [];
	/** @var list<array{fileId: int, parent: int, name: string, size: int, mtime: int}> */
	public array $photos = [];
	/** @var list<array{fileId: int, parent: int, name: string, size: int, etag: string}> */
	public array $hashable = [];
	/** @var list<array{fileId: int, parent: int, name: string, size: int, etag: string}> */
	public array $sidecars = [];
	/** @var array<string, list<array{parent: int, name: string, flag: ?string, updatedAt: ?int, doneSeries: bool}>> */
	public array $decisions = [];
	/** @var list<int> The folders that hold a rejected file. */
	public array $rejected = [];
	/** @var list<int> Every photo below any root, hidden and denied ones too. */
	public array $everyPhoto = [];
	/** @var list<list<int>> The folder ids of each `rejectedFolders()` call. */
	public array $rejectedCalls = [];
	/** @var list<list<int>> The folder ids of each `photoFiles()` call. */
	public array $photoCalls = [];
	/** @var list<list<int>> The folder ids of each `hashFiles()` and `sidecarFiles()` call. */
	public array $hashCalls = [];

	#[\Override]
	public function folders(Folder $root): array {
		return $this->folders;
	}

	#[\Override]
	public function photoFiles(array $folderIds): array {
		$this->photoCalls[] = $folderIds;
		return array_values(array_filter($this->photos, static fn (array $photo): bool => in_array($photo['parent'], $folderIds, true)));
	}

	#[\Override]
	public function hashFiles(array $folderIds): array {
		$this->hashCalls[] = $folderIds;
		return array_values(array_filter($this->hashable, static fn (array $file): bool => in_array($file['parent'], $folderIds, true)));
	}

	#[\Override]
	public function sidecarFiles(array $folderIds): array {
		$this->hashCalls[] = $folderIds;
		return array_values(array_filter($this->sidecars, static fn (array $file): bool => in_array($file['parent'], $folderIds, true)));
	}

	#[\Override]
	public function fileCounts(array $folderIds): array {
		$parents = array_column([...$this->hashable, ...$this->sidecars], 'parent');
		return array_intersect_key(array_count_values($parents), array_flip($folderIds));
	}

	#[\Override]
	public function everyPhotoBelow(Folder $root): array {
		return $this->everyPhoto;
	}

	#[\Override]
	public function decisionRows(string $userId, array $folderIds): array {
		return array_values(array_filter($this->decisions[$userId] ?? [], static fn (array $row): bool => in_array($row['parent'], $folderIds, true)));
	}

	#[\Override]
	public function rejectedFolders(array $folderIds): array {
		$this->rejectedCalls[] = $folderIds;
		return array_values(array_intersect($folderIds, $this->rejected));
	}
}
