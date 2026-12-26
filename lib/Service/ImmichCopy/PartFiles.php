<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotEnoughSpaceException;
use Psr\Log\LoggerInterface;

/** The hidden `.<name>.honeycomb-part` files of one picture's copy: streamed and verified, renamed together, or all moved to the trash bin (IMMICH-008.12). */
final class PartFiles {
	/** Ends a part's name; Nextcloud refuses names ending in `.part` (`forbidden_filename_extensions`). */
	public const SUFFIX = '.honeycomb-part';

	/** @var array<string, File> final name → its part */
	private array $parts = [];
	/** @var list<File> the files already renamed to their final name */
	private array $renamed = [];

	public function __construct(
		private Folder $folder,
		private string $userId,
		private TrashNameSpacing $spacing,
		private FileAudit $audit,
		private LoggerInterface $logger,
	) {
	}

	/** The hidden name a file has until it is verified. */
	public static function partName(string $name): string {
		return '.' . $name . self::SUFFIX;
	}

	/**
	 * Streams the original into the part of `$name`, its size and SHA-1 counted on the way, and checks both against Immich's.
	 * @param resource $original
	 * @throws CopyFailedException for a size or checksum that differs, or no space
	 */
	public function stream($original, string $name, CopyMember $member): void {
		$part = $this->create($name, '');
		$count = new StreamCount();
		try {
			CountingFilter::attach($original, $count);
			$part->putContent($original);
		} catch (NotEnoughSpaceException $full) {
			throw new CopyFailedException(CopyFailure::NoSpace, "no space for $name", $full);
		} finally {
			/** @psalm-suppress RedundantConditionGivenDocblockType Nextcloud closes a stream it copied; one a failure left open closes here. */
			if (is_resource($original)) {
				fclose($original);
			}
		}
		if ($count->size !== $member->size) {
			throw new CopyFailedException(CopyFailure::Size, "$name has {$count->size} bytes, Immich says {$member->size}");
		}
		if ($count->checksum() !== $member->checksum) {
			throw new CopyFailedException(CopyFailure::Checksum, "$name differs from Immich's checksum");
		}
	}

	/** Writes the bytes into the part of `$name`. */
	public function write(string $name, string $bytes): void {
		$this->create($name, $bytes);
	}

	/**
	 * Gives every part its name at the suffix; one that fails puts the picture's renamed files in the trash bin too.
	 * @param \Closure(string): string $nameAt the final name of a file by its name without suffix
	 * @return list<File> the named files in the order they were written
	 */
	public function name(\Closure $nameAt): array {
		foreach ($this->parts as $name => $part) {
			$file = $part->move($this->folder->getPath() . '/' . $nameAt($name));
			unset($this->parts[$name]);
			if (!$file instanceof File) {
				throw new CopyFailedException(CopyFailure::NoPermission, "$name is no file after its rename");
			}
			$this->renamed[] = $file;
			$this->audit->record(AuditAction::ImmichCopy, $this->userId, $file->getId(), 'copied');
		}
		$renamed = $this->renamed;
		$this->renamed = [];
		return $renamed;
	}

	/** Moves every part and every file already renamed to the trash bin; one that resists is logged and left. */
	public function discard(): void {
		foreach ([...array_values($this->parts), ...$this->renamed] as $node) {
			$this->trash($node);
		}
		$this->parts = [];
		$this->renamed = [];
	}

	/** A new part for `$name`; a part a broken earlier copy left behind goes to the trash bin first (IMMICH-008.15). */
	private function create(string $name, string $bytes): File {
		$partName = self::partName($name);
		if ($this->folder->nodeExists($partName)) {
			$this->trash($this->folder->get($partName));
		}
		try {
			return $this->parts[$name] = $this->folder->newFile($partName, $bytes);
		} catch (NotEnoughSpaceException $full) {
			throw new CopyFailedException(CopyFailure::NoSpace, "no space for $name", $full);
		}
	}

	/** Moves the node to the trash bin; one that resists is logged and left. */
	private function trash(Node $node): void {
		$id = $node->getId();
		try {
			$this->spacing->trash($this->userId, $node, $node->delete(...));
			$this->audit->record(AuditAction::Trash, $this->userId, $id, 'trashed');
		} catch (\Exception $e) {
			$this->audit->record(AuditAction::Trash, $this->userId, $id, 'failed');
			$this->logger->warning('A part of an Immich copy could not be moved to the trash bin', ['exception' => $e]);
		}
	}
}
