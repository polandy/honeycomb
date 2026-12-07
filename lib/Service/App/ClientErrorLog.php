<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\App;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\ClientError;
use OCA\Honeycomb\Domain\ClientErrorScrubber;
use OCP\IAppConfig;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Writes a browser error to the server log unless the admin's switch says `no`; an unreadable switch turns it off (ADR 0087, APP-004.13, APP-004.15). */
final class ClientErrorLog {
	/** The app config key an admin sets with `occ config:app:set honeycomb client_error_log --value=no`. */
	public const string KEY = 'client_error_log';
	public const string ON = 'yes';
	public const string OFF = 'no';
	public const string LINE = 'honeycomb client error';

	/** The switch as read once for this request. */
	private ?bool $on = null;

	public function __construct(
		private IAppConfig $config,
		private LoggerInterface $logger,
	) {
	}

	/** Whether browser errors are logged. */
	public function isOn(): bool {
		return $this->on ??= $this->read();
	}

	/** Logs one warning with the scrubbed error and the user; the context avoids `message`, which Nextcloud's log overwrites. */
	public function write(IUser $user, ClientError $error): void {
		if (!$this->isOn()) {
			return;
		}
		$this->logger->warning(self::LINE, [
			'userId' => $user->getUID(),
			'errorName' => $error->name,
			'errorMessage' => ClientErrorScrubber::scrub($error->message),
			'stack' => ClientErrorScrubber::scrub($error->stack),
			'appVersion' => $error->version,
			'count' => $error->count,
		]);
	}

	private function read(): bool {
		try {
			return $this->config->getValueString(Application::APP_ID, self::KEY, self::ON) !== self::OFF;
		} catch (\Exception $e) {
			$this->logger->error('Could not read client_error_log, so browser errors are not logged', ['exception' => $e]);
			return false;
		}
	}
}
