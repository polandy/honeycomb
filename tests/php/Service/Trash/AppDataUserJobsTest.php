<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Trash\AppDataRejectsTrashRuns;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFolder;
use PHPUnit\Framework\TestCase;

final class AppDataUserJobsTest extends TestCase {
	/** The app's data without a job folder, which the store may create `$creations` times. */
	private function appDataWithoutFolder(int $creations, ?ISimpleFolder $created = null): IAppData {
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new NotFoundException('rejects-trash-runs'));
		$appData->expects($this->exactly($creations))->method('newFolder')->with('rejects-trash-runs')
			->willReturn($created ?? $this->createStub(ISimpleFolder::class));
		return $appData;
	}

	// spec: XMP-009.34
	public function testReadingOrForgettingAJobCreatesNoFolder(): void {
		$store = new AppDataRejectsTrashRuns($this->appDataWithoutFolder(0));

		$this->assertNull($store->load('alice'));
		$this->assertSame([], $store->users());
		$store->delete('alice');
	}

	// spec: XMP-009.34
	public function testTheFirstSaveCreatesTheFolder(): void {
		$folder = $this->createMock(ISimpleFolder::class);
		$folder->method('fileExists')->willReturn(false);
		$folder->expects($this->once())->method('newFile')->with(hash('sha256', 'alice') . '.json', '{"userId":"alice","state":"running"}');

		(new AppDataRejectsTrashRuns($this->appDataWithoutFolder(1, $folder)))->save('alice', ['state' => 'running']);
	}
}
