<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Folder;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderExistsException;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Folder\FolderCreator;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCP\Files\AlreadyExistsException;
use OCP\Files\Folder;
use OCP\Files\NotPermittedException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\MockObject\Stub;
use PHPUnit\Framework\TestCase;

final class FolderCreatorTest extends TestCase {
	use FakeFiles;

	private function creator(Folder $parent): FolderCreator {
		return new FolderCreator(new UserFolderResolver($this->rootWith(['/Photos' => $parent])));
	}

	/** A writable `/Photos` that holds `$existing` and creates `$created`. */
	private function photos(array $existing = [], ?\Throwable $failure = null): Folder&Stub {
		$photos = $this->folder('/Photos');
		$photos->method('isCreatable')->willReturn(true);
		$photos->method('nodeExists')->willReturnCallback(static fn (string $name): bool => in_array($name, $existing, true));
		$photos->method('newFolder')->willReturnCallback(function (string $name) use ($failure): Folder {
			if ($failure !== null) {
				throw $failure;
			}
			return $this->folder("/Photos/$name");
		});
		return $photos;
	}

	// spec: MOVE-005.17
	public function testCreatesTheFolderAndReturnsItsPath(): void {
		$created = $this->creator($this->photos())->create($this->user(), '/Photos', 'Wedding 2026');

		$this->assertSame(['name' => 'Wedding 2026', 'path' => '/Photos/Wedding 2026'], $created);
	}

	// spec: MOVE-005.17
	public function testAnExistingSiblingIsRefused(): void {
		$this->expectException(FolderExistsException::class);

		$this->creator($this->photos(['Wedding']))->create($this->user(), '/Photos', 'Wedding');
	}

	// spec: MOVE-005.17
	public function testASiblingCreatedMeanwhileIsRefusedAsExisting(): void {
		$this->expectException(FolderExistsException::class);

		$this->creator($this->photos([], new AlreadyExistsException('x')))->create($this->user(), '/Photos', 'Wedding');
	}

	// spec: MOVE-005.17
	public function testAParentTheUserMayNotWriteToIsRefused(): void {
		$photos = $this->folder('/Photos');
		$photos->method('isCreatable')->willReturn(false);
		$photos->method('newFolder')->willReturnCallback(static function (): Folder {
			throw new \LogicException('A folder was created in a read-only parent.');
		});
		$this->expectException(FolderNotWritableException::class);

		$this->creator($photos)->create($this->user(), '/Photos', 'Wedding');
	}

	// spec: MOVE-005.17
	public function testAStorageThatRefusesTheFolderIsNotWritable(): void {
		$this->expectException(FolderNotWritableException::class);

		$this->creator($this->photos([], new NotPermittedException('x')))->create($this->user(), '/Photos', 'Wedding');
	}

	// spec: MOVE-005.17
	public function testAVanishedParentIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);

		$this->creator($this->photos())->create($this->user(), '/Gone', 'Wedding');
	}

	// spec: MOVE-005.17
	public function testAnUnreadableParentIsNotReadable(): void {
		$this->expectException(FolderNotReadableException::class);

		$this->creator($this->folder('/Photos', false))->create($this->user(), '/Photos', 'Wedding');
	}

	/** @return array<string, array{string}> */
	public static function badNames(): array {
		return [
			'empty' => [''],
			'blank' => ['   '],
			'dot' => ['.'],
			'dot dot' => ['..'],
			'hidden' => ['.hidden'],
			'slash' => ['a/b'],
			'backslash' => ['a\\b'],
			'colon' => ['a:b'],
			'star' => ['a*b'],
			'question mark' => ['a?b'],
			'quote' => ['a"b'],
			'less than' => ['a<b'],
			'greater than' => ['a>b'],
			'pipe' => ['a|b'],
			'control character' => ["a\nb"],
			'null byte' => ["a\0b"],
			'leading space' => [' a'],
			'trailing space' => ['a '],
			'leading no-break space' => ["\u{00A0}a"],
			'trailing ideographic space' => ["a\u{3000}"],
			'trailing byte order mark' => ["a\u{FEFF}"],
			'only a no-break space' => ["\u{00A0}"],
			'too long' => [str_repeat('a', 256)],
			'251 bytes' => [str_repeat('a', 251)],
			'252 bytes in 126 letters' => [str_repeat('ä', 126)],
		];
	}

	// spec: MOVE-005.15, MOVE-005.17
	#[DataProvider('badNames')]
	public function testABadNameIsRefusedWithoutCreating(string $name): void {
		$photos = $this->folder('/Photos');
		$photos->method('isCreatable')->willReturn(true);
		$photos->method('newFolder')->willReturnCallback(static function (): Folder {
			throw new \LogicException('A folder with a bad name was created.');
		});

		try {
			$this->creator($photos)->create($this->user(), '/Photos', $name);
			$this->fail('A bad name was accepted.');
		} catch (InvalidRequestException $refused) {
			$this->assertSame(Reason::BadValue, $refused->reason);
		}
	}

	// spec: MOVE-005.15
	public function testNamesWithSpacesDigitsAndUmlautsAreAccepted(): void {
		$created = $this->creator($this->photos())->create($this->user(), '/Photos', str_repeat('ä', 255));

		$this->assertSame(str_repeat('ä', 255), $created['name']);
	}

	// spec: MOVE-005.15
	#[DataProvider('spacesTheBrowserKeeps')]
	public function testASpaceJavaScriptDoesNotTrimIsAccepted(string $name): void {
		$created = $this->creator($this->photos())->create($this->user(), '/Photos', $name);

		$this->assertSame($name, $created['name']);
	}

	/** @return array<string, array{string}> */
	public static function spacesTheBrowserKeeps(): array {
		return [
			'trailing next line' => ["a\u{0085}"],
			'leading mongolian vowel separator' => ["\u{180E}a"],
		];
	}
}
