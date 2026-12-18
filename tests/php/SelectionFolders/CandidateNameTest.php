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

	// spec: SELFOLDERS-001.2
	public function testFindsSlideshowFoldersByNameWithOrWithoutASeparator(): void {
		foreach (['Diashow Rom 2015', 'diashow-trip-a', 'Slideshow 2012', 'slide_show x', 'DIA SHOW y', 'Dia-Show', 'my slide-show', 'Auswahl Diashow'] as $name) {
			$this->assertSame(CandidateName::SLIDESHOW, CandidateName::kind($name), $name);
		}
		$this->assertNull(CandidateName::kind('dias 2012'));
		$this->assertNull(CandidateName::kind('show'));
		$this->assertNull(CandidateName::kind('dia--show'));
	}

	// spec: SELFOLDERS-003.13
	public function testAFolderIsASlideshowFolderByItsNameAndASelectionFolderOtherwise(): void {
		$this->assertSame(CandidateName::SLIDESHOW, CandidateName::folderKind('Diashow Rom 2015'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::folderKind('Auswahl 2011'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::folderKind('best-of-2014'));
		$this->assertSame(CandidateName::SELECTION, CandidateName::folderKind('Trips/favourites'));
	}
}
