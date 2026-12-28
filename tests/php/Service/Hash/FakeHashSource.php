<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Hash\HashFailedException;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCP\IUser;

/** Hashes from the file id alone, failing for the ids in `$failing`, and notes each call. */
final class FakeHashSource implements HashSource {
	/** @var list<string> `content 7` or `visual 7`, in call order */
	public array $calls = [];
	/** @var list<int> */
	public array $failing = [];

	#[\Override]
	public function content(IUser $user, int $fileId): ContentHash {
		$this->calls[] = "content $fileId";
		$this->failIfListed($fileId);
		return new ContentHash($fileId, "e$fileId", 100, str_repeat(sprintf('%02x', $fileId % 256), 32));
	}

	#[\Override]
	public function visual(IUser $user, int $fileId): VisualHash {
		$this->calls[] = "visual $fileId";
		$this->failIfListed($fileId);
		return new VisualHash($fileId, "e$fileId", DifferenceHash::METHOD, sprintf('%016x', $fileId));
	}

	private function failIfListed(int $fileId): void {
		if (in_array($fileId, $this->failing, true)) {
			throw new HashFailedException("No hash of file $fileId");
		}
	}

	/**
	 * Read through a method, so psalm does not keep what a test last assigned.
	 *
	 * @return list<string>
	 */
	public function calls(): array {
		return $this->calls;
	}
}
