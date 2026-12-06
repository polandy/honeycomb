<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCP\IAppConfig;
use Psr\Log\NullLogger;

/** An originals guard over a stubbed `protect_originals` value; a test sets it before it builds its service. */
trait ProtectsOriginals {
	use RecordsAudit;

	/** The stored `protect_originals` value; null is a missing key. */
	private ?string $protectOriginals = null;

	/** The stored `allow_permanent_delete` value; null is a missing key. */
	private ?string $allowPermanentDelete = null;

	private function originalsGuard(): OriginalsGuard {
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default = ''): string => ($key === OriginalsGuard::PERMANENT_KEY ? $this->allowPermanentDelete : $this->protectOriginals) ?? $default);
		return new OriginalsGuard($config, new NullLogger());
	}
}
