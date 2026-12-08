<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Files_Trashbin\Trash\ITrashItem;
use OCA\Files_Trashbin\Trash\ITrashManager;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Trash\FilesTrashbinItems;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCP\App\IAppManager;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Container\ContainerExceptionInterface;
use Psr\Container\ContainerInterface;

// files_trashbin is not part of OCP, so the unit tests load the interfaces the adapter uses.
if (!interface_exists(ITrashManager::class)) {
	require_once __DIR__ . '/../../../psalm-stubs/files_trashbin.phpstub';
}

final class FilesTrashbinItemsTest extends TestCase {
	// spec: DELETE-005.16
	public function testFindsOnlyTheWantedFilesWithTheirOriginalPath(): void {
		$wanted = $this->item(11, 'Photos/A.JPG', 1_700_000_000);
		$manager = $this->createStub(ITrashManager::class);
		$manager->method('listTrashRoot')->willReturn([$wanted, $this->item(12, 'Photos/B.JPG', 1), $this->item(null, 'Photos/C.JPG', 1)]);

		$found = $this->items($manager)->find($this->createStub(IUser::class), [11, 99]);

		$this->assertEquals([new TrashedFile(11, '/Photos/A.JPG', 1_700_000_000, $wanted)], $found);
	}

	// spec: DELETE-005.16
	public function testRestoresTheItemItFound(): void {
		$item = $this->item(11, 'Photos/A.JPG', 1);
		$manager = $this->createMock(ITrashManager::class);
		$manager->expects($this->once())->method('restoreItem')->with($item);

		$this->items($manager)->restore($this->createStub(IUser::class), new TrashedFile(11, '/Photos/A.JPG', 1, $item));
	}

	public function testRefusesAHandleFromAnotherTrashBin(): void {
		$this->expectExceptionObject(new \LogicException('The item was not found by this trash bin'));

		$this->items($this->createStub(ITrashManager::class))->restore($this->createStub(IUser::class), new TrashedFile(11, '/A.JPG', 1, new \stdClass()));
	}

	// spec: DELETE-005.18
	public function testSaysTheTrashBinIsOffWhenTheAppIsDisabled(): void {
		$this->expectExceptionObject(new TrashBinDisabledException('The trash bin is disabled for the user'));

		$this->items($this->createStub(ITrashManager::class), enabled: false)->find($this->createStub(IUser::class), [11]);
	}

	// spec: DELETE-005.18
	public function testSaysTheTrashBinIsOffWithoutItsManager(): void {
		$container = $this->createStub(ContainerInterface::class);
		$container->method('get')->willThrowException(new class('missing') extends \Exception implements ContainerExceptionInterface {
		});

		$this->expectExceptionObject(new TrashBinDisabledException('The trash bin has no trash manager'));
		(new FilesTrashbinItems($container, $this->appManager(true)))->find($this->createStub(IUser::class), [11]);
	}

	// spec: DELETE-005.18
	public function testSaysTheTrashBinIsOffWhenTheManagerIsSomethingElse(): void {
		$this->expectExceptionObject(new TrashBinDisabledException('The trash bin has no trash manager'));

		$this->items(new \stdClass())->find($this->createStub(IUser::class), [11]);
	}

	private function items(object $manager, bool $enabled = true): FilesTrashbinItems {
		$container = $this->createStub(ContainerInterface::class);
		$container->method('get')->willReturnMap([[ITrashManager::class, $manager]]);
		return new FilesTrashbinItems($container, $this->appManager($enabled));
	}

	private function appManager(bool $enabled): IAppManager {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn($enabled);
		return $apps;
	}

	private function item(?int $fileId, string $location, int $deletedAt): ITrashItem {
		$item = $this->createStub(ITrashItem::class);
		$item->method('getId')->willReturn($fileId);
		$item->method('getOriginalLocation')->willReturn($location);
		$item->method('getDeletedTime')->willReturn($deletedAt);
		return $item;
	}
}
