<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\SeriesStatus;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\UntypedRaw;
use OCP\Constants;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\Storage\IStorage;
use OCP\IDBConnection;

/** Reads the library folders, their photo files and the decisions on them from the file cache, one query each; storages mounted below a root stay out (ADR 0049). */
final class FileCacheLibrary implements LibraryFiles {
	/** Folder ids per `IN` list. */
	private const int IN_CHUNK = 1_000;
	private const string FOLDER_MIMETYPE = 'httpd/unix-directory';
	private const string SIDECAR_SUFFIX = '.xmp';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
	) {
	}

	#[\Override]
	public function folders(Folder $root): array {
		$location = $this->location($root);
		if ($location === null) {
			return [];
		}
		$rootPath = $location['path'];
		$prefix = $this->db->escapeLikeParameter($rootPath) . '/';
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$query->select('fileid', 'path', 'etag', 'permissions')
			->from('filecache')
			->where($expr->eq('storage', $query->createNamedParameter($location['storage'], IQueryBuilder::PARAM_INT)))
			->andWhere($expr->eq('mimetype', $query->createNamedParameter($this->mimeTypes->getId(self::FOLDER_MIMETYPE), IQueryBuilder::PARAM_INT)))
			->andWhere($expr->orX(
				$expr->eq('fileid', $query->createNamedParameter($root->getId(), IQueryBuilder::PARAM_INT)),
				$expr->andX(
					$expr->like('path', $query->createNamedParameter($prefix . '%')),
					$expr->notLike('path', $query->createNamedParameter($prefix . '.%')),
					$expr->notLike('path', $query->createNamedParameter($prefix . '%/.%')),
				),
			));
		$folders = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			if (!HiddenPath::below($rootPath, (string)$row['path'])) {
				$folders[] = new LibraryFolder((int)$row['fileid'], substr((string)$row['path'], strlen($rootPath)), (string)$row['etag'], (int)$row['permissions']);
			}
		}
		$result->closeCursor();
		usort($folders, static fn (LibraryFolder $a, LibraryFolder $b): int => strcmp($a->path, $b->path));
		$acl = FileCacheTree::aclOf($root->getStorage());
		return $acl === null ? $folders : self::readable($folders, $acl, $root->getInternalPath());
	}

	/** @return array{storage: int, path: string}|null where the folder lies in the file cache, null without a row */
	private function location(Folder $folder): ?array {
		$query = $this->db->getQueryBuilder();
		$query->select('storage', 'path')
			->from('filecache')
			->where($query->expr()->eq('fileid', $query->createNamedParameter($folder->getId(), IQueryBuilder::PARAM_INT)));
		$result = $query->executeQuery();
		$row = $result->fetch();
		$result->closeCursor();
		return $row === false ? null : ['storage' => (int)$row['storage'], 'path' => (string)$row['path']];
	}

	/**
	 * The folders advanced permissions let the user read, with the user's rights; one below a folder left out is left out too.
	 * @param list<LibraryFolder> $folders in path order, so a folder comes after the one it lies in
	 * @param string $internal the root's path inside `$acl`
	 * @return list<LibraryFolder>
	 */
	private static function readable(array $folders, IStorage $acl, string $internal): array {
		$readable = [];
		foreach ($folders as $folder) {
			if ($folder->path !== '' && !isset($readable[substr($folder->path, 0, (int)strrpos($folder->path, '/'))])) {
				continue;
			}
			$permissions = $acl->getPermissions(ltrim($internal . $folder->path, '/'));
			if (($permissions & Constants::PERMISSION_READ) !== 0) {
				$readable[$folder->path] = new LibraryFolder($folder->fileId, $folder->path, $folder->etag, $permissions);
			}
		}
		return array_values($readable);
	}

	#[\Override]
	public function photoFiles(array $folderIds): array {
		$files = [];
		foreach ($this->mediaRows($folderIds, 'mtime', ['image', 'video']) as $row) {
			$files[] = ['fileId' => (int)$row['fileid'], 'parent' => (int)$row['parent'], 'name' => (string)$row['name'], 'size' => (int)$row['size'], 'mtime' => (int)$row['mtime']];
		}
		return $files;
	}

	#[\Override]
	public function hashFiles(array $folderIds): array {
		$files = [];
		foreach ($this->mediaRows($folderIds, 'etag', ['image']) as $row) {
			$files[] = ['fileId' => (int)$row['fileid'], 'parent' => (int)$row['parent'], 'name' => (string)$row['name'], 'size' => (int)$row['size'], 'etag' => (string)$row['etag']];
		}
		return $files;
	}

	#[\Override]
	public function everyPhotoBelow(Folder $root): array {
		$location = $this->location($root);
		if ($location === null) {
			return [];
		}
		$prefix = $location['path'] . '/';
		$query = $this->db->getQueryBuilder();
		$query->select('fileid', 'path')
			->from('filecache')
			->where($query->expr()->eq('storage', $query->createNamedParameter($location['storage'], IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->like('path', $query->createNamedParameter($this->db->escapeLikeParameter($prefix) . '%')))
			->andWhere($this->isMedia($query, ['image']));
		$fileIds = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			// SQLite's `LIKE` ignores the case, so it also finds a sibling folder of the same letters.
			if (str_starts_with((string)$row['path'], $prefix)) {
				$fileIds[] = (int)$row['fileid'];
			}
		}
		$result->closeCursor();
		return $fileIds;
	}

	#[\Override]
	public function sidecarFiles(array $folderIds): array {
		$files = [];
		foreach ($this->fileRows($folderIds, 'etag', self::isSidecar(...)) as $row) {
			$files[] = ['fileId' => (int)$row['fileid'], 'parent' => (int)$row['parent'], 'name' => (string)$row['name'], 'size' => (int)$row['size'], 'etag' => (string)$row['etag']];
		}
		return $files;
	}

	#[\Override]
	public function fileCounts(array $folderIds): array {
		$counts = [];
		foreach (array_chunk($folderIds, self::IN_CHUNK) as $chunk) {
			$query = $this->filesIn($chunk, fn (IQueryBuilder $query): ICompositeExpression => $query->expr()->orX($this->isMedia($query, ['image']), self::isSidecar($query)));
			$query->select('parent')->selectAlias($query->func()->count('*'), 'files')->groupBy('parent');
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$counts[(int)$row['parent']] = (int)$row['files'];
			}
			$result->closeCursor();
		}
		return $counts;
	}

	private static function isSidecar(IQueryBuilder $query): string {
		return $query->expr()->iLike('name', $query->createNamedParameter('%' . self::SIDECAR_SUFFIX));
	}

	/**
	 * The file cache rows directly in `$folderIds` of the mime parts and the untyped RAWs, hidden ones left out.
	 * @param list<int> $folderIds
	 * @param list<string> $mimeParts
	 * @return \Generator<array<string, mixed>>
	 */
	private function mediaRows(array $folderIds, string $column, array $mimeParts): \Generator {
		return $this->fileRows($folderIds, $column, fn (IQueryBuilder $query): ICompositeExpression => $this->isMedia($query, $mimeParts));
	}

	/**
	 * The condition for a file of the mime parts or an untyped RAW.
	 * @param list<string> $mimeParts
	 */
	private function isMedia(IQueryBuilder $query, array $mimeParts): ICompositeExpression {
		$expr = $query->expr();
		$typed = array_map(fn (string $part): string => $expr->eq('mimepart', $query->createNamedParameter($this->mimeTypes->getId($part), IQueryBuilder::PARAM_INT)), $mimeParts);
		$untypedRaws = array_map(static fn (string $extension): string => $expr->iLike('name', $query->createNamedParameter('%.' . $extension)), UntypedRaw::EXTENSIONS);
		return $expr->orX(
			...$typed,
			...$untypedRaws,
		);
	}

	/**
	 * The file cache rows directly in `$folderIds` that `$kind` admits, hidden ones left out, one query per chunk.
	 * @param list<int> $folderIds
	 * @param \Closure(IQueryBuilder): (string|ICompositeExpression) $kind
	 * @return \Generator<array<string, mixed>>
	 */
	private function fileRows(array $folderIds, string $column, \Closure $kind): \Generator {
		foreach (array_chunk($folderIds, self::IN_CHUNK) as $chunk) {
			$result = $this->filesIn($chunk, $kind)->select('fileid', 'parent', 'name', 'size', $column)->executeQuery();
			while (($row = $result->fetch()) !== false) {
				yield $row;
			}
			$result->closeCursor();
		}
	}

	/**
	 * The query, without its columns, of the files directly in `$folderIds` that `$kind` admits, hidden ones left out.
	 * @param list<int> $folderIds at most `IN_CHUNK`
	 * @param \Closure(IQueryBuilder): (string|ICompositeExpression) $kind
	 */
	private function filesIn(array $folderIds, \Closure $kind): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		return $query->from('filecache')
			->where($expr->in('parent', $query->createNamedParameter($folderIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($expr->notLike('name', $query->createNamedParameter('.%')))
			->andWhere($kind($query));
	}

	/** One query per chunk: the file cache joined with the flags and the user's done series. */
	#[\Override]
	public function decisionRows(string $userId, array $folderIds): array {
		$rows = [];
		foreach (array_chunk($folderIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$expr = $query->expr();
			$query->select('f.parent', 'f.name', 'fl.flag', 'fl.updated_at')
				->selectAlias('s.id', 'done_series')
				->from('filecache', 'f')
				->leftJoin('f', 'honeycomb_decisions', 'fl', $expr->eq('fl.file_id', 'f.fileid'))
				->leftJoin('f', 'honeycomb_series_files', 'sf', $expr->andX(
					$expr->eq('sf.file_id', 'f.fileid'),
					$expr->eq('sf.user_id', $query->createNamedParameter($userId)),
				))
				->leftJoin('sf', 'honeycomb_series', 's', $expr->andX(
					$expr->eq('s.id', 'sf.series_id'),
					$expr->eq('s.status', $query->createNamedParameter(SeriesStatus::Done->value)),
				))
				->where($expr->in('f.parent', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($expr->orX($expr->isNotNull('fl.file_id'), $expr->isNotNull('s.id')));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$rows[] = [
					'parent' => (int)$row['parent'],
					'name' => (string)$row['name'],
					'flag' => $row['flag'] === null ? null : (string)$row['flag'],
					'updatedAt' => $row['updated_at'] === null ? null : (int)$row['updated_at'],
					'doneSeries' => $row['done_series'] !== null,
				];
			}
			$result->closeCursor();
		}
		return $rows;
	}

	#[\Override]
	public function rejectedFolders(array $folderIds): array {
		$folders = [];
		foreach (array_chunk($folderIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$expr = $query->expr();
			$query->selectDistinct('f.parent')
				->from('filecache', 'f')
				->innerJoin('f', 'honeycomb_decisions', 'fl', $expr->eq('fl.file_id', 'f.fileid'))
				->where($expr->in('f.parent', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($expr->eq('fl.flag', $query->createNamedParameter(Flag::Rejected->value)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				$folders[] = (int)$row['parent'];
			}
			$result->closeCursor();
		}
		return $folders;
	}
}
