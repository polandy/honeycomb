<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Trash\TrashBinArrival;
use OCP\Files\IRootFolder;
use OCP\Files\ISetupManager;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** Deletes of two users in one process against the real `files_trashbin`: what a missing teardown does, and that it is told apart (DELETE-001.26, DELETE-005.56). */
#[Group('canary')]
final class TrashBinArrivalContractTest extends DbTestCase {
	private const string PASSWORD = 'honeycomb-trash-Passw0rd-long!';

	private static int $usersMade = 0;
	/** @var list<string> */
	private array $uids = [];

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		Server::get(ISetupManager::class)->tearDown();
		foreach (['first', 'second'] as $name) {
			// A user per test: Nextcloud keeps the mounts of a deleted user for the rest of the process.
			$uid = "hc-trash-$name-" . ++self::$usersMade;
			Server::get(IUserManager::class)->get($uid)?->delete();
			Server::get(IUserManager::class)->createUser($uid, self::PASSWORD);
			$this->uids[] = $uid;
		}
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ($this->uids as $uid) {
			Server::get(IUserManager::class)->get($uid)?->delete();
		}
		Server::get(ISetupManager::class)->tearDown();
		parent::tearDown();
	}

	/** Deletes a new file of the user and answers whether the trash bin kept it. */
	private function keptAfterDelete(string $uid): bool {
		$file = Server::get(IRootFolder::class)->getUserFolder($uid)->newFile('arrival.jpg', 'twelve bytes');
		$fileId = $file->getId();
		$file->delete();
		return Server::get(TrashBinArrival::class)->kept($fileId);
	}

	// spec: DELETE-005.56
	public function testATeardownBetweenTwoUsersKeepsBothFiles(): void {
		$this->assertTrue($this->keptAfterDelete($this->uids[0]));
		Server::get(ISetupManager::class)->tearDown();
		$this->assertTrue($this->keptAfterDelete($this->uids[1]));
	}

	// spec: DELETE-001.26
	public function testAFileNextcloudDeletedForGoodWithoutAnErrorIsNotKept(): void {
		$this->assertTrue($this->keptAfterDelete($this->uids[0]));
		$this->assertFalse($this->keptAfterDelete($this->uids[1]));
	}
}
