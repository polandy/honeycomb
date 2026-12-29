<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCP\Files\Cache\IFileAccess;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountManager;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IProviderFactory;
use OCP\Share\IShare;
use OCP\Share\IShareProvider;

/** Reads everything a user shares in one go, for a listing that asks about many folders (DELETE-005.5; ADR 0135). */
final class UserShares {
	/** Every type `IShareManager::getSharesBy` finds a provider for. */
	private const array TYPES = [
		IShare::TYPE_USER,
		IShare::TYPE_GROUP,
		IShare::TYPE_LINK,
		IShare::TYPE_EMAIL,
		IShare::TYPE_REMOTE,
		IShare::TYPE_REMOTE_GROUP,
		IShare::TYPE_CIRCLE,
		IShare::TYPE_ROOM,
		IShare::TYPE_DECK,
	];
	private const int NO_LIMIT = -1;
	/** File ids per `IN` list. */
	private const int IN_CHUNK = 1_000;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private IShareManager $shares,
		private IProviderFactory $providers,
		private IFileAccess $files,
		private IMountManager $mounts,
	) {
	}

	/**
	 * What the user shares now, whoever with, expired shares included.
	 * @throws \Exception when a share provider cannot read its shares (DELETE-005.58)
	 */
	public function of(string $userId, Folder $userFolder): FolderShares {
		$shared = [];
		foreach (self::TYPES as $type) {
			// Without `onlyValid: false` Nextcloud would delete the expired shares and leave out others.
			foreach ($this->shares->getSharesBy($userId, $type, null, false, self::NO_LIMIT, 0, false) as $share) {
				$shared[$share->getNodeId()] = true;
			}
		}
		$known = $this->knownProviders();
		foreach ($known as $provider) {
			// The team provider answers a failure of `getSharesBy` with no shares; this call throws it.
			$provider->getSharesInFolder($userId, $userFolder, false);
		}
		return new FolderShares($userId, $userFolder, $shared, $this->parents(array_keys($shared)), $this->mountedIn($userFolder, $shared), $this->otherProviders($known));
	}

	/** @return array<string, IShareProvider> the providers of `TYPES`, by identifier */
	private function knownProviders(): array {
		$known = [];
		foreach (self::TYPES as $type) {
			if ($this->shares->shareProviderExists($type)) {
				$provider = $this->providers->getProviderForType($type);
				$known[$provider->identifier()] = $provider;
			}
		}
		return $known;
	}

	/**
	 * The providers an app registered for a type of its own, which `getSharesBy` never asks.
	 * @param array<string, IShareProvider> $known
	 * @return list<IShareProvider>
	 */
	private function otherProviders(array $known): array {
		/** @var array<?IShareProvider> $all Nextcloud lists a null while the federation app is disabled. */
		$all = $this->providers->getAllProviders();
		return array_values(array_filter($all, static fn (?IShareProvider $provider): bool => $provider !== null && !isset($known[$provider->identifier()])));
	}

	/**
	 * @param list<int> $fileIds
	 * @return array<int, true> the folders the files lie in, by file id
	 */
	private function parents(array $fileIds): array {
		$parents = [];
		foreach (array_chunk($fileIds, self::IN_CHUNK) as $chunk) {
			foreach ($this->files->getByFileIds($chunk) as $entry) {
				$parents[(int)$entry['parent']] = true;
			}
		}
		return $parents;
	}

	/**
	 * The folders that hold a mount the user shares on, such as a received share: its file cache row names no folder of the user.
	 * @param array<int, true> $shared
	 * @return array<string, true> by path
	 */
	private function mountedIn(Folder $userFolder, array $shared): array {
		$folders = [];
		foreach ($shared === [] ? [] : $this->mounts->findIn($userFolder->getPath()) as $mount) {
			if (isset($shared[$mount->getStorageRootId()])) {
				$folders[dirname(rtrim($mount->getMountPoint(), '/'))] = true;
			}
		}
		return $folders;
	}
}
