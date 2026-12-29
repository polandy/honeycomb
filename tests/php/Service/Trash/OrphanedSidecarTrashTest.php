<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Store\FolderChildrenUnreadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarCheck;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarTrash;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeFolderChildren;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\KeepsTrash;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Files\GenericFileException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IAppConfig;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class OrphanedSidecarTrashTest extends TestCase {
	use FakeFolderChildren;
	use FakeTree;
	use KeepsTrash;
	use RecordsAudit;

	private FakeClock $clock;

	private FakeLocks $trashLocks;

	#[\Override]
	protected function setUp(): void {
		$this->clock = new FakeClock();
		$this->trashLocks = new FakeLocks();
	}

	private function service(bool $trashBin = true, ?LoggerInterface $logger = null, bool $protected = false): OrphanedSidecarTrash {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(static fn (string $app): bool => $app === 'files_trashbin' && $trashBin);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnArgument(3);
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturn('-1');
		$guardConfig = $this->createStub(IAppConfig::class);
		$guardConfig->method('getValueString')->willReturn($protected ? 'yes' : 'no');
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock->now);
		$spacing = new TrashNameSpacing($time, $this->clock, $this->trashLocks, new FakeCacheFactory(), new LockWait($this->clock), $this->createStub(LoggerInterface::class));
		return new OrphanedSidecarTrash(new UserPhotos(new UserFolderResolver($this->treeRoot())), $apps, new TrashBinGuard($userConfig, $appConfig), $spacing, $logger ?? $this->createStub(LoggerInterface::class), new LockWait($this->clock), $this->fileAudit(), new OriginalsGuard($guardConfig, $this->createStub(LoggerInterface::class)), $this->trashArrival(), new OrphanedSidecarCheck($this->treeChildren(), $this->treeMounts(), $logger ?? $this->createStub(LoggerInterface::class)));
	}

	/**
	 * The request form of sidecars: each file id with its listed etag.
	 * @return list<array{fileId: int, etag: string}>
	 */
	private static function sidecars(int ...$fileIds): array {
		return array_values(array_map(static fn (int $id): array => ['fileId' => $id, 'etag' => "etag-$id"], $fileIds));
	}

	/**
	 * @param list<array{fileId: int, result: \OCA\Honeycomb\Service\Trash\TrashResult}> $results
	 * @return array<int, string>
	 */
	private static function byFile(array $results): array {
		return array_combine(array_column($results, 'fileId'), array_map(static fn (array $file): string => $file['result']->value, $results));
	}

	// spec: XMP-009.6
	public function testMovesTheConfirmedSidecarsToTheTrashBinInTheOrderSent(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/2024/b.CR2.xmp']);

		$results = $this->service()->trash($this->treeUser(), self::sidecars(2, 1));

		$this->assertSame([2 => 'trashed', 1 => 'trashed'], self::byFile($results));
		$this->assertSame([2, 1], $this->trashed);
	}

	// spec: XMP-009.7
	public function testSkipsASidecarWhoseMediaFileAppearedSinceTheScan(): void {
		$this->addFiles([1 => '/P/IMG.CR2.xmp', 2 => '/P/IMG.xmp', 3 => '/P/lone.xmp']);
		$this->addFiles([4 => '/P/img.cr2']);

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 2, 3));

		$this->assertSame([1 => 'notOrphaned', 2 => 'notOrphaned', 3 => 'trashed'], self::byFile($results));
		$this->assertSame([3], $this->trashed);
	}

	// spec: XMP-009.8
	public function testSkipsAChangedForeignUndeletableUnrestorableOrSharedSidecar(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.JPG', 3 => '/P/c.xmp', 4 => '/P/d.xmp', 5 => '/P/shared/e.xmp']);
		$this->undeletable[3] = true;
		$this->noTrashBin[4] = true;
		$this->mounts['/P/shared'] = true;

		$results = $this->service()->trash($this->treeUser(), [['fileId' => 1, 'etag' => 'older'], ...self::sidecars(2, 99, 3, 4, 5)]);

		$this->assertSame([1 => 'changed', 2 => 'notFound', 99 => 'notFound', 3 => 'notPermitted', 4 => 'noTrashBin', 5 => 'notPermitted'], self::byFile($results));
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.6
	public function testTrashesSidecarsOfOneNameInDifferentSeconds(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/Q/a.xmp']);
		$this->service()->trash($this->treeUser(), self::sidecars(1, 2));

		$this->assertSame([1, 2], $this->trashed);
		$this->assertSame([101], $this->clock->pauses);
	}

	/** @return array<string, array{array<array-key, mixed>}> */
	public static function malformed(): array {
		return [
			'not a list' => [['a' => ['fileId' => 1, 'etag' => 'etag-1']]],
			'no etag' => [[['fileId' => 1]]],
			'no positive file id' => [[['fileId' => 0, 'etag' => 'e']]],
			'a file twice' => [[['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 1, 'etag' => 'etag-1']]],
			'too many' => [array_map(static fn (int $id): array => ['fileId' => $id, 'etag' => "etag-$id"], range(1, 501))],
		];
	}

	// spec: XMP-009.9
	#[DataProvider('malformed')]
	public function testAMalformedRequestTouchesNothing(array $sidecars): void {
		$this->addFiles([1 => '/P/a.xmp']);

		try {
			$this->service()->trash($this->treeUser(), $sidecars);
			$this->fail('A malformed request must be refused');
		} catch (InvalidRequestException) {
			$this->assertSame([], $this->trashed);
		}
	}

	// spec: XMP-009.9
	public function testADisabledTrashBinTouchesNothing(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		try {
			$this->service(trashBin: false)->trash($this->treeUser(), self::sidecars(1));
			$this->fail('A disabled trash bin must be refused');
		} catch (TrashBinDisabledException) {
			$this->assertSame([], $this->trashed);
		}
	}

	// spec: XMP-009.8
	public function testASidecarThatCannotBeDeletedIsReportedWithItsReason(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp']);
		$this->deleteFailures = [1 => new NotPermittedException(), 2 => new LockedException('b.xmp'), 3 => new NotFoundException()];

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 2, 3));

		$this->assertSame([1 => 'notPermitted', 2 => 'locked', 3 => 'notFound'], self::byFile($results));
	}

	// spec: XMP-009.14
	public function testASidecarAnotherRequestHoldsIsTrashedOnceTheLockIsFree(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->heldLocks = [1 => 3];

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'trashed'], self::byFile($results));
		$this->assertSame([1], $this->trashed);
	}

	// spec: DELETE-001.25
	public function testASidecarWhileAnotherRequestOfTheUserDeletesForTheWholeWaitIsLocked(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->trashLocks->held[TrashNameSpacing::lockKey('alice')] = true;

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 2));

		$this->assertSame([1 => 'locked', 2 => 'locked'], self::byFile($results));
		$this->assertSame([], $this->trashed);
		$this->assertCount(200, $this->clock->waits);
	}

	// spec: XMP-009.8
	public function testAStorageErrorIsLoggedWithTheFileId(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$failure = new GenericFileException('disk full');
		$this->deleteFailures[1] = $failure;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with($this->anything(), ['fileId' => 1, 'exception' => $failure]);

		$results = $this->service(logger: $logger)->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'failed'], self::byFile($results));
	}

	public function testAnUnexpectedFailureIsNotCaught(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->deleteFailures[1] = new \LogicException('bug');
		$this->expectException(\LogicException::class);

		$this->service()->trash($this->treeUser(), self::sidecars(1));
	}

	/** @return array<string, mixed> */
	private static function line(int $fileId, string $result): array {
		return ['action' => 'sidecar-trash', 'user' => 'alice', 'fileId' => $fileId, 'result' => $result];
	}

	public function testEverySidecarTrashedOrFailedLogsOneLineAndASkippedOneNone(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp', 3 => '/P/c.xmp', 4 => '/P/IMG.CR2.xmp', 5 => '/P/IMG.CR2']);
		$this->deleteFailures[2] = new GenericFileException('disk full');

		$this->service()->trash($this->treeUser(), [...self::sidecars(1, 2, 3, 4), ['fileId' => 99, 'etag' => 'etag-99']]);

		$this->assertSame([self::line(1, 'trashed'), self::line(2, 'failed'), self::line(3, 'trashed')], $this->recorder()->lines());
	}

	public function testNoLineWhenTheAuditIsOffAndOneOnceItIsOn(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->auditLog = 'no';
		$this->service()->trash($this->treeUser(), self::sidecars(1));
		$this->assertSame([], $this->recorder()->lines());

		$this->auditLog = 'yes';
		$this->service()->trash($this->treeUser(), self::sidecars(2));
		$this->assertSame([self::line(2, 'trashed')], $this->recorder()->lines());
	}

	public function testALoggerThatThrowsLeavesTheResultsAsTheyAre(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->recorder()->failure = new \RuntimeException('log full');

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'trashed'], self::byFile($results));
		$this->assertSame([1], $this->trashed);
	}

	// spec: XMP-009.7, XMP-009.24
	public function testAMediaFileAnotherClientAddsDuringTheRequestKeepsItsSidecar(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/IMG.CR2.xmp', 3 => '/P/z.xmp']);
		$this->afterDelete[1] = function (): void {
			$this->addFilesLater([5 => '/P/IMG.CR2']);
		};

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 2, 3));

		$this->assertSame([1 => 'trashed', 2 => 'notOrphaned', 3 => 'trashed'], self::byFile($results));
		$this->assertSame([1, 3], $this->trashed);
	}

	// spec: XMP-009.24, XMP-009.37
	public function testAPhotoBackBetweenTwoSidecarsKeepsItsSidecarWithOneReadPerSidecar(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/IMG.CR2.xmp']);
		$this->afterDelete[1] = function (): void {
			$this->addFilesLater([5 => '/P/IMG.CR2']);
		};

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 2));

		$this->assertSame([1 => 'trashed', 2 => 'notOrphaned'], self::byFile($results));
		$this->assertSame(['/P', '/P'], $this->childReads);
	}

	// spec: XMP-009.37
	public function testAVideoARawAndAHiddenPhotoOwnTheirSidecarsAndAFolderOwnsNone(): void {
		$this->addFiles([1 => '/P/clip.mov.xmp', 2 => '/P/clip.mov', 3 => '/P/r.srw.xmp', 4 => '/P/r.srw', 5 => '/P/.h.xmp', 6 => '/P/.h.jpg', 7 => '/P/IMG.jpg.xmp', 8 => '/P/IMG.jpg/x.txt', 9 => '/P/a.cr3.xmp', 10 => '/P/a.cr3/x.txt']);

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 3, 5, 7, 9));

		$this->assertSame([1 => 'notOrphaned', 3 => 'notOrphaned', 5 => 'notOrphaned', 7 => 'trashed', 9 => 'trashed'], self::byFile($results));
	}

	// spec: XMP-009.38
	public function testAFailedReadKeepsTheSidecarAndIsLogged(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->childFailure = new FolderChildrenUnreadableException('database gone');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->exactly(2))->method('warning')->with('A folder could not be read, so its orphaned sidecar stays', $this->callback(fn (array $context): bool => $context['exception'] === $this->childFailure));

		$results = $this->service(logger: $logger)->trash($this->treeUser(), self::sidecars(1, 2));

		$this->assertSame([1 => 'failed', 2 => 'failed'], self::byFile($results));
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.38
	public function testAReadWithoutTheSidecarItselfKeepsItAndIsLogged(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->childrenLost = true;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('A folder was read without its orphaned sidecar, so it stays', ['fileId' => 1]);

		$results = $this->service(logger: $logger)->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'notFound'], self::byFile($results));
		$this->assertSame([], $this->trashed);
	}

	// spec: XMP-009.38
	public function testASidecarInAFolderTheUserMayNotReadStays(): void {
		$this->addFiles([1 => '/P/a.xmp']);
		$this->unreadable['/P'] = true;

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'notPermitted'], self::byFile($results));
		$this->assertSame([], $this->trashed);
		$this->assertSame([], $this->childReads);
	}

	// spec: XMP-009.39
	public function testAFolderHoldingASharedFileIsListedAsBeforeSoThePhotoKeepsItsSidecar(): void {
		$this->addFiles([1 => '/P/IMG.CR2.xmp', 2 => '/P/IMG.CR2', 3 => '/P/lone.xmp']);
		$this->mounts['/P/IMG.CR2'] = true;

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1, 3));

		$this->assertSame([1 => 'notOrphaned', 3 => 'trashed'], self::byFile($results));
		$this->assertSame([], $this->childReads);
	}

	// spec: XMP-009.39
	public function testAMountDeeperDownLeavesTheOneRead(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/sub/shared/b.jpg']);
		$this->mounts['/P/sub/shared'] = true;

		$results = $this->service()->trash($this->treeUser(), self::sidecars(1));

		$this->assertSame([1 => 'trashed'], self::byFile($results));
		$this->assertSame(['/P'], $this->childReads);
	}

	// spec: XMP-009.32
	public function testASidecarThatReachedNoTrashBinIsFailedAndLoggedAndTheOthersGoOn(): void {
		$this->addFiles([1 => '/P/a.xmp', 2 => '/P/b.xmp']);
		$this->notKept = [1];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('Nextcloud deleted an orphaned sidecar for good instead of moving it to the trash bin', ['fileId' => 1, 'user' => 'alice']);

		$results = $this->service(logger: $logger)->trash($this->treeUser(), self::sidecars(1, 2));

		$this->assertSame([1 => 'failed', 2 => 'trashed'], self::byFile($results));
	}

	// spec: XMP-009.17
	public function testProtectedOriginalsRefuseTheTrashBeforeAnyCheckAndTouchNoFile(): void {
		$this->addFiles([1 => '/P/a.xmp']);

		try {
			$this->service(trashBin: false, protected: true)->trash($this->treeUser(), [['fileId' => 1, 'etag' => 'etag-1']]);
			$this->fail('The trash went through');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->trashed);
		}
	}
}
