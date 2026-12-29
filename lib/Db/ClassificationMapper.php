<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\ListingFilters;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Keeps the classified kind of each asset the passes saw in `honeycomb_immich_assets`, beside the facets of the decided ones (ADR 0077). */
final class ClassificationMapper implements ClassificationStore {
	use TTransactional;
	use UserRowQueries;

	private const string ASSETS = 'honeycomb_immich_assets';
	private const string DECISIONS = 'honeycomb_decisions';
	private const string SOURCE = 'immich';
	/** Keeps an `IN` list within every database's limit. */
	private const int CHUNK = 1_000;
	private const array COLUMNS = [
		'connection_id' => IQueryBuilder::PARAM_STR,
		'asset_id' => IQueryBuilder::PARAM_STR,
		'user_id' => IQueryBuilder::PARAM_STR,
		'taken_at' => IQueryBuilder::PARAM_INT,
		'camera_model' => IQueryBuilder::PARAM_STR,
		'kind' => IQueryBuilder::PARAM_STR,
		'kind_rule' => IQueryBuilder::PARAM_STR,
		'asset_updated_at' => IQueryBuilder::PARAM_STR,
		'hidden' => IQueryBuilder::PARAM_BOOL,
		'seen_at' => IQueryBuilder::PARAM_INT,
	];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function record(string $userId, string $connectionId, array $assets, int $pass): void {
		foreach (array_chunk($assets, self::CHUNK) as $chunk) {
			$this->atomic(function () use ($userId, $connectionId, $chunk, $pass): void {
				$ids = array_map(static fn (ClassifiedAsset $asset): string => $asset->assetId, $chunk);
				// A write before the first read, so SQLite takes its write lock rather than failing to upgrade a read lock.
				$this->markSeen($connectionId, $ids, $pass);
				$this->takeOver($userId, $connectionId, $ids);
				$known = $this->known($connectionId, $ids);
				$new = [];
				foreach ($chunk as $asset) {
					$facets = [$asset->takenAt, $asset->cameraModel, $asset->kind->value, $asset->rule];
					if (!isset($known[$asset->assetId])) {
						$new[$asset->assetId] = array_combine(array_keys(self::COLUMNS), [$connectionId, $asset->assetId, $userId, ...$facets, $asset->updatedAt, false, $pass]);
					} elseif ($known[$asset->assetId] !== [...$facets, $pass, false]) {
						$this->reclassify($connectionId, $asset, $pass);
					}
				}
				$this->insertRows(new InsertStatements(self::ASSETS, self::COLUMNS), array_values($new));
			}, $this->db);
		}
	}

	#[\Override]
	public function forgetUnseen(string $userId, string $connectionId, int $pass): void {
		$after = '';
		do {
			$query = $this->owned($this->db->getQueryBuilder()->select('asset_id')->from(self::ASSETS), $userId, $connectionId);
			$query->andWhere($query->expr()->lt('seen_at', $query->createNamedParameter($pass, IQueryBuilder::PARAM_INT)))
				->andWhere($query->expr()->gt('asset_id', $query->createNamedParameter($after)))
				->orderBy('asset_id')->setMaxResults(self::CHUNK);
			$ids = $this->assetIds($query);
			if ($ids === []) {
				return;
			}
			$this->atomic(function () use ($userId, $connectionId, $ids): void {
				$hide = $this->ofAssets($this->db->getQueryBuilder()->update(self::ASSETS), $connectionId, $ids);
				$hide->set('hidden', $hide->createNamedParameter(true, IQueryBuilder::PARAM_BOOL))->executeStatement();
				$undecided = $this->undecided($connectionId, $ids);
				if ($undecided !== []) {
					$delete = $this->ofAssets($this->db->getQueryBuilder()->delete(self::ASSETS), $connectionId, $undecided);
					$delete->andWhere($delete->expr()->eq('user_id', $delete->createNamedParameter($userId)))->executeStatement();
				}
			}, $this->db);
			$after = $ids[count($ids) - 1];
		} while (count($ids) === self::CHUNK);
	}

