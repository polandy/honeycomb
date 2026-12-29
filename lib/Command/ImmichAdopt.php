<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Immich\Adoption;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ImmichConnectionRows;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Service\Support\RetryOnConflict;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:immich:adopt <user> <old> <new> [--dry-run]`: moves a user's decisions and position from a removed connection to a new one (IMMICH-003.33).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class ImmichAdopt extends Command {
	private const string NAME = 'honeycomb:immich:adopt';
	private const string USER = 'user';
	private const string OLD = 'old';
	private const string NEW = 'new';
	private const string DRY_RUN = 'dry-run';

	public function __construct(
		private Connections $connections,
		private ImmichConnectionRows $rows,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Moves a user\'s Immich decisions and position from a connection no longer in the connections file to one in it.')
			->addArgument(self::USER, InputArgument::REQUIRED, 'The user whose rows to move')
			->addArgument(self::OLD, InputArgument::REQUIRED, 'The id of the connection the rows are under')
			->addArgument(self::NEW, InputArgument::REQUIRED, 'The id of the user\'s connection in the file to move them to')
			->addOption(self::DRY_RUN, null, InputOption::VALUE_NONE, 'Only print what would move');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		$userId = (string)$input->getArgument(self::USER);
		$old = (string)$input->getArgument(self::OLD);
		$new = (string)$input->getArgument(self::NEW);
		$problem = $this->problem($userId, $old, $new);
		if ($problem !== null) {
			$output->writeln("<error>$problem; nothing was moved.</error>");
			return self::FAILURE;
		}
		if ((bool)$input->getOption(self::DRY_RUN)) {
			$plan = $this->rows->plan($userId, $old, $new);
			$output->writeln('Dry run: would move ' . self::moved($plan) . " from $old to $new; would skip " . self::count($plan->skipped, 'decision row') . " whose asset $new already has. Nothing was moved.");
			return self::SUCCESS;
		}
		$adoption = RetryOnConflict::run(fn (): Adoption => $this->rows->adopt($userId, $old, $new));
		$output->writeln('Moved ' . self::moved($adoption) . " from $old to $new; skipped " . self::count($adoption->skipped, 'decision row') . " whose asset $new already has.");
		return self::SUCCESS;
	}

	/** Why the move is refused, or null; the old connection must be gone from the file and the new one the user's. */
	private function problem(string $userId, string $old, string $new): ?string {
		try {
			$ids = array_map(static fn (Connection $connection): string => $connection->id, $this->connections->forUser($userId));
		} catch (ImmichException) {
			// Connections has logged the broken file; without it no connection is known to be gone.
			return 'The Immich connections file is not configured, missing or invalid';
		}
		if (in_array($old, $ids, true)) {
			return "$old is still a connection of $userId in the connections file";
		}
		if (!in_array($new, $ids, true)) {
			return "$new is not a connection of $userId in the connections file";
		}
		return null;
	}

	private static function moved(Adoption $adoption): string {
		return self::count($adoption->decisions, 'decision row') . ' and ' . self::count($adoption->positions, 'position');
	}

	private static function count(int $count, string $noun): string {
		return "$count $noun" . ($count === 1 ? '' : 's');
	}
}
