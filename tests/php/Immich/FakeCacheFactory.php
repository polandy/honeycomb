<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCP\ICache;
use OCP\ICacheFactory;
use OCP\IMemcache;

/** A cache that keeps its values in memory and records the lifetime each was stored with. */
final class FakeCacheFactory implements ICacheFactory {
	/** @var array<string, mixed> */
	public array $values = [];
	/** @var list<int> the lifetimes of the stores, in order */
	public array $lifetimes = [];

	#[\Override]
	public function createLocking(string $prefix = ''): IMemcache {
		throw new \LogicException('Not used');
	}

	#[\Override]
	public function createDistributed(string $prefix = ''): ICache {
		return $this->createLocal($prefix);
	}

	#[\Override]
	public function createLocal(string $prefix = ''): ICache {
		return new class($this, $prefix) implements ICache {
			public function __construct(
				private FakeCacheFactory $factory,
				private string $prefix,
			) {
			}

			#[\Override]
			public function get(string $key) {
				return $this->factory->values[$this->prefix . $key] ?? null;
			}

			#[\Override]
			public function set(string $key, $value, int $ttl = 0) {
				$this->factory->values[$this->prefix . $key] = $value;
				$this->factory->lifetimes[] = $ttl;
				return true;
			}

			#[\Override]
			public function hasKey(string $key) {
				return isset($this->factory->values[$this->prefix . $key]);
			}

			#[\Override]
			public function remove(string $key) {
				unset($this->factory->values[$this->prefix . $key]);
				return true;
			}

			#[\Override]
			public function clear(string $prefix = '') {
				$this->factory->values = [];
				return true;
			}

			#[\Override]
			public static function isAvailable(): bool {
				return true;
			}
		};
	}

	#[\Override]
	public function isAvailable(): bool {
		return true;
	}

	#[\Override]
	public function isLocalCacheAvailable(): bool {
		return true;
	}

	#[\Override]
	public function createInMemory(int $capacity = 512): ICache {
		return $this->createLocal();
	}
}
