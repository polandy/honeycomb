<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCA\Honeycomb\Domain\Store\FileRowStores;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\MoveService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFileRowCarryOver;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeSeriesStore;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\ReadsFolderContents;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCA\Honeycomb\Tests\Service\StatsFixture;
use OCP\App\IAppManager;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class MoveServiceStatsTest extends TestCase {
	use FakeTree;
	use ReadsFolderContents;
	use SpacesTrashNames;
	use ProtectsOriginals;
	use StatsFixture;

	private function service(): MoveService {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		$this->addFiles([1 => '/In/A.RAF', 2 => '/In/A.JPG', 3 => '/In/B.JPG', 4 => '/In/C.RAF', 5 => '/In/C.JPG']);
		return new MoveService(new UserPhotos(new UserFolderResolver($this->treeRoot())), $apps, new FakeFileRowCarryOver(new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore())), $this->createStub(LoggerInterface::class), $this->stats(), $this->treeTrashBin(), new LockWait(new FakeClock()), $this->trashSpacing(), $this->nameLock(), $this->originalsGuard(), $this->fileAudit(), $this->folderContents());
	}

	/** @return array{fileId: int, etag: string, path: string} */
	private static function to(int $fileId, string $path): array {
		return ['fileId' => $fileId, 'etag' => "etag-$fileId", 'path' => $path];
	}

	/** @return list<list<array{fileId: int, etag: string, path: string}>> */
	private static function request(): array {
		return [
			[self::to(1, '/Out/A.RAF'), self::to(2, '/Out/A.JPG')],
			[self::to(3, '/Out/B.JPG')],
			[self::to(4, '/Out/C.RAF'), self::to(5, '/Out/C.JPG')],
		];
	}

	// spec: STATS-001.10, STATS-001.31
	public function testCountsOnlyThePicturesWhoseFilesAllMoved(): void {
		$service = $this->service();
		$this->moveFailures[5] = new NotPermittedException('C.JPG');

		$service->move($this->treeUser(), self::request());

		$this->assertSame(['pictures_moved' => 2], $this->counted());
	}

	// spec: STATS-001.102
	public function testSendingAMovedPictureAgainCountsNothing(): void {
		$service = $this->service();
		$picture = [[self::to(1, '/Out/A.RAF'), self::to(2, '/Out/A.JPG')]];
		$service->move($this->treeUser(), $picture);

		$results = $service->move($this->treeUser(), $picture);

		$this->assertSame(['moved', 'moved'], array_map(static fn (array $outcome): string => $outcome['result']->value, $results[0]));
		$this->assertSame(['pictures_moved' => 1], $this->counted());
	}

	// spec: STATS-001.102
	public function testCountsAPictureWithOnlySomeFilesAlreadyInPlace(): void {
		$service = $this->service();
		$service->move($this->treeUser(), [[self::to(4, '/Out/C.RAF')]]);

		$service->move($this->treeUser(), [[self::to(4, '/Out/C.RAF'), self::to(5, '/Out/C.JPG')]]);

		$this->assertSame(['pictures_moved' => 2], $this->counted());
	}

	// spec: STATS-001.7
	public function testAFailedCountLeavesTheMoveAndItsAnswerAsTheyAre(): void {
		$service = $this->service();
		$this->failCounting();

		$results = $service->move($this->treeUser(), [[self::to(3, '/Out/B.JPG')]]);

		$this->assertSame('moved', $results[0][0]['result']->value);
		$this->assertSame('/Out/B.JPG', $this->files[3]);
		$this->assertSame(['Could not count the statistics.'], $this->statsWarnings);
	}
}
