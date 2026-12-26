<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OC\DB\Connection;
use OC\DB\MigrationService;
use OC\DB\SchemaWrapper;
use OCA\Honeycomb\Db\AppRemovalMapper;
use OCP\BackgroundJob\IJobList;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IAppConfig;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * An instance of every release since 0.2.0, with a row in each table, reaches the schema of a fresh install by the migrations since (ADR 0055).
 * @psalm-suppress UndefinedClass, InternalClass, InternalMethod, MixedAssignment, MixedMethodCall The migration runner and schema wrapper are not public API.
 */
final class SchemaUpgradeTest extends TestCase {
	private const string APP = 'honeycomb';
	/** A release's schema never changes, a later release adds its fixture beside it; `release-<version>.php` holds its migrations and rows. */
	private const string FIXTURES = __DIR__ . '/../fixtures/schema';
	/** `string(64) null default x autoincrement`: the type, its length, the null rule and the rest. */
	private const string COLUMN = '/^(\w+)(?:\((\d+)\))? (notnull|null)(?: default (\S+))?( autoincrement)?$/';
	/** `unique(a, b)`: the kind and its columns. */
	private const string INDEX = '/^(\w+)\((.*)\)$/';
	private const string EDIT_MIGRATION = '000219Date20261224120000';

	private IDBConnection $db;
	/** @var array<string, array{columns: array<string, string>, indexes: array<string, string>}>|null */
	private static ?array $fresh = null;

	#[\Override]
	protected function setUp(): void {
		$this->db = Server::get(IDBConnection::class);
	}

	/** Once for the class, as every test starts by dropping the tables itself: a full migration run costs seconds. */
	#[\Override]
	public static function tearDownAfterClass(): void {
		self::reinstall();
	}

	/**
	 * @return array<string, array{string}> every released version with a schema fixture, oldest first
	 * @psalm-suppress ForbiddenCode, PossiblyFalseIterator Lists the frozen schema fixtures, not a user file.
	 */
	public static function releases(): array {
		$versions = [];
		foreach (glob(self::FIXTURES . '/honeycomb-*.json') as $path) {
			$versions[] = substr(basename($path, '.json'), strlen('honeycomb-'));
		}
		sort($versions, SORT_NATURAL);
		return array_combine($versions, array_map(static fn (string $version): array => [$version], $versions));
	}

	#[DataProvider('releases')]
	public function testTheUpgradeFromAReleaseEndsInTheSchemaOfAFreshInstallAndKeepsItsRows(string $version): void {
		$fresh = $this->freshSchema();

		['migrations' => $migrations, 'rows' => $rows] = $this->release($version);
		$this->installRelease($version, $migrations);
		foreach ($rows as $table => $row) {
			$this->insert($table, $row);
		}
		self::migrate();

		$this->assertSame(json_encode($fresh, JSON_PRETTY_PRINT), json_encode(SchemaSnapshot::live(), JSON_PRETTY_PRINT));
		foreach ($rows as $table => $row) {
			$this->assertSame([$this->expectedRow($table, $row, $fresh[$table]['columns'])], $this->rows($table, $fresh[$table]['columns']), $table);
		}
	}

	// spec: EDIT-001.16
	public function testTheEditColumnOfTheXmpCacheIsNullableTextAndAddingItAgainChangesNothing(): void {
		$fresh = $this->freshSchema();
		self::reinstall();
		$row = ['user_id' => 'alice', 'file_id' => 7, 'kind' => 'sidecar', 'etag' => 'etag-7', 'reader' => 4, 'state' => 'read', 'edit' => '{"crs:Exposure2012":"+0.65"}'];
		$this->insert('honeycomb_xmp_cache', $row);
		$forgotten = $this->db->executeStatement('DELETE FROM *PREFIX*migrations WHERE app = ? AND version = ?', [self::APP, self::EDIT_MIGRATION]);

		self::migrate();

		$this->assertSame(1, $forgotten, 'The migration ran before and runs again.');
		$columns = $fresh['honeycomb_xmp_cache']['columns'];
		$this->assertSame('string(2000) null', $columns['edit']);
		$this->assertSame(json_encode($fresh, JSON_PRETTY_PRINT), json_encode(SchemaSnapshot::live(), JSON_PRETTY_PRINT));
		$this->assertSame([$this->expectedRow('honeycomb_xmp_cache', $row, $columns)], $this->rows('honeycomb_xmp_cache', $columns));
	}

	/**
	 * The schema of a fresh install, built once per class: it is the same for every release, and each full migration run costs seconds.
	 * @return array<string, array{columns: array<string, string>, indexes: array<string, string>}>
	 */
	private function freshSchema(): array {
		if (self::$fresh === null) {
			self::reinstall();
			self::$fresh = SchemaSnapshot::live();
		}
		return self::$fresh;
	}

	/** Drops the app's tables, whatever a test left of them, and runs every migration as a fresh install does. */
	private static function reinstall(): void {
		self::dropTables();
		self::migrate();
	}

	private static function dropTables(): void {
		(new AppRemovalMapper(Server::get(IDBConnection::class), Server::get(IAppConfig::class), Server::get(IJobList::class)))->dropTables();
	}

