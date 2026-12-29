<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests\SelectionFolders;

use OCA\Honeycomb\Db\FileCacheLibrary;
use OCA\Honeycomb\DbTests\AclFolder;
use OCA\Honeycomb\DbTests\DbTestCase;
use OCA\Honeycomb\DbTests\UserFiles;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\Candidates;
use OCA\Honeycomb\SelectionFolders\CopyTrashService;
use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\ExifKey;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\FolderNotEmptyException;
use OCA\Honeycomb\SelectionFolders\FolderRow;
use OCA\Honeycomb\SelectionFolders\FolderTrashService;
use OCA\Honeycomb\SelectionFolders\LibraryBlock;
use OCA\Honeycomb\SelectionFolders\LibraryListing;
use OCA\Honeycomb\SelectionFolders\LibraryTooLargeException;
use OCA\Honeycomb\SelectionFolders\LogEntry;
use OCA\Honeycomb\SelectionFolders\MatchRule;
use OCA\Honeycomb\SelectionFolders\NodeFolderTrasher;
use OCA\Honeycomb\SelectionFolders\NodeOriginalReader;
use OCA\Honeycomb\SelectionFolders\NodePhotoReader;
use OCA\Honeycomb\SelectionFolders\PairRow;
use OCA\Honeycomb\SelectionFolders\PixelHash;
use OCA\Honeycomb\SelectionFolders\QueuedPhoto;
use OCA\Honeycomb\SelectionFolders\ReadAheadMapper;
use OCA\Honeycomb\SelectionFolders\ResolvedFolders;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanService;
use OCA\Honeycomb\SelectionFolders\SelectionFoldersMapper;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use OCA\Honeycomb\SelectionFolders\ServerRunMapper;
use OCA\Honeycomb\SelectionFolders\TagQueueMapper;
use OCA\Honeycomb\SelectionFolders\TagRunRow;
use OCA\Honeycomb\Service\Files\FolderContents;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Fixture;
use OCP\App\IAppManager;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\Files\ISetupManager;
use OCP\Files\Node;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Log\NullLogger;

/** The module's tables and its listing against a real Nextcloud: the rows, the user's deletion and where originals are looked for (SELFOLDERS-001, 002). */
final class SelectionFoldersDbTest extends DbTestCase {
	use AclFolder;
	use UserFiles;

	private const string USER = 'honeycomb-selfolders';
	private const string PASSWORD = 'honeycomb-selfolders-Passw0rd-long!';

