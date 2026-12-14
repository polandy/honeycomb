<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\CandidateName;
use PHPUnit\Framework\TestCase;

/** Selection folders are found by name (SELFOLDERS-001.2). */
final class CandidateNameTest extends TestCase {
	// spec: SELFOLDERS-001.2
	public function testFindsSelectionFoldersByNameAndBestOfOnesAsDoubtful(): void {
		$this->assertSame(CandidateName::SELECTION, CandidateName::kind('selektion-trip-a-2010'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::kind('Auswahl 2011'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::kind('My SELECTION'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::kind('best-of-selektion'));
		$this->assertSame(CandidateName::DOUBTFUL, CandidateName::kind('best-of-2014'));
		$this->assertSame(CandidateName::DOUBTFUL, CandidateName::kind('Best Of 2015'));
		$this->assertSame(CandidateName::DOUBTFUL, CandidateName::kind('best_of'));
		$this->assertNull(CandidateName::kind('trip-c'));
		$this->assertNull(CandidateName::kind('bestof'));
	}
}
