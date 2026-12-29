<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\ExifReader;
use OCA\Honeycomb\SelectionFolders\MemoryRoom;
use OCA\Honeycomb\SelectionFolders\PixelHash;
use OCA\Honeycomb\Tests\Fixture;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** GD runs in the Nextcloud image only, as GdPreviewPixelsTest. The hash of the decoded pixels that tells a re-encoded copy from an edited one (SELFOLDERS-002.5, 002.6, ADR 0106). */
final class PixelHashTest extends TestCase {
	private static function fixture(string $name): string {
		return Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
	}

	// spec: SELFOLDERS-002.5
	public function testEqualPixelsOfOtherBytesHashAlike(): void {
		$original = self::fixture('lightroom-original.jpg');
		$resaved = self::fixture('resaved.jpg');
		$this->assertNotSame(hash('sha256', $original), hash('sha256', $resaved));

		$hash = (new PixelHash())->of($original);
		$this->assertMatchesRegularExpression('/^3:[A-Za-z0-9+\/]{43}=$/', (string)$hash);
		$this->assertSame($hash, (new PixelHash())->of($resaved));
	}

	// spec: SELFOLDERS-002.5
	public function testOneOtherPixelHashesOtherwise(): void {
		$this->assertNotSame((new PixelHash())->of(self::fixture('camera.jpg')), (new PixelHash())->of(self::fixture('edited-one-pixel.jpg')));
	}

	/** The JPEG with an Exif segment first that states the orientation. */
	private static function turned(string $jpeg, int $orientation): string {
		$exif = "Exif\x00\x00MM\x00*\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01" . pack('n', $orientation) . "\x00\x00\x00\x00\x00\x00";
		return substr($jpeg, 0, 2) . "\xFF\xE1" . pack('n', strlen($exif) + 2) . $exif . substr($jpeg, 2);
	}

	// spec: SELFOLDERS-002.38
	public function testALosslessRotationHashesOtherwise(): void {
		$photo = self::fixture('camera.jpg');
		$upright = (new PixelHash())->of(self::turned($photo, 1));

		$this->assertNotNull($upright);
		$this->assertNotSame($upright, (new PixelHash())->of(self::turned($photo, 6)));
		$this->assertNotSame((new PixelHash())->of(self::turned($photo, 8)), (new PixelHash())->of(self::turned($photo, 6)));
		$this->assertSame($upright, (new PixelHash())->of($photo));
	}

	// spec: SELFOLDERS-002.6
	public function testAFileGdCannotDecodeHasNoPixelHash(): void {
		$this->assertNull((new PixelHash())->of(self::fixture('not-a-photo.jpg')));
		$this->assertNull((new PixelHash())->of(''));
	}

	// spec: SELFOLDERS-002.6
	public function testAFileAboveTheLimitIsNotDecoded(): void {
		$this->assertNull((new PixelHash(191))->of(self::fixture('camera.jpg')));
		$this->assertNotNull((new PixelHash(192))->of(self::fixture('camera.jpg')));
		$this->assertSame(60_000_000, PixelHash::MAX_PIXELS);
	}

	// spec: SELFOLDERS-002.46
	public function testTheHashIsThatOfTheWholePictureInOnePiece(): void {
		$photo = self::fixture('camera.jpg');
		$image = imagecreatefromstring($photo);
		$this->assertNotFalse($image);
		ob_start();
		imagegd($image);
		$pixels = (string)ob_get_clean();

		$this->assertSame('3:' . base64_encode(hash('sha256', "1\n" . $pixels, true)), (new PixelHash())->of($photo));
	}

