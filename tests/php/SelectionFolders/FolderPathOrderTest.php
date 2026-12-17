<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\FolderPathOrder;
use PHPUnit\Framework\TestCase;

/** Folders in the order of their full path, folder by folder (SELFOLDERS-001.11). */
final class FolderPathOrderTest extends TestCase {
	// spec: SELFOLDERS-001.11
	public function testGroupsSameNamedFoldersUnderTheirTripsWithNumbersInOrder(): void {
		$paths = ['/trip 10/Selektion', '/2019 extra/Selektion', '/2019/2019-10 Rom/Selektion', '/trip 2/Selektion', '/2019/2019-07 Sardinien/Auswahl/Selektion', '/2019/2019-07 Sardinien/Selektion'];
		usort($paths, FolderPathOrder::compare(...));

		$this->assertSame(['/2019/2019-07 Sardinien/Auswahl/Selektion', '/2019/2019-07 Sardinien/Selektion', '/2019/2019-10 Rom/Selektion', '/2019 extra/Selektion', '/trip 2/Selektion', '/trip 10/Selektion'], $paths);
	}

	// spec: SELFOLDERS-001.11
	public function testAParentComesBeforeItsSubfoldersAndLettersGoAlphabeticallyWhateverTheirCase(): void {
		$this->assertLessThan(0, FolderPathOrder::compare('/a/b', '/a/b/c'));
		$this->assertLessThan(0, FolderPathOrder::compare('/x/a', '/x/B'));
		$this->assertLessThan(0, FolderPathOrder::compare('/x/B', '/x/c'));
		$this->assertSame(0, FolderPathOrder::compare('/a/b', '/a/b'));
	}
}
