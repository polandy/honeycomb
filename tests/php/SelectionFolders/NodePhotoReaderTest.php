<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\NodePhotoReader;
use OCA\Honeycomb\SelectionFolders\PixelHash;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\Hash\FakeHashSource;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** What is read of one file, and what stays when a part of it fails (SELFOLDERS-002.30, 002.32). */
final class NodePhotoReaderTest extends TestCase {
	private const int PHOTO = 7;

	private FakeHashSource $hashes;
	private FakeContentHashStore $stored;
	/** How often the file was opened. */
	private int $opened = 0;
	private bool $opens = true;
	private int $size = 100;
	/** How often the whole file was loaded. */
	private int $loaded = 0;
	/** @var list<array{string, array<array-key, mixed>}> */
	private array $logged = [];

	#[\Override]
	protected function setUp(): void {
		$this->hashes = new FakeHashSource();
		$this->stored = new FakeContentHashStore();
	}

	private function read(FileRow $row, bool $hash): FileRow {
		return $this->reader()->read($this->user(), $row, $hash);
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		return $user;
	}

	private function reader(): NodePhotoReader {
		$file = $this->createStub(File::class);
		$file->method('getSize')->willReturnCallback(fn (): int => $this->size);
		$file->method('getContent')->willReturnCallback(function (): string {
			$this->loaded++;
			return 'no photo';
		});
		$file->method('getId')->willReturn(self::PHOTO);
		$file->method('getName')->willReturn('IMG_7.jpg');
		$file->method('getMimetype')->willReturn('image/jpeg');
		$file->method('isReadable')->willReturn(true);
		$file->method('fopen')->willReturnCallback(function (): mixed {
			$this->opened++;
			return $this->opens ? MemoryStream::of(Fixture::read(__DIR__ . '/../../fixtures/selection-folders/camera.jpg')) : false;
		});
		$home = $this->createStub(Folder::class);
		$home->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $id === self::PHOTO ? $file : null);
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($home);
		$folders = new UserFolderResolver($root);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string|\Stringable $message, array $context): void {
			$this->logged[] = [(string)$message, $context];
		});
		return new NodePhotoReader($folders, new UserPhotos($folders), $this->hashes, $this->stored, $logger);
	}

	private static function listed(): FileRow {
		return FileRow::listed(self::PHOTO, FileRow::LIBRARY, self::PHOTO, null, '/IMG_7.jpg', 100, 'e7', FileRow::RENDERED);
	}

	private static function key(): ExifKey {
		return new ExifKey('2009:05:01 10:00:00', '12', 'Maker', 'Body One');
	}

	// spec: SELFOLDERS-002.30
	public function testAPhotoAlreadyReadGetsOnlyItsHash(): void {
		$read = self::listed()->withRead(new DocumentIds(['did:7']), self::key(), null);

		$this->assertEquals($read->withRead(new DocumentIds(['did:7']), self::key(), str_repeat('07', 32)), $this->read($read, true));
		$this->assertSame([0, ['content 7']], [$this->opened, $this->hashes->calls]);
		$this->assertArrayHasKey(self::PHOTO, $this->stored->rows);
	}

	// spec: SELFOLDERS-002.30
	public function testTheStoredHashOfTheSameEtagIsTaken(): void {
		$this->stored->rows[self::PHOTO] = new ContentHash(self::PHOTO, 'e7', 100, 'stored');

		$this->assertSame('stored', $this->read(self::listed(), true)->contentHash);
		$this->assertSame([], $this->hashes->calls);
	}

	// spec: SELFOLDERS-002.32
	public function testALateHashThatFailsKeepsWhatWasReadAndNotesTheFailure(): void {
		$this->hashes->failing = [self::PHOTO];
		$read = self::listed()->withRead(new DocumentIds(['did:7']), self::key(), null);

		$this->assertEquals($read->withRead(new DocumentIds(['did:7']), self::key(), null, true), $this->read($read, true));
	}

	// spec: SELFOLDERS-002.18
	public function testAFirstReadWhoseHashFailsKeepsTheKey(): void {
		$this->hashes->failing = [self::PHOTO];

		$this->assertEquals(self::listed()->withRead(new DocumentIds(), self::key(), null, true), $this->read(self::listed(), true));
	}

	// spec: SELFOLDERS-002.18
	public function testAFileThatDoesNotOpenIsUnreadableWithoutValues(): void {
		$this->opens = false;

		$this->assertEquals(self::listed()->withRead(new DocumentIds(), null, null, true), $this->read(self::listed(), true));
		$this->assertSame([], $this->hashes->calls);
	}

	// spec: SELFOLDERS-002.46
	public function testAPhotoWhoseDecodingEndedTheProcessIsNamedAndNotTriedAgain(): void {
		$tried = self::listed()->withPixelTry();

		$this->assertEquals(self::listed()->withPixelHash(null), $this->reader()->withPixelHash($this->user(), $tried));
		$this->assertSame(0, $this->loaded);
		$this->assertSame([['The process ended while a photo of the selection-folders scan was decoded; it is skipped and its pair stays.', ['fileId' => self::PHOTO, 'path' => '/IMG_7.jpg']]], $this->logged);
	}

	// spec: SELFOLDERS-002.46
	public function testAFileAboveTheMemoryBudgetIsNotEvenLoaded(): void {
		$this->size = PixelHash::MAX_BYTES + 1;
		$this->assertEquals(self::listed()->withPixelHash(null), $this->reader()->withPixelHash($this->user(), self::listed()));
		$this->assertSame(0, $this->loaded);

		$this->size = 100;
		$this->assertEquals(self::listed()->withPixelHash(null), $this->reader()->withPixelHash($this->user(), self::listed()));
		$this->assertSame(1, $this->loaded);
	}
}
