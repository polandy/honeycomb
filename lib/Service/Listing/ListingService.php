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

/** Lists the files of one picked folder from the file cache, cut to the earliest pictures when over the picture limit (ADR 0082, ADR 0083). */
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
			$rows = new ListedRows($this->listedLimit);
			foreach ($this->files->pages($userFolder, $folder, $subfolders, $excluded) as $page) {
				$rows->add($page);
			}
			return $this->collect($user, $folder->getId(), $rows, fn (): iterable => $this->files->pages($userFolder, $folder, $subfolders, $excluded), $rules ?? PairingRules::defaults());
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		} catch (DbException $e) {
			throw new GenericFileException('The file cache could not be read', 0, $e);
		}
	}

	/** @param \Closure(): iterable<int, list<ListedFile>> $pages reads the set again, in the same order */
	private function collect(IUser $user, int $folderId, ListedRows $rows, \Closure $pages, PairingRules $rules): Listing {
		$total = count(PictureGroups::of($rows->paths, $rules->extensions, $rules->subfolders));
		$truncated = $total > $this->pictureLimit;
		$kept = $truncated ? $this->earliest($rows, $rules) : null;
		$held = $rows->held;
		if ($held !== null) {
			$files = $kept === null ? $held : array_map(static fn (int $key): ListedFile => $held[$key], $kept);
		} else {
			$files = $this->reread($pages(), $kept, $rows->ids);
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
	 * The files of `$pages` at the listing positions `$keys`, all of them for null, in listing order.
	 * @param iterable<int, list<ListedFile>> $pages
	 * @param ?list<int> $keys
	 * @param list<int> $ids the file ids at those positions when first read; a position holding another file is left out
	 * @return list<ListedFile>
	 */
	private function reread(iterable $pages, ?array $keys, array $ids): array {
		$wanted = $keys === null ? null : array_flip($keys);
		$files = [];
		$position = 0;
		foreach ($pages as $page) {
			foreach ($page as $file) {
				if ($wanted === null || (isset($wanted[$position]) && ($ids[$position] ?? null) === $file->fileId)) {
					$files[] = $file;
				}
				$position++;
			}
		}
		return $files;
	}

	/**
	 * The listing positions of the groups of one base name with the earliest capture times, a group without one last, ties by folder and base name, up to the first group that would pass the picture limit, sorted (LISTING-001.24).
	 * @return list<int>
	 */
	private function earliest(ListedRows $rows, PairingRules $rules): array {
		$captured = $this->entryFactory->captureTimes($rows->ids);
		$groups = CutGroups::of($rows->paths, $rules->extensions, $rules->subfolders);
		$times = array_map(static fn (int $fileId): ?int => $captured[$fileId] ?? null, $rows->ids);
		unset($captured);
		$unknown = $earliest = $folders = $bases = [];
		foreach ($groups as $group) {
			$known = [];
			foreach ($group['keys'] as $key) {
				if ($times[$key] !== null) {
					$known[] = $times[$key];
				}
			}
			$unknown[] = $known === [];
			$earliest[] = $known === [] ? 0 : min($known);
			$folders[] = $group['folder'];
			$bases[] = $group['base'];
		}
		unset($times);
		$order = array_keys($groups);
		array_multisort($unknown, $earliest, $folders, $bases, $order);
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
		return $kept;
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
