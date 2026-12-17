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
 * When the user kept every RAW of a done folder, on its done row (FOLDERS-006, ADR 0114).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000213Date20261217120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_folder_done';
	private const string COLUMN = 'raws_kept_at';

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable(self::TABLE) || $schema->getTable(self::TABLE)->hasColumn(self::COLUMN)) {
			return null;
		}
		$schema->getTable(self::TABLE)->addColumn(self::COLUMN, Types::BIGINT, ['notnull' => false]);
		return $schema;
	}
}
