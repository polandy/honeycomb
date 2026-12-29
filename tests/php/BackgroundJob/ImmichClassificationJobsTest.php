<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\ClassifyImmichAssets;
use OCA\Honeycomb\BackgroundJob\QueueImmichClassifications;
use OCA\Honeycomb\Immich\ClassificationStates;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\KindClassification;
use OCA\Honeycomb\Immich\KindClassifier;
use OCA\Honeycomb\Tests\Immich\FakeClassificationStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichLibrary;
use OCA\Honeycomb\Tests\Immich\FakeImmichServer;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\IAppConfig;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;

/** The hourly job queues each connection's classification, and its run goes on until the pass is done (IMMICH-006). */
final class ImmichClassificationJobsTest extends TestCase {
	use FakeImmichServer;
	use FakeUserConfigValues;

	private const string FILE = '/etc/honeycomb/immich.json';
	private const string SEARCH = 'POST /search/metadata';

	private FakeImmichLibrary $library;
	private FakeClassificationStore $store;
	private FakeLocalFiles $files;
	private FakeLogger $logger;
	/** @var list<array{string, mixed}> the class and argument of each queued job */
	private array $queued = [];
	private int $now = 1_796_000_000;
	/** @var list<string> */
	private array $deleted = [];

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->store = new FakeClassificationStore();
		$this->logger = new FakeLogger();
		$this->files = new FakeLocalFiles();
		$this->files->files['/keys/key'] = 'key';
		$this->files->files[self::FILE] = json_encode(['version' => 1, 'connections' => [self::entry('alice-phone', 'alice'), self::entry('bob-phone', 'bob', ['classifyEveryHours' => 6])]], JSON_THROW_ON_ERROR);
		$this->immichRoute(self::SEARCH, fn (array $options): array => $this->library->search($options));
		$this->immichRoute('POST /search/statistics', fn (array $options): array => $this->library->statistics($options));
	}

	// spec: IMMICH-006.18
	public function testQueuesEachConnectionThatIsDueOnce(): void {
		$this->queue();
		$this->queue();
		$this->assertSame([self::job('alice', 'alice-phone'), self::job('bob', 'bob-phone')], $this->queued);

		$this->runQueued();
		$this->now += 3_600;
		$this->queue();

		$this->assertSame([self::job('alice', 'alice-phone')], $this->queued, 'Bob\'s interval is six hours.');
	}

	// spec: IMMICH-006.18
	public function testTheQueueIsNotLeftToTheMaintenanceWindow(): void {
		$job = new QueueImmichClassifications($this->time(), $this->connections(), $this->classification(), $this->jobs());

		$this->assertTrue($job->isTimeSensitive());
	}

	public function testWithoutAValidFileNothingIsQueued(): void {
		$this->files->files[self::FILE] = '{';

		$this->queue();

		$this->assertSame([], $this->queued);
	}

	// spec: IMMICH-006.16
	public function testARunQueuesItselfWhilePagesAreLeft(): void {
		for ($n = 1; $n <= KindClassification::PAGE * KindClassification::PAGES_PER_RUN + 1; $n++) {
			$this->library->add(sprintf('%06d', $n), $n);
		}

		$this->classify(ClassifyImmichAssets::argument('alice', 'alice-phone'));
		$this->assertSame([self::job('alice', 'alice-phone')], $this->queued);
		$this->runQueued();

		$this->assertSame([], $this->queued);
		$this->assertCount(KindClassification::PAGE * KindClassification::PAGES_PER_RUN + 1, $this->store->rows);
	}

	// spec: IMMICH-006.15
	public function testAnUnreachableImmichIsLoggedAndTheHourlyJobQueuesTheRunAgain(): void {
		$this->immichDown(self::SEARCH);

		$this->classify(ClassifyImmichAssets::argument('alice', 'alice-phone'));

		$this->assertSame([], $this->queued);
		$this->assertContains(['level' => 'warning', 'line' => 'Immich classification of connection alice-phone stopped (unreachable); the hourly job goes on with it'], $this->logger->lines);
		$this->queue();
		$this->assertContains(self::job('alice', 'alice-phone'), $this->queued);
	}

	public function testAConnectionThatLeftTheFileOrAMalformedArgumentClassifiesNothing(): void {
		$this->classify(ClassifyImmichAssets::argument('bob', 'alice-phone'));
		$this->classify(['userId' => 'alice']);

		$this->assertSame([], $this->immichRequests);
		$this->assertSame([], $this->queued);
		$this->assertSame(['Immich classification of connection alice-phone stopped (unknown-connection); the hourly job goes on with it', 'Immich classification job without a user and a connection'], array_column($this->logger->lines, 'line'));
	}

	public function testADeletedUsersConnectionIsNotReadAgain(): void {
		$this->library->add('a', 1);
		$this->deleted = ['alice'];

		$this->classify(ClassifyImmichAssets::argument('alice', 'alice-phone'));

		$this->assertSame([], $this->immichRequests);
		$this->assertSame([], $this->store->rows);
	}

	private function users(): IUserManager {
		$users = $this->createStub(IUserManager::class);
		$users->method('userExists')->willReturnCallback(fn (string $userId): bool => !in_array($userId, $this->deleted, true));
		return $users;
	}

	private function queue(): void {
		$job = new QueueImmichClassifications($this->time(), $this->connections(), $this->classification(), $this->jobs());
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}

	private function classify(mixed $argument): void {
		$job = new ClassifyImmichAssets($this->time(), $this->connections(), $this->classification(), $this->jobs(), $this->users(), $this->logger);
		(new \ReflectionMethod($job, 'run'))->invoke($job, $argument);
	}

	/** Runs the jobs queued so far, as the next cron run does. */
	private function runQueued(): void {
		[$jobs, $this->queued] = [$this->queued, []];
		array_map(fn (array $job) => $this->classify($job[1]), $jobs);
	}

	/** @return array{string, array{userId: string, connectionId: string}} */
	private static function job(string $userId, string $connectionId): array {
		return [ClassifyImmichAssets::class, ClassifyImmichAssets::argument($userId, $connectionId)];
	}

	/**
	 * @param array<string, mixed> $override
	 * @return array<string, mixed>
	 */
	private static function entry(string $id, string $user, array $override = []): array {
		return ['id' => $id, 'user' => $user, 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/key', ...$override];
	}

	private function time(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return $time;
	}

	private function connections(): Connections {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturn(self::FILE);
		return new Connections($config, $this->files, new ConnectionsFileShape(), $this->logger);
	}

	private function classification(): KindClassification {
		return new KindClassification(new ImmichClient($this->immichClients(), $this->files, $this->logger, new FakeClock()), new ImmichSearchFilter(), new KindClassifier(), $this->store, new ClassificationStates($this->userConfig()), $this->time());
	}

	private function jobs(): IJobList {
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('has')->willReturnCallback(fn (string $class, mixed $argument): bool => in_array([$class, $argument], $this->queued, true));
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument): void {
			$this->queued[] = [$class, $argument];
		});
		return $jobs;
	}
}
