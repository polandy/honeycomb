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
 * The matched rule of a classified Immich asset and when a pass last saw it, with the index its counts and pages use (IMMICH-006, ADR 0077).
 * @psalm-suppress UnusedClass Nextcloud runs it by its name.
 */
final class Version000224Date20261229120000 extends SimpleMigrationStep {
	private const string TABLE = 'honeycomb_immich_assets';
	private const string RULE = 'kind_rule';
	private const string SEEN = 'seen_at';
	private const int RULE_LENGTH = 32;
	private const array KIND_COLUMNS = ['connection_id', 'kind', 'taken_at'];
	private const string KIND_INDEX = self::TABLE . '_connection_id_kind_taken_at';

	#[\Override]
	public function changeSchema(IOutput $output, \Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable(self::TABLE);
		if (!$table->hasColumn(self::RULE)) {
			$table->addColumn(self::RULE, Types::STRING, ['notnull' => false, 'length' => self::RULE_LENGTH]);
		}
		if (!$table->hasColumn(self::SEEN)) {
			$table->addColumn(self::SEEN, Types::BIGINT, ['notnull' => false]);
		}
		if (!$table->hasIndex(self::KIND_INDEX)) {
			$table->addIndex(self::KIND_COLUMNS, self::KIND_INDEX);
		}
		return $schema;
	}
}
