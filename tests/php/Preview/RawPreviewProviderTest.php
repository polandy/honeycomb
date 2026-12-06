<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Preview;

use OCA\Honeycomb\Preview\EmbeddedJpeg;
use OCA\Honeycomb\Preview\JpegDecoder;
use OCA\Honeycomb\Preview\RawPreviewProvider;
use OCA\Honeycomb\Tests\Service\MemoryStream;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\NotPermittedException;
use OCP\IImage;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class RawPreviewProviderTest extends TestCase {
	private const string JPEG = "\xFF\xD8\xFF\xC0\x00\x0B\x08\x00\x10\x00\x10\x01\xFF\xDA\x00\x04cdscan\xFF\xD9";

	/** @var list<string> */
	private array $decodedCalls = [];

	private function provider(?IImage $decoded, ?string &$decodedBytes = null, ?LoggerInterface $logger = null): RawPreviewProvider {
		$decoder = $this->createStub(JpegDecoder::class);
		$decoder->method('decode')->willReturnCallback(function (string $jpeg) use ($decoded, &$decodedBytes): ?IImage {
			$decodedBytes = $jpeg;
			$this->decodedCalls[] = $jpeg;
			return $decoded;
		});
		return new RawPreviewProvider(new EmbeddedJpeg(), $decoder, $logger ?? $this->createStub(LoggerInterface::class));
	}

	/** A JPEG declaring `$width` x `$height`, padded with `$padding` bytes of scan. */
	private static function sized(int $width, int $height, int $padding = 0): string {
		$frame = pack('Cnn', 8, $height, $width) . "\x01";
		return "\xFF\xD8\xFF\xC0" . pack('n', strlen($frame) + 2) . $frame . "\xFF\xDA\x00\x04cd" . str_repeat('s', $padding) . "\xFF\xD9";
	}

	private function raw(string $content): File {
		$file = $this->createStub(File::class);
		$file->method('getSize')->willReturn(strlen($content));
		$file->method('fopen')->willReturnCallback(static fn () => MemoryStream::of($content));
		return $file;
	}

	private function fileInfo(string $name, string $mime, int $size): FileInfo {
		$file = $this->createStub(FileInfo::class);
		$file->method('getName')->willReturn($name);
		$file->method('getMimetype')->willReturn($mime);
		$file->method('getSize')->willReturn($size);
		return $file;
	}

	// spec: IMAGES-001.6
	public function testClaimsTheRawMimeType(): void {
		$this->assertSame(1, preg_match(RawPreviewProvider::MIME_TYPE_REGEX, 'image/x-dcraw'));
		$this->assertSame(0, preg_match(RawPreviewProvider::MIME_TYPE_REGEX, 'image/jpeg'));
		// spec: IMAGES-001.13
		$this->assertSame(1, preg_match(RawPreviewProvider::MIME_TYPE_REGEX, 'application/octet-stream'));
		$this->assertSame(RawPreviewProvider::MIME_TYPE_REGEX, $this->provider(null)->getMimeType());
	}

	// spec: IMAGES-001.6
	public function testIsAvailableForAFileWithContent(): void {
		$empty = $this->fileInfo('IMG_0001.NEF', 'image/x-dcraw', 0);
		$raw = $this->fileInfo('IMG_0001.NEF', 'image/x-dcraw', 25_000_000);

		$this->assertTrue($this->provider(null)->isAvailable($raw));
		$this->assertFalse($this->provider(null)->isAvailable($empty));
	}

	// spec: IMAGES-001.13
	public function testIsAvailableForARawFileNextcloudDoesNotTypeByName(): void {
		$this->assertTrue($this->provider(null)->isAvailable($this->fileInfo('IMG_0001.CR3', 'application/octet-stream', 25_000_000)));
		$this->assertTrue($this->provider(null)->isAvailable($this->fileInfo('SAM_0001.srw', 'application/octet-stream', 25_000_000)));
		$this->assertFalse($this->provider(null)->isAvailable($this->fileInfo('backup.bin', 'application/octet-stream', 25_000_000)));
	}

	// spec: IMAGES-001.6
	public function testScalesTheEmbeddedJpegDownToTheRequestedBox(): void {
		$image = $this->createMock(IImage::class);
		$image->expects($this->once())->method('scaleDownToFit')->with(2048, 1024)->willReturn(true);

		$thumbnail = $this->provider($image, $decodedBytes)->getThumbnail($this->raw("II*\0" . self::JPEG . "\0\0"), 2048, 1024);

		$this->assertSame($image, $thumbnail);
		$this->assertSame(self::JPEG, $decodedBytes);
	}

	// spec: IMAGES-001.7
	public function testHasNoThumbnailWithoutAnEmbeddedJpeg(): void {
		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($this->raw("II*\0sensor"), 256, 256));
	}

	// spec: IMAGES-001.7
	public function testHasNoThumbnailWhenTheEmbeddedJpegDoesNotDecode(): void {
		$this->assertNull($this->provider(null)->getThumbnail($this->raw(self::JPEG), 256, 256));
	}

	// spec: IMAGES-001.7
	public function testHasNoThumbnailWhenTheRawCannotBeRead(): void {
		$locked = $this->createStub(File::class);
		$locked->method('getSize')->willReturn(1000);
		$locked->method('fopen')->willThrowException(new LockedException('/alice/files/IMG_0001.NEF'));
		$forbidden = $this->createStub(File::class);
		$forbidden->method('getSize')->willReturn(1000);
		$forbidden->method('fopen')->willThrowException(new NotPermittedException());

		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($locked, 256, 256));
		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($forbidden, 256, 256));
	}

	// spec: IMAGES-001.7
	public function testHasNoThumbnailWhenTheFileIsTooLargeToRead(): void {
		$file = $this->createMock(File::class);
		$file->method('getSize')->willReturn(RawPreviewProvider::MAX_FILE_BYTES + 1);
		$file->expects($this->never())->method('fopen');

		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($file, 256, 256));
	}

	// spec: IMAGES-001.7
	public function testHasNoThumbnailWhenTheStreamCannotBeOpened(): void {
		$file = $this->createStub(File::class);
		$file->method('getSize')->willReturn(1000);
		$file->method('fopen')->willReturn(false);

		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($file, 256, 256));
	}

	// spec: IMAGES-001.6
	public function testReadsOnlyTheHeadOfALargeFile(): void {
		$head = "II*\0" . self::JPEG;
		$bigger = str_replace('scan', 'a longer scan', self::JPEG);
		$content = $head . str_repeat("\0", RawPreviewProvider::HEAD_BYTES) . $bigger;
		$thumbnail = $this->createStub(IImage::class);

		$this->assertSame($thumbnail, $this->provider($thumbnail, $decodedBytes)->getThumbnail($this->raw($content), 256, 256));
		$this->assertSame(self::JPEG, $decodedBytes);
	}

	// spec: IMAGES-001.23
	public function testNeverDecodesAnEmbeddedJpegAboveThePixelLimit(): void {
		$huge = self::sized(65535, 65535);
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('debug');
		$file = $this->raw("II*\0" . $huge);

		$this->assertNull($this->provider($this->createStub(IImage::class), logger: $logger)->getThumbnail($file, 256, 256));
		$this->assertSame([], $this->decodedCalls);
	}

	// spec: IMAGES-001.23
	public function testDecodesAJpegAtThePixelLimitAsControl(): void {
		$atLimit = self::sized(12000, 10000);
		$this->assertSame(RawPreviewProvider::MAX_PIXELS, 12000 * 10000);
		$image = $this->createStub(IImage::class);

		$this->assertSame($image, $this->provider($image)->getThumbnail($this->raw("II*\0" . $atLimit), 256, 256));
		$this->assertSame([$atLimit], $this->decodedCalls);
	}

	// spec: IMAGES-001.23
	public function testRefusesAJpegOneAboveThePixelLimit(): void {
		$this->assertNull($this->provider($this->createStub(IImage::class))->getThumbnail($this->raw("II*\0" . self::sized(12001, 10000)), 256, 256));
		$this->assertSame([], $this->decodedCalls);
	}

	// spec: IMAGES-001.23
	public function testRefusesZeroDimensionsAndUnreadableHeaders(): void {
		$image = $this->createStub(IImage::class);
		$zeroWidth = self::sized(0, 4000);
		$zeroHeight = self::sized(6000, 0);
		$truncated = "\xFF\xD8\xFF\xC0\x00\x0B\x08\x0F\xFF\xDA\x00\x04cd\xFF\xD9";

		foreach ([$zeroWidth, $zeroHeight, $truncated] as $jpeg) {
			$this->assertNull($this->provider($image)->getThumbnail($this->raw("II*\0" . $jpeg), 256, 256));
		}
		$this->assertSame([], $this->decodedCalls);
	}

	// spec: IMAGES-001.23
	public function testFallsThroughToTheNextSmallerJpegWhenTheLargestIsTooBig(): void {
		$huge = self::sized(65535, 65535, 500);
		$fine = self::sized(6000, 4000, 100);
		$smaller = self::sized(1000, 800, 10);
		$image = $this->createStub(IImage::class);

		$thumbnail = $this->provider($image)->getThumbnail($this->raw("II*\0" . $smaller . "\0" . $huge . "\0" . $fine), 256, 256);

		$this->assertSame($image, $thumbnail);
		$this->assertSame([$fine], $this->decodedCalls);
	}

	// spec: IMAGES-001.23
	public function testStopsAtTheFirstJpegThatDoesNotDecode(): void {
		$larger = self::sized(6000, 4000, 100);
		$smaller = self::sized(1000, 800, 10);

		$this->assertNull($this->provider(null)->getThumbnail($this->raw("II*\0" . $larger . "\0" . $smaller), 256, 256));
		$this->assertSame([$larger], $this->decodedCalls);
	}
}
