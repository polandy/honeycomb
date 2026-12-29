<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Trash\UserShares;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IFileAccess;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Mount\IMountPoint;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IProviderFactory;
use OCP\Share\IShare;
use OCP\Share\IShareProvider;

/** The shares of the user over a stubbed share manager and its providers, read when the code asks, not when the test builds them. */
trait FakeShares {
	/** @var array<int, list<int>> the shared children of each folder, by the folder's file id */
	private array $shares = [];

	/** @var array<string, int> the file id at the root of each mount, by its mount point */
	private array $shareMounts = [];

	/** @var array<string, array<int, list<int>>> the shared children only a provider of no known type answers, by its identifier */
	private array $foreignShares = [];

	/** What the share manager throws instead of an answer. */
	private ?\Throwable $shareFailure = null;

	/** What the provider of the team shares throws, while the manager answers that there are none. */
	private ?\Throwable $teamFailure = null;

	/** @var list<list<mixed>> the arguments of each `getSharesBy` */
	private array $shareCalls = [];

	/** @var list<int> how many file ids each lookup of their parents had */
	private array $parentLookups = [];

	private function userShares(): UserShares {
		$manager = $this->createStub(IShareManager::class);
		$manager->method('shareProviderExists')->willReturnCallback(static fn (int $type): bool => $type !== IShare::TYPE_DECK);
		$manager->method('getSharesInFolder')->willThrowException(new \LogicException('one question per folder'));
		$manager->method('getSharesBy')->willReturnCallback(function (mixed ...$arguments): array {
			$this->shareCalls[] = array_values($arguments);
			if ($this->shareFailure !== null) {
				throw $this->shareFailure;
			}
			return $arguments[1] === IShare::TYPE_LINK ? array_map($this->shareOf(...), array_merge(...array_values($this->shares))) : [];
		});
		$known = $this->shareProvider('ocinternal', []);
		$teams = $this->shareProvider('ocCircleShare', [], fn (): ?\Throwable => $this->teamFailure);
		$providers = $this->createStub(IProviderFactory::class);
		$providers->method('getProviderForType')->willReturnCallback(static fn (int $type): IShareProvider => $type === IShare::TYPE_CIRCLE ? $teams : $known);
		$providers->method('getAllProviders')->willReturnCallback(fn (): array => [$known, null, $teams, ...array_map($this->shareProvider(...), array_keys($this->foreignShares), $this->foreignShares)]);
		$files = $this->createStub(IFileAccess::class);
		$files->method('getByFileIds')->willReturnCallback($this->sharedEntries(...));
		$mounts = $this->createStub(IMountManager::class);
		$mounts->method('findIn')->willReturnCallback(fn (): array => array_map($this->shareMount(...), array_keys($this->shareMounts), $this->shareMounts));
		return new UserShares($manager, $providers, $files, $mounts);
	}

	private function shareOf(int $fileId): IShare {
		$share = $this->createStub(IShare::class);
		$share->method('getNodeId')->willReturn($fileId);
		return $share;
	}

	/**
	 * @param array<int, list<int>> $children
	 * @param ?\Closure(): ?\Throwable $failure
	 */
	private function shareProvider(string $identifier, array $children, ?\Closure $failure = null): IShareProvider {
		$provider = $this->createStub(IShareProvider::class);
		$provider->method('identifier')->willReturn($identifier);
		$provider->method('getSharesInFolder')->willReturnCallback(function (string $userId, Folder $folder) use ($children, $failure): array {
			$thrown = $failure === null ? null : $failure();
			if ($thrown !== null) {
				throw $thrown;
			}
			return array_fill_keys($children[$folder->getId()] ?? [], [$this->createStub(IShare::class)]);
		});
		return $provider;
	}

	/**
	 * @param list<int> $fileIds
	 * @return array<int, ICacheEntry>
	 */
	private function sharedEntries(array $fileIds): array {
		$this->parentLookups[] = count($fileIds);
		$entries = [];
		foreach ($this->shares as $parent => $children) {
			foreach (array_intersect($children, $fileIds) as $child) {
				$entry = $this->createStub(ICacheEntry::class);
				$entry->method('offsetGet')->willReturnMap([['parent', $parent]]);
				$entries[$child] = $entry;
			}
		}
		return $entries;
	}

	private function shareMount(string $mountPoint, int $rootId): IMountPoint {
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getMountPoint')->willReturn($mountPoint);
		$mount->method('getStorageRootId')->willReturn($rootId);
		return $mount;
	}
}
