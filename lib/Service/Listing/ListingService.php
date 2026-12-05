<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Listing;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotPermittedException;
use OCP\IUser;

/** Lists the files of one picked folder from the file cache, cut to the earliest pictures when over the picture limit (ADR 0078). */
final class ListingService {
	public const METADATA_BATCH = 1_000;

	public function __construct(
		private UserFolderResolver $folders,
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
	 */
	public function list(IUser $user, string $path, bool $subfolders, array $excluded = [], ?PairingRules $rules = null): Listing {
		$folder = $this->folders->folder($user, $path);
		$userFolder = $this->folders->userFolder($user);
		try {
			return $this->collect($user, $userFolder, $folder, $subfolders ? $this->walkBelow($userFolder, $folder, array_flip($excluded)) : $folder->getDirectoryListing(), $rules ?? PairingRules::defaults());
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		}
	}

	/** @param iterable<Node> $nodes */
	private function collect(IUser $user, Folder $userFolder, Folder $folder, iterable $nodes, PairingRules $rules): Listing {
		$files = [];
		foreach ($nodes as $node) {
			if ($this->isListed($folder, $node)) {
				$files[] = $node;
				if (count($files) > $this->listedLimit) {
					throw new ListingTooLargeException();
				}
			}
		}
		$groups = PictureGroups::of(array_map(static fn (File $file): string => $file->getPath(), $files), $rules->extensions, $rules->subfolders);
		$total = count($groups);
		$truncated = $total > $this->pictureLimit;
		if ($truncated) {
			$files = $this->earliest($files, $groups);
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
		return new Listing($entries, $truncated, array_values($folders), $folder->getId(), $total);
	}

	/**
	 * The files of the picture limit's worth of `$groups` with the earliest capture times, a picture without one by its modification time, ties by path; in walk order (LISTING-001.6).
	 * @param list<File> $files
	 * @param list<array{members: list<int>, sidecars: list<int>}> $groups
	 * @return list<File>
	 */
	private function earliest(array $files, array $groups): array {
		$captured = $this->entryFactory->captureTimes($files);
		$times = array_map(static fn (array $group): int => min(array_map(static fn (int $key): int => $captured[$files[$key]->getId()] ?? $files[$key]->getMTime(), $group['members']) ?: [0]), $groups);
		$paths = array_map(static fn (array $group): string => $files[$group['members'][0]]->getPath(), $groups);
		$order = array_keys($groups);
		usort($order, static fn (int $a, int $b): int => [$times[$a], $paths[$a]] <=> [$times[$b], $paths[$b]]);
		$kept = [];
		foreach (array_slice($order, 0, $this->pictureLimit) as $index) {
			array_push($kept, ...$groups[$index]['members'], ...$groups[$index]['sidecars']);
		}
		sort($kept);
		return array_map(static fn (int $key): File => $files[$key], $kept);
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
