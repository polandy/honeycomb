<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Domain\UntypedRaw;
use OCP\Constants;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IHomeStorage;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Mount\IMovableMount;
use OCP\Files\Storage\IStorage;
use OCP\IDBConnection;
use OCP\Share\IManager as IShareManager;

/** Reads the listed files of a folder set from the file cache, per storage a page at a time by file id (ADR 0083). */
final class FileCacheListing implements ListedFiles {
	/** Rows per keyset page. */
	public const int PAGE = 1_000;
	/** File ids per `IN` list. */
	private const int IN_CHUNK = 1_000;
	private const string FOLDER_MIME = 'httpd/unix-directory';
	/** What Nextcloud adds to a movable mount root, a share, and takes from any other mount root. */
	private const int MOUNT_ROOT_BITS = Constants::PERMISSION_UPDATE | Constants::PERMISSION_DELETE;

	/** @var array<int, string> mime types by id, read once each */
	private array $mimes = [];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
		private IMountManager $mounts,
		private IShareManager $shares,
	) {
	}

	/** @return \Generator<int, list<ListedFile>> */
	#[\Override]
	public function pages(Folder $userFolder, Folder $folder, bool $subfolders, array $excluded): \Generator {
		$owner = $userFolder->getStorage()->getOwner($userFolder->getInternalPath());
		$uid = $owner === false || $owner === '' ? null : $owner;
		$keep = $this->shares->sharingDisabledForUser($uid) ? ~Constants::PERMISSION_SHARE : Constants::PERMISSION_ALL;
		$at = $userFolder->getRelativePath($folder->getPath()) ?? '/';
		$mounts = array_filter($this->mounts->findIn($folder->getPath()), static fn (IMountPoint $mount): bool => $subfolders || dirname(rtrim($mount->getMountPoint(), '/')) === rtrim($folder->getPath(), '/'));
		usort($mounts, static fn (IMountPoint $a, IMountPoint $b): int => strcmp($a->getMountPoint(), $b->getMountPoint()));
		$locations = $this->locations([$folder->getId(), ...array_map(static fn (IMountPoint $mount): int => $mount->getStorageRootId(), $mounts)]);
		$location = $locations[$folder->getId()] ?? null;
		if ($location === null) {
			return;
		}
		$mountPoints = [];
		foreach ($mounts as $mount) {
			$mountPoints[(string)$userFolder->getRelativePath(rtrim($mount->getMountPoint(), '/'))] = true;
		}
		$storage = $folder->getStorage();
		$picked = new CacheSubtree($folder->getId(), $location['storage'], $location['path'], $folder->getInternalPath(), $at, $folder->getPermissions(), $this->maskOf($folder->getMountPoint()->getStorage()), self::aclOf($storage), $uid !== null && $storage->getOwner($folder->getInternalPath()) === $uid, false);
		/** @var array<string, int> $allowed the user's permissions on each folder to read, by path below the user's files */
		$allowed = [$picked->at => $picked->permissions];
		yield from $this->filesOf($picked, $subfolders ? $this->folders($picked, $excluded, $mountPoints, $keep, $allowed) : [$picked->rootId => $picked->permissions], $subfolders);
		foreach ($mounts as $mount) {
			$subtree = $this->mounted($userFolder, $mount, $locations, $allowed, $excluded, $keep, $uid, $subfolders);
			if ($subtree !== null) {
				yield from $this->filesOf($subtree, $subtree->isFile ? [] : $this->folders($subtree, $excluded, $mountPoints, $keep, $allowed), $subfolders);
			}
		}
	}

	/**
	 * The subtree of `$mount` when the user reaches it: its folder is read, it is neither hidden nor excluded, and the user may read its root.
	 * @param array<int, array{storage: int, path: string, folder: bool}> $locations
	 * @param array<string, int> $allowed
	 * @param list<string> $excluded
	 */
	private function mounted(Folder $userFolder, IMountPoint $mount, array $locations, array $allowed, array $excluded, int $keep, ?string $uid, bool $subfolders): ?CacheSubtree {
		$at = $userFolder->getRelativePath(rtrim($mount->getMountPoint(), '/'));
		$location = $locations[$mount->getStorageRootId()] ?? null;
		$storage = $mount->getStorage();
		if ($at === null || $location === null || $storage === null || !isset($allowed[dirname($at)]) || str_starts_with(basename($at), '.') || in_array($at, $excluded, true)) {
			return null;
		}
		if (!$subfolders && $location['folder']) {
			return null;
		}
		$root = $storage->getCache()->get('');
		if ($root === false || ($root->getPermissions() & Constants::PERMISSION_READ) === 0) {
			return null;
		}
		$permissions = $location['folder'] ? self::mountRootPermissions($mount, $root->getPermissions()) & $keep : $allowed[dirname($at)];
		$owner = $storage->getOwner('');
		return new CacheSubtree($mount->getStorageRootId(), $location['storage'], $location['path'], '', $at, $permissions, $root->getPermissions(), self::aclOf($storage), $uid !== null && $owner === $uid, !$location['folder']);
	}

	/** A mount root's permissions as the folder above lists it: a share may be renamed and deleted, any other mount not. */
	private static function mountRootPermissions(IMountPoint $mount, int $permissions): int {
		return $mount instanceof IMovableMount ? $permissions | self::MOUNT_ROOT_BITS : $permissions & (Constants::PERMISSION_ALL & ~self::MOUNT_ROOT_BITS);
	}

	/** The permissions every row of `$storage` is masked with; a home storage masks none, and its root row is costly to read. */
	private function maskOf(?IStorage $storage): int {
		if ($storage?->instanceOfStorage(IHomeStorage::class) === true) {
			return Constants::PERMISSION_ALL;
		}
		$root = $storage?->getCache()->get('');
		return $root === false || $root === null ? 0 : $root->getPermissions();
	}

	private static function aclOf(IStorage $storage): ?IStorage {
		/** @psalm-suppress ArgumentTypeCoercion the class may be absent, so it cannot be a typed constant */
		$behindAcl = $storage->instanceOfStorage(SubtreeExactness::ACL_STORAGE);
		return $behindAcl ? $storage : null;
	}

	/**
	 * The folders of `$subtree` the user reads, with the user's permissions on each by file id; adds each to `$allowed` by path.
	 * @param list<string> $excluded
	 * @param array<string, true> $mountPoints folders another mount covers, by path below the user's files
	 * @param array<string, int> $allowed
	 * @return array<int, int>
	 */
	private function folders(CacheSubtree $subtree, array $excluded, array $mountPoints, int $keep, array &$allowed): array {
		$folders = [$subtree->rootId => $subtree->permissions];
		$allowed[$subtree->at] = $subtree->permissions;
		$excludedPaths = array_flip($excluded);
		$query = $this->db->getQueryBuilder();
		$query->select('fileid', 'parent', 'path', 'permissions')->from('filecache')
			->where($query->expr()->eq('mimetype', $query->createNamedParameter($this->mimeTypes->getId(self::FOLDER_MIME), IQueryBuilder::PARAM_INT)));
		$rows = [];
		$result = $this->below($query, $subtree)->executeQuery();
		while (($row = $result->fetch()) !== false) {
			$rows[] = ['fileid' => (int)$row['fileid'], 'parent' => (int)$row['parent'], 'path' => (string)$row['path'], 'permissions' => (int)$row['permissions']];
		}
		$result->closeCursor();
		usort($rows, static fn (array $a, array $b): int => substr_count($a['path'], '/') <=> substr_count($b['path'], '/'));
		foreach ($rows as $row) {
			$path = $subtree->userPath($row['path']);
			if (!isset($folders[$row['parent']]) || isset($excludedPaths[$path]) || isset($mountPoints[$path])) {
				continue;
			}
			$permissions = ($subtree->acl?->getPermissions($subtree->internalPath($row['path'])) ?? $row['permissions'] & $subtree->mask) & $keep;
			if (($permissions & Constants::PERMISSION_READ) !== 0) {
				$folders[$row['fileid']] = $permissions;
				$allowed[$path] = $permissions;
			}
		}
		return $folders;
	}

	/**
	 * The listed files of `$subtree` in folders of `$folders`, by file id a page at a time.
	 * @param array<int, int> $folders the user's permissions on each folder to read, by file id
	 * @return \Generator<int, list<ListedFile>>
	 */
	private function filesOf(CacheSubtree $subtree, array $folders, bool $subfolders): \Generator {
		$after = 0;
		do {
			$query = $this->listedRows();
			if ($subtree->isFile) {
				$query->andWhere($query->expr()->eq('fileid', $query->createNamedParameter($subtree->rootId, IQueryBuilder::PARAM_INT)));
			} else {
				$this->below($query, $subtree)->andWhere($query->expr()->gt('fileid', $query->createNamedParameter($after, IQueryBuilder::PARAM_INT)))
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
				$permissions = $subtree->isFile ? $subtree->permissions : ($folders[(int)$row['parent']] ?? null);
				if ($permissions !== null) {
					$path = $subtree->isFile ? $subtree->at : $subtree->userPath((string)$row['path']);
					$page[] = new ListedFile($after, $path, (int)$row['size'], (int)$row['mtime'], (string)$row['etag'], $this->mime((int)$row['mimetype']), $permissions, $subtree->own);
				}
			}
			$result->closeCursor();
			if ($page !== []) {
				yield $page;
			}
		} while (!$subtree->isFile && $read === self::PAGE);
	}

	/** A query of the complete photo and sidecar rows, as `PhotoFiles::isListedType` picks them. */
	private function listedRows(): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$untypedRaws = array_map(static fn (string $extension): string => $expr->iLike('name', $query->createNamedParameter('%.' . $extension)), UntypedRaw::EXTENSIONS);
		return $query->select('fileid', 'parent', 'path', 'size', 'mtime', 'etag', 'mimetype')->from('filecache')
			->where($expr->orX(
				$expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId('image'), IQueryBuilder::PARAM_INT)),
				$expr->iLike('name', $query->createNamedParameter('%.xmp')),
				...$untypedRaws,
			))
			->andWhere($expr->gte('size', $query->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
	}

	/** Narrows `$query` to the rows below the root of `$subtree`, hidden paths left out. */
	private function below(IQueryBuilder $query, CacheSubtree $subtree): IQueryBuilder {
		$expr = $query->expr();
		$prefix = $subtree->root === '' ? '' : $this->db->escapeLikeParameter($subtree->root) . '/';
		return $query->andWhere($expr->eq('storage', $query->createNamedParameter($subtree->storage, IQueryBuilder::PARAM_INT)))
			->andWhere($expr->like('path', $query->createNamedParameter($prefix . '%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '.%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '%/.%')));
	}

	private function mime(int $id): string {
		return $this->mimes[$id] ??= $this->mimeTypes->getMimetypeById($id) ?? 'application/octet-stream';
	}

	/**
	 * The storage, path and kind of each file cache row among `$fileIds` that is scanned, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, array{storage: int, path: string, folder: bool}>
	 */
	private function locations(array $fileIds): array {
		$folder = $this->mimeTypes->getId(self::FOLDER_MIME);
		$found = [];
		foreach (array_chunk(array_values(array_filter($fileIds, static fn (int $id): bool => !SubtreeExactness::unscannedMount($id))), self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('fileid', 'storage', 'path', 'mimetype')
				->from('filecache')
				->where($query->expr()->in('fileid', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$found[(int)$row['fileid']] = ['storage' => (int)$row['storage'], 'path' => (string)$row['path'], 'folder' => (int)$row['mimetype'] === $folder];
			}
			$result->closeCursor();
		}
		return $found;
	}
}
