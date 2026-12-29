<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\SelectionFolders\CopyListing;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\LibraryBlock;
use OCA\Honeycomb\SelectionFolders\LibraryTooLargeException;
use OCA\Honeycomb\SelectionFolders\ScanListing;
use OCA\Honeycomb\SelectionFolders\SearchLevels;
use OCP\IUser;

/** One picture per file; what a later read finds is kept in `FakePhotoReader::$contents` through `$facts`. */
final class FakeScanListing implements ScanListing {
	/** @var array<int, string> path by folder id */
	public array $folders = [];
	/** @var array<int, FileRow> */
	public array $copies = [];
	/** @var array<int, FileRow> */
	public array $library = [];
	/** @var array<int, array{ids: DocumentIds, exif: ?ExifKey, hash: string, pixel: ?string}> what reading each file finds */
	public static array $facts = [];
	/** @var list<list<int>> */
	public array $excludedCalls = [];
	/** @var list<\WeakReference<FileRow>> the rows of the last block listed */
	private array $lastBlock = [];
	/** The most rows of a block still held when the next one is listed. */
	public int $mostKept = 0;
	/** The most library rows one call answered. */
	private int $largestLoad = 0;
	/** What happens elsewhere during the next listing of the copies. */
	public ?\Closure $meanwhile = null;
	/** @var ?\Closure(): void called while the library is listed */
	public ?\Closure $whileListing = null;

	public function __construct() {
		self::$facts = [];
	}

	public function addCopy(int $folderId, int $fileId, string $path, string $hash, DocumentIds $ids = new DocumentIds(), ?ExifKey $exif = null, ?string $pixel = 'px', string $etag = 'e'): void {
		$this->copies[$fileId] = FileRow::listed($fileId, FileRow::COPY, $fileId, $folderId, $path, 10, $etag . $fileId, FileRow::RENDERED);
		self::$facts[$fileId] = ['ids' => $ids, 'exif' => $exif, 'hash' => $hash, 'pixel' => $pixel];
	}

	public function addLibrary(int $fileId, string $path, string $hash, DocumentIds $ids = new DocumentIds(), ?ExifKey $exif = null, ?string $pixel = 'px'): void {
		$this->library[$fileId] = FileRow::listed($fileId, FileRow::LIBRARY, $fileId, null, $path, 10, 'e' . $fileId, FileRow::RENDERED);
		self::$facts[$fileId] = ['ids' => $ids, 'exif' => $exif, 'hash' => $hash, 'pixel' => $pixel];
	}

	#[\Override]
	public function folders(IUser $user, array $folderIds): array {
		$paths = [];
		foreach ($folderIds as $folderId) {
			if (!isset($this->folders[$folderId])) {
				throw InvalidRequestException::because(Reason::BadFileId, "no folder $folderId");
			}
			$paths[$folderId] = $this->folders[$folderId];
		}
		return $paths;
	}

	#[\Override]
	public function copies(IUser $user, array $folders, ?int $limit = null): CopyListing {
		[$meanwhile, $this->meanwhile] = [$this->meanwhile, null];
		if ($meanwhile !== null) {
			$meanwhile();
		}
		$rows = array_values(array_filter($this->copies, static fn (FileRow $row): bool => isset($folders[(int)$row->folderId])));
		if ($limit !== null && count($rows) > $limit) {
			throw new LibraryTooLargeException('too many copies');
		}
		return new CopyListing($rows, array_keys($folders));
	}

	#[\Override]
	public function library(IUser $user, array $excludedFolderIds): array {
		$this->excludedCalls[] = $excludedFolderIds;
		if ($this->whileListing !== null) {
			($this->whileListing)();
		}
		$this->largestLoad = max($this->largestLoad, count($this->library));
		return array_values($this->library);
	}

	#[\Override]
	public function blocks(IUser $user, array $excludedFolderIds, array $folders, int $files): array {
		$this->excludedCalls[] = $excludedFolderIds;
		$counts = array_count_values(array_map(static fn (FileRow $row): string => dirname($row->path), array_values($this->library)));
		$paths = array_keys($counts);
		return LibraryBlock::pack(SearchLevels::outward($paths, $folders), array_values($counts), $files);
	}

	#[\Override]
	public function blockRows(IUser $user, LibraryBlock $block): array {
		$this->mostKept = max($this->mostKept, count(array_filter($this->lastBlock, static fn (\WeakReference $row): bool => $row->get() !== null)));
		$rows = [];
		foreach ($block->folders as $folder) {
			foreach ($this->library as $row) {
				if (dirname($row->path) === $folder) {
					$rows[] = clone $row;
				}
			}
		}
		$this->lastBlock = array_map(\WeakReference::create(...), $rows);
		$this->largestLoad = max($this->largestLoad, count($rows));
		return $rows;
	}

	/** The most library rows one call answered since the last look. */
	public function takeLargestLoad(): int {
		[$largest, $this->largestLoad] = [$this->largestLoad, 0];
		return $largest;
	}
}
