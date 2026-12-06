<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Move;

use OCP\Files\NotPermittedException;
use PHPUnit\Framework\TestCase;

/** One audit line per file moved, moved back or replaced, for a success and a failure. */
final class MoveServiceAuditTest extends TestCase {
	use MoveFixture;

	/** @return array<string, mixed> */
	private static function line(string $action, int $fileId, string $result, ?int $targetFolderId = null): array {
		return ['action' => $action, 'user' => 'alice', 'fileId' => $fileId, 'result' => $result] + ($targetFolderId === null ? [] : ['targetFolderId' => $targetFolderId]);
	}

	public function testEveryMovedFileLogsOneLineWithItsTargetFolderId(): void {
		$this->pair();

		$this->service()->move($this->treeUser(), self::request());

		$this->assertSame([
			self::line('move', 1, 'moved', $this->folders['/Out/2026']),
			self::line('move', 2, 'moved', $this->folders['/Out/2026']),
			self::line('move', 3, 'moved', $this->folders['/Out/2026']),
			self::line('move', 4, 'moved', $this->folders['/Out']),
		], $this->recorder()->lines());
	}

	public function testAFailedMoveLogsItsResultAndTheFileMovedBack(): void {
		$this->pair();
		$this->addFolder('/Out/2026');
		$this->moveFailures[2] = new NotPermittedException();

		$this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([
			self::line('move', 1, 'moved', $this->folders['/Out/2026']),
			self::line('move', 2, 'notPermitted'),
			self::line('move', 1, 'movedBack', $this->folders['/In']),
		], $this->recorder()->lines());
	}

	public function testAFileThatCannotGoBackLogsTheFailedMoveBack(): void {
		$this->pair();
		$this->newIds[1] = 10;
		$this->moveFailures[3] = new NotPermittedException();
		$this->moveFailures[10] = new NotPermittedException();

		$this->service()->move($this->treeUser(), [self::request()[0]]);

		$this->assertSame([
			self::line('move', 1, 'moved', $this->folders['/Out/2026']),
			self::line('move', 2, 'moved', $this->folders['/Out/2026']),
			self::line('move', 3, 'notPermitted'),
			self::line('move', 2, 'movedBack', $this->folders['/In']),
			self::line('move', 10, 'notPermitted'),
		], $this->recorder()->lines());
	}

	public function testAFileThatStaysWhereItIsLogsNothing(): void {
		$this->addFiles([4 => '/Out/B.JPG']);

		$this->service()->move($this->treeUser(), [[self::to(4, '/Out/B.JPG')]]);

		$this->assertSame([], $this->recorder()->lines());
	}

	public function testAReplaceLogsTheTrashedOrDeletedFileBeforeTheMove(): void {
		$this->addFiles([2 => '/In/A.JPG', 4 => '/In/B.JPG', 9 => '/Out/A.JPG', 8 => '/Out/B.JPG']);
		$this->noTrashBin[9] = true;
		$replace = static fn (int $id, string $path, int $replaceId): array => self::to($id, $path) + ['replace' => ['fileId' => $replaceId, 'etag' => "etag-$replaceId", 'permanent' => true]];

		$this->service()->move($this->treeUser(), [[$replace(2, '/Out/A.JPG', 9)], [$replace(4, '/Out/B.JPG', 8)]]);

		$this->assertSame([
			self::line('replace', 9, 'deleted'),
			self::line('move', 2, 'moved', $this->folders['/Out']),
			self::line('replace', 8, 'trashed'),
			self::line('move', 4, 'moved', $this->folders['/Out']),
		], $this->recorder()->lines());
	}

	public function testAFailedReplaceLogsItsResultTheFileBroughtBackAndTheFailedMove(): void {
		$this->addFiles([2 => '/In/A.JPG', 9 => '/Out/A.JPG']);
		$this->deleteFailures[9] = new NotPermittedException();

		$this->service()->move($this->treeUser(), [[self::to(2, '/Out/A.JPG') + ['replace' => ['fileId' => 9, 'etag' => 'etag-9', 'permanent' => false]]]]);

		$this->assertSame([
			self::line('replace', 9, 'notPermitted'),
			self::line('move', 2, 'movedBack', $this->folders['/In']),
			self::line('move', 2, 'notPermitted'),
		], $this->recorder()->lines());
	}

	public function testNoLineWhenTheAuditIsOffAndOneOnceItIsOn(): void {
		$this->pair();
		$this->auditLog = 'no';
		$off = $this->service()->move($this->treeUser(), [self::request()[1]]);
		$this->assertSame([], $this->recorder()->lines());

		$this->auditLog = 'yes';
		$this->addFiles([5 => '/In/C.JPG']);
		$this->service()->move($this->treeUser(), [[self::to(5, '/Out/C.JPG')]]);

		$this->assertSame([self::line('move', 5, 'moved', $this->folders['/Out'])], $this->recorder()->lines());
		$this->assertSame('moved', $off[0][0]['result']->value);
	}

	public function testALoggerThatThrowsLeavesTheResultsAsTheyAre(): void {
		$this->pair();
		$this->recorder()->failure = new \RuntimeException('log full');

		$results = self::results($this->service()->move($this->treeUser(), [self::request()[1]]));

		$this->assertSame([[self::moved(4, '/Out/B.JPG')]], $results);
		$this->assertSame('/Out/B.JPG', $this->files[4]);
	}
}
