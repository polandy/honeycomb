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
 * The server runs of the selection folders, one per user and kind (SELFOLDERS-002, ADR 0129).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000221Date20261226120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_selfolders_runs';
	private const int USER_LENGTH = 64;
	private const int SHORT_LENGTH = 16;
	private const int ID_LENGTH = 32;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('kind', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('run_id', Types::STRING, ['notnull' => false, 'length' => self::ID_LENGTH]);
		$table->addColumn('state', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('asked', Types::STRING, ['notnull' => false, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('failures', Types::INTEGER, ['notnull' => true, 'default' => 0]);
		$table->addColumn('lease_token', Types::STRING, ['notnull' => false, 'length' => self::ID_LENGTH]);
		$table->addColumn('lease_until', Types::BIGINT, ['notnull' => false]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'kind'], self::TABLE . '_user_id_kind');
		return $schema;
	}
}
