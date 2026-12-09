<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchRow;
use OCA\Honeycomb\Domain\Store\SearchRows;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Storage\IStorage;
use OCP\Files\StorageNotAvailableException;

/** Reads the folders and listed files a search walks from the file cache, one folder batch at a time (SEARCH-004, ADR 0083). */
final class FileCacheSearch implements SearchRows {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private FileCacheTree $tree,
	) {
	}

	/** @return list<SearchFolder> */
	#[\Override]
	public function folders(Folder $userFolder, Folder $start): array {
		['uid' => $uid, 'keep' => $keep] = $this->tree->owner($userFolder);
		$mounts = $this->tree->mountsIn($start, true);
		$locations = $this->tree->locations([$start->getId(), ...array_map(static fn (IMountPoint $mount): int => $mount->getStorageRootId(), $mounts)]);
		$picked = $this->tree->start($userFolder, $start, $locations, $uid);
		if ($picked === null) {
			return [];
		}
		$mountPoints = [];
		foreach ($mounts as $mount) {
			$mountPoints[(string)$userFolder->getRelativePath(rtrim($mount->getMountPoint(), '/'))] = true;
		}
		$allowed = [$picked->at => $picked->permissions];
		$denied = [];
		$found = self::readable($this->tree->folders($picked, [], $mountPoints, $keep, $allowed, $denied));
		foreach ($mounts as $mount) {
			$at = $userFolder->getRelativePath(rtrim($mount->getMountPoint(), '/'));
			$location = $locations[$mount->getStorageRootId()] ?? null;
			if ($at === null || !isset($allowed[dirname($at)]) || str_starts_with(basename($at), '.') || ($location !== null && !$location['folder'])) {
				continue;
			}
			if ($location === null || !self::available($mount->getStorage())) {
				$found[] = new SearchFolder($mount->getStorageRootId(), $at, SearchFolder::UNAVAILABLE);
				continue;
			}
			try {
				$subtree = $this->tree->mounted($userFolder, $mount, $locations, $allowed, [], $keep, $uid, true);
			} catch (StorageNotAvailableException) {
				$found[] = new SearchFolder($mount->getStorageRootId(), $at, SearchFolder::UNAVAILABLE);
				continue;
			}
			if ($subtree === null) {
				$found[] = new SearchFolder($mount->getStorageRootId(), $at, SearchFolder::NOT_READABLE);
				continue;
			}
			array_push($found, ...self::readable($this->tree->folders($subtree, [], $mountPoints, $keep, $allowed, $denied)));
		}
		foreach ($denied as $path) {
			$found[] = new SearchFolder(0, $path, SearchFolder::NOT_READABLE);
		}
		return $found;
	}

	/** @return array<int, int> */
	#[\Override]
	public function counts(array $folderIds): array {
		$query = $this->inFolders($folderIds);
		$query->select('parent')->selectAlias($query->func()->count('fileid'), 'files')->groupBy('parent');
		$counts = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			$counts[(int)$row['parent']] = (int)$row['files'];
		}
		$result->closeCursor();
		return $counts;
	}

	/** @return list<SearchRow> */
	#[\Override]
	public function files(array $folderIds): array {
		return $this->rows($this->inFolders($folderIds));
	}

	/** @return list<SearchRow> */
	#[\Override]
	public function filesAfter(int $folderId, string $after, int $limit): array {
		$query = $this->inFolders([$folderId]);
		$query->andWhere($query->expr()->gt('name', $query->createNamedParameter($after)))
			->orderBy('name')->setMaxResults($limit);
		return $this->rows($query);
	}

	/**
	 * The listed rows of the folders `$folderIds`, hidden files left out.
	 * @param list<int> $folderIds
	 */
	private function inFolders(array $folderIds): IQueryBuilder {
		$query = $this->tree->listedRows();
		return $query->andWhere($query->expr()->in('parent', $query->createNamedParameter($folderIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($query->expr()->notLike('name', $query->createNamedParameter('.%')));
	}

	/** @return list<SearchRow> */
	private function rows(IQueryBuilder $query): array {
		$rows = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			$rows[] = new SearchRow((int)$row['fileid'], (int)$row['parent'], basename((string)$row['path']), (int)$row['size'], (int)$row['mtime'], (string)$row['etag'], $this->tree->mime((int)$row['mimetype']));
		}
		$result->closeCursor();
		return $rows;
	}

	/**
	 * @param array<int, array{permissions: int, path: string}> $folders
	 * @return list<SearchFolder>
	 */
	private static function readable(array $folders): array {
		$found = [];
		foreach ($folders as $id => $folder) {
			$found[] = new SearchFolder($id, $folder['path'], null, $folder['permissions']);
		}
		return $found;
	}

	/** Whether the storage of a mount can be read now; an external storage that is down says so without being touched. */
	private static function available(?IStorage $storage): bool {
		if ($storage === null) {
			return false;
		}
		try {
			return ($storage->getAvailability()['available'] ?? true) !== false;
		} catch (StorageNotAvailableException) {
			return false;
		}
	}
}
