<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCA\Honeycomb\Tests\Service\FakeSidecarFolder;
use OCP\Files\AlreadyExistsException;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The checked save against an in-memory folder `/alice/files/Photos`; validation is in SidecarRequestTest. */
final class SidecarWriterTest extends TestCase {
	use FakeSidecarFolder;

	// spec: XMP-002.3
	public function testSavesAnExistingSidecarInPlaceWithoutTheRightToCreateFiles(): void {
		$this->creatable = false;

		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame(['put IMG_0001.NEF.xmp'], $this->events);
		$this->assertSame(['IMG_0001.NEF' => 'raw', 'IMG_0001.NEF.xmp' => self::packet('new'), 'IMG_0002.JPG' => 'jpeg'], $this->disk);
		$this->assertSame([['result' => SidecarResult::Saved, 'fileId' => 9, 'etag' => hash('xxh3', self::packet('new')), 'size' => strlen(self::packet('new')), 'mtime' => 1_700_000_001]], $results);
	}

	// spec: XMP-002.14
	public function testOneItemThatIsNoPacketWritesNothingOfAThousand(): void {
		$sidecars = array_map(fn (int $n): array => $this->created('x', "/Photos/IMG_$n.JPG.xmp"), range(1, 999));
		$sidecars[] = ['fileId' => 9, 'etag' => 'etag-9', 'size' => 3, 'content' => ''];

		try {
			$this->writer()->save($this->user(), $sidecars);
			$this->fail('The request was accepted');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::NotXmp, $e->reason);
		}

