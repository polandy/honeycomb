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
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichDecisionStore $decisions,
		private FlagStore $flags,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The file that awaits its sidecar, with one a broken write cut short to replace, or null when none is to be written; a file honeycomb placed or began a sidecar for (`$owed`) awaits its own, whatever else its picture has.
	 * @return Awaited|null
	 */
	public function awaited(Connection $connection, CopyPicture $picture, Folder $folder, ?int $suffix, File $file, bool $owed): ?array {
		$name = $picture->fileName((string)$picture->sidecar, $suffix);
		$cut = null;
		try {
			$own = $folder->get($name);
			$cut = $own instanceof File && $own->getSize() <= SidecarLimits::MAX_BYTES && SidecarContent::isCutShort($own->getContent()) ? $own : null;
			if ($cut === null) {
				return null;
			}
		} catch (NotFoundException) {
			// None there: the usual case.
		} catch (GenericFileException|NotPermittedException|LockedException $unread) {
			$this->logger->warning('The sidecar of an Immich copy could not be read', ['exception' => $unread]);
			return ['awaitsSidecar' => $file->getId()];
		}
		if (!$owed && ($this->isDecidedHere($connection, $picture, $file) || self::hasOther($folder, $name, pathinfo($file->getName(), PATHINFO_FILENAME)))) {
			return null;
		}
		return ['awaitsSidecar' => $file->getId(), ...($cut === null ? [] : ['replacesSidecar' => ['fileId' => $cut->getId(), 'etag' => $cut->getEtag(), 'size' => $cut->getSize()]])];
	}

	/** Whether the file's flag row holds another flag than the asset's decision, so it was decided in Nextcloud (IMMICH-008.30). */
	public function isDecidedHere(Connection $connection, CopyPicture $picture, File $file): bool {
		$flag = ($this->flags->find([$file->getId()])[$file->getId()] ?? null)->flag ?? Flag::Unflagged;
		$ids = array_map(static fn (CopyMember $member): string => (string)$member->assetId, $picture->members);
		$decided = array_map(static fn (AssetDecision $each): Flag => $each->flag, $this->decisions->find($connection->user, $connection->id, $ids));
		return $flag !== Flag::Unflagged && !in_array($flag, $decided, true);
	}

	/** Whether the folder holds another sidecar of the picture: the shared `<base>.xmp`, or that of a file with the same base name, as its RAW. */
	private static function hasOther(Folder $folder, string $own, string $base): bool {
		$names = array_map(static fn (Node $node): string => $node->getName(), $folder->getDirectoryListing());
		$sidecarsOf = array_map(static fn (string $name): string => strtolower($name . '.xmp'), array_filter($names, static fn (string $name): bool => pathinfo($name, PATHINFO_FILENAME) === $base));
		$known = [strtolower($base . '.xmp'), ...$sidecarsOf];
		return array_filter($names, static fn (string $name): bool => $name !== $own && in_array(strtolower($name), $known, true)) !== [];
	}
}
