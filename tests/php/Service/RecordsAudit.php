<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Safety\FileAudit;
use OCP\IAppConfig;

/** A `FileAudit` that logs to a recorder, switched off by `$auditLog = 'no'`. */
trait RecordsAudit {
	private ?AuditRecorder $recorder = null;

	private ?string $auditLog = null;

	private function recorder(): AuditRecorder {
		return $this->recorder ??= new AuditRecorder();
	}

	private function fileAudit(): FileAudit {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default = ''): string => $this->auditLog ?? $default);
		return new FileAudit($config, $this->recorder());
	}
}
