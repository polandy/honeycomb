<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\QualityValue;
use OCA\Honeycomb\Domain\SeriesStatus;
use OCA\Honeycomb\Domain\Store\FileRowStores;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\MoveService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCA\Honeycomb\Tests\Service\FakeFileRowCarryOver;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeSeriesStore;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\App\IAppManager;
use OCP\DB\Exception as DbException;
use OCP\Files\GenericFileException;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class MoveServiceCarryOverTest extends TestCase {
	use StatsFixture;
	use FakeTree;

	private FakeFlagStore $flags;
	private FakeVisualHashStore $hashes;
	private FakeQualityStore $quality;
	private FakeSeriesStore $series;

	#[\Override]
	protected function setUp(): void {
		$this->flags = new FakeFlagStore();
		$this->hashes = new FakeVisualHashStore();
		$this->quality = new FakeQualityStore();
		$this->series = new FakeSeriesStore();
		$this->addFiles([1 => '/In/A.RAF', 2 => '/In/A.JPG']);
	}

	private function service(?FlagStore $flags = null, ?LoggerInterface $logger = null): MoveService {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		return new MoveService(new UserPhotos(new UserFolderResolver($this->treeRoot())), $apps, new FakeFileRowCarryOver(new FileRowStores($flags ?? $this->flags, $this->hashes, $this->series, new FakeXmpCacheStore(), $this->quality, new FakeFolderSummaryStore(), new FakeFolderDoneStore())), $logger ?? $this->createStub(LoggerInterface::class), $this->stats(), $this->treeTrashBin(), new LockWait(new FakeClock()));
	}

	private static function flag(int $fileId): FileFlag {
		return new FileFlag($fileId, Flag::Picked, true, 100);
	}

	/** @return list<list<array{fileId: int, etag: string, path: string}>> the pair to `/Out` */
	private static function request(): array {
		return [[
			['fileId' => 1, 'etag' => 'etag-1', 'path' => '/Out/A.RAF'],
			['fileId' => 2, 'etag' => 'etag-2', 'path' => '/Out/A.JPG'],
		]];
	}

	// spec: MOVE-002.10
	public function testAFlagFollowsItsFileToANewFileIdWhoeverSetIt(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$this->flags->rows = [1 => self::flag(1), 2 => self::flag(2)];

		$this->service()->move($this->treeUser(), self::request());

		$this->assertEquals([1 => self::flag(1), 20 => self::flag(20)], $this->flags->rows);
	}

	// spec: MOVE-002.10
	public function testAFlagFollowsItsFileWhenItMovesBackToAnotherNewFileId(): void {
		$this->addFolder('/Out');
		$this->newIds = [1 => 10, 10 => 11];
		$this->moveFailures[2] = new NotPermittedException();
		$this->flags->rows = [1 => self::flag(1)];

		$this->service()->move($this->treeUser(), self::request());

		$this->assertSame('/In/A.RAF', $this->files[11]);
		$this->assertEquals([11 => self::flag(11)], $this->flags->rows);
	}

	// spec: MOVE-002.10
	public function testAFlagThatCannotBeCarriedOverIsLoggedAndTheFileStaysMoved(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$failure = new FakeDbException(DbException::REASON_CONNECTION_LOST);
		$flags = $this->createStub(FlagStore::class);
		$flags->method('carryOver')->willThrowException($failure);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->anything(), ['fileId' => 2, 'newFileId' => 20, 'exception' => $failure]);

		$results = $this->service($flags, $logger)->move($this->treeUser(), self::request());

		$this->assertSame(['moved', 'moved'], array_map(static fn (array $file): string => $file['result']->value, $results[0]));
		$this->assertSame('/Out/A.JPG', $this->files[20]);
	}

	// spec: MOVE-002.10
	public function testEveryUsersOtherRowsFollow(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$this->series->add('alice', SeriesStatus::Open, 2);
		$this->series->add('bob', SeriesStatus::Open, 2);
		$this->flags->rows = [2 => self::flag(2)];

		$this->service()->move($this->treeUser(), self::request());

		$this->assertSame([20], array_keys($this->series->rows['alice']));
		$this->assertSame([20], array_keys($this->series->rows['bob']));
		$this->assertEquals([20 => self::flag(20)], $this->flags->rows);
	}

	// spec: SERIES-003.15
	public function testAVisualHashFollowsItsFileToANewFileId(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$this->hashes->rows = [2 => new VisualHash(2, 'etag-2', 1, '00ff00ff00ff00ff')];

		$this->service()->move($this->treeUser(), self::request());

		$this->assertEquals([20 => new VisualHash(20, 'etag-2', 1, '00ff00ff00ff00ff')], $this->hashes->rows);
	}

	// spec: SERIES-006.14
	public function testAQualityValueFollowsItsFileToANewFileId(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$this->quality->rows = [2 => new QualityValue(2, 'etag-2', 1, 5.5, 9)];

		$this->service()->move($this->treeUser(), self::request());

		$this->assertEquals([20 => new QualityValue(20, 'etag-2', 1, 5.5, 9)], $this->quality->rows);
	}

	// spec: SERIES-005.25
	public function testASeriesMemberFollowsItsFileToANewFileId(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$id = $this->series->add('alice', SeriesStatus::Open, 1, 2);

		$this->service()->move($this->treeUser(), self::request());

		$this->assertSame(['alice' => [1 => $id, 20 => $id]], $this->series->rows);
	}

	// spec: MOVE-002.4
	public function testAnUnexpectedFailureWhileCarryingOverFailsTheFileAndMovesThePictureBack(): void {
		$this->addFolder('/Out');
		$this->newIds[2] = 20;
		$flags = $this->createStub(FlagStore::class);
		$flags->method('carryOver')->willThrowException(new \LogicException('bug'));

		$results = $this->service($flags, $this->createStub(LoggerInterface::class))->move($this->treeUser(), self::request());

		$this->assertSame('failed', self::results($results)[0][1]['result']);
		$this->assertSame('movedBack', self::results($results)[0][0]['result']);
	}

	// spec: MOVE-002.4
	public function testAnUnexpectedFailureIsReportedAsFailedAfterTheMovedFilesGoBack(): void {
		$this->moveFailures[2] = new \LogicException('bug');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with('A file could not be moved', ['fileId' => 2, 'exception' => $this->moveFailures[2]]);

		$results = self::results($this->service(logger: $logger)->move($this->treeUser(), self::request()));

		$this->assertSame(['movedBack', 'failed'], array_column($results[0], 'result'));
		$this->assertSame(['/In/A.RAF', '/In/A.JPG'], [$this->files[1], $this->files[2]]);
	}

	// spec: MOVE-002.3
	public function testAFileThatCannotBeCheckedIsFailedAndTheOtherPictureStillMoves(): void {
		$this->pair();
		$this->etagFailures[2] = new GenericFileException('storage');

		$results = self::results($this->service()->move($this->treeUser(), self::request()));

		$this->assertSame(['skipped', 'failed', 'skipped'], array_column($results[0], 'result'));
		$this->assertSame('moved', $results[1][0]['result']);
		$this->assertSame(['/In/A.RAF', '/In/A.JPG', '/In/A.RAF.xmp'], [$this->files[1], $this->files[2], $this->files[3]]);
	}
}
