<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Domain\Store\PairRuleStore;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The pair rules of each user, in `honeycomb_pair_rules` (ADR 0121). */
final class PairRuleMapper implements PairRuleStore {
	use UserRowQueries;

	private const string TABLE = 'honeycomb_pair_rules';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function rules(string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('folder_id', 'partner_id', 'keep_id', 'position')->from(self::TABLE)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->orderBy('position')->addOrderBy('folder_id')->addOrderBy('partner_id');
		$result = $query->executeQuery();
		$rules = [];
		while (($row = $result->fetch()) !== false) {
			/** @var array{folder_id: int|string, partner_id: int|string, keep_id: int|string|null, position: int|string} $row */
			$rules[] = new PairRule((int)$row['folder_id'], (int)$row['partner_id'], $row['keep_id'] === null ? null : (int)$row['keep_id'], (int)$row['position']);
		}
		$result->closeCursor();
		return $rules;
	}

	/** An update first; a pair without a row gets one, and the unique index settles a race. */
	#[\Override]
	public function set(string $userId, PairRule $rule): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::TABLE)
			->set('keep_id', $query->createNamedParameter($rule->keepId, $rule->keepId === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT))
			->set('position', $query->createNamedParameter($rule->position, IQueryBuilder::PARAM_INT))
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('folder_id', $query->createNamedParameter($rule->folderId, IQueryBuilder::PARAM_INT)))
			->andWhere($query->expr()->eq('partner_id', $query->createNamedParameter($rule->partnerId, IQueryBuilder::PARAM_INT)));
		if ($query->executeStatement() === 0) {
			$this->db->insertIgnoreConflict(self::TABLE, ['user_id' => $userId, 'folder_id' => $rule->folderId, 'partner_id' => $rule->partnerId, 'keep_id' => $rule->keepId, 'position' => $rule->position]);
		}
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::TABLE, $userId);
	}
}
