<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCP\Constants;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\Events\Node\BeforeNodeReadEvent;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IConfig;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Lock\ILockingProvider;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** The sidecar lookup against the files and the file cache of a real Nextcloud; part of the ADR 0049 canary for its raw query. */
#[Group('canary')]
final class SidecarLookupFilesTest extends DbTestCase {
	use UserFiles;
	use WritesBehindTheCache;

	private const string PASSWORD = 'honeycomb-lookup-Passw0rd-long!';
	private const int FEW = 5;
	private const int MANY = 60;

	private static int $tests = 0;

	private string $uid;
	private string $otherUid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->uid = 'honeycomb-lookup-' . ++self::$tests;
		$this->otherUid = $this->uid . '-other';
		foreach ([$this->uid, $this->otherUid] as $uid) {
			Server::get(IUserManager::class)->get($uid)?->delete();
			Server::get(IUserManager::class)->createUser($uid, self::PASSWORD);
		}
		$this->nextRequest();
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ([$this->uid, $this->otherUid] as $uid) {
			Server::get(IUserManager::class)->get($uid)?->delete();
		}
		parent::tearDown();
	}

	private function user(): IUser {
		return Server::get(IUserManager::class)->get($this->uid) ?? throw new \LogicException('The user is gone');
	}

	private static function reader(): SidecarReader {
		return Server::get(SidecarReader::class);
	}

	/** @return list<File> `$count` sidecars of the user, ten to a folder */
	private function sidecars(int $count): array {
		$home = $this->files($this->uid, array_map(static fn (int $n): string => sprintf('P/%d/IMG_%03d.NEF.xmp', intdiv($n, 10), $n), range(0, $count - 1)));
		return array_map(static function (int $n) use ($home): File {
			$file = $home->get(sprintf('P/%d/IMG_%03d.NEF.xmp', intdiv($n, 10), $n));
			assert($file instanceof File);
			return $file;
		}, range(0, $count - 1));
	}

	/**
	 * The queries of a lookup beyond those the storage itself runs to hand out the same bytes, as the wrapper of the files_lock app does per file.
	 * @param list<File> $files
	 */
	private function ownQueries(array $files): int {
		$counter = new QueryCounter(Server::get(IConfig::class));
		$fileIds = array_map(static fn (File $file): int => $file->getId(), $files);
		[, $storage] = $counter->count(static fn (): array => array_map(static fn (File $file): string|false => $file->getStorage()->file_get_contents($file->getInternalPath()), $files));
		[$answers, $all] = $counter->count(fn (): array => self::reader()->lookup($this->user(), $fileIds));
		$this->assertSame(array_fill(0, count($files), SidecarResult::Read), array_column($answers, 'result'));
		return $all - $storage;
	}

	// spec: XMP-002.25
	public function testALookupOfManySidecarsRunsNoMoreQueriesOfItsOwnThanOneOfFew(): void {
		$files = $this->sidecars(self::MANY);
		$this->ownQueries($files);

		$few = $this->ownQueries(array_slice($files, 0, self::FEW));

		$this->assertGreaterThan(0, $few);
		$this->assertSame($few, $this->ownQueries($files));
	}

	// spec: XMP-002.25
	public function testALookupOfManySidecarsInASharedFolderRunsNoMoreQueriesOfItsOwnThanOneOfFew(): void {
		$names = array_map(static fn (int $n): string => sprintf('%d/IMG_%03d.NEF.xmp', intdiv($n, 10), $n), range(0, self::MANY - 1));
		$other = $this->files($this->otherUid, array_map(static fn (string $name): string => "Shared/$name", $names));
		$this->share($other->get('Shared'), Constants::PERMISSION_READ, '/Theirs');
		$files = array_map(fn (string $name): File => $this->fileOf("Theirs/$name"), $names);
		$this->ownQueries($files);

		$few = $this->ownQueries(array_slice($files, 0, self::FEW));

		$this->assertGreaterThan(0, $few);
		$this->assertSame($few, $this->ownQueries($files));
	}

	// spec: XMP-002.25
	public function testALookupOfManySidecarsSharedAloneRunsNoMoreQueriesOfItsOwnThanOneOfFew(): void {
		$this->sidecars(self::MANY);
		$names = array_map(static fn (int $n): string => sprintf('%d/Alone_%03d.NEF.xmp', intdiv($n, 10), $n), range(0, self::MANY - 1));
		$other = $this->files($this->otherUid, array_map(static fn (string $name): string => "Private/$name", $names));
		foreach ($names as $name) {
			$this->share($other->get("Private/$name"), Constants::PERMISSION_READ, "/P/$name");
		}
		$files = array_map(fn (string $name): File => $this->fileOf("P/$name"), $names);
		$this->ownQueries($files);

		$few = $this->ownQueries(array_slice($files, 0, self::FEW));

		$this->assertGreaterThan(0, $few);
		$this->assertSame($few, $this->ownQueries($files));
	}

	// spec: XMP-002.25
	public function testAnswersOwnAndSharedSidecarsAndNothingElse(): void {
		$own = $this->sidecars(1)[0];
		$own->putContent('own bytes');
		$other = $this->files($this->otherUid, ['Shared/S.NEF.xmp', 'Private/X.NEF.xmp']);
		$shared = $other->get('Shared');
		$private = $other->get('Private/X.NEF.xmp');
		$sharedSidecar = $other->get('Shared/S.NEF.xmp');
		$this->share($shared, Constants::PERMISSION_READ, '/S');
		$image = $this->files($this->uid, ['P/IMG.JPG'])->get('P/IMG.JPG');

		$answers = self::reader()->lookup($this->user(), [$private->getId(), $sharedSidecar->getId(), $image->getId(), $own->getId()]);

		$this->assertSame([SidecarResult::NotFound, SidecarResult::Read, SidecarResult::NotFound, SidecarResult::Read], array_column($answers, 'result'));
		$this->assertSame(['x', 'own bytes'], array_map(base64_decode(...), array_column($answers, 'content')));
		$fresh = $this->home($this->uid)->get('P/0/IMG_000.NEF.xmp');
		$this->assertSame([$fresh->getEtag(), $fresh->getSize(), $fresh->getMTime()], [$answers[3]['etag'] ?? null, $answers[3]['size'] ?? null, $answers[3]['mtime'] ?? null]);
	}

	/** The answers of a lookup while another request holds the files' exclusive lock, which any read under a lock would refuse. @return list<SidecarResult> */
	private function resultsWhileLocked(File ...$files): array {
		array_walk($files, static function (File $file): void {
			$file->lock(ILockingProvider::LOCK_EXCLUSIVE);
		});
		try {
			return array_column(self::reader()->lookup($this->user(), array_values(array_map(static fn (File $file): int => $file->getId(), $files))), 'result');
		} finally {
			array_walk($files, static function (File $file): void {
				$file->unlock(ILockingProvider::LOCK_EXCLUSIVE);
			});
		}
	}

	private function fileOf(string $path): File {
		$file = $this->home($this->uid)->get($path);
		assert($file instanceof File);
		return $file;
	}

	// spec: XMP-002.25
	public function testReadsOwnSidecarsThoseInASharedFolderAndOneSharedAloneWithoutALock(): void {
		$this->sidecars(1);
		$other = $this->files($this->otherUid, ['Shared/Deep/S.NEF.xmp', 'Private/X.NEF.xmp']);
		$this->share($other->get('Shared'), Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE, '/P/Theirs');
		$this->share($other->get('Private/X.NEF.xmp'), Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE, '/P/Alone.NEF.xmp');

		$results = $this->resultsWhileLocked($this->fileOf('P/0/IMG_000.NEF.xmp'), $this->fileOf('P/Theirs/Deep/S.NEF.xmp'), $this->fileOf('P/Alone.NEF.xmp'));

		$this->assertSame([SidecarResult::Read, SidecarResult::Read, SidecarResult::Read], $results);
	}

	// spec: XMP-002.26
	public function testASidecarBeingWrittenAnswersLocked(): void {
		$file = $this->sidecars(1)[0];
		$this->writeOnDisk($file, 'half', 60);

		$this->assertSame([SidecarResult::Locked], $this->resultsWhileLocked($file));
	}

	// spec: XMP-002.26
	public function testASidecarChangedOnTheDiskAmongOthersAnswersItsBytesAndANewEtag(): void {
		$files = $this->sidecars(4);
		[$untouched, $newer, $older, $gone] = [$files[0], $files[1], $files[2], $files[3]];
		$before = [$newer->getEtag(), $older->getEtag()];
		$this->writeOnDisk($newer, 'y', 60);
		$this->writeOnDisk($older, 'zz', -3600);
		$this->deleteOnDisk($gone);

		$answers = self::reader()->lookup($this->user(), [$untouched->getId(), $newer->getId(), $older->getId(), $gone->getId()]);

		$this->assertSame([SidecarResult::Read, SidecarResult::Read, SidecarResult::Read, SidecarResult::NotFound], array_column($answers, 'result'));
		$this->assertSame(['x', 'y', 'zz'], array_map(base64_decode(...), array_column($answers, 'content')));
		$this->assertSame($untouched->getEtag(), $answers[0]['etag'] ?? null);
		$this->assertSame([], array_intersect($before, array_column($answers, 'etag')));
	}

	// spec: XMP-002.25
	public function testNextcloudHearsOfEachReadOnceAsOfAReadUnderItsLock(): void {
		$files = $this->sidecars(2);
		$heard = [];
		$listener = static function (BeforeNodeReadEvent $event) use (&$heard): void {
			$heard[] = $event->getNode()->getPath();
		};
		$events = Server::get(IEventDispatcher::class);
		$events->addListener(BeforeNodeReadEvent::class, $listener);
		try {
			self::reader()->lookup($this->user(), array_map(static fn (File $file): int => $file->getId(), $files));
		} finally {
			$events->removeListener(BeforeNodeReadEvent::class, $listener);
		}

		$this->assertSame(array_map(static fn (File $file): string => $file->getPath(), $files), $heard);
	}
}
