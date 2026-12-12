<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCP\IUser;

/** Visual hashes from the file id with the test trees' `etag-<id>`, recording the ids hashed and moving a clock on per photo. */
final class TickingHashSource implements HashSource {
	/** @var list<int> */
	public array $loaded = [];

	public function __construct(
		private \Closure $tick,
	) {
	}

	#[\Override]
	public function content(IUser $user, int $fileId): ContentHash {
		throw new \LogicException('The server hash run takes no content hash');
	}

	#[\Override]
	public function visual(IUser $user, int $fileId): VisualHash {
		$this->loaded[] = $fileId;
		($this->tick)();
		return new VisualHash($fileId, "etag-$fileId", DifferenceHash::METHOD, sprintf('%016x', $fileId));
	}
}
