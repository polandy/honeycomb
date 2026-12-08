<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Files_Trashbin\Trash\ITrashItem;
use OCA\Files_Trashbin\Trash\ITrashManager;
use OCA\Honeycomb\Domain\Store\TrashBinItems;
use OCA\Honeycomb\Domain\TrashedFile;
use OCP\App\IAppManager;
use OCP\IUser;
use Psr\Container\ContainerExceptionInterface;
use Psr\Container\ContainerInterface;

/** The user's trash bin through the files_trashbin app's trash manager, the one place that names its internal API (ADR 0091). */
final class FilesTrashbinItems implements TrashBinItems {
	private const string APP = 'files_trashbin';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ContainerInterface $container,
		private IAppManager $appManager,
	) {
	}

	#[\Override]
	public function find(IUser $user, array $fileIds): array {
		$wanted = array_flip($fileIds);
		$found = [];
		foreach ($this->manager($user)->listTrashRoot($user) as $item) {
			$fileId = $item->getId();
			if ($fileId !== null && isset($wanted[$fileId])) {
				$found[] = new TrashedFile($fileId, '/' . ltrim($item->getOriginalLocation(), '/'), $item->getDeletedTime(), $item);
			}
		}
		return $found;
	}

	#[\Override]
	public function restore(IUser $user, TrashedFile $file): void {
		if (!$file->handle instanceof ITrashItem) {
			throw new \LogicException('The item was not found by this trash bin');
		}
		$this->manager($user)->restoreItem($file->handle);
	}

	/** @throws TrashBinDisabledException when the app is off for the user or its manager is missing */
	private function manager(IUser $user): ITrashManager {
		if (!$this->appManager->isEnabledForUser(self::APP, $user)) {
			throw new TrashBinDisabledException('The trash bin is disabled for the user');
		}
		try {
			$manager = $this->container->get(ITrashManager::class);
		} catch (ContainerExceptionInterface $e) {
			throw new TrashBinDisabledException('The trash bin has no trash manager', 0, $e);
		}
		if (!$manager instanceof ITrashManager) {
			throw new TrashBinDisabledException('The trash bin has no trash manager');
		}
		return $manager;
	}
}
