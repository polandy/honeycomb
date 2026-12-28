<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\BackgroundJob;

use OCA\Honeycomb\BackgroundJob\SweepVanishedRows;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\QualityValue;
use OCA\Honeycomb\Domain\SeriesStatus;
use OCA\Honeycomb\Domain\Store\FileRowStores;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Domain\XmpCacheRow;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichConnectionFingerprints;
use OCA\Honeycomb\Immich\ImmichConnectionSweep;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\ImmichVanishedAssets;
use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Lifecycle\BackgroundJobName;
use OCA\Honeycomb\Service\Lifecycle\EmptySeriesSweep;
use OCA\Honeycomb\Service\Lifecycle\JobRuns;
use OCA\Honeycomb\Service\Lifecycle\VanishedFileSweep;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Domain\XmpCacheRowTest;
use OCA\Honeycomb\Tests\Immich\FakeAlbumDoneStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichConnectionRows;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichPositionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichRetiredStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichServer;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Service\AppConfigStub;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\FakeDbException;
use OCA\Honeycomb\Tests\Service\FakeExistingFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeSeriesStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeDetector;
use OCP\Files\IRootFolder;
use OCP\Files\NotPermittedException;
use OCP\IAppConfig;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

final class SweepVanishedRowsTest extends TestCase {
	use AppConfigStub;
	use RecordsAudit;
	use FakeImmichServer;

	private const int DAY = 86_400;

	private FakeExistingFiles $files;
	private FakeImmichRetiredStore $retired;

