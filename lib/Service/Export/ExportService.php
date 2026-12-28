<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\Node;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Stores an exported copy as a new file and never writes into one that is there (EDIT-008.7, ADR 0124). */
final class ExportService {
	private const string LOCK_KEY = 'honeycomb/export/';
	private const int LOCK_WAIT_SECONDS = 10;
	/** How many names are tried while other files keep taking them. */
	private const int MAX_NAMES = 100;
	private const string JPEG_START = "\xFF\xD8\xFF";
	private const int NEEDED_PERMISSIONS = Constants::PERMISSION_CREATE | Constants::PERMISSION_UPDATE;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $folders,
		private RawNames $rawNames,
		private UserJobLock $lock,
		private LockWait $lockWait,
		private TrashNameSpacing $spacing,
		private FileAudit $audit,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Stores the uploaded JPEG in the folder under the name, or its next free counter.
	 * @param string $uploadedPath the upload's temporary file
	 * @throws InvalidRequestException for a path that leaves the user's files
	 * @throws InvalidExportNameException for a name that cannot be used
	 * @throws FolderNotFoundException for a foreign, vanished or non-folder path
	 * @throws FolderNotReadableException when the user may not read the folder
	 * @throws FolderNotWritableException when the user may not create files in it
	 * @throws NotAJpegException for other bytes than a JPEG's
	 * @throws NoSpaceForExportException when the storage has no room
	 * @throws NameOfRawException when the copy would pair with a RAW
	 */
	public function store(IUser $user, string $folder, string $name, string $uploadedPath): ExportedFile {
		$path = RelativePath::fromFolderRequest($folder);
		ExportName::checked($name);
		$target = $this->folders->folder($user, $path->absolute());
		$this->checkWritable($target, $name);
		$stream = $this->jpeg($uploadedPath);
		try {
			$bytes = fstat($stream)['size'] ?? 0;
			$free = $target->getFreeSpace();
			if ($free >= 0 && $bytes > $free) {
				throw new NoSpaceForExportException('The storage has no room for the copy');
			}
			$copy = $this->lock->run(self::LOCK_KEY . $target->getId(), fn (): File => $this->create($user, $path, $target, $name, $stream, $bytes));
		} finally {
			/** @psalm-suppress RedundantConditionGivenDocblockType Nextcloud closes the stream it has written. */
			if (is_resource($stream)) {
				fclose($stream);
			}
		}
		$this->audit->record(AuditAction::Export, $user->getUID(), $copy->getId(), 'exported', [FileAudit::TARGET_FOLDER_ID => $target->getId()]);
		return new ExportedFile($copy->getId(), $copy->getEtag(), rtrim($path->absolute(), '/') . '/' . $copy->getName(), $copy->getName());
	}

	/** Refuses a folder that takes no new file, or takes one but not its bytes, and a name the server forbids. */
	private function checkWritable(Folder $folder, string $name): void {
		// The node of a share's root claims more than the share gives; its storage does not.
		$permissions = $folder->getStorage()->getPermissions($folder->getInternalPath());
		if (!$folder->isCreatable() || ($permissions & self::NEEDED_PERMISSIONS) !== self::NEEDED_PERMISSIONS) {
			throw new FolderNotWritableException('No new file may be written into the folder');
		}
		try {
			$folder->verifyPath($name);
		} catch (InvalidPathException $e) {
			throw new InvalidExportNameException('The server forbids the name', 0, $e);
		}
	}

	/**
	 * The upload as a stream, once its first bytes are a JPEG's.
	 * @return resource
	 * @psalm-suppress ForbiddenCode The upload's temporary file, not a user file.
	 */
	private function jpeg(string $uploadedPath) {
		$stream = @fopen($uploadedPath, 'rb');
		if ($stream === false) {
			throw new GenericFileException('The upload could not be read');
		}
		if (fread($stream, strlen(self::JPEG_START)) !== self::JPEG_START) {
			fclose($stream);
			throw new NotAJpegException('The upload is no JPEG');
		}
		return $stream;
	}

	/**
	 * Creates an empty file under the first free name that no RAW has and writes into that one only.
	 * @param resource $stream
	 */
	private function create(IUser $user, RelativePath $path, Folder $folder, string $name, $stream, int $bytes): File {
		$nodes = $folder->getDirectoryListing();
		$taken = array_values(array_map(static fn (Node $node): string => $node->getName(), $nodes));
		$raws = $this->rawNames->around($user, $path, $nodes);
		if (ExportName::pairs($name, $raws) && !ExportName::isTaken($name, $taken)) {
			throw new NameOfRawException('The copy would pair with a RAW');
		}
		for ($try = 0; $try < self::MAX_NAMES; $try++) {
			$free = ExportName::free($name, $taken, $raws);
			$taken[] = $free;
			if ($folder->nodeExists($free)) {
				continue;
			}
			$file = $this->emptyFile($folder, $free);
			// Without content newFile only touches a file that appeared meanwhile; its bytes are somebody else's.
			if ((int)$file->getSize() !== 0) {
				continue;
			}
			$this->write($user, $folder, $file, $stream, $bytes);
			return $file;
		}
		throw new GenericFileException('Other files took every name tried');
	}

	private function emptyFile(Folder $folder, string $name): File {
		try {
			return $folder->newFile($name);
		} catch (NotPermittedException $e) {
			throw new FolderNotWritableException('The storage refused the new file', 0, $e);
		}
	}

	/**
	 * Writes the bytes into the file just created, which goes again when they do not all arrive.
	 * @param resource $stream
	 */
	private function write(IUser $user, Folder $folder, File $file, $stream, int $bytes): void {
		$fileId = $file->getId();
		$name = $file->getName();
		try {
			$this->lockWait->run(self::LOCK_WAIT_SECONDS, static function () use ($file, $stream): void {
				rewind($stream);
				$file->putContent($stream);
			});
			if ((int)$file->getSize() !== $bytes) {
				throw new GenericFileException('Only a part of the copy was stored');
			}
		} catch (\Throwable $e) {
			$this->remove($user, $folder, $name, $fileId);
			throw $e instanceof NotEnoughSpaceException ? new NoSpaceForExportException('The storage filled up', 0, $e) : $e;
		}
	}

	/** Removes the file this request created, unless the name belongs to another file by now. */
	private function remove(IUser $user, Folder $folder, string $name, int $fileId): void {
		try {
			$file = $folder->nodeExists($name) ? $folder->get($name) : null;
			if ($file?->getId() !== $fileId) {
				return;
			}
			$this->spacing->trash($user->getUID(), $file, fn (): mixed => $this->lockWait->run(self::LOCK_WAIT_SECONDS, $file->delete(...)));
			$this->audit->record(AuditAction::Trash, $user->getUID(), $fileId, 'trashed');
		} catch (\Throwable $e) {
			$this->audit->record(AuditAction::Trash, $user->getUID(), $fileId, 'failed');
			// Its message may name the folder's path.
			$this->logger->warning('A half-written export could not be removed', ['fileId' => $fileId, 'reason' => $e::class]);
		}
	}
}
