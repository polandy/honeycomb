<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The reads of `honeycomb_selfolders_files` that load only the rows a pass needs (SELFOLDERS-002.33). */
trait FileRowReads {
	private readonly IDBConnection $db;

	/** @return list<FileRow> */
	#[\Override]
	public function copies(string $userId): array {
		$query = $this->fileQuery($userId, '*');
		$query->andWhere($query->expr()->eq('kind', $query->createNamedParameter(FileRow::COPY)));
		return self::fetchRows($query);
	}

	/**
	 * @param list<int> $fileIds
	 * @return list<FileRow>
	 */
	#[\Override]
	public function rows(string $userId, array $fileIds): array {
		return $this->rowsWhere($userId, 'file_id', $fileIds);
	}

	/**
	 * @param list<int> $pictureIds
	 * @return list<FileRow>
	 */
	#[\Override]
	public function pictureRows(string $userId, array $pictureIds): array {
		return $this->rowsWhere($userId, 'picture_id', $pictureIds);
	}

	/**
	 * @param list<string> $folders
	 * @return list<FileRow>
	 */
	#[\Override]
	public function libraryBelow(string $userId, array $folders): array {
		if ($folders === []) {
			return [];
		}
		return SearchLevels::below(self::fetchRows($this->libraryQuery($userId, $folders, '*')), $folders);
	}

	/**
	 * @param list<string> $folders
	 * @return list<int>
	 */
	#[\Override]
	public function openLibraryIds(string $userId, array $folders): array {
		if ($folders === []) {
			return [];
		}
		$query = $this->libraryQuery($userId, $folders, 'file_id', 'path');
		$expr = $query->expr();
		$sizes = $this->db->getQueryBuilder();
		$sizes->select('size')->from(self::FILES)
			->where($expr->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($expr->eq('kind', $query->createNamedParameter(FileRow::COPY)));
		$format = self::readPrefix();
		$query->andWhere($expr->orX(
			$expr->isNull('read_etag'),
			$expr->neq('read_etag', 'etag'),
			$expr->isNull('exif_key'),
			$expr->neq($query->func()->substring('exif_key', $query->createNamedParameter(1, IQueryBuilder::PARAM_INT), $query->createNamedParameter(strlen($format), IQueryBuilder::PARAM_INT)), $query->createNamedParameter($format)),
			$expr->andX(
				$expr->isNull('content_hash'),
				$expr->neq('role', $query->createNamedParameter(FileRow::SIDECAR)),
				$expr->eq('unreadable', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL)),
				$expr->in('size', $query->createFunction($sizes->getSQL())),
			),
		))->orderBy('file_id');
		$open = [];
		$result = $query->executeQuery();
		while (is_array($row = $result->fetch())) {
			if (SearchLevels::isBelow((string)$row['path'], $folders)) {
				$open[] = (int)$row['file_id'];
			}
		}
		$result->closeCursor();
		return $open;
	}

	/**
	 * @param list<string> $folders
	 * @return array{done: int, total: int}
	 */
	#[\Override]
	public function libraryPlace(string $userId, array $folders): array {
		$place = ['done' => 0, 'total' => 0];
		if ($folders === []) {
			return $place;
		}
		$result = $this->libraryQuery($userId, $folders, 'path', 'etag', 'read_etag', 'exif_key')->executeQuery();
		while (is_array($row = $result->fetch())) {
			if (SearchLevels::isBelow((string)$row['path'], $folders)) {
				$place['total']++;
				$place['done'] += $row['read_etag'] === $row['etag'] && str_starts_with((string)$row['exif_key'], self::readPrefix()) ? 1 : 0;
			}
		}
		$result->closeCursor();
		return $place;
	}

	/**
	 * @param list<int> $keys
	 * @return list<FileRow>
	 */
	private function rowsWhere(string $userId, string $column, array $keys): array {
		$rows = [];
		foreach (array_chunk(array_values(array_unique($keys)), self::CHUNK) as $chunk) {
			$query = $this->fileQuery($userId, '*');
			$query->andWhere($query->expr()->in($column, $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			array_push($rows, ...self::fetchRows($query));
		}
		return $rows;
	}

	/** @return list<int> */
	private function fileIds(string $userId): array {
		$result = $this->fileQuery($userId, 'file_id')->executeQuery();
		$ids = [];
		while (is_array($row = $result->fetch())) {
			$ids[] = (int)$row['file_id'];
		}
		$result->closeCursor();
		return $ids;
	}

	private function fileQuery(string $userId, string ...$columns): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->select(...$columns)->from(self::FILES)->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		return $query;
	}

	/**
	 * The library rows below the deepest folder that holds all of `$folders`; `SearchLevels` then tells the folders apart.
	 * @param non-empty-list<string> $folders
	 */
	private function libraryQuery(string $userId, array $folders, string ...$columns): IQueryBuilder {
		$query = $this->fileQuery($userId, ...$columns);
		$query->andWhere($query->expr()->eq('kind', $query->createNamedParameter(FileRow::LIBRARY)));
		$prefix = SearchLevels::common($folders);
		if ($prefix !== SearchLevels::ROOT) {
			// A comparison of the first characters: `LIKE` ignores case on SQLite.
			$start = $query->func()->substring('path', $query->createNamedParameter(1, IQueryBuilder::PARAM_INT), $query->createNamedParameter(mb_strlen($prefix), IQueryBuilder::PARAM_INT));
			$query->andWhere($query->expr()->eq($start, $query->createNamedParameter($prefix)));
		}
		return $query;
	}

	/** @return list<FileRow> by file id */
	private static function fetchRows(IQueryBuilder $query): array {
		$result = $query->orderBy('file_id')->executeQuery();
		$rows = [];
		while (is_array($row = $result->fetch())) {
			$rows[] = self::fileRow($row);
		}
		$result->closeCursor();
		return $rows;
	}
}
