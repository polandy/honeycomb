<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Immich\Adoption;
use OCA\Honeycomb\Immich\ImmichConnectionRows;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The connections with rows in the decision, copy, album and position tables, and moving their decisions, facets and position to another connection (ADR 0085). */
final class ImmichConnectionRowsMapper implements ImmichConnectionRows {
	use TTransactional;

	private const string DECISIONS = 'honeycomb_decisions';
	private const string ASSETS = 'honeycomb_immich_assets';
	private const string COPIES = 'honeycomb_immich_copies';
	private const string ALBUMS_DONE = 'honeycomb_album_done';
	private const string POSITIONS = 'honeycomb_positions';
	private const string SOURCE = 'immich';
	private const string KEY_PREFIX = 'immich:';
	private const int IN_CHUNK = 1000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function connections(): array {
		$pairs = [];
		// A connection with only classified assets is not listed: the next pass finds them again, so nothing waits for them.
		foreach ([self::DECISIONS, self::COPIES, self::ALBUMS_DONE] as $table) {
			$query = $this->db->getQueryBuilder();
			$query->selectDistinct(['connection_id', 'user_id'])->from($table);
			if ($table === self::DECISIONS) {
				$query->where($query->expr()->eq('source', $query->createNamedParameter(self::SOURCE)));
			}
			foreach ($this->rows($query) as $row) {
				$pairs[] = [(string)$row['connection_id'], (string)$row['user_id']];
			}
		}
		$query = $this->db->getQueryBuilder();
		$query->selectDistinct(['folder_set_key', 'user_id'])->from(self::POSITIONS)->where($query->expr()->isNotNull('asset_id'));
		foreach ($this->rows($query) as $row) {
			$pairs[] = [substr((string)$row['folder_set_key'], strlen(self::KEY_PREFIX)), (string)$row['user_id']];
		}
		return array_values(array_unique($pairs, SORT_REGULAR));
	}

	#[\Override]
	public function decisionCount(string $userId, string $connectionId): int {
		return count($this->assetIds(self::DECISIONS, $userId, $connectionId));
	}

	#[\Override]
	public function plan(string $userId, string $from, string $to): Adoption {
		[$adoption] = $this->planned($userId, $from, $to);
		return $adoption;
	}

	/** One transaction, so a save between the plan and the move cannot break the unique indexes. */
	#[\Override]
	public function adopt(string $userId, string $from, string $to): Adoption {
		return $this->atomic(function () use ($userId, $from, $to): Adoption {
			[$adoption, $moving] = $this->planned($userId, $from, $to);
			foreach (array_chunk($moving, self::IN_CHUNK) as $chunk) {
				$classified = $this->takeClassified($to, $chunk);
				foreach ([self::DECISIONS, self::ASSETS] as $table) {
					$query = $this->owned($this->db->getQueryBuilder()->update($table), $table, $userId, $from);
					$query->set('connection_id', $query->createNamedParameter($to))
						->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
						->executeStatement();
				}
				$this->putClassified($to, $classified);
			}
			if ($adoption->positions === 1) {
				$query = $this->db->getQueryBuilder();
				$query->update(self::POSITIONS)
					->set('folder_set_key', $query->createNamedParameter(self::KEY_PREFIX . $to))
					->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
					->andWhere($query->expr()->eq('folder_set_key', $query->createNamedParameter(self::KEY_PREFIX . $from)))
					->executeStatement();
			}
			return $adoption;
		}, $this->db);
	}

	/**
	 * The counts, and the user's decided assets under the old connection that the new one has no decision of.
	 * @return array{Adoption, list<string>}
	 */
	private function planned(string $userId, string $from, string $to): array {
		$decided = $this->assetIds(self::DECISIONS, $userId, $from);
		$moving = array_values(array_diff($decided, $this->decidedUnder($to, $decided)));
		$moved = count($moving);
		$position = $this->hasPosition($userId, $from) && !$this->hasPosition($userId, $to);
		return [new Adoption($moved, count($decided) - $moved, $position ? 1 : 0), $moving];
	}

