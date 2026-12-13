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
 * The verified copies of Immich assets, the record the removal from Immich rechecks (IMMICH-009, ADR 0103).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000209Date20261213150000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_immich_copies';
	private const int USER_LENGTH = 64;
	private const int ID_LENGTH = 64;
	/** A SHA-1 in base64 has 28 characters. */
	private const int CHECKSUM_LENGTH = 28;
	private const int ETAG_LENGTH = 40;
	private const array ASSET_KEY = ['user_id', 'connection_id', 'asset_id'];
	private const array PICTURE_KEY = ['user_id', 'connection_id', 'picture_id'];

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if ($schema->hasTable(self::TABLE)) {
			return null;
		}
		$table = $schema->createTable(self::TABLE);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('connection_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('asset_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('picture_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('members', Types::INTEGER, ['notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('size', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('checksum', Types::STRING, ['notnull' => true, 'length' => self::CHECKSUM_LENGTH]);
		$table->addColumn('etag', Types::STRING, ['notnull' => true, 'length' => self::ETAG_LENGTH]);
		$table->addColumn('motion', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('recorded_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('removed_at', Types::BIGINT, ['notnull' => false]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(self::ASSET_KEY, self::TABLE . '_' . implode('_', self::ASSET_KEY));
		$table->addIndex(self::PICTURE_KEY, self::TABLE . '_' . implode('_', self::PICTURE_KEY));
		return $schema;
	}
}