	private static function migrate(): void {
		(new MigrationService(self::APP, Server::get(Connection::class)))->migrate();
	}

	/**
	 * Drops today's tables and creates those of the release, with the migrations it ran recorded.
	 * @param list<string> $migrations
	 */
	private function installRelease(string $version, array $migrations): void {
		self::dropTables();
		$connection = Server::get(Connection::class);
		$schema = new SchemaWrapper($connection);
		foreach ($this->fixture(self::FIXTURES . '/honeycomb-' . $version . '.json') as $name => ['columns' => $columns, 'indexes' => $indexes]) {
			$table = $schema->createTable($name);
			foreach ($columns as $column => $description) {
				self::assertSame(1, preg_match(self::COLUMN, $description, $match), $description);
				$table->addColumn($column, $match[1], array_filter([
					'length' => ($match[2] ?? '') === '' ? null : (int)$match[2],
					'notnull' => $match[3] === 'notnull',
					'default' => self::default($match[4] ?? ''),
					'autoincrement' => ($match[5] ?? '') !== '',
				], static fn (mixed $option): bool => $option !== null));
			}
			foreach ($indexes as $index => $description) {
				self::assertSame(1, preg_match(self::INDEX, $description, $match), $description);
				$keys = explode(', ', $match[2]);
				match ($match[1]) {
					SchemaSnapshot::PRIMARY => $table->setPrimaryKey($keys),
					'unique' => $table->addUniqueIndex($keys, $index),
					default => $table->addIndex($keys, $index),
				};
			}
		}
		$connection->migrateToSchema($schema->getWrappedSchema());
		foreach ($migrations as $migration) {
			$this->db->executeStatement('INSERT INTO *PREFIX*migrations (app, version) VALUES (?, ?)', [self::APP, $migration]);
		}
	}

	private static function default(string $value): bool|int|string|null {
		return match (true) {
			$value === '' => null,
			$value === 'false' => false,
			ctype_digit($value) => (int)$value,
			default => $value,
		};
	}

	/**
	 * @psalm-suppress ForbiddenCode Reads a schema fixture, not a user file.
	 * @return array<string, array{columns: array<string, string>, indexes: array<string, string>}>
	 */
	private function fixture(string $path): array {
		/** @var array<string, array{columns: array<string, string>, indexes: array<string, string>}> */
		return json_decode((string)file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
	}

	/**
	 * @return array{migrations: list<string>, rows: array<string, array<string, bool|int|float|string|null>>}
	 * @psalm-suppress UnresolvableInclude The path is a frozen fixture chosen by the data provider.
	 */
	private function release(string $version): array {
		/** @var array{migrations: list<string>, rows: array<string, array<string, bool|int|float|string|null>>} */
		return require self::FIXTURES . '/release-' . $version . '.php';
	}

	/** @param array<string, bool|int|float|string|null> $row */
	private function insert(string $table, array $row): void {
		$query = $this->db->getQueryBuilder();
		$values = [];
		foreach ($row as $column => $value) {
			$values[$column] = $query->createNamedParameter($value, match (true) {
				is_bool($value) => IQueryBuilder::PARAM_BOOL,
				is_int($value) => IQueryBuilder::PARAM_INT,
				default => IQueryBuilder::PARAM_STR,
			});
		}
		$query->insert($table)->values($values)->executeStatement();
	}

	/**
	 * The inserted row plus every column the migrations added, at its default.
	 * @param array<string, bool|int|float|string|null> $row
	 * @param array<string, string> $columns the live columns, described
	 * @return array<string, bool|int|float|string|null>
	 */
	private function expectedRow(string $table, array $row, array $columns): array {
		$expected = [];
		foreach ($columns as $column => $description) {
			if ($column === 'id') {
				continue;
			}
			self::assertSame(1, preg_match(self::COLUMN, $description, $match), $description);
			$expected[$column] = array_key_exists($column, $row) ? $row[$column] : self::value($match[1], $match[4] ?? '');
		}
		return $expected;
	}

	/**
	 * The rows of the table, every column but the id, typed as the column description says.
	 * @param array<string, string> $columns
	 * @return list<array<string, bool|int|float|string|null>>
	 */
	private function rows(string $table, array $columns): array {
		$query = $this->db->getQueryBuilder();
		$result = $query->select('*')->from($table)->executeQuery();
		$rows = [];
		while (is_array($row = $result->fetch())) {
			$typed = [];
			foreach ($columns as $column => $description) {
				if ($column !== 'id') {
					$typed[$column] = self::value((string)strtok($description, '( '), $row[$column]);
				}
			}
			$rows[] = $typed;
		}
		$result->closeCursor();
		return $rows;
	}

	/** A database answer or a default (`''` for none) as the PHP value of a column type. */
	private static function value(string $type, mixed $raw): bool|int|float|string|null {
		if ($raw === null || $raw === '') {
			return null;
		}
		return match ($type) {
			'boolean' => in_array(strtolower((string)$raw), ['1', 'true', 't'], true),
			'bigint', 'smallint', 'integer' => (int)$raw,
			'float' => round((float)$raw, 6),
			default => (string)$raw,
		};
	}
}
