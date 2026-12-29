<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Lifecycle;

use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Domain\Store\CopyJobStore;
use OCA\Honeycomb\Domain\Store\CopyRecordStore;
use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\PairRuleStore;
use OCA\Honeycomb\Domain\Store\PositionStore;
use OCA\Honeycomb\Domain\Store\QualityStore;
use OCA\Honeycomb\Domain\Store\SeriesStore;
use OCA\Honeycomb\Domain\Store\StatsStore;
use OCA\Honeycomb\Domain\Store\TagStore;
use OCA\Honeycomb\Domain\Store\UserRowStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\Store\XmpCacheStore;
use OCA\Honeycomb\Immich\AlbumDoneStore;
use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\ImmichDecisionStore;
use OCA\Honeycomb\Immich\ImmichRetiredStore;
use OCA\Honeycomb\SelectionFolders\ReadAheadStore;
use OCA\Honeycomb\SelectionFolders\ScanStore;
use OCA\Honeycomb\SelectionFolders\ServerRunStore;
use OCA\Honeycomb\SelectionFolders\TagQueue;

/** Every table of rows that go with a user, or name one; the shared rows stay (ADR 0040, *Who shares what*). */
final readonly class UserRowStores {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private SeriesStore $series,
		private XmpCacheStore $xmpCache,
		private TagStore $tags,
		private PositionStore $positions,
		private StatsStore $stats,
		private ImmichDecisionStore $immichDecisions,
		private FolderDoneStore $folderDone,
		private FlagStore $flags,
		private VisualHashStore $hashes,
		private QualityStore $quality,
		private ImmichRetiredStore $retired,
		private AlbumDoneStore $albumDone,
		private DuplicateDismissalStore $dismissals,
		private CopyRecordStore $copies,
		private ScanStore $selectionFolders,
		private ServerRunStore $selectionFolderRuns,
		private CopyJobStore $copyJobs,
		private FolderKindStore $folderKinds,
		private PairRuleStore $pairRules,
		private CleanupLogStore $cleanupLog,
		private ReadAheadStore $readAhead,
		private TagQueue $tagQueue,
		private ClassificationStore $immichKinds,
	) {
	}

	/** @return list<UserRowStore> */
	public function all(): array {
		return [$this->series, $this->xmpCache, $this->tags, $this->positions, $this->stats, $this->immichDecisions, $this->folderDone, $this->flags, $this->hashes, $this->quality, $this->retired, $this->albumDone, $this->dismissals, $this->copies, $this->selectionFolders, $this->selectionFolderRuns, $this->copyJobs, $this->folderKinds, $this->pairRules, $this->cleanupLog, $this->readAhead, $this->tagQueue, $this->immichKinds];
	}
}
