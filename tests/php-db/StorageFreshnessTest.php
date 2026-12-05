<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\Server;

/** The storage's answer and the rescan against the file cache of a real Nextcloud, which the stubs of tests/php cannot show. */
final class StorageFreshnessTest extends DbTestCase {
	use WritesBehindTheCache;

	private const string USER = 'honeycomb-fresh-etag';
	private const string PASSWORD = 'honeycomb-fresh-etag-Passw0rd-long!';

	private static int $tests = 0;

	private IUserManager $users;

	/** New per test: a user's mounts are set up once per process. */
	private string $uid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$this->uid = self::USER . '-' . ++self::$tests;
		$this->users->get($this->uid)?->delete();
		$this->users->createUser($this->uid, self::PASSWORD);
	}

	#[\Override]
	protected function tearDown(): void {
		$this->users->get($this->uid)?->delete();
		parent::tearDown();
	}

	// spec: DELETE-001.21
	public function testSeesAnEditTheFileCacheMissed(): void {
		$file = $this->photo();
		$cached = $file->getEtag();

		$file->getStorage()->file_put_contents($file->getInternalPath(), 'edited behind the cache');

		$fresh = (new StorageFreshness())->rescan($file);
		$this->assertNotSame('', $fresh);
		$this->assertNotSame($cached, $fresh);
	}

	// spec: DELETE-001.21
	public function testIsEmptyWhenTheRescanFindsNoFileAnymore(): void {
		$file = $this->photo();

		$file->getStorage()->unlink($file->getInternalPath());

		$this->assertSame('', (new StorageFreshness())->rescan($file));
	}

	// spec: XMP-002.15
	public function testAFileWrittenThroughNextcloudIsNotChangedBehindTheCache(): void {
		$this->assertFalse((new StorageFreshness())->changedBehindCache($this->photo()));
	}

	// spec: XMP-002.15
	public function testSeesBytesWrittenDirectlyOnTheStorageWithANewerOrOlderMtime(): void {
		$newer = $this->photo();
		$older = Server::get(IRootFolder::class)->getUserFolder($this->uid)->newFile('IMG_0002.JPG', 'jpeg');
		$this->assertInstanceOf(File::class, $older);

		$this->writeOnDisk($newer, 'JPEG', 60);
		$this->writeOnDisk($older, 'JPEG', -3600);

		$this->assertSame([true, true], [(new StorageFreshness())->changedBehindCache($newer), (new StorageFreshness())->changedBehindCache($older)]);
	}

	// spec: XMP-002.15
	public function testAFileDeletedOnTheStorageIsChangedBehindTheCache(): void {
		$file = $this->photo();

		$this->deleteOnDisk($file);

		$this->assertTrue((new StorageFreshness())->changedBehindCache($file));
	}

	// spec: XMP-002.15
	public function testTheRescanSettlesAChangeSoItIsNoLongerSeen(): void {
		$file = $this->photo();
		$this->writeOnDisk($file, 'JPEG', -3600);

		(new StorageFreshness())->rescan($file);

		$this->assertFalse((new StorageFreshness())->changedBehindCache($file));
	}

	private function photo(): File {
		$file = Server::get(IRootFolder::class)->getUserFolder($this->uid)->newFile('IMG_0001.JPG', 'jpeg');
		$this->assertInstanceOf(File::class, $file);
		return $file;
	}
}
