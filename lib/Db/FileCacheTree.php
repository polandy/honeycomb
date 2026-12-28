<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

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

/** The file cache reads a folder walk shares: the subtrees of a folder and its mounts, their readable folders and the listed rows (ADR 0083). */
final class FileCacheTree {
	/** File ids per `IN` list. */
	private const int IN_CHUNK = 1_000;
	private const string FOLDER_MIME = 'httpd/unix-directory';
	/** What Nextcloud adds to a movable mount root, a share, and takes from any other mount root. */
	private const int MOUNT_ROOT_BITS = Constants::PERMISSION_UPDATE | Constants::PERMISSION_DELETE;

	/** @var array<int, string> mime types by id, read once each */
	private array $mimes = [];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
		private IMountManager $mounts,
		private IShareManager $shares,
	) {
	}

	/**
	 * The owner of the user's files, or null, and the permissions every row is kept to: no share bit when sharing is off for them.
	 * @return array{uid: ?string, keep: int}
	 */
	public function owner(Folder $userFolder): array {
		$owner = $userFolder->getStorage()->getOwner($userFolder->getInternalPath());
		$uid = $owner === false || $owner === '' ? null : $owner;
		return ['uid' => $uid, 'keep' => $this->shares->sharingDisabledForUser($uid) ? ~Constants::PERMISSION_SHARE : Constants::PERMISSION_ALL];
	}

	/**
	 * The mounts inside `$folder`, only those directly in it without `$subfolders`, by mount point.
	 * @return list<IMountPoint>
	 */
	public function mountsIn(Folder $folder, bool $subfolders): array {
		$mounts = array_values(array_filter($this->mounts->findIn($folder->getPath()), static fn (IMountPoint $mount): bool => $subfolders || dirname(rtrim($mount->getMountPoint(), '/')) === rtrim($folder->getPath(), '/')));
		usort($mounts, static fn (IMountPoint $a, IMountPoint $b): int => strcmp($a->getMountPoint(), $b->getMountPoint()));
		return $mounts;
	}

	/**
	 * The subtree of `$folder` itself, or null when its row is not scanned.
	 * @param array<int, array{storage: int, path: string, folder: bool}> $locations
	 */
	public function start(Folder $userFolder, Folder $folder, array $locations, ?string $uid): ?CacheSubtree {
		$location = $locations[$folder->getId()] ?? null;
		if ($location === null) {
			return null;
		}
		$storage = $folder->getStorage();
		$at = $userFolder->getRelativePath($folder->getPath()) ?? '/';
		return new CacheSubtree($folder->getId(), $location['storage'], $location['path'], $folder->getInternalPath(), $at, $folder->getPermissions(), $this->maskOf($folder->getMountPoint()->getStorage()), self::aclOf($storage), $uid !== null && $storage->getOwner($folder->getInternalPath()) === $uid, false);
	}

	/**
	 * The subtree of `$mount` when the user reaches it: its folder is read, it is neither hidden nor excluded, and the user may read its root.
	 * @param array<int, array{storage: int, path: string, folder: bool}> $locations
	 * @param array<string, int> $allowed
	 * @param list<string> $excluded
	 */
	public function mounted(Folder $userFolder, IMountPoint $mount, array $locations, array $allowed, array $excluded, int $keep, ?string $uid, bool $subfolders): ?CacheSubtree {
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

	/** `$storage` when a Team folder's advanced permissions decide path by path, else null. */
	public static function aclOf(IStorage $storage): ?IStorage {
		/** @psalm-suppress ArgumentTypeCoercion the class may be absent, so it cannot be a typed constant */
		$behindAcl = $storage->instanceOfStorage(SubtreeExactness::ACL_STORAGE);
		return $behindAcl ? $storage : null;
	}

	/**
	 * The folders of `$subtree` the user reads, with the user's permissions on each and its path below the user's files by file id; adds each to `$allowed` by path and each the user may not read to `$denied`.
	 * @param list<string> $excluded
	 * @param array<string, true> $mountPoints folders another mount covers, by path below the user's files
	 * @param array<string, int> $allowed
	 * @param list<string> $denied
	 * @return array<int, array{permissions: int, path: string}>
	 */
	public function folders(CacheSubtree $subtree, array $excluded, array $mountPoints, int $keep, array &$allowed, array &$denied = []): array {
		$folders = [$subtree->rootId => ['permissions' => $subtree->permissions, 'path' => $subtree->at]];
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
			if (HiddenPath::below($subtree->root, $row['path']) || !isset($folders[$row['parent']]) || isset($excludedPaths[$path]) || isset($mountPoints[$path])) {
				continue;
			}
			$permissions = ($subtree->acl?->getPermissions($subtree->internalPath($row['path'])) ?? $row['permissions'] & $subtree->mask) & $keep;
			if (($permissions & Constants::PERMISSION_READ) !== 0) {
				$folders[$row['fileid']] = ['permissions' => $permissions, 'path' => $path];
				$allowed[$path] = $permissions;
			} else {
				$denied[] = $path;
			}
		}
		return $folders;
	}

	/** A query of the complete photo and sidecar rows, as `PhotoFiles::isListedType` picks them. */
	public function listedRows(): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$untypedRaws = array_map(static fn (string $extension): string => $expr->iLike('name', $query->createNamedParameter('%.' . $extension)), UntypedRaw::EXTENSIONS);
		return $query->select('fileid', 'parent', 'path', 'size', 'mtime', 'etag', 'mimetype')->from('filecache')
			->where($expr->orX(
				$expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId('image'), IQueryBuilder::PARAM_INT)),
				$expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId('video'), IQueryBuilder::PARAM_INT)),
				$expr->iLike('name', $query->createNamedParameter('%.xmp')),
				...$untypedRaws,
			))
			->andWhere($expr->gte('size', $query->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
	}

	/** Narrows `$query` to the rows below the root of `$subtree`; the reader drops the hidden paths `notLike` misses (`HiddenPath`). */
	public function below(IQueryBuilder $query, CacheSubtree $subtree): IQueryBuilder {
		$expr = $query->expr();
		$prefix = $subtree->root === '' ? '' : $this->db->escapeLikeParameter($subtree->root) . '/';
		return $query->andWhere($expr->eq('storage', $query->createNamedParameter($subtree->storage, IQueryBuilder::PARAM_INT)))
			->andWhere($expr->like('path', $query->createNamedParameter($prefix . '%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '.%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '%/.%')));
	}

	public function mime(int $id): string {
		return $this->mimes[$id] ??= $this->mimeTypes->getMimetypeById($id) ?? 'application/octet-stream';
	}

	/**
	 * The storage, path and kind of each file cache row among `$fileIds` that is scanned, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, array{storage: int, path: string, folder: bool}>
	 */
	public function locations(array $fileIds): array {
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
