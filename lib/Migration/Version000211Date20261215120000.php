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
 * The copy jobs and their photos, which the job runner works on (MOVE-006, ADR 0111).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000211Date20261215120000 extends SimpleMigrationStep {
	private const string JOBS = 'honeycomb_copy_jobs';
	private const string ITEMS = 'honeycomb_copy_items';
	private const int USER_LENGTH = 64;
	private const int PATH_LENGTH = 4000;
	private const int SHORT_LENGTH = 16;
	private const int REASON_LENGTH = 32;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$changed = $this->jobs($schema);
		$changed = $this->items($schema) || $changed;
		return $changed ? $schema : null;
	}

	private function jobs(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::JOBS)) {
			return false;
		}
		$table = $schema->createTable(self::JOBS);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('target', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('target_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('mode', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('conflict', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('write_decisions', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('permanent', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('state', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('reason', Types::STRING, ['notnull' => false, 'length' => self::REASON_LENGTH]);
		$table->addColumn('total', Types::INTEGER, ['notnull' => true]);
		$table->addColumn('lease_until', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('created_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('updated_at', Types::BIGINT, ['notnull' => true]);
		$table->setPrimaryKey(['id']);
		$table->addIndex(['user_id'], self::JOBS . '_user_id');
		return true;
	}

	private function items(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::ITEMS)) {
			return false;
		}
		$table = $schema->createTable(self::ITEMS);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('job_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('position', Types::INTEGER, ['notnull' => true]);
		$table->addColumn('files', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('xmp', Types::TEXT, ['notnull' => false]);
		$table->addColumn('result', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('outcomes', Types::TEXT, ['notnull' => false]);
		$table->addColumn('created', Types::STRING, ['notnull' => false, 'length' => self::PATH_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addIndex(['job_id'], self::ITEMS . '_job_id');
		$table->addIndex(['user_id'], self::ITEMS . '_user_id');
		return true;
	}
}
