<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Domain\HashRunState;
use OCA\Honeycomb\Domain\HashRunStatus;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCP\IUserManager;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:hashes <user> <path>`: runs the server hash run of a folder in the foreground until its pass is done (SERIES-011.12).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class Hashes extends Command {
	private const string NAME = 'honeycomb:hashes';
	private const string USER = 'user';
	private const string PATH = 'path';

	public function __construct(
		private IUserManager $users,
		private ServerHashRun $run,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Computes the visual hashes of the photos below a folder that have none for their current version, as the hourly background job does, but in the foreground until the folder is done. It only reads previews; photo files are never written.')
			->addArgument(self::USER, InputArgument::REQUIRED, 'The user whose folder to hash')
			->addArgument(self::PATH, InputArgument::REQUIRED, 'The folder below the user\'s files, e.g. /Photos');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		$userId = (string)$input->getArgument(self::USER);
		$path = '/' . trim((string)$input->getArgument(self::PATH), '/');
		$user = $this->users->get($userId);
		if ($user === null) {
			$output->writeln("Unknown user: $userId");
			return self::FAILURE;
		}
		do {
			$state = $this->run->run($user, $path);
			if ($state === null) {
				$output->writeln("Another hash run of $userId is going; try again once it ended.");
				return self::FAILURE;
			}
			$output->writeln(self::line($state));
		} while ($state->status === HashRunStatus::Running);
		return $state->status === HashRunStatus::Done ? self::SUCCESS : self::FAILURE;
	}

	private static function line(HashRunState $state): string {
		$counts = "{$state->hashed} hashed, {$state->failed} failed of {$state->found} found";
		return match ($state->status) {
			HashRunStatus::Done => "{$state->path}: done, $counts",
			HashRunStatus::Failed => "{$state->path}: failed, {$state->reason}",
			default => "{$state->path}: $counts so far",
		};
	}
}
