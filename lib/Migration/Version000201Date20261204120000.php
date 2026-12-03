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
 * Notes who saved a shared hash or sharpness value last (ADR 0046); the rows of 0.2.0 have none.
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000201Date20261204120000 extends SimpleMigrationStep {
	private const array TABLES = ['honeycomb_hashes', 'honeycomb_quality'];
	private const int USER_ID_LENGTH = 64;

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		foreach (self::TABLES as $name) {
			$table = $schema->getTable($name);
			if (!$table->hasColumn('updated_by')) {
				$table->addColumn('updated_by', Types::STRING, ['notnull' => false, 'length' => self::USER_ID_LENGTH]);
			}
		}
		return $schema;
	}
}