	/** @return list<string> the user's asset ids under the connection in the table */
	private function assetIds(string $table, string $userId, string $connectionId): array {
		$query = $this->owned($this->db->getQueryBuilder()->select('asset_id')->from($table), $table, $userId, $connectionId);
		return array_map(static fn (array $row): string => (string)$row['asset_id'], $this->rows($query));
	}

	/**
	 * Those of the assets with a decision under the connection, whoever made it, as the unique index allows one.
	 * @param list<string> $assetIds
	 * @return list<string>
	 */
	private function decidedUnder(string $connectionId, array $assetIds): array {
		$decided = [];
		foreach (array_chunk($assetIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$query->select('asset_id')->from(self::DECISIONS)
				->where($query->expr()->eq('source', $query->createNamedParameter(self::SOURCE)))
				->andWhere($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
			foreach ($this->rows($query) as $row) {
				$decided[] = (string)$row['asset_id'];
			}
		}
		return $decided;
	}

	/**
	 * Removes the rows the new connection's classification has of the assets, as the decided ones take their place, and answers what it found.
	 * @param list<string> $assetIds
	 * @return array<string, array{kind: string, rule: ?string, seenAt: int, assetIds: list<string>}> the assets of each kind, rule and pass
	 */
	private function takeClassified(string $connectionId, array $assetIds): array {
		// A write that changes nothing takes the rows' locks, so what is read next is what a running classification left.
		$query = $this->db->getQueryBuilder();
		$query->update(self::ASSETS)->set('connection_id', $query->createNamedParameter($connectionId))
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->executeStatement();
		$query = $this->db->getQueryBuilder();
		$query->select('asset_id', 'kind', 'kind_rule', 'seen_at')->from(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($query->expr()->isNotNull('seen_at'));
		$classified = [];
		foreach ($this->rows($query) as $row) {
			[$kind, $rule, $seenAt] = [(string)$row['kind'], $row['kind_rule'] === null ? null : (string)$row['kind_rule'], (int)$row['seen_at']];
			$key = "$kind/$rule/$seenAt";
			$classified[$key] ??= ['kind' => $kind, 'rule' => $rule, 'seenAt' => $seenAt, 'assetIds' => []];
			$classified[$key]['assetIds'][] = (string)$row['asset_id'];
		}
		$query = $this->db->getQueryBuilder();
		$query->delete(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->executeStatement();
		return $classified;
	}

	/** @param array<string, array{kind: string, rule: ?string, seenAt: int, assetIds: list<string>}> $classified what `takeClassified()` answered */
	private function putClassified(string $connectionId, array $classified): void {
		foreach ($classified as $found) {
			$query = $this->db->getQueryBuilder();
			$query->update(self::ASSETS)
				->set('kind', $query->createNamedParameter($found['kind']))
				->set('kind_rule', $query->createNamedParameter($found['rule'], $found['rule'] === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR))
				->set('seen_at', $query->createNamedParameter($found['seenAt'], IQueryBuilder::PARAM_INT))
				->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($found['assetIds'], IQueryBuilder::PARAM_STR_ARRAY)))
				->executeStatement();
		}
	}

	private function hasPosition(string $userId, string $connectionId): bool {
		$query = $this->db->getQueryBuilder();
		$query->select('id')->from(self::POSITIONS)
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->eq('folder_set_key', $query->createNamedParameter(self::KEY_PREFIX . $connectionId)))
			->andWhere($query->expr()->isNotNull('asset_id'));
		return $this->rows($query) !== [];
	}

	/** Narrows the query to the user's rows under the connection, and to Immich rows in the decision table. */
	private function owned(IQueryBuilder $query, string $table, string $userId, string $connectionId): IQueryBuilder {
		$expr = $query->expr();
		$query->where($expr->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($expr->eq('user_id', $query->createNamedParameter($userId)));
		if ($table === self::DECISIONS) {
			$query->andWhere($expr->eq('source', $query->createNamedParameter(self::SOURCE)));
		}
		return $query;
	}

	/** @return list<array<string, mixed>> */
	private function rows(IQueryBuilder $query): array {
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		return $rows;
	}
}
