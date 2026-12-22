<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureTally;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;
use OCP\Share\IManager as IShareManager;

/** What the confirm of *Delete folder…* names: the photos, pairs, sidecars, other files, subfolders, size, picked photos and shares of a folder (DELETE-007.8, ADR 0118). */
final readonly class FolderContents {
	/** Photo ids read per flag query. */
	private const int FLAG_BATCH = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $folders,
		private FlagStore $flags,
		private IShareManager $shares,
	) {
	}

	/**
	 * The counts of the folder with the id and everything below it.
	 * @return array{photos: int, pairs: int, sidecars: int, others: int, subfolders: int, bytes: int, picked: int, shares: int}
	 * @throws FolderNotFoundException when the id is no folder below the user's files
	 * @throws \OCP\DB\Exception
	 */
	public function count(IUser $user, int $folderId, PairingExtensions $extensions): array {
		$home = $this->folders->userFolder($user);
		$folder = $home->getFirstNodeById($folderId);
		if (!$folder instanceof Folder || $folder->getId() === $home->getId() || $home->getRelativePath($folder->getPath()) === null) {
			throw new FolderNotFoundException("No folder $folderId below the user's files");
		}
		$counts = ['photos' => 0, 'pairs' => 0, 'sidecars' => 0, 'others' => 0, 'subfolders' => 0, 'bytes' => 0, 'picked' => 0, 'shares' => 0];
		$photoIds = [];
		$counts['shares'] = count($this->shares->getSharesInFolder($user->getUID(), $folder->getParent())[$folder->getId()] ?? []);
		$this->walk($user->getUID(), $folder, $extensions, $counts, $photoIds);
		$counts['picked'] = $this->picked($photoIds);
		return $counts;
	}

	/**
	 * Adds the folder's files, subfolders and the user's shares of them to the counts.
	 * @param array{photos: int, pairs: int, sidecars: int, others: int, subfolders: int, bytes: int, picked: int, shares: int} $counts
	 * @param list<int> $photoIds
	 */
	private function walk(string $userId, Folder $folder, PairingExtensions $extensions, array &$counts, array &$photoIds): void {
		$photoNames = [];
		// Nextcloud answers only shallow share lists, so each folder of the walk asks for its children.
		$counts['shares'] += array_sum(array_map('count', $this->shares->getSharesInFolder($userId, $folder)));
		foreach ($folder->getDirectoryListing() as $node) {
			if ($node instanceof Folder) {
				$counts['subfolders']++;
				$this->walk($userId, $node, $extensions, $counts, $photoIds);
			} elseif ($node instanceof File) {
				$counts['bytes'] += (int)$node->getSize();
				if (PhotoFiles::isMedia($node)) {
					$counts['photos']++;
					$photoIds[] = $node->getId();
					$photoNames[] = $node->getName();
				} elseif (PhotoFiles::isSidecar($node)) {
					$counts['sidecars']++;
				} else {
					$counts['others']++;
				}
			}
		}
		$counts['pairs'] += count(array_filter(PictureTally::pictures($photoNames, $extensions), static fn (array $members): bool => count($members) > 1));
	}

	/** @param list<int> $photoIds */
	private function picked(array $photoIds): int {
		$picked = 0;
		foreach (array_chunk($photoIds, self::FLAG_BATCH) as $batch) {
			$picked += count(array_filter($this->flags->find($batch), static fn ($flag): bool => $flag->flag === Flag::Picked));
		}
		return $picked;
	}
}
