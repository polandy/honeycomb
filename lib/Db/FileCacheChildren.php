<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Store\FolderChildren;
use OCA\Honeycomb\Domain\Store\FolderChildrenUnreadableException;
use OCP\DB\Exception;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\IDBConnection;

/** A folder's children as core's own listing selects them, by parent and storage, but only their names and types. */
final class FileCacheChildren implements FolderChildren {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private IDBConnection $db,
		private IMimeTypeLoader $mimeTypes,
	) {
	}

	#[\Override]
	public function of(Folder $folder): array {
		// Asking for the storage loads the folder, so Nextcloud rescans a changed one first, as listing it would.
		$storage = $folder->getStorage()->getCache()->getNumericStorageId();
		$parent = $folder->getId();
		$query = $this->db->getQueryBuilder();
		$query->select('fileid', 'name', 'mimetype')
			->from('filecache')
			->where($query->expr()->eq('parent', $query->createNamedParameter($parent, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->eq('storage', $query->createNamedParameter($storage, IQueryBuilder::PARAM_INT)));
		try {
			$result = $query->executeQuery();
			$rows = [];
			while (($row = $result->fetch()) !== false) {
				$rows[] = ['fileId' => (int)$row['fileid'], 'name' => (string)$row['name'], 'mimetype' => $this->mimeType((int)$row['mimetype'])];
			}
			$result->closeCursor();
		} catch (Exception $e) {
			throw new FolderChildrenUnreadableException('The file cache query of a folder failed', previous: $e);
		}
		return $rows;
	}

	/** @throws FolderChildrenUnreadableException for an unknown type, which could hide a photo */
	private function mimeType(int $id): string {
		return $this->mimeTypes->getMimetypeById($id) ?? throw new FolderChildrenUnreadableException("Unknown mime type id $id");
	}
}
