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
 * When the daily sweep first found an Immich asset missing, so its decision goes only after a week (IMMICH-003.30).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000203Date20261206120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_decisions';
	private const string COLUMN = 'missing_since';

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable(self::TABLE);
		if ($table->hasColumn(self::COLUMN)) {
			return null;
		}
		$table->addColumn(self::COLUMN, Types::BIGINT, ['notnull' => false]);
		return $schema;
	}
}
