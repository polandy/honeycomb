<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\PhotoTagger;
use OCA\Honeycomb\SelectionFolders\RunGuard;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\SelectionFolders\TagRunService;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Builds the tag run over the module's fakes, beside the scan of `ScanRunsFixture`. */
trait TagRunsFixture {
	use ScanRunsFixture;

	private FakeTagQueue $queue;
	private FakePhotoSidecars $sidecars;

	/** The folder 100 with the five photos 1 to 5, scanned to the end. */
	private function setUpTagRuns(string ...$users): void {
		$this->setUpRuns();
		$this->queue = new FakeTagQueue();
		$this->sidecars = new FakePhotoSidecars();
		$this->sidecars->photos = array_fill_keys(range(1, 5), null);
		foreach ($users === [] ? ['anna'] : $users as $uid) {
			$this->scans()->start($this->user($uid), [100]);
			$this->scans()->step($this->user($uid), 1_000);
		}
	}

	private function tagRuns(?LoggerInterface $logger = null): TagRuns {
		$logger ??= $this->createStub(LoggerInterface::class);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'tag-' . ++$this->ids);
		$time = $this->runTime();
		$runs = $this->serverRuns($logger);
		return new TagRuns(new TagRunService($this->store, $this->queue, $time, $random), $this->store, $this->queue, new PhotoTagger($this->sidecars, $this->store, $time), $runs, new RunGuard($runs), $logger);
	}

	/**
	 * The targets of step 1 that put the tag on the photos.
	 * @return list<array{folderId: int, fileId: int, tags: list<string>}>
	 */
	private static function targets(string $tag, int ...$fileIds): array {
		return array_map(static fn (int $fileId): array => ['folderId' => 100, 'fileId' => $fileId, 'tags' => [$tag]], array_values($fileIds));
	}

	/** The state the user's tag run shows, null without one. */
	private function tagState(string $uid = 'anna'): ?string {
		return $this->tagRuns()->current($this->user($uid))['state'] ?? null;
	}
}
