<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\DbTests\DbTestCase;
use OCA\Honeycomb\SelectionFolders\QueuedPhoto;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\TagQueueMapper;

/** The photos of a tag run against a real database (SELFOLDERS-004.17). */
final class TagQueueMapperTest extends DbTestCase {
	/** @param list<QueuedPhoto> $photos */
	private static function fileIds(array $photos): array {
		return array_map(static fn (QueuedPhoto $photo): int => $photo->fileId, $photos);
	}

	/** @return list<QueuedPhoto> */
	private static function photos(int ...$fileIds): array {
		return array_map(static fn (int $fileId): QueuedPhoto => new QueuedPhoto(100, $fileId, ['Selektion/Müller', "Selektion/$fileId"]), array_values($fileIds));
	}

	// spec: SELFOLDERS-004.17
	public function testKeepsThePhotosInOrderAndHowEachEndedPerUserAndRun(): void {
		$queue = new TagQueueMapper($this->db);
		$queue->fill('anna', 'run1', true, self::photos(3, 1, 2));
		$queue->fill('bert', 'run1', false, self::photos(9));

		$waiting = $queue->next('anna', 'run1', 2);
		$this->assertSame([[3, 1], ['Selektion/Müller', 'Selektion/3'], 100], [self::fileIds($waiting), $waiting[0]->tags, $waiting[0]->folderId]);
		$queue->settle('anna', $waiting[0]->id);
		$queue->settle('anna', $waiting[1]->id, TagFailure::ReadOnly, '/Fotos/Müller.jpg');
		$queue->settle('bert', $waiting[0]->id, TagFailure::Missing);

		$this->assertSame([2], self::fileIds($queue->next('anna', 'run1', 10)));
		$this->assertSame(['removing' => true, 'total' => 3, 'done' => 1, 'failed' => 1, 'left' => 0], $queue->tally('anna', 'run1'));
		$this->assertSame([['fileId' => 1, 'path' => '/Fotos/Müller.jpg', 'reason' => 'read-only']], $queue->failed('anna', 'run1'));
		$this->assertSame(['removing' => false, 'total' => 1, 'done' => 0, 'failed' => 0, 'left' => 0], $queue->tally('bert', 'run1'));
		$this->assertSame([null, [], []], [$queue->tally('anna', 'run2'), $queue->next('anna', 'run2', 10), $queue->failed('anna', 'run2')]);
	}

	// spec: SELFOLDERS-004.17
	public function testANewRunTakesThePlaceOfTheOldOne(): void {
		$queue = new TagQueueMapper($this->db);
		$queue->fill('anna', 'run1', false, self::photos(1));
		$queue->fill('anna', 'run2', false, self::photos(...range(1, 1_201)));

		$this->assertNull($queue->tally('anna', 'run1'));
		$this->assertSame(1_201, $queue->tally('anna', 'run2')['total'] ?? null);
	}

	// spec: SELFOLDERS-004.9
	public function testARetryLetsFailedPhotosWaitAgainButNoneThatIsGoneAndHoldsBackTheUnreached(): void {
		$queue = new TagQueueMapper($this->db);
		$queue->fill('anna', 'run1', false, self::photos(1, 2, 3));
		$photos = $queue->next('anna', 'run1', 2);
		$this->assertCount(2, $photos);
		$queue->settle('anna', $photos[0]->id, TagFailure::Missing, '');
		$this->assertFalse($queue->retry('anna', 'run1'));
		$this->assertSame([2, 3], self::fileIds($queue->next('anna', 'run1', 10)), 'nothing to retry changes nothing');

		$queue->settle('anna', $photos[1]->id, TagFailure::Changed, '/b.jpg');
		$this->assertTrue($queue->retry('anna', 'run1'));

		$this->assertSame([2], self::fileIds($queue->next('anna', 'run1', 10)));
		$this->assertSame([2, 3], self::fileIds($queue->unended('anna', 'run1', 10)));
		$this->assertSame(['removing' => false, 'total' => 3, 'done' => 0, 'failed' => 1, 'left' => 1], $queue->tally('anna', 'run1'));
	}
}
