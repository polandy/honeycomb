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
 * What the background job read ahead for a selection-folder scan, and when a scan last worked (SELFOLDERS-002, ADR 0131).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000222Date20261226130000 extends SimpleMigrationStep {
	private const string AHEAD = 'honeycomb_selfolders_ahead';
	private const string FOLDERS = 'honeycomb_selfolders_folders';
	private const string WORKED_AT = 'worked_at';
	private const int USER_LENGTH = 64;
	private const int ETAG_LENGTH = 40;
	private const int IDS_LENGTH = 4000;
	private const int KEY_LENGTH = 255;
	private const int SHORT_LENGTH = 16;
	private const int SHA256_LENGTH = 64;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$changed = $this->ahead($schema);
		$changed = $this->workedAt($schema) || $changed;
		return $changed ? $schema : null;
	}

	private function ahead(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::AHEAD)) {
			return false;
		}
		$table = $schema->createTable(self::AHEAD);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('etag', Types::STRING, ['notnull' => true, 'length' => self::ETAG_LENGTH]);
		$table->addColumn('unreadable', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('document_ids', Types::STRING, ['notnull' => false, 'length' => self::IDS_LENGTH]);
		$table->addColumn('derived_ids', Types::STRING, ['notnull' => false, 'length' => self::IDS_LENGTH]);
		$table->addColumn('exif_key', Types::STRING, ['notnull' => false, 'length' => self::KEY_LENGTH]);
		$table->addColumn('exif_subsec', Types::STRING, ['notnull' => false, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('content_hash', Types::STRING, ['notnull' => false, 'length' => self::SHA256_LENGTH]);
		$table->addColumn('pixel_hash', Types::STRING, ['notnull' => false, 'length' => self::SHA256_LENGTH]);
		$table->addColumn('pixel_etag', Types::STRING, ['notnull' => false, 'length' => self::ETAG_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'file_id'], self::AHEAD . '_user_id_file_id');
		return true;
	}

	private function workedAt(ISchemaWrapper $schema): bool {
		if (!$schema->hasTable(self::FOLDERS) || $schema->getTable(self::FOLDERS)->hasColumn(self::WORKED_AT)) {
			return false;
		}
		$schema->getTable(self::FOLDERS)->addColumn(self::WORKED_AT, Types::BIGINT, ['notnull' => false]);
		return true;
	}
}
