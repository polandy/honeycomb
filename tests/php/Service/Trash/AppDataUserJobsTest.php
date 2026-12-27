<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Trash\AppDataRejectsTrashRuns;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\Files\Storage\IStorage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class AppDataUserJobsTest extends TestCase {
	private const string FOLDER = 'appdata_x/honeycomb/rejects-trash-runs';

	/** A file tree in which nothing of the app's data exists. */
	private function emptyRoot(?IStorage $storage): IRootFolder {
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getStorage')->willReturn($storage);
		$mount->method('getInternalPath')->willReturnCallback(static fn (string $path): string => ltrim($path, '/'));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getAppDataDirectoryName')->willReturn('appdata_x');
		$root->method('get')->willThrowException(new NotFoundException(self::FOLDER));
		$root->method('getMount')->willReturn($mount);
		return $root;
	}

	/** A storage without the app data; its data directory lists other names, or cannot be read at all. */
	private function storage(bool $readable = true): IStorage {
		$storage = $this->createStub(IStorage::class);
		$storage->method('file_exists')->willReturn(false);
		$storage->method('opendir')->willReturnCallback(static fn (string $path) => $readable && $path === '' ? opendir(__DIR__) : false);
		return $storage;
	}

	/** The app's data, which remembers "not there" once it is asked for a missing folder, so no test lets it be asked. */
	private function appData(int $creations, ?ISimpleFolder $created = null): IAppData {
		$appData = $this->createMock(IAppData::class);
		$appData->expects($this->never())->method('getFolder');
		$appData->expects($this->exactly($creations))->method('newFolder')->with('rejects-trash-runs')
			->willReturn($created ?? $this->createStub(ISimpleFolder::class));
		return $appData;
	}

	// spec: XMP-009.35
	public function testReadingOrForgettingAJobCreatesNoFolder(): void {
		$store = new AppDataRejectsTrashRuns($this->appData(0), $this->emptyRoot($this->storage()));

		$this->assertNull($store->load('alice'));
		$this->assertSame([], $store->users());
		$store->delete('alice');
	}

	// spec: XMP-009.35
	public function testTheFirstSaveCreatesTheFolder(): void {
		$folder = $this->createMock(ISimpleFolder::class);
		$folder->method('fileExists')->willReturn(false);
		$folder->expects($this->once())->method('newFile')->with(hash('sha256', 'alice') . '.json', '{"userId":"alice","state":"running"}');

		(new AppDataRejectsTrashRuns($this->appData(1, $folder), $this->emptyRoot($this->storage())))->save('alice', ['state' => 'running']);
	}

	// spec: XMP-009.35
	public function testAStorageThatIsNotAvailableIsAnErrorAndNotNoJob(): void {
		$store = new AppDataRejectsTrashRuns($this->appData(0), $this->emptyRoot(null));

		$this->expectException(NotPermittedException::class);
		$store->load('alice');
	}

	/** @return iterable<string, array{\Closure(AppDataRejectsTrashRuns): mixed}> */
	public static function reads(): iterable {
		yield 'load' => [static fn (AppDataRejectsTrashRuns $store): ?array => $store->load('alice')];
		yield 'users' => [static fn (AppDataRejectsTrashRuns $store): array => $store->users()];
		yield 'delete' => [static function (AppDataRejectsTrashRuns $store): void {
			$store->delete('alice');
		}];
	}

	/** @param \Closure(AppDataRejectsTrashRuns): mixed $read */
	// spec: XMP-009.35
	#[DataProvider('reads')]
	public function testADataDirectoryThatCannotBeReadIsAnErrorAndNotNoJob(\Closure $read): void {
		$store = new AppDataRejectsTrashRuns($this->appData(0), $this->emptyRoot($this->storage(readable: false)));

		$this->expectException(NotPermittedException::class);
		$read($store);
	}
}
