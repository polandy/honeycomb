<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The folder-kind overrides of each user, in `honeycomb_folder_kinds` (ADR 0120). */
final class FolderKindMapper implements FolderKindStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_folder_kinds';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function overrides(string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('folder_id', 'kind')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		$result = $query->executeQuery();
		$overrides = [];
		while (($row = $result->fetch()) !== false) {
			/** @var array{folder_id: int|string, kind: string} $row */
			$kind = FolderKind::tryFrom($row['kind']);
			if ($kind !== null) {
				$overrides[(int)$row['folder_id']] = $kind;
			}
		}
		$result->closeCursor();
		return $overrides;
	}

	/** An update first; a folder without a row gets one, and the unique index settles a race. */
	#[\Override]
	public function set(string $userId, int $folderId, FolderKind $kind): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::TABLE)->set('kind', $query->createNamedParameter($kind->value));
		$this->whereFolder($query, $userId, $folderId);
		if ($query->executeStatement() === 0) {
			$this->db->insertIgnoreConflict(self::TABLE, ['user_id' => $userId, 'folder_id' => $folderId, 'kind' => $kind->value]);
		}
	}

	#[\Override]
	public function remove(string $userId, int $folderId): void {
		$query = $this->db->getQueryBuilder();
		$query->delete(self::TABLE);
		$this->whereFolder($query, $userId, $folderId);
		$query->executeStatement();
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}

	private function whereFolder(IQueryBuilder $query, string $userId, int $folderId): void {
		$query->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('folder_id', $query->createNamedParameter($folderId, IQueryBuilder::PARAM_INT)));
	}
}
