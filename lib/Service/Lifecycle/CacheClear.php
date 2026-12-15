<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Lifecycle;

use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\HashFailureStore;
use OCA\Honeycomb\Domain\Store\QualityStore;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\Store\XmpCacheStore;

/** Clears what honeycomb remembers of the files it read: the XMP cache, and for every user the visual hashes, quality values, content hashes and hash failures (ADR 0032, ADR 0046, ADR 0097, ADR 0110). */
final class CacheClear {
	public function __construct(
		private XmpCacheStore $xmpCache,
		private VisualHashStore $visualHashes,
		private QualityStore $quality,
		private ContentHashStore $contentHashes,
		private HashFailureStore $hashFailures,
	) {
	}

	/**
	 * Removes the cache rows of `$userId`, which leaves the rows every user shares, or every cache row for null; returns how many.
	 * @throws \OCP\DB\Exception
	 */
	public function clear(?string $userId): int {
		$removed = $this->xmpCache->clear($userId);
		if ($userId === null) {
			$removed += $this->visualHashes->clearAll() + $this->quality->clearAll() + $this->contentHashes->clearAll() + $this->hashFailures->clearAll();
		}
		return $removed;
	}
}
