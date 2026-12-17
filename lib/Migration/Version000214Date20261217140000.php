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
 * The last save order that wrote each file, so a late save of a page never overwrites its newer one (DECISIONS-001.51, ADR 0116).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000214Date20261217140000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_save_order';
	private const int SESSION_LENGTH = 32;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('session', Types::STRING, ['notnull' => true, 'length' => self::SESSION_LENGTH]);
		$table->addColumn('seq', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('seen_at', Types::BIGINT, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['file_id'], self::TABLE . '_file_id');
		$table->addIndex(['seen_at'], self::TABLE . '_seen_at');
		return $schema;
	}
}
