<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Db;

use OCA\Honeycomb\Domain\Store\AppData;
use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** Counts and empties the app's tables and its preferences rows, in one transaction. */
final class AppDataMapper implements AppData {
	use TTransactional;

	private const string APP = 'honeycomb';
	private const string PREFERENCES = 'preferences';
	public const array TABLES = ['honeycomb_decisions', 'honeycomb_tag_list', 'honeycomb_series', 'honeycomb_series_files', 'honeycomb_xmp_cache', 'honeycomb_hashes', 'honeycomb_positions', 'honeycomb_stats', 'honeycomb_immich_assets', 'honeycomb_quality', 'honeycomb_folder_summary', 'honeycomb_folder_done', 'honeycomb_immich_retired', 'honeycomb_album_done', 'honeycomb_content_hashes', 'honeycomb_hash_failures', 'honeycomb_duplicate_dismissals', 'honeycomb_immich_copies', 'honeycomb_selfolders_folders', 'honeycomb_selfolders_files', 'honeycomb_selfolders_pairs', 'honeycomb_selfolders_log', 'honeycomb_selfolders_ahead', 'honeycomb_selfolders_runs', 'honeycomb_selfolders_queue', 'honeycomb_copy_jobs', 'honeycomb_copy_items', 'honeycomb_save_order', 'honeycomb_folder_kinds', 'honeycomb_pair_rules', 'honeycomb_cleanup_log'];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function count(): array {
		$counts = [];
		foreach ([...self::TABLES, self::PREFERENCES] as $table) {
			$query = $this->db->getQueryBuilder();
			$query->select($query->func()->count('*'))->from($table);
			$this->ownRows($query, $table);
			$counts[$table] = (int)$query->executeQuery()->fetchOne();
		}
		return $counts;
	}

	#[\Override]
	public function empty(): array {
		return $this->atomic(function (): array {
			$removed = [];
			foreach ([...self::TABLES, self::PREFERENCES] as $table) {
				$query = $this->db->getQueryBuilder();
				$query->delete($table);
				$this->ownRows($query, $table);
				$removed[$table] = $query->executeStatement();
			}
			return $removed;
		}, $this->db);
	}

	/** The preferences table is shared with every app, so only honeycomb's rows count. */
	private function ownRows(IQueryBuilder $query, string $table): void {
		if ($table === self::PREFERENCES) {
			$query->where($query->expr()->eq('appid', $query->createNamedParameter(self::APP)));
		}
	}
}
