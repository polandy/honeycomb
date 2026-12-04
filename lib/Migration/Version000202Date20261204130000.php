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
 * Marks the Immich asset rows whose asset Immich holds in its trash bin or archive, so the counts leave them out (IMMICH-002.13).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000202Date20261204130000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_immich_assets';
	private const string COLUMN = 'hidden';

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable(self::TABLE);
		if ($table->hasColumn(self::COLUMN)) {
			return null;
		}
		$table->addColumn(self::COLUMN, Types::BOOLEAN, ['notnull' => false, 'default' => false]);
		return $schema;
	}
}
