<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Hash\HashCursors;
use OCA\Honeycomb\Service\Hash\LibraryHashing;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeHashFailureStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Constants;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class LibraryHashingTest extends TestCase {
	use FakeFiles;

	private FakeLibraryFiles $files;
	private FakeContentHashStore $contentHashes;
	private FakeVisualHashStore $visualHashes;
	private FakeHashFailureStore $failures;
	private FakeHashSource $source;
	/** @var array<string, string> alice's user config of the app */
	private array $config = [];
	/** @var non-empty-list<int> the times the clock answers, in turn; the last one stays */
	private array $times = [1_000];
	/** @var list<array{string, array<array-key, mixed>}> */
	private array $warnings = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->files->folders = [new LibraryFolder(500, '', 'r', Constants::PERMISSION_ALL), new LibraryFolder(501, '/2026', 'f', Constants::PERMISSION_ALL)];
		$this->contentHashes = new FakeContentHashStore();
		$this->visualHashes = new FakeVisualHashStore();
		$this->failures = new FakeHashFailureStore();
		$this->source = new FakeHashSource();
	}

	private function hashing(): LibraryHashing {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $userId, string $app, string $key, string $default = ''): string => $this->config[$key] ?? $default);
		$config->method('setValueString')->willReturnCallback(function (string $userId, string $app, string $key, string $value): bool {
			$this->config[$key] = $value;
			return true;
		});
		$config->method('deleteUserConfig')->willReturnCallback(function (string $userId, string $app, string $key): void {
			unset($this->config[$key]);
		});
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => count($this->times) > 1 ? array_shift($this->times) : $this->times[0]);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message, array $context = []): void {
			$this->warnings[] = [$message, $context];
		});
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500)]);
		return new LibraryHashing(new LibraryRoot(new UserFolderResolver($root)), $this->files, $this->contentHashes, $this->visualHashes, $this->failures, $this->source, new SettingsService($config), new HashCursors($config), $time, $logger);
	}

	private function hashable(int $fileId, string $name, int $size = 100, int $parent = 501): void {
		$this->files->hashable[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => $name, 'size' => $size, 'etag' => "e$fileId"];
	}

	private function hashOnce(): bool {
		return $this->hashing()->run($this->user(), '/Photos');
	}

	// spec: DUPLICATES-001.2, DUPLICATES-001.5
	public function testHashesTheSizeCollisionsThenTheRenderedPhotosThenTheRawOnlyUnits(): void {
		$this->hashable(4, 'A.nef', 900);
		$this->hashable(2, 'A.jpg', 300);
		$this->hashable(6, 'B.nef', 900, parent: 500);
		$this->hashable(3, 'C.jpg', 200);

		$this->assertFalse($this->hashOnce());

		$this->assertSame(['content 4', 'content 6', 'visual 2', 'visual 3', 'visual 6'], $this->source->calls);
		$this->assertEquals([4 => new ContentHash(4, 'e4', 100, str_repeat('04', 32)), 6 => new ContentHash(6, 'e6', 100, str_repeat('06', 32))], $this->contentHashes->rows);
		$this->assertSame([2, 3, 6], array_keys($this->visualHashes->rows));
		$this->assertSame([], $this->config);
	}

	// spec: DUPLICATES-001.3
	public function testACurrentValueIsNotTakenAgainAndAStaleOneIsReplaced(): void {
		$this->hashable(1, 'a.jpg');
		$this->hashable(2, 'b.jpg');
		$this->hashable(3, 'c.jpg');
		$this->contentHashes->rows = [1 => new ContentHash(1, 'e1', 100, str_repeat('aa', 32)), 2 => new ContentHash(2, 'old', 100, str_repeat('bb', 32))];
		$this->visualHashes->rows = [1 => new VisualHash(1, 'e1', DifferenceHash::METHOD, 'ffffffffffffffff'), 2 => new VisualHash(2, 'old', DifferenceHash::METHOD, 'ffffffffffffffff'), 3 => new VisualHash(3, 'e3', 2, 'ffffffffffffffff')];

		$this->hashOnce();

		$this->assertSame(['content 2', 'content 3', 'visual 2', 'visual 3'], $this->source->calls);
		$this->assertSame(str_repeat('aa', 32), $this->contentHashes->rows[1]->sha256);
		$this->assertSame('e2', $this->contentHashes->rows[2]->etag);
		$this->assertSame('ffffffffffffffff', $this->visualHashes->rows[1]->hash);
		$this->assertSame([DifferenceHash::METHOD, '0000000000000003'], [$this->visualHashes->rows[3]->method, $this->visualHashes->rows[3]->hash]);
	}

	// spec: DUPLICATES-001.6
	public function testARunTakesAtMostASliceAndTheNextGoesOnAfterItsLastFile(): void {
		foreach (range(1, LibraryHashing::SLICE + 50) as $fileId) {
			$this->hashable($fileId, "p$fileId.jpg", $fileId);
		}

		$this->assertTrue($this->hashOnce());
		$this->assertCount(LibraryHashing::SLICE, $this->source->calls);
		$this->assertSame('visual ' . LibraryHashing::SLICE, $this->source->calls[LibraryHashing::SLICE - 1]);

		$this->source->calls = [];
		$this->assertFalse($this->hashOnce());
		$this->assertSame(array_map(static fn (int $id): string => "visual $id", range(LibraryHashing::SLICE + 1, LibraryHashing::SLICE + 50)), $this->source->calls());
	}

	// spec: DUPLICATES-001.6
	public function testARunThatEndsAPhaseOnItsLastFileGoesOnWithTheNextPhase(): void {
		foreach (range(1, LibraryHashing::SLICE) as $fileId) {
			$this->hashable($fileId, "p$fileId.jpg", $fileId);
		}
		$this->hashable(LibraryHashing::SLICE + 1, 'raw.nef', 7_777);

		$this->assertTrue($this->hashOnce());
		$this->assertNotContains('visual ' . (LibraryHashing::SLICE + 1), $this->source->calls);

		$this->source->calls = [];
		$this->assertFalse($this->hashOnce());
		$this->assertSame(['visual ' . (LibraryHashing::SLICE + 1)], $this->source->calls());
	}

	// spec: DUPLICATES-001.6
	public function testARunStartsNoFileOnceItsTimeBudgetIsSpent(): void {
		foreach (range(1, 5) as $fileId) {
			$this->hashable($fileId, "p$fileId.jpg", $fileId);
		}
		$this->times = [1_000, 1_000, 1_010, 1_000 + LibraryHashing::BUDGET_SECONDS - 1, 1_000 + LibraryHashing::BUDGET_SECONDS];

		$this->assertTrue($this->hashOnce());
		$this->assertSame(['visual 1', 'visual 2', 'visual 3'], $this->source->calls);

		$this->source->calls = [];
		$this->times = [2_000];
		$this->assertFalse($this->hashOnce());
		$this->assertSame(['visual 4', 'visual 5'], $this->source->calls());
	}

	// spec: DUPLICATES-001.7
	public function testAFileThatFailsIsSkippedWithAWarningAndTheRunGoesOn(): void {
		$this->hashable(1, 'a.jpg', 100);
		$this->hashable(2, 'b.jpg', 100);
		$this->source->failing = [1];

		$this->assertFalse($this->hashOnce());

		$this->assertSame(['content 1', 'content 2', 'visual 1', 'visual 2'], $this->source->calls);
		$this->assertSame([2], array_keys($this->contentHashes->rows));
		$this->assertSame([2], array_keys($this->visualHashes->rows));
		$this->assertSame(['Could not hash a library file', 'Could not hash a library file'], array_column($this->warnings, 0));
		$this->assertSame([1, 'content'], [$this->warnings[0][1]['fileId'], $this->warnings[0][1]['phase']]);
	}

	// spec: DUPLICATES-001.7, DUPLICATES-001.10
	public function testRecordsAFailureWithItsEtagAndKindAndDoesNotReadTheFileAgain(): void {
		$this->hashable(1, 'a.jpg', 100);
		$this->hashable(2, 'b.jpg', 100);
		$this->source->failing = [1];

		$this->hashOnce();
		$this->assertSame([1 => ['content' => 'e1', 'visual' => 'e1']], $this->failures->rows);

		$this->source->calls = [];
		$this->contentHashes->rows = [];
		$this->assertFalse($this->hashOnce());
		$this->assertSame(['content 2'], $this->source->calls());
	}

	// spec: DUPLICATES-001.10
	public function testAFileWhoseEtagChangedSinceItsFailureIsTriedAgain(): void {
		$this->hashable(1, 'a.jpg');
		$this->failures->rows = [1 => ['visual' => 'old']];

		$this->hashOnce();

		$this->assertSame(['visual 1'], $this->source->calls);
		$this->assertSame([1], array_keys($this->visualHashes->rows));
	}

	// spec: DUPLICATES-001.10
	public function testAContentFailureDoesNotKeepTheFileFromTheVisualPhase(): void {
		$this->hashable(1, 'a.jpg', 100);
		$this->hashable(2, 'b.jpg', 100);
		$this->failures->rows = [1 => ['content' => 'e1']];

		$this->hashOnce();

		$this->assertSame(['content 2', 'visual 1', 'visual 2'], $this->source->calls);
	}

	// spec: DUPLICATES-001.10
	public function testAFailedRawOnlyUnitIsNotReadAgainInTheRawPhase(): void {
		$this->hashable(5, 'B.nef', 900);
		$this->failures->rows = [5 => ['visual' => 'e5']];

		$this->assertFalse($this->hashOnce());

		$this->assertSame([], $this->source->calls);
	}

	public function testAnEmptyLibraryHashesNothing(): void {
		$this->assertFalse($this->hashOnce());
		$this->assertSame([], $this->source->calls);
	}

	public function testAMalformedCursorStartsFromTheBeginning(): void {
		$this->hashable(1, 'a.jpg');
		$this->config = [HashCursors::key('/Photos') => 'nonsense'];

		$this->assertFalse($this->hashOnce());

		$this->assertSame(['visual 1'], $this->source->calls);
		$this->assertSame([], $this->config);
	}
}
