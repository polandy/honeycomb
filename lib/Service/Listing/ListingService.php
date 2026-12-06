<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\CutGroups;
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
			$files = $this->earliest($files, $rules);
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
	 * The files of the groups of one base name with the earliest capture times, a group without one last, ties by folder and base name, up to the first group that would pass the picture limit; in listing order (LISTING-001.24).
	 * @param list<ListedFile> $files
	 * @return list<ListedFile>
	 */
	private function earliest(array $files, PairingRules $rules): array {
		$captured = $this->entryFactory->captureTimes(array_map(static fn (ListedFile $file): int => $file->fileId, $files));
		$groups = CutGroups::of(array_map(static fn (ListedFile $file): string => $file->path, $files), $rules->extensions, $rules->subfolders);
		$times = array_map(static fn (ListedFile $file): ?int => $captured[$file->fileId] ?? null, $files);
		$sortKeys = array_map(static fn (array $group): array => self::sortKey($group, $times), $groups);
		$order = array_keys($groups);
		usort($order, static fn (int $a, int $b): int => $sortKeys[$a] <=> $sortKeys[$b]);
		$kept = [];
		$pictures = 0;
		foreach ($order as $index) {
			$pictures += $groups[$index]['pictures'];
			if ($pictures > $this->pictureLimit) {
				break;
			}
			array_push($kept, ...$groups[$index]['keys']);
		}
		sort($kept);
		return array_map(static fn (int $key): ListedFile => $files[$key], $kept);
	}

	/**
	 * A group without a capture time after every group with one, then by its earliest, folder and base name.
	 * @param array{keys: list<int>, pictures: int, folder: string, base: string} $group
	 * @param list<?int> $times the capture time of each listed file
	 * @return array{bool, int, string, string}
	 */
	private static function sortKey(array $group, array $times): array {
		$known = array_values(array_filter(array_map(static fn (int $key): ?int => $times[$key], $group['keys']), static fn (?int $time): bool => $time !== null));
		return [$known === [], $known === [] ? 0 : min($known), $group['folder'], $group['base']];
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
