<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Service\Hash\HashRunStates;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use PHPUnit\Framework\TestCase;

final class HashRunStatesTest extends TestCase {
	use FakeUserConfigValues;

	public function testKeepsEachFolderOfEachUserApart(): void {
		$states = new HashRunStates($this->userConfig());
		$photos = new HashRunState('/Photos', HashRunStatus::Running, cursor: '2024/a.JPG', found: 3, hashed: 2, failed: 1, failedPaths: ['/Photos/x.JPG'], startEtag: 'e1', updatedAt: 9);
		$family = new HashRunState('/Family', HashRunStatus::Done, listed: true);

		$states->put('alice', $photos);
		$states->put('alice', $family);
		$states->put('bob', new HashRunState('/Photos', HashRunStatus::Pending));

		$this->assertEquals($photos, $states->get('alice', '/Photos'));
		$this->assertEquals([$family, $photos], $states->all('alice'));
		$this->assertSame(HashRunStatus::Pending, $states->get('bob', '/Photos')?->status);
		$this->assertNull($states->get('alice', '/Other'));
	}

	public function testAMalformedStoredStateCountsAsNone(): void {
		$states = new HashRunStates($this->userConfig());
		$states->put('alice', new HashRunState('/Photos', HashRunStatus::Done));
		$key = (string)array_key_first($this->userValues['alice']);
		$this->userValues['alice'][$key] = '{"path":"/Photos","status":"sleeping"}';
		$this->userValues['alice']['hash_run_broken'] = 'not json';

		$this->assertNull($states->get('alice', '/Photos'));
		$this->assertSame([], $states->all('alice'));
	}
}
