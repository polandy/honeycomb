<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

use OCA\Honeycomb\Service\Download\DownloadPlanner;
use OCA\Honeycomb\Service\Download\NothingToDownloadException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Tests\Service\FakeFileIdSearch;
use OCA\Honeycomb\Tests\Service\SharedStorages;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Storage\IStorage;
use OCP\IUser;
use PHPUnit\Framework\TestCase;

/** The recheck of a download's files against the download permission of the share they come from (DOWNLOAD-001.19). */
final class DownloadPlannerTest extends TestCase {
	use FakeFileIdSearch;
	use SharedStorages;

	// spec: DOWNLOAD-001.19
	public function testAFileOfAShareWithoutDownloadIsLeftOutAndCounted(): void {
		$planner = $this->planner([
			1 => $this->photo(1, $this->ownStorage()),
			2 => $this->photo(2, $this->sharedStorage(download: true)),
			3 => $this->photo(3, $this->sharedStorage(download: false)),
		]);

		$plan = $planner->plan($this->alice(), [[1, 3], [2]]);

		$this->assertSame([[1], [2]], array_map(static fn (array $files): array => array_map(static fn (File $file): int => $file->getId(), $files), $plan->pictures));
		$this->assertSame(1, $plan->skipped);
	}

	// spec: DOWNLOAD-001.19
	public function testOnlyFilesOfAShareWithoutDownloadAreNothingToDownload(): void {
		$planner = $this->planner([3 => $this->photo(3, $this->sharedStorage(download: false))]);

		$this->expectException(NothingToDownloadException::class);

		$planner->plan($this->alice(), [[3]]);
	}

	/** @param array<int, File> $files alice's photos by file id */
	private function planner(array $files): DownloadPlanner {
		$folder = $this->createStub(Folder::class);
		$folder->method('search')->willReturnCallback(self::fileIdSearch(static fn (int $id): ?File => $files[$id] ?? null));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $folder]]);
		return new DownloadPlanner(new UserPhotos(new UserFolderResolver($root)));
	}

	private function alice(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private function photo(int $id, IStorage $storage): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn("IMG_$id.JPG");
		$file->method('getMimetype')->willReturn('image/jpeg');
		$file->method('isReadable')->willReturn(true);
		$file->method('getStorage')->willReturn($storage);
		return $file;
	}
}
