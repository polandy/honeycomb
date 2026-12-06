<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\Files\GenericFileException;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;

/** One audit line per file trashed or deleted, for a success and a failure of the delete. */
final class TrashServiceAuditTest extends TestCase {
	use TrashServiceFixtures;

	/** @return array<string, mixed> */
	private static function line(string $action, int $fileId, string $result): array {
		return ['action' => $action, 'user' => 'alice', 'fileId' => $fileId, 'result' => $result];
	}

	public function testEveryFileTrashedAndEveryFileDeletedForGoodLogsOneLine(): void {
		$nodes = [
			1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3'),
			2 => $this->file(2, 'IMG_0001.JPG', size: 1000),
		];

		$this->service($nodes)->trash($this->user(), [
			[['fileId' => 1, 'etag' => 'etag-1'], ['fileId' => 2, 'etag' => 'etag-2', 'permanent' => true]],
		]);

		$this->assertSame([self::line('trash', 1, 'trashed'), self::line('delete', 2, 'deleted')], $this->recorder()->lines());
	}

	public function testAFailedDeleteLogsItsResultAndTheSkippedFilesNothing(): void {
		$nodes = [
			3 => $this->file(3, 'IMG_0001.CR3.xmp', 'application/octet-stream'),
			1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3'),
			2 => $this->file(2, 'IMG_0001.JPG', failure: new GenericFileException('disk full')),
		];

		$this->service($nodes)->trash($this->user(), [self::picture(3, 1, 2)]);

		$this->assertSame([self::line('trash', 1, 'trashed'), self::line('trash', 2, 'failed')], $this->recorder()->lines());
	}

	public function testAFileThatFailsItsCheckLogsNothingBecauseNothingWasTouched(): void {
		$nodes = [1 => $this->file(1, 'IMG_0001.JPG', deletable: false)];

		$this->service($nodes)->trash($this->user(), [self::picture(1)]);

		$this->assertSame([], $this->recorder()->lines());
	}

	public function testNoLineWhenTheAuditIsOffAndOneOnceItIsOn(): void {
		$nodes = [1 => $this->file(1, 'IMG_0001.JPG'), 2 => $this->file(2, 'IMG_0002.JPG')];
		$this->auditLog = 'no';
		$this->service($nodes)->trash($this->user(), [self::picture(1)]);
		$this->assertSame([], $this->recorder()->lines());

		$this->auditLog = 'yes';
		$this->service($nodes)->trash($this->user(), [self::picture(2)]);
		$this->assertSame([self::line('trash', 2, 'trashed')], $this->recorder()->lines());
	}

	public function testALoggerThatThrowsLeavesTheResultsAsTheyAre(): void {
		$nodes = [1 => $this->file(1, 'IMG_0001.JPG'), 2 => $this->file(2, 'IMG_0002.JPG', failure: new NotPermittedException())];
		$this->recorder()->failure = new \RuntimeException('log full');

		$results = self::results($this->service($nodes)->trash($this->user(), [self::picture(1), self::picture(2)]));

		$this->assertSame([[['fileId' => 1, 'result' => 'trashed']], [['fileId' => 2, 'result' => 'notPermitted']]], $results);
		$this->assertSame([1], $this->trashed);
	}
}
