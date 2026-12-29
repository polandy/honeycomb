<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\LookalikeFolders;
use OCA\Honeycomb\Service\Duplicates\Lookalikes;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Duplicates\PhotoCopyFinder;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\HashFailedException;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeKeptCopies;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeLibraryHashes;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakeReleasedFolders;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;
use OCP\IUser;
use PHPUnit\Framework\MockObject\Stub;

/** A library root `/Photos` with a trip folder, its subfolder, siblings, parent and other folders, for the look-up of DUPLICATES-009. */
trait LookalikesFixture {
	use FakeFiles;

	/** The folders by path below the user's files, `/Photos` the library root. */
	private const array FOLDERS = [
		'/Photos' => 500,
		'/Photos/2024' => 510,
		'/Photos/2024/Trip' => 511,
		'/Photos/2024/Trip/Picks' => 512,
		'/Photos/2024/Hike' => 513,
		'/Photos/2024/Hike/Deep' => 514,
		'/Photos/2024/Shared' => 515,
		'/Photos/2024/Locked' => 516,
		'/Photos/2024/Slideshow' => 517,
		'/Photos/2023' => 520,
		'/Photos/Backup' => 530,
	];
	private const string SHA = '1111111111111111111111111111111111111111111111111111111111111111';
	/** Only photos with a lower file id get a node, so a benchmark of 100,000 rows builds no stub per row. */
	private const int SHOWN_BELOW = 100;
	private const string ZERO = '0000000000000000';

	private FakeLibraryFiles $files;
	private FakeContentHashStore $contentHashes;
	private FakeVisualHashStore $visualHashes;
	private FakeDuplicateDismissalStore $dismissals;
	private FakeFolderKindStore $kinds;
	private FakeReleasedFolders $released;
	private FakeFolderDoneStore $done;
	private FakeKeptCopies $kept;
	private DuplicateFinder $library;
	private FakeLibraryHashes $libraryHashes;
	/** @var array<int, IFilesMetadata> */
	private array $metadata = [];
	/** @var list<list<int>> The file ids of each metadata request. */
	private array $metadataCalls = [];
	/** @var list<string> Folders the user may not read. */
	private array $unreadable = [];
	/** The configured library roots as the user setting stores them. */
	private string $roots = '["/Photos"]';
	/** @var list<int> Photos the user may not read. */
	private array $unreadablePhotos = [];
	/** @var list<string> Folders on a share. */
	private array $shared = [];
	/** @var array<int, string> The SHA-256 the spot hashing answers, by file id; a missing one fails. */
	private array $spotShas = [];
	/** @var list<int> The files the spot hashing read, in order. */
	private array $spotCalls = [];

	private function setUpLookalikes(): void {
		$this->files = new FakeLibraryFiles();
		foreach (self::FOLDERS as $path => $id) {
			if ($path !== '/Photos/2024/Shared') {
				$this->files->folders[] = new LibraryFolder($id, substr($path, strlen('/Photos')), "f$id", Constants::PERMISSION_ALL);
			}
		}
		$this->contentHashes = new FakeContentHashStore();
		$this->visualHashes = new FakeVisualHashStore();
		$this->dismissals = new FakeDuplicateDismissalStore();
		$this->kinds = new FakeFolderKindStore();
		$this->released = new FakeReleasedFolders();
		$this->done = new FakeFolderDoneStore();
		$this->kept = new FakeKeptCopies();
	}

	/** A photo in the folder `$parent`, with a stored content and visual hash of its current etag where given. */
	private function photo(int $fileId, int $parent, string $name, int $size = 100, ?string $sha = null, ?string $visual = null): void {
		$this->files->hashable[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => $name, 'size' => $size, 'etag' => "e$fileId"];
		if ($sha !== null) {
			$this->contentHashes->rows[$fileId] = new ContentHash($fileId, "e$fileId", $size, $sha);
		}
		if ($visual !== null) {
			$this->visualHashes->rows[$fileId] = new VisualHash($fileId, "e$fileId", 1, $visual);
		}
	}

	/** A visual hash `$bits` bits off the zero hash. */
	private static function bitsOff(int $bits): string {
		return sprintf('%016x', (1 << $bits) - 1);
	}

