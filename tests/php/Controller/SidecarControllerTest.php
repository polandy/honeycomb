<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\SidecarController;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UnlockedRead;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Sidecar\MemberEtags;
use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Sidecar\SidecarWriter;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeFileIdSearch;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeStorageTimes;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\Cache\ICache;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Node;
use OCP\Files\Storage\IStorage;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use ReflectionMethod;

final class SidecarControllerTest extends TestCase {
	use StatsFixture;
	use RecordsAudit;
	use FakeFileIdSearch;

	private const string PACKET_BASE64 = 'PHg6eG1wbWV0YSB4bWxuczp4PSJhZG9iZTpuczptZXRhLyI+PHJkZjpSREYgeG1sbnM6cmRmPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjIj48L3JkZjpSREY+PC94OnhtcG1ldGE+';

	private function controller(bool $loggedIn = true): SidecarController {
		$sidecar = $this->createStub(File::class);
		$sidecar->method('getId')->willReturn(9);
		$sidecar->method('getName')->willReturn('IMG_0001.NEF.xmp');
		$sidecar->method('getEtag')->willReturn('etag-9');
		$sidecar->method('getSize')->willReturn(3);
		$sidecar->method('getMTime')->willReturn(1_700_000_000);
		$sidecar->method('isReadable')->willReturn(true);
		$sidecar->method('getContent')->willReturn('old');
		$sidecar->method('getStorage')->willReturn($this->unchangedStorage());
		$sidecar->method('getInternalPath')->willReturn('files/Photos/IMG_0001.NEF.xmp');
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getInternalPath')->willReturn('files/Photos/IMG_0001.NEF.xmp');
		$sidecar->method('getMountPoint')->willReturn($mount);
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $id === 9 ? $sidecar : null);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch(static fn (int $id): ?Node => $id === 9 ? $sidecar : null));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($loggedIn ? $user : null);
		$logger = $this->createStub(LoggerInterface::class);
		return new SidecarController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), new SidecarReader(new UserPhotos(new UserFolderResolver($root)), $logger, new StorageFreshness(), new UnlockedRead(new StorageFreshness(), $this->createStub(IEventDispatcher::class)), new FakeStorageTimes(1_700_000_000)), new SidecarWriter(new UserPhotos(new UserFolderResolver($root)), $logger, $this->stats(), new StorageFreshness(), $this->fileAudit(), new NameLock(new FakeLocks(), new LockWait(new FakeClock()), new NullLogger()), new MemberEtags(new FakeFlagStore(), new UserPhotos(new UserFolderResolver($root)), $logger)));
	}

	/** A storage that reports no change behind the file cache. */
	private function unchangedStorage(): IStorage {
		$entry = $this->createStub(ICacheEntry::class);
		$entry->method('getStorageMTime')->willReturn(1_700_000_000);
		$cache = $this->createStub(ICache::class);
		$cache->method('get')->willReturn($entry);
		$storage = $this->createStub(IStorage::class);
		$storage->method('getCache')->willReturn($cache);
		$storage->method('file_get_contents')->willReturn('old');
		$storage->method('filemtime')->willReturn(1_700_000_000);
		$storage->method('instanceOfStorage')->willReturn(false);
		return $storage;
	}

	// spec: XMP-002.1
	public function testLookupAnswersEachSidecar(): void {
		$response = $this->controller()->lookup([9, 8]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['sidecars' => [
			['fileId' => 9, 'result' => 'read', 'content' => 'b2xk', 'etag' => 'etag-9', 'size' => 3, 'mtime' => 1_700_000_000],
			['fileId' => 8, 'result' => 'notFound'],
		]], json_decode($response->render(), true));
	}

	// spec: XMP-002.6
	public function testSaveAnswersEachSidecar(): void {
		$response = $this->controller()->save([['fileId' => 8, 'etag' => 'etag-8', 'size' => 3, 'content' => self::PACKET_BASE64], ['fileId' => 9, 'etag' => 'etag-0', 'size' => 3, 'content' => self::PACKET_BASE64]]);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['sidecars' => [['result' => 'notFound'], ['result' => 'changed']]], json_decode($response->render(), true));
	}

	// spec: XMP-002.7
	public function testAMalformedRequestIsABadRequest(): void {
		foreach ([['duplicate', $this->controller()->lookup([9, 9])], ['bad-value', $this->controller()->save([['fileId' => 9]])], ['not-xmp', $this->controller()->save([['fileId' => 9, 'etag' => 'etag-9', 'size' => 3, 'content' => '']])]] as [$reason, $response]) {
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
			$this->assertSame(['error' => 'request', 'reason' => $reason], json_decode($response->render(), true));
		}
	}

	// spec: XMP-002.8
	public function testWithoutAUserNothingIsReadOrWritten(): void {
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->lookup([9])->getStatus());
		$this->assertSame(Http::STATUS_UNAUTHORIZED, $this->controller(loggedIn: false)->save([])->getStatus());
	}

	/** @return array<string, array{string, string, string}> */
	public static function routes(): array {
		return [
			'lookup' => ['lookup', 'POST', '/api/v1/sidecars/lookup'],
			'save' => ['save', 'PUT', '/api/v1/sidecars'],
		];
	}

	// spec: XMP-002.8
	#[DataProvider('routes')]
	public function testIsARouteForEveryUserWithTheCsrfCheck(string $name, string $verb, string $url): void {
		$method = new ReflectionMethod(SidecarController::class, $name);

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => $verb, 'url' => $url], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(0, $method->getAttributes(NoCSRFRequired::class));
	}
}
