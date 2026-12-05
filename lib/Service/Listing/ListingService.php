<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotPermittedException;
use OCP\IUser;

/** Lists the files of one picked folder from the file cache: members and sidecars, unpaired. */
final class ListingService {
	public const METADATA_BATCH = 1_000;

	public function __construct(
		private UserFolderResolver $folders,
		private EntryFactory $entryFactory,
		private RawHeaderBackfill $backfill,
		private int $entryLimit = Limits::ENTRIES,
		private int $listedLimit = Limits::LISTED_FILES,
	) {
	}

	/**
	 * Entries of the folder at `$path` and, with `$subfolders`, of every folder below but hidden and excluded ones, up to the entry limit, the earliest by capture time when over it.
	 * @param list<string> $excluded user-relative folder paths
	 * @throws FolderNotFoundException for a foreign, vanished or non-folder path
	 * @throws FolderNotReadableException when the user may not read the folder
	 * @throws ListingTooLargeException when more files than the listed file limit are listed
	 */
	public function list(IUser $user, string $path, bool $subfolders, array $excluded = []): Listing {
		$folder = $this->folders->folder($user, $path);
		$userFolder = $this->folders->userFolder($user);
		try {
			return $this->collect($user, $userFolder, $folder, $subfolders ? $this->walkBelow($userFolder, $folder, array_flip($excluded)) : $folder->getDirectoryListing());
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		}
	}

	/** @param iterable<Node> $nodes */
	private function collect(IUser $user, Folder $userFolder, Folder $folder, iterable $nodes): Listing {
		$files = [];
		foreach ($nodes as $node) {
			if ($this->isListed($folder, $node)) {
				$files[] = $node;
				if (count($files) > $this->listedLimit) {
					throw new ListingTooLargeException();
				}
			}
		}
		$truncated = count($files) > $this->entryLimit;
		if ($truncated) {
			$files = $this->earliest($files);
		}
		$entries = [];
		/** @var array<string, array{path: string, permissions: int}> $folders */
		$folders = [];
		foreach (array_chunk($files, self::METADATA_BATCH) as $batch) {
			array_push($entries, ...$this->entries($user, $userFolder, $batch));
			foreach ($batch as $file) {
				$folders[dirname($file->getPath())] ??= $this->folderOf($userFolder, $file);
			}
		}
		return new Listing($entries, $truncated, array_values($folders), $folder->getId());
	}

	/**
	 * The entry limit's worth of `$files` with the earliest capture times, a file without one last, ties by path; in walk order (LISTING-001.6).
	 * @param list<File> $files
	 * @return list<File>
	 */
	private function earliest(array $files): array {
		$times = $this->entryFactory->captureTimes($files);
		$order = array_keys($files);
		usort($order, static fn (int $a, int $b): int => [$times[$files[$a]->getId()] ?? PHP_INT_MAX, $files[$a]->getPath()] <=> [$times[$files[$b]->getId()] ?? PHP_INT_MAX, $files[$b]->getPath()]);
		$kept = array_slice($order, 0, $this->entryLimit);
		sort($kept);
		return array_map(static fn (int $index): File => $files[$index], $kept);
	}

	/**
	 * The entries of `$files`, queueing the header read of their RAW files without the key (LISTING-004.14).
	 * @param list<File> $files
	 * @return list<Entry>
	 */
	private function entries(IUser $user, Folder $userFolder, array $files): array {
		$this->backfill->queueFiles($user, $files);
		return $this->entryFactory->create($userFolder, $files);
	}

	/**
	 * The folder of the node by its path and the user's permissions on it (LISTING-001.19).
	 * @return array{path: string, permissions: int}
	 */
	private function folderOf(Folder $userFolder, File $node): array {
		$path = $userFolder->getRelativePath(dirname($node->getPath())) ?? '/';
		return ['path' => $path, 'permissions' => $node->getParent()->getPermissions()];
	}

	/** @psalm-assert-if-true File $node */
	private function isListed(Folder $folder, Node $node): bool {
		if (!$node instanceof File) {
			return false;
		}
		$relative = $folder->getRelativePath($node->getPath());
		if ($relative === null || preg_match('#/\.#', $relative) === 1) {
			return false;
		}
		return PhotoFiles::isListedType($node);
	}

	/**
	 * The files of `$folder` and below, depth first; hidden, excluded and unreadable folders are never opened.
	 * @param array<string, int> $excluded user-relative folder paths as keys
	 * @return \Generator<Node>
	 */
	private function walkBelow(Folder $userFolder, Folder $folder, array $excluded): \Generator {
		$pending = [$folder];
		while (($current = array_pop($pending)) !== null) {
			$subfolders = [];
			foreach ($current->getDirectoryListing() as $node) {
				if (!$node instanceof Folder) {
					yield $node;
				} elseif (!str_starts_with($node->getName(), '.') && $node->isReadable() && !isset($excluded[(string)$userFolder->getRelativePath($node->getPath())])) {
					$subfolders[] = $node;
				}
			}
			array_push($pending, ...array_reverse($subfolders));
		}
	}
}
