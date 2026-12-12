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
 * The SHA-256 of each file version whose size another photo shares, for finding exact copies (DUPLICATES-001, ADR 0097).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000207Date20261212140000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_content_hashes';
	/** Nextcloud's etags are 13 or 32 characters; the visual hash table keeps 40 as well. */
	private const int ETAG_LENGTH = 40;
	private const int SHA256_LENGTH = 64;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('etag', Types::STRING, ['notnull' => true, 'length' => self::ETAG_LENGTH]);
		$table->addColumn('size', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('sha256', Types::STRING, ['notnull' => true, 'length' => self::SHA256_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['file_id'], self::TABLE . '_file_id');
		$table->addIndex(['sha256'], self::TABLE . '_sha256');
		return $schema;
	}
}
