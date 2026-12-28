<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountPoint;

/** Reads the listed files of a folder set from the file cache, per storage a page at a time by file id (ADR 0083). */
final class FileCacheListing implements ListedFiles {
	/** Rows per keyset page. */
	public const int PAGE = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private FileCacheTree $tree,
	) {
	}

	/** @return \Generator<int, list<ListedFile>> */
	#[\Override]
	public function pages(Folder $userFolder, Folder $folder, bool $subfolders, array $excluded): \Generator {
		['uid' => $uid, 'keep' => $keep] = $this->tree->owner($userFolder);
		$mounts = $this->tree->mountsIn($folder, $subfolders);
		$locations = $this->tree->locations([$folder->getId(), ...array_map(static fn (IMountPoint $mount): int => $mount->getStorageRootId(), $mounts)]);
		$picked = $this->tree->start($userFolder, $folder, $locations, $uid);
		if ($picked === null) {
			return;
		}
		$mountPoints = [];
		foreach ($mounts as $mount) {
			$mountPoints[(string)$userFolder->getRelativePath(rtrim($mount->getMountPoint(), '/'))] = true;
		}
		/** @var array<string, int> $allowed the user's permissions on each folder to read, by path below the user's files */
		$allowed = [$picked->at => $picked->permissions];
		yield from $this->filesOf($picked, $subfolders ? $this->tree->folders($picked, $excluded, $mountPoints, $keep, $allowed) : [$picked->rootId => ['permissions' => $picked->permissions, 'path' => $picked->at]], $subfolders);
		foreach ($mounts as $mount) {
			$subtree = $this->tree->mounted($userFolder, $mount, $locations, $allowed, $excluded, $keep, $uid, $subfolders);
			if ($subtree !== null) {
				yield from $this->filesOf($subtree, $subtree->isFile ? [] : $this->tree->folders($subtree, $excluded, $mountPoints, $keep, $allowed), $subfolders);
			}
		}
	}

	/**
	 * The listed files of `$subtree` in folders of `$folders`, by file id a page at a time.
	 * @param array<int, array{permissions: int, path: string}> $folders the folders to read, by file id
	 * @return \Generator<int, list<ListedFile>>
	 */
	private function filesOf(CacheSubtree $subtree, array $folders, bool $subfolders): \Generator {
		$after = 0;
		do {
			$query = $this->tree->listedRows();
			if ($subtree->isFile) {
				$query->andWhere($query->expr()->eq('fileid', $query->createNamedParameter($subtree->rootId, IQueryBuilder::PARAM_INT)));
			} else {
				$this->tree->below($query, $subtree)->andWhere($query->expr()->gt('fileid', $query->createNamedParameter($after, IQueryBuilder::PARAM_INT)))
					->orderBy('fileid')->setMaxResults(self::PAGE);
				if (!$subfolders) {
					$query->andWhere($query->expr()->eq('parent', $query->createNamedParameter($subtree->rootId, IQueryBuilder::PARAM_INT)));
				}
			}
			$page = [];
			$read = 0;
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$read++;
				$after = (int)$row['fileid'];
				$permissions = $subtree->isFile ? $subtree->permissions : ($folders[(int)$row['parent']]['permissions'] ?? null);
				if ($permissions !== null && !HiddenPath::below($subtree->root, (string)$row['path'])) {
					$path = $subtree->isFile ? $subtree->at : $subtree->userPath((string)$row['path']);
					$page[] = new ListedFile($after, $path, (int)$row['size'], (int)$row['mtime'], (string)$row['etag'], $this->tree->mime((int)$row['mimetype']), $permissions, $subtree->own);
				}
			}
			$result->closeCursor();
			if ($page !== []) {
				yield $page;
			}
		} while (!$subtree->isFile && $read === self::PAGE);
	}
}
