<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich\Copy;

use OCA\Honeycomb\Immich\ImmichClient;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotEnoughSpaceException;
use Psr\Log\LoggerInterface;

/** The hidden `.<name>.honeycomb-part` files of one picture's copy: streamed and verified, renamed together, or all moved to the trash bin (IMMICH-008.12). */
final class PartFiles {
	/** @var array<string, File> final name → its part */
	private array $parts = [];
	/** @var list<File> the files already renamed to their final name */
	private array $renamed = [];

	public function __construct(
		private Folder $folder,
		private LoggerInterface $logger,
	) {
	}

	/** Ends a part's name; Nextcloud refuses names ending in `.part` (`forbidden_filename_extensions`). */
	public const SUFFIX = '.honeycomb-part';

	/** The hidden name a file has until it is verified. */
	public static function partName(string $name): string {
		return '.' . $name . self::SUFFIX;
	}

	/**
	 * Streams the original into the part of `$name`, its size and SHA-1 counted on the way, and checks both against Immich's.
	 * @param resource $original
	 * @throws CopyFailedException for a size or checksum that differs, a stream that breaks or no space
	 */
	public function stream($original, string $name, CopyMember $member): void {
		$part = $this->create($name, '');
		/** @psalm-suppress WeakHash Immich's checksum is the SHA-1 of the original. */
		$hash = hash_init('sha1');
		$size = 0;
		try {
			$out = $part->fopen('w');
			if ($out === false) {
				throw new CopyFailedException(CopyFailure::NoPermission, "the part of $name cannot be opened");
			}
			try {
				while (!feof($original) && $size <= $member->size) {
					$chunk = fread($original, ImmichClient::CHUNK);
					if ($chunk === false) {
						throw new CopyFailedException(CopyFailure::NoAnswer, "the original of $name broke off");
					}
					hash_update($hash, $chunk);
					$size += strlen($chunk);
					if (fwrite($out, $chunk) !== strlen($chunk)) {
						throw new CopyFailedException(CopyFailure::NoSpace, "the part of $name took not every byte");
					}
				}
			} finally {
				fclose($out);
			}
		} catch (NotEnoughSpaceException $full) {
			throw new CopyFailedException(CopyFailure::NoSpace, "no space for $name", $full);
		} finally {
			fclose($original);
		}
		if ($size !== $member->size) {
			throw new CopyFailedException(CopyFailure::Size, "$name has $size bytes, Immich says {$member->size}");
		}
		if (base64_encode(hash_final($hash, true)) !== $member->checksum) {
			throw new CopyFailedException(CopyFailure::Checksum, "$name differs from Immich's checksum");
		}
	}

	/** Writes the bytes into the part of `$name`. */
	public function write(string $name, string $bytes): void {
		$this->create($name, $bytes);
	}

	/**
	 * Renames every part to its name at the suffix; one that fails puts the picture's renamed files in the trash bin too.
	 * @param \Closure(string): string $nameAt the final name of a file by its name without suffix
	 * @return list<File> the renamed files in the order they were written
	 */
	public function rename(\Closure $nameAt): array {
		foreach ($this->parts as $name => $part) {
			$file = $part->move($this->folder->getPath() . '/' . $nameAt($name));
			unset($this->parts[$name]);
			if (!$file instanceof File) {
				throw new CopyFailedException(CopyFailure::NoPermission, "$name is no file after its rename");
			}
			$this->renamed[] = $file;
		}
		$renamed = $this->renamed;
		$this->renamed = [];
		return $renamed;
	}

	/** Moves every part and every file already renamed to the trash bin; one that resists is logged and left. */
	public function discard(): void {
		foreach ([...array_values($this->parts), ...$this->renamed] as $node) {
			try {
				$node->delete();
			} catch (\Exception $e) {
				$this->logger->warning('A part of an Immich copy could not be moved to the trash bin', ['exception' => $e]);
			}
		}
		$this->parts = [];
		$this->renamed = [];
	}

	/** A new part for `$name`; a part a broken earlier copy left behind goes to the trash bin first (IMMICH-008.15). */
	private function create(string $name, string $bytes): File {
		$partName = self::partName($name);
		if ($this->folder->nodeExists($partName)) {
			$this->folder->get($partName)->delete();
		}
		try {
			return $this->parts[$name] = $this->folder->newFile($partName, $bytes);
		} catch (NotEnoughSpaceException $full) {
			throw new CopyFailedException(CopyFailure::NoSpace, "no space for $name", $full);
		}
	}
}
