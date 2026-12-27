<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Trash\AppDataUserJobs;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IConfig;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/** A read of a user's job in the server's own app data: beside another request's write, after another process's save, in a broken folder (XMP-009.36). */
final class AppDataUserJobsTest extends DbTestCase {
	use ProbesWriteLock;

	private const string FOLDER = 'user-jobs-test';
	/** The data directory itself, seen from the app's folder. */
	private const string DATA = '/../..';
	private IRootFolder $root;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->root = Server::get(IRootFolder::class);
		$this->forgetAppFolder();
	}

	#[\Override]
	protected function tearDown(): void {
		while ($this->db->inTransaction()) {
			$this->db->rollBack();
		}
		$this->forgetAppFolder();
	}

	private function appPath(): string {
		return $this->root->getAppDataDirectoryName() . '/honeycomb';
	}

	/** Removes the app's own folder too, as before the first open of the app. */
	private function forgetAppFolder(): void {
		try {
			$this->root->get($this->appPath())->delete();
		} catch (NotFoundException) {
			// No test stored a job.
		}
	}

	/**
	 * The app's data as another process has it, which shares nothing the server remembers per process.
	 * @psalm-suppress UndefinedClass, MixedInferredReturnType, MixedReturnStatement, MixedMethodCall the server's own class, which the OCP stubs leave out
	 */
	private function appDataOfANewProcess(): IAppData {
		return (new \OC\Files\AppData\Factory($this->root, Server::get(\OC\SystemConfig::class)))->get('honeycomb');
	}

	private function store(): AppDataUserJobs {
		return new class($this->appDataOfANewProcess(), $this->root, self::FOLDER) extends AppDataUserJobs {
			public function __construct(
				IAppData $appData,
				IRootFolder $root,
				private string $folder,
			) {
				parent::__construct($appData, $root);
			}

			#[\Override]
			protected function folderName(): string {
				return $this->folder;
			}
		};
	}

	/** Makes the test's connection answer "database is locked" at once instead of waiting, and gives back its wait. */
	private function busyTimeout(int $milliseconds): int {
		$before = (int)$this->db->executeQuery('PRAGMA busy_timeout')->fetchOne();
		$this->db->executeQuery('PRAGMA busy_timeout = ' . $milliseconds)->closeCursor();
		return $before;
	}

	// spec: XMP-009.36
	public function testAFirstReadSucceedsWhileAnotherRequestWrites(): void {
		$this->requireSqlite();
		$other = self::otherConnection();
		$wait = $this->busyTimeout(0);
		$other->exec('BEGIN IMMEDIATE');

		try {
			$this->assertNull($this->store()->load('alice'));
			$this->assertSame([], $this->store()->users());
			$this->store()->delete('alice');
		} finally {
			$other->exec('ROLLBACK');
			$this->busyTimeout($wait);
		}
	}

	// spec: XMP-009.36
	public function testAReadBeforeTheFirstJobDoesNotHideAJobAnotherProcessStoresLater(): void {
		$worker = $this->store();
		$this->assertNull($worker->load('alice'));
		$this->assertSame([], $worker->users());
		$worker->delete('alice');

		$this->store()->save('alice', ['state' => 'running']);

		$this->assertSame(['alice'], $worker->users());
		$this->assertSame(['userId' => 'alice', 'state' => 'running'], $worker->load('alice'));
		$worker->delete('alice');
		$this->assertNull($this->store()->load('alice'));
	}

	/** @return iterable<string, array{string, int, array<string, class-string>}> the folder seen from the app's, its mode, the error of each read */
	public static function brokenFolders(): iterable {
		$refused = NotPermittedException::class;
		yield 'the data directory, not readable' => [self::DATA, 0o000, ['load' => $refused, 'users' => $refused, 'delete' => $refused]];
		yield 'the data directory, readable but not to enter' => [self::DATA, 0o400, ['load' => $refused, 'users' => $refused, 'delete' => $refused]];
		yield 'the app folder, not readable' => ['', 0o000, ['load' => $refused, 'users' => $refused, 'delete' => $refused]];
		yield 'the app folder, readable but not to enter' => ['', 0o400, ['load' => $refused, 'users' => $refused, 'delete' => $refused]];
		$unlisted = StorageNotAvailableException::class;
		yield 'the folder of the jobs, not readable' => ['/' . self::FOLDER, 0o000, ['load' => $unlisted, 'users' => $unlisted, 'delete' => $unlisted]];
		yield 'the folder of the jobs, readable but not to enter' => ['/' . self::FOLDER, 0o400, ['load' => $refused, 'delete' => $refused]];
	}

	/**
	 * With the file cache's rows lost too, core answers "not found" for most of these.
	 * @param array<string, class-string> $errors
	 */
	// spec: XMP-009.36
	#[DataProvider('brokenFolders')]
	public function testAStoreThatCannotBeReadIsAnErrorAndNotNoJob(string $folder, int $mode, array $errors): void {
		$this->store()->save('alice', ['state' => 'running']);
		$appFolder = $this->root->get($this->appPath());
		$cache = $appFolder->getStorage()->getCache();
		// Resolved now: the mode is given back while the folder cannot be entered.
		$broken = (string)realpath(Server::get(IConfig::class)->getSystemValueString('datadirectory') . '/' . $this->appPath() . $folder);
		$reads = [
			'load' => fn (): ?array => $this->store()->load('alice'),
			'users' => fn (): array => $this->store()->users(),
			'delete' => function (): void {
				$this->store()->delete('alice');
			},
		];
		if ($folder === self::DATA && $mode === 0o000) {
			// The server's log file lies in the data directory, so its warning goes to PHP's error log.
			$this->expectErrorLog();
		}
		$answers = [];
		chmod($broken, $mode);

		try {
			foreach (array_keys($errors) as $name) {
				$cache->remove($appFolder->getInternalPath() . '/' . self::FOLDER);
				try {
					$answers[$name] = $reads[$name]();
				} catch (NotPermittedException|StorageNotAvailableException $e) {
					$answers[$name] = $e::class;
				}
				while ($this->db->inTransaction()) {
					$this->db->rollBack();
				}
			}
		} finally {
			chmod($broken, 0o750);
		}

		$this->assertSame($errors, $answers);
		$this->assertSame(['userId' => 'alice', 'state' => 'running'], $this->store()->load('alice'));
	}
}
