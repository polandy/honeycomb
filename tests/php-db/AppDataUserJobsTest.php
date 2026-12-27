<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Trash\AppDataUserJobs;
use OCP\Files\AppData\IAppDataFactory;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Server;

/** A read of a user's job in the server's own app data while another request writes to the database (XMP-009.34). */
final class AppDataUserJobsTest extends DbTestCase {
	use ProbesWriteLock;

	private const string FOLDER = 'user-jobs-test';
	private IAppData $appData;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->appData = Server::get(IAppDataFactory::class)->get('honeycomb');
	}

	#[\Override]
	protected function tearDown(): void {
		while ($this->db->inTransaction()) {
			$this->db->rollBack();
		}
		try {
			$this->appData->getFolder(self::FOLDER)->delete();
		} catch (NotFoundException) {
			// The read created no folder.
		}
	}

	private function store(): AppDataUserJobs {
		return new class($this->appData, self::FOLDER) extends AppDataUserJobs {
			public function __construct(
				IAppData $appData,
				private string $folder,
			) {
				parent::__construct($appData);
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

	// spec: XMP-009.34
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
}
