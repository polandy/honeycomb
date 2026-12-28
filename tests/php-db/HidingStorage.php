<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OC\Files\Cache\Wrapper\CacheWrapper;
use OC\Files\Storage\Wrapper\Wrapper;
use OCP\Files\Cache\ICache;
use OCP\Files\Storage\IStorage;

/** A storage whose cache answers no entry of one name, as the Team folders app wraps it for advanced permissions, which the test image lacks. */
final class HidingStorage extends Wrapper {
	private string $hidden;

	/**
	 * @param array{storage: IStorage, hidden: string} $parameters
	 */
	public function __construct(array $parameters) {
		parent::__construct($parameters);
		$this->hidden = $parameters['hidden'];
	}

	#[\Override]
	public function getCache(string $path = '', ?IStorage $storage = null): ICache {
		return new class(parent::getCache($path, $storage ?? $this), $this->hidden) extends CacheWrapper {
			public function __construct(
				ICache $cache,
				private string $hidden,
			) {
				parent::__construct($cache);
			}

			#[\Override]
			protected function formatCacheEntry($entry) {
				return $entry->getName() === $this->hidden ? false : $entry;
			}
		};
	}
}