	private ?JobRuns $runs = null;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeExistingFiles();
		$this->retired = new FakeImmichRetiredStore();
	}

	private function sweep(): VanishedFileSweep {
		return new VanishedFileSweep($this->files, $this->appConfigStub());
	}

	private function emptySeries(?FakeSeriesStore $store = null): EmptySeriesSweep {
		return new EmptySeriesSweep($store ?? new FakeSeriesStore(), $this->appConfigStub());
	}

	/** A sweep over a file that names only alice-phone, or over no file. */
	private function connectionSweep(?FakeImmichDecisionStore $store = null, bool $configured = false): ImmichConnectionSweep {
		$files = new FakeLocalFiles();
		$files->files['/connections.json'] = json_encode(['version' => 1, 'connections' => [['id' => 'alice-phone', 'user' => 'alice', 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/alice-phone.key']]], JSON_THROW_ON_ERROR);
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturn($configured ? '/connections.json' : '');
		$store ??= new FakeImmichDecisionStore();
		$positions = new FakeImmichPositionStore();
		// An Immich that answers nothing: no fingerprint and no asset is known gone.
		$client = new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
		return new ImmichConnectionSweep(new Connections($config, $files, new ConnectionsFileShape(), new FakeLogger()), $store, $positions, new ImmichConnectionFingerprints($this->appConfigStub(), $client), new ImmichVanishedAssets($client, new ImmichSearchFilter(), $store, $this->createStub(ITimeFactory::class), new FakeLogger()), $this->retired, new FakeAlbumDoneStore(), new FakeCopyRecordStore(), new FakeImmichConnectionRows($store, $positions), $this->createStub(ITimeFactory::class));
	}

	private function runs(): JobRuns {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(5_000);
		return $this->runs ??= new JobRuns($this->appConfigStub(), $time);
	}

	/**
	 * The stranded move check over the users who opened honeycomb, each with the file names in their files; a user without an entry does not exist.
	 * @param array<string, list<string>|\Throwable> $names user id → the names of their files, or what opening their folder throws
	 * @param list<string> $visitors the users who opened honeycomb
	 * @return list{StrandedMoves, AppVisits, IUserManager}
	 */
	private function strandedCheck(array $names = [], array $visitors = []): array {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(function (string $id) use ($names): ?IUser {
			if (!array_key_exists($id, $names)) {
				return null;
			}
			$user = $this->createStub(IUser::class);
			$user->method('getUID')->willReturn($id);
			return $user;
		});
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnCallback(function (string $id) use ($names): Folder {
			$found = $names[$id];
			if ($found instanceof \Throwable) {
				throw $found;
			}
			$folder = $this->createStub(Folder::class);
			$folder->method('search')->willReturn(array_map(function (string $name): File {
				$file = $this->createStub(File::class);
				$file->method('getName')->willReturn($name);
				$file->method('getId')->willReturn(crc32($name));
				return $file;
			}, $found));
			return $folder;
		});
		$config = $this->createStub(IUserConfig::class);
		$config->method('searchUsersByValueBool')->willReturnCallback(static fn (): \Generator => yield from $visitors);
		return [new StrandedMoves(new UserFolderResolver($root), $this->createStub(IMimeTypeDetector::class), $this->fileAudit(), new NameLock(new FakeLocks(), new LockWait(new FakeClock()), new NullLogger())), new AppVisits($config), $users];
	}

	private function runJob(SweepVanishedRows $job): void {
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}

	public function testRunsOnceADayAtAnyTime(): void {
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $this->createStub(LoggerInterface::class), $this->runs(), ...$this->strandedCheck());

		$this->assertSame(self::DAY, $job->getInterval());
		$this->assertFalse($job->isTimeSensitive());
	}

	// spec: DECISIONS-001.11, DECISIONS-001.31
	public function testRemovesTheFlagRowsOfFilesDeletedForGood(): void {
		$store = new FakeFlagStore();
		$store->rows = [7 => new FileFlag(7, Flag::Picked, false, 100), 8 => new FileFlag(8, Flag::Unflagged, true, 100)];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 flag row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores($store, new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame([8], array_keys($store->rows));
	}

	// spec: DECISIONS-001.11
	public function testLogsNothingWhenNoRowIsLeftBehind(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('info');
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);
	}

	// spec: SERIES-003.10
	public function testRemovesTheVisualHashesOfFilesDeletedForGood(): void {
		$hashes = new FakeVisualHashStore();
		$hashes->rows = [7 => new VisualHash(7, 'etag-7', 1, '0000000000000007'), 8 => new VisualHash(8, 'etag-8', 1, '0000000000000008')];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 visual hash row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), $hashes, new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame([8], array_keys($hashes->rows));
	}

	// spec: SERIES-006.14
	public function testRemovesTheQualityValuesOfFilesDeletedForGood(): void {
		$quality = new FakeQualityStore();
		$quality->rows = [7 => new QualityValue(7, 'etag-7', 1, 3.0, 0), 8 => new QualityValue(8, 'etag-8', 1, 4.0, 1)];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 quality value row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), $quality, new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame([8], array_keys($quality->rows));
	}

	// spec: XMP-006.8
	public function testRemovesTheXmpCacheRowsOfFilesDeletedForGood(): void {
		$row = XmpCacheRow::fromRequest(XmpCacheRowTest::item());
		$xmpCache = new FakeXmpCacheStore();
		$xmpCache->rows = ['alice' => [7 => $row, 8 => $row], 'bob' => [7 => $row]];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('2 xmp cache rows'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), $xmpCache, new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame(['alice' => [8], 'bob' => []], array_map(array_keys(...), $xmpCache->rows));
	}

	// spec: DECISIONS-001.18
	public function testAFailedTableIsLoggedAndTheOthersAreCleaned(): void {
		$flags = new FakeFlagStore();
		$flags->readFails = true;
		$hashes = new FakeVisualHashStore();
		$hashes->rows = [7 => new VisualHash(7, 'etag-7', 1, '0000000000000007')];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->stringContains('flag'), $this->callback(fn (array $context): bool => $context['exception'] instanceof FakeDbException));
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 visual hash row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores($flags, $hashes, new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame([], $hashes->rows());
	}

	// spec: FOLDERS-006.12
	public function testRemovesTheDoneStatusOfAFolderDeletedForGood(): void {
		$done = new FakeFolderDoneStore();
		$done->rows = [7 => new FolderDone(7, 'alice', 1, 3), 8 => new FolderDone(8, 'bob', 2, 4)];
		$this->files->vanished = [7];
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), $done, new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $this->createStub(LoggerInterface::class), $this->runs(), ...$this->strandedCheck());
		$this->runJob($job);
		$this->assertSame([8], array_keys($done->rows));
	}

	// spec: SERIES-005.25
	public function testRemovesTheSeriesRowsOfFilesDeletedForGoodAndThenTheSeriesWithoutARow(): void {
		$series = new FakeSeriesStore();
		$gone = $series->add('alice', SeriesStatus::Open, 7);
		$kept = $series->add('alice', SeriesStatus::Done, 8, 9);
		$series->rows['bob'][7] = null;
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->exactly(2))->method('info')->with($this->logicalOr($this->stringContains('2 series member rows'), $this->stringContains('1 series without')));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), $series, new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries($series), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());
		$this->runJob($job);
		$this->assertSame([8 => $kept, 9 => $kept], $series->rows['alice'] ?? null);
		$this->assertSame([], $series->rows['bob'] ?? null);
		$this->assertSame([$kept], array_keys($series->series));
		$this->assertNotSame($gone, $kept);
	}

	// spec: DECISIONS-001.18
	public function testAFailedSeriesSweepIsLoggedAfterTheFileRows(): void {
		$series = new FakeSeriesStore();
		$series->seriesReadFails = true;
		$hashes = new FakeVisualHashStore();
		$hashes->rows = [7 => new VisualHash(7, 'etag-7', 1, '0000000000000007')];
		$this->files->vanished = [7];
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->stringContains('series without'), $this->callback(fn (array $context): bool => $context['exception'] instanceof FakeDbException));
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 visual hash row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), $hashes, $series, new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries($series), $this->connectionSweep(), $logger, $this->runs(), ...$this->strandedCheck());
		$this->runJob($job);
		$this->assertSame([], $hashes->rows());
	}

	// spec: IMMICH-003.10
	public function testRemovesTheImmichDecisionsOfConnectionsThatLeftTheFile(): void {
		$store = new FakeImmichDecisionStore();
		foreach (['alice-phone', 'alice-removed'] as $connectionId) {
			$store->decide('alice', $connectionId, new AssetDecision('0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', 1, null, Flag::Picked, false, 1, null, AssetKind::Photo, 'x'));
		}
		$this->retired->retire('alice', 'alice-removed', -ImmichConnectionSweep::RETIRED_GRACE_SECONDS);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('info')->with($this->stringContains('1 Immich decision row'));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep($store, true), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$this->assertSame(['alice-phone/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'], array_keys($store->rows));
	}

	public function testAFailedImmichSweepIsLogged(): void {
		$store = new FakeImmichDecisionStore();
		$store->keepOnlyFails = true;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->stringContains('Immich decision rows'), $this->callback(fn (array $context): bool => $context['exception'] instanceof FakeDbException));
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep($store, true), $logger, $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);
	}

	// spec: APP-003.5
	public function testStoresAGoodRun(): void {
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $this->createStub(LoggerInterface::class), $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$status = $this->runs()->status(BackgroundJobName::Sweep);
		$this->assertSame(5_000, $status->lastRun);
		$this->assertFalse($status->failed);
	}

	// spec: APP-003.5
	public function testStoresAFailedRunAndStillCleansTheOtherTables(): void {
		$flags = new FakeFlagStore();
		$flags->readFails = true;
		$hashes = new FakeVisualHashStore();
		$hashes->rows = [7 => new VisualHash(7, 'etag-7', 1, '0000000000000007')];
		$this->files->vanished = [7];
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores($flags, $hashes, new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $this->createStub(LoggerInterface::class), $this->runs(), ...$this->strandedCheck());

		$this->runJob($job);

		$status = $this->runs()->status(BackgroundJobName::Sweep);
		$this->assertTrue($status->failed);
		$this->assertSame(FakeDbException::class, $status->lastError);
		$this->assertSame([], $hashes->rows());
	}

	// spec: MOVE-002.19
	public function testWarnsOnceWithTheCountOfStrandedFilesOfEveryUserWhoOpenedHoneycomb(): void {
		$warnings = [];
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message, array $context) use (&$warnings): void {
			$warnings[] = [$message, $context];
		});
		$check = $this->strandedCheck(['alice' => ['.honeycomb-4-B.JPG', '.honeycomb-notes', '.honeycomb-5'], 'bob' => ['.honeycomb-9-C.RAF'], 'carol' => ['.honeycomb-8-D.JPG']], ['alice', 'ghost', 'bob']);
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$check);

		$this->runJob($job);

		$this->assertSame([['Files of a replacing move wait under their temporary name; restore them with occ honeycomb:move:recover', ['count' => 3]]], $warnings);
		$this->assertFalse($this->runs()->status(BackgroundJobName::Sweep)->failed);
	}

	// spec: MOVE-002.19
	public function testWarnsNothingWithoutStrandedFiles(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->never())->method('warning');
		$check = $this->strandedCheck(['alice' => ['B.JPG', '.honeycomb-notes']], ['alice']);
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$check);

		$this->runJob($job);
	}

	// spec: MOVE-002.19
	public function testAUserWhoseFilesCannotBeSearchedIsLoggedAndTheOthersAreCounted(): void {
		$warnings = [];
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message, array $context) use (&$warnings): void {
			/** @var ?\Throwable $exception */
			$exception = $context['exception'] ?? null;
			$warnings[] = [$message, array_diff_key($context, ['exception' => true]), $exception instanceof \Throwable ? $exception::class : null];
		});
		$check = $this->strandedCheck(['alice' => new NotPermittedException('no storage'), 'bob' => ['.honeycomb-9-C.RAF']], ['alice', 'bob']);
		$job = new SweepVanishedRows($this->createStub(ITimeFactory::class), new FileRowStores(new FakeFlagStore(), new FakeVisualHashStore(), new FakeSeriesStore(), new FakeXmpCacheStore(), new FakeQualityStore(), new FakeFolderSummaryStore(), new FakeFolderDoneStore(), new FakeContentHashStore(), new FakeHashFailureStore()), $this->sweep(), $this->emptySeries(), $this->connectionSweep(), $logger, $this->runs(), ...$check);

		$this->runJob($job);

		$this->assertSame([
			['Could not look for files a replacing move left under their temporary name', ['user' => 'alice'], NotPermittedException::class],
			['Files of a replacing move wait under their temporary name; restore them with occ honeycomb:move:recover', ['count' => 1], null],
		], $warnings);
	}
}