	#[\Override]
	public function count(string $userId, string $connectionId): int {
		$query = $this->db->getQueryBuilder();
		$this->owned($query->select($query->func()->count('*'))->from(self::ASSETS), $userId, $connectionId);
		$query->andWhere($query->expr()->isNotNull('seen_at'))
			->andWhere($query->expr()->orX($query->expr()->isNull('hidden'), $query->expr()->eq('hidden', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))));
		$result = $query->executeQuery();
		$count = (int)$result->fetchOne();
		$result->closeCursor();
		return $count;
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $assetIds): array {
		$found = [];
		foreach (array_chunk($assetIds, self::CHUNK) as $chunk) {
			$query = $this->visible($userId, $connectionId);
			$query->select('a.asset_id', 'a.taken_at', 'a.camera_model', 'a.kind', 'a.kind_rule', 'a.asset_updated_at')
				->andWhere($query->expr()->isNotNull('a.seen_at'))
				->andWhere($query->expr()->in('a.asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
			$result = $query->executeQuery();
			/** @var array<string, int|string|null> $row */
			foreach ($result->fetchAll() as $row) {
				$found[(string)$row['asset_id']] = new ClassifiedAsset((string)$row['asset_id'], (int)$row['taken_at'], $row['camera_model'] === null ? null : (string)$row['camera_model'], AssetKind::from((string)$row['kind']), $row['kind_rule'] === null ? null : (string)$row['kind_rule'], (string)$row['asset_updated_at']);
			}
			$result->closeCursor();
		}
		return $found;
	}

	#[\Override]
	public function page(string $userId, string $connectionId, ListingFilters $filters, ?array $after, int $limit): array {
		$query = $this->visible($userId, $connectionId);
		$expr = $query->expr();
		$query->select('a.asset_id', 'a.taken_at')
			->leftJoin('a', self::DECISIONS, 'd', $expr->andX($expr->eq('d.connection_id', 'a.connection_id'), $expr->eq('d.asset_id', 'a.asset_id'), $expr->eq('d.source', $query->createNamedParameter(self::SOURCE))));
		ImmichListingQuery::whereFacets($query, $filters);
		ImmichListingQuery::whereDecisions($query, $filters->decisions, true);
		ImmichListingQuery::pageAfter($query, $after, $limit, 'a');
		$result = $query->executeQuery();
		/** @var list<array{asset_id: string, taken_at: int|string}> $rows */
		$rows = $result->fetchAll();
		$result->closeCursor();
		return array_map(intval(...), array_column($rows, 'taken_at', 'asset_id'));
	}

	#[\Override]
	public function counts(string $userId, string $connectionId, ListingFilters $filters): array {
		$query = $this->visible($userId, $connectionId);
		$query->select('a.kind')->selectAlias($query->func()->count('*'), 'count')->groupBy('a.kind');
		ImmichListingQuery::whereFacets($query, $filters);
		$result = $query->executeQuery();
		/** @var list<array{kind: string, count: int|string}> $rows */
		$rows = $result->fetchAll();
		$result->closeCursor();
		return array_map(intval(...), array_column($rows, 'count', 'kind'));
	}

	#[\Override]
	public function holds(string $connectionId): bool {
		$query = $this->db->getQueryBuilder();
		$query->select('asset_id')->from(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->isNotNull('seen_at'))
			->setMaxResults(1);
		return $this->assetIds($query) !== [];
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::ASSETS, $userId);
	}

	/** @param list<string> $ids */
	private function markSeen(string $connectionId, array $ids, int $pass): void {
		$query = $this->ofAssets($this->db->getQueryBuilder()->update(self::ASSETS), $connectionId, $ids);
		$query->set('seen_at', $query->createNamedParameter($pass, IQueryBuilder::PARAM_INT))
			->set('hidden', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))
			->executeStatement();
	}

	/**
	 * Gives the user the assets an earlier user of the connection left undecided; decided ones wait for the sweep (ADR 0043).
	 * @param list<string> $ids
	 */
	private function takeOver(string $userId, string $connectionId, array $ids): void {
		$foreign = $this->ofAssets($this->db->getQueryBuilder()->select('asset_id')->from(self::ASSETS), $connectionId, $ids);
		$foreignIds = $this->assetIds($foreign->andWhere($foreign->expr()->neq('user_id', $foreign->createNamedParameter($userId))));
		$undecided = $foreignIds === [] ? [] : $this->undecided($connectionId, $foreignIds);
		if ($undecided !== []) {
			$take = $this->ofAssets($this->db->getQueryBuilder()->update(self::ASSETS), $connectionId, $undecided);
			$take->set('user_id', $take->createNamedParameter($userId))->executeStatement();
		}
	}

	/**
	 * Those of the assets without a decision.
	 * @param list<string> $ids
	 * @return list<string>
	 */
	private function undecided(string $connectionId, array $ids): array {
		$decided = $this->ofAssets($this->db->getQueryBuilder()->select('asset_id')->from(self::DECISIONS), $connectionId, $ids);
		$decided->andWhere($decided->expr()->eq('source', $decided->createNamedParameter(self::SOURCE)));
		return array_values(array_diff($ids, $this->assetIds($decided)));
	}

	/**
	 * What is stored of those of the assets with a row, whoever kept it, as the unique index allows one; a decision saved meanwhile may have put it anew, unseen.
	 * @param list<string> $ids
	 * @return array<string, array{int, ?string, string, ?string, ?int, bool}> capture time, camera model, kind, rule, last pass and hidden mark by asset id
	 */
	private function known(string $connectionId, array $ids): array {
		$query = $this->ofAssets($this->db->getQueryBuilder()->select('asset_id', 'taken_at', 'camera_model', 'kind', 'kind_rule', 'seen_at', 'hidden')->from(self::ASSETS), $connectionId, $ids);
		$result = $query->executeQuery();
		$known = [];
		/** @var array<string, bool|int|string|null> $row */
		foreach ($result->fetchAll() as $row) {
			$known[(string)$row['asset_id']] = [(int)$row['taken_at'], $row['camera_model'] === null ? null : (string)$row['camera_model'], (string)$row['kind'], $row['kind_rule'] === null ? null : (string)$row['kind_rule'], $row['seen_at'] === null ? null : (int)$row['seen_at'], (bool)$row['hidden']];
		}
		$result->closeCursor();
		return $known;
	}

	/** Leaves `asset_updated_at`, which says what the user decided on (IMMICH-004.18). */
	private function reclassify(string $connectionId, ClassifiedAsset $asset, int $pass): void {
		$query = $this->ofAssets($this->db->getQueryBuilder()->update(self::ASSETS), $connectionId, [$asset->assetId]);
		$query->set('taken_at', $query->createNamedParameter($asset->takenAt, IQueryBuilder::PARAM_INT))
			->set('camera_model', $query->createNamedParameter($asset->cameraModel, $asset->cameraModel === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR))
			->set('kind', $query->createNamedParameter($asset->kind->value))
			->set('kind_rule', $query->createNamedParameter($asset->rule, $asset->rule === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR))
			->set('seen_at', $query->createNamedParameter($pass, IQueryBuilder::PARAM_INT))
			->set('hidden', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))
			->executeStatement();
	}

	/**
	 * Narrows the query to those of the assets under the connection.
	 * @param list<string> $ids
	 */
	private function ofAssets(IQueryBuilder $query, string $connectionId, array $ids): IQueryBuilder {
		return $query->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($ids, IQueryBuilder::PARAM_STR_ARRAY)));
	}

	/** A query of the user's visible assets under the connection, `a`. */
	private function visible(string $userId, string $connectionId): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->from(self::ASSETS, 'a')
			->where($query->expr()->eq('a.connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->eq('a.user_id', $query->createNamedParameter($userId)));
		ImmichListingQuery::whereVisible($query);
		return $query;
	}

	/** Narrows the query to the user's assets under the connection. */
	private function owned(IQueryBuilder $query, string $userId, string $connectionId): IQueryBuilder {
		return $query->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->eq('user_id', $query->createNamedParameter($userId)));
	}

	/** @return list<string> */
	private function assetIds(IQueryBuilder $query): array {
		$result = $query->executeQuery();
		$ids = array_map(static fn (array $row): string => (string)$row['asset_id'], $result->fetchAll());
		$result->closeCursor();
		return $ids;
	}
}
