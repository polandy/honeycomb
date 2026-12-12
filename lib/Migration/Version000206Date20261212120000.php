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
 * The EXIF orientation a sidecar states, in the XMP cache (LOUPE-004.3, ADR 0055).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000206Date20261212120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_xmp_cache';
	private const string COLUMN = 'orientation';

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable(self::TABLE) || $schema->getTable(self::TABLE)->hasColumn(self::COLUMN)) {
			return null;
		}
		$schema->getTable(self::TABLE)->addColumn(self::COLUMN, Types::SMALLINT, ['notnull' => false]);
		return $schema;
	}
}
