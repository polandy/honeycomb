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
 * When the daily sweep first found an Immich connection gone, so its rows go only after 30 days (IMMICH-003.32, ADR 0085).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000204Date20261206130000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_immich_retired';
	private const array UNIQUE = ['user_id', 'connection_id'];

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('connection_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('retired_at', Types::BIGINT, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(self::UNIQUE, self::TABLE . '_' . implode('_', self::UNIQUE));
		return $schema;
	}
}
