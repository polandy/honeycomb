<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\DB\Exception as DbException;
use OCP\Files\GenericFileException;
use OCP\Files\NotPermittedException;
use OCP\IUser;

/** Lists the files of one picked folder from the file cache, cut to the earliest pictures when over the picture limit (ADR 0078, ADR 0080). */
final class ListingService {
	public const METADATA_BATCH = 1_000;

	public function __construct(
		private UserFolderResolver $folders,
		private ListedFiles $files,
		private EntryFactory $entryFactory,
		private RawHeaderBackfill $backfill,
		private int $pictureLimit = Limits::PICTURES,
		private int $listedLimit = Limits::LISTED_FILES,
	) {
	}

	/**
	 * Entries of the folder at `$path` and, with `$subfolders`, of every folder below but hidden and excluded ones, up to the picture limit, the earliest pictures by capture time when over it; `$rules` pair the files into pictures.
	 * @param list<string> $excluded user-relative folder paths
	 * @throws FolderNotFoundException for a foreign, vanished or non-folder path
	 * @throws FolderNotReadableException when the user may not read the folder
	 * @throws ListingTooLargeException when more files than the listed file limit are listed
	 * @throws GenericFileException when the file cache cannot be read
	 */
	public function list(IUser $user, string $path, bool $subfolders, array $excluded = [], ?PairingRules $rules = null): Listing {
		$folder = $this->folders->folder($user, $path);
		$userFolder = $this->folders->userFolder($user);
		try {
			$files = [];
			foreach ($this->files->pages($userFolder, $folder, $subfolders, $excluded) as $page) {
				array_push($files, ...$page);
				if (count($files) > $this->listedLimit) {
					throw new ListingTooLargeException();
				}
			}
			return $this->collect($user, $folder->getId(), $files, $rules ?? PairingRules::defaults());
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		} catch (DbException $e) {
			throw new GenericFileException('The file cache could not be read', 0, $e);
		}
	}

	/** @param list<ListedFile> $files */
	private function collect(IUser $user, int $folderId, array $files, PairingRules $rules): Listing {
		$groups = PictureGroups::of(array_map(static fn (ListedFile $file): string => $file->path, $files), $rules->extensions, $rules->subfolders);
		$total = count($groups);
		$truncated = $total > $this->pictureLimit;
		if ($truncated) {
			$files = $this->earliest($files, $groups);
		}
		$entries = [];
		/** @var array<string, array{path: string, permissions: int}> $folders */
		$folders = [];
		foreach (array_chunk($files, self::METADATA_BATCH) as $batch) {
			array_push($entries, ...$this->entries($user, $batch));
			foreach ($batch as $file) {
				$folders[$file->folder()] ??= ['path' => $file->folder(), 'permissions' => $file->folderPermissions];
			}
		}
		return new Listing($entries, $truncated, array_values($folders), $folderId, $total);
	}

	/**
	 * The files of the picture limit's worth of `$groups` with the earliest capture times, a picture without one by its modification time, ties by path; in listing order (LISTING-001.6).
	 * @param list<ListedFile> $files
	 * @param list<array{members: list<int>, sidecars: list<int>}> $groups
	 * @return list<ListedFile>
	 */
	private function earliest(array $files, array $groups): array {
		$captured = $this->entryFactory->captureTimes(array_map(static fn (ListedFile $file): int => $file->fileId, $files));
		$timeOf = static fn (ListedFile $file): int => $captured[$file->fileId] ?? $file->mtime;
		$times = array_map(static fn (array $group): int => min(array_map(static fn (int $key): int => $timeOf($files[$key]), $group['members']) ?: [0]), $groups);
		$paths = array_map(static fn (array $group): string => $files[$group['members'][0]]->path, $groups);
		$order = array_keys($groups);
		usort($order, static fn (int $a, int $b): int => [$times[$a], $paths[$a]] <=> [$times[$b], $paths[$b]]);
		$kept = [];
		foreach (array_slice($order, 0, $this->pictureLimit) as $index) {
			array_push($kept, ...$groups[$index]['members'], ...$groups[$index]['sidecars']);
		}
		sort($kept);
		return array_map(static fn (int $key): ListedFile => $files[$key], $kept);
	}

	/**
	 * The entries of `$files`, queueing the header read of the user's own RAW files without the key (LISTING-004.14).
	 * @param list<ListedFile> $files
	 * @return list<Entry>
	 */
	private function entries(IUser $user, array $files): array {
		$own = array_values(array_filter($files, static fn (ListedFile $file): bool => $file->own));
		$this->backfill->queueRows($user, array_map(static fn (ListedFile $file): array => ['fileId' => $file->fileId, 'name' => $file->name()], $own));
		return $this->entryFactory->create($files);
	}
}
