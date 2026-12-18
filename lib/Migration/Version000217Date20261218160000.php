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
 * The folder rules of each user by folder file ids: pair rules and the migrated folder priority (DUPLICATES-007, ADR 0121).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000217Date20261218160000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_pair_rules';
	private const int USER_LENGTH = 64;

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
		$table->addColumn('partner_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('keep_id', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('position', Types::INTEGER, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'folder_id', 'partner_id'], self::TABLE . '_user_id_folder_id_partner_id');
		return $schema;
	}
}
