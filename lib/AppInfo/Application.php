<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\AppInfo;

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
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\Files\Events\Node\NodeWrittenEvent;
use OCP\FilesMetadata\Event\MetadataBackgroundEvent;
use OCP\FilesMetadata\Event\MetadataLiveEvent;
use OCP\User\Events\UserDeletedEvent;

/** @psalm-suppress UnusedClass Nextcloud loads it by the namespace in info.xml. */
final class Application extends App implements IBootstrap {
	public const APP_ID = 'honeycomb';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct() {
		parent::__construct(self::APP_ID);
	}

	#[\Override]
	public function register(IRegistrationContext $context): void {
		$context->registerServiceAlias(JpegDecoder::class, OcpJpegDecoder::class);
		$context->registerServiceAlias(FileRowCarryOver::class, AtomicFileRowCarryOver::class);
		$context->registerServiceAlias(FlagStore::class, FlagMapper::class);
		$context->registerServiceAlias(PositionStore::class, PositionMapper::class);
		$context->registerServiceAlias(SeriesStore::class, SeriesMapper::class);
		$context->registerServiceAlias(StatsStore::class, StatsMapper::class);
		$context->registerServiceAlias(TagStore::class, TagMapper::class);
		$context->registerServiceAlias(QualityStore::class, QualityMapper::class);
		$context->registerServiceAlias(FolderSummaryStore::class, FolderSummaryMapper::class);
		$context->registerServiceAlias(FolderDoneStore::class, FolderDoneMapper::class);
		$context->registerServiceAlias(TrashBinItems::class, FilesTrashbinItems::class);
		$context->registerServiceAlias(LibraryFiles::class, FileCacheLibrary::class);
		$context->registerServiceAlias(LibraryHashes::class, FileCacheHashes::class);
		$context->registerServiceAlias(AppData::class, AppDataMapper::class);
		$context->registerServiceAlias(AppRemoval::class, AppRemovalMapper::class);
		$context->registerServiceAlias(OrphanedTrashJobs::class, AppDataOrphanedTrashJobs::class);
		$context->registerServiceAlias(RejectsTrashRuns::class, AppDataRejectsTrashRuns::class);
		$context->registerServiceAlias(VisualHashStore::class, VisualHashMapper::class);
		$context->registerServiceAlias(XmpCacheStore::class, XmpCacheMapper::class);
		$context->registerServiceAlias(ExistingFiles::class, FileCacheLookup::class);
		$context->registerServiceAlias(PicturesBelow::class, FileCachePictures::class);
		$context->registerServiceAlias(ListedFiles::class, FileCacheListing::class);
		$context->registerServiceAlias(FolderChildren::class, FileCacheChildren::class);
		$context->registerServiceAlias(StorageTimes::class, FileCacheStorageTimes::class);
		$context->registerServiceAlias(SearchRows::class, FileCacheSearch::class);
		$context->registerServiceAlias(Pause::class, SystemPause::class);
		$context->registerServiceAlias(OpenTransactions::class, DatabaseTransactions::class);
		$context->registerServiceAlias(PreviewLock::class, CorePreviewLock::class);
		$context->registerServiceAlias(LocalFiles::class, PhpLocalFiles::class);
		$context->registerServiceAlias(WriteCounter::class, ImmichWriteStats::class);
		$context->registerServiceAlias(ImmichDecisionStore::class, ImmichDecisionMapper::class);
		$context->registerServiceAlias(ClassificationStore::class, ClassificationMapper::class);
		$context->registerServiceAlias(ImmichPositionStore::class, ImmichPositionMapper::class);
		$context->registerServiceAlias(ImmichRetiredStore::class, ImmichRetiredMapper::class);
		$context->registerServiceAlias(AlbumDoneStore::class, AlbumDoneMapper::class);
		$context->registerServiceAlias(ImmichConnectionRows::class, ImmichConnectionRowsMapper::class);
		$context->registerServiceAlias(ContentHashStore::class, ContentHashMapper::class);
		$context->registerServiceAlias(HashFailureStore::class, HashFailureMapper::class);
		$context->registerServiceAlias(DuplicateDismissalStore::class, DuplicateDismissalMapper::class);
		$context->registerServiceAlias(FolderKindStore::class, FolderKindMapper::class);
		$context->registerServiceAlias(KeptCopies::class, CopyRemovalCheck::class);
		$context->registerServiceAlias(VersionHistories::class, DigikamHistory::class);
		$context->registerServiceAlias(PairingLists::class, SettingsService::class);
		$context->registerServiceAlias(PairRuleStore::class, PairRuleMapper::class);
		$context->registerServiceAlias(CleanupLogStore::class, CleanupLogMapper::class);
		$context->registerServiceAlias(CopyRecordStore::class, ImmichCopyMapper::class);
		$context->registerServiceAlias(CopyJobStore::class, CopyJobMapper::class);
		$context->registerServiceAlias(PreviewPixels::class, GdPreviewPixels::class);
		$context->registerServiceAlias(HashSource::class, PreviewHashSource::class);
		$context->registerServiceAlias(ScanStore::class, SelectionFoldersMapper::class);
		$context->registerServiceAlias(TagQueue::class, TagQueueMapper::class);
		$context->registerServiceAlias(PhotoSidecars::class, NodePhotoSidecars::class);
		$context->registerServiceAlias(ServerRunStore::class, ServerRunMapper::class);
		$context->registerServiceAlias(ReadAheadStore::class, ReadAheadMapper::class);
		$context->registerServiceAlias(UserWork::class, WorkingRuns::class);
		$context->registerServiceAlias(ScanListing::class, LibraryListing::class);
		$context->registerServiceAlias(PhotoReader::class, NodePhotoReader::class);
		$context->registerServiceAlias(CandidateFolders::class, Candidates::class);
		$context->registerServiceAlias(OriginalReader::class, NodeOriginalReader::class);
		$context->registerServiceAlias(FolderTrasher::class, NodeFolderTrasher::class);
		$context->registerServiceAlias(ReleasedFolders::class, ResolvedFolders::class);
		$context->registerEventListener(UserDeletedEvent::class, ForgetDeletedUser::class);
		$context->registerEventListener(NodeWrittenEvent::class, RenderWrittenPhotos::class);
		$context->registerEventListener(MetadataLiveEvent::class, WriteRawExif::class);
		$context->registerEventListener(MetadataBackgroundEvent::class, WriteRawExif::class);
		$context->registerPreviewProvider(RawPreviewProvider::class, RawPreviewProvider::MIME_TYPE_REGEX);
	}

	#[\Override]
	public function boot(IBootContext $context): void {
	}
}
