<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCP\IDBConnection;

/** The groups a user marked *Not duplicates*, in `honeycomb_duplicate_dismissals` (ADR 0097). */
final class DuplicateDismissalMapper implements DuplicateDismissalStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_duplicate_dismissals';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function fingerprints(string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('fingerprint')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
		$result = $query->executeQuery();
		$fingerprints = array_map(static fn (mixed $fingerprint): string => (string)$fingerprint, $result->fetchAll(\PDO::FETCH_COLUMN));
		$result->closeCursor();
		return $fingerprints;
	}

	/** The unique index settles a second dismissal of the same group. */
	#[\Override]
	public function dismiss(string $userId, string $fingerprint, int $at): void {
		$this->db->insertIgnoreConflict(self::TABLE, ['user_id' => $userId, 'fingerprint' => $fingerprint, 'dismissed_at' => $at]);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}
}
