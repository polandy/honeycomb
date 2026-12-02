<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\Files\File;
use OCP\Files\GenericFileException;
use OCP\Files\Node;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;

final class TrashServiceFailureTest extends TestCase {
	use TrashServiceFixtures;

	/** @return array<int, Node> a RAW, its sidecar and a JPEG whose delete throws an unexpected error */
	private function pairFailingOnJpeg(): array {
		return [
			3 => $this->file(3, 'IMG_0001.CR3.xmp', 'application/octet-stream'),
			1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3'),
			2 => $this->file(2, 'IMG_0001.JPG', failure: new \LogicException('bug')),
		];
	}

	// spec: DELETE-001.20
	public function testAnUnexpectedFailureFailsOnlyItsFileAndKeepsTheRowsOfTheTrashedOnes(): void {
		$nodes = $this->pairFailingOnJpeg() + [4 => $this->file(4, 'IMG_0002.JPG')];
		foreach ([1, 2, 3, 4] as $fileId) {
			$this->flags()->rows[$fileId] = new FileFlag($fileId, Flag::Rejected, false, 100);
		}

		$results = $this->service($nodes)->trash($this->user(), [self::picture(3, 1, 2), self::picture(4)]);

		$this->assertSame([
			[['fileId' => 3, 'result' => 'skipped'], ['fileId' => 1, 'result' => 'trashed'], ['fileId' => 2, 'result' => 'failed']],
			[['fileId' => 4, 'result' => 'trashed']],
		], self::results($results));
		$this->assertSame([2, 3], array_keys($this->flags()->rows));
	}

	// spec: DELETE-001.20
	public function testAFileThatCannotBeCheckedIsFailedAndSkipsItsPicture(): void {
		$unreadable = $this->createStub(File::class);
		$unreadable->method('getMimetype')->willReturn('image/jpeg');
		$unreadable->method('getEtag')->willThrowException(new GenericFileException('storage'));
		$nodes = [1 => $unreadable, 2 => $this->file(2, 'IMG_0001.JPG'), 3 => $this->file(3, 'IMG_0002.JPG')];

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2), self::picture(3)]);

		$this->assertSame([
			[['fileId' => 1, 'result' => 'failed'], ['fileId' => 2, 'result' => 'skipped']],
			[['fileId' => 3, 'result' => 'trashed']],
		], self::results($results));
		$this->assertSame([3], $this->trashed);
	}

	// spec: DELETE-001.20
	public function testAFileLockedWhileItIsCheckedIsLockedAndSkipsItsPicture(): void {
		$locked = $this->createStub(File::class);
		$locked->method('getMimetype')->willReturn('image/jpeg');
		$locked->method('getEtag')->willThrowException(new LockedException('/alice/files/IMG_0001.JPG'));
		$nodes = [1 => $locked, 2 => $this->file(2, 'IMG_0001.CR3', 'image/x-canon-cr3')];

		$results = $this->service($nodes)->trash($this->user(), [self::picture(1, 2)]);

		$this->assertSame([[['fileId' => 1, 'result' => 'locked'], ['fileId' => 2, 'result' => 'skipped']]], self::results($results));
		$this->assertSame([], $this->trashed);
	}
}
