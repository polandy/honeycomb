<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Store\LibraryHashes;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Joins the stored hashes with the file cache, so a hash of an old etag never leaves the database (ADR 0123). */
final class FileCacheHashes implements LibraryHashes {
	/** Oracle takes at most 1,000 values in an `IN` list. */
	private const int IN_CHUNK = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function visual(array $folderIds, int $method): iterable {
		foreach (array_chunk($folderIds, self::IN_CHUNK) as $chunk) {
			$query = $this->current('honeycomb_hashes');
			$query->addSelect('h.hash')
				->where($query->expr()->in('f.parent', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($query->expr()->eq('h.method', $query->createNamedParameter($method, IQueryBuilder::PARAM_INT)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				yield ['fileId' => (int)$row['fileid'], 'parent' => (int)$row['parent'], 'hash' => (string)$row['hash']];
			}
			$result->closeCursor();
		}
	}

	#[\Override]
	public function ofSize(int $size): array {
		$query = $this->db->getQueryBuilder();
		$query->select('fileid', 'parent')
			->from('filecache')
			->where($query->expr()->eq('size', $query->createNamedParameter($size, IQueryBuilder::PARAM_INT)));
		return self::folders($query);
	}

	#[\Override]
	public function ofContent(array $sha256s): array {
		$folders = [];
		foreach (array_chunk($sha256s, self::IN_CHUNK) as $chunk) {
			$query = $this->current('honeycomb_content_hashes');
			$query->where($query->expr()->in('h.sha256', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
			$folders += self::folders($query);
		}
		return $folders;
	}

	/** The files with a row in `$table` of their current etag, `f` the file and `h` the row. */
	private function current(string $table): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		return $query->select('f.fileid', 'f.parent')
			->from('filecache', 'f')
			->innerJoin('f', $table, 'h', $query->expr()->andX(
				$query->expr()->eq('h.file_id', 'f.fileid'),
				$query->expr()->eq('h.etag', 'f.etag'),
			));
	}

	/** @return array<int, int> the folder id by file id */
	private static function folders(IQueryBuilder $query): array {
		$folders = [];
		$result = $query->executeQuery();
		while (($row = $result->fetch()) !== false) {
			$folders[(int)$row['fileid']] = (int)$row['parent'];
		}
		$result->closeCursor();
		return $folders;
	}
}