	/** The user's photo `$fileId`, as the controller resolves it. */
	private function photoNode(int $fileId): ?\OCP\Files\File {
		$folders = new UserPhotos(new UserFolderResolver($this->rootWith($this->nodes())));
		return $folders->photo($folders->userFolder($this->user()), $fileId);
	}

	private function lookalikes(): Lookalikes {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' ? $this->roots : $default,
		);
		$manager = $this->createStub(IFilesMetadataManager::class);
		$manager->method('getMetadataForFiles')->willReturnCallback(/** @param list<int> $fileIds */ function (array $fileIds): array {
			$this->metadataCalls[] = $fileIds;
			return array_intersect_key($this->metadata, array_flip($fileIds));
		});
		$folders = new UserFolderResolver($this->rootWith($this->nodes()));
		$settings = new SettingsService($config);
		$facts = new PhotoFacts($manager);
		$rules = new PairRules(new FakePairRuleStore(), $settings, $folders, new LibraryRootsGuard($settings), $this->kinds);
		$this->library = new DuplicateFinder($settings, new LibraryRoot($folders), $this->files, $this->contentHashes, $this->visualHashes, new FakeFlagStore(), new FakeXmpCacheStore(), $facts, $this->dismissals, $this->kinds, $rules);
		$this->libraryHashes = new FakeLibraryHashes($this->files, $this->contentHashes, $this->visualHashes);
		$finder = new PhotoCopyFinder($this->library, $this->libraryHashes, $this->dismissals, $rules);
		$photos = new UserPhotos($folders);
		return new Lookalikes($finder, $this->spot(), new LookalikeFolders($photos), $this->files, $this->visualHashes, $facts, $settings, $this->kinds, new FolderLocks($this->released), $this->done, $this->kept);
	}

	/**
	 * The folders of the fixture and a file node for every photo below `SHOWN_BELOW`, by path.
	 * @return array<string, \OCP\Files\Node>
	 */
	private function nodes(): array {
		/** @var array<string, Folder&Stub> $folders */
		$folders = [];
		foreach (self::FOLDERS as $path => $id) {
			$folders[$path] = $this->folder($path, !in_array($path, $this->unreadable, true), in_array($path, $this->shared, true) ? 'shared' : '', fileId: $id, parent: function () use (&$folders, $path): Folder {
				return $folders[dirname($path)] ?? $this->folder(dirname($path));
			});
		}
		foreach ($folders as $path => $folder) {
			$folder->method('getDirectoryListing')->willReturn(array_values(array_filter($folders, static fn (string $child): bool => dirname($child) === $path, ARRAY_FILTER_USE_KEY)));
		}
		$paths = array_flip(self::FOLDERS);
		$nodes = $folders;
		foreach (array_filter($this->files->hashable, static fn (array $file): bool => $file['fileId'] < self::SHOWN_BELOW) as $file) {
			$path = $paths[$file['parent']] . '/' . $file['name'];
			$nodes[$path] = $this->file($file['fileId'], $path, parent: $folders[$paths[$file['parent']]]);
			$nodes[$path]->method('isReadable')->willReturn(!in_array($file['fileId'], $this->unreadablePhotos, true));
		}
		return $nodes;
	}

	/** Content hashes on the spot from `$spotShas`, recording each file read. */
	private function spot(): HashSource {
		return new class($this->spotShas, $this->spotCalls) implements HashSource {
			/**
			 * @param array<int, string> $shas
			 * @param list<int> $calls
			 */
			public function __construct(
				private array $shas,
				private array &$calls,
			) {
			}

			#[\Override]
			public function content(IUser $user, int $fileId): ContentHash {
				$this->calls[] = $fileId;
				if (!isset($this->shas[$fileId])) {
					throw new HashFailedException("No hash of file $fileId");
				}
				return new ContentHash($fileId, "e$fileId", 100, $this->shas[$fileId]);
			}

			#[\Override]
			public function visual(IUser $user, int $fileId): VisualHash {
				throw new HashFailedException('The look-up computes no visual hash');
			}
		};
	}
}
