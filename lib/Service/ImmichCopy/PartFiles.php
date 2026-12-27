<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCP\Files\AlreadyExistsException;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotEnoughSpaceException;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** The hidden `.<name>.<token>.honeycomb-part` files of one picture's copy: streamed and verified, renamed together, or all moved to the trash bin (IMMICH-008.12). */
final class PartFiles {
	/** Ends a part's name; Nextcloud refuses names ending in `.part` (`forbidden_filename_extensions`). */
	public const SUFFIX = '.honeycomb-part';
	/** The length of the random token that keeps two requests' parts of one name apart. */
	public const int TOKEN_LENGTH = 8;
	/** Leaves room below the 255 bytes most storages allow for a name. */
	private const int MAX_BYTES = 250;
	/** The digits of the whole name's hash that keep two cut names apart. */
	private const int HASH_DIGITS = 8;

	/** @var array<string, File> final name → its part */
	private array $parts = [];
	/** @var list<File> the files already renamed to their final name */
	private array $renamed = [];
	/** @var list<string> the part names this request holds, so no other takes them for leftovers */
	private array $held = [];

	public function __construct(
		private Folder $folder,
		private string $userId,
		private TrashNameSpacing $spacing,
		private FileAudit $audit,
		private LoggerInterface $logger,
		private NameLock $names,
		private string $token,
	) {
	}

	/** The hidden name a file has until it is verified, a name too long cut at a whole character with its hash after it. */
	public static function partName(string $name, string $token): string {
		return self::partHead($name) . '.' . $token . self::SUFFIX;
	}

	private static function partHead(string $name): string {
		$room = self::MAX_BYTES - self::TOKEN_LENGTH - strlen(self::SUFFIX) - 2;
		if (strlen($name) <= $room) {
			return '.' . $name;
		}
		return '.' . mb_strcut($name, 0, $room - self::HASH_DIGITS - 1, 'UTF-8') . '~' . substr(hash('sha256', $name), 0, self::HASH_DIGITS);
	}

	/**
	 * Moves the parts broken earlier copies of these names left behind to the trash bin; a part a running request holds stays (IMMICH-008.15).
	 * @param list<string> $names
	 */
	public function clearLeftovers(array $names): void {
		// An older version left parts of the whole name, however long.
		$heads = implode('|', array_map(static fn (string $name): string => preg_quote(self::partHead($name), '/') . '|' . preg_quote('.' . $name, '/'), $names));
		$pattern = '/^(?:' . $heads . ')(?:\.[A-Za-z0-9]{' . self::TOKEN_LENGTH . '})?' . preg_quote(self::SUFFIX, '/') . '$/D';
		foreach ($this->folder->getDirectoryListing() as $node) {
			if (preg_match($pattern, $node->getName()) === 1 && !$this->names->isHeld($this->folder, $node->getName())) {
				$this->trash($node);
			}
		}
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
	 * @throws CopyFailedException when another file took a name meanwhile
	 */
	public function name(\Closure $nameAt): array {
		foreach ($this->parts as $name => $part) {
			$final = $nameAt($name);
			try {
				$file = $this->names->place($this->folder, $final, fn (): Node => $part->move($this->folder->getPath() . '/' . $final));
			} catch (AlreadyExistsException|LockedException $taken) {
				throw new CopyFailedException(CopyFailure::Name, "$final was taken meanwhile", $taken);
			}
			unset($this->parts[$name]);
			if (!$file instanceof File) {
				throw new CopyFailedException(CopyFailure::NoPermission, "$name is no file after its rename");
			}
			$this->renamed[] = $file;
			$this->audit->record(AuditAction::ImmichCopy, $this->userId, $file->getId(), 'copied');
		}
		$renamed = $this->renamed;
		$this->renamed = [];
		$this->letGo();
		return $renamed;
	}

	/** Moves every part and every file already renamed to the trash bin; one that resists is logged and left. */
	public function discard(): void {
		foreach ([...array_values($this->parts), ...$this->renamed] as $node) {
			$this->trash($node);
		}
		$this->parts = [];
		$this->renamed = [];
		$this->letGo();
	}

	private function letGo(): void {
		foreach ($this->held as $partName) {
			$this->names->release($this->folder, $partName);
		}
		$this->held = [];
	}

	/** A new part for `$name`, held until it has its name or is gone. */
	private function create(string $name, string $bytes): File {
		$partName = self::partName($name, $this->token);
		$this->names->hold($this->folder, $partName);
		$this->held[] = $partName;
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