		$this->assertSame([], $this->events);
		$this->assertSame('old', $this->disk['IMG_0001.NEF.xmp']);
	}

	// spec: XMP-002.4
	public function testCreatesANewSidecarBesideItsImage(): void {
		$results = $this->writer()->save($this->user(), [$this->created('fresh')]);

		$this->assertSame(['write IMG_0002.JPG.xmp'], $this->events);
		$this->assertSame(['IMG_0001.NEF' => 'raw', 'IMG_0001.NEF.xmp' => 'old', 'IMG_0002.JPG' => 'jpeg', 'IMG_0002.JPG.xmp' => self::packet('fresh')], $this->disk);
		$this->assertSame([['result' => SidecarResult::Saved, 'fileId' => self::NEW_ID, 'etag' => hash('xxh3', self::packet('fresh')), 'size' => strlen(self::packet('fresh')), 'mtime' => 1_700_000_001]], $results);
	}

	// spec: XMP-002.4
	public function testCreatesASharedSidecarNamedAfterTheBaseNameBesideItsImage(): void {
		$results = $this->writer()->save($this->user(), [$this->created('fresh', '/Photos/IMG_0002.xmp'), $this->created('lost', '/Photos/IMG_0009.xmp')]);

		$this->assertSame(['write IMG_0002.xmp'], $this->events);
		$this->assertSame(self::packet('fresh'), $this->disk['IMG_0002.xmp']);
		$this->assertSame([SidecarResult::Saved, SidecarResult::NotFound], $this->resultsOf($results));
	}

	// spec: XMP-002.4
	public function testASharedSidecarMatchesTheBaseNameIgnoringCaseAndOnlyInItsOwnFolder(): void {
		$results = $this->writer()->save($this->user(), [$this->created('lower', '/Photos/img_0001.xmp'), $this->created('deep', '/Photos/Sub/IMG_0001.xmp')]);

		$this->assertSame(['write img_0001.xmp'], $this->events);
		$this->assertSame([SidecarResult::Saved, SidecarResult::NotFound], $this->resultsOf($results));
	}

	// spec: XMP-002.5
	public function testASidecarChangedSinceItWasReadIsNotOverwritten(): void {
		$results = [
			...$this->writer()->save($this->user(), [$this->existing('new', etag: 'etag-seen'), $this->created('fresh', '/Photos/IMG_0001.NEF.xmp')]),
			...$this->writer()->save($this->user(), [$this->existing('new', size: 4)]),
		];

		$this->assertSame([SidecarResult::Changed, SidecarResult::Changed, SidecarResult::Changed], $this->resultsOf($results));
		$this->assertSame([], $this->events);
		$this->assertSame('old', $this->disk['IMG_0001.NEF.xmp']);
	}

	// spec: XMP-002.24
	public function testAChangedAnswerOfANewSidecarNamesTheFileThatHoldsItsPath(): void {
		$results = $this->writer()->save($this->user(), [$this->created('fresh', '/Photos/IMG_0001.NEF.xmp'), $this->existing('new', size: 4)]);

		$this->assertSame([['result' => SidecarResult::Changed, 'fileId' => 9], ['result' => SidecarResult::Changed]], $results);
	}

	// spec: XMP-002.24
	public function testAChangedAnswerNamesNoFileWhereAFolderHoldsThePath(): void {
		$this->subfolders = ['IMG_0002.JPG.xmp'];

		$results = $this->writer()->save($this->user(), [$this->created('fresh')]);

		$this->assertSame([['result' => SidecarResult::Changed]], $results);
	}

	// spec: XMP-002.24
	public function testAFileThatCannotBeNamedAnswersChangedWithoutAnIdAndIsLogged(): void {
		$this->failures['get'] = new NotPermittedException('no');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with($this->anything(), $this->callback(
			static fn (array $context): bool => $context['exception'] instanceof NotPermittedException,
		));

		$results = $this->writer($logger)->save($this->user(), [$this->created('fresh', '/Photos/IMG_0001.NEF.xmp')]);

		$this->assertSame([['result' => SidecarResult::Changed]], $results);
	}

	// spec: XMP-002.22, XMP-002.24
	public function testANewSidecarNeverReplacesOneCreatedAfterTheCheck(): void {
		$this->afterCheck = function (): void {
			$this->disk['IMG_0002.JPG.xmp'] = 'theirs';
		};

		$results = $this->writer()->save($this->user(), [$this->created('mine'), $this->existing('new')]);

		$this->assertSame([SidecarResult::Changed, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame(self::NEW_ID, $results[0]['fileId'] ?? null);
		$this->assertSame('theirs', $this->disk['IMG_0002.JPG.xmp']);
		$this->assertSame(['put IMG_0001.NEF.xmp'], $this->events);
		$this->assertSame([], $this->locks?->held);
	}

	// spec: XMP-002.22
	public function testANewSidecarWhoseNameAnotherRequestHoldsAnswersLocked(): void {
		$writer = $this->writer();
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER_ID);
		$this->sidecarNames()->hold($folder, 'img_0002.jpg.xmp');

		$results = $writer->save($this->user(), [$this->created('mine')]);

		$this->assertSame([SidecarResult::Locked], $this->resultsOf($results));
		$this->assertSame([], $this->events);
		$this->assertArrayNotHasKey('IMG_0002.JPG.xmp', $this->disk);
	}

	// spec: XMP-002.6
	public function testReportsWhatItCannotFindAndSavesTheOthers(): void {
		$results = $this->writer()->save($this->user(), [
			['fileId' => 8, 'etag' => 'etag-8', 'size' => 3, 'content' => base64_encode(self::packet('new'))],
			$this->created('fresh', '/Photos/IMG_0003.JPG.xmp'),
			$this->created('fresh', '/Photos/IMG_0001.NEF.xmp.xmp'),
			$this->created('fresh'),
		]);

		$this->assertSame([SidecarResult::NotFound, SidecarResult::NotFound, SidecarResult::NotFound, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame(['result'], array_keys($results[0]));
	}

	// spec: XMP-002.6
	public function testAnIdOfAnImageIsNotFound(): void {
		$this->disk = ['IMG_0001.NEF.xmp' => 'old'];
		$writer = $this->writer(nodeNamed: 'IMG_0001.JPG');

		$this->assertSame([SidecarResult::NotFound], $this->resultsOf($writer->save($this->user(), [$this->existing('new')])));
		$this->assertSame([], $this->events);
	}

	// spec: XMP-002.6
	public function testWithoutPermissionNothingIsWritten(): void {
		$this->readOnly = ['IMG_0001.NEF.xmp'];
		$this->assertSame([SidecarResult::NotPermitted], $this->resultsOf($this->writer()->save($this->user(), [$this->existing('new')])));

		$this->creatable = false;
		$this->assertSame([SidecarResult::NotPermitted], $this->resultsOf($this->writer()->save($this->user(), [$this->created('fresh')])));

		$this->assertSame([], $this->events);
		$this->assertArrayNotHasKey('IMG_0002.JPG.xmp', $this->disk);
	}

	/** @return array<string, array{list<string>, string}> */
	public static function newSidecarsOfReadOnlyImages(): array {
		return [
			'named after its image' => [['IMG_0002.JPG'], '/Photos/IMG_0002.JPG.xmp'],
			'shared, its only image' => [['IMG_0002.JPG'], '/Photos/IMG_0002.xmp'],
			'shared, the first of its two images' => [['IMG_0001.NEF'], '/Photos/IMG_0001.xmp'],
			'shared, the last of its two images' => [['IMG_0001.jpg'], '/Photos/IMG_0001.xmp'],
		];
	}

	/** @param list<string> $readOnly */
	// spec: XMP-002.23
	#[DataProvider('newSidecarsOfReadOnlyImages')]
	public function testNoSidecarIsCreatedForAnImageTheUserMayNotUpdate(array $readOnly, string $path): void {
		$this->disk['IMG_0001.jpg'] = 'jpeg';
		$this->readOnly = $readOnly;

		$results = $this->writer()->save($this->user(), [$this->created('fresh', $path), $this->existing('new')]);

		$existing = $readOnly === ['IMG_0001.NEF'] ? SidecarResult::NotPermitted : SidecarResult::Saved;
		$this->assertSame([SidecarResult::NotPermitted, $existing], $this->resultsOf($results));
		$this->assertArrayNotHasKey(basename($path), $this->disk);
	}

	// spec: XMP-002.23
	public function testAnExistingSidecarOfAnImageTheUserMayNotUpdateKeepsItsBytes(): void {
		$this->readOnly = ['IMG_0001.NEF'];

		$results = $this->writer()->save($this->user(), [$this->existing('new'), $this->created('fresh')]);

		$this->assertSame([SidecarResult::NotPermitted, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame('old', $this->disk['IMG_0001.NEF.xmp']);
	}

	// spec: XMP-002.23
	public function testAnExistingSharedSidecarOfAReadOnlyImageKeepsItsBytes(): void {
		$this->readOnly = ['IMG_0001.NEF'];

		$results = $this->writer(nodeNamed: 'IMG_0001.xmp')->save($this->user(), [$this->existing('new')]);

		$this->assertSame([SidecarResult::NotPermitted], $this->resultsOf($results));
		$this->assertSame('old', $this->disk['IMG_0001.xmp']);
	}

	// spec: XMP-002.23
	public function testAFileNamedLikeTheBaseNameDoesNotHideAReadOnlyImage(): void {
		$this->disk['IMG_0001'] = 'notes';
		$this->readOnly = ['IMG_0001.NEF'];

		$results = $this->writer(nodeNamed: 'IMG_0001.xmp')->save($this->user(), [$this->existing('new')]);

		$this->assertSame([SidecarResult::NotPermitted], $this->resultsOf($results));
		$this->assertSame('old', $this->disk['IMG_0001.xmp']);
	}

	/** @return array<string, array{array<string, string>, list<string>}> */
	public static function entriesNamedLikeTheBaseName(): array {
		return [
			'a file' => [['IMG_0001' => 'notes'], []],
			'a folder' => [[], ['IMG_0001']],
		];
	}

	// spec: XMP-002.4
	#[DataProvider('entriesNamedLikeTheBaseName')]
	public function testNoSharedSidecarIsCreatedBesideAnEntryNamedLikeTheBaseName(array $files, array $subfolders): void {
		$this->disk += $files;
		$this->subfolders = $subfolders;

		$results = $this->writer()->save($this->user(), [$this->created('fresh', '/Photos/IMG_0001.xmp'), $this->created('fresh')]);

		$this->assertSame([SidecarResult::NotFound, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertArrayNotHasKey('IMG_0001.xmp', $this->disk);
	}

	// spec: XMP-002.23
	public function testAnExistingSidecarWithoutAnImageIsSaved(): void {
		$this->disk = ['IMG_0001.NEF.xmp' => 'old', 'IMG_0002.JPG' => 'jpeg'];
		$this->readOnly = ['IMG_0002.JPG'];

		$this->assertSame([SidecarResult::Saved], $this->resultsOf($this->writer()->save($this->user(), [$this->existing('new')])));
	}

	// spec: XMP-002.23
	public function testAFolderIsListedOnceForAllSharedSidecarsOfASave(): void {
		$results = $this->writer()->save($this->user(), [$this->created('a', '/Photos/IMG_0001.xmp'), $this->created('b', '/Photos/IMG_0002.xmp')]);

		$this->assertSame([SidecarResult::Saved, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame(1, $this->listings);
	}

	/** @return array<string, array{string, \Exception, SidecarResult}> */
	public static function storageFailures(): array {
		return [
			'not permitted while replacing' => ['putContent', new NotPermittedException('quota'), SidecarResult::NotPermitted],
			'locked while replacing' => ['putContent', new LockedException('IMG_0001.NEF.xmp'), SidecarResult::Locked],
			'vanished while replacing' => ['putContent', new NotFoundException('IMG_0001.NEF.xmp'), SidecarResult::NotFound],
			'storage error while replacing' => ['putContent', new GenericFileException('disk'), SidecarResult::Failed],
			'not permitted while creating' => ['newFile', new NotPermittedException('quota'), SidecarResult::NotPermitted],
			'locked while creating' => ['newFile', new LockedException('IMG_0002.JPG.xmp'), SidecarResult::Locked],
			'already created meanwhile' => ['newFile', new AlreadyExistsException('IMG_0002.JPG.xmp'), SidecarResult::Changed],
			'storage error while creating' => ['newFile', new GenericFileException('disk'), SidecarResult::Failed],
		];
	}

	// spec: XMP-002.6
	#[DataProvider('storageFailures')]
	public function testAStorageFailureWritesNothingElseAndTheOtherSidecarIsSaved(string $step, \Exception $failure, SidecarResult $expected): void {
		$this->failures[$step] = $failure;
		$sidecars = $step === 'putContent' ? [$this->existing('new'), $this->created('fresh')] : [$this->created('fresh'), $this->existing('new')];

		$results = $this->writer()->save($this->user(), $sidecars);

		$this->assertSame([$expected, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame($step === 'putContent' ? ['write IMG_0002.JPG.xmp'] : ['put IMG_0001.NEF.xmp'], $this->events);
		$this->assertSame(['IMG_0001.NEF', 'IMG_0001.NEF.xmp', 'IMG_0002.JPG', ...($step === 'putContent' ? ['IMG_0002.JPG.xmp'] : [])], array_keys($this->disk));
	}

	// spec: XMP-002.6
	public function testAStorageErrorIsLoggedWithTheFileIdButNotThePath(): void {
		$this->failures['putContent'] = new GenericFileException('disk');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with($this->anything(), $this->callback(
			static fn (array $context): bool => $context['fileId'] === 9 && !array_key_exists('path', $context) && $context['exception'] instanceof GenericFileException,
		));

		$this->writer($logger)->save($this->user(), [$this->existing('new')]);
	}

	// spec: XMP-002.18
	#[DataProvider('shortStores')]
	public function testASidecarStoredShorterThanSentAnswersFailedAndIsLoggedWithIdsOnly(bool $existing): void {
		$this->sizeLoss = 2;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->anything(), $this->callback(
			fn (array $context): bool => array_keys($context) === ['fileId', 'expected', 'stored']
				&& $context['expected'] === strlen(self::packet('new')) && $context['stored'] === strlen(self::packet('new')) - 2,
		));

		$results = $this->writer($logger)->save($this->user(), [$existing ? $this->existing('new') : $this->created('new')]);

		$this->assertSame([SidecarResult::Failed], $this->resultsOf($results));
		$this->assertArrayNotHasKey('fileId', $results[0]);
	}

	/** @return array<string, array{bool}> */
	public static function shortStores(): array {
		return ['replaced' => [true], 'created' => [false]];
	}

	// spec: XMP-002.18
	public function testASizeThatCannotBeReadAfterTheWriteAnswersFailedAndLogsTheException(): void {
		$this->sizeFailure = new NotFoundException('gone');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('error')->with($this->anything(), $this->callback(
			static fn (array $context): bool => $context['exception'] instanceof NotFoundException && !array_key_exists('path', $context),
		));

		$results = $this->writer($logger)->save($this->user(), [$this->existing('new')]);

		$this->assertSame([SidecarResult::Failed], $this->resultsOf($results));
	}

	// spec: XMP-002.15
	public function testASidecarChangedOnTheStorageBehindTheCacheIsNotWrittenAndTheOthersAreSaved(): void {
		$this->behindCache['IMG_0001.NEF.xmp'] = 'dk1';

		$results = $this->writer()->save($this->user(), [$this->existing('new'), $this->created('fresh')]);

		$this->assertSame([SidecarResult::Changed, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame(['write IMG_0002.JPG.xmp'], $this->events);
		$this->assertSame(['files/Photos/IMG_0001.NEF.xmp'], $this->scans);
		$this->assertSame('dk1', $this->disk['IMG_0001.NEF.xmp']);
	}

	// spec: XMP-002.15
	public function testASidecarDeletedOnTheStorageBehindTheCacheIsNotFound(): void {
		$this->behindCache['IMG_0001.NEF.xmp'] = null;

		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame([SidecarResult::NotFound], $this->resultsOf($results));
		$this->assertSame([], $this->events);
		$this->assertArrayNotHasKey('IMG_0001.NEF.xmp', $this->disk);
	}

	// spec: XMP-002.15
	public function testASidecarUnchangedOnTheStorageIsNotRescanned(): void {
		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertSame([SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame([], $this->scans);
	}

	/** @return array<string, array{\Exception, SidecarResult}> */
	public static function freshnessFailures(): array {
		return [
			'storage not available' => [(new \ReflectionClass(StorageNotAvailableException::class))->newInstanceWithoutConstructor(), SidecarResult::Failed],
			'locked' => [new LockedException('IMG_0001.NEF.xmp'), SidecarResult::Locked],
			'vanished' => [new NotFoundException('IMG_0001.NEF.xmp'), SidecarResult::NotFound],
			'storage error' => [new GenericFileException('disk'), SidecarResult::Failed],
		];
	}

	// spec: XMP-002.15
	#[DataProvider('freshnessFailures')]
	public function testAStorageThatFailsWhileAskedWritesNothingToThatSidecar(\Exception $failure, SidecarResult $expected): void {
		$this->storageFailure = $failure;

		$results = $this->writer()->save($this->user(), [$this->existing('new'), $this->created('fresh')]);

		$this->assertSame([$expected, SidecarResult::Saved], $this->resultsOf($results));
		$this->assertSame(['write IMG_0002.JPG.xmp'], $this->events);
		$this->assertSame('old', $this->disk['IMG_0001.NEF.xmp']);
	}

	// spec: XMP-002.17, XMP-002.24
	public function testANewSidecarNeverReplacesAFileOnlyTheStorageKnows(): void {
		$this->behindCache['IMG_0002.JPG.xmp'] = 'dk1';

		$results = $this->writer()->save($this->user(), [$this->created('fresh')]);

		$this->assertSame([['result' => SidecarResult::Changed, 'fileId' => self::NEW_ID]], $results);
		$this->assertSame([], $this->events);
		$this->assertSame(['files/Photos/IMG_0002.JPG.xmp'], $this->scans);
		$this->assertSame('dk1', $this->disk['IMG_0002.JPG.xmp']);
	}

	public function testAnUnexpectedFailureIsNotCaught(): void {
		$this->failures['putContent'] = new \LogicException('bug');
		$this->expectException(\LogicException::class);

		$this->writer()->save($this->user(), [$this->existing('new')]);
	}
}
