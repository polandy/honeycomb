<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Safety;

use OCA\Honeycomb\AppInfo\Application;
use OCP\IAppConfig;
use Psr\Log\LoggerInterface;

/** One info line per file the app trashes, deletes, moves or writes, by file id, never a path; an admin switches it off, and a failing logger never touches the file operation. */
final class FileAudit {
	/** The app config key an admin sets with `occ config:app:set honeycomb audit_log --value=no`. */
	public const string KEY = 'audit_log';
	public const string ON = 'yes';
	public const string OFF = 'no';
	public const string MESSAGE = 'honeycomb file action';
	/** The extra key of a move: the folder the file went to. */
	public const string TARGET_FOLDER_ID = 'targetFolderId';

	/** The switch as read once for this request. */
	private ?bool $on = null;

	public function __construct(
		private IAppConfig $config,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Logs what happened to the file after the outcome is known; `$fileId` is 0 for a file that does not exist yet.
	 * @param array<string, int> $extra more context keys, as `TARGET_FOLDER_ID`
	 */
	public function record(AuditAction $action, string $userId, int $fileId, string $result, array $extra = []): void {
		try {
			if ($this->isOn()) {
				$this->logger->info(self::MESSAGE, ['action' => $action->value, 'user' => $userId, 'fileId' => $fileId, 'result' => $result] + $extra);
			}
		} catch (\Throwable) {
			// The audit is a side channel; the file operation's result must not depend on it.
		}
	}

	private function isOn(): bool {
		return $this->on ??= $this->read();
	}

	/** The switch is on unless it says `no`, a value that cannot be read too. */
	private function read(): bool {
		try {
			return $this->config->getValueString(Application::APP_ID, self::KEY, self::ON) !== self::OFF;
		} catch (\Exception) {
			return true;
		}
	}
}
