<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Keeps a scan and a tag run apart: each start asks once its own run is stored, so of two at once at most one goes on (SELFOLDERS-004.18). */
final readonly class RunGuard {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ServerRuns $runs,
	) {
	}

	/** @throws TagRunOnException while the user's tag run works or is paused */
	public function ensureNoTagRun(string $userId): void {
		if ($this->runs->isOn($userId, TagRuns::KIND)) {
			throw new TagRunOnException('A tag run is on');
		}
	}

	/** @throws ScanOnException while the user's scan works or is paused */
	public function ensureNoScan(string $userId): void {
		if ($this->runs->isOn($userId, ScanRuns::KIND)) {
			throw new ScanOnException('A scan is on');
		}
	}
}
