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
 * The edit a sidecar holds, as short JSON in the XMP cache (EDIT-001.16, ADR 0055).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000219Date20261224120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_xmp_cache';
	private const string COLUMN = 'edit';
	private const int LENGTH = 2000;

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
