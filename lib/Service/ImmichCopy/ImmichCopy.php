<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\Files\FolderContents;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Move\CreatedFolders;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Sidecar\SidecarContent;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Copies one Immich picture into the user's files, verified before it gets its name, all members or none, and records the verified copy; nothing in Immich changes (IMMICH-008.12, IMMICH-009.1). */
final class ImmichCopy {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
		private ImmichCopyFacts $facts,
		private ImmichDecisionStore $decisions,
		private FlagStore $flags,
		private CopyRecordStore $records,
		private UserFolderResolver $folders,
		private ITimeFactory $time,
		private TrashNameSpacing $spacing,
		private FileAudit $audit,
		private LoggerInterface $logger,
		private NameLock $names,
		private ISecureRandom $random,
		private FolderContents $contents,
		private FollowingSidecar $following,
	) {
	}

	/**
	 * Copies the request's picture: `target`, `picture` (folder, name, files with `assetId`, sidecar extension), `sidecar` bytes in base64, or null for one that follows the copy, `conflict` (`suffix` or `skip`), `before`, true for one whose earlier copy counts while it holds (IMMICH-008.32), and `sidecarWritten`, true once the browser wrote the sidecar that follows, false once it found another program's there.
	 * @return array{status: string, folder: string, files: list<string>, suffix: ?int, reason?: string, awaitsSidecar?: int, replacesSidecar?: array{fileId: int, etag: string, size: int|float}}
	 * @throws InvalidRequestException for a malformed request
	 */
	public function copyPicture(IUser $user, Connection $connection, array $request): array {
		$target = RelativePath::fromFolderRequest($request['target'] ?? null)->value;
		$assetIds = [];
		$picture = CopyPicture::fromRequest($request['picture'] ?? null, static function (array $file, string $extension) use (&$assetIds): CopyMember {
			/** @var mixed */
			$assetIds[] = $file['assetId'] ?? null;
			return new CopyMember($extension, 0, '');
		});
		$ids = ImmichCopyFacts::idsFromRequest($assetIds);
		$bytes = $this->sidecarBytes($picture, $request['sidecar'] ?? null);
		$sidecar = new RequestedSidecar($bytes, $picture->sidecar !== null && $bytes === null, is_bool($request['sidecarWritten'] ?? null) ? $request['sidecarWritten'] : null);
		$conflict = $request['conflict'] ?? null;
		if ($conflict !== 'suffix' && $conflict !== 'skip') {
			throw InvalidRequestException::because(Reason::BadValue, 'conflict must be suffix or skip');
		}
		$folder = trim($target . '/' . $picture->folder, '/');
		try {
			$facts = $this->facts->of($connection, $ids);
			$known = self::withFacts($picture, $ids, $facts);
			$motionIds = array_values(array_filter(array_map(static fn (CopyAssetFacts $each): ?string => $each->motionId, $facts), is_string(...)));
			$earlier = ($request['before'] ?? false) === true ? $this->copiedBefore($user, $connection, $known, $ids, $motionIds) : null;
			return $earlier ?? $this->place($user, $connection, $known, $folder, $sidecar, $conflict === 'skip', $ids, $motionIds);
		} catch (CopyFailedException $failed) {
			$this->logger->warning('An Immich copy failed: {reason}', ['reason' => $failed->failure->value, 'assets' => implode(',', $ids)]);
			return ['status' => 'failed', 'folder' => $folder, 'files' => [], 'suffix' => null, 'reason' => $failed->failure->value];
		} catch (ImmichException $immich) {
			$failure = match ($immich->error) {
				ImmichError::UnknownAsset => CopyFailure::Gone,
				ImmichError::Unreachable, ImmichError::Busy => CopyFailure::NoAnswer,
				default => throw $immich,
			};
			return ['status' => 'failed', 'folder' => $folder, 'files' => [], 'suffix' => null, 'reason' => $failure->value];
		}
	}

	/**
	 * The answer for a picture whose recorded copy still holds, recorded anew so it can leave Immich, also once restored there; null when it must be copied (IMMICH-008.32).
	 * @param non-empty-list<string> $ids
	 * @param list<string> $motionIds
	 * @return array{status: string, folder: string, files: list<string>, suffix: ?int}|null
	 */
	private function copiedBefore(IUser $user, Connection $connection, CopyPicture $picture, array $ids, array $motionIds): ?array {
		$userFolder = $this->folders->userFolder($user);
		$files = RecordedCopies::files($userFolder, $this->records->find($connection->user, $connection->id, $ids), $picture->members);
		if ($files === null) {
			return null;
		}
		$this->record($connection, $picture, $files, $motionIds, self::memberCount($ids, $motionIds));
		$folder = dirname(RecordedCopies::path($userFolder, $files[0]));
		return ['status' => CopyState::Identical->value, 'folder' => $folder === '.' ? '' : $folder, 'files' => array_map(static fn (File $file): string => $file->getName(), $files), 'suffix' => null];
	}

	/**
	 * Places the picture: identical names are not copied, a conflict is skipped or suffixed, else every member streams into its part and all are renamed together.
	 * @param non-empty-list<string> $ids
	 * @param list<string> $motionIds the motion parts of the live photos among the members
	 * @return array{status: string, folder: string, files: list<string>, suffix: ?int, awaitsSidecar?: int, replacesSidecar?: array{fileId: int, etag: string, size: int|float}}
	 */
	private function place(IUser $user, Connection $connection, CopyPicture $picture, string $folder, RequestedSidecar $sidecar, bool $skip, array $ids, array $motionIds): array {
		$userFolder = $this->folders->userFolder($user);
		$existing = $folder === '' ? $userFolder : ($userFolder->nodeExists($folder) ? $userFolder->get($folder) : null);
		$at = $existing instanceof Folder ? $existing : null;
		$found = CopyNames::state($at, $picture, null);
		if ($found === CopyState::Conflict && $skip) {
			return ['status' => 'skipped', 'folder' => $folder, 'files' => [], 'suffix' => null];
		}
		[$suffix, $state] = CopyNames::free($at, $picture) ?? throw new CopyFailedException(CopyFailure::Name, 'no free suffix');
		if ($state === CopyState::Identical && $at !== null) {
			$awaits = $this->settle($connection, $picture, $at, self::memberFiles($at, $picture, $suffix), $motionIds, $sidecar, false);
			return ['status' => 'identical', 'folder' => $folder, 'files' => $picture->fileNames($suffix), 'suffix' => $suffix, ...$awaits];
		}
		$created = new CreatedFolders($user->getUID(), $this->spacing, $this->logger, $this->contents);
		$parts = null;
		$done = false;
		try {
			$into = $created->ensure($userFolder, $folder);
			$parts = new PartFiles($into, $user->getUID(), $this->spacing, $this->audit, $this->logger, $this->names, $this->random->generate(PartFiles::TOKEN_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC));
			$parts->clearLeftovers($picture->fileNames(null));
			foreach ($picture->members as $member) {
				$parts->stream($this->client->original($connection, (string)$member->assetId), $picture->fileName($member->extension, null), $member);
			}
			if ($sidecar->bytes !== null && $picture->sidecar !== null) {
				$parts->write($picture->fileName($picture->sidecar, null), $sidecar->bytes);
			}
			// A name taken while the bytes streamed gets the next free suffix, unless it holds the same original (IMMICH-008.16).
			[$suffix, $state] = CopyNames::free($into, $picture, $suffix) ?? throw new CopyFailedException(CopyFailure::Name, 'no free suffix');
			$final = $picture->fileNames($suffix);
			if ($state === CopyState::Identical) {
				$parts->discard();
				$done = true;
				$awaits = $this->settle($connection, $picture, $into, self::memberFiles($into, $picture, $suffix), $motionIds, $sidecar, false);
				return ['status' => 'identical', 'folder' => $folder, 'files' => $final, 'suffix' => $suffix, ...$awaits];
			}
			$plain = $picture->fileNames(null);
			$files = $parts->name(static fn (string $name): string => $final[(int)array_search($name, $plain, true)]);
			$done = true;
		} catch (NotPermittedException $denied) {
			throw new CopyFailedException(CopyFailure::NoPermission, 'the target folder takes no new file', $denied);
		} catch (NotEnoughSpaceException $full) {
			throw new CopyFailedException(CopyFailure::NoSpace, 'no space in the target folder', $full);
		} finally {
			if (!$done) {
				$parts?->discard();
				$created->removeEmpty();
			}
		}
		$members = array_slice($files, 0, count($picture->members));
		if (!$sidecar->follows) {
			$this->carryFlag($connection, $ids, $members);
		}
		$awaits = $this->settle($connection, $picture, $into, $members, $motionIds, $sidecar, true);
		return ['status' => 'verified', 'folder' => $folder, 'files' => $final, 'suffix' => $suffix, ...$awaits];
	}

	/**
	 * The picture with each member's size and checksum from Immich; an asset Immich no longer holds fails the picture.
	 * @param non-empty-list<string> $ids
	 * @param array<string, CopyAssetFacts> $facts
	 */
	private static function withFacts(CopyPicture $picture, array $ids, array $facts): CopyPicture {
		$members = [];
		foreach ($picture->members as $index => $member) {
			$each = $facts[$ids[$index]] ?? throw new CopyFailedException(CopyFailure::Gone, "Immich no longer holds {$ids[$index]}");
			$members[] = new CopyMember($member->extension, $each->size, $each->checksum, $each->assetId);
		}
		return new CopyPicture($picture->folder, $picture->name, $members, $picture->sidecar);
	}

	/** The sidecar's bytes from base64, which must be an XMP packet within the limit, for a picture that names a sidecar; null for none or one that follows the copy (IMMICH-008.28). */
	private function sidecarBytes(CopyPicture $picture, mixed $encoded): ?string {
		if ($encoded === null) {
			return null;
		}
		$bytes = is_string($encoded) && strlen($encoded) <= 2 * SidecarLimits::MAX_BYTES ? base64_decode($encoded, true) : false;
		if ($picture->sidecar === null || $bytes === false || strlen($bytes) > SidecarLimits::MAX_BYTES || !SidecarContent::isPacket($bytes)) {
			throw InvalidRequestException::because(Reason::NotXmp, 'a sidecar needs its extension and an XMP packet');
		}
		return $bytes;
	}

	/**
	 * The flag and Keep RAW of the asset's decision into the flag rows of the new members (IMMICH-008.17).
	 * @param non-empty-list<string> $ids
	 * @param list<File> $files
	 */
	private function carryFlag(Connection $connection, array $ids, array $files): void {
		$decided = array_values(array_filter($this->decisions->find($connection->user, $connection->id, $ids), static fn (AssetDecision $each): bool => $each->flag !== Flag::Unflagged || $each->keepRaw));
		if ($decided === []) {
			return;
		}
		$now = $this->time->getTime();
		$this->flags->save(array_map(static fn (File $file): FileFlag => new FileFlag($file->getId(), $decided[0]->flag, $decided[0]->keepRaw, $now, $connection->user), $files));
	}

	/**
	 * Records the verified copy, or names the member's file whose sidecar the browser still has to write, whatever the request that finds it: its record then says so, which keeps the picture in Immich and tells a later run, and no flag row passes for a decision in Nextcloud (IMMICH-008.28, .29).
	 * @param list<File> $files the members' files in member order
	 * @param list<string> $motionIds
	 * @return array{awaitsSidecar?: int, replacesSidecar?: array{fileId: int, etag: string, size: int|float}}
	 */
	private function settle(Connection $connection, CopyPicture $picture, Folder $folder, array $files, array $motionIds, RequestedSidecar $sidecar, bool $placedNow): array {
		$ids = array_map(static fn (CopyMember $member): string => (string)$member->assetId, $picture->members);
		$earlier = $this->records->find($connection->user, $connection->id, $ids);
		$owed = array_filter($files, static fn (File $file, int $index): bool => ($earlier[$ids[$index]] ?? null)?->isAwaitingFor($file->getId()) === true, ARRAY_FILTER_USE_BOTH);
		$index = array_key_first($owed) ?? ($sidecar->follows ? 0 : null);
		if ($index !== null) {
			$isOwed = $owed !== [];
			$file = $files[$index];
			$awaited = $this->following->awaited($connection, $ids, $folder, $file, $sidecar, $placedNow, $isOwed);
			if ($awaited !== null) {
				$this->record($connection, $picture, [$index => $file], $motionIds, CopyRecord::AWAITS_SIDECAR);
				return $awaited;
			}
			if (($sidecar->written ?? $isOwed) && !$this->following->isDecidedHere($connection, $ids, $file)) {
				$this->carryFlag($connection, $ids, $sidecar->follows ? $files : [$file]);
			}
		}
		$this->record($connection, $picture, $files, $motionIds, self::memberCount($ids, $motionIds));
		return [];
	}

	/**
	 * How many assets the picture has, its motion parts among them.
	 * @param list<string> $ids
	 * @param list<string> $motionIds
	 */
	private static function memberCount(array $ids, array $motionIds): int {
		return count(array_unique([...$ids, ...$motionIds]));
	}

	/**
	 * Records the copies of the members with a file for the removal from Immich, `$count` the assets it needs; a motion part left out counts as a member without a record, so the picture stays there (IMMICH-009.1, .21).
	 * @param array<int, File> $files the members' files by member index
	 * @param list<string> $motionIds
	 */
	private function record(Connection $connection, CopyPicture $picture, array $files, array $motionIds, int $count): void {
		$pictureId = (string)$picture->members[0]->assetId;
		$records = [];
		foreach ($files as $index => $file) {
			$member = $picture->members[$index] ?? throw new \LogicException('a verified file has no member');
			$records[] = new CopyRecord((string)$member->assetId, $pictureId, $count, $file->getId(), $member->size, $member->checksum, $file->getEtag(), in_array($member->assetId, $motionIds, true));
		}
		$this->records->put($connection->user, $connection->id, $records, $this->time->getTime());
	}

	/**
	 * The members' files already at the picture's names, which hold the same originals.
	 * @return list<File>
	 */
	private static function memberFiles(Folder $folder, CopyPicture $picture, ?int $suffix): array {
		return array_map(static function (CopyMember $member) use ($folder, $picture, $suffix): File {
			$node = $folder->get($picture->fileName($member->extension, $suffix));
			return $node instanceof File ? $node : throw new \LogicException('an identical member is no file');
		}, $picture->members);
	}
}
