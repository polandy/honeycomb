<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureCount;
use OCA\Honeycomb\Domain\PictureTally;
use OCA\Honeycomb\Domain\Store\PicturesBelow;
use OCA\Honeycomb\Domain\UntypedRaw;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\Mount\IMountManager;
use OCP\IDBConnection;

/** Counts the pictures and orphaned sidecars below a folder from the file cache, one query per storage (ADR 0011). */
final class FileCachePictures implements PicturesBelow {
	/** Folder ids per `IN` list. */
	private const int IN_CHUNK = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
		private IMountManager $mounts,
	) {
	}

	#[\Override]
	public function count(Folder $folder, PairingExtensions $extensions): ?PictureCount {
		return $this->countAt($folder, $this->location($folder->getId()), $extensions, null);
	}

	#[\Override]
	public function countEach(Folder $parent, array $children, PairingExtensions $extensions): array {
		$parentLocation = $this->location($parent->getId());
		$locations = $this->locations(array_map(static fn (Folder $child): int => $child->getId(), $children));
		$shared = $parentLocation === null ? null : $this->byChild($parentLocation['at'], $this->rows($extensions, ...$parentLocation['at']));
		$counts = [];
		foreach ($children as $child) {
			$count = $this->countAt($child, $locations[$child->getId()] ?? null, $extensions, $shared);
			if ($count !== null) {
				$counts[$child->getId()] = $count;
			}
		}
		return $counts;
	}

	/**
	 * @param ?array{at: array{int, string}, size: int} $own
	 * @param ?array{prefix: array{int, string}, rows: array<string, list<array{parent: int, name: string, kind: string}>>} $shared the rows below the parent by child name, to count from instead of one query per child
	 */
	private function countAt(Folder $folder, ?array $own, PairingExtensions $extensions, ?array $shared): ?PictureCount {
		if ($own === null) {
			return null;
		}
		$approximate = SubtreeExactness::mayMissFiles($own['size'], $folder->getStorage());
		$subtrees = [$own['at']];
		foreach ($this->mounts->findIn($folder->getPath()) as $mount) {
			$below = substr($mount->getMountPoint(), strlen($folder->getPath()));
			if (str_contains($below, '/.')) {
				continue;
			}
			$root = $mount->getStorageRootId();
			$location = SubtreeExactness::unscannedMount($root) ? null : $this->location($root);
			if ($location === null) {
				$approximate = true;
			} elseif (!self::within($location['at'], $subtrees)) {
				$subtrees[] = $location['at'];
				$approximate = $approximate || SubtreeExactness::mayMissFiles($location['size'], $mount->getStorage());
			}
		}
		$tally = array_map(fn (array $subtree): array => $this->tallyOf($extensions, $subtree, $shared), $subtrees);
		return new PictureCount(array_sum(array_column($tally, 'pictures')), array_sum(array_column($tally, 'orphans')), $approximate);
	}

	/**
	 * The storage, path and size of each file cache row among `$fileIds`, by file id.
	 * @param list<int> $fileIds
	 * @return array<int, array{at: array{int, string}, size: int}>
	 */
	private function locations(array $fileIds): array {
		$found = [];
		foreach (array_chunk($fileIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('fileid', 'storage', 'path', 'size')
				->from('filecache')
				->where($query->expr()->in('fileid', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$found[(int)$row['fileid']] = ['at' => [(int)$row['storage'], (string)$row['path']], 'size' => (int)$row['size']];
			}
			$result->closeCursor();
		}
		return $found;
	}

	/** @return ?array{at: array{int, string}, size: int} the storage, path and size of a file cache row */
	private function location(int $fileId): ?array {
		$query = $this->db->getQueryBuilder();
		$query->select('storage', 'path', 'size')
			->from('filecache')
			->where($query->expr()->eq('fileid', $query->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)));
		$result = $query->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		return $row === false ? null : ['at' => [(int)$row['storage'], (string)$row['path']], 'size' => (int)$row['size']];
	}

	/**
	 * Whether `$location` lies in one of `$subtrees`, so its files are counted already.
	 * @param array{int, string} $location
	 * @param list<array{int, string}> $subtrees
	 */
	private static function within(array $location, array $subtrees): bool {
		foreach ($subtrees as [$storage, $path]) {
			if ($location[0] === $storage && ($path === '' || str_starts_with($location[1] . '/', $path . '/'))) {
				return true;
			}
		}
		return false;
	}

	/**
	 * The pictures and orphaned sidecars below `$subtree`, from the rows read once for its parent when it is one of its children.
	 * @param array{int, string} $subtree
	 * @param ?array{prefix: array{int, string}, rows: array<string, list<array{parent: int, name: string, kind: string}>>} $shared
	 * @return array{pictures: int, orphans: int}
	 */
	private function tallyOf(PairingExtensions $extensions, array $subtree, ?array $shared): array {
		$name = $shared !== null && $subtree[0] === $shared['prefix'][0] && str_starts_with($subtree[1], $shared['prefix'][1]) ? substr($subtree[1], strlen($shared['prefix'][1])) : '';
		if ($shared === null || $name === '' || str_contains($name, '/')) {
			return self::sum(self::unpathed($this->rows($extensions, ...$subtree)), $extensions);
		}
		return self::sum($shared['rows'][$name] ?? [], $extensions);
	}

	/**
	 * The rows below a parent path by the name of the child they lie in; a child without a row has none of its own.
	 * @param array{int, string} $parent
	 * @param list<array{parent: int, name: string, kind: string, path: string}> $rows
	 * @return array{prefix: array{int, string}, rows: array<string, list<array{parent: int, name: string, kind: string}>>}
	 */
	private function byChild(array $parent, array $rows): array {
		$prefix = $parent[1] === '' ? '' : $parent[1] . '/';
		$byChild = [];
		foreach ($rows as $row) {
			$below = substr($row['path'], strlen($prefix));
			$byChild[explode('/', $below, 2)[0]][] = ['parent' => $row['parent'], 'name' => $row['name'], 'kind' => $row['kind']];
		}
		return ['prefix' => [$parent[0], $prefix], 'rows' => $byChild];
	}

	/**
	 * `$rows` without their paths.
	 * @param list<array{parent: int, name: string, kind: string, path: string}> $rows
	 * @return list<array{parent: int, name: string, kind: string}>
	 */
	private static function unpathed(array $rows): array {
		return array_map(static fn (array $row): array => ['parent' => $row['parent'], 'name' => $row['name'], 'kind' => $row['kind']], $rows);
	}

	/**
	 * The pictures and orphaned sidecars of `$rows`, counted folder by folder.
	 * @param list<array{parent: int, name: string, kind: string}> $rows
	 * @return array{pictures: int, orphans: int}
	 */
	private static function sum(array $rows, PairingExtensions $extensions): array {
		$folders = [];
		foreach ($rows as $row) {
			$folders[$row['parent']][$row['kind']][] = $row['name'];
		}
		$total = ['pictures' => 0, 'orphans' => 0];
		foreach ($folders as $names) {
			$own = PictureTally::of($names['photos'] ?? [], $names['videos'] ?? [], $names['sidecars'] ?? [], $extensions);
			$total = ['pictures' => $total['pictures'] + $own['pictures'], 'orphans' => $total['orphans'] + $own['orphans']];
		}
		return $total;
	}

	/**
	 * The picture and sidecar rows below `$path` of `$storage`, hidden paths left out.
	 * @return list<array{parent: int, name: string, kind: string, path: string}>
	 */
	private function rows(PairingExtensions $extensions, int $storage, string $path): array {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$prefix = $path === '' ? '' : $this->db->escapeLikeParameter($path) . '/';
		$untypedRaws = array_map(static fn (string $extension): string => $expr->iLike('name', $query->createNamedParameter('%.' . $extension)), UntypedRaw::EXTENSIONS);
		$media = $expr->orX(
			$expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId('image'), IQueryBuilder::PARAM_INT)),
			$expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId('video'), IQueryBuilder::PARAM_INT)),
			$expr->iLike('name', $query->createNamedParameter('%.xmp')),
			...$untypedRaws,
		);
		$query->select('parent', 'name', 'mimepart', 'path')
			->from('filecache')
			->where($expr->eq('storage', $query->createNamedParameter($storage, IQueryBuilder::PARAM_INT)))
			->andWhere($expr->like('path', $query->createNamedParameter($prefix . '%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '.%')))
			->andWhere($expr->notLike('path', $query->createNamedParameter($prefix . '%/.%')))
			->andWhere($media);
		$video = $this->mimeTypes->getId('video');
		$rows = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			if (HiddenPath::below($path, (string)$row['path'])) {
				continue;
			}
			$name = (string)$row['name'];
			$kind = str_ends_with(strtolower($name), '.xmp') ? 'sidecars' : ((int)$row['mimepart'] === $video ? 'videos' : 'photos');
			$rows[] = ['parent' => (int)$row['parent'], 'name' => $name, 'kind' => $kind, 'path' => (string)$row['path']];
		}
		$result->closeCursor();
		return $rows;
	}
}
