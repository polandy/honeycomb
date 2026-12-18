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
 * The kind the user switched a selection folder to, selection or slideshow (SELFOLDERS-003.13).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000215Date20261218120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_selfolders_folders';
	private const string COLUMN = 'kind';
	private const int KIND_LENGTH = 16;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable(self::TABLE) || $schema->getTable(self::TABLE)->hasColumn(self::COLUMN)) {
			return null;
		}
		$schema->getTable(self::TABLE)->addColumn(self::COLUMN, Types::STRING, ['notnull' => false, 'length' => self::KIND_LENGTH]);
		return $schema;
	}
}
