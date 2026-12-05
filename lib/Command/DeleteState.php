<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarScan;
use OCP\IUserManager;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:delete:state <user> [path]`: lists the sidecars a stopped delete left without their photo (DELETE-004).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class DeleteState extends Command {
	private const string NAME = 'honeycomb:delete:state';
	private const string USER = 'user';
	private const string PATH = 'path';

	public function __construct(
		private IUserManager $users,
		private OrphanedSidecarScan $scan,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Lists the sidecars left without their photo by a delete that stopped half-way; changes nothing.')
			->addArgument(self::USER, InputArgument::REQUIRED, 'The user whose files to look through')
			->addArgument(self::PATH, InputArgument::OPTIONAL, 'The folder to look through, the whole library by default', '/');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		$userId = (string)$input->getArgument(self::USER);
		$path = (string)$input->getArgument(self::PATH);
		$user = $this->users->get($userId);
		if ($user === null) {
			$output->writeln("Unknown user: $userId");
			return self::FAILURE;
		}
		$count = 0;
		$cursor = '';
		try {
			do {
				$page = $this->scan->page($user, $path, $cursor);
				foreach ($page['sidecars'] as $sidecar) {
					$output->writeln($sidecar['fileId'] . ' ' . $sidecar['path']);
					$count++;
				}
				$cursor = (string)$page['nextCursor'];
			} while ($page['nextCursor'] !== null);
		} catch (FolderNotFoundException|FolderNotReadableException) {
			$output->writeln("Not a folder of $userId: $path");
			return self::FAILURE;
		}
		$output->writeln($count === 0 ? 'No orphaned sidecars.' : "$count orphaned sidecar" . ($count === 1 ? '.' : 's.'));
		return self::SUCCESS;
	}
}
