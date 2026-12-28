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
 * The sidecar ids of a folder summary's previews (FOLDERS-005.35, ADR 0128).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000220Date20261225120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_folder_summary';
	private const string COLUMN = 'preview_sidecars';
	private const int LENGTH = 255;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable(self::TABLE) || $schema->getTable(self::TABLE)->hasColumn(self::COLUMN)) {
			return null;
		}
		$schema->getTable(self::TABLE)->addColumn(self::COLUMN, Types::STRING, ['notnull' => false, 'length' => self::LENGTH]);
		return $schema;
	}
}
