<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Files\File;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Which files count as photos, videos and listed files. */
final class PhotoFilesTest extends TestCase {
	private function file(string $name, string $mime): File {
		$file = $this->createStub(File::class);
		$file->method('getName')->willReturn($name);
		$file->method('getMimetype')->willReturn($mime);
		return $file;
	}

	/** @return array<string, array{string, string, bool, bool, bool}> name, mime, media, video, listed */
	public static function files(): array {
		return [
			'a JPEG' => ['a.jpg', 'image/jpeg', true, false, true],
			'an untyped RAW' => ['a.cr3', 'application/octet-stream', true, false, true],
			'an MP4 video' => ['clip.mp4', 'video/mp4', true, true, true],
			'a QuickTime video' => ['clip.MOV', 'video/quicktime', true, true, true],
			'a sidecar' => ['clip.mp4.xmp', 'application/octet-stream', false, false, true],
			'an audio file' => ['song.mp3', 'audio/mpeg', false, false, false],
			'a text file' => ['notes.txt', 'text/plain', false, false, false],
		];
	}

	// spec: LISTING-001.26
	#[DataProvider('files')]
	public function testSaysWhichFilesAreMediaVideosAndListed(string $name, string $mime, bool $media, bool $video, bool $listed): void {
		$file = $this->file($name, $mime);

		$this->assertSame($media, PhotoFiles::isMedia($file));
		$this->assertSame($video, PhotoFiles::isVideo($file));
		$this->assertSame($listed, PhotoFiles::isListedType($file));
	}

	// spec: LISTING-001.26
	public function testMediaTypesAreImagesAndVideos(): void {
		$this->assertTrue(PhotoFiles::isMediaType('video/webm'));
		$this->assertTrue(PhotoFiles::isMediaType('image/png'));
		$this->assertFalse(PhotoFiles::isMediaType('audio/ogg'));
	}
}
