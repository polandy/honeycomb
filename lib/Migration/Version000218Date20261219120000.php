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
 * The duplicates cleanup log: each file a cleanup run moved to the trash bin, for *Restore* after a reload (DUPLICATES-006, ADR 0122).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000218Date20261219120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_cleanup_log';
	private const int USER_LENGTH = 64;
	private const int RUN_LENGTH = 16;
	private const int PATH_LENGTH = 4000;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('run_id', Types::STRING, ['notnull' => true, 'length' => self::RUN_LENGTH]);
		$table->addColumn('lead_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('folder', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('bytes', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('recorded_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('state', Types::SMALLINT, ['notnull' => true, 'default' => 0]);
		$table->setPrimaryKey(['id']);
		$table->addIndex(['user_id', 'run_id'], self::TABLE . '_user_id_run_id');
		$table->addIndex(['user_id', 'recorded_at'], self::TABLE . '_user_id_recorded_at');
		return $schema;
	}
}
