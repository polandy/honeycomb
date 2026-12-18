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
 * The folder kind a user set on a folder, by its file id (DUPLICATES-008, ADR 0120).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000216Date20261218140000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_folder_kinds';
	private const int USER_LENGTH = 64;
	private const int KIND_LENGTH = 16;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('kind', Types::STRING, ['notnull' => true, 'length' => self::KIND_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'folder_id'], self::TABLE . '_user_id_folder_id');
		return $schema;
	}
}
