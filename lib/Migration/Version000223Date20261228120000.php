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
 * The photos of a tag run of the selection folders and how each ended (SELFOLDERS-004, ADR 0134).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000223Date20261228120000 extends SimpleMigrationStep {
	private const string QUEUE = 'honeycomb_selfolders_queue';
	private const int USER_LENGTH = 64;
	private const int RUN_LENGTH = 32;
	private const int WORD_LENGTH = 16;
	private const int PATH_LENGTH = 4000;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::QUEUE)) {
			return null;
		}
		$table = $schema->createTable(self::QUEUE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('run_id', Types::STRING, ['notnull' => true, 'length' => self::RUN_LENGTH]);
		$table->addColumn('removing', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('tags', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('state', Types::STRING, ['notnull' => true, 'length' => self::WORD_LENGTH]);
		$table->addColumn('reason', Types::STRING, ['notnull' => false, 'length' => self::WORD_LENGTH]);
		$table->addColumn('path', Types::STRING, ['notnull' => false, 'length' => self::PATH_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addIndex(['user_id', 'state'], self::QUEUE . '_user_id_state');
		return $schema;
	}
}
