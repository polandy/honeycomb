<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\BackgroundJob\HashLibraryFiles;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\HashPhase;
use OCA\Honeycomb\Service\Hash\HashCursors;

final class DuplicateRunTest extends DuplicateRunTestCase {
	// spec: DUPLICATES-003.1
	public function testCountsEachPhaseOfTheLibrary(): void {
		$this->hashable(1, 'a.jpg', 100);
		$this->hashable(2, 'b.jpg', 100);
		$this->hashable(3, 'c.jpg', 5);
		$this->contentHashes->rows = [1 => new ContentHash(1, 'e1', 100, str_repeat('aa', 32)), 2 => new ContentHash(2, 'old', 100, str_repeat('bb', 32))];

		$this->assertSame([
			'state' => 'idle',
			'done' => 1,
			'total' => 5,
			'failed' => 0,
			'failedPaths' => [],
			'phases' => [
				['phase' => 'content', 'done' => 1, 'total' => 2, 'failed' => 0],
				['phase' => 'rendered', 'done' => 0, 'total' => 3, 'failed' => 0],
				['phase' => 'raw', 'done' => 0, 'total' => 0, 'failed' => 0],
			],
		], $this->duplicateRun()->status($this->alice()));
	}

	// spec: DUPLICATES-003.7
	public function testAFailedFileCountsAsDoneAndFailedWithItsPath(): void {
		$this->hashable(1, 'a.jpg', 100);
		$this->hashable(2, 'b.jpg', 200);
		$this->hashable(3, 'c.jpg', 300);
		$this->hashable(4, 'd.nef', 400);
		$this->failures->rows = [2 => ['visual' => 'e2'], 3 => ['visual' => 'old'], 4 => ['content' => 'e4', 'visual' => 'e4']];

		$this->assertSame([
			'state' => 'idle',
			'done' => 2,
			'total' => 4,
			'failed' => 2,
			'failedPaths' => ['/Photos/2026/b.jpg', '/Photos/2026/d.nef'],
			'phases' => [
				['phase' => 'content', 'done' => 0, 'total' => 0, 'failed' => 0],
				['phase' => 'rendered', 'done' => 1, 'total' => 3, 'failed' => 1],
				['phase' => 'raw', 'done' => 1, 'total' => 1, 'failed' => 1],
			],
		], $this->duplicateRun()->status($this->alice()));
	}

	// spec: DUPLICATES-003.7
	public function testListsAFileFailedInTwoPhasesOnceAndAtMostTwentyPaths(): void {
		foreach (range(1, 30) as $fileId) {
			$this->hashable($fileId, sprintf('p%02d.jpg', $fileId), 100);
			$this->failures->rows[$fileId] = ['content' => "e$fileId", 'visual' => "e$fileId"];
		}

		$status = $this->duplicateRun()->status($this->alice());

		$this->assertSame([60, 60, 60], [$status['done'], $status['total'], $status['failed']]);
		$this->assertSame(array_map(static fn (int $id): string => sprintf('/Photos/2026/p%02d.jpg', $id), range(1, 20)), $status['failedPaths']);
	}

	// spec: DUPLICATES-003.2
	public function testStartQueuesEachRootOnceAndReportsRunning(): void {
		$this->config['library_roots'] = '["/Photos","/Archive"]';
		$this->queue('/Photos');

		$status = $this->duplicateRun()->start($this->alice());

		$this->assertSame('running', $status['state']);
		$this->assertSame([
			[HashLibraryFiles::class, ['userId' => 'alice', 'root' => '/Photos']],
			[HashLibraryFiles::class, ['userId' => 'alice', 'root' => '/Archive']],
		], $this->jobs);
	}

	// spec: DUPLICATES-003.3
	public function testStopRemovesTheJobsAndKeepsThePlace(): void {
		$this->config['library_roots'] = '["/Photos","/Archive"]';
		$this->queue('/Photos');
		$this->queue('/Archive');
		$this->config[HashCursors::key('/Photos')] = HashPhase::Rendered->value . ':7';

		$status = $this->duplicateRun()->stop($this->alice());

		$this->assertSame('idle', $status['state']);
		$this->assertSame([], $this->jobs);
		$this->assertSame('rendered:7', $this->config[HashCursors::key('/Photos')]);
	}

	// spec: DUPLICATES-003.4
	public function testWithoutLibraryRootsNothingIsCountedOrQueued(): void {
		$this->config['library_roots'] = '[]';
		$this->hashable(1, 'a.jpg', 100);

		$status = $this->duplicateRun()->start($this->alice());

		$this->assertSame(['idle', 0, 0], [$status['state'], $status['done'], $status['total']]);
		$this->assertSame([], $status['phases']);
		$this->assertSame([], $this->jobs);
	}

	// spec: DUPLICATES-003.6
	public function testARootThatCannotBeReadCountsNothing(): void {
		$this->config['library_roots'] = '["/Missing","/Photos"]';
		$this->hashable(1, 'a.jpg', 100);

		$status = $this->duplicateRun()->status($this->alice());

		$this->assertSame(['idle', 0, 1], [$status['state'], $status['done'], $status['total']]);
	}
}
