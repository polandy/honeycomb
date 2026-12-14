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
 * The tables of the temporary selection-folders tool: folders, files, pairs and the run log (SELFOLDERS-001, ADR 0104, 0107).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000210Date20261214120000 extends SimpleMigrationStep {
	private const string FOLDERS = 'honeycomb_selfolders_folders';
	private const string FILES = 'honeycomb_selfolders_files';
	private const string PAIRS = 'honeycomb_selfolders_pairs';
	private const string LOG = 'honeycomb_selfolders_log';
	private const int USER_LENGTH = 64;
	private const int PATH_LENGTH = 4000;
	private const int ID_LENGTH = 32;
	private const int ETAG_LENGTH = 40;
	private const int SHA256_LENGTH = 64;
	private const int SHORT_LENGTH = 16;
	private const int TAG_LENGTH = 255;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$changed = $this->folders($schema);
		$changed = $this->files($schema) || $changed;
		$changed = $this->pairs($schema) || $changed;
		$changed = $this->log($schema) || $changed;
		return $changed ? $schema : null;
	}

	private function folders(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::FOLDERS)) {
			return false;
		}
		$table = $schema->createTable(self::FOLDERS);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('path', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('included', Types::BOOLEAN, ['notnull' => false, 'default' => true]);
		$table->addColumn('trip', Types::STRING, ['notnull' => false, 'length' => self::TAG_LENGTH]);
		$table->addColumn('scan_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('scan_pass', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('started_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('scanned_at', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('stopped', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('resolved_at', Types::BIGINT, ['notnull' => false]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'folder_id'], self::FOLDERS . '_user_id_folder_id');
		return true;
	}

	private function files(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::FILES)) {
			return false;
		}
		$table = $schema->createTable(self::FILES);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('kind', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('picture_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => false]);
		$table->addColumn('path', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('size', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('etag', Types::STRING, ['notnull' => true, 'length' => self::ETAG_LENGTH]);
		$table->addColumn('role', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('read_etag', Types::STRING, ['notnull' => false, 'length' => self::ETAG_LENGTH]);
		$table->addColumn('unreadable', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('document_ids', Types::STRING, ['notnull' => false, 'length' => self::PATH_LENGTH]);
		$table->addColumn('derived_ids', Types::STRING, ['notnull' => false, 'length' => self::PATH_LENGTH]);
		$table->addColumn('exif_key', Types::STRING, ['notnull' => false, 'length' => self::TAG_LENGTH]);
		$table->addColumn('exif_subsec', Types::STRING, ['notnull' => false, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('content_hash', Types::STRING, ['notnull' => false, 'length' => self::SHA256_LENGTH]);
		$table->addColumn('pixel_hash', Types::STRING, ['notnull' => false, 'length' => self::SHA256_LENGTH]);
		$table->addColumn('pixel_etag', Types::STRING, ['notnull' => false, 'length' => self::ETAG_LENGTH]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'file_id'], self::FILES . '_user_id_file_id');
		return true;
	}

	private function pairs(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::PAIRS)) {
			return false;
		}
		$table = $schema->createTable(self::PAIRS);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('scan_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('copy_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('rule', Types::STRING, ['notnull' => false, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('originals', Types::STRING, ['notnull' => false, 'length' => self::PATH_LENGTH]);
		$table->addColumn('pixels', Types::STRING, ['notnull' => false, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('excluded', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->addColumn('not_a_copy', Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['user_id', 'copy_id'], self::PAIRS . '_user_id_copy_id');
		return true;
	}

	private function log(ISchemaWrapper $schema): bool {
		if ($schema->hasTable(self::LOG)) {
			return false;
		}
		$table = $schema->createTable(self::LOG);
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
		$table->addColumn('user_id', Types::STRING, ['notnull' => true, 'length' => self::USER_LENGTH]);
		$table->addColumn('run_id', Types::STRING, ['notnull' => true, 'length' => self::ID_LENGTH]);
		$table->addColumn('folder_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('tags', Types::STRING, ['notnull' => true, 'length' => self::PATH_LENGTH]);
		$table->addColumn('action', Types::STRING, ['notnull' => true, 'length' => self::SHORT_LENGTH]);
		$table->addColumn('recorded_at', Types::BIGINT, ['notnull' => true]);
		$table->addColumn('removed_at', Types::BIGINT, ['notnull' => false]);
		$table->setPrimaryKey(['id']);
		$table->addIndex(['user_id', 'run_id'], self::LOG . '_user_id_run_id');
		$table->addIndex(['user_id', 'file_id'], self::LOG . '_user_id_file_id');
		return true;
	}
}
