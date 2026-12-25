<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Safety;

use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCA\Honeycomb\Tests\Service\RecordsAudit;
use OCP\IAppConfig;
use PHPUnit\Framework\TestCase;

final class FileAuditTest extends TestCase {
	use RecordsAudit;

	public function testOneInfoLineHoldsTheActionTheUserTheFileIdAndTheResult(): void {
		$this->fileAudit()->record(AuditAction::Trash, 'alice', 7, 'trashed');

		$this->assertSame([['action' => 'trash', 'user' => 'alice', 'fileId' => 7, 'result' => 'trashed']], $this->recorder()->lines());
	}

	public function testAMoveLineAlsoHoldsTheTargetFolderId(): void {
		$this->fileAudit()->record(AuditAction::Move, 'alice', 7, 'moved', [FileAudit::TARGET_FOLDER_ID => 9]);

		$this->assertSame([['action' => 'move', 'user' => 'alice', 'fileId' => 7, 'result' => 'moved', 'targetFolderId' => 9]], $this->recorder()->lines());
	}

	public function testEveryActionHasItsWireName(): void {
		$this->assertSame(
			['trash', 'delete', 'move', 'replace', 'sidecar-create', 'sidecar-replace', 'sidecar-trash', 'immich-copy', 'copy', 'export'],
			array_map(static fn (AuditAction $action): string => $action->value, AuditAction::cases()),
		);
	}

	public function testNoLineWhenTheAdminSwitchesItOffAndOneByDefault(): void {
		$this->auditLog = 'no';
		$this->fileAudit()->record(AuditAction::Delete, 'alice', 7, 'deleted');
		$this->assertSame([], $this->recorder()->lines());

		$this->auditLog = null;
		$this->fileAudit()->record(AuditAction::Delete, 'alice', 7, 'deleted');
		$this->assertCount(1, $this->recorder()->lines());
	}

	public function testAnyValueButNoKeepsTheLineOn(): void {
		$this->auditLog = 'garbage';
		$this->fileAudit()->record(AuditAction::Delete, 'alice', 7, 'deleted');

		$this->assertCount(1, $this->recorder()->lines());
	}

	public function testTheSwitchIsReadOncePerRequest(): void {
		$config = $this->createMock(IAppConfig::class);
		$config->expects($this->once())->method('getValueString')->with('honeycomb', 'audit_log', 'yes')->willReturn('yes');
		$audit = new FileAudit($config, $this->recorder());

		$audit->record(AuditAction::Trash, 'alice', 1, 'trashed');
		$audit->record(AuditAction::Trash, 'alice', 2, 'trashed');

		$this->assertCount(2, $this->recorder()->lines());
	}

	public function testALoggerThatThrowsDoesNotReachTheCaller(): void {
		$this->recorder()->failure = new \RuntimeException('log full');

		$this->fileAudit()->record(AuditAction::Trash, 'alice', 7, 'trashed');

		$this->assertSame([], $this->recorder()->records);
	}

	public function testAConfigThatCannotBeReadKeepsTheLineOn(): void {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willThrowException(new \RuntimeException('db down'));
		$audit = new FileAudit($config, $this->recorder());

		$audit->record(AuditAction::Trash, 'alice', 7, 'trashed');

		$this->assertCount(1, $this->recorder()->lines());
	}
}
