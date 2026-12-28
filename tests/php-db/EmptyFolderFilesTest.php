<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Service\Folder\CleanupRuns;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Storage\IStorage;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;

/** *Remove empty folder…* on real files: what Nextcloud's listing leaves out keeps the folder (DUPLICATES-006.26). */
final class EmptyFolderFilesTest extends DbTestCase {
	use UserFiles;
	use WritesBehindTheCache;

	private const string USER = 'honeycomb-emptyfolder';
	private const string PASSWORD = 'honeycomb-emptyfolder-Passw0rd-long!';
	private const string RUN = 'abcdefgh12345678';

	private static int $tests = 0;
	private string $uid;
	private string $otherUid;
	private IUser $user;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->uid = $this->otherUid = self::USER . '-' . ++self::$tests;
		$users = Server::get(IUserManager::class);
		$users->get($this->uid)?->delete();
		$user = $users->createUser($this->uid, self::PASSWORD);
		assert($user instanceof IUser);
		$this->user = $user;
	}

	#[\Override]
	protected function tearDown(): void {
		$this->user->delete();
		parent::tearDown();
	}

	/** Runs the two steps of the folder route: the check, then the move to the trash bin when nothing speaks against it. */
	private function remove(Folder $folder): ?string {
		$refusal = Server::get(CleanupRuns::class)->refusal($this->user, self::RUN, $folder->getId());
		if ($refusal === null) {
			Server::get(FolderTrash::class)->trash($this->user, $folder->getId());
		}
		return $refusal;
	}

	/** The folder of the user, noted as a source folder of the run. */
	private function sourceFolder(string $path): Folder {
		$folder = $this->folderAt($this->home($this->uid), $path);
		Server::get(CleanupLogStore::class)->record($this->uid, [new CleanupEntry(self::RUN, 1, 1, $folder->getId(), ltrim($path, '/'), 1, Server::get(ITimeFactory::class)->getTime())]);
		return $folder;
	}

	/**
	 * Hides every file or folder of the name from the user's listings, as a Team folder's advanced permissions do.
	 * @psalm-suppress MissingDependency, InvalidReturnType, InvalidReturnStatement the server's own classes, which the OCP stubs leave out
	 */
	private function hide(string $name): void {
		$mount = Server::get(IMountManager::class)->find('/' . $this->uid . '/files');
		$this->assertNotNull($mount);
		$mount->wrapStorage(static fn (string $mountPoint, IStorage $storage): IStorage => new HidingStorage(['storage' => $storage, 'hidden' => $name]));
	}

	// spec: DUPLICATES-006.26
	public function testAFolderWhoseOnlyChildTheUserMayNotReadStaysWithIt(): void {
		$folder = $this->sourceFolder('/Photos/Camera');
		$this->files($this->uid, ['/Photos/Camera/secret/a.jpg']);
		$onDisk = $this->localPath($folder) . '/secret/a.jpg';
		$this->hide('secret');
		$listed = $this->home($this->uid)->get('Photos/Camera');
		$this->assertInstanceOf(Folder::class, $listed);
		$this->assertSame([], $listed->getDirectoryListing());

		$this->assertSame([], Server::get(CleanupRuns::class)->emptyFolders($this->user, self::RUN));
		$this->assertSame(CleanupRuns::NOT_EMPTY, $this->remove($folder));
		$this->assertFileExists($onDisk);
	}

	// spec: DUPLICATES-006.26
	public function testAFolderWithAFileTheFileCacheDoesNotKnowStaysWithIt(): void {
		$folder = $this->sourceFolder('/Photos/Camera');
		$this->createOnDisk($folder, 'late.jpg', 'x');

		$this->assertSame(CleanupRuns::NOT_EMPTY, $this->remove($folder));
		$this->assertSame('x', $this->bytesOnDisk($folder, 'late.jpg'));
	}

	public function testAReallyEmptyFolderGoes(): void {
		$folder = $this->sourceFolder('/Photos/Camera');

		$this->assertSame([['folderId' => $folder->getId(), 'path' => 'Photos/Camera']], Server::get(CleanupRuns::class)->emptyFolders($this->user, self::RUN));
		$this->assertNull($this->remove($folder));
		$this->assertFalse($this->home($this->uid)->nodeExists('Photos/Camera'));
	}
}
