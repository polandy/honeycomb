<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Service\Sidecar\SidecarContent;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/**
 * Tells whether a copied JPEG alone still needs the sidecar the browser writes after the copy (IMMICH-008.28 to .30).
 * @psalm-type Awaited = array{awaitsSidecar: int, replacesSidecar?: array{fileId: int, etag: string, size: int|float}}
 */
final class FollowingSidecar {
	private const string EXTENSION = '.xmp';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichDecisionStore $decisions,
		private FlagStore $flags,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The file that awaits its sidecar, with one a broken write cut short to replace, or null when none is to be written; a file placed just now, or still owed its sidecar, awaits its own beside another of its picture.
	 * @param non-empty-list<string> $assetIds the picture's assets
	 * @return Awaited|null
	 */
	public function awaited(Connection $connection, array $assetIds, Folder $folder, File $file, RequestedSidecar $sidecar, bool $placedNow, bool $isOwed): ?array {
		$name = $file->getName() . self::EXTENSION;
		$cut = null;
		try {
			$own = $folder->get($name);
			$cut = $own instanceof File && $own->getSize() <= SidecarLimits::MAX_BYTES && SidecarContent::isCutShort($own->getContent()) ? $own : null;
			if ($cut === null) {
				return null;
			}
		} catch (NotFoundException) {
			if (!$sidecar->isDecided()) {
				return null;
			}
		} catch (GenericFileException|NotPermittedException|LockedException $unread) {
			$this->logger->warning('The sidecar of an Immich copy could not be read', ['exception' => $unread]);
			return ['awaitsSidecar' => $file->getId()];
		}
		$isNeeded = $placedNow || ($isOwed
			? $cut !== null || !$this->isDecidedHere($connection, $assetIds, $file)
			: !$this->isDecidedHere($connection, $assetIds, $file) && !self::hasOther($folder, $name, pathinfo($file->getName(), PATHINFO_FILENAME)));
		if (!$isNeeded) {
			return null;
		}
		return ['awaitsSidecar' => $file->getId(), ...($cut === null ? [] : ['replacesSidecar' => ['fileId' => $cut->getId(), 'etag' => $cut->getEtag(), 'size' => $cut->getSize()]])];
	}

	/**
	 * Whether the file's flag row holds another flag than the assets' decision, so it was decided in Nextcloud (IMMICH-008.30).
	 * @param non-empty-list<string> $assetIds
	 */
	public function isDecidedHere(Connection $connection, array $assetIds, File $file): bool {
		$flag = ($this->flags->find([$file->getId()])[$file->getId()] ?? null)->flag ?? Flag::Unflagged;
		$decided = array_map(static fn (AssetDecision $each): Flag => $each->flag, $this->decisions->find($connection->user, $connection->id, $assetIds));
		return $flag !== Flag::Unflagged && !in_array($flag, $decided, true);
	}

	/** Whether the folder holds another sidecar of the picture: the shared `<base>.xmp`, or that of a file with the same base name, as its RAW. */
	private static function hasOther(Folder $folder, string $own, string $base): bool {
		$names = array_map(static fn (Node $node): string => $node->getName(), $folder->getDirectoryListing());
		$sidecarsOf = array_map(static fn (string $name): string => strtolower($name . self::EXTENSION), array_filter($names, static fn (string $name): bool => pathinfo($name, PATHINFO_FILENAME) === $base));
		$known = [strtolower($base . self::EXTENSION), ...$sidecarsOf];
		return array_filter($names, static fn (string $name): bool => $name !== $own && in_array(strtolower($name), $known, true)) !== [];
	}
}
