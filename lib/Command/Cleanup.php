<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use OCA\Honeycomb\Domain\Store\AppData;
use OCA\Honeycomb\Domain\Store\AppRemoval;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Service\Lifecycle\NonPhotoFlags;
use OCA\Honeycomb\Service\Lifecycle\OrphanedFlags;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * `occ honeycomb:cleanup`: removes the flags of files gone for good or in a trash bin (ADR 0040, DECISIONS-001.35, .38, ADR 0053).
 * @psalm-suppress UnusedClass Nextcloud registers it from `info.xml`.
 */
final class Cleanup extends Command {
	private const string NAME = 'honeycomb:cleanup';
	private const string ALL = 'all';
	private const string DRY_RUN = 'dry-run';
	private const string DROP = 'drop';
	private const string UNFLAGGED = 'unflagged';
	private const string NON_PHOTOS = 'non-photos';
	private const string QUESTION = 'Delete these rows? This cannot be undone.';
	private const string DECLINED = 'Nothing was removed.';

	public function __construct(
		private OrphanedFlags $orphans,
		private NonPhotoFlags $nonPhotos,
		private FlagStore $flags,
		private AppData $data,
		private AppRemoval $removal,
		private DeletionConfirm $confirm,
	) {
		parent::__construct(self::NAME);
	}

	#[\Override]
	protected function configure(): void {
		$this->setDescription('Removes the flags of files deleted for good or lying in a trash bin; a restored file comes back unflagged. With --all it deletes every honeycomb row of every user.')
			->addOption(self::ALL, null, InputOption::VALUE_NONE, 'Empty all honeycomb tables and the users\' honeycomb preferences')
			->addOption(self::DROP, null, InputOption::VALUE_NONE, 'With --all: drop the honeycomb tables and delete its migrations, background jobs and app config, so the app can be removed or installed fresh')
			->addOption(self::NON_PHOTOS, null, InputOption::VALUE_NONE, 'Instead remove the flags of files that are no photo, such as XMP sidecars')
			->addOption(self::DRY_RUN, null, InputOption::VALUE_NONE, 'With --all: only print how many rows each table holds, or with --drop which tables would go; with --unflagged or --non-photos how many rows would go')
			->addOption(self::UNFLAGGED, null, InputOption::VALUE_NONE, 'Only removes the flag rows that state unflagged without Keep RAW, kept when a pick or reject is taken back; a photo whose sidecar still states one shows it again. With --dry-run only prints their number')
			->addOption(DeletionConfirm::FORCE, 'f', InputOption::VALUE_NONE, 'Delete without asking; --all and --drop ask first, and need this without a terminal');
	}

	#[\Override]
	protected function execute(InputInterface $input, OutputInterface $output): int {
		if ($input->getOption(self::UNFLAGGED) && ($input->getOption(self::ALL) || $input->getOption(self::DROP) || $input->getOption(self::NON_PHOTOS))) {
			$output->writeln('<error>--unflagged cannot go with --all, --drop or --non-photos.</error>');
			return self::FAILURE;
		}
		if ($input->getOption(self::DRY_RUN) && !$input->getOption(self::ALL) && !$input->getOption(self::UNFLAGGED) && !$input->getOption(self::NON_PHOTOS)) {
			$output->writeln('<error>--dry-run needs --all, --unflagged or --non-photos.</error>');
			return self::FAILURE;
		}
		if ($input->getOption(self::DROP) && !$input->getOption(self::ALL)) {
			$output->writeln('<error>--drop needs --all.</error>');
			return self::FAILURE;
		}
		if ($input->getOption(self::NON_PHOTOS)) {
			return $this->nonPhotos((bool)$input->getOption(self::DRY_RUN), $output);
		}
		if ($input->getOption(self::UNFLAGGED)) {
			return $this->unflagged($input, $output);
		}
		if ($input->getOption(self::DROP)) {
			return $this->drop($input, $output);
		}
		if ($input->getOption(self::ALL)) {
			return $this->all($input, $output);
		}
		$removed = $this->orphans->remove();
		$output->writeln("Removed $removed orphaned flag " . ($removed === 1 ? 'row' : 'rows') . '.');
		return self::SUCCESS;
	}