	private static int $tests = 0;
	private IUserManager $users;
	private string $uid;
	private string $otherUid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$this->uid = self::USER . '-' . ++self::$tests;
		$this->otherUid = $this->uid . '-other';
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
			$this->users->createUser($uid, self::PASSWORD);
		}
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
		}
		parent::tearDown();
	}

	private function user(): IUser {
		$user = $this->users->get($this->uid);
		$this->assertNotNull($user);
		return $user;
	}

	private function mapper(): SelectionFoldersMapper {
		return new SelectionFoldersMapper($this->db);
	}

	// spec: SELFOLDERS-001.6
	public function testTheRowsOfAScanSurviveARead(): void {
		$mapper = $this->mapper();
		$mapper->startScan('anna', 'scan1', [100 => '/selektion-a', 200 => '/Auswahl'], 50);
		$read = FileRow::listed(1, FileRow::COPY, 1, 100, '/selektion-a/a.jpg', 10, 'e1', FileRow::RENDERED)
			->withRead(new DocumentIds(['did:a', 'did:b'], ['did:c'], ['did:o']), new ExifKey('2009:05:01 10:00:00', '12', 'Maker', 'Body One'), str_repeat('a', 64))
			->withPixelHash('3:' . str_repeat('b', 43) . '=');
		$mapper->replaceFiles('anna', [$read]);
		$mapper->saveFiles('anna', [$read]);
		$mapper->savePair('anna', new PairRow(1, 100, 'scan1', MatchRule::DocumentId, [10, 11], PairRow::PIXELS_EQUAL));
		$mapper->setPass('anna', 'scan1', FolderRow::DONE, 60, 60);

		$this->assertEquals([new FolderRow(200, '/Auswahl', true, null, 'scan1', 'done', 50, 60, false, null, 60), new FolderRow(100, '/selektion-a', true, null, 'scan1', 'done', 50, 60, false, null, 60)], $mapper->folders('anna'));
		$this->assertEquals([$read], $mapper->files('anna'));
		$this->assertEquals([new PairRow(1, 100, 'scan1', MatchRule::DocumentId, [10, 11], 'equal')], $mapper->pairs('anna'));
	}

	// spec: SELFOLDERS-002.17
	public function testAListingKeepsTheValuesOfAnUnchangedEtagOnly(): void {
		$mapper = $this->mapper();
		$listed = [FileRow::listed(1, FileRow::COPY, 1, 100, '/s/a.jpg', 10, 'e1', FileRow::RENDERED), FileRow::listed(2, FileRow::LIBRARY, 2, null, '/P/b.jpg', 10, 'e2', FileRow::RENDERED), FileRow::listed(3, FileRow::LIBRARY, 3, null, '/P/c.jpg', 10, 'e3', FileRow::RENDERED)];
		$mapper->replaceFiles('anna', $listed);
		$mapper->saveFiles('anna', array_map(static fn (FileRow $row): FileRow => $row->withRead(new DocumentIds(['id' . $row->fileId]), null, 'h' . $row->fileId), $listed));

		$mapper->replaceFiles('anna', [$listed[0], FileRow::listed(2, FileRow::LIBRARY, 2, null, '/P/b.jpg', 12, 'changed', FileRow::RENDERED)]);
		$files = $mapper->files('anna');

		$this->assertSame([1, 2], array_map(static fn (FileRow $row): int => $row->fileId, $files));
		$this->assertTrue($files[0]->isRead());
		$this->assertSame('h1', $files[0]->contentHash);
		$this->assertFalse($files[1]->isRead());
		$this->assertNull($files[1]->contentHash);
	}

	// spec: SELFOLDERS-002.17
	public function testARowWithoutAKeyOrOriginalIdsSurvivesARead(): void {
		$mapper = $this->mapper();
		$read = FileRow::listed(1, FileRow::LIBRARY, 1, null, '/P/a.jpg', 10, 'e1', FileRow::RENDERED)->withRead(new DocumentIds([], [], ['did:o']), null, null);
		$bare = FileRow::listed(2, FileRow::LIBRARY, 2, null, '/P/b.jpg', 10, 'e2', FileRow::SIDECAR)->withRead(new DocumentIds(), null, null);
		$mapper->replaceFiles('anna', [$read, $bare]);
		$mapper->saveFiles('anna', [$read, $bare]);

		$this->assertEquals([$read, $bare], $mapper->files('anna'));
	}

	// spec: SELFOLDERS-002.17
	public function testARowOfTheEarlierReadFormatIsReadAgain(): void {
		$mapper = $this->mapper();
		$listed = FileRow::listed(1, FileRow::LIBRARY, 1, null, '/P/a.jpg', 10, 'e1', FileRow::RENDERED);
		$mapper->replaceFiles('anna', [$listed->withPixelHash('3:' . str_repeat('b', 43) . '=')]);
		$update = $this->db->getQueryBuilder();
		$update->update('honeycomb_selfolders_files')
			->set('read_etag', $update->createNamedParameter('e1'))
			->set('document_ids', $update->createNamedParameter("did:a\ndid:camera"))
			->set('exif_key', $update->createNamedParameter("2009:05:01 10:00:00\x1F2051234\x1F3107"))
			->set('content_hash', $update->createNamedParameter(str_repeat('a', 64)))
			->where($update->expr()->eq('user_id', $update->createNamedParameter('anna')))
			->executeStatement();

		$row = $mapper->files('anna')[0] ?? null;

		$this->assertNotNull($row);
		$this->assertFalse($row->isRead());
		$this->assertEquals(new DocumentIds(), $row->documentIds);
		$this->assertNull($row->exif);
		$this->assertNull($row->contentHash);
		$this->assertTrue($row->hasPixelHash());
	}

	// spec: SELFOLDERS-003.7, SELFOLDERS-003.8
	public function testAPairKeepsItsFlagsAcrossANewMatch(): void {
		$mapper = $this->mapper();
		$mapper->savePair('anna', new PairRow(1, 100, 'scan1', null, [], null));
		$this->assertTrue($mapper->setPairFlags('anna', 1, true, null));
		$this->assertTrue($mapper->setPairFlags('anna', 1, null, true));
		$this->assertFalse($mapper->setPairFlags('anna', 2, true, null));
		$this->assertFalse($mapper->setPairFlags('bert', 1, true, null));

		$mapper->savePair('anna', new PairRow(1, 100, 'scan2', MatchRule::Exif, [5], PairRow::PIXELS_DIFFER));
		$mapper->savePair('anna', new PairRow(2, 100, 'scan2', null, [], null));
		$mapper->keepPairs('anna', [1]);

		$this->assertEquals([new PairRow(1, 100, 'scan2', MatchRule::Exif, [5], 'differ', true, true)], $mapper->pairs('anna'));
	}

	// spec: SELFOLDERS-003.3, SELFOLDERS-003.10
	public function testAFolderKeepsItsTickAndTripAcrossAScanAgainAndAnUntickedFolderGoes(): void {
		$mapper = $this->mapper();
		$mapper->startScan('anna', 'scan1', [100 => '/a', 200 => '/b'], 50);
		$this->assertTrue($mapper->updateFolder('anna', 100, false, 'Asia 2009'));
		$this->assertFalse($mapper->updateFolder('anna', 300, true, null));

		$mapper->startScan('anna', 'scan2', [100 => '/a'], 70);

		$this->assertEquals([new FolderRow(100, '/a', false, 'Asia 2009', 'scan2', 'copies', 70, null, false, null, 70)], $mapper->folders('anna'));
	}

	// spec: SELFOLDERS-003.13
	public function testAFolderKeepsTheKindTheUserSwitchedItToAcrossAScanAgain(): void {
		$mapper = $this->mapper();
		$mapper->startScan('anna', 'scan1', [100 => '/a', 200 => '/b'], 50);
		$this->assertTrue($mapper->updateFolder('anna', 100, null, null, 'slideshow'));

		$mapper->startScan('anna', 'scan2', [100 => '/a', 200 => '/b'], 70);

		$this->assertEquals([new FolderRow(100, '/a', true, null, 'scan2', 'copies', 70, null, false, 'slideshow', 70), new FolderRow(200, '/b', true, null, 'scan2', 'copies', 70, null, false, null, 70)], $mapper->folders('anna'));
	}

	// spec: SELFOLDERS-001.11
	public function testTheFoldersComeInTheOrderOfTheirFullPath(): void {
		$mapper = $this->mapper();
		$mapper->startScan('anna', 'scan1', [1 => '/trip 10/Selektion', 2 => '/2019 extra/Selektion', 3 => '/2019/2019-10 Rom/Selektion', 4 => '/trip 2/Selektion', 5 => '/2019/2019-07 Sardinien/Selektion'], 50);

		$this->assertSame([5, 3, 2, 4, 1], array_map(static fn (FolderRow $folder): int => $folder->folderId, $mapper->folders('anna')));
	}

	// spec: SELFOLDERS-004.6, SELFOLDERS-004.7
	public function testARunKeepsItsLogEntriesAndMarksTheRemovedOnesPerUser(): void {
		$mapper = $this->mapper();
		$mapper->replaceFiles('anna', [FileRow::listed(1, FileRow::COPY, 1, 100, '/a/x.jpg', 1, 'e', FileRow::RENDERED)]);
		$mapper->startRun('anna', 'run1', [100], 10);
		$mapper->startRun('anna', 'run2', [100], 20);
		$mapper->logTags('anna', 'run1', [new LogEntry(100, 1, ['Selektion/a', 'Derivative'], LogEntry::TAGGED, 11, null), new LogEntry(100, 2, ['Selektion/a'], LogEntry::TAGGED, 11, null)]);

		$mapper->markRemoved('anna', [100], [1], 30);
		$mapper->markRemoved('anna', [100], [1], 40);

		$this->assertEquals(new TagRunRow('run1', [100], 10), $mapper->run('anna', 'run1'));
		$this->assertNull($mapper->run('bert', 'run1'));
		$this->assertSame('run2', $mapper->latestRun('anna')?->runId);
		$this->assertEquals([new LogEntry(100, 2, ['Selektion/a'], LogEntry::TAGGED, 11, null, 'run1')], $mapper->folderEntries('anna', [100]));
		$this->assertSame([30], $this->removedAt('anna'));
		$this->assertSame([1], $mapper->photoFileIds('anna', [1, 2]));
		$this->assertSame([], $mapper->photoFileIds('bert', [1]));
	}

	/** @return list<int> when each removed entry of the user was removed */
	private function removedAt(string $userId): array {
		$query = $this->db->getQueryBuilder();
		$query->select('removed_at')->from('honeycomb_selfolders_log')
			->where($query->expr()->eq('user_id', $query->createNamedParameter($userId)))
			->andWhere($query->expr()->isNotNull('removed_at'));
		$result = $query->executeQuery();
		$removed = array_map(intval(...), $result->fetchAll(\PDO::FETCH_COLUMN));
		$result->closeCursor();
		return $removed;
	}

	// spec: SELFOLDERS-005.8
	public function testTheTaggedEntriesOfAnyRunNotRemovedAreFoundWithTheirRun(): void {
		$mapper = $this->mapper();
		$mapper->startRun('anna', 'run1', [100], 10);
		$mapper->startRun('anna', 'run2', [200], 20);
		$mapper->logTags('anna', 'run1', [new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 11, null), new LogEntry(100, 2, ['Selektion/a'], LogEntry::TAGGED, 11, null)]);
		$mapper->logTags('anna', 'run2', [new LogEntry(200, 1, ['Selektion/b'], LogEntry::TAGGED, 21, null), new LogEntry(200, 3, [], LogEntry::TRASHED, 22, null)]);
		$mapper->logTags('bert', 'run1', [new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 11, null)]);
		$mapper->markRemoved('anna', [100], [2], 30);

		$this->assertEquals([
			new LogEntry(100, 1, ['Selektion/a'], LogEntry::TAGGED, 11, null, 'run1'),
			new LogEntry(200, 1, ['Selektion/b'], LogEntry::TAGGED, 21, null, 'run2'),
		], $mapper->taggedEntries('anna', [1, 2, 3]));
		$this->assertSame(['tagged', 'tagged', 'trashed'], array_map(static fn (LogEntry $e): string => $e->action, $mapper->fileEntries('anna', [1, 2, 3])));
		$this->assertSame([], $mapper->taggedEntries('anna', []));
	}

	// spec: SELFOLDERS-004.7, SELFOLDERS-005.13
	public function testTheOpenEntriesOfAFolderComeFromEveryRunInOrderAndRemovalReachesEveryRunOfThatFolder(): void {
		$mapper = $this->mapper();
		$mapper->startRun('anna', 'run1', [100, 200], 10);
		$mapper->startRun('anna', 'run2', [100], 20);
		$mapper->logTags('anna', 'run1', [new LogEntry(100, 1, ['a'], LogEntry::TAGGED, 11, null), new LogEntry(200, 1, ['b'], LogEntry::TAGGED, 11, null), new LogEntry(100, 7, [], LogEntry::TRASHED, 12, null)]);
		$mapper->logTags('anna', 'run2', [new LogEntry(100, 1, ['c'], LogEntry::TAGGED, 21, null), new LogEntry(100, 2, ['a'], LogEntry::SKIPPED, 21, null)]);
		$mapper->logTags('bert', 'run1', [new LogEntry(100, 1, ['a'], LogEntry::TAGGED, 11, null)]);
		$rows = static fn (string $user): array => array_map(static fn (LogEntry $e): array => [$e->folderId, $e->fileId, $e->action, $e->runId], $mapper->folderEntries($user, [100]));

		$this->assertSame([[100, 1, 'tagged', 'run1'], [100, 7, 'trashed', 'run1'], [100, 1, 'tagged', 'run2'], [100, 2, 'skipped', 'run2']], $rows('anna'));
		$mapper->markRemoved('anna', [100], [1, 2, 7], 30);

		$this->assertSame([[100, 7, 'trashed', 'run1'], [100, 2, 'skipped', 'run2']], $rows('anna'));
		$this->assertCount(1, $mapper->folderEntries('anna', [200]));
		$this->assertCount(1, $mapper->folderEntries('bert', [100]));
		$this->assertSame([], $mapper->folderEntries('anna', []));
	}

	// spec: SELFOLDERS-001.14
	public function testTheFoldersWithATrashedCopyComeFromEveryRunOfThatUserOnce(): void {
		$mapper = $this->mapper();
		$mapper->startRun('anna', 'run1', [100, 200, 300], 10);
		$mapper->startRun('anna', 'run2', [300], 20);
		$mapper->logTags('anna', 'run1', [new LogEntry(200, 7, [], LogEntry::TRASHED, 11, null), new LogEntry(200, 8, [], LogEntry::TRASHED, 11, null), new LogEntry(300, 1, ['Selektion/x'], LogEntry::TAGGED, 11, null)]);
		$mapper->logTags('anna', 'run2', [new LogEntry(100, 9, [], LogEntry::TRASHED, 21, null)]);
		$mapper->startRun('bert', 'run3', [400], 30);
		$mapper->logTags('bert', 'run3', [new LogEntry(400, 7, [], LogEntry::TRASHED, 31, null)]);

		$this->assertSame([100, 200], $mapper->trashedFolders('anna'));
		$this->assertSame([], $mapper->trashedFolders('carl'));
	}

	// spec: SELFOLDERS-005.4
	public function testForgettingCopiesDropsTheirPairsAndFilesOfThatUserOnly(): void {
		$mapper = $this->mapper();
		foreach (['anna', 'bert'] as $userId) {
			$mapper->replaceFiles($userId, [
				FileRow::listed(1, FileRow::COPY, 1, 100, '/a/x.jpg', 1, 'e', FileRow::RENDERED),
				FileRow::listed(2, FileRow::COPY, 1, 100, '/a/x.jpg.xmp', 1, 'e', FileRow::SIDECAR),
				FileRow::listed(3, FileRow::COPY, 3, 100, '/a/y.jpg', 1, 'e', FileRow::RENDERED),
			]);
			$mapper->savePair($userId, new PairRow(1, 100, 'scan1', null, [], null));
			$mapper->savePair($userId, new PairRow(3, 100, 'scan1', null, [], null));
		}

		$mapper->forgetCopies('anna', [1]);

		$this->assertSame([3], array_map(static fn (PairRow $pair): int => $pair->copyId, $mapper->pairs('anna')));
		$this->assertSame([3], array_map(static fn (FileRow $row): int => $row->fileId, $mapper->files('anna')));
		$this->assertCount(2, $mapper->pairs('bert'));
		$this->assertCount(3, $mapper->files('bert'));
	}

	// spec: SELFOLDERS-006.8
	public function testForgettingAFolderDropsItsRowPairsAndFilesOfThatUserOnly(): void {
		$mapper = $this->mapper();
		foreach (['anna', 'bert'] as $userId) {
			$mapper->startScan($userId, 'scan1', [100 => '/a', 101 => '/b'], 10);
			$mapper->replaceFiles($userId, [
				FileRow::listed(1, FileRow::COPY, 1, 100, '/a/x.jpg', 1, 'e', FileRow::RENDERED),
				FileRow::listed(3, FileRow::COPY, 3, 101, '/b/y.jpg', 1, 'e', FileRow::RENDERED),
				FileRow::listed(5, FileRow::LIBRARY, 5, null, '/Lib/z.jpg', 1, 'e', FileRow::RENDERED),
			]);
			$mapper->savePair($userId, new PairRow(1, 100, 'scan1', null, [5], null));
			$mapper->savePair($userId, new PairRow(3, 101, 'scan1', null, [], null));
		}

		$mapper->forgetFolder('anna', 100);

		$this->assertSame([101], array_map(static fn (FolderRow $folder): int => $folder->folderId, $mapper->folders('anna')));
		$this->assertSame([3], array_map(static fn (PairRow $pair): int => $pair->copyId, $mapper->pairs('anna')));
		$this->assertSame([3, 5], array_map(static fn (FileRow $row): int => $row->fileId, $mapper->files('anna')));
		$this->assertCount(2, $mapper->folders('bert'));
		$this->assertCount(2, $mapper->pairs('bert'));
		$this->assertCount(3, $mapper->files('bert'));
	}

	// spec: SELFOLDERS-005.6, SELFOLDERS-005.8
	public function testTheOriginalReaderReadsTheFileAsItIsNow(): void {
		$home = $this->files($this->uid, ['/Photos/a/IMG_1.jpg', '/Photos/a/IMG_2.jpg']);
		$photo = $home->get('Photos/a/IMG_1.jpg');
		assert($photo instanceof \OCP\Files\File);
		$photo->putContent('new bytes');
		$sidecar = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:digiKam="http://www.digikam.org/ns/1.0/"><digiKam:TagsList><rdf:Seq><rdf:li>Selektion/a</rdf:li></rdf:Seq></digiKam:TagsList></rdf:Description></rdf:RDF></x:xmpmeta>';
		$this->folderAt($home, '/Photos/a')->newFile('IMG_1.jpg.xmp', $sidecar);
		$reader = Server::get(NodeOriginalReader::class);

		$now = $reader->current($this->user(), $photo->getId());

		$this->assertSame(['/Photos/a/IMG_1.jpg', $photo->getEtag()], [$now?->path, $now?->etag]);
		$this->assertSame(hash('sha256', 'new bytes'), $reader->contentHash($this->user(), $photo->getId()));
		$this->assertSame(['Selektion/a'], $reader->tags($this->user(), $photo->getId()));
		$this->assertSame([], $reader->tags($this->user(), $home->get('Photos/a/IMG_2.jpg')->getId()));
		$this->assertNull($reader->pixelHash($this->user(), $photo->getId()));
		$camera = Fixture::read(__DIR__ . '/../../fixtures/selection-folders/camera.jpg');
		$photo->putContent($camera);
		$this->assertNotNull((new PixelHash())->of($camera));
		$this->assertSame((new PixelHash())->of($camera), $reader->pixelHash($this->user(), $photo->getId()));
		$this->assertNull($reader->current($this->user(), 999_999_999));
		$this->assertNull($reader->contentHash($this->user(), 999_999_999));
	}

	// spec: SELFOLDERS-002.40, SELFOLDERS-002.43
	public function testARunSurvivesAReadPerUserAndKindAndOnlyRunningOnesAreListed(): void {
		$mapper = new ServerRunMapper($this->db);
		$held = new ServerRun('scan', 'scan1', RunState::Running, RunState::Paused, 2, new WorkerLease('token', 5_000_000_000));
		$paused = new ServerRun('scan', 'scan2', RunState::Paused);
		$other = new ServerRun('tag', 'run1', RunState::Running);
		$mapper->save('anna', new ServerRun('scan', '', RunState::Running));
		$mapper->save('anna', $held);
		$mapper->save('anna', $other);
		$mapper->save('bert', $paused);

		$this->assertEquals([$held, $other, $paused, null], [$mapper->load('anna', 'scan'), $mapper->load('anna', 'tag'), $mapper->load('bert', 'scan'), $mapper->load('bert', 'tag')]);
		$this->assertSame(['anna'], $mapper->usersRunning('scan'));
		$mapper->save('anna', new ServerRun('scan', 'scan1', RunState::Done));
		$this->assertEquals(new ServerRun('scan', 'scan1', RunState::Done), $mapper->load('anna', 'scan'));
		$this->assertSame([], $mapper->usersRunning('scan'));
		$mapper->forget('anna', 'scan');
		$this->assertEquals([null, $other, $paused], [$mapper->load('anna', 'scan'), $mapper->load('anna', 'tag'), $mapper->load('bert', 'scan')]);
	}

	// spec: SELFOLDERS-001.8
	public function testForgettingAUserEmptiesEveryTableOfTheModuleForThatUserOnly(): void {
		$mapper = $this->mapper();
		foreach (['anna', 'bert'] as $userId) {
			$mapper->startScan($userId, 'scan1', [100 => '/a'], 50);
			$mapper->replaceFiles($userId, [FileRow::listed(1, FileRow::COPY, 1, 100, '/a/x.jpg', 1, 'e', FileRow::RENDERED)]);
			$mapper->savePair($userId, new PairRow(1, 100, 'scan1', null, [], null));
			$this->db->insertIgnoreConflict('honeycomb_selfolders_log', ['user_id' => $userId, 'run_id' => 'r', 'folder_id' => 100, 'file_id' => 1, 'tags' => 'Selektion/a', 'action' => 'tagged', 'recorded_at' => 1]);
			(new ServerRunMapper($this->db))->save($userId, new ServerRun('scan', 'scan1', RunState::Running));
			(new TagQueueMapper($this->db))->fill($userId, 'run1', false, [new QueuedPhoto(100, 1, ['Selektion/a'])]);
		}

		$mapper->forgetUser('anna');
		(new TagQueueMapper($this->db))->forgetUser('anna');
		(new ServerRunMapper($this->db))->forgetUser('anna');

		foreach (['honeycomb_selfolders_folders', 'honeycomb_selfolders_files', 'honeycomb_selfolders_pairs', 'honeycomb_selfolders_log', 'honeycomb_selfolders_runs', 'honeycomb_selfolders_queue'] as $table) {
			$query = $this->db->getQueryBuilder();
			$query->select('user_id')->from($table);
			$result = $query->executeQuery();
			$this->assertSame(['bert'], array_map(static fn (mixed $user): string => is_string($user) ? $user : '', $result->fetchAll(\PDO::FETCH_COLUMN)), $table);
			$result->closeCursor();
		}
	}

	// spec: SELFOLDERS-002.13
	public function testOriginalsAreLookedForOutsideTheTickedHiddenAndSharedFolders(): void {
		$home = $this->files($this->uid, ['/Photos/trip/IMG_1.jpg', '/Photos/trip/IMG_1.dng', '/Photos/trip/IMG_1.xmp', '/Photos/selektion-a/016-IMG_1.jpg', '/Photos/selektion-a/sub/017.jpg', '/Photos/.hidden/IMG_2.jpg']);
		$other = $this->files($this->otherUid, ['/Shared/IMG_3.jpg']);
		$this->share($other->get('Shared'), Constants::PERMISSION_READ, '/Photos/Shared');
		$listing = Server::get(LibraryListing::class);
		$selection = $home->get('Photos/selektion-a')->getId();

		$copies = $listing->copies($this->user(), $listing->folders($this->user(), [$selection]));
		$library = $listing->library($this->user(), $copies->folderIds);

		$this->assertSame(['/Photos/selektion-a/016-IMG_1.jpg', '/Photos/selektion-a/sub/017.jpg'], self::paths($copies->rows));
		$this->assertSame([$selection], array_values(array_unique(array_map(static fn (FileRow $row): ?int => $row->folderId, $copies->rows))));
		$this->assertSame(['/Photos/trip/IMG_1.dng', '/Photos/trip/IMG_1.jpg', '/Photos/trip/IMG_1.xmp'], self::paths($library));
		$roles = array_column(array_map(static fn (FileRow $row): array => [$row->path, $row->role . ':' . ($row->pictureId === $home->get('Photos/trip/IMG_1.jpg')->getId() ? 'jpg' : 'other')], $library), 1, 0);
		$this->assertSame(['/Photos/trip/IMG_1.dng' => 'raw:jpg', '/Photos/trip/IMG_1.jpg' => 'rendered:jpg', '/Photos/trip/IMG_1.xmp' => 'sidecar:jpg'], $roles);
	}

	// spec: SELFOLDERS-002.45
	public function testTheBlocksHoldTheLibraryOutwardFromTheSelectionFolderInWholeFolders(): void {
		$home = $this->files($this->uid, ['/a.jpg', '/Archive/b.jpg', '/Trips/c.jpg', '/Trips/2019/Day/d.jpg', '/Trips/2019/Day/d.dng', '/Trips/2019/Day/d.xmp', '/Trips/2019/selektion/x.jpg', '/Trips/2019/selektion/x.xmp']);
		$listing = Server::get(LibraryListing::class);
		$selection = $home->get('Trips/2019/selektion')->getId();
		$folders = $listing->folders($this->user(), [$selection]);

		$blocks = $listing->blocks($this->user(), $listing->copies($this->user(), $folders, 2)->folderIds, $folders, 2);
		$rows = array_map(fn (LibraryBlock $block): array => $listing->blockRows($this->user(), $block), $blocks);
		$this->assertSame([3, 2, 1], array_slice(array_map(static fn (LibraryBlock $block): int => $block->files, $blocks), 0, 3));
		$this->assertSame(['/Trips/2019/Day/d.dng', '/Trips/2019/Day/d.jpg', '/Trips/2019/Day/d.xmp'], self::paths($rows[0]));
		$this->assertSame(['/Trips/c.jpg', '/a.jpg'], array_map(static fn (FileRow $row): string => $row->path, $rows[1]));
		$byId = static fn (FileRow $a, FileRow $b): int => $a->fileId <=> $b->fileId;
		$inBlocks = array_merge(...$rows);
		$library = $listing->library($this->user(), [$selection]);
		usort($inBlocks, $byId);
		usort($library, $byId);
		$this->assertEquals($library, $inBlocks);

		$this->expectException(LibraryTooLargeException::class);
		$listing->copies($this->user(), $folders, 1);
	}

	/** @return array<string, array{string, string, MatchRule}> the fixtures of the original and its copy, and the rule that matches them */
	public static function hiddenOriginals(): array {
		return [
			'the same DocumentID' => ['lightroom-original.jpg', 'lightroom-original.jpg', MatchRule::DocumentId],
			'the same EXIF key' => ['camera.jpg', 'camera-zero-serial.jpg', MatchRule::Exif],
		];
	}

	// spec: SELFOLDERS-002.13
	#[DataProvider('hiddenOriginals')]
	public function testAHiddenOriginalDoesNotMakeThePairAmbiguousForStepTwo(string $originalFixture, string $copyFixture, MatchRule $rule): void {
		Server::get(ISetupManager::class)->tearDown();
		Server::get(ISetupManager::class)->setupForUser($this->user());
		$bytes = static fn (string $name): string => Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
		$home = $this->home($this->uid);
		$original = $this->folderAt($home, 'Photos')->newFile('a.jpg', $bytes($originalFixture));
		// A trailing byte gives the second original its own content hash; its ids and EXIF stay.
		$second = $this->folderAt($home, 'Photos/second')->newFile('b.jpg', $bytes($originalFixture) . 'x');
		$folder = $this->folderAt($home, 'selektion_a');
		$copy = $folder->newFile('c.jpg', $bytes($copyFixture));
		$pair = [['copy' => [['fileId' => $copy->getId(), 'etag' => $copy->getEtag()]], 'original' => ['fileId' => $original->getId(), 'etag' => $original->getEtag()]]];
		$this->mapper()->startRun($this->uid, 'run', [$folder->getId()], 20);
		$this->mapper()->logTags($this->uid, 'run', [new LogEntry($folder->getId(), $original->getId(), [], LogEntry::TAGGED, 21, null)]);

		$this->assertSame([$rule, [$original->getId(), $second->getId()]], $this->matchOf($folder), 'both visible');
		$this->assertSame('notInScan', Server::get(CopyTrashService::class)->trash($this->user(), $pair)['pairs'][0][0]['result'], 'ambiguous while both are visible');
		$this->assertTrue($home->nodeExists('selektion_a/c.jpg'));

		$this->folderAt($home, 'Photos/second')->move($home->getPath() . '/Photos/.second');
		$this->assertSame([$rule, [$original->getId()]], $this->matchOf($folder), 'the second is hidden');
		$this->assertSame('trashed', Server::get(CopyTrashService::class)->trash($this->user(), $pair)['pairs'][0][0]['result']);
		$this->assertFalse($home->nodeExists('selektion_a/c.jpg'));
		$this->assertTrue($home->nodeExists('Photos/a.jpg'));
	}

	/** @return array{File, File, Folder} an original, its copy with one other pixel and the copy's selection folder */
	private function editedCopy(): array {
		Server::get(ISetupManager::class)->tearDown();
		Server::get(ISetupManager::class)->setupForUser($this->user());
		$bytes = static fn (string $name): string => Fixture::read(__DIR__ . '/../../fixtures/selection-folders/' . $name);
		$home = $this->home($this->uid);
		$folder = $this->folderAt($home, 'selektion_a');
		return [$this->folderAt($home, 'Photos')->newFile('a.jpg', $bytes('camera.jpg')), $folder->newFile('a.jpg', $bytes('edited-one-pixel.jpg')), $folder];
	}

	/** Stores the pixel hash for each file, as the scan and the reading ahead of an earlier version left it. */
	private function storePixelHash(string $hash, File ...$files): void {
		$rows = array_map(static fn (FileRow $row): FileRow => $row->withPixelHash($hash), $this->mapper()->rows($this->uid, array_map(static fn (File $file): int => $file->getId(), array_values($files))));
		$this->assertCount(count($files), $rows);
		$this->mapper()->saveFiles($this->uid, $rows);
		(new ReadAheadMapper($this->db))->save($this->uid, $rows);
	}

	// spec: SELFOLDERS-002.47
	public function testEqualHashesOfTheEarlierFormatNeverMakeAnEditedCopyReEncodedInAScan(): void {
		[$original, $copy, $folder] = $this->editedCopy();
		$this->scanToEnd($folder);
		$this->storePixelHash('2:' . str_repeat('b', 43) . '=', $original, $copy);

		$this->scanToEnd($folder);

		$pair = $this->mapper()->pairs($this->uid)[0];
		$this->assertSame([[$original->getId()], PairRow::PIXELS_DIFFER], [$pair->originals, $pair->pixels]);
	}

	// spec: SELFOLDERS-002.47, SELFOLDERS-005.7
	public function testACopyWithAHashOfTheEarlierFormatStaysAtTheCheckBeforeTheTrash(): void {
		[$original, $copy, $folder] = $this->editedCopy();
		$this->scanToEnd($folder);
		$now = (string)(new PixelHash())->of($original->getContent());
		$found = $this->mapper()->pairs($this->uid)[0];
		$this->mapper()->savePair($this->uid, new PairRow($found->copyId, $found->folderId, $found->scanId, $found->rule, $found->originals, PairRow::PIXELS_EQUAL));
		$this->mapper()->startRun($this->uid, 'run', [$folder->getId()], 20);
		$this->mapper()->logTags($this->uid, 'run', [new LogEntry($folder->getId(), $original->getId(), [], LogEntry::TAGGED, 21, null)]);
		$sent = [['copy' => [['fileId' => $copy->getId(), 'etag' => $copy->getEtag()]], 'original' => ['fileId' => $original->getId(), 'etag' => $original->getEtag()]]];
		$trash = fn (): string => Server::get(CopyTrashService::class)->trash($this->user(), $sent)['pairs'][0][0]['result'];

		$this->storePixelHash('2:' . substr($now, 2), $copy);
		$this->assertSame('not-comparable', Server::get(ScanService::class)->latest($this->user())['copies'][0]['pixels']);
		$this->assertSame('originalChanged', $trash());
		$this->assertTrue($this->home($this->uid)->nodeExists('selektion_a/a.jpg'));

		// The same hash in the current format passes, so the format alone kept the copy.
		$this->storePixelHash($now, $copy);
		$this->assertSame('trashed', $trash());
	}

	// spec: SELFOLDERS-002.47
	public function testAPhotoThatDoesNotArriveWholeIsStoredWithoutAHashInTheScanAndAtTheTrash(): void {
		[$original] = $this->editedCopy();
		$short = new PixelHash(arriving: static fn (string $picture): string => substr($picture, 0, -1));
		$folders = Server::get(UserFolderResolver::class);
		$photos = Server::get(UserPhotos::class);
		$row = FileRow::listed($original->getId(), FileRow::LIBRARY, $original->getId(), null, '/Photos/a.jpg', 1, $original->getEtag(), FileRow::RENDERED);

		$scanned = (new NodePhotoReader($folders, $photos, Server::get(HashSource::class), Server::get(ContentHashStore::class), new NullLogger(), pixels: $short))->withPixelHash($this->user(), $row);

		$this->assertSame([true, null], [$scanned->hasPixelHash(), $scanned->pixelHash]);
		$this->assertNull((new NodeOriginalReader($photos, Server::get(SettingsService::class), new NullLogger(), $short))->pixelHash($this->user(), $original->getId()));
	}

	/** @return array{?MatchRule, list<int>} the rule and originals a new scan finds for the folder's one copy */
	private function matchOf(Folder $folder): array {
		$this->scanToEnd($folder);
		$pairs = $this->mapper()->pairs($this->uid);
		$this->assertCount(1, $pairs);
		return [$pairs[0]->rule, $pairs[0]->originals];
	}

	// spec: SELFOLDERS-001.15
	public function testAScanAndACountLeaveOutWhatAdvancedPermissionsDeny(): void {
		$home = $this->files($this->uid, ['/Team/a.jpg', '/Team/open/b.jpg', '/Team/secret/c.jpg', '/Team/secret/c.xmp', '/Team/secret/inner/d.jpg']);
		$team = $home->get('Team');
		assert($team instanceof Folder);
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('get')->willReturn($this->behindAcl($team, ['secret' => 0]));
		$userFolder->method('getRelativePath')->willReturn('/Team');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($userFolder);
		$parts = [new UserFolderResolver($root), Server::get(LibraryRoot::class), new FileCacheLibrary($this->db, Server::get(IMimeTypeLoader::class)), Server::get(SettingsService::class), new NullLogger()];

		$copies = (new LibraryListing(...$parts))->copies($this->user(), [$team->getId() => '/Team']);

		$this->assertSame(['/Team/a.jpg', '/Team/open/b.jpg'], self::paths($copies->rows));
		$this->assertSame([$team->getId(), $home->get('Team/open')->getId()], $copies->folderIds);
		$this->assertSame(2, (new Candidates(...$parts))->folder($this->user(), 'Team')['photos']);
	}

	// spec: SELFOLDERS-006.8
	public function testAFolderHoldingWhatAdvancedPermissionsDenyIsNotEmptyAndStays(): void {
		$home = $this->files($this->uid, ['/Team/secret/c.jpg']);
		$team = $home->get('Team');
		assert($team instanceof Folder);
		// The user's listing of the folder is empty: its only subfolder is denied.
		$behind = $this->behindAcl($team, ['secret' => 0]);
		$this->assertSame([], $behind->getDirectoryListing());
		$trasher = $this->trasherOver($behind);
		$this->mapper()->startScan($this->uid, 'scan1', [$team->getId() => '/Team'], 10);
		$this->mapper()->setPass($this->uid, 'scan1', FolderRow::DONE, 20, 20);
		$service = new FolderTrashService($this->mapper(), $trasher, Server::get(OriginalsGuard::class));

		$this->assertSame([], $service->empty($this->user()));
		try {
			$service->trash($this->user(), $team->getId());
			$this->fail('A folder that holds what the user may not see must stay.');
		} catch (FolderNotEmptyException) {
			$this->assertTrue($home->nodeExists('Team/secret/c.jpg'));
			$this->assertCount(1, $this->mapper()->folders($this->uid));
		}
	}

	// spec: SELFOLDERS-006.7
	public function testAFolderTheFileCacheHoldsNothingInIsEmpty(): void {
		$folder = $this->folderAt($this->home($this->uid), 'Team');

		$this->assertTrue($this->trasherOver($this->behindAcl($folder, []))->isEmpty($this->user(), $folder->getId()));
	}

	/**
	 * Stores a scan of the folder that matched every copy it lists to `$originalId`, after step 2 moved copy 90 out of it.
	 * @param list<int> $excluded the copies the user excluded
	 */
	private function scanned(LibraryListing $listing, int $folderId, string $path, array $excluded, int $originalId): void {
		$mapper = $this->mapper();
		$copies = $listing->copies($this->user(), [$folderId => $path])->rows;
		$mapper->replaceFiles($this->uid, $copies);
		$mapper->keepPairs($this->uid, array_map(static fn (FileRow $row): int => $row->pictureId, $copies));
		$mapper->startScan($this->uid, 'scan', [$folderId => $path], 10);
		foreach ($copies as $copy) {
			$mapper->savePair($this->uid, new PairRow($copy->fileId, $folderId, 'scan', MatchRule::ContentHash, [$originalId], null));
		}
		foreach ($excluded as $copyId) {
			$mapper->setPairFlags($this->uid, $copyId, true, null);
		}
		$mapper->startRun($this->uid, 'run', [$folderId], 20);
		$mapper->logTags($this->uid, 'run', [new LogEntry($folderId, 90, [], LogEntry::TRASHED, 21, null)]);
	}

	/** @return array<string, array{string}> */
	public static function hiddenPhotos(): array {
		return [
			'in a hidden subfolder' => ['/selektion_a/.sub/x.jpg'],
			'below a hidden subfolder' => ['/selektion_a/.sub/in/x.jpg'],
			'a hidden file' => ['/selektion_a/.x.jpg'],
		];
	}

	// spec: DUPLICATES-006.14
	#[DataProvider('hiddenPhotos')]
	public function testAHiddenPhotoKeepsTheFolderLockedAndTheCopyInIt(string $hidden): void {
		Server::get(ISetupManager::class)->tearDown();
		Server::get(ISetupManager::class)->setupForUser($this->user());
		// Real JPEGs: a kept copy whose history cannot be read lets no copy go (DUPLICATES-006.28).
		$home = $this->files($this->uid, ['/Photos/b.jpg', '/Photos/x.jpg', '/selektion_a/b.jpg', $hidden], Fixture::read(__DIR__ . '/../../fixtures/selection-folders/camera.jpg'));
		$copy = $home->get('selektion_a/b.jpg');
		$keeper = $home->get('Photos/b.jpg');
		$this->scanned(Server::get(LibraryListing::class), $home->get('selektion_a')->getId(), '/selektion_a', [$copy->getId()], $keeper->getId());
		$request = [['tier' => 'same', 'keeper' => [['fileId' => $keeper->getId(), 'etag' => $keeper->getEtag()]], 'copies' => [[['fileId' => $copy->getId(), 'etag' => $copy->getEtag()]]]]];

		try {
			Server::get(DuplicateTrash::class)->trash($this->user(), $request);
			$this->fail('A copy left a folder whose hidden photo may still wait.');
		} catch (InvalidRequestException $refused) {
			$this->assertSame('locked', $refused->reason->value);
		}
		$this->assertTrue($home->nodeExists('selektion_a/b.jpg'));

		$home->get(ltrim($hidden, '/'))->delete();
		$answer = Server::get(DuplicateTrash::class)->trash($this->user(), $request);
		$this->assertSame('trashed', $answer[0][0][0]['result']->value);
	}

	// spec: DUPLICATES-006.14
	public function testAPhotoInASubfolderDeniedAtTheScanKeepsTheFolderLockedAlsoOnceItIsOpen(): void {
		$home = $this->files($this->uid, ['/Photos/b.jpg', '/selektion_team/b.jpg', '/selektion_team/secret/x.jpg']);
		$team = $home->get('selektion_team');
		assert($team instanceof Folder);
		$excluded = [$home->get('selektion_team/b.jpg')->getId(), $home->get('selektion_team/secret/x.jpg')->getId()];
		$original = $home->get('Photos/b.jpg')->getId();
		$open = $this->behindAcl($team, []);
		$this->scannedBehind($open, $excluded, $original);
		$this->assertSame([$team->getId()], $this->released($open), 'readable: every copy is settled');

		$denied = $this->behindAcl($team, ['secret' => 0]);
		$this->scannedBehind($denied, $excluded, $original);

		$this->assertSame([], $this->released($denied));
		$this->assertSame([], $this->released($open), 'opened to the user since the scan');
	}

	private function scanToEnd(Folder $folder): void {
		$scans = Server::get(ScanService::class);
		$status = $scans->start($this->user(), [$folder->getId()]);
		for ($chunk = 0; $chunk < 20 && !$status['done']; $chunk++) {
			$status = $scans->run($this->user(), $status['scanId']);
		}
		$this->assertTrue($status['done']);
	}

	/**
	 * Scans the folder as the page does, lets the user exclude every copy and logs that step 2 moved a copy out of it.
	 * @return array<int, ?MatchRule> what the scan found per copy
	 */
	private function scanAndExclude(Folder $folder): array {
		$scans = Server::get(ScanService::class);
		$this->scanToEnd($folder);
		$rules = [];
		foreach ($this->mapper()->pairs($this->uid) as $pair) {
			$rules[$pair->copyId] = $pair->rule;
			$scans->setPair($this->user(), $pair->copyId, ['excluded' => true]);
		}
		$this->mapper()->startRun($this->uid, 'run', [$folder->getId()], 20);
		$this->mapper()->logTags($this->uid, 'run', [new LogEntry($folder->getId(), 90, [], LogEntry::TRASHED, 21, null)]);
		return $rules;
	}

	/** @return list<int> the folders the app releases for the user */
	private function releasedNow(): array {
		return Server::get(ResolvedFolders::class)->released($this->uid);
	}

	// spec: DUPLICATES-006.14
	public function testAnOrdinaryFolderScannedInFullIsReleasedUntilAPhotoIsAdded(): void {
		// A hidden file that is no photo and hidden photos of sibling folders do not count.
		$home = $this->files($this->uid, ['/Photos/b.jpg', '/selektion_a/b.jpg', '/selektion_a/sub/c.jpg', '/selektion_a/.nomedia', '/selektion_a/.sub/note.txt', '/selektion_ab/.sub/y.jpg', '/selektionXa/.sub/z.jpg']);
		$folder = $this->folderAt($home, 'selektion_a');
		$this->assertSame([MatchRule::ContentHash, MatchRule::ContentHash], array_values($this->scanAndExclude($folder)));

		$this->assertSame([$folder->getId()], $this->releasedNow());

		$this->files($this->uid, ['/selektion_a/later.jpg']);
		$this->assertSame([], $this->releasedNow(), 'the scan does not know the new photo');
	}

	// spec: DUPLICATES-006.14
	public function testAPhotoHiddenAtTheScanAndVisibleNowKeepsTheFolderLockedUntilTheNextScan(): void {
		$home = $this->files($this->uid, ['/Photos/b.jpg', '/selektion_a/b.jpg', '/selektion_a/.sub/x.jpg']);
		$folder = $this->folderAt($home, 'selektion_a');
		$this->scanAndExclude($folder);

		$this->folderAt($home, 'selektion_a/.sub')->move($folder->getPath() . '/sub');

		$this->assertTrue($home->nodeExists('selektion_a/sub/x.jpg'));
		$this->assertSame([], $this->releasedNow());
		$this->scanAndExclude($folder);
		$this->assertSame([$folder->getId()], $this->releasedNow(), 'scanned and settled');
	}

	// spec: DUPLICATES-006.14
	public function testACopyWhoseOnlyOriginalIsHiddenKeepsTheFolderLocked(): void {
		$home = $this->files($this->uid, ['/Photos/.private/b.jpg', '/selektion_a/b.jpg']);
		$folder = $this->folderAt($home, 'selektion_a');
		$this->assertSame([null], array_values($this->scanAndExclude($folder)), 'the scan finds no original');
		$this->assertSame([], $this->releasedNow());

		$this->folderAt($home, 'Photos/.private')->move($this->folderAt($home, 'Photos')->getPath() . '/open');
		$this->assertSame([MatchRule::ContentHash], array_values($this->scanAndExclude($folder)));
		$this->assertSame([$folder->getId()], $this->releasedNow(), 'the original is visible');

		$this->folderAt($home, 'Photos/open')->move($this->folderAt($home, 'Photos')->getPath() . '/.again');
		$this->assertSame([], $this->releasedNow(), 'the original was hidden after the scan');
	}

	/** @param list<int> $excluded */
	private function scannedBehind(Folder $folder, array $excluded, int $originalId): void {
		$listing = new LibraryListing(new UserFolderResolver($this->rootOver($folder)), Server::get(LibraryRoot::class), $this->library(), Server::get(SettingsService::class), new NullLogger());
		$this->scanned($listing, $folder->getId(), '/selektion_team', $excluded, $originalId);
	}

	/** @return list<int> */
	private function released(Folder $folder): array {
		return (new ResolvedFolders($this->mapper(), $this->rootOver($folder), $this->library(), new NullLogger()))->released($this->uid);
	}

	private function library(): FileCacheLibrary {
		return new FileCacheLibrary($this->db, Server::get(IMimeTypeLoader::class));
	}

	/** The user's files with `$folder` in place of the folder of its id. */
	private function rootOver(Folder $folder): IRootFolder {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('get')->willReturn($folder);
		$userFolder->method('getFirstNodeById')->willReturnCallback(fn (int $id): ?Node => $id === $folder->getId() ? $folder : $this->home($this->uid)->getFirstNodeById($id));
		$userFolder->method('getRelativePath')->willReturn('/selektion_team');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($userFolder);
		return $root;
	}

	/** The trasher of a user whose files hold `$folder`. */
	private function trasherOver(Folder $folder): NodeFolderTrasher {
		$userFolder = $this->createStub(Folder::class);
		$userFolder->method('getFirstNodeById')->willReturn($folder);
		$userFolder->method('getRelativePath')->willReturn('/Team');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($userFolder);
		return new NodeFolderTrasher(new UserPhotos(new UserFolderResolver($root)), Server::get(IAppManager::class), Server::get(TrashNameSpacing::class), new NullLogger(), Server::get(FolderContents::class));
	}

	// spec: SELFOLDERS-002.20
	public function testAFileIdThatIsNoFolderOfTheUserIsRefused(): void {
		$home = $this->files($this->uid, ['/Photos/a.jpg']);
		$foreign = $this->files($this->otherUid, ['/Theirs/b.jpg'])->get('Theirs')->getId();
		$listing = Server::get(LibraryListing::class);

		foreach ([$home->get('Photos/a.jpg')->getId(), $foreign] as $id) {
			try {
				$listing->folders($this->user(), [$id]);
				$this->fail("accepted $id");
			} catch (\OCA\Honeycomb\Domain\InvalidRequestException $refused) {
				$this->assertSame('bad-file-id', $refused->reason->value);
			}
		}
	}

	// spec: SELFOLDERS-001.2, SELFOLDERS-001.3
	public function testCandidatesAreFoundByNameWithTheirPhotoCount(): void {
		$this->files($this->uid, ['/Photos/selektion-trip-a-2010/a.jpg', '/Photos/selektion-trip-a-2010/sub/b.jpg', '/Photos/Auswahl 2011/c.jpg', '/Photos/best-of-2014/d.jpg', '/Photos/trip-c/e.jpg', '/Trips/favourites/f.jpg']);
		$candidates = Server::get(Candidates::class);

		$found = array_map(static fn (array $c): array => [$c['path'], $c['photos'], $c['kind']], $candidates->candidates($this->user()));
		$added = $candidates->folder($this->user(), 'Trips/favourites');

		$this->assertSame([['/Photos/Auswahl 2011', 1, 'selection'], ['/Photos/best-of-2014', 1, 'doubtful'], ['/Photos/selektion-trip-a-2010', 2, 'selection']], $found);
		$this->assertSame(['/Trips/favourites', 'favourites', 1, null], [$added['path'], $added['name'], $added['photos'], $added['kind']]);
	}

	/**
	 * @param list<FileRow> $rows
	 * @return list<string>
	 */
	private static function paths(array $rows): array {
		$paths = array_map(static fn (FileRow $row): string => $row->path, $rows);
		sort($paths);
		return $paths;
	}
}
