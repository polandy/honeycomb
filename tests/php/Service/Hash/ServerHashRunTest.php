<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashFailedException;
use OCA\Honeycomb\Service\Hash\HashRunStates;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;
use PHPUnit\Framework\MockObject\Stub;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ServerHashRunTest extends TestCase {
	use FakeFiles;
	use FakeUserConfigValues;

	/** Seconds each photo takes to load and hash. */
	private const int SECONDS_PER_PHOTO = 10;

	private FakeVisualHashStore $store;
	private FakeHashFailureStore $failures;
	private FakeLockingProvider $locks;
	private HashRunStates $states;
	private int $now = 1_000;
	/** @var list<int> the file ids hashed, in order */
	private array $loaded = [];
	/** @var array<int, \Throwable> what hashing a file throws, by file id */
	private array $failing = [];
	/** @var list<string> the folders listed, as `FakeFiles::treeOf` records them */
	private array $listed = [];
	/** @var list<array{string, array<array-key, mixed>}> the warnings logged */
	private array $warnings = [];

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeVisualHashStore();
		$this->failures = new FakeHashFailureStore();
		$this->locks = new FakeLockingProvider();
		$this->states = new HashRunStates($this->userConfig());
	}

	/** The visual hash of file `$id`, different per file. */
	private static function hashOf(int $id): string {
		return sprintf('%016x', $id * 0x0101);
	}

	/** @param array<string, \OCP\Files\Node|\Throwable> $nodes */
	private function hashRun(array $nodes, int $pageSize = ServerHashRun::PAGE_SIZE, int $budget = ServerHashRun::BUDGET_SECONDS, string $userId = 'alice'): ?HashRunState {
		$source = new class($this->load(...)) implements HashSource {
			/** @param \Closure(int): string $load */
			public function __construct(
				private \Closure $load,
			) {
			}

			#[\Override]
			public function content(IUser $user, int $fileId): ContentHash {
				throw new \LogicException('The server hash run takes no content hash');
			}

			#[\Override]
			public function visual(IUser $user, int $fileId): VisualHash {
				return new VisualHash($fileId, "etag-$fileId", DifferenceHash::METHOD, ($this->load)($fileId));
			}
		};
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message, array $context = []): void {
			$this->warnings[] = [$message, $context];
		});
		$service = new ServerHashRun(new UserFolderResolver($this->rootWith($nodes, $userId)), $this->store, $this->failures, $source, $this->states, $this->locks, $time, $logger, $pageSize);
		return $service->run($this->user($userId), '/Photos', $budget);
	}

	/** Hashes `$fileId` for the fake source, advancing the clock. */
	private function load(int $fileId): string {
		$this->loaded[] = $fileId;
		$this->now += self::SECONDS_PER_PHOTO;
		if (isset($this->failing[$fileId])) {
			throw $this->failing[$fileId];
		}
		return self::hashOf($fileId);
	}

	private function photos(int $count): Folder&Stub {
		$tree = $this->treeOf(array_map(fn (int $id): File => $this->file($id, sprintf('/Photos/IMG_%04d.JPG', $id)), range(1, $count)));
		$this->assertInstanceOf(Stub::class, $tree);
		return $tree;
	}

	// spec: SERIES-011.2
	public function testHashesOnlyThePhotosWithoutACurrentHashAndEndsDone(): void {
		$this->store->rows[2] = new VisualHash(2, 'etag-2', 1, '00ff00ff00ff00ff');
		$this->store->rows[3] = new VisualHash(3, 'etag-old', 1, '00ff00ff00ff00ff');

		$state = $this->hashRun(['/Photos' => $this->photos(4)]);

		$this->assertSame([1, 3, 4], $this->loaded);
		$this->assertEquals(new VisualHash(1, 'etag-1', 1, self::hashOf(1), 'alice'), $this->store->rows[1]);
		$this->assertEquals(new VisualHash(3, 'etag-3', 1, self::hashOf(3), 'alice'), $this->store->rows[3]);
		$this->assertSame('00ff00ff00ff00ff', $this->store->rows[2]->hash);
		$this->assertNotNull($state);
		$this->assertSame(HashRunStatus::Done, $state->status);
		$this->assertSame([3, 3, 0, true], [$state->found, $state->hashed, $state->failed, $state->listed]);
		$this->assertEquals($state, $this->states->get('alice', '/Photos'));
		$this->assertSame([ServerHashRun::lockKey('alice')], $this->locks->released);
	}

	// spec: SERIES-011.3
	public function testStopsAfterItsBudgetAndTheNextRunGoesOnAfterTheLastSavedPage(): void {
		$tree = ['/Photos' => $this->photos(5)];

		$first = $this->hashRun($tree, pageSize: 2, budget: 30);

		$this->assertSame([1, 2, 3, 4], $this->loaded);
		$this->assertNotNull($first);
		$this->assertSame(HashRunStatus::Running, $first->status);
		$this->assertSame([4, 4, false], [$first->found, $first->hashed, $first->listed]);
		$this->assertSame('IMG_0004.JPG', $first->cursor);

		$this->loaded = [];
		$second = $this->hashRun($tree, pageSize: 2, budget: 30);

		$this->assertSame([5], $this->loaded);
		$this->assertNotNull($second);
		$this->assertSame(HashRunStatus::Done, $second->status);
		$this->assertSame([5, 5, true], [$second->found, $second->hashed, $second->listed]);
		$this->assertCount(5, $this->store->rows);
	}

	// spec: SERIES-011.3
	public function testARunThatBrokeOffGoesOnFromItsLastSavedPage(): void {
		$tree = ['/Photos' => $this->photos(5)];
		$this->failing[3] = new \Error('The worker ran out of memory');

		try {
			$this->hashRun($tree, pageSize: 2);
			$this->fail('The run should break off');
		} catch (\Error $e) {
			$this->assertSame('The worker ran out of memory', $e->getMessage());
		}
		$broken = $this->states->get('alice', '/Photos');
		$this->assertNotNull($broken);
		$this->assertSame([HashRunStatus::Failed, 'error', 'IMG_0002.JPG', 2], [$broken->status, $broken->reason, $broken->cursor, $broken->hashed]);
		$this->assertSame([ServerHashRun::lockKey('alice')], $this->locks->released);

		unset($this->failing[3]);
		$this->loaded = [];
		$state = $this->hashRun($tree, pageSize: 2);

		$this->assertSame([3, 4, 5], $this->loaded);
		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Done, null, 5, 5], [$state->status, $state->reason, $state->found, $state->hashed]);
	}

	// spec: SERIES-011.4
	public function testAFailedPhotoIsLoggedCountedAndTheRunGoesOn(): void {
		$this->failing[2] = new HashFailedException('No preview of file 2');

		$state = $this->hashRun(['/Photos' => $this->photos(3)]);

		$this->assertSame([1, 2, 3], $this->loaded);
		$this->assertSame([1, 3], array_keys($this->store->rows));
		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Done, 3, 2, 1], [$state->status, $state->found, $state->hashed, $state->failed]);
		$this->assertSame(['/Photos/IMG_0002.JPG'], $state->failedPaths);
		$this->assertSame('A photo could not be hashed on the server', $this->warnings[0][0]);
		$this->assertSame(2, $this->warnings[0][1]['fileId']);
		$this->assertSame([2 => ['visual' => 'etag-2']], $this->failures->rows);
	}

	// spec: SERIES-011.4
	public function testAnotherErrorCountsThePhotoAsFailedButRecordsNothing(): void {
		$this->failing[2] = new ImageNotFoundException('The preview store is gone');

		$state = $this->hashRun(['/Photos' => $this->photos(3)]);

		$this->assertNotNull($state);
		$this->assertSame([3, 2, 1, ['/Photos/IMG_0002.JPG']], [$state->found, $state->hashed, $state->failed, $state->failedPaths]);
		$this->assertSame([], $this->failures->rows);
	}

	// spec: SERIES-011.18
	public function testANewPassDoesNotLoadAPhotoThatFailedAtItsCurrentEtagButCountsIt(): void {
		$this->failures->rows = [1 => ['visual' => 'etag-1'], 2 => ['visual' => 'etag-old', 'content' => 'etag-2'], 3 => ['content' => 'etag-3']];

		$state = $this->hashRun(['/Photos' => $this->photos(3)]);

		$this->assertSame([2, 3], $this->loaded);
		$this->assertSame([2, 3], array_keys($this->store->rows));
		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Done, 3, 2, 1, ['/Photos/IMG_0001.JPG']], [$state->status, $state->found, $state->hashed, $state->failed, $state->failedPaths]);
		$this->assertSame([], $this->warnings);
	}

	// spec: SERIES-011.4
	public function testKeepsTheFirstTwentyFailedPaths(): void {
		foreach (range(1, 25) as $id) {
			$this->failing[$id] = new ImageNotFoundException("No preview of file $id");
		}

		$state = $this->hashRun(['/Photos' => $this->photos(25)]);

		$this->assertNotNull($state);
		$this->assertSame(25, $state->failed);
		$this->assertCount(ServerHashRun::FAILED_PATHS, $state->failedPaths);
		$this->assertSame('/Photos/IMG_0020.JPG', $state->failedPaths[19]);
	}

	// spec: SERIES-011.5
	public function testDoesNothingWhileAnotherRunOfTheUserHoldsTheLock(): void {
		$this->locks->held[ServerHashRun::lockKey('alice')] = 2;

		$state = $this->hashRun(['/Photos' => $this->photos(3)]);

		$this->assertNull($state);
		$this->assertSame([], $this->loaded);
		$this->assertSame([], $this->store->rows);
		$this->assertNull($this->states->get('alice', '/Photos'));
		$this->assertSame([], $this->locks->released);
	}

	// spec: SERIES-011.5
	public function testTheLongestUserIdTakesARunLockThatCoreCanKeep(): void {
		$userId = str_repeat('a', 64);

		$state = $this->hashRun(['/Photos' => $this->photos(1)], userId: $userId);

		$this->assertSame(HashRunStatus::Done, $state?->status);
		$this->assertSame([ServerHashRun::lockKey($userId)], $this->locks->released);
		$this->assertNotSame(ServerHashRun::lockKey($userId), ServerHashRun::lockKey(str_repeat('a', 63) . 'b'));
	}

	// spec: SERIES-011.6
	public function testDoesNotWalkADoneFolderWhoseEtagIsUnchanged(): void {
		$tree = $this->photos(2);
		$tree->method('getEtag')->willReturn('root-1');
		$done = new HashRunState('/Photos', HashRunStatus::Done, found: 2, hashed: 2, listed: true, startEtag: 'root-1', updatedAt: 500);
		$this->states->put('alice', $done);

		$state = $this->hashRun(['/Photos' => $tree]);

		$this->assertEquals($done, $state);
		$this->assertSame([], $this->listed);
		$this->assertSame([], $this->loaded);
	}

	// spec: SERIES-011.6
	public function testStartsANewPassWhenTheFolderChanged(): void {
		$tree = $this->photos(2);
		$tree->method('getEtag')->willReturn('root-2');
		$this->store->rows[1] = new VisualHash(1, 'etag-1', 1, '00ff00ff00ff00ff');
		$this->states->put('alice', new HashRunState('/Photos', HashRunStatus::Done, found: 7, hashed: 6, failed: 1, listed: true, failedPaths: ['/Photos/x.JPG'], startEtag: 'root-1', updatedAt: 500));

		$state = $this->hashRun(['/Photos' => $tree]);

		$this->assertSame([2], $this->loaded);
		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Done, 1, 1, 0, [], 'root-2'], [$state->status, $state->found, $state->hashed, $state->failed, $state->failedPaths, $state->startEtag]);
	}

	// spec: SERIES-011.6
	public function testAPendingFolderStartsANewPassEvenWhenUnchanged(): void {
		$tree = $this->photos(1);
		$tree->method('getEtag')->willReturn('root-1');
		$this->states->put('alice', new HashRunState('/Photos', HashRunStatus::Pending, startEtag: 'root-1'));

		$state = $this->hashRun(['/Photos' => $tree]);

		$this->assertSame([1], $this->loaded);
		$this->assertNotNull($state);
		$this->assertSame(HashRunStatus::Done, $state->status);
	}

	// spec: SERIES-011.7
	public function testAMissingFolderFailsWithItsReason(): void {
		$state = $this->hashRun([]);

		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Failed, 'folder-not-found'], [$state->status, $state->reason]);
		$this->assertEquals($state, $this->states->get('alice', '/Photos'));
		$this->assertSame([ServerHashRun::lockKey('alice')], $this->locks->released);
	}

	// spec: SERIES-011.7
	public function testAnUnreadableFolderFailsWithItsReason(): void {
		$tree = $this->treeOf([$this->file(1, '/Photos/a.JPG')], unreadable: ['/Photos']);

		$state = $this->hashRun(['/Photos' => $tree]);

		$this->assertNotNull($state);
		$this->assertSame([HashRunStatus::Failed, 'folder-not-readable'], [$state->status, $state->reason]);
		$this->assertSame([], $this->loaded);
	}

	// spec: SERIES-011.16
	public function testNeverWritesMovesOrDeletesAPhotoFile(): void {
		$files = [];
		foreach ([1 => '/Photos/a.JPG', 2 => '/Photos/a.CR2', 3 => '/Photos/a.CR2.xmp'] as $id => $path) {
			$file = $this->createMock(File::class);
			$file->method('getId')->willReturn($id);
			$file->method('getPath')->willReturn('/alice/files' . $path);
			$file->method('getName')->willReturn(basename($path));
			$file->method('getEtag')->willReturn("etag-$id");
			$file->method('getMimetype')->willReturn(str_ends_with($path, '.JPG') ? 'image/jpeg' : (str_ends_with($path, '.CR2') ? 'image/x-dcraw' : 'application/octet-stream'));
			foreach (['putContent', 'delete', 'move', 'copy', 'touch', 'fopen', 'lock'] as $write) {
				$file->expects($this->never())->method($write);
			}
			$files[] = $file;
		}

		$state = $this->hashRun(['/Photos' => $this->treeOf($files)]);

		$this->assertSame([2, 1], $this->loaded);
		$this->assertNotNull($state);
		$this->assertSame(2, $state->hashed);
	}
}