	/**
	 * What PHP answers to the code in a process of its own, with the app's loader as its argument.
	 * @return array{int, string, string} the exit code, the output and the errors
	 * @psalm-suppress ForbiddenCode Only another process can run out of memory or room without ending the test.
	 */
	private static function process(string $code, string $memory, string $before = ''): array {
		$command = $before . 'exec ' . implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, '-d', "memory_limit=$memory", '-d', 'display_errors=stderr', '-r', $code, '--', dirname(__DIR__, 3) . '/vendor/autoload.php']));
		$process = proc_open(['sh', '-c', $command], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
		self::assertIsResource($process);
		$output = (string)stream_get_contents($pipes[1]);
		$errors = (string)stream_get_contents($pipes[2]);
		return [proc_close($process), $output, $errors];
	}

	// spec: SELFOLDERS-002.46
	public function testALargePhotoIsHashedInTheMemoryOfOnePicture(): void {
		// 24 megapixels decode to 96 MB; the limit has no room for a second copy of them.
		$code = 'require $argv[1]; $image = imagecreatetruecolor(6000, 4000); imagefilledrectangle($image, 9, 9, 3000, 900, 0x3366aa);'
			. 'ob_start(); imagejpeg($image); $jpeg = ob_get_clean(); unset($image); echo (new ' . PixelHash::class . '())->of($jpeg) ?? "none";';
		[$exit, $output, $errors] = self::process($code, '170M');

		$this->assertSame([0, ''], [$exit, $errors]);
		$this->assertMatchesRegularExpression('/^3:[A-Za-z0-9+\/]{43}=$/', $output);
	}

	// spec: SELFOLDERS-002.47
	public function testAPhotoWhoseTemporaryFileHasNoRoomHasNoHash(): void {
		$code = 'require $argv[1]; $image = imagecreatetruecolor(200, 200); ob_start(); imagejpeg($image); $jpeg = ob_get_clean();'
			. 'try { echo (new ' . PixelHash::class . '())->of($jpeg) ?? "none"; } catch (\RuntimeException $e) { echo $e->getMessage(); }';

		$this->assertSame([0, 'GD delivered 0 of 160011 bytes; the temporary directory may be full', ''], self::process($code, '170M', "trap '' XFSZ; ulimit -f 0; "));
		$this->assertStringStartsWith('3:', self::process($code, '170M')[1]);
	}

	/** @return array<string, array{\Closure(string): string}> what arrives of the picture GD wrote */
	public static function incomplete(): array {
		return [
			'nothing' => [static fn (string $picture): string => substr($picture, 0, 0)],
			'the header alone' => [static fn (string $picture): string => substr($picture, 0, 11)],
			'all but the last byte' => [static fn (string $picture): string => substr($picture, 0, -1)],
			'one byte too many' => [static fn (string $picture): string => $picture . 'x'],
		];
	}

	// spec: SELFOLDERS-002.47
	public function testAWholePictureIsHashedHoweverItArrives(): void {
		$photo = self::fixture('camera.jpg');
		$this->assertSame((new PixelHash())->of($photo), (new PixelHash(arriving: static fn (string $picture): string => $picture))->of($photo));
	}

	/** @param \Closure(string): string $arrives */
	// spec: SELFOLDERS-002.47
	#[DataProvider('incomplete')]
	public function testAPictureThatDoesNotArriveExactlyHasNoHash(\Closure $arrives): void {
		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('of 779 bytes; the temporary directory may be full');
		(new PixelHash(arriving: $arrives))->of(self::fixture('camera.jpg'));
	}

	// spec: SELFOLDERS-002.46
	public function testAPhotoTheMemoryLeftHasNoRoomForIsNotDecoded(): void {
		$photo = self::fixture('camera.jpg');
		$hash = static fn (int $free): ?string => (new PixelHash(room: new MemoryRoom(0, memory_get_usage() + $free)))->of($photo);

		$this->assertNull($hash(500));
		$this->assertSame((new PixelHash())->of($photo), $hash(1_000_000));
	}

	// spec: SELFOLDERS-002.46
	public function testTheFileAndItsPixelsTogetherKeepToTheBudget(): void {
		$photo = self::fixture('camera.jpg');
		$needed = 192 * 5 + strlen($photo);

		$this->assertNull((new PixelHash(maxBytes: $needed - 1))->of($photo));
		$this->assertNotNull((new PixelHash(maxBytes: $needed))->of($photo));
		$this->assertSame(360_000_000, PixelHash::MAX_BYTES);
	}

	// spec: SELFOLDERS-002.46
	public function testAPngCountsTwiceTheMemoryOfAJpeg(): void {
		$image = imagecreatetruecolor(1000, 1000);
		$this->assertNotFalse($image);
		ob_start();
		imagepng($image);
		$png = (string)ob_get_clean();
		ob_start();
		imagejpeg($image);
		$jpeg = (string)ob_get_clean();
		$hash = static fn (string $photo): ?string => (new PixelHash(PixelHash::MAX_PIXELS, new ExifReader(), new MemoryRoom(0, memory_get_usage() + 7_000_000)))->of($photo);

		$this->assertNull($hash($png));
		$this->assertNotNull($hash($jpeg));
	}
}
