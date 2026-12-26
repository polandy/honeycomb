<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\Service\Trash\OrphanedTrashJob;
use OCA\Honeycomb\Service\Trash\TrashResult;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class OrphanedTrashJobTest extends TestCase {
	private static function job(): OrphanedTrashJob {
		return new OrphanedTrashJob('/P', [['fileId' => 1, 'etag' => 'e1', 'path' => '/P/a.xmp', 'size' => 10], ['fileId' => 2, 'etag' => 'e2', 'path' => '/P/b.xmp', 'size' => 20]]);
	}

	// spec: XMP-009.27
	public function testTheStoredFormReadsBackAsTheSameJob(): void {
		$job = self::job()->answered([['fileId' => 2, 'result' => TrashResult::Locked]])->leased(new WorkerLease('t', 5));

		/** @var mixed $stored */
		$stored = json_decode(json_encode($job->toArray(), JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);
		self::assertIsArray($stored);
		$read = OrphanedTrashJob::fromArray($stored);

		$this->assertSame($job->toArray(), $read->toArray());
		$this->assertSame([['fileId' => 1, 'etag' => 'e1']], $read->pending(5));
	}

	/** @return array<string, array{array<string, mixed>}> */
	public static function broken(): array {
		$stored = self::job()->toArray();
		return [
			'another version' => [['version' => 2] + $stored],
			'no path' => [array_diff_key($stored, ['path' => true])],
			'unknown end' => [['end' => 'later'] + $stored],
			'a sidecar without size' => [['sidecars' => [['fileId' => 1, 'etag' => 'e', 'path' => '/a.xmp']]] + $stored],
			'an unknown result' => [['results' => [1 => 'vanished']] + $stored],
			'a lease without time' => [['lease' => ['token' => 't']] + $stored],
		];
	}

	// spec: XMP-009.27
	#[DataProvider('broken')]
	public function testAnythingElseIsNoStoredJob(array $stored): void {
		$this->expectException(\UnexpectedValueException::class);
		OrphanedTrashJob::fromArray($stored);
	}

	// spec: XMP-009.29
	public function testTheViewCountsWhileItRunsAndReportsOnceItEnded(): void {
		$running = self::job()->answered([['fileId' => 1, 'result' => TrashResult::Trashed]]);
		$ended = $running->answered([['fileId' => 2, 'result' => TrashResult::NotOrphaned]]);

		$this->assertSame(['path' => '/P', 'state' => 'running', 'total' => 2, 'answered' => 1, 'trashed' => 1, 'freed' => 10], $running->view());
		$this->assertSame(['path' => '/P', 'state' => 'done', 'total' => 2, 'answered' => 2, 'trashed' => 1, 'freed' => 10, 'reason' => null,
			'skipped' => [['fileId' => 2, 'etag' => 'e2', 'path' => '/P/b.xmp', 'size' => 20, 'result' => 'notOrphaned']], 'left' => []], $ended->view());
	}
}
