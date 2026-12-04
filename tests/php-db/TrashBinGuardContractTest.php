<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\Config\IUserConfig;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IAppConfig;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** TrashBinGuard mirrors `files_trashbin` rules; this runs it against the real app of each Nextcloud image, nightly against the next major (ADR 0070). */
#[Group('canary')]
final class TrashBinGuardContractTest extends DbTestCase {
	private const string USER = 'hc-trash-contract';
	private const string PASSWORD = 'honeycomb-trash-Passw0rd-long!';
	private const string TRASH_BIN_APP = 'files_trashbin';
	private const string SIZE_KEY = 'trashbin_size';

	private IUserManager $users;
	private static int $usersMade = 0;
	private string $uid = '';

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		// A user per test: Nextcloud keeps the mounts of a deleted user for the rest of the process.
		$this->uid = self::USER . '-' . ++self::$usersMade;
		$this->users->get($this->uid)?->delete();
		$this->users->createUser($this->uid, self::PASSWORD);
	}

	#[\Override]
	protected function tearDown(): void {
		Server::get(IAppConfig::class)->deleteKey(self::TRASH_BIN_APP, self::SIZE_KEY);
		$this->users->get($this->uid)?->delete();
		parent::tearDown();
	}

	private function guard(): TrashBinGuard {
		return new TrashBinGuard(Server::get(IUserConfig::class), Server::get(IAppConfig::class));
	}

	private function file(): File {
		$file = Server::get(IRootFolder::class)->getUserFolder($this->uid)->newFile('contract.jpg', 'twelve bytes');
		$this->assertInstanceOf(File::class, $file);
		return $file;
	}

	public function testTheTrashBinStorageClassTheGuardNamesStillExists(): void {
		$this->assertTrue(class_exists('OCA\Files_Trashbin\Storage'));
	}

	public function testAHomeFileIsOnAStorageTheTrashBinWraps(): void {
		$this->assertNull($this->guard()->refusal($this->uid, $this->file()));
	}

	public function testAServerTrashBinSizeSmallerThanTheFileIsReadAsTheSameKeyFilesTrashbinWrites(): void {
		Server::get(IAppConfig::class)->setValueString(self::TRASH_BIN_APP, self::SIZE_KEY, '1');
		$this->assertSame(TrashResult::TooLarge, $this->guard()->refusal($this->uid, $this->file()));
	}
}
