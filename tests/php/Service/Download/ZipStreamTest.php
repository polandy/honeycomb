<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

use OCA\Honeycomb\Service\Download\DownloadFile;
use OCA\Honeycomb\Service\Download\ZipStream;
use OCP\Files\File;
use OCP\Files\NotFoundException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class ZipStreamTest extends TestCase {
	/** @var list<resource> */
	private array $handles = [];
	private int $mostOpen = 0;
	/** @var list<string> */
	private array $paths = [];

	#[\Override]
	protected function tearDown(): void {
		array_map('unlink', $this->paths);
	}

	// spec: DOWNLOAD-001.2
	public function testTheZipHoldsEachFileByteForByteAndNothingElse(): void {
		$entries = $this->readBack([
			new DownloadFile('IMG_1.JPG', $this->file('jpeg bytes')),
			new DownloadFile('IMG_1.NEF', $this->file(str_repeat("\x00\xff raw", 300_000))),
			new DownloadFile('Ä photo.jpg', $this->file('')),
		]);

		$this->assertSame(['IMG_1.JPG' => 'jpeg bytes', 'IMG_1.NEF' => str_repeat("\x00\xff raw", 300_000), 'Ä photo.jpg' => ''], $entries);
	}

	public function testEachEntryCarriesTheFilesModificationTime(): void {
		$zip = $this->zipOf([new DownloadFile('a.jpg', $this->file('a', 1_765_000_000))]);

		$this->assertSame(1_765_000_000, $zip->statIndex(0)['mtime'] ?? null);
	}

	// spec: DOWNLOAD-001.9
	public function testAFileThatVanishesOrIsCutShortIsNamedInTheLastEntry(): void {
		$vanished = $this->createStub(File::class);
		$vanished->method('fopen')->willThrowException(new NotFoundException('gone'));
		$vanished->method('getSize')->willReturn(4);
		$cut = $this->file('12345', 0, 10);

		$entries = $this->readBack([
			new DownloadFile('a.jpg', $this->file('aaa')),
			new DownloadFile('b.jpg', $vanished),
			new DownloadFile('c.jpg', $cut),
		]);

		$this->assertSame(['a.jpg', 'c.jpg', 'download-problems.txt'], array_keys($entries));
		$this->assertSame('12345', $entries['c.jpg']);
		$this->assertSame(
			"b.jpg: could not be opened, left out\nc.jpg: read 5 of 10 bytes, the entry is incomplete\n",
			$entries['download-problems.txt'],
		);
	}

	public function testAFileThatCannotBeOpenedIsNamedInTheLastEntry(): void {
		$closed = $this->createStub(File::class);
		$closed->method('fopen')->willReturn(false);

		$entries = $this->readBack([new DownloadFile('a.jpg', $closed), new DownloadFile('b.jpg', $this->file('b'))]);

		$this->assertSame(['b.jpg' => 'b', 'download-problems.txt' => "a.jpg: could not be opened, left out\n"], $entries);
	}

	// spec: DOWNLOAD-001.10
	public function testOnlyOneFileIsOpenAtATime(): void {
		$files = array_map(fn (int $n): DownloadFile => new DownloadFile("$n.jpg", $this->file("photo $n")), range(1, 5));

		$this->readBack($files);

		$this->assertSame(1, $this->mostOpen);
		$this->assertSame([], array_filter($this->handles, 'is_resource'));
	}

	public function testNoFilesAreAnEmptyValidZip(): void {
		$this->assertSame([], $this->readBack([]));
	}

	private function file(string $content, int $mtime = 0, ?int $size = null): File {
		$file = $this->createStub(File::class);
		$file->method('getSize')->willReturn($size ?? strlen($content));
		$file->method('getMTime')->willReturn($mtime);
		$file->method('fopen')->willReturnCallback(function (string $mode) use ($content) {
			$this->assertSame('rb', $mode);
			$handle = fopen('php://memory', 'w+b');
			fwrite($handle, $content);
			rewind($handle);
			$this->handles[] = $handle;
			$this->mostOpen = max($this->mostOpen, count(array_filter($this->handles, 'is_resource')));
			return $handle;
		});
		return $file;
	}

	/**
	 * @param list<DownloadFile> $files
	 * @return array<string, string>
	 */
	private function readBack(array $files): array {
		$zip = $this->zipOf($files);
		$entries = [];
		for ($index = 0; $index < $zip->numFiles; $index++) {
			$entries[(string)$zip->getNameIndex($index)] = (string)$zip->getFromIndex($index);
		}
		return $entries;
	}

	/** @param list<DownloadFile> $files */
	private function zipOf(array $files): \ZipArchive {
		$path = (string)tempnam(sys_get_temp_dir(), 'zip');
		$this->paths[] = $path;
		file_put_contents($path, implode('', iterator_to_array((new ZipStream($this->createStub(LoggerInterface::class)))->write($files), false)));
		$zip = new \ZipArchive();
		$this->assertTrue($zip->open($path, \ZipArchive::CHECKCONS));
		return $zip;
	}
}
