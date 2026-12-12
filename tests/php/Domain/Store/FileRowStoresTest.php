<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain\Store;

use OCA\Honeycomb\Domain\Store\FileRowStores;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderSummaryStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeSeriesStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use PHPUnit\Framework\TestCase;

final class FileRowStoresTest extends TestCase {
	// spec: XMP-006.8, DECISIONS-001.31, SERIES-006.14, FOLDERS-005.17, DUPLICATES-001.9
	public function testListsEveryStoreWithItsKindAndItsSweepCursorKey(): void {
		$flags = new FakeFlagStore();
		$hashes = new FakeVisualHashStore();
		$series = new FakeSeriesStore();
		$xmpCache = new FakeXmpCacheStore();
		$quality = new FakeQualityStore();
		$summaries = new FakeFolderSummaryStore();
		$done = new FakeFolderDoneStore();
		$contentHashes = new FakeContentHashStore();

		$entries = (new FileRowStores($flags, $hashes, $series, $xmpCache, $quality, $summaries, $done, $contentHashes))->all();

		$this->assertSame(['flag', 'visual hash', 'series member', 'xmp cache', 'quality value', 'folder summary', 'folder done', 'content hash'], array_map(static fn ($entry): string => $entry->kind, $entries));
		$this->assertSame(['vanished_after_flags', 'vanished_after_hashes', 'vanished_after_series_files', 'vanished_after_xmp_cache', 'vanished_after_quality', 'vanished_after_folder_summaries', 'vanished_after_folders_done', 'vanished_after_content_hashes'], array_map(static fn ($entry): string => $entry->cursorKey, $entries));
		$this->assertSame([$flags, $hashes, $series, $xmpCache, $quality, $summaries, $done, $contentHashes], array_map(static fn ($entry) => $entry->store, $entries));
	}

	public function testListsTheStoresAlone(): void {
		$flags = new FakeFlagStore();
		$hashes = new FakeVisualHashStore();
		$series = new FakeSeriesStore();
		$xmpCache = new FakeXmpCacheStore();
		$quality = new FakeQualityStore();
		$summaries = new FakeFolderSummaryStore();
		$done = new FakeFolderDoneStore();
		$contentHashes = new FakeContentHashStore();

		$this->assertSame([$flags, $hashes, $series, $xmpCache, $quality, $summaries, $done, $contentHashes], (new FileRowStores($flags, $hashes, $series, $xmpCache, $quality, $summaries, $done, $contentHashes))->stores());
	}
}
