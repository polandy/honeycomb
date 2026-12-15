<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Migration;

use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * The file versions a hash run could not hash, one row per file and kind of hash (DUPLICATES-001, ADR 0110).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000211Date20261215120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_hash_failures';
	private const int ETAG_LENGTH = 40;
	private const int KIND_LENGTH = 16;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('kind', Types::STRING, ['notnull' => true, 'length' => self::KIND_LENGTH]);
		$table->addColumn('etag', Types::STRING, ['notnull' => true, 'length' => self::ETAG_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['file_id', 'kind'], self::TABLE . '_file_id_kind');
		return $schema;
	}
}
