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
use OCP\IAppConfig;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\TestCase;

/**
 * An instance of the last release reaches the schema of a fresh install by the migrations since (ADR 0055).
 * @psalm-suppress UndefinedClass, InternalClass, InternalMethod, MixedAssignment, MixedMethodCall The migration runner and schema wrapper are not public API.
 */
final class SchemaUpgradeTest extends TestCase {
	private const string APP = 'honeycomb';
	/** The migrations 0.2.0 ran; the squash of 2026-12-03 deleted the other five it shipped. */
	private const array RELEASE_MIGRATIONS = [
		'000200Date20261123200000',
		'000200Date20261125120000',
		'000200Date20261125150000',
		'000200Date20261127120000',
		'000200Date20261127180000',
		'000200Date20261128120000',
	];
	/** The schema of the last release; it never changes, a later release adds a fixture beside it. */
	private const string RELEASE = __DIR__ . '/../fixtures/schema/honeycomb-0.2.0.json';
	/** `string(64) null default x autoincrement`: the type, its length, the null rule and the rest. */
	private const string COLUMN = '/^(\w+)(?:\((\d+)\))? (notnull|null)(?: default (\S+))?( autoincrement)?$/';
	/** `unique(a, b)`: the kind and its columns. */
	private const string INDEX = '/^(\w+)\((.*)\)$/';

	private IDBConnection $db;
	private IAppConfig $config;
	private IJobList $jobs;

	#[\Override]
	protected function setUp(): void {
		$this->db = Server::get(IDBConnection::class);
		$this->config = Server::get(IAppConfig::class);
		$this->jobs = Server::get(IJobList::class);
	}

	#[\Override]
	protected function tearDown(): void {
		$this->removal()->dropTables();
		$this->migrate();
	}

	public function testTheUpgradeFromTheLastReleaseEndsInTheSchemaOfAFreshInstall(): void {
		$this->removal()->dropTables();
		$this->migrate();
		$fresh = SchemaSnapshot::live();

		$this->installRelease();
		$this->migrate();

		$this->assertSame(json_encode($fresh, JSON_PRETTY_PRINT), json_encode(SchemaSnapshot::live(), JSON_PRETTY_PRINT));
	}

	public function testTheRowsOfTheLastReleaseSurviveTheUpgradeWithoutTheBaselineRunningAgain(): void {
		$this->installRelease();
		$this->db->executeStatement("INSERT INTO *PREFIX*honeycomb_decisions (source, file_id, user_id, flag, updated_at) VALUES ('files', 7, 'alice', 'pick', 100)");

		$this->migrate();

		$this->assertSame(['file_id' => 7, 'flag' => 'pick'], $this->row('SELECT file_id, flag FROM *PREFIX*honeycomb_decisions'));
	}

	private function removal(): AppRemovalMapper {
		return new AppRemovalMapper($this->db, $this->config, $this->jobs);
	}

	private function migrate(): void {
		(new MigrationService(self::APP, Server::get(Connection::class)))->migrate();
	}

	/** Drops today's tables and creates those of the last release, with the migrations it ran recorded. */
	private function installRelease(): void {
		$this->removal()->dropTables();
		$connection = Server::get(Connection::class);
		$schema = new SchemaWrapper($connection);
		foreach ($this->fixture(self::RELEASE) as $name => ['columns' => $columns, 'indexes' => $indexes]) {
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
		foreach (self::RELEASE_MIGRATIONS as $version) {
			$this->db->executeStatement('INSERT INTO *PREFIX*migrations (app, version) VALUES (?, ?)', [self::APP, $version]);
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

	/** @return array<string, mixed> the one row the query answers, numbers as integers */
	private function row(string $sql): array {
		$row = $this->db->executeQuery($sql)->fetch();
		self::assertIsArray($row);
		return array_map(static fn (mixed $value): mixed => is_string($value) && ctype_digit($value) ? (int)$value : $value, $row);
	}
}
