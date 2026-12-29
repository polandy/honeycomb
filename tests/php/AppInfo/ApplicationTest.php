<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\AppInfo;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Db\AlbumDoneMapper;
use OCA\Honeycomb\Db\AppDataMapper;
use OCA\Honeycomb\Db\AppRemovalMapper;
use OCA\Honeycomb\Db\AtomicFileRowCarryOver;
use OCA\Honeycomb\Db\ClassificationMapper;
use OCA\Honeycomb\Db\CleanupLogMapper;
use OCA\Honeycomb\Db\ContentHashMapper;
use OCA\Honeycomb\Db\CopyJobMapper;
use OCA\Honeycomb\Db\DuplicateDismissalMapper;
use OCA\Honeycomb\Db\FileCacheChildren;
use OCA\Honeycomb\Db\FileCacheHashes;
use OCA\Honeycomb\Db\FileCacheLibrary;
use OCA\Honeycomb\Db\FileCacheListing;
use OCA\Honeycomb\Db\FileCacheLookup;
use OCA\Honeycomb\Db\FileCachePictures;
use OCA\Honeycomb\Db\FileCacheSearch;
use OCA\Honeycomb\Db\FileCacheStorageTimes;
use OCA\Honeycomb\Db\FlagMapper;
use OCA\Honeycomb\Db\FolderDoneMapper;
use OCA\Honeycomb\Db\FolderKindMapper;
use OCA\Honeycomb\Db\FolderSummaryMapper;
use OCA\Honeycomb\Db\HashFailureMapper;
use OCA\Honeycomb\Db\ImmichConnectionRowsMapper;
use OCA\Honeycomb\Db\ImmichCopyMapper;
use OCA\Honeycomb\Db\ImmichDecisionMapper;
use OCA\Honeycomb\Db\ImmichPositionMapper;
use OCA\Honeycomb\Db\ImmichRetiredMapper;
use OCA\Honeycomb\Db\PairRuleMapper;
use OCA\Honeycomb\Db\PositionMapper;
use OCA\Honeycomb\Db\QualityMapper;
use OCA\Honeycomb\Db\SeriesMapper;
use OCA\Honeycomb\Db\StatsMapper;
use OCA\Honeycomb\Db\TagMapper;
use OCA\Honeycomb\Db\VisualHashMapper;
use OCA\Honeycomb\Db\XmpCacheMapper;
use OCA\Honeycomb\Domain\Store\AppData;
use OCA\Honeycomb\Domain\Store\AppRemoval;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCA\Honeycomb\Domain\Store\ExistingFiles;
use OCA\Honeycomb\Domain\Store\FileRowCarryOver;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\FolderChildren;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\FolderSummaryStore;
use OCA\Honeycomb\Domain\Store\HashFailureStore;
use OCA\Honeycomb\Domain\Store\KeptCopies;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\LibraryHashes;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;
use OCA\Honeycomb\Domain\Store\PairingLists;
use OCA\Honeycomb\Domain\Store\PairRuleStore;
use OCA\Honeycomb\Domain\Store\PicturesBelow;
use OCA\Honeycomb\Domain\Store\PositionStore;
use OCA\Honeycomb\Domain\Store\QualityStore;
use OCA\Honeycomb\Domain\Store\RejectsTrashRuns;
use OCA\Honeycomb\Domain\Store\ReleasedFolders;
use OCA\Honeycomb\Domain\Store\SearchRows;
use OCA\Honeycomb\Domain\Store\SeriesStore;
use OCA\Honeycomb\Domain\Store\StatsStore;
use OCA\Honeycomb\Domain\Store\StorageTimes;
use OCA\Honeycomb\Domain\Store\TagStore;
use OCA\Honeycomb\Domain\Store\TrashBinItems;
use OCA\Honeycomb\Domain\Store\VersionHistories;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\Store\XmpCacheStore;
use OCA\Honeycomb\Immich\AlbumDoneStore;
use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ImmichConnectionRows;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Immich\ImmichPositionStore;
use OCA\Honeycomb\Immich\ImmichRetiredStore;
use OCA\Honeycomb\Immich\LocalFiles;
use OCA\Honeycomb\Immich\PhpLocalFiles;
use OCA\Honeycomb\Immich\WriteCounter;
use OCA\Honeycomb\Listener\ForgetDeletedUser;
use OCA\Honeycomb\Listener\RenderWrittenPhotos;
use OCA\Honeycomb\Listener\WriteRawExif;
use OCA\Honeycomb\Preview\GdPreviewPixels;
use OCA\Honeycomb\Preview\JpegDecoder;
use OCA\Honeycomb\Preview\OcpJpegDecoder;
use OCA\Honeycomb\Preview\PreviewPixels;
use OCA\Honeycomb\Preview\RawPreviewProvider;
use OCA\Honeycomb\SelectionFolders\CandidateFolders;
use OCA\Honeycomb\SelectionFolders\Candidates;
use OCA\Honeycomb\SelectionFolders\FolderTrasher;
use OCA\Honeycomb\SelectionFolders\LibraryListing;
use OCA\Honeycomb\SelectionFolders\NodeFolderTrasher;
use OCA\Honeycomb\SelectionFolders\NodeOriginalReader;
use OCA\Honeycomb\SelectionFolders\NodePhotoReader;
use OCA\Honeycomb\SelectionFolders\NodePhotoSidecars;
use OCA\Honeycomb\SelectionFolders\OriginalReader;
use OCA\Honeycomb\SelectionFolders\PhotoReader;
use OCA\Honeycomb\SelectionFolders\PhotoSidecars;
use OCA\Honeycomb\SelectionFolders\ReadAheadMapper;
use OCA\Honeycomb\SelectionFolders\ReadAheadStore;
use OCA\Honeycomb\SelectionFolders\ResolvedFolders;
use OCA\Honeycomb\SelectionFolders\ScanListing;
use OCA\Honeycomb\SelectionFolders\ScanStore;
use OCA\Honeycomb\SelectionFolders\SelectionFoldersMapper;
use OCA\Honeycomb\SelectionFolders\ServerRunMapper;
use OCA\Honeycomb\SelectionFolders\ServerRunStore;
use OCA\Honeycomb\SelectionFolders\TagQueue;
use OCA\Honeycomb\SelectionFolders\TagQueueMapper;
use OCA\Honeycomb\SelectionFolders\UserWork;
use OCA\Honeycomb\SelectionFolders\WorkingRuns;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Hash\PreviewHashSource;
use OCA\Honeycomb\Service\Image\CorePreviewLock;
use OCA\Honeycomb\Service\Image\PreviewLock;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Stats\ImmichWriteStats;
use OCA\Honeycomb\Service\Support\DatabaseTransactions;
use OCA\Honeycomb\Service\Support\OpenTransactions;
use OCA\Honeycomb\Service\Support\Pause;
use OCA\Honeycomb\Service\Support\SystemPause;
use OCA\Honeycomb\Service\Trash\AppDataOrphanedTrashJobs;
use OCA\Honeycomb\Service\Trash\AppDataRejectsTrashRuns;
use OCA\Honeycomb\Service\Trash\CopyRemovalCheck;
use OCA\Honeycomb\Service\Trash\FilesTrashbinItems;
use OCA\Honeycomb\Service\Xmp\DigikamHistory;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\Files\Events\Node\NodeWrittenEvent;
use OCP\FilesMetadata\Event\MetadataBackgroundEvent;
use OCP\FilesMetadata\Event\MetadataLiveEvent;
use OCP\User\Events\UserDeletedEvent;
use PHPUnit\Framework\TestCase;

