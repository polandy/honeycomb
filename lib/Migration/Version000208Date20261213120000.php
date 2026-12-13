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
 * The duplicate groups a user marked *Not duplicates*, by fingerprint (DUPLICATES-005, ADR 0097).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000208Date20261213120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_duplicate_dismissals';
	private const int USER_LENGTH = 64;
	private const int SHA256_LENGTH = 64;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('fingerprint', Types::STRING, ['notnull' => true, 'length' => self::SHA256_LENGTH]);
		$table->addColumn('dismissed_at', Types::BIGINT, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'fingerprint'], self::TABLE . '_user_id_fingerprint');
		return $schema;
	}
}
