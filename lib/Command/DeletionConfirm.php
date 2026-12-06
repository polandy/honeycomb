<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Command;

use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/** The question every deleting occ command asks, or the `--force` it needs without a terminal. */
final class DeletionConfirm {
	public const string FORCE = 'force';

	/** Returns null to go on with the deletion, or the exit code to end the command with. */
	public function stopCode(InputInterface $input, OutputInterface $output, string $question, string $declined): ?int {
		if ($input->getOption(self::FORCE)) {
			return null;
		}
		if (!$input->isInteractive()) {
			$output->writeln('<error>Cannot ask without a terminal; add --force to delete.</error>');
			return Command::FAILURE;
		}
		if ((new SymfonyStyle($input, $output))->confirm($question, false)) {
			return null;
		}
		$output->writeln($declined);
		return Command::SUCCESS;
	}
}
