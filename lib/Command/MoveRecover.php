<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\Move\MoveResult;
use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:move:recover [<user>] [--all] [--dry-run]`: renames the files a replacing move left under its temporary name back (MOVE-002.19, ADR 0081).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class MoveRecover extends Command {
	private const string NAME = 'honeycomb:move:recover';
	private const string USER = 'user';
	private const string ALL = 'all';
	private const string DRY_RUN = 'dry-run';

	public function __construct(
		private IUserManager $users,
		private AppVisits $visits,
		private StrandedMoves $stranded,
		private LoggerInterface $logger,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Lists the files a move that replaced a file left under a hidden .honeycomb- name when its process ended half-way, and renames each back to its name in its folder, or to "<name> (recovered <file id>)" when that is taken. It only renames, never deletes, so it runs also while the originals are protected.')
			->addArgument(self::USER, InputArgument::OPTIONAL, 'The user whose files to look through')
			->addOption(self::ALL, null, InputOption::VALUE_NONE, 'Look through the files of every user who opened honeycomb')
			->addOption(self::DRY_RUN, null, InputOption::VALUE_NONE, 'Only list the files, rename nothing');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		/** @var ?string $userId */
		$userId = $input->getArgument(self::USER);
		$all = (bool)$input->getOption(self::ALL);
		if (($userId === null) === !$all) {
			$output->writeln('Name a user or --all.');
			return self::FAILURE;
		}
		$user = $all ? null : $this->users->get((string)$userId);
		if (!$all && $user === null) {
			$output->writeln("Unknown user: $userId");
			return self::FAILURE;
		}
		$users = $user === null ? $this->visitors() : [$user];
		$files = [];
		foreach ($users as $user) {
			$files = [...$files, ...$this->stranded->find($user)];
		}
		return (bool)$input->getOption(self::DRY_RUN) ? $this->list($output, $files) : $this->restore($output, $files);
	}

	/** @return list<IUser> */
	private function visitors(): array {
		$users = [];
		foreach ($this->visits->visitors() as $userId) {
			$user = $this->users->get($userId);
			if ($user !== null) {
				$users[] = $user;
			}
		}
		return $users;
	}

	/** @param list<File> $files */
	private function list(OutputInterface $output, array $files): int {
		foreach ($files as $file) {
			$output->writeln(self::line($file));
		}
		$output->writeln($files === [] ? 'No stranded files.' : 'Dry run: ' . self::count($files) . ', nothing was renamed.');
		return self::SUCCESS;
	}

	/** @param list<File> $files */
	private function restore(OutputInterface $output, array $files): int {
		if ($files === []) {
			$output->writeln('No stranded files.');
			return self::SUCCESS;
		}
		$restored = 0;
		foreach ($files as $file) {
			$line = self::line($file);
			$ids = ['fileId' => $file->getId(), 'folderFileId' => $file->getParent()->getId()];
			try {
				$name = $this->stranded->restore($file);
			} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException|AlreadyExistsException $e) {
				$result = MoveResult::of($e)->value;
				$this->logger->warning('A stranded file could not be restored', $ids + ['result' => $result, 'exception' => $e]);
				$output->writeln("$line: $result");
				continue;
			}
			$this->logger->info('A stranded file was restored', $ids);
			$output->writeln("$line -> $name");
			$restored++;
		}
		$output->writeln("Restored $restored of " . self::count($files) . '.');
		return $restored === count($files) ? self::SUCCESS : self::FAILURE;
	}

	/** The file id, its folder's file id and its path, for the admin's eyes only. */
	private static function line(File $file): string {
		return $file->getId() . ' ' . $file->getParent()->getId() . ' ' . $file->getPath();
	}

	/** @param list<File> $files */
	private static function count(array $files): string {
		return count($files) . ' stranded ' . (count($files) === 1 ? 'file' : 'files');
	}
}
