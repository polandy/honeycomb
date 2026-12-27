<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Trash\AppDataOrphanedTrashJobs;
use OCP\Files\Folder;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\Files\Storage\IStorage;
use PHPUnit\Framework\TestCase;

final class AppDataOrphanedTrashJobsTest extends TestCase {
	/** @var array<string, string> file name → content */
	private array $files = [];
	private bool $folderExists = false;

	private function store(): AppDataOrphanedTrashJobs {
		$folder = $this->createStub(ISimpleFolder::class);
		$folder->method('fileExists')->willReturnCallback(fn (string $name): bool => isset($this->files[$name]));
		$folder->method('getFile')->willReturnCallback(fn (string $name): ISimpleFile => isset($this->files[$name]) ? $this->file($name) : throw new NotFoundException($name));
		$folder->method('newFile')->willReturnCallback(function (string $name, ?string $content = null): ISimpleFile {
			$this->files[$name] = (string)$content;
			return $this->file($name);
		});
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => array_map($this->file(...), array_keys($this->files)));
		$appData = $this->createStub(IAppData::class);
		$appData->method('getFolder')->willReturnCallback(fn (): ISimpleFolder => $this->folderExists ? $folder : throw new NotFoundException('orphaned-trash-jobs'));
		$appData->method('newFolder')->willReturnCallback(function () use ($folder): ISimpleFolder {
			$this->folderExists = true;
			return $folder;
		});
		$storage = $this->createStub(IStorage::class);
		// A readable data directory without the app data.
		$storage->method('opendir')->willReturnCallback(static fn () => opendir(__DIR__));
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getStorage')->willReturn($storage);
		$mount->method('getInternalPath')->willReturnArgument(0);
		$root = $this->createStub(IRootFolder::class);
		$root->method('get')->willReturnCallback(fn (): Folder => $this->folderExists ? $this->createStub(Folder::class) : throw new NotFoundException('orphaned-trash-jobs'));
		$root->method('getMount')->willReturn($mount);
		return new AppDataOrphanedTrashJobs($appData, $root);
	}

	private function file(string $name): ISimpleFile {
		$file = $this->createStub(ISimpleFile::class);
		$file->method('getContent')->willReturnCallback(fn (): string => $this->files[$name]);
		$file->method('putContent')->willReturnCallback(function (mixed $content) use ($name): void {
			$this->files[$name] = is_string($content) ? $content : '';
		});
		$file->method('delete')->willReturnCallback(function () use ($name): void {
			unset($this->files[$name]);
		});
		return $file;
	}

	// spec: XMP-009.27
	public function testAJobSavedReadsBackPerUserUnderAHashedName(): void {
		$store = $this->store();

		$store->save('alice@example.org', ['path' => '/P']);
		$store->save('alice@example.org', ['path' => '/Q']);
		$store->save('bob', ['path' => '/R']);

		$this->assertSame(['userId' => 'alice@example.org', 'path' => '/Q'], $store->load('alice@example.org'));
		$this->assertNull($store->load('carol'));
		$this->assertSame(['alice@example.org', 'bob'], $store->users());
		$this->assertSame([hash('sha256', 'alice@example.org') . '.json', hash('sha256', 'bob') . '.json'], array_keys($this->files));
	}

	// spec: XMP-009.27
	public function testAFileThatIsNoJsonLoadsAsAnEmptyJobAndNamesNoUser(): void {
		$store = $this->store();
		$store->save('alice', ['path' => '/P']);
		$this->files[hash('sha256', 'alice') . '.json'] = '{broken';

		$this->assertSame([], $store->load('alice'));
		$this->assertSame([], $store->users());
	}

	// spec: XMP-009.29
	public function testDeleteForgetsTheJobAndToleratesNone(): void {
		$store = $this->store();
		$store->save('alice', ['path' => '/P']);

		$store->delete('alice');
		$store->delete('alice');

		$this->assertNull($store->load('alice'));
		$this->assertSame([], $this->files);
	}
}
