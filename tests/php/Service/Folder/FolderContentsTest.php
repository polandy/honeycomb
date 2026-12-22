<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Folder;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Folder\FolderContents;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCP\Files\Folder;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;

final class FolderContentsTest extends TestCase {
	use FolderTreeFixture;

	private FakeFlagStore $flags;
	/** @var array<int, int> the user's shares of each file id */
	private array $shares = [];

	#[\Override]
	protected function setUp(): void {
		$this->flags = new FakeFlagStore();
	}

	/** @return array<string, int> */
	private function contentsOf(string $path): array {
		$manager = $this->createStub(IShareManager::class);
		$manager->method('getSharesInFolder')->willReturnCallback(function (string $userId, Folder $folder, bool $reshares = false, bool $shallow = true): array {
			if (!$shallow) {
				throw new \Exception('non-shallow getSharesInFolder is no longer supported');
			}
			$below = [];
			foreach ($this->shares as $fileId => $count) {
				$folderAt = array_search($fileId, $this->folderIds, true);
				$at = (string)($folderAt !== false ? $folderAt : array_key_first(array_filter($this->fileSpecs, static fn (array $spec): bool => $spec[0] === $fileId)));
				if ($userId === 'alice' && dirname($at) === substr($folder->getPath(), strlen(self::HOME))) {
					$below[$fileId] = array_fill(0, $count, $this->createStub(IShare::class));
				}
			}
			return $below;
		});
		return (new FolderContents($this->resolver(), $this->flags, $manager))->count($this->user(), $this->folderIds[$path], PairingExtensions::defaults());
	}

	// spec: DELETE-007.8
	public function testAnEmptyFolderCountsNothing(): void {
		$this->addFolders('/Photos/empty');

		$this->assertSame(['photos' => 0, 'pairs' => 0, 'sidecars' => 0, 'others' => 0, 'subfolders' => 0, 'bytes' => 0, 'picked' => 0, 'shares' => 0], $this->contentsOf('/Photos/empty'));
	}

	// spec: DELETE-007.8
	public function testASubtreeCountsTheFilesOfItsSubfoldersAndThem(): void {
		$this->addFiles(100, '/Photos/trip/IMG_1.JPG', '/Photos/trip/IMG_1.NEF', '/Photos/trip/IMG_1.NEF.xmp', '/Photos/trip/day2/IMG_2.JPG', '/Photos/trip/day2/notes.txt');
		$this->addFolders('/Photos/trip/day2/empty');
		$this->flags->rows[$this->fileSpecs['/Photos/trip/day2/IMG_2.JPG'][0]] = new FileFlag($this->fileSpecs['/Photos/trip/day2/IMG_2.JPG'][0], Flag::Picked, false, 1);
		$this->flags->rows[$this->fileSpecs['/Photos/trip/IMG_1.JPG'][0]] = new FileFlag($this->fileSpecs['/Photos/trip/IMG_1.JPG'][0], Flag::Rejected, false, 1);
		$this->shares[$this->folderIds['/Photos/trip']] = 1;
		$this->shares[$this->fileSpecs['/Photos/trip/day2/notes.txt'][0]] = 2;

		$this->assertSame(['photos' => 3, 'pairs' => 1, 'sidecars' => 1, 'others' => 1, 'subfolders' => 2, 'bytes' => 500, 'picked' => 1, 'shares' => 3], $this->contentsOf('/Photos/trip'));
	}

	// spec: DELETE-007.8, LISTING-001.26
	public function testAVideoCountsAsAPhotoOfItsOwn(): void {
		$this->addFiles(100, '/Photos/phone/IMG_1.HEIC', '/Photos/phone/IMG_1.MOV');
		$clip = $this->fileSpecs['/Photos/phone/IMG_1.MOV'][0];
		$this->flags->rows[$clip] = new FileFlag($clip, Flag::Picked, false, 1);

		$this->assertSame(['photos' => 2, 'pairs' => 0, 'sidecars' => 0, 'others' => 0, 'subfolders' => 0, 'bytes' => 200, 'picked' => 1, 'shares' => 0], $this->contentsOf('/Photos/phone'));
	}

	// spec: DELETE-007.8
	public function testCountsPastNineAsNumbers(): void {
		for ($i = 1; $i <= 12; $i++) {
			$this->addFiles(1_000, "/Photos/big/IMG_$i.JPG", "/Photos/big/IMG_$i.NEF");
		}

		$counted = $this->contentsOf('/Photos/big');

		$this->assertSame(24, $counted['photos']);
		$this->assertSame(12, $counted['pairs']);
		$this->assertSame(24_000, $counted['bytes']);
	}

	// spec: DELETE-007.8
	public function testAnUnknownFolderIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);
		$this->folderIds['/gone'] = 9_999;
		$this->gone['/gone'] = true;
		$this->contentsOf('/gone');
	}
}
