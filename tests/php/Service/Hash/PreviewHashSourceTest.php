<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Preview\PixelGrid;
use OCA\Honeycomb\Preview\PreviewPixels;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\HashFailedException;
use OCA\Honeycomb\Service\Hash\PreviewHashSource;
use OCA\Honeycomb\Service\Image\ImageService;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\FakePreviewLock;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCA\Honeycomb\Tests\Service\SharedStorages;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\IPreview;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class PreviewHashSourceTest extends TestCase {
	use SharedStorages;

	private const string VECTORS = __DIR__ . '/../../../fixtures/visual-hash/dhash-vectors.json';

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	/** @param \Closure(): mixed|null $open what `fopen` answers or throws */
	private function photo(int $id, ?\Closure $open = null): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn("IMG_$id.jpg");
		$file->method('getMimetype')->willReturn('image/jpeg');
		$file->method('isReadable')->willReturn(true);
		$file->method('getStorage')->willReturn($this->ownStorage());
		$file->method('getEtag')->willReturn("etag-$id");
		$file->method('getSize')->willReturn(3);
		$file->method('fopen')->willReturnCallback($open ?? static fn (): mixed => MemoryStream::of('abc'));
		return $file;
	}

	/** @param array<int, Node> $nodes alice's nodes by file id */
	private function source(array $nodes, ?IPreview $preview = null, ?PreviewPixels $pixels = null): PreviewHashSource {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturnCallback(static fn (int $id): ?Node => $nodes[$id] ?? null);
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		$images = new ImageService(new UserPhotos(new UserFolderResolver($root)), $preview ?? $this->createStub(IPreview::class), $this->createStub(LoggerInterface::class), new FakePreviewLock(), $this->createStub(ITimeFactory::class));
		return new PreviewHashSource($images, $pixels ?? $this->createStub(PreviewPixels::class));
	}

	/** Decodes `bytes` to `$grid` and anything else to nothing. */
	private static function pixels(string $bytes, PixelGrid $grid): PreviewPixels {
		return new class($bytes, $grid) implements PreviewPixels {
			public function __construct(
				private string $bytes,
				private PixelGrid $grid,
			) {
			}

			#[\Override]
			public function read(string $bytes): ?PixelGrid {
				return $bytes === $this->bytes ? $this->grid : null;
			}
		};
	}

	private function rendered(string $content): ISimpleFile {
		$preview = $this->createStub(ISimpleFile::class);
		$preview->method('getContent')->willReturn($content);
		return $preview;
	}

	// spec: DUPLICATES-001.2
	public function testTheContentHashIsTheSha256OfTheBytesWithTheFilesEtagAndSize(): void {
		$hash = $this->source([7 => $this->photo(7)])->content($this->user(), 7);

		$this->assertEquals(new ContentHash(7, 'etag-7', 3, hash('sha256', 'abc')), $hash);
	}

	// spec: DUPLICATES-001.7
	public function testAFileThatCannotBeOpenedHasNoContentHash(): void {
		$denied = $this->photo(7, static function (): void {
			throw new NotPermittedException('locked');
		});
		$closed = $this->photo(8, static fn (): bool => false);
		$source = $this->source([7 => $denied, 8 => $closed]);

		foreach ([7 => 'Could not read file 7', 8 => 'Could not read file 8', 9 => 'No photo file 9'] as $fileId => $message) {
			try {
				$source->content($this->user(), $fileId);
				$this->fail("file $fileId got a content hash");
			} catch (HashFailedException $e) {
				$this->assertStringStartsWith($message, $e->getMessage());
			}
		}
	}

	// spec: DUPLICATES-001.4
	public function testTheVisualHashIsTheDifferenceHashOfThe256PixelPreview(): void {
		/** @var array{cases: list<array{hash: string, rgb: list<int>}>} $vectors */
		$vectors = json_decode(Fixture::read(self::VECTORS), true, 512, JSON_THROW_ON_ERROR);
		$case = $vectors['cases'][0];
		$photo = $this->photo(7);
		$preview = $this->createMock(IPreview::class);
		$preview->expects($this->once())->method('getPreview')->with($photo, 256, 256, false, IPreview::MODE_FILL)->willReturn($this->rendered('jpeg bytes'));
		$pixels = self::pixels('jpeg bytes', new PixelGrid(DifferenceHash::COLUMNS, DifferenceHash::ROWS, $case['rgb']));

		$hash = $this->source([7 => $photo], $preview, $pixels)->visual($this->user(), 7);

		$this->assertEquals(new VisualHash(7, 'etag-7', DifferenceHash::METHOD, $case['hash']), $hash);
	}

	// spec: DUPLICATES-001.7
	public function testAPreviewThatCannotBeRenderedOrDecodedGivesNoVisualHash(): void {
		$preview = $this->createStub(IPreview::class);
		$preview->method('getPreview')->willReturnCallback(fn (File $file): ISimpleFile => $file->getId() === 7 ? $this->rendered('broken') : throw new NotFoundException('no provider'));
		$source = $this->source([7 => $this->photo(7), 8 => $this->photo(8)], $preview, self::pixels('jpeg bytes', new PixelGrid(1, 1, [0])));

		foreach ([7 => 'The preview of file 7 does not decode', 8 => 'No preview of file 8', 9 => 'No photo file 9'] as $fileId => $message) {
			try {
				$source->visual($this->user(), $fileId);
				$this->fail("file $fileId got a visual hash");
			} catch (HashFailedException $e) {
				$this->assertStringStartsWith($message, $e->getMessage());
			}
		}
	}
}
