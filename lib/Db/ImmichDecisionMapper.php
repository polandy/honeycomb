<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Immich\ListingFilters;
use OCA\Honeycomb\Immich\WrittenState;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Keeps each Immich asset's decision as a row of `honeycomb_decisions` and its facets in `honeycomb_immich_assets`, per connection (ADR 0043, 0054). */
final class ImmichDecisionMapper implements ImmichDecisionStore {
	use TTransactional;
	use UserRowQueries;
	use ImmichDecisionQueries;

	/** Keeps an `IN` list within every database's limit. */
	private const int IN_CHUNK = 1_000;
	private const array DECISION_COLUMNS = [
		'source' => IQueryBuilder::PARAM_STR,
		'connection_id' => IQueryBuilder::PARAM_STR,
		'asset_id' => IQueryBuilder::PARAM_STR,
		'user_id' => IQueryBuilder::PARAM_STR,
		'flag' => IQueryBuilder::PARAM_STR,
		'keep_raw' => IQueryBuilder::PARAM_BOOL,
		'rating' => IQueryBuilder::PARAM_INT,
		'colour_label' => IQueryBuilder::PARAM_STR,
		'updated_at' => IQueryBuilder::PARAM_INT,
		'updated_by' => IQueryBuilder::PARAM_STR,
	];
	private const array ASSET_COLUMNS = [
		'connection_id' => IQueryBuilder::PARAM_STR,
		'asset_id' => IQueryBuilder::PARAM_STR,
		'user_id' => IQueryBuilder::PARAM_STR,
		'taken_at' => IQueryBuilder::PARAM_INT,
		'camera_model' => IQueryBuilder::PARAM_STR,
		'kind' => IQueryBuilder::PARAM_STR,
		'kind_rule' => IQueryBuilder::PARAM_STR,
		'asset_updated_at' => IQueryBuilder::PARAM_STR,
		'written_flag' => IQueryBuilder::PARAM_STR,
		'written_rating' => IQueryBuilder::PARAM_INT,
		'written_immich_rating' => IQueryBuilder::PARAM_INT,
		'hidden' => IQueryBuilder::PARAM_BOOL,
		'seen_at' => IQueryBuilder::PARAM_INT,
	];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	/** The asset's rows under the connection are replaced whoever kept them, as the unique indexes allow one. */
	#[\Override]
	public function save(string $userId, string $connectionId, array $decisions, int $updatedAt): void {
		$this->atomic(function () use ($userId, $connectionId, $decisions, $updatedAt): void {
			$written = [];
			$hidden = [];
			$classified = [];
			foreach (array_chunk(array_map(static fn (AssetDecision $decision): string => $decision->assetId, $decisions), self::IN_CHUNK) as $chunk) {
				// A write before the first read, so SQLite takes its write lock rather than failing to upgrade a read lock.
				$this->deleteChunk(self::DECISIONS, $connectionId, $chunk);
				$this->lockAssets($connectionId, $chunk);
				$written += $this->writtenOf($connectionId, $chunk);
				$hidden += $this->hiddenOf($connectionId, $chunk);
				$classified += $this->classifiedOf($connectionId, $chunk);
				$this->deleteChunk(self::ASSETS, $connectionId, $chunk);
			}
			$this->insertRows(new InsertStatements(self::DECISIONS, self::DECISION_COLUMNS), array_map(static fn (AssetDecision $decision): array => [
				'source' => self::SOURCE,
				'connection_id' => $connectionId,
				'asset_id' => $decision->assetId,
				'user_id' => $userId,
				'flag' => $decision->flag->value,
				'keep_raw' => $decision->keepRaw,
				'rating' => $decision->rating,
				'colour_label' => $decision->colourLabel?->value,
				'updated_at' => $updatedAt,
				'updated_by' => $userId,
			], $decisions));
			$this->insertRows(new InsertStatements(self::ASSETS, self::ASSET_COLUMNS), array_map(static fn (AssetDecision $decision): array => [
				'connection_id' => $connectionId,
				'asset_id' => $decision->assetId,
				'user_id' => $userId,
				'taken_at' => $decision->takenAt,
				'camera_model' => $decision->cameraModel,
				'kind' => $classified[$decision->assetId]['kind'] ?? $decision->kind->value,
				'kind_rule' => $classified[$decision->assetId]['rule'] ?? null,
				'asset_updated_at' => $decision->assetUpdatedAt,
				'written_flag' => ($written[$decision->assetId] ?? null)?->flag->value,
				'written_rating' => ($written[$decision->assetId] ?? null)?->rating,
				'written_immich_rating' => ($written[$decision->assetId] ?? null)?->immichRating,
				'hidden' => isset($hidden[$decision->assetId]),
				'seen_at' => $classified[$decision->assetId]['seenAt'] ?? null,
			], $decisions));
		}, $this->db);
	}

