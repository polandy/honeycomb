<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FolderKindMapper;
use OCA\Honeycomb\Domain\FolderKind;

/** The folder-kind overrides against a real database (DUPLICATES-008). */
final class FolderKindMapperTest extends DbTestCase {
	private FolderKindMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new FolderKindMapper($this->db);
	}

	// spec: DUPLICATES-008.10
	public function testAnOverrideBelongsToOneUser(): void {
		$this->mapper->set('alice', 10, FolderKind::Backup);
		$this->mapper->set('bob', 10, FolderKind::Export);

		$this->assertSame([10 => FolderKind::Backup], $this->mapper->overrides('alice'));
		$this->assertSame([10 => FolderKind::Export], $this->mapper->overrides('bob'));
		$this->assertSame([], $this->mapper->overrides('carol'));
	}

	// spec: DUPLICATES-008.7
	public function testSettingAgainReplacesAndRemoveForgets(): void {
		$this->mapper->set('alice', 10, FolderKind::Backup);
		$this->mapper->set('alice', 10, FolderKind::Trip);
		$this->mapper->set('alice', 11, FolderKind::Import);
		$this->mapper->remove('alice', 11);
		$this->mapper->remove('alice', 12);

		$this->assertSame([10 => FolderKind::Trip], $this->mapper->overrides('alice'));
	}

	public function testForgetUserRemovesOnlyThatUsersRows(): void {
		$this->mapper->set('alice', 10, FolderKind::Backup);
		$this->mapper->set('bob', 10, FolderKind::Export);

		$this->mapper->forgetUser('alice');

		$this->assertSame([], $this->mapper->overrides('alice'));
		$this->assertSame([10 => FolderKind::Export], $this->mapper->overrides('bob'));
	}

	public function testAnUnknownStoredKindIsSkipped(): void {
		$this->db->insertIgnoreConflict('honeycomb_folder_kinds', ['user_id' => 'alice', 'folder_id' => 10, 'kind' => 'holiday']);

		$this->assertSame([], $this->mapper->overrides('alice'));
	}
}
