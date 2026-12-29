<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\FolderChildren;
use OCA\Honeycomb\Domain\Store\FolderChildrenUnreadableException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Mount\IMountPoint;

/** The file cache rows of the fake tree's folders, read afresh at each call, and the tree's mounts. */
trait FakeFolderChildren {
	/** @var list<string> the folders whose children were read, in order */
	private array $childReads = [];
	/** The failure of the next reads, or null. */
	private ?FolderChildrenUnreadableException $childFailure = null;
	/** Whether a read answers no row at all. */
	private bool $childrenLost = false;

	private function treeChildren(): FolderChildren {
		$children = $this->createStub(FolderChildren::class);
		$children->method('of')->willReturnCallback(function (Folder $folder): array {
			$path = '/' . trim(substr($folder->getPath(), strlen(self::TREE_ROOT)), '/');
			$this->childReads[] = $path;
			if ($this->childFailure !== null) {
				throw $this->childFailure;
			}
			if ($this->childrenLost) {
				return [];
			}
			$rows = [];
			foreach ($this->files as $id => $file) {
				$node = $this->treeNode($file);
				if (dirname($file) === $path && $node instanceof File && !isset($this->mounts[$file])) {
					$rows[] = ['fileId' => $id, 'name' => $node->getName(), 'mimetype' => $node->getMimetype()];
				}
			}
			foreach ($this->folders as $sub => $id) {
				if ($sub !== '/' && dirname($sub) === $path && !isset($this->mounts[$sub])) {
					$rows[] = ['fileId' => $id, 'name' => basename($sub), 'mimetype' => 'httpd/unix-directory'];
				}
			}
			return $rows;
		});
		return $children;
	}

	private function treeMounts(): IMountManager {
		$manager = $this->createStub(IMountManager::class);
		$manager->method('findIn')->willReturnCallback(function (string $path): array {
			$below = rtrim($path, '/') . '/';
			$inside = array_filter(array_keys($this->mounts), static fn (string $root): bool => str_starts_with(self::TREE_ROOT . $root, $below));
			return array_values(array_map(function (string $root): IMountPoint {
				$mount = $this->createStub(IMountPoint::class);
				$mount->method('getMountPoint')->willReturn(self::TREE_ROOT . $root . '/');
				return $mount;
			}, $inside));
		});
		return $manager;
	}
}
