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

/** The connections with rows in the decision, facet, copy, album and position tables, and moving their decisions, facets and position to another connection (ADR 0085). */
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
		foreach ([self::DECISIONS, self::ASSETS, self::COPIES, self::ALBUMS_DONE] as $table) {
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
				foreach ([self::DECISIONS, self::ASSETS] as $table) {
					$query = $this->owned($this->db->getQueryBuilder()->update($table), $table, $userId, $from);
					$query->set('connection_id', $query->createNamedParameter($to))
						->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
						->executeStatement();
				}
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
	 * The counts, and the user's assets under the old connection that the new one has no row of.
	 * @return array{Adoption, list<string>}
	 */
	private function planned(string $userId, string $from, string $to): array {
		$decided = $this->assetIds(self::DECISIONS, $userId, $from);
		$own = array_values(array_unique([...$decided, ...$this->assetIds(self::ASSETS, $userId, $from)]));
		$taken = $this->takenUnder($to, $own);
		$moving = array_values(array_diff($own, $taken));
		$moved = count(array_diff($decided, $taken));
		$position = $this->hasPosition($userId, $from) && !$this->hasPosition($userId, $to);
		return [new Adoption($moved, count($decided) - $moved, $position ? 1 : 0), $moving];
	}

	/** @return list<string> the user's asset ids under the connection in the table */
	private function assetIds(string $table, string $userId, string $connectionId): array {
		$query = $this->owned($this->db->getQueryBuilder()->select('asset_id')->from($table), $table, $userId, $connectionId);
		return array_map(static fn (array $row): string => (string)$row['asset_id'], $this->rows($query));
	}

	/**
	 * Those of the assets with a row under the connection in either table, whoever kept it, as the unique indexes allow one.
	 * @param list<string> $assetIds
	 * @return list<string>
	 */
	private function takenUnder(string $connectionId, array $assetIds): array {
		$taken = [];
		foreach (array_chunk($assetIds, self::IN_CHUNK) as $chunk) {
			foreach ([self::DECISIONS, self::ASSETS] as $table) {
				$query = $this->db->getQueryBuilder();
				$query->select('asset_id')->from($table)
					->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
					->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
				foreach ($this->rows($query) as $row) {
					$taken[] = (string)$row['asset_id'];
				}
			}
		}
		return array_values(array_unique($taken));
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
