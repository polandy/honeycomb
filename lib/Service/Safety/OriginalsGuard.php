<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Safety;

use OCA\Honeycomb\AppInfo\Application;
use OCP\IAppConfig;
use Psr\Log\LoggerInterface;

/** The admin's switch that refuses every trash, delete and move of a photo or RAW; only `yes` turns it on, a value that cannot be read too (ADR 0079, APP-004.9). */
final class OriginalsGuard {
	/** The app config key an admin sets with `occ config:app:set honeycomb protect_originals --value=yes`. */
	public const string KEY = 'protect_originals';
	/** The app config key `allow_permanent_delete`; `no` forbids every delete for good (DELETE-001.24). */
	public const string PERMANENT_KEY = 'allow_permanent_delete';
	public const string ON = 'yes';
	public const string OFF = 'no';

	/** The switch as read once for this request. */
	private ?bool $on = null;

	/** The permanent delete switch as read once for this request. */
	private ?bool $permanent = null;

	public function __construct(
		private IAppConfig $config,
		private LoggerInterface $logger,
	) {
	}

	/** Whether the originals are protected. */
	public function isOn(): bool {
		return $this->on ??= $this->read();
	}

	/**
	 * Refuses the request while the originals are protected.
	 * @throws OriginalsProtectedException while the switch is on
	 */
	public function refuse(): void {
		if ($this->isOn()) {
			throw new OriginalsProtectedException('The admin protects the originals');
		}
	}

	/** Whether a file the trash bin would not keep may be deleted for good; a missing key allows it, any value but `yes` and an unreadable one forbid it. */
	public function permanentAllowed(): bool {
		return $this->permanent ??= $this->readPermanent();
	}

	private function readPermanent(): bool {
		try {
			return $this->config->getValueString(Application::APP_ID, self::PERMANENT_KEY, self::ON) === self::ON;
		} catch (\Exception $e) {
			$this->logger->error('Could not read allow_permanent_delete, so deleting for good stays forbidden', ['exception' => $e]);
			return false;
		}
	}

	private function read(): bool {
		try {
			return $this->config->getValueString(Application::APP_ID, self::KEY, self::OFF) === self::ON;
		} catch (\Exception $e) {
			$this->logger->error('Could not read protect_originals, so the originals stay protected', ['exception' => $e]);
			return true;
		}
	}
}
