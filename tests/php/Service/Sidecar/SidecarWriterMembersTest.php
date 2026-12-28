<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeSidecarFolder;
use OCP\Constants;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The ETag a sidecar save records on the flag rows of its members, in the same request (ADR 0056). */
final class SidecarWriterMembersTest extends TestCase {
	use FakeSidecarFolder;

	private FakeFlagStore $flags;

	#[\Override]
	protected function setUp(): void {
		$this->flags = new FakeFlagStore();
		$this->flagStore = $this->flags;
		foreach ([self::RAW_ID, self::JPEG_ID] as $fileId) {
			$this->flags->rows[$fileId] = new FileFlag($fileId, Flag::Rejected, false, 100, 'bob', 'e1');
		}
	}

	/** @return array<int, ?string> the recorded sidecar ETag of each row */
	private function etags(): array {
		return array_map(static fn (FileFlag $row): ?string => $row->sidecarEtag, $this->flags->rows);
	}

	// spec: XMP-002.21
	public function testASaveRecordsTheNewEtagOnItsMembersRowsAndLeavesTheirFlags(): void {
		$results = $this->writer()->save($this->user(), [
			['members' => [self::RAW_ID]] + $this->existing('new'),
			['members' => [self::JPEG_ID]] + $this->created('fresh'),
		]);

		$this->assertSame([[self::RAW_ID], [self::JPEG_ID]], array_column($results, 'recorded'));
		$this->assertSame([self::RAW_ID => hash('xxh3', self::packet('new')), self::JPEG_ID => hash('xxh3', self::packet('fresh'))], $this->etags());
		$this->assertEquals(new FileFlag(self::RAW_ID, Flag::Rejected, false, 100, 'bob', hash('xxh3', self::packet('new'))), $this->flags->rows[self::RAW_ID]);
		$this->assertSame(1, $this->flags->writeCalls);
	}

	// spec: XMP-002.21
	public function testASharedSidecarIsRecordedOnBothMembers(): void {
		$results = $this->writer()->save($this->user(), [['members' => [self::RAW_ID, self::JPEG_ID]] + $this->existing('new')]);

		$this->assertSame([self::RAW_ID, self::JPEG_ID], $results[0]['recorded'] ?? null);
		$this->assertSame(array_fill_keys([self::RAW_ID, self::JPEG_ID], hash('xxh3', self::packet('new'))), $this->etags());
	}

	// spec: XMP-002.21
	public function testASidecarNotSavedRecordsNothing(): void {
		$results = $this->writer()->save($this->user(), [['members' => [self::RAW_ID]] + $this->existing('new', etag: 'etag-seen')]);

		$this->assertSame([['result' => SidecarResult::Changed]], $results);
		$this->assertSame('e1', $this->etags()[self::RAW_ID]);
		$this->assertSame(0, $this->flags->writeCalls);
	}

	// spec: XMP-002.21
	public function testASaveNamingNoMemberAnswersAsBefore(): void {
		$results = $this->writer()->save($this->user(), [$this->existing('new')]);

		$this->assertArrayNotHasKey('recorded', $results[0]);
		$this->assertSame(0, $this->flags->writeCalls);
	}

	// spec: XMP-002.21
	public function testAMemberWithoutARowOrOutOfReachIsNotRecorded(): void {
		unset($this->flags->rows[self::RAW_ID]);
		$this->flags->rows[70] = new FileFlag(70, Flag::Picked, false, 100, 'bob', 'e1');

		$results = $this->writer()->save($this->user(), [['members' => [self::RAW_ID, 70]] + $this->existing('new')]);

		$this->assertSame(SidecarResult::Saved, $results[0]['result']);
		$this->assertSame([], $results[0]['recorded'] ?? null);
		$this->assertSame([self::JPEG_ID => 'e1', 70 => 'e1'], $this->etags());
	}

	// spec: XMP-002.21
	public function testAMemberInAFolderTheUserMayNotFlagInIsNotRecorded(): void {
		$this->folderPermissions = Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE;

		$results = $this->writer()->save($this->user(), [['members' => [self::RAW_ID]] + $this->existing('new')]);

		$this->assertSame([], $results[0]['recorded'] ?? null);
		$this->assertSame('e1', $this->etags()[self::RAW_ID]);
	}

	// spec: XMP-008.29
	public function testAMemberSharedAloneAndReadOnlyIsNotRecorded(): void {
		$this->readOnly = ['IMG_0002.JPG'];

		$results = $this->writer()->save($this->user(), [['members' => [self::RAW_ID, self::JPEG_ID]] + $this->existing('new')]);

		$this->assertSame([self::RAW_ID], $results[0]['recorded'] ?? null);
		$this->assertSame([self::RAW_ID => hash('xxh3', self::packet('new')), self::JPEG_ID => 'e1'], $this->etags());
	}

	// spec: XMP-002.21
	public function testAFailedRecordLeavesTheSaveAndLogsIt(): void {
		$this->flags->failures = 1;
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('Could not record the ETags of the saved sidecars', $this->arrayHasKey('exception'));

		$results = $this->writer($logger)->save($this->user(), [['members' => [self::RAW_ID]] + $this->existing('new')]);

		$this->assertSame(self::packet('new'), $this->disk['IMG_0001.NEF.xmp']);
		$this->assertSame(SidecarResult::Saved, $results[0]['result']);
		$this->assertSame([], $results[0]['recorded'] ?? null);
	}

	/** @return array<string, array{mixed}> */
	public static function malformedMembers(): array {
		return ['no list' => [7], 'an object' => [['a' => 1]], 'text' => [['1']], 'zero' => [[0]], 'a member twice' => [[1, 1]], 'three members' => [[1, 2, 3]]];
	}

	// spec: XMP-002.21
	#[DataProvider('malformedMembers')]
	public function testMalformedMembersWriteNothing(mixed $members): void {
		try {
			$this->writer()->save($this->user(), [['members' => $members] + $this->existing('new')]);
			$this->fail('Expected InvalidRequestException');
		} catch (InvalidRequestException) {
			$this->assertSame('old', $this->disk['IMG_0001.NEF.xmp']);
			$this->assertSame(0, $this->flags->writeCalls);
		}
	}
}
