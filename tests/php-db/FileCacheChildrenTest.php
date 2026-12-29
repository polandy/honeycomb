<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FileCacheChildren;
use OCA\Honeycomb\Domain\Store\FolderChildrenUnreadableException;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarCheck;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\Constants;
use OCP\DB\Exception;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Cache\IWatcher;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Node;
use OCP\IDBConnection;
use OCP\IUserManager;
use OCP\Server;
use Psr\Log\NullLogger;

/**
 * The one-query read of a folder's children against the listing it replaces in the orphaned-sidecar re-check (XMP-009, ADR 0099).
 * @psalm-suppress UndefinedClass the server's own classes, which the OCP stubs leave out
 */
final class FileCacheChildrenTest extends DbTestCase {
	use UserFiles;
	use WritesBehindTheCache;

	private const string PASSWORD = 'honeycomb-children-Passw0rd-long!';

	private static int $tests = 0;

	private string $uid;
	private string $otherUid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->uid = 'honeycomb-children-' . ++self::$tests;
		$this->otherUid = $this->uid . '-other';
		foreach ([$this->uid, $this->otherUid] as $uid) {
			Server::get(IUserManager::class)->get($uid)?->delete();
			Server::get(IUserManager::class)->createUser($uid, self::PASSWORD);
		}
		\OC_Util::tearDownFS();
		\OC_Util::setupFS($this->uid);
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ([$this->uid, $this->otherUid] as $uid) {
			Server::get(IUserManager::class)->get($uid)?->delete();
		}
		parent::tearDown();
	}

	private function reader(): FileCacheChildren {
		return new FileCacheChildren($this->db, Server::get(IMimeTypeLoader::class));
	}

	private function check(): OrphanedSidecarCheck {
		return new OrphanedSidecarCheck($this->reader(), Server::get(IMountManager::class), new NullLogger());
	}

	private function folder(string $path): Folder {
		$folder = $this->home($this->uid)->get($path);
		assert($folder instanceof Folder);
		return $folder;
	}

	private function sidecar(string $path): File {
		$file = $this->home($this->uid)->get($path);
		assert($file instanceof File);
		return $file;
	}

	/**
	 * @param list<array{fileId: int, name: string, mimetype: string}> $rows
	 * @return list<array{fileId: int, name: string, mimetype: string}>
	 */
	private static function sorted(array $rows): array {
		usort($rows, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);
		return $rows;
	}

	private function assertReadsWhatTheListingLists(string $path): void {
		$listed = array_values(array_map(static fn (Node $node): array => ['fileId' => $node->getId(), 'name' => $node->getName(), 'mimetype' => $node->getMimetype()], $this->folder($path)->getDirectoryListing()));

		$this->assertNotSame([], $listed);
		$this->assertSame(self::sorted($listed), self::sorted($this->reader()->of($this->folder($path))));
	}

	// spec: XMP-009.38
	public function testAFailedQueryIsAnUnreadableFolder(): void {
		$this->files($this->uid, ['P/a.xmp']);
		$failure = $this->createStub(Exception::class);
		$query = $this->createStub(IQueryBuilder::class);
		foreach (['select', 'from', 'where', 'andWhere'] as $method) {
			$query->method($method)->willReturnSelf();
		}
		$query->method('expr')->willReturn($this->db->getQueryBuilder()->expr());
		$query->method('executeQuery')->willThrowException($failure);
		$db = $this->createStub(IDBConnection::class);
		$db->method('getQueryBuilder')->willReturn($query);

		try {
			(new FileCacheChildren($db, Server::get(IMimeTypeLoader::class)))->of($this->folder('P'));
			$this->fail('A failed query answered rows');
		} catch (FolderChildrenUnreadableException $e) {
			$this->assertSame($failure, $e->getPrevious());
		}
	}

	// spec: XMP-009.38
	public function testAnUnknownMimeTypeIsAnUnreadableFolder(): void {
		$this->files($this->uid, ['P/a.xmp']);
		$mimeTypes = $this->createStub(IMimeTypeLoader::class);
		$mimeTypes->method('getMimetypeById')->willReturn(null);
		$this->expectException(FolderChildrenUnreadableException::class);
		$this->expectExceptionMessage('Unknown mime type id');

		(new FileCacheChildren($this->db, $mimeTypes))->of($this->folder('P'));
	}

	// spec: XMP-009.37
	public function testReadsTheFilesAndFoldersTheListingListsInAHomeFolder(): void {
		$this->files($this->uid, ['P/a.xmp', 'P/.hidden.jpg', 'P/UPPER.JPG', 'P/r.srw', 'P/clip.mov', 'P/notes.txt', 'P/Sub/deeper.jpg', 'P/.dot/x.jpg', 'elsewhere.jpg']);

		$this->assertReadsWhatTheListingLists('P');
	}

	// spec: XMP-009.24, XMP-009.37
	public function testAPhotoAShareRecipientAddsBetweenTwoChecksKeepsTheSidecar(): void {
		$this->files($this->uid, ['P/IMG.jpg.xmp']);
		$shares = Server::get(\OCP\Share\IManager::class);
		$share = $shares->newShare();
		$share->setNode($this->folder('P'))->setShareType(\OCP\Share\IShare::TYPE_USER)->setSharedWith($this->otherUid)
			->setSharedBy($this->uid)->setShareOwner($this->uid)->setPermissions(Constants::PERMISSION_ALL);
		$shares->createShare($share);
		$this->assertSame(TrashResult::Trashed, $this->check()->check($this->sidecar('P/IMG.jpg.xmp')));

		\OC_Util::tearDownFS();
		\OC_Util::setupFS($this->otherUid);
		$theirs = $this->home($this->otherUid)->get('P');
		assert($theirs instanceof Folder);
		$theirs->newFile('IMG.jpg', 'x');
		\OC_Util::tearDownFS();
		\OC_Util::setupFS($this->uid);

		$this->assertSame(TrashResult::NotOrphaned, $this->check()->check($this->sidecar('P/IMG.jpg.xmp')));
		$this->assertReadsWhatTheListingLists('P');
	}

	// spec: XMP-009.39
	public function testAPhotoSharedIntoTheFolderKeepsItsSidecar(): void {
		$this->files($this->uid, ['P/IMG.jpg.xmp', 'P/lone.xmp']);
		$photo = $this->files($this->otherUid, ['IMG.jpg'])->get('IMG.jpg');
		$this->share($photo, Constants::PERMISSION_READ, '/P/IMG.jpg');
		// No full setup again: the check must find the mount by setting it up itself.
		\OC_Util::tearDownFS();

		$this->assertSame(TrashResult::NotOrphaned, $this->check()->check($this->sidecar('P/IMG.jpg.xmp')));
		$this->assertSame(TrashResult::Trashed, $this->check()->check($this->sidecar('P/lone.xmp')));
	}

	// spec: XMP-009.37
	public function testAPhotoPutOnTheDiskIsSeenWhereNextcloudChecksTheStorageForChanges(): void {
		$this->files($this->uid, ['P/IMG.jpg.xmp']);
		$folder = $this->folder('P');
		$this->createOnDisk($folder, 'IMG.jpg', 'x');
		$local = (string)$folder->getStorage()->getLocalFile($folder->getInternalPath());
		touch($local, (int)filemtime($local) + 60);
		clearstatcache(true, $local);
		$folder->getStorage()->getWatcher()->setPolicy(IWatcher::CHECK_ALWAYS);

		$this->assertSame(TrashResult::NotOrphaned, $this->check()->check($this->sidecar('P/IMG.jpg.xmp')));
	}
}