	private function nonPhotos(bool $dryRun, OutputInterface $output): int {
		try {
			$count = $this->nonPhotos->remove($dryRun);
		} catch (\Throwable $e) {
			$output->writeln('<error>Could not clean up the flags of files that are no photo: ' . $e->getMessage() . '</error>');
			return self::FAILURE;
		}
		$rows = 'flag ' . ($count === 1 ? 'row' : 'rows');
		$output->writeln($dryRun ? "Dry run: $count $rows of a file that is no photo would be removed, nothing was deleted." : "Removed $count $rows of a file that is no photo.");
		return self::SUCCESS;
	}

	private function unflagged(InputInterface $input, OutputInterface $output): int {
		$dryRun = (bool)$input->getOption(self::DRY_RUN);
		try {
			$count = $dryRun ? $this->flags->countUnflagged() : $this->flags->removeUnflagged();
		} catch (\Throwable $e) {
			$output->writeln('<error>Could not remove the unflagged rows: ' . $e->getMessage() . '</error>');
			return self::FAILURE;
		}
		$rows = $count === 1 ? 'row' : 'rows';
		$output->writeln($dryRun
			? "Dry run: $count unflagged $rows would be removed, nothing was removed."
			: "Removed $count unflagged $rows.");
		return self::SUCCESS;
	}

	private function all(InputInterface $input, OutputInterface $output): int {
		$dryRun = (bool)$input->getOption(self::DRY_RUN);
		try {
			$rows = $this->data->count();
		} catch (\Throwable $e) {
			$output->writeln('<error>Could not count the honeycomb tables: ' . $e->getMessage() . '</error>');
			return self::FAILURE;
		}
		foreach ($rows as $table => $count) {
			$output->writeln("$table: $count");
		}
		$total = array_sum($rows);
		if ($dryRun) {
			$output->writeln("Dry run: $total rows would be removed, nothing was deleted.");
			return self::SUCCESS;
		}
		$stop = $this->confirm->stopCode($input, $output, self::QUESTION, self::DECLINED);
		if ($stop !== null) {
			return $stop;
		}
		try {
			$removed = array_sum($this->data->empty());
		} catch (\Throwable $e) {
			$output->writeln('<error>Could not empty the honeycomb tables: ' . $e->getMessage() . '</error>');
			return self::FAILURE;
		}
		$output->writeln("Removed $removed rows.");
		return self::SUCCESS;
	}

	private function drop(InputInterface $input, OutputInterface $output): int {
		$dryRun = (bool)$input->getOption(self::DRY_RUN);
		try {
			$tables = $this->removal->tables();
			if (!$dryRun) {
				foreach ($tables as $table) {
					$output->writeln("Would drop $table");
				}
				$stop = $this->confirm->stopCode($input, $output, self::QUESTION, self::DECLINED);
				if ($stop !== null) {
					return $stop;
				}
				$tables = $this->removal->remove();
			}
		} catch (\Throwable $e) {
			$output->writeln('<error>Could not ' . ($dryRun ? 'list' : 'drop') . ' the honeycomb tables: ' . $e->getMessage() . '</error>');
			return self::FAILURE;
		}
		foreach ($tables as $table) {
			$output->writeln(($dryRun ? 'Would drop ' : 'Dropped ') . $table);
		}
		$count = count($tables);
		$output->writeln($dryRun
			? "Dry run: $count tables would be dropped, nothing was removed."
			: "Dropped $count tables and deleted honeycomb's migrations, preferences, background jobs and app config. Next, install it fresh with occ app:enable honeycomb, or delete its folder with occ app:remove honeycomb.");
		return self::SUCCESS;
	}
}