	#[\Override]
	public function markWritten(string $userId, string $connectionId, array $written): void {
		$this->atomic(function () use ($userId, $connectionId, $written): void {
			foreach ($written as $assetId => $state) {
				$query = $this->db->getQueryBuilder();
				$expr = $query->expr();
				$query->update(self::ASSETS)
					->set('written_flag', $query->createNamedParameter($state->flag->value))
					->set('written_rating', $query->createNamedParameter($state->rating, IQueryBuilder::PARAM_INT))
					->set('written_immich_rating', $query->createNamedParameter($state->immichRating, $state->immichRating === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT))
					->where($expr->eq('connection_id', $query->createNamedParameter($connectionId)))
					->andWhere($expr->eq('asset_id', $query->createNamedParameter($assetId)))
					->andWhere($expr->eq('user_id', $query->createNamedParameter($userId)))
					->executeStatement();
			}
		}, $this->db);
	}

	#[\Override]
	public function markHidden(string $userId, string $connectionId, array $hidden): void {
		$this->atomic(function () use ($userId, $connectionId, $hidden): void {
			foreach ([true, false] as $isHidden) {
				$ids = array_map(strval(...), array_keys(array_filter($hidden, static fn (bool $value): bool => $value === $isHidden)));
				foreach (array_chunk($ids, self::IN_CHUNK) as $chunk) {
					$query = $this->db->getQueryBuilder();
					$expr = $query->expr();
					$query->update(self::ASSETS)
						->set('hidden', $query->createNamedParameter($isHidden, IQueryBuilder::PARAM_BOOL))
						->where($expr->eq('connection_id', $query->createNamedParameter($connectionId)))
						->andWhere($expr->eq('user_id', $query->createNamedParameter($userId)))
						->andWhere($expr->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
						->executeStatement();
				}
			}
		}, $this->db);
	}

	#[\Override]
	public function markMissing(string $userId, string $connectionId, array $missing, int $since): void {
		$this->atomic(function () use ($userId, $connectionId, $missing, $since): void {
			foreach ([true, false] as $isMissing) {
				$ids = array_map(strval(...), array_keys(array_filter($missing, static fn (bool $value): bool => $value === $isMissing)));
				foreach (array_chunk($ids, self::IN_CHUNK) as $chunk) {
					$query = $this->ownedUpdate($userId, $connectionId, $chunk);
					$expr = $query->expr();
					if ($isMissing) {
						$query->set('missing_since', $query->createNamedParameter($since, IQueryBuilder::PARAM_INT))->andWhere($expr->isNull('missing_since'));
					} else {
						$query->set('missing_since', $query->createNamedParameter(null, IQueryBuilder::PARAM_NULL))->andWhere($expr->isNotNull('missing_since'));
					}
					$query->executeStatement();
				}
			}
		}, $this->db);
	}

	#[\Override]
	public function missingSince(string $userId, string $connectionId, array $assetIds): array {
		$since = [];
		foreach (array_chunk($assetIds, self::IN_CHUNK) as $chunk) {
			$query = $this->db->getQueryBuilder();
			$expr = $query->expr();
			$query->select('asset_id', 'missing_since')->from(self::DECISIONS)
				->where($expr->eq('source', $query->createNamedParameter(self::SOURCE)))
				->andWhere($expr->eq('connection_id', $query->createNamedParameter($connectionId)))
				->andWhere($expr->eq('user_id', $query->createNamedParameter($userId)))
				->andWhere($expr->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
				->andWhere($expr->isNotNull('missing_since'));
			foreach ($this->rows($query) as $row) {
				$since[(string)$row['asset_id']] = (int)$row['missing_since'];
			}
		}
		return $since;
	}

	#[\Override]
	public function find(string $userId, string $connectionId, array $assetIds): array {
		$found = [];
		foreach (array_chunk($assetIds, self::IN_CHUNK) as $chunk) {
			$query = $this->owned($userId, $connectionId);
			$query->andWhere($query->expr()->in('d.asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
			foreach ($this->rows($query) as $row) {
				$decision = self::fromRow($row);
				$found[$decision->assetId] = $decision;
			}
		}
		return $found;
	}

	#[\Override]
	public function candidates(string $userId, string $connectionId, ?string $afterAssetId, int $limit): array {
		$query = $this->owned($userId, $connectionId);
		if ($afterAssetId !== null) {
			$query->andWhere($query->expr()->gt('d.asset_id', $query->createNamedParameter($afterAssetId)));
		}
		$query->orderBy('d.asset_id')->setMaxResults($limit);
		return array_map(self::fromRow(...), $this->rows($query));
	}

	#[\Override]
	public function page(string $userId, string $connectionId, ListingFilters $filters, ?array $after, int $limit): array {
		$query = $this->owned($userId, $connectionId);
		ImmichListingQuery::whereFacets($query, $filters);
		ImmichListingQuery::whereDecisions($query, $filters->decisions);
		ImmichListingQuery::pageAfter($query, $after, $limit);
		return array_map(self::fromRow(...), $this->rows($query));
	}

	#[\Override]
	public function groups(string $userId, string $connectionId, ListingFilters $filters): array {
		$query = $this->joined($userId, $connectionId);
		$query->andWhere($query->expr()->orX($query->expr()->isNull('a.hidden'), $query->expr()->eq('a.hidden', $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))));
		$query->select('d.flag', 'd.rating', 'd.colour_label')->selectAlias($query->func()->count('*'), 'count')->groupBy('d.flag', 'd.rating', 'd.colour_label');
		ImmichListingQuery::whereFacets($query, $filters);
		return array_map(static fn (array $row): array => [
			'flag' => Flag::from((string)$row['flag']),
			'rating' => (int)$row['rating'],
			'colourLabel' => $row['colour_label'] === null ? null : ColourLabel::from((string)$row['colour_label']),
			'count' => (int)$row['count'],
		], $this->rows($query));
	}

	#[\Override]
	public function remove(string $userId, string $connectionId, array $assetIds): void {
		foreach (array_chunk($assetIds, self::IN_CHUNK) as $chunk) {
			foreach ([self::DECISIONS, self::ASSETS] as $table) {
				$query = $this->deleteFrom($table, $connectionId);
				$query->andWhere($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
					->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
					->executeStatement();
			}
		}
	}

	/** Counts the removed decisions; the facets of the same pairs go with them. */
	#[\Override]
	public function keepOnly(array $kept): int {
		$removed = 0;
		foreach ([self::DECISIONS, self::ASSETS] as $table) {
			$query = $this->db->getQueryBuilder();
			$query->selectDistinct(['connection_id', 'user_id'])->from($table);
			if ($table === self::DECISIONS) {
				$query->where($query->expr()->eq('source', $query->createNamedParameter(self::SOURCE)));
			}
			foreach ($this->rows($query) as $row) {
				$pair = [(string)$row['connection_id'], (string)$row['user_id']];
				if (!in_array($pair, $kept, true)) {
					$delete = $this->deleteFrom($table, $pair[0]);
					$deleted = $delete->andWhere($delete->expr()->eq('user_id', $delete->createNamedParameter($pair[1])))->executeStatement();
					$removed += $table === self::DECISIONS ? $deleted : 0;
				}
			}
		}
		return $removed;
	}

	/** A file row has no user, so only the user's Immich rows go. */
	#[\Override]
	public function forgetUser(string $userId): void {
		$this->deleteUserRows(self::DECISIONS, $userId);
		$this->deleteUserRows(self::ASSETS, $userId);
	}

	/**
	 * The written columns of those of the assets that have a row under the connection, whoever kept them.
	 * @param list<string> $assetIds
	 * @return array<string, WrittenState> by asset id
	 */
	private function writtenOf(string $connectionId, array $assetIds): array {
		$query = $this->db->getQueryBuilder();
		$query->select('asset_id', 'written_flag', 'written_rating', 'written_immich_rating')->from(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($query->expr()->isNotNull('written_flag'));
		$written = [];
		foreach ($this->rows($query) as $row) {
			$written[(string)$row['asset_id']] = self::writtenFromRow($row);
		}
		return $written;
	}

	/**
	 * Those of the assets whose row under the connection is marked hidden, as keys.
	 * @param list<string> $assetIds
	 * @return array<string, true>
	 */
	private function hiddenOf(string $connectionId, array $assetIds): array {
		$query = $this->db->getQueryBuilder();
		$query->select('asset_id')->from(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($query->expr()->eq('hidden', $query->createNamedParameter(true, IQueryBuilder::PARAM_BOOL)));
		return array_fill_keys(array_map(static fn (array $row): string => (string)$row['asset_id'], $this->rows($query)), true);
	}

	/**
	 * What the classification stored for those of the assets it has seen; its kind outlives a save from an older listing (IMMICH-006).
	 * @param list<string> $assetIds
	 * @return array<string, array{kind: string, rule: ?string, seenAt: int}> by asset id
	 */
	private function classifiedOf(string $connectionId, array $assetIds): array {
		$query = $this->db->getQueryBuilder();
		$query->select('asset_id', 'kind', 'kind_rule', 'seen_at')->from(self::ASSETS)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($query->expr()->isNotNull('seen_at'));
		$classified = [];
		foreach ($this->rows($query) as $row) {
			$classified[(string)$row['asset_id']] = ['kind' => (string)$row['kind'], 'rule' => $row['kind_rule'] === null ? null : (string)$row['kind_rule'], 'seenAt' => (int)$row['seen_at']];
		}
		return $classified;
	}

	/**
	 * Takes the asset rows' locks by a write that changes nothing, so what is read next is what a running classification left.
	 * @param list<string> $assetIds
	 */
	private function lockAssets(string $connectionId, array $assetIds): void {
		$query = $this->db->getQueryBuilder();
		$query->update(self::ASSETS)->set('connection_id', $query->createNamedParameter($connectionId))
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))
			->executeStatement();
	}

	/**
	 * Deletes the connection's rows of those assets from the table.
	 * @param list<string> $assetIds
	 */
	private function deleteChunk(string $table, string $connectionId, array $assetIds): void {
		$query = $this->deleteFrom($table, $connectionId);
		$query->andWhere($query->expr()->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)))->executeStatement();
	}

	/**
	 * An update of the user's Immich decision rows of those assets under the connection.
	 * @param list<string> $assetIds
	 */
	private function ownedUpdate(string $userId, string $connectionId, array $assetIds): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		return $query->update(self::DECISIONS)
			->where($expr->eq('source', $query->createNamedParameter(self::SOURCE)))
			->andWhere($expr->eq('connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($expr->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($expr->in('asset_id', $query->createNamedParameter($assetIds, IQueryBuilder::PARAM_STR_ARRAY)));
	}

	/** A delete of the connection's rows in the asset table, or of its Immich rows in the decision table. */
	private function deleteFrom(string $table, string $connectionId): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$query->delete($table)->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)));
		if ($table === self::DECISIONS) {
			$query->andWhere($query->expr()->eq('source', $query->createNamedParameter(self::SOURCE)));
		}
		return $query;
	}
}
