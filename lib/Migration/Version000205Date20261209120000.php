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
 * The user's own Done status of an Immich album, with the assets it held then; never written to Immich (IMMICH-005.12, ADR 0055).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000205Date20261209120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_album_done';
	private const array UNIQUE = ['user_id', 'connection_id', 'album_id'];

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('connection_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('album_id', Types::STRING, ['notnull' => true, 'length' => 64]);
		$table->addColumn('done_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('assets', Types::BIGINT, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(self::UNIQUE, self::TABLE . '_' . implode('_', self::UNIQUE));
		return $schema;
	}
}
