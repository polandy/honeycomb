<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderKindDetector;
use OCA\Honeycomb\SelectionFolders\CandidateName;
use PHPUnit\Framework\TestCase;

final class FolderKindDetectorTest extends TestCase {
	/** @param array<string, FolderKind> $expected */
	private function assertKinds(array $expected): void {
		foreach ($expected as $path => $kind) {
			$this->assertSame($kind, FolderKindDetector::detect($path), $path);
		}
	}

	// spec: DUPLICATES-008.1
	public function testBackupExportAndImportByTheirWordsInGermanAndEnglish(): void {
		$this->assertKinds([
			'Handy-Backup 2020' => FolderKind::Backup,
			'Sicherung' => FolderKind::Backup,
			'DCIM' => FolderKind::Backup,
			'Handy/Camera' => FolderKind::Backup,
			'WhatsApp Images' => FolderKind::Backup,
			'InstantUpload' => FolderKind::Backup,
			'Exporte/export' => FolderKind::Export,
			'web' => FolderKind::Export,
			'Import' => FolderKind::Import,
			'unsortiert' => FolderKind::Import,
			'INBOX 2021' => FolderKind::Import,
		]);
	}

	// spec: DUPLICATES-008.2
	public function testOnlyWholeWordsCount(): void {
		$this->assertKinds([
			'Webcam' => FolderKind::Other,
			'Cameraman' => FolderKind::Other,
			'Backups' => FolderKind::Other,
			'Exporter' => FolderKind::Other,
			'Gardasee' => FolderKind::Other,
		]);
	}

	// spec: DUPLICATES-008.2
	public function testOnlyTheFoldersOwnNameCounts(): void {
		$this->assertKinds([
			'Backup/Gardasee' => FolderKind::Other,
			'web/2020/2020-08 Gardasee' => FolderKind::Trip,
		]);
	}

	// spec: DUPLICATES-008.3
	public function testATripIsADatedNameUnderAYearFolder(): void {
		$this->assertKinds([
			'Fotos/2020/2020-08 Gardasee' => FolderKind::Trip,
			'2019/2019-07-14 Sardinien' => FolderKind::Trip,
			'2021/2021-03' => FolderKind::Trip,
			'Fotos/2020-08 Gardasee' => FolderKind::Other,
			'2020-08 Gardasee' => FolderKind::Other,
			'2020/Gardasee' => FolderKind::Other,
			'2020/2020-13 x' => FolderKind::Other,
			'2020/2020-00 x' => FolderKind::Other,
			'2020/2020-02-32 x' => FolderKind::Other,
			'2020/2020-08Gardasee' => FolderKind::Other,
			'Jahr2020/2020-08 Gardasee' => FolderKind::Other,
		]);
	}

	// spec: DUPLICATES-008.21
	public function testATripUnderAMonthFolderOfAYearAndWithAnyDateSeparator(): void {
		$this->assertKinds([
			'Photos/2020/08_August/2020-08-15 Gardasee' => FolderKind::Trip,
			'Photos/2020/08 August/2020-08-15 Gardasee' => FolderKind::Trip,
			'Photos/2020/08/2020-08-15' => FolderKind::Trip,
			'Photos/2020/12-Dezember/2020-12 Silvester' => FolderKind::Trip,
			'Fotos/2020/2020-08-15-Gardasee' => FolderKind::Trip,
			'Fotos/2020/2020-08-15_Gardasee' => FolderKind::Trip,
			'Fotos/2020/2020-08_Gardasee' => FolderKind::Trip,
			'Photos/08_August/2020-08-15 Gardasee' => FolderKind::Other,
			'Photos/2020/13_X/2020-08-15 Gardasee' => FolderKind::Other,
			'Photos/2020/August/2020-08-15 Gardasee' => FolderKind::Other,
			'Photos/2020/08_August/Gardasee' => FolderKind::Other,
			'Photos/2020/08_August/2020-08-15Gardasee' => FolderKind::Other,
			'Photos/2020/08_August/2020-08-15.Gardasee' => FolderKind::Other,
		]);
	}

	// spec: DUPLICATES-008.22
	public function testACameraCardDumpIsABackup(): void {
		$this->assertKinds([
			'DCIM/100_FUJI' => FolderKind::Backup,
			'DCIM/100CANON' => FolderKind::Backup,
			'Card/101_FUJI' => FolderKind::Backup,
			'100APPLE' => FolderKind::Backup,
			'100MSDCF' => FolderKind::Backup,
			'100_fuji' => FolderKind::Other,
			'100_Gardasee' => FolderKind::Other,
			'Urlaub/100_FUJI' => FolderKind::Backup,
			'100__FUJI' => FolderKind::Other,
			'1000_FUJI' => FolderKind::Other,
			'10_FUJI' => FolderKind::Other,
			'100_' => FolderKind::Other,
			'100 Gardasee' => FolderKind::Other,
			'100_Gardasee Tag 2' => FolderKind::Other,
		]);
	}

	// spec: DUPLICATES-008.4
	public function testSelectionAndSlideshowShareTheWordsOfSelectionFolders(): void {
		$expected = [
			'selektion-trip-a-2010' => FolderKind::Selection,
			'Auswahl 2011' => FolderKind::Selection,
			'My SELECTION' => FolderKind::Selection,
			'best-of-2014' => FolderKind::Selection,
			'Diashow Rom 2015' => FolderKind::Slideshow,
			'slide_show x' => FolderKind::Slideshow,
			'Auswahl Diashow' => FolderKind::Slideshow,
		];
		$this->assertKinds($expected);
		foreach (array_keys($expected) as $name) {
			$candidate = CandidateName::kind($name);
			$this->assertSame($expected[$name] === FolderKind::Slideshow, $candidate === CandidateName::SLIDESHOW, $name);
			$this->assertNotNull($candidate, $name);
		}
	}

	// spec: DUPLICATES-008.5
	public function testTheFirstKindInTheOrderWins(): void {
		$this->assertKinds([
			'2020/2020-08 Gardasee web' => FolderKind::Trip,
			'Auswahl Backup' => FolderKind::Selection,
			'2020/2020-08 Auswahl' => FolderKind::Selection,
			'Backup Export' => FolderKind::Backup,
			'Import web' => FolderKind::Export,
		]);
	}

	// spec: DUPLICATES-008.6
	public function testTheKeeperRank(): void {
		$ranks = [];
		foreach (FolderKind::cases() as $kind) {
			$ranks[$kind->value] = $kind->rank();
		}

		$this->assertSame(['trip' => 1, 'other' => 2, 'import' => 3, 'export' => 4, 'backup' => 5, 'selection' => null, 'slideshow' => null], $ranks);
	}
}
