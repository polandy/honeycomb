<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Export;

use OCA\Honeycomb\Service\Export\ExportService;
use OCA\Honeycomb\Service\Export\RawNames;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\InvalidPathException;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use PHPUnit\Framework\MockObject\Stub;
use Psr\Log\LoggerInterface;

/** `/Photos` as the server keeps it: `newFile` on a taken name answers the file that is there, and a write to a file this request did not create fails the test. */
trait ExportFixture {
	use FakeFiles;
	use RecordsAudit;
	use SpacesTrashNames;

	private const string FOLDER = '/Photos';
	private const int FOLDER_ID = 77;
	private const string JPEG = "\xFF\xD8\xFF\xE0 a picture \xFF\xD9";

	/** @var array<string, array{id: int, bytes: string, version: int}> the files of the folder by name */
	private array $stored = [];
	/** @var list<int> the files `newFile` created */
	private array $created = [];
	/** @var list<int> */
	private array $deleted = [];
	/** @var list<string> the guarded calls that must never happen */
	private array $forbidden = [];
	/** @var (\Closure(string): void)|null What happens right before `newFile` runs, given the name asked for. */
	private ?\Closure $beforeCreate = null;
	/** What a write does in place of storing the bytes, given the file's name and its bytes. */
	private ?\Closure $onWrite = null;
	private ?\Throwable $createFailure = null;
	private ?\Throwable $deleteFailure = null;
	private bool $creatable = true;
	private int $storagePermissions = Constants::PERMISSION_ALL;
	private int|float $free = FileInfo::SPACE_UNLIMITED;
	private int $nextId = 500;
	private ?string $refusedName = null;
	private ?FakeLocks $locks = null;
	/** The user's stored settings. */
	private string $settings = '{}';
	/** @var list<string> the uploads to remove */
	private array $uploads = [];

	private function locks(): FakeLocks {
		return $this->locks ??= new FakeLocks();
	}

	/** @param array<string, Node|\Throwable> $more other nodes of the user's files */
	private function service(array $more = []): ExportService {
		$wait = new LockWait(new FakeClock());
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'settings' ? $this->settings : $default);
		$folders = new UserFolderResolver($this->rootWith([self::FOLDER => $this->photos(), ...$more]));
		return new ExportService($folders, new RawNames(new SettingsService($config), $folders), new UserJobLock($this->locks(), $wait, new FakeTransactions(), $this->createStub(LoggerInterface::class)), $wait, $this->trashSpacing(), $this->fileAudit(), $this->recorder());
	}

	/** The upload's temporary file with the bytes. */
	private function uploaded(string $bytes = self::JPEG): string {
		$path = tempnam(sys_get_temp_dir(), 'honeycomb-export');
		if ($path === false) {
			throw new \RuntimeException('No temporary file');
		}
		(new \SplFileObject($path, 'wb'))->fwrite($bytes);
		return $this->uploads[] = $path;
	}

	/** @psalm-suppress ForbiddenCode The test's own temporary files. */
	#[\Override]
	protected function tearDown(): void {
		array_map(unlink(...), $this->uploads);
		parent::tearDown();
	}

	/** Puts a file of somebody else into the folder. */
	private function put(string $name, string $bytes = 'theirs'): int {
		$id = $this->nextId++;
		$this->stored[$name] = ['id' => $id, 'bytes' => $bytes, 'version' => 1];
		return $id;
	}

	private function photos(): Folder&Stub {
		$storage = $this->createStub(IStorage::class);
		$storage->method('getPermissions')->willReturnCallback(fn (): int => $this->storagePermissions);
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER_ID);
		$folder->method('getPath')->willReturn(self::USER_ROOT . self::FOLDER);
		$folder->method('getInternalPath')->willReturn('files' . self::FOLDER);
		$folder->method('getStorage')->willReturn($storage);
		$folder->method('isReadable')->willReturn(true);
		$folder->method('isCreatable')->willReturnCallback(fn (): bool => $this->creatable);
		$folder->method('getFreeSpace')->willReturnCallback(fn (): int|float => $this->free);
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => array_map($this->node(...), array_map(strval(...), array_keys($this->stored))));
		$folder->method('nodeExists')->willReturnCallback(fn (string $name): bool => isset($this->stored[$name]));
		$folder->method('get')->willReturnCallback(fn (string $name): File => isset($this->stored[$name]) ? $this->node($name) : throw new NotFoundException($name));
		$folder->method('verifyPath')->willReturnCallback(function (string $name): void {
			if ($name === $this->refusedName) {
				throw new InvalidPathException($name);
			}
		});
		$folder->method('newFile')->willReturnCallback(function (string $name, mixed $content = null): File {
			$this->assertNotSame([], $this->locks()->held, 'A file was created without the folder\'s lock.');
			if ($content !== null) {
				$this->forbidden[] = "newFile $name with content";
			}
			if ($this->beforeCreate !== null) {
				($this->beforeCreate)($name);
			}
			if ($this->createFailure !== null) {
				throw $this->createFailure;
			}
			if (!isset($this->stored[$name])) {
				$this->created[] = $this->put($name, '');
			}
			return $this->node($name);
		});
		return $folder;
	}

	/** The file of the name as it is now; it keeps its id when the name goes to another file. */
	private function node(string $name): File&Stub {
		$id = $this->stored[$name]['id'];
		$own = function (string $call) use ($id, $name): void {
			if (!in_array($id, $this->created, true)) {
				$this->forbidden[] = "$call $name";
			}
		};
		$now = fn (): array => $this->stored[$name]['id'] === $id ? $this->stored[$name] : throw new NotFoundException($name);
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn($name);
		$file->method('getStorage')->willReturn($this->createStub(IStorage::class));
		$file->method('getPath')->willReturn(self::USER_ROOT . self::FOLDER . "/$name");
		$file->method('getSize')->willReturnCallback(static fn (): int => strlen($now()['bytes']));
		$file->method('getEtag')->willReturnCallback(static fn (): string => "etag-$id-" . $now()['version']);
		$file->method('putContent')->willReturnCallback(function (mixed $data) use ($name, $own): void {
			$own('putContent');
			$bytes = is_resource($data) ? (string)stream_get_contents($data) : '';
			if ($this->onWrite !== null) {
				($this->onWrite)($name, $bytes);
				return;
			}
			$this->write($name, $bytes);
		});
		$file->method('fopen')->willReturnCallback(function (string $mode) use ($name): never {
			$this->forbidden[] = "fopen $mode $name";
			throw new \LogicException('An export opened a file of the user.');
		});
		$file->method('move')->willReturnCallback(function () use ($name): never {
			$this->forbidden[] = "move $name";
			throw new \LogicException('An export moved a file.');
		});
		$file->method('delete')->willReturnCallback(function () use ($id, $name, $own): void {
			$own('delete');
			if ($this->deleteFailure !== null) {
				throw $this->deleteFailure;
			}
			unset($this->stored[$name]);
			$this->deleted[] = $id;
		});
		return $file;
	}

	/** Stores the bytes as the file's content. */
	private function write(string $name, string $bytes): void {
		$this->stored[$name]['bytes'] = $bytes;
		$this->stored[$name]['version']++;
	}

	/** @return array<string, string> the bytes of the folder's files by name */
	private function contents(): array {
		return array_map(static fn (array $file): string => $file['bytes'], $this->stored);
	}
}
