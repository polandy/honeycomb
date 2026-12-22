<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FileCacheLookup;
use OCA\Honeycomb\Db\FlagMapper;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\SaveOrder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\Server;

/** The flags table and the file cache lookups the orphan clean-up uses. */
final class FlagMapperTest extends DbTestCase {
	use ProbesWriteLock;

	/** More file ids than one `IN` list takes. */
	private const int BEYOND_CHUNK = 2_500;
	private const string USER = 'honeycomb-flags';
	private const string PASSWORD = 'honeycomb-flags-Passw0rd-long!';
	private const string ASSET = '3f2a9c1e-0b7d-4e5a-9f61-2c8d4b7a1e90';

	private FlagMapper $flags;
	private IUserManager $users;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->flags = new FlagMapper($this->db);
		$this->users = Server::get(IUserManager::class);
		$this->users->get(self::USER)?->delete();
		$this->users->createUser(self::USER, self::PASSWORD);
	}

	#[\Override]
	protected function tearDown(): void {
		$this->users->get(self::USER)?->delete();
		parent::tearDown();
	}

	private static function flag(int $fileId, Flag $flag = Flag::Picked, bool $keepRaw = false, int $updatedAt = 100, ?string $updatedBy = null): FileFlag {
		return new FileFlag($fileId, $flag, $keepRaw, $updatedAt, $updatedBy);
	}

	// spec: DECISIONS-001.23
	public function testSavesWholeStatesOverTheEarlierRows(): void {
		$this->flags->save([self::flag(7, Flag::Rejected, true), self::flag(8)]);
		$this->flags->save([self::flag(7, Flag::Picked, false, 200)]);

		$this->assertEquals([7 => self::flag(7, Flag::Picked, false, 200), 8 => self::flag(8)], $this->flags->find([7, 8, 9]));
	}

	// spec: DECISIONS-001.47
	public function testUnflaggingWithoutKeepRawRemovesTheRowAndKeepsTheOthers(): void {
		$this->flags->save([self::flag(7, Flag::Rejected, true), self::flag(8), self::flag(9, Flag::Picked, true)]);
		$before = count($this->sourceRows());

		$this->flags->save([self::flag(7, Flag::Unflagged, false, 200), self::flag(9, Flag::Unflagged, true, 200)]);

		$this->assertSame(3, $before);
		$this->assertCount(2, $this->sourceRows());
		$this->assertEquals([8 => self::flag(8), 9 => self::flag(9, Flag::Unflagged, true, 200)], $this->flags->find([7, 8, 9]));
	}

	// spec: DECISIONS-001.47
	public function testUnflaggingAFileWithoutARowStoresNone(): void {
		$this->flags->save([self::flag(7, Flag::Unflagged)]);

		$this->assertSame([], $this->sourceRows());
	}

	// spec: DECISIONS-001.47
	public function testAnOldUnflaggedRowReadsAsUnflaggedAndAMissingRowAsNone(): void {
		$this->flags->takeOver([self::flag(7, Flag::Unflagged)]);

		$this->assertEquals([7 => self::flag(7, Flag::Unflagged)], $this->flags->find([7, 8]));
		$this->flags->save([self::flag(7, Flag::Picked, false, 200)]);
		$this->flags->save([self::flag(7, Flag::Unflagged, false, 300)]);
		$this->assertSame([], $this->flags->find([7]));
	}

	// spec: DECISIONS-001.51
	public function testALateSaveOfThePageKeepsTheNewerStateOfItsFilesAndWritesTheOthers(): void {
		$this->assertSame([], $this->flags->save([self::flag(7, Flag::Picked, false, 200), self::flag(8, Flag::Rejected, false, 200)], new SaveOrder('page-a', 2, 200)));

		$superseded = $this->flags->save([self::flag(7, Flag::Rejected, false, 300), self::flag(9, Flag::Rejected, false, 300)], new SaveOrder('page-a', 1, 300));

		$this->assertSame([7], $superseded);
		$this->assertEquals([7 => self::flag(7, Flag::Picked, false, 200), 8 => self::flag(8, Flag::Rejected, false, 200), 9 => self::flag(9, Flag::Rejected, false, 300)], $this->flags->find([7, 8, 9]));
	}

	// spec: DECISIONS-001.51
	public function testALateSaveOfThePageDoesNotBringBackARowTheNewerSaveRemoved(): void {
		$this->flags->save([self::flag(7, Flag::Unflagged, false, 200)], new SaveOrder('page-a', 2, 200));

		$this->assertSame([7], $this->flags->save([self::flag(7, Flag::Rejected, false, 300)], new SaveOrder('page-a', 1, 300)));

		$this->assertSame([], $this->flags->find([7]));
	}

	// spec: DECISIONS-001.51
	public function testASaveOfAnotherPageOrWithoutOrderOrSentAgainWritesAsBefore(): void {
		$this->flags->save([self::flag(7, Flag::Picked, false, 200)], new SaveOrder('page-a', 5, 200));

		$this->assertSame([], $this->flags->save([self::flag(7, Flag::Rejected, false, 300)], new SaveOrder('page-b', 1, 300)));
		$this->assertEquals([7 => self::flag(7, Flag::Rejected, false, 300)], $this->flags->find([7]));
		$this->assertSame([], $this->flags->save([self::flag(7, Flag::Picked, true, 400)]));
		$this->assertEquals([7 => self::flag(7, Flag::Picked, true, 400)], $this->flags->find([7]));
		$this->assertSame([], $this->flags->save([self::flag(7, Flag::Rejected, false, 500)], new SaveOrder('page-b', 1, 500)));
		$this->assertEquals([7 => self::flag(7, Flag::Rejected, false, 500)], $this->flags->find([7]));
	}

	// spec: DECISIONS-001.51
	public function testAnOrderedSaveRemovesTheOrdersOlderThanAnHour(): void {
		$this->flags->save([self::flag(7)], new SaveOrder('page-a', 2, 100));

		$this->flags->save([self::flag(8)], new SaveOrder('page-b', 1, 100 + SaveOrder::KEPT_SECONDS + 1));

		$this->assertSame([8], array_map('intval', array_column($this->orderRows(), 'file_id')));
		$this->assertSame([], $this->flags->save([self::flag(7, Flag::Rejected, false, 300)], new SaveOrder('page-a', 1, 100 + SaveOrder::KEPT_SECONDS + 2)));
	}

	// spec: DECISIONS-001.48
	public function testCountsAndRemovesOnlyTheUnflaggedRowsWithoutKeepRaw(): void {
		$this->flags->takeOver([self::flag(7, Flag::Unflagged), self::flag(8, Flag::Picked), self::flag(9, Flag::Unflagged, true), self::flag(10, Flag::Unflagged)]);
		$this->insertImmichRow('unflagged');

		$this->assertSame(2, $this->flags->countUnflagged());
		$this->assertSame(2, $this->flags->removeUnflagged());

		$this->assertSame(0, $this->flags->countUnflagged());
		$this->assertSame([8, 9], array_keys($this->flags->find([7, 8, 9, 10])));
		$this->assertCount(3, $this->sourceRows());
	}

	// spec: DELETE-001.15
	public function testRemovesTheRowsOfTheFileIdsGiven(): void {
		$this->flags->save([self::flag(7), self::flag(8), self::flag(9)]);
		$this->flags->remove([7, 9, 10]);

		$this->assertEquals([8 => self::flag(8)], $this->flags->find([7, 8, 9]));
	}

	public function testFindsAndSavesMoreFileIdsThanOneInListTakes(): void {
		$fileIds = range(1, self::BEYOND_CHUNK);
		$this->flags->save(array_map(static fn (int $id): FileFlag => self::flag($id), array_reverse($fileIds)));
		$this->flags->save(array_map(static fn (int $id): FileFlag => self::flag($id, Flag::Rejected), $fileIds));

		$found = $this->flags->find($fileIds);
		$this->assertSame($fileIds, array_keys($found));
		$this->assertSame([Flag::Rejected], array_values(array_unique(array_map(static fn (FileFlag $flag): Flag => $flag->flag, $found), SORT_REGULAR)));
	}

	// spec: DECISIONS-001.27
	public function testTakesOverOnlyWhereNoRowIsAndAnswersTheInsertedIds(): void {
		$this->flags->save([self::flag(7, Flag::Rejected)]);

		$this->assertSame([8], $this->flags->takeOver([self::flag(7, Flag::Picked, true, 200), self::flag(8, Flag::Unflagged, false, 200)]));
		$this->assertEquals([7 => self::flag(7, Flag::Rejected), 8 => self::flag(8, Flag::Unflagged, false, 200)], $this->flags->find([7, 8]));
	}

	// spec: DECISIONS-001.41
	public function testATakeOverStoresTheSidecarEtag(): void {
		$this->flags->takeOver([new FileFlag(7, Flag::Picked, false, 100, null, 'e1'), self::flag(8)]);

		$this->assertEquals([7 => new FileFlag(7, Flag::Picked, false, 100, null, 'e1'), 8 => self::flag(8)], $this->flags->find([7, 8]));
	}

	// spec: DECISIONS-001.42
	public function testASaveKeepsTheSidecarEtag(): void {
		$this->flags->takeOver([new FileFlag(7, Flag::Rejected, false, 100, null, 'e1')]);

		$this->flags->save([new FileFlag(7, Flag::Picked, true, 200, 'bob', 'other')]);

		$this->assertEquals([7 => new FileFlag(7, Flag::Picked, true, 200, 'bob', 'e1')], $this->flags->find([7]));
	}

	// spec: DECISIONS-001.40
	public function testSetsTheSidecarEtagsOfExistingRowsOnly(): void {
		$this->flags->save([self::flag(7, Flag::Rejected, true, 100, self::USER), self::flag(9)]);

		$set = $this->flags->setSidecarEtags([7 => 'e2', 8 => 'e2', 9 => null]);

		$this->assertEqualsCanonicalizing([7, 9], $set);
		$this->assertEquals([7 => new FileFlag(7, Flag::Rejected, true, 100, self::USER, 'e2'), 9 => self::flag(9)], $this->flags->find([7, 8, 9]));
	}

	// spec: DECISIONS-001.34
	public function testATakeOverTakesTheWriteLockWithTheFirstStatementOfItsTransaction(): void {
		$this->requireSqlite();
		$this->flags->save([self::flag(7, Flag::Rejected)]);

		$inserted = (new FlagMapper($this->probedConnection()))->takeOver([self::flag(7), self::flag(8)]);

		$this->assertTrue($this->lockedAfterFirstStatement);
		$this->assertSame([8], $inserted);
	}

	// spec: MOVE-002.10
	public function testCarriesTheRowOverWhoeverSetIt(): void {
		$this->flags->save([self::flag(7)]);

		$this->flags->carryOver(7, 20);

		$this->assertEquals([20 => self::flag(20)], $this->flags->find([7, 20]));
	}

	public function testPagesAndDeletesTheRowsByRowId(): void {
		$this->flags->save([self::flag(7), self::flag(8), self::flag(9)]);
		$all = $this->flags->fileIdsAfter(0, 10);
		$this->assertSame([7, 8, 9], array_values($all));

		$this->assertSame(1, $this->flags->deleteRows([array_keys($all)[0]]));
		$this->assertSame([8, 9], array_keys($this->flags->find([7, 8, 9])));
	}

	// spec: DECISIONS-001.36
	public function testLeavesTheRowsOfAnotherSourceAlone(): void {
		$this->insertImmichRow();
		$this->flags->save([self::flag(7), self::flag(8)]);
		$this->flags->takeOver([self::flag(9)]);
		$this->flags->remove([8]);
		$this->flags->carryOver(9, 10);

		$this->assertEquals([7 => self::flag(7), 10 => self::flag(10)], $this->flags->find([0, 7, 8, 9, 10]));
		$this->assertSame([7, 10], array_values($this->flags->fileIdsAfter(0, 10)));
		$this->assertSame([['immich', null, self::ASSET, 'rejected'], ['file', 7, null, 'picked'], ['file', 10, null, 'picked']], $this->sourceRows());
	}

	// spec: DECISIONS-001.37, DECISIONS-001.36
	public function testNotesWhoDecidedLastAndEmptiesItForADeletedUser(): void {
		$this->insertImmichRow();
		$this->flags->save([self::flag(7, updatedBy: 'anna'), self::flag(8, updatedBy: 'anna')]);
		$this->flags->takeOver([self::flag(9, updatedBy: 'ben')]);
		$this->flags->save([self::flag(8, Flag::Rejected, updatedBy: 'ben')]);

		$this->flags->forgetUser('anna');
		$this->flags->forgetUser(self::USER);

		$this->assertEquals([7 => self::flag(7), 8 => self::flag(8, Flag::Rejected, updatedBy: 'ben'), 9 => self::flag(9, updatedBy: 'ben')], $this->flags->find([7, 8, 9]));
		$query = $this->db->getQueryBuilder();
		$result = $query->select('updated_by')->from('honeycomb_decisions')->where($query->expr()->eq('source', $query->createNamedParameter('immich')))->executeQuery();
		$this->assertSame(self::USER, $result->fetchOne());
		$result->closeCursor();
	}

	/** An Immich decision row as ADR 0054 shapes it. */
	private function insertImmichRow(string $flag = 'rejected'): void {
		$query = $this->db->getQueryBuilder();
		$query->insert('honeycomb_decisions')->values([
			'source' => $query->createNamedParameter('immich'),
			'connection_id' => $query->createNamedParameter('home'),
			'asset_id' => $query->createNamedParameter(self::ASSET),
			'user_id' => $query->createNamedParameter(self::USER),
			'updated_by' => $query->createNamedParameter(self::USER),
			'flag' => $query->createNamedParameter($flag),
			'keep_raw' => $query->createNamedParameter(false, IQueryBuilder::PARAM_BOOL),
			'rating' => $query->createNamedParameter(3, IQueryBuilder::PARAM_INT),
			'colour_label' => $query->createNamedParameter('red'),
			'updated_at' => $query->createNamedParameter(100, IQueryBuilder::PARAM_INT),
		])->executeStatement();
	}

	/** @return list<array<string, mixed>> */
	private function orderRows(): array {
		$query = $this->db->getQueryBuilder();
		$query->select('*')->from('honeycomb_save_order')->orderBy('file_id');
		return $query->executeQuery()->fetchAll();
	}

	/** @return list<array{string, ?int, ?string, string}> source, file id, asset id and flag of every row, in row id order */
	private function sourceRows(): array {
		$query = $this->db->getQueryBuilder();
		$result = $query->select('source', 'file_id', 'asset_id', 'flag')->from('honeycomb_decisions')->orderBy('id')->executeQuery();
		$rows = [];
		while (($row = $result->fetch()) !== false) {
			$rows[] = [(string)$row['source'], $row['file_id'] === null ? null : (int)$row['file_id'], $row['asset_id'] === null ? null : (string)$row['asset_id'], (string)$row['flag']];
		}
		$result->closeCursor();
		return $rows;
	}

	// spec: DECISIONS-001.32
	public function testAFileInTheTrashBinIsNotOutsideItUntilItIsRestored(): void {
		$home = Server::get(IRootFolder::class)->getUserFolder(self::USER);
		$photos = $home->newFolder('Photos');
		$kept = $photos->newFile('a.jpg', 'x');
		$trashed = $photos->newFile('b.jpg', 'x');
		$userRoot = Server::get(IRootFolder::class)->get('/' . self::USER);
		assert($userRoot instanceof Folder);
		$trashBin = $userRoot->newFolder('files_trashbin/files');
		$lookup = new FileCacheLookup($this->db, Server::get(IMimeTypeLoader::class));
		$gone = PHP_INT_MAX;

		$trashed = $trashed->move($trashBin->getPath() . '/b.jpg.d1800000000');
		$this->assertSame([$kept->getId()], $lookup->outsideTrashBin([$kept->getId(), $trashed->getId(), $gone]));
		$this->assertEqualsCanonicalizing([$kept->getId(), $trashed->getId()], $lookup->existing([$kept->getId(), $trashed->getId(), $gone]));

		$trashed->move($home->getPath() . '/Photos/b.jpg');
		$this->assertEqualsCanonicalizing([$kept->getId(), $trashed->getId()], $lookup->outsideTrashBin([$kept->getId(), $trashed->getId(), $gone]));
	}

	// spec: DECISIONS-001.50
	public function testOnlyFilesThatAreNoPhotoAreNonPhotos(): void {
		$photos = Server::get(IRootFolder::class)->getUserFolder(self::USER)->newFolder('Photos');
		$jpeg = $photos->newFile('a.jpg', 'x');
		$raw = $photos->newFile('b.cr3', 'x');
		$sidecar = $photos->newFile('a.xmp', 'x');
		$text = $photos->newFile('notes.txt', 'x');
		$ids = [$jpeg->getId(), $raw->getId(), $sidecar->getId(), $text->getId(), PHP_INT_MAX];

		$this->assertEqualsCanonicalizing([$sidecar->getId(), $text->getId()], (new FileCacheLookup($this->db, Server::get(IMimeTypeLoader::class)))->nonPhotos($ids));
	}

	// spec: LISTING-001.26
	public function testAVideoIsNoNonPhotoButAnAudioFileIs(): void {
		$photos = Server::get(IRootFolder::class)->getUserFolder(self::USER)->newFolder('Clips');
		$video = $photos->newFile('clip.mp4', 'x');
		$audio = $photos->newFile('song.mp3', 'x');

		$this->assertSame([$audio->getId()], (new FileCacheLookup($this->db, Server::get(IMimeTypeLoader::class)))->nonPhotos([$video->getId(), $audio->getId()]));
	}

	// spec: DECISIONS-001.32
	public function testAFileInATeamFolderTrashBinIsNotOutsideIt(): void {
		$home = Server::get(IRootFolder::class)->getUserFolder(self::USER);
		$kept = $home->newFolder('Photos')->newFile('a.jpg', 'x');
		$trashed = $home->newFolder('Other')->newFile('b.jpg', 'x');
		$userRoot = Server::get(IRootFolder::class)->get('/' . self::USER);
		assert($userRoot instanceof Folder);
		$teamTrash = $userRoot->newFolder('__groupfolders/trash/1');

		$trashed = $trashed->move($teamTrash->getPath() . '/b.jpg.d1800000000');

		$this->assertSame([$kept->getId()], (new FileCacheLookup($this->db, Server::get(IMimeTypeLoader::class)))->outsideTrashBin([$kept->getId(), $trashed->getId()]));
	}
}
