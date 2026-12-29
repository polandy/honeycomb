<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UnlockedRead;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCA\Honeycomb\Tests\Service\FakeFileIdSearch;
use OCA\Honeycomb\Tests\Service\FakeStorageTimes;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\Cache\ICache;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IScanner;
use OCP\Files\Events\Node\BeforeNodeReadEvent;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\Storage\IStorage;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class SidecarReaderTest extends TestCase {
	use FakeFileIdSearch;

	private const int STORAGE_MTIME = 1_700_000_000;

	/** @var list<int> the file ids whose storage was rescanned */
	private array $rescanned = [];
	/** @var list<list<int>> the file ids of each search */
	private array $searched = [];
	/** @var list<int> the file ids read under Nextcloud's lock */
	private array $locked = [];
	/** @var list<int> the file ids the file cache holds no storage time of */
	private array $withoutTime = [];
	/** @var list<int> the file ids Nextcloud was told are read */
	private array $announced = [];

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	/** A sidecar that answers `$halfWritten` to a read without a lock, or whose mtime moves during it when `$writtenMeanwhile`; whose storage holds `$onStorage` behind the file cache when given, which a rescan brings into the cache as `fresh-$id`, or whose storage throws `$storageFailure` when asked. */
	private function sidecar(int $id, string $name = 'IMG_0001.NEF.xmp', string $content = '<x:xmpmeta/>', ?int $size = null, bool $readable = true, ?\Throwable $failure = null, ?string $onStorage = null, ?\Throwable $storageFailure = null, ?string $halfWritten = null, bool $writtenMeanwhile = false): File {
		$rescanned = fn (): bool => in_array($id, $this->rescanned, true);
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn($name);
		$file->method('getMimetype')->willReturn('application/octet-stream');
		$file->method('getEtag')->willReturnCallback(static fn (): string => $rescanned() ? "fresh-$id" : "etag-$id");
		$file->method('getSize')->willReturnCallback(static fn (): int => $rescanned() ? strlen((string)$onStorage) : $size ?? strlen($content));
		$file->method('getMTime')->willReturnCallback(static fn (): int => ($rescanned() ? 1_800_000_000 : 1_700_000_000) + $id);
		$file->method('isReadable')->willReturn($readable);
		$file->method('getContent')->willReturnCallback(function () use ($id, $content, $failure, $onStorage): string {
			$this->locked[] = $id;
			if ($failure !== null) {
				throw $failure;
			}
			return $onStorage ?? $content;
		});
		$file->method('getStorage')->willReturn($this->storage($id, $onStorage !== null, $storageFailure, $failure !== null ? false : $halfWritten ?? $content, $writtenMeanwhile));
		$file->method('getInternalPath')->willReturn("files/Photos/$name");
		$file->method('getPath')->willReturn("/alice/files/Photos/$name");
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getInternalPath')->willReturnCallback(static fn (string $path): string => substr($path, strlen('/alice/')));
		$file->method('getMountPoint')->willReturn($mount);
		return $file;
	}

	private function storage(int $id, bool $changed, ?\Throwable $failure, string|false $unlocked, bool $writtenMeanwhile): IStorage {
		$read = false;
		$entry = $this->createStub(ICacheEntry::class);
		$entry->method('getStorageMTime')->willReturn(self::STORAGE_MTIME);
		$entry->method('getEtag')->willReturnCallback(fn (): string => in_array($id, $this->rescanned, true) ? "fresh-$id" : "etag-$id");
		$cache = $this->createStub(ICache::class);
		$cache->method('get')->willReturn($entry);
		$scanner = $this->createStub(IScanner::class);
		$scanner->method('scanFile')->willReturnCallback(function () use ($id): ?array {
			$this->rescanned[] = $id;
			return null;
		});
		$storage = $this->createStub(IStorage::class);
		$storage->method('getCache')->willReturn($cache);
		$storage->method('getScanner')->willReturn($scanner);
		$storage->method('hasUpdated')->willReturnCallback(function () use (&$read, $failure, $changed, $id, $writtenMeanwhile): bool {
			return $failure !== null ? throw $failure : ($changed && !in_array($id, $this->rescanned, true)) || ($read && $writtenMeanwhile && $this->locked === []);
		});
		$storage->method('file_get_contents')->willReturnCallback(function (string $path) use (&$read, $unlocked): string|false {
			$this->assertStringStartsWith('files/Photos/', $path);
			$read = true;
			return $unlocked;
		});
		$storage->method('filemtime')->willReturn(self::STORAGE_MTIME);
		$storage->method('instanceOfStorage')->willReturn(false);
		return $storage;
	}

	/** @param array<int, Node> $nodes alice's nodes by file id */
	private function reader(array $nodes, ?LoggerInterface $logger = null): SidecarReader {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch(static fn (int $id): ?Node => $nodes[$id] ?? null, $this->searched));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		return $this->readerOf($root, $logger ?? $this->createStub(LoggerInterface::class));
	}

	private function readerOf(IRootFolder $root, LoggerInterface $logger): SidecarReader {
		$events = $this->createStub(IEventDispatcher::class);
		$events->method('dispatchTyped')->willReturnCallback(function (Event $event): void {
			$this->assertInstanceOf(BeforeNodeReadEvent::class, $event);
			$this->announced[] = $event->getNode()->getId();
		});
		$freshness = new StorageFreshness();
		return new SidecarReader(new UserPhotos(new UserFolderResolver($root)), $logger, $freshness, new UnlockedRead($freshness, $events), new FakeStorageTimes(self::STORAGE_MTIME, $this->withoutTime));
	}

	// spec: XMP-002.1
	public function testAnswersTheBytesOfEachSidecarInTheOrderSent(): void {
		$reader = $this->reader([
			9 => $this->sidecar(9, 'IMG_0001.NEF.xmp', "<x:xmpmeta>\xff</x:xmpmeta>"),
			4 => $this->sidecar(4, 'IMG_0002.XMP', '<x:xmpmeta/>'),
		]);

		$this->assertSame([
			['fileId' => 4, 'result' => SidecarResult::Read, 'content' => base64_encode('<x:xmpmeta/>'), 'etag' => 'etag-4', 'size' => 12, 'mtime' => 1_700_000_004],
			['fileId' => 9, 'result' => SidecarResult::Read, 'content' => base64_encode("<x:xmpmeta>\xff</x:xmpmeta>"), 'etag' => 'etag-9', 'size' => 24, 'mtime' => 1_700_000_009],
		], $reader->lookup($this->user(), [4, 9]));
	}

	// spec: XMP-002.2
	public function testReportsWhatItCannotRead(): void {
		$image = $this->createStub(File::class);
		$image->method('getId')->willReturn(2);
		$image->method('getName')->willReturn('IMG_0001.JPG');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with($this->anything(), $this->callback(
			static fn (array $context): bool => $context['fileId'] === 6 && $context['exception'] instanceof GenericFileException,
		));
		$reader = $this->reader([
			2 => $image,
			3 => $this->createStub(Folder::class),
			4 => $this->sidecar(4, size: SidecarLimits::MAX_BYTES + 1),
			5 => $this->sidecar(5, readable: false),
			6 => $this->sidecar(6, failure: new GenericFileException('disk')),
			7 => $this->sidecar(7, failure: new LockedException('IMG_0007.xmp')),
			8 => $this->sidecar(8),
		], $logger);

		$results = $reader->lookup($this->user(), [1, 2, 3, 4, 5, 6, 7, 8]);

		$this->assertSame(
			[[1, SidecarResult::NotFound], [2, SidecarResult::NotFound], [3, SidecarResult::NotFound], [4, SidecarResult::TooLarge],
				[5, SidecarResult::NotPermitted], [6, SidecarResult::Failed], [7, SidecarResult::Locked], [8, SidecarResult::Read]],
			array_map(static fn (array $result): array => [$result['fileId'], $result['result']], $results),
		);
		$this->assertSame([['fileId', 'result']], array_unique(array_map(array_keys(...), array_slice($results, 0, 7)), SORT_REGULAR));
	}

	// spec: XMP-002.2
	public function testContentThatGrewOverTheLimitWhileReadingIsTooLarge(): void {
		$reader = $this->reader([4 => $this->sidecar(4, content: str_repeat('x', SidecarLimits::MAX_BYTES + 1), size: 10)]);

		$this->assertSame([['fileId' => 4, 'result' => SidecarResult::TooLarge]], $reader->lookup($this->user(), [4]));
	}

	/** @return array<string, array{\Exception, SidecarResult}> */
	public static function readFailures(): array {
		return [
			'not permitted' => [new NotPermittedException('IMG_0001.NEF.xmp'), SidecarResult::NotPermitted],
			'vanished' => [new NotFoundException('IMG_0001.NEF.xmp'), SidecarResult::NotFound],
			'locked' => [new LockedException('IMG_0001.NEF.xmp'), SidecarResult::Locked],
		];
	}

	// spec: XMP-002.2
	#[DataProvider('readFailures')]
	public function testAFailureWhileReadingIsReportedWithoutBytes(\Exception $failure, SidecarResult $expected): void {
		$reader = $this->reader([9 => $this->sidecar(9, failure: $failure)]);

		$this->assertSame([['fileId' => 9, 'result' => $expected]], $reader->lookup($this->user(), [9]));
	}

	// spec: XMP-002.16
	public function testASidecarChangedOnTheStorageAnswersItsBytesWithTheEtagAfterARescan(): void {
		$reader = $this->reader([
			9 => $this->sidecar(9, onStorage: '<x:xmpmeta>dk</x:xmpmeta>'),
			4 => $this->sidecar(4),
		]);

		$this->assertSame([
			['fileId' => 9, 'result' => SidecarResult::Read, 'content' => base64_encode('<x:xmpmeta>dk</x:xmpmeta>'), 'etag' => 'fresh-9', 'size' => 25, 'mtime' => 1_800_000_009],
			['fileId' => 4, 'result' => SidecarResult::Read, 'content' => base64_encode('<x:xmpmeta/>'), 'etag' => 'etag-4', 'size' => 12, 'mtime' => 1_700_000_004],
		], $reader->lookup($this->user(), [9, 4]));
		$this->assertSame([9], $this->rescanned);
	}

	/** @return array<string, array{\Exception, SidecarResult}> */
	public static function freshnessFailures(): array {
		return [
			'storage not available' => [(new \ReflectionClass(StorageNotAvailableException::class))->newInstanceWithoutConstructor(), SidecarResult::Failed],
			'locked' => [new LockedException('IMG_0001.NEF.xmp'), SidecarResult::Locked],
		];
	}

	// spec: XMP-002.16
	#[DataProvider('freshnessFailures')]
	public function testAStorageThatFailsWhileAskedAnswersNoBytes(\Exception $failure, SidecarResult $expected): void {
		$reader = $this->reader([9 => $this->sidecar(9, storageFailure: $failure)]);

		$this->assertSame([['fileId' => 9, 'result' => $expected]], $reader->lookup($this->user(), [9]));
	}

	// spec: XMP-002.25
	public function testFindsEverySidecarWithOneSearchAndReadsItWithoutALock(): void {
		$reader = $this->reader([4 => $this->sidecar(4), 5 => $this->sidecar(5), 6 => $this->sidecar(6)]);

		$results = $reader->lookup($this->user(), [6, 4, 7, 5]);

		$this->assertSame([[6, SidecarResult::Read], [4, SidecarResult::Read], [7, SidecarResult::NotFound], [5, SidecarResult::Read]], array_map(static fn (array $result): array => [$result['fileId'], $result['result']], $results));
		$this->assertSame([[6, 4, 7, 5]], $this->searched);
		$this->assertSame([], $this->locked);
	}

	// spec: XMP-002.25
	public function testTellsNextcloudOfEachSidecarItReadsOnce(): void {
		$reader = $this->reader([4 => $this->sidecar(4), 5 => $this->sidecar(5, readable: false), 6 => $this->sidecar(6, halfWritten: '<x')]);

		$reader->lookup($this->user(), [4, 5, 6, 7]);

		$this->assertSame([4], $this->announced);
		$this->assertSame([6], $this->locked, 'the read under the lock tells Nextcloud itself');
	}

	// spec: XMP-002.26
	public function testASidecarWithoutAStorageTimeIsReadUnderTheLock(): void {
		$this->withoutTime = [2];

		$answers = $this->reader([1 => $this->sidecar(1), 2 => $this->sidecar(2, 'IMG_0002.NEF.xmp', '<two/>')])->lookup($this->user(), [1, 2]);

		$this->assertSame([base64_encode('<x:xmpmeta/>'), base64_encode('<two/>')], array_column($answers, 'content'));
		$this->assertSame([2], $this->locked);
	}

	// spec: XMP-002.26
	public function testASidecarCaughtHalfWrittenIsReadAgainUnderTheLock(): void {
		$reader = $this->reader([4 => $this->sidecar(4, halfWritten: '<x:xmp')]);

		$this->assertSame(base64_encode('<x:xmpmeta/>'), $reader->lookup($this->user(), [4])[0]['content'] ?? null);
		$this->assertSame([4], $this->locked);
	}

	// spec: XMP-002.26
	public function testASidecarWrittenWhileItWasReadIsReadAgainUnderTheLockEvenAtTheSameSize(): void {
		$reader = $this->reader([4 => $this->sidecar(4, halfWritten: '<x:xmpmeta >', writtenMeanwhile: true)]);

		$this->assertSame(base64_encode('<x:xmpmeta/>'), $reader->lookup($this->user(), [4])[0]['content'] ?? null);
		$this->assertSame([4], $this->locked);
	}

	// spec: XMP-002.7
	public function testAMalformedLookupReadsNothing(): void {
		$userFolder = $this->createMock(Folder::class);
		$userFolder->expects($this->never())->method('getFirstNodeById');
		$userFolder->expects($this->never())->method('search');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($userFolder);

		$this->expectException(InvalidRequestException::class);
		$this->readerOf($root, $this->createStub(LoggerInterface::class))->lookup($this->user(), [9, 9]);
	}

	public function testAnUnexpectedFailureIsNotCaught(): void {
		$this->expectException(\LogicException::class);

		$this->reader([6 => $this->sidecar(6, failure: new \LogicException('bug'))])->lookup($this->user(), [6]);
	}

	// spec: XMP-002.20
	public function testDefersWhatDoesNotFitTheRequestLimit(): void {
		$size = 100 * 1024;
		$nodes = [];
		foreach (range(1, 1000) as $id) {
			$nodes[$id] = $this->sidecar($id, content: str_repeat('x', $size));
		}
		$fits = intdiv(SidecarLimits::MAX_REQUEST_BYTES, $size);
		$reader = $this->reader($nodes);

		$results = $reader->lookup($this->user(), range(1, 1000));

		$this->assertSame(163, intdiv(SidecarLimits::MAX_REQUEST_BYTES, $size));
		$this->assertSame(range(1, 1000), array_column($results, 'fileId'));
		$this->assertSame(array_fill(0, $fits, SidecarResult::Read), array_column(array_slice($results, 0, $fits), 'result'));
		$this->assertSame(array_fill(0, 1000 - $fits, SidecarResult::Deferred), array_column(array_slice($results, $fits), 'result'));
		$this->assertSame([['fileId', 'result']], array_unique(array_map(array_keys(...), array_slice($results, $fits)), SORT_REGULAR));
	}

	// spec: XMP-002.20
	public function testReadsUpToExactlyTheRequestLimit(): void {
		$nodes = [];
		foreach (range(1, 16) as $id) {
			$nodes[$id] = $this->sidecar($id, content: str_repeat('x', SidecarLimits::MAX_BYTES));
		}

		$results = $this->reader($nodes)->lookup($this->user(), range(1, 16));

		$this->assertSame(array_fill(0, 16, SidecarResult::Read), array_column($results, 'result'));
	}
}
