<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\WrittenState;
use OCP\DB\QueryBuilder\IQueryBuilder;

/** The reads of `ImmichDecisionMapper`: a user's decisions joined to their facets, and the rows as decisions. */
trait ImmichDecisionQueries {
	private const string DECISIONS = 'honeycomb_decisions';
	private const string ASSETS = 'honeycomb_immich_assets';
	private const string SOURCE = 'immich';

	/** The user's decisions under the connection with their facets. */
	private function owned(string $userId, string $connectionId): IQueryBuilder {
		return $this->joined($userId, $connectionId)->select('d.asset_id', 'd.flag', 'd.keep_raw', 'd.rating', 'd.colour_label', 'a.taken_at', 'a.camera_model', 'a.kind', 'a.asset_updated_at', 'a.written_flag', 'a.written_rating', 'a.written_immich_rating');
	}

	/** A query of the user's decisions under the connection, `d`, joined to their facets, `a`. */
	private function joined(string $userId, string $connectionId): IQueryBuilder {
		$query = $this->db->getQueryBuilder();
		$expr = $query->expr();
		$query->from(self::DECISIONS, 'd')
			->innerJoin('d', self::ASSETS, 'a', $expr->andX($expr->eq('a.connection_id', 'd.connection_id'), $expr->eq('a.asset_id', 'd.asset_id')))
			->where($expr->eq('d.source', $query->createNamedParameter(self::SOURCE)))
			->andWhere($expr->eq('d.connection_id', $query->createNamedParameter($connectionId)))
			->andWhere($expr->eq('d.user_id', $query->createNamedParameter($userId)));
		return $query;
	}

	/** @return list<array<string, mixed>> */
	private function rows(IQueryBuilder $query): array {
		$result = $query->executeQuery();
		$rows = $result->fetchAll();
		$result->closeCursor();
		return $rows;
	}

	/** @param array<string, mixed> $row */
	private static function fromRow(array $row): AssetDecision {
		return new AssetDecision(
			(string)$row['asset_id'],
			(int)$row['rating'],
			$row['colour_label'] === null ? null : ColourLabel::from((string)$row['colour_label']),
			Flag::from((string)$row['flag']),
			(bool)$row['keep_raw'],
			(int)$row['taken_at'],
			$row['camera_model'] === null ? null : (string)$row['camera_model'],
			AssetKind::from((string)$row['kind']),
			(string)$row['asset_updated_at'],
			$row['written_flag'] === null ? null : self::writtenFromRow($row),
		);
	}

	/** @param array<string, mixed> $row with a written flag */
	private static function writtenFromRow(array $row): WrittenState {
		return new WrittenState(
			Flag::from((string)$row['written_flag']),
			(int)$row['written_rating'],
			$row['written_immich_rating'] === null ? null : (int)$row['written_immich_rating'],
		);
	}
}