final class ApplicationTest extends TestCase {
	// spec: IMAGES-001.6
	public function testRegistersThePreviewProviderForRawFiles(): void {
		$context = $this->createMock(IRegistrationContext::class);
		$context->expects($this->once())->method('registerPreviewProvider')->with(RawPreviewProvider::class, RawPreviewProvider::MIME_TYPE_REGEX);
		$aliases = [];
		$context->method('registerServiceAlias')->willReturnCallback(static function (string $alias, string $target) use (&$aliases): void {
			$aliases[$alias] = $target;
		});

		(new \ReflectionClass(Application::class))->newInstanceWithoutConstructor()->register($context);

		$this->assertSame([JpegDecoder::class => OcpJpegDecoder::class, FileRowCarryOver::class => AtomicFileRowCarryOver::class, FlagStore::class => FlagMapper::class, PositionStore::class => PositionMapper::class, SeriesStore::class => SeriesMapper::class, StatsStore::class => StatsMapper::class, TagStore::class => TagMapper::class, QualityStore::class => QualityMapper::class, FolderSummaryStore::class => FolderSummaryMapper::class, FolderDoneStore::class => FolderDoneMapper::class, TrashBinItems::class => FilesTrashbinItems::class, LibraryFiles::class => FileCacheLibrary::class, LibraryHashes::class => FileCacheHashes::class, AppData::class => AppDataMapper::class, AppRemoval::class => AppRemovalMapper::class, OrphanedTrashJobs::class => AppDataOrphanedTrashJobs::class, RejectsTrashRuns::class => AppDataRejectsTrashRuns::class, VisualHashStore::class => VisualHashMapper::class, XmpCacheStore::class => XmpCacheMapper::class, ExistingFiles::class => FileCacheLookup::class, PicturesBelow::class => FileCachePictures::class, ListedFiles::class => FileCacheListing::class, FolderChildren::class => FileCacheChildren::class, StorageTimes::class => FileCacheStorageTimes::class, SearchRows::class => FileCacheSearch::class, Pause::class => SystemPause::class, OpenTransactions::class => DatabaseTransactions::class, PreviewLock::class => CorePreviewLock::class, LocalFiles::class => PhpLocalFiles::class, WriteCounter::class => ImmichWriteStats::class, ImmichDecisionStore::class => ImmichDecisionMapper::class, ClassificationStore::class => ClassificationMapper::class, ImmichPositionStore::class => ImmichPositionMapper::class, ImmichRetiredStore::class => ImmichRetiredMapper::class, AlbumDoneStore::class => AlbumDoneMapper::class, ImmichConnectionRows::class => ImmichConnectionRowsMapper::class, ContentHashStore::class => ContentHashMapper::class, HashFailureStore::class => HashFailureMapper::class, DuplicateDismissalStore::class => DuplicateDismissalMapper::class, FolderKindStore::class => FolderKindMapper::class, KeptCopies::class => CopyRemovalCheck::class, VersionHistories::class => DigikamHistory::class, PairingLists::class => SettingsService::class, PairRuleStore::class => PairRuleMapper::class, CleanupLogStore::class => CleanupLogMapper::class, CopyRecordStore::class => ImmichCopyMapper::class, CopyJobStore::class => CopyJobMapper::class, PreviewPixels::class => GdPreviewPixels::class, HashSource::class => PreviewHashSource::class, ScanStore::class => SelectionFoldersMapper::class, TagQueue::class => TagQueueMapper::class, PhotoSidecars::class => NodePhotoSidecars::class, ServerRunStore::class => ServerRunMapper::class, ReadAheadStore::class => ReadAheadMapper::class, UserWork::class => WorkingRuns::class, ScanListing::class => LibraryListing::class, PhotoReader::class => NodePhotoReader::class, CandidateFolders::class => Candidates::class, OriginalReader::class => NodeOriginalReader::class, FolderTrasher::class => NodeFolderTrasher::class, ReleasedFolders::class => ResolvedFolders::class], $aliases);
	}

	// spec: DECISIONS-002.13
	public function testForgetsTheRowsOfADeletedUser(): void {
		$this->assertContains([UserDeletedEvent::class, ForgetDeletedUser::class], $this->listeners());
	}

	// spec: IMAGES-001.16
	public function testRendersWrittenPhotosInTheBackground(): void {
		$this->assertContains([NodeWrittenEvent::class, RenderWrittenPhotos::class], $this->listeners());
	}

	// spec: LISTING-004.8
	public function testWritesTheRawExifWhenCoreGeneratesMetadata(): void {
		$this->assertContains([MetadataLiveEvent::class, WriteRawExif::class], $this->listeners());
		$this->assertContains([MetadataBackgroundEvent::class, WriteRawExif::class], $this->listeners());
	}

	/** @return list<array{string, string}> the event listeners the app registers, by event and listener class */
	private function listeners(): array {
		$listeners = [];
		$context = $this->createStub(IRegistrationContext::class);
		$context->method('registerEventListener')->willReturnCallback(static function (string $event, string $listener) use (&$listeners): void {
			$listeners[] = [$event, $listener];
		});

		(new \ReflectionClass(Application::class))->newInstanceWithoutConstructor()->register($context);
		return $listeners;
	}
}
