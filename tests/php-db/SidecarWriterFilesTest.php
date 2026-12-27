<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCA\Honeycomb\Service\Sidecar\SidecarWriter;
use OCP\App\IAppManager;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Lock\ILockingProvider;
use OCP\Server;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use PHPUnit\Framework\Attributes\DataProvider;

/** The checked save against the files of a real Nextcloud, where the fakes of tests/php cannot show what the server refuses. */
final class SidecarWriterFilesTest extends DbTestCase {
	use WritesBehindTheCache;

	private const string USER = 'honeycomb-sidecar';
	private const string PASSWORD = 'honeycomb-sidecar-Passw0rd-long!';
	private const string NEW = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF label="new"></rdf:RDF></x:xmpmeta>';
	private const string FRESH = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF label="fresh"></rdf:RDF></x:xmpmeta>';
	private const string PART = 'IMG_0001.NEF.xmp.part';
	/** What another program writes directly on the storage, as long as `old`. */
	private const string THEIRS = 'dk1';

	private static int $tests = 0;

	private IUserManager $users;

	/** The user and the sharing user of this test, new per test: a user's mounts are set up once per process. */
	private string $uid;
	private string $otherUid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		Server::get(IAppManager::class)->loadApp('files_versions');
		$this->users = Server::get(IUserManager::class);
		$this->uid = self::USER . '-' . ++self::$tests;
		$this->otherUid = $this->uid . '-other';
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
			$this->users->createUser($uid, self::PASSWORD);
		}
	}

	#[\Override]
	protected function tearDown(): void {
		$this->resetHooks();
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
		}
		parent::tearDown();
	}

	// spec: XMP-002.13
	public function testCreatesANewSidecarBesideItsImage(): void {
		$photos = $this->photos($this->uid);
		$photos->newFile('IMG_0002.JPG', 'jpeg');

		$results = $this->save([['path' => '/Photos/IMG_0002.JPG.xmp', 'content' => base64_encode(self::FRESH)]]);

		$sidecar = $photos->get('IMG_0002.JPG.xmp');
		$this->assertInstanceOf(File::class, $sidecar);
		$this->assertSame(self::FRESH, $sidecar->getContent());
		$this->assertSame([SidecarResult::Saved, $sidecar->getId()], [$results[0]['result'], $results[0]['fileId'] ?? null]);
		$this->assertSame(['IMG_0002.JPG', 'IMG_0002.JPG.xmp'], $this->stored($photos));
	}

	// spec: XMP-002.13
	public function testReplacesASidecarInPlaceAndKeepsTheOldBytesAsAVersion(): void {
		$this->hooksForUser();
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);

		$results = $this->save([$this->existing($sidecar, self::NEW)]);

		$saved = $photos->get('IMG_0001.NEF.xmp');
		$this->assertInstanceOf(File::class, $saved);
		$this->assertSame([self::NEW, $sidecar->getId()], [$saved->getContent(), $saved->getId()]);
		$this->assertSame([SidecarResult::Saved, $sidecar->getId(), $saved->getEtag()], [$results[0]['result'], $results[0]['fileId'] ?? null, $results[0]['etag'] ?? null]);
		$this->assertSame(['old'], $this->versions($saved));
		$this->assertSame('stale', $this->partBytes($photos));
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', self::PART], $this->stored($photos));
	}

	// spec: XMP-002.18
	public function testTheStoredSizeEqualsTheSentLengthAfterARealSave(): void {
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);
		$photos->newFile('IMG_0001.JPG', 'jpeg');

		$results = $this->save([$this->existing($sidecar, self::NEW), ['path' => '/Photos/IMG_0001.JPG.xmp', 'content' => base64_encode(self::FRESH)]]);

		$this->assertSame([SidecarResult::Saved, SidecarResult::Saved], [$results[0]['result'], $results[1]['result']]);
		$this->assertSame([strlen(self::NEW), strlen(self::FRESH)], [$results[0]['size'] ?? null, $results[1]['size'] ?? null]);
	}

	// spec: XMP-002.13
	public function testLeavesASidecarChangedSinceItWasRead(): void {
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);

		$results = $this->save([['etag' => 'stale'] + $this->existing($sidecar, self::NEW)]);

		$this->assertSame([SidecarResult::Changed], array_column($results, 'result'));
		$this->assertSame('old', $sidecar->getContent());
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', self::PART], $this->stored($photos));
	}

	// spec: XMP-002.13
	public function testRefusesBothSavesInAFolderSharedReadOnly(): void {
		$theirs = $this->photos($this->otherUid);
		$theirs->newFile('IMG_0002.JPG', 'jpeg');
		$sidecar = $this->sidecarWithPart($theirs);
		$this->shareReadOnly($theirs);
		$shared = $this->home($this->uid)->get('Photos');
		$this->assertInstanceOf(Folder::class, $shared);
		$received = $shared->get('IMG_0001.NEF.xmp');
		$this->assertInstanceOf(File::class, $received);

		$results = $this->save([$this->existing($received, self::NEW), ['path' => '/Photos/IMG_0002.JPG.xmp', 'content' => base64_encode(self::FRESH)]]);

		$this->assertSame([SidecarResult::NotPermitted, SidecarResult::NotPermitted], array_column($results, 'result'));
		$this->assertSame('old', $sidecar->getContent());
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', self::PART, 'IMG_0002.JPG'], $this->stored($theirs));
	}

	/** @return array<string, array{int<0, 31>, SidecarResult, string}> */
	public static function singleFileShares(): array {
		return [
			'read only' => [Constants::PERMISSION_READ, SidecarResult::NotPermitted, 'old'],
			'with Edit' => [Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE, SidecarResult::Saved, self::NEW],
		];
	}

	/** @param int<0, 31> $permissions */
	// spec: XMP-002.22
	#[DataProvider('singleFileShares')]
	public function testAPhotoSharedAloneGetsASidecarOnlyWithEdit(int $permissions, SidecarResult $expected, string $bytes): void {
		$this->share($this->photos($this->otherUid)->newFile('IMG_0001.JPG', 'jpeg'), $permissions);
		$home = $this->home($this->uid);
		$left = $home->newFile('IMG_0001.JPG.xmp', 'old');

		$results = $this->save([['path' => '/IMG_0001.xmp', 'content' => base64_encode(self::FRESH)], $this->existing($left, self::NEW)]);

		$this->assertSame([$expected, $expected], array_column($results, 'result'));
		$this->assertSame($expected === SidecarResult::Saved, $home->nodeExists('IMG_0001.xmp'));
		$this->assertSame($bytes, $left->getContent());
	}

	// spec: XMP-002.13
	public function testReportsASidecarAnotherRequestHoldsALockOn(): void {
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);
		$sidecar->lock(ILockingProvider::LOCK_SHARED);
		try {
			$results = $this->save([$this->existing($sidecar, self::NEW)]);
		} finally {
			$sidecar->unlock(ILockingProvider::LOCK_SHARED);
		}

		$this->assertSame([SidecarResult::Locked], array_column($results, 'result'));
		$this->assertSame('old', $sidecar->getContent());
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', self::PART], $this->stored($photos));
	}

	/** @return array<string, array{int}> */
	public static function mtimeShifts(): array {
		return ['newer mtime' => [60], 'older mtime' => [-3600]];
	}

	// spec: XMP-002.15
	#[DataProvider('mtimeShifts')]
	public function testLeavesASidecarChangedOnTheStorageBehindTheCacheAndSavesTheOthers(int $shift): void {
		$photos = $this->photos($this->uid);
		$photos->newFile('IMG_0002.JPG', 'jpeg');
		$sidecar = $this->sidecarWithPart($photos);
		$seen = $this->existing($sidecar, self::NEW);

		$this->writeOnDisk($sidecar, self::THEIRS, $shift);
		$results = $this->save([$seen, ['path' => '/Photos/IMG_0002.JPG.xmp', 'content' => base64_encode(self::FRESH)]]);

		$this->assertSame([SidecarResult::Changed, SidecarResult::Saved], array_column($results, 'result'));
		$this->assertSame(self::THEIRS, $this->bytesOnDisk($sidecar));
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', self::PART, 'IMG_0002.JPG', 'IMG_0002.JPG.xmp'], $this->stored($photos));
	}

	// spec: XMP-002.15
	public function testASidecarDeletedOnTheStorageBehindTheCacheIsNotFound(): void {
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);
		$seen = $this->existing($sidecar, self::NEW);

		$this->deleteOnDisk($sidecar);
		$results = $this->save([$seen]);

		$this->assertSame([SidecarResult::NotFound], array_column($results, 'result'));
		$this->assertSame(['IMG_0001.NEF', self::PART], $this->stored($photos));
	}

	// spec: XMP-002.16
	public function testLookupAnswersTheStoragesBytesAndTheEtagAfterARescan(): void {
		$photos = $this->photos($this->uid);
		$sidecar = $this->sidecarWithPart($photos);
		$cached = $sidecar->getEtag();

		$this->writeOnDisk($sidecar, self::THEIRS, -3600);
		$read = $this->lookup([$sidecar->getId()])[0];
		$results = $this->save([['fileId' => $sidecar->getId(), 'etag' => $read['etag'] ?? '', 'size' => (int)($read['size'] ?? 0), 'content' => base64_encode(self::NEW)]]);

		$this->assertSame([SidecarResult::Read, base64_encode(self::THEIRS)], [$read['result'], $read['content'] ?? null]);
		$this->assertNotSame($cached, $read['etag'] ?? $cached);
		$this->assertSame([SidecarResult::Saved], array_column($results, 'result'));
	}

	// spec: XMP-002.17
	public function testANewSidecarNeverReplacesAFileOnlyTheStorageKnows(): void {
		$photos = $this->photos($this->uid);
		$photos->newFile('IMG_0002.JPG', 'jpeg');
		$this->createOnDisk($photos, 'IMG_0002.JPG.xmp', self::THEIRS);
		$results = $this->save([['path' => '/Photos/IMG_0002.JPG.xmp', 'content' => base64_encode(self::FRESH)]]);

		$this->assertSame([SidecarResult::Changed], array_column($results, 'result'));
		$this->assertSame(self::THEIRS, $this->bytesOnDisk($photos, 'IMG_0002.JPG.xmp'));
		$this->assertTrue($photos->nodeExists('IMG_0002.JPG.xmp'));
	}

	/**
	 * @param list<int> $fileIds
	 * @return list<array{fileId: int, result: SidecarResult, content?: string, etag?: string, size?: int|float, mtime?: int}>
	 */
	private function lookup(array $fileIds): array {
		$user = $this->users->get($this->uid);
		$this->assertInstanceOf(IUser::class, $user);
		return Server::get(SidecarReader::class)->lookup($user, $fileIds);
	}

	/**
	 * @param list<array<string, mixed>> $sidecars
	 * @return list<array{result: SidecarResult, fileId?: int, etag?: string, size?: int|float, mtime?: int, recorded?: list<int>}>
	 */
	private function save(array $sidecars): array {
		$user = $this->users->get($this->uid);
		$this->assertInstanceOf(IUser::class, $user);
		return Server::get(SidecarWriter::class)->save($user, $sidecars);
	}

	/** @return array<string, mixed> */
	private function existing(File $sidecar, string $content): array {
		return ['fileId' => $sidecar->getId(), 'etag' => $sidecar->getEtag(), 'size' => (int)$sidecar->getSize(), 'content' => base64_encode($content)];
	}

	private function home(string $uid): Folder {
		return Server::get(IRootFolder::class)->getUserFolder($uid);
	}

	private function photos(string $uid): Folder {
		return $this->home($uid)->newFolder('Photos');
	}

	/** A RAW with the sidecar `old` and, beside it, the part file an older save left on the storage. */
	private function sidecarWithPart(Folder $photos): File {
		$photos->newFile('IMG_0001.NEF', 'raw');
		$sidecar = $photos->newFile('IMG_0001.NEF.xmp', 'old');
		$photos->getStorage()->file_put_contents($photos->getInternalPath() . '/' . self::PART, 'stale');
		return $sidecar;
	}

	private function partBytes(Folder $photos): string|false {
		return $photos->getStorage()->file_get_contents($photos->getInternalPath() . '/' . self::PART);
	}

	/**
	 * The names on the folder's storage, part files included, which the file cache leaves out.
	 * @return list<string>
	 */
	private function stored(Folder $folder): array {
		$dir = $folder->getStorage()->opendir($folder->getInternalPath());
		$this->assertIsResource($dir);
		$names = [];
		while (($name = readdir($dir)) !== false) {
			if ($name !== '.' && $name !== '..') {
				$names[] = $name;
			}
		}
		closedir($dir);
		sort($names);
		return $names;
	}

	/**
	 * Makes the user's files the process's default view, the only one whose writes fire the hooks the versions app listens to.
	 * @psalm-suppress UndefinedClass the server's own classes, which the OCP stubs leave out
	 */
	private function hooksForUser(): void {
		\OC\Files\Filesystem::reset();
		\OC_Util::setupFS($this->uid);
	}

	/** @psalm-suppress UndefinedClass the server's own class, which the OCP stubs leave out */
	private function resetHooks(): void {
		\OC\Files\Filesystem::reset();
	}

	/**
	 * The bytes of each version file the versions app keeps of the sidecar.
	 * @return list<string>
	 */
	private function versions(File $sidecar): array {
		$folder = Server::get(IRootFolder::class)->get('/' . $this->uid . '/files_versions/Photos');
		$this->assertInstanceOf(Folder::class, $folder);
		$bytes = [];
		foreach ($folder->getDirectoryListing() as $version) {
			if ($version instanceof File && str_starts_with($version->getName(), $sidecar->getName() . '.v')) {
				$bytes[] = $version->getContent();
			}
		}
		return $bytes;
	}

	private function shareReadOnly(Folder $folder): void {
		$this->share($folder, Constants::PERMISSION_READ);
	}

	/** @param int<0, 31> $permissions */
	private function share(File|Folder $node, int $permissions): void {
		$shares = Server::get(IShareManager::class);
		$share = $shares->newShare();
		$share->setNode($node)->setShareType(IShare::TYPE_USER)->setSharedWith($this->uid)
			->setSharedBy($this->otherUid)->setShareOwner($this->otherUid)->setPermissions($permissions);
		$shares->createShare($share);
	}
}
