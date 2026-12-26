<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\Store\ExistingFiles;
use OCA\Honeycomb\Domain\UntypedRaw;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\IMimeTypeLoader;
use OCP\IDBConnection;

/** Looks file ids up by primary key or parent, without a join, so it works on a sharded file cache. */
final class FileCacheLookup implements ExistingFiles {
	/** Oracle takes at most 1,000 values in an `IN` list. */
	private const int IN_CHUNK = 1_000;
	/** Where the trash bin of the files app and of Team folders keeps deleted files, in the storage they came from. */
	private const array TRASH_BIN_PREFIXES = ['files_trashbin/', '__groupfolders/trash/'];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
	) {
	}

	#[\Override]
	public function existing(array $fileIds): array {
		return $this->select($fileIds, false);
	}

	#[\Override]
	public function outsideTrashBin(array $fileIds): array {
		return $this->select($fileIds, true);
	}

	#[\Override]
	public function nonPhotos(array $fileIds): array {
		$found = [];
		foreach (array_chunk($fileIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('fileid', 'name', 'mimetype')
				->from('filecache')
				->where($query->expr()->in('fileid', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				if (!PhotoFiles::isMediaType($this->mimeTypes->getMimetypeById((int)$row['mimetype']) ?? '') && !UntypedRaw::isNamed((string)$row['name'])) {
					$found[] = (int)$row['fileid'];
				}
			}
			$result->closeCursor();
		}
		return $found;
	}

	#[\Override]
	public function holdsAny(int $folderId): bool {
		$query = $this->db->getQueryBuilder();
		$query->select('fileid')
			->from('filecache')
			->where($query->expr()->eq('parent', $query->createNamedParameter($folderId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1);
		$result = $query->executeQuery();
		$found = $result->fetch() !== false;
		$result->closeCursor();
		return $found;
	}

	/**
	 * Compares the path in PHP: Nextcloud's `notLike` carries no `ESCAPE` on SQLite and Oracle.
	 *
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	private function select(array $fileIds, bool $outsideTrashBin): array {
		$found = [];
		foreach (array_chunk($fileIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('fileid', 'path')
				->from('filecache')
				->where($query->expr()->in('fileid', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$result = $query->executeQuery();
			while (($row = $result->fetch()) !== false) {
				if (!$outsideTrashBin || !self::inTrashBin((string)$row['path'])) {
					$found[] = (int)$row['fileid'];
				}
			}
			$result->closeCursor();
		}
		return $found;
	}

	private static function inTrashBin(string $path): bool {
		foreach (self::TRASH_BIN_PREFIXES as $prefix) {
			if (str_starts_with($path, $prefix)) {
				return true;
			}
		}
		return false;
	}
}
