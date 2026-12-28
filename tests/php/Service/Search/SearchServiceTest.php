<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Search;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Search\SearchCursors;
use OCA\Honeycomb\Service\Search\SearchScope;
use OCA\Honeycomb\Service\Search\SearchService;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\FakeHmac;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\DB\Exception as DbException;
use OCP\Files\GenericFileException;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;

final class SearchServiceTest extends TestCase {
	use FakeFiles;

	private FakeSearchRows $rows;
	private FakeFlagStore $flags;

	#[\Override]
	protected function setUp(): void {
		$this->rows = new FakeSearchRows();
		$this->flags = new FakeFlagStore();
	}

	/**
	 * The service over the fake file cache, with the library roots `$roots` but `/Gone` and the nodes `$nodes` resolvable.
	 * @param list<string> $roots
	 * @param array<string, \OCP\Files\Node|\Throwable> $nodes
	 */
	private function service(array $roots = ['/Photos'], array $nodes = []): SearchService {
		$present = array_values(array_diff($roots, ['/Gone']));
		$nodes += array_combine($present, array_map(fn (string $root): \OCP\Files\Node => $this->folder($root), $present));
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			static fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' && $roots !== [] ? json_encode($roots, JSON_THROW_ON_ERROR) : $default,
		);
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message, binary: true));
		$settings = new SettingsService($config);
		return new SearchService(new UserFolderResolver($this->rootWith($nodes)), $this->rows, new SearchCursors($crypto), new SearchScope($settings), $settings, $this->flags);
	}

	/**
	 * Every page of the run, following the cursors from the first.
	 * @return non-empty-list<array{matches: list<array{root: string, folder: string, permissions: int, name: string, files: list<array{fileId: int, name: string, kind: string, mime: string, size: int, mtime: int, etag: string, flag: ?string, keepRaw: ?bool, flagUpdated: ?int, sidecarEtag: ?string}>}>, scanned: int, folder: ?string, nextCursor: ?string, unreadable: list<array{path: string, reason: string}>}>
	 */
	private function pages(SearchService $service, string $q, string $root = '', string $path = ''): array {
		$pages = [];
		$cursor = '';
		do {
			$page = $service->page($this->user(), $q, $root, $path, $cursor);
			$pages[] = $page;
			$cursor = (string)$page['nextCursor'];
		} while ($page['nextCursor'] !== null && count($pages) < 100);
		return $pages;
	}

	/**
	 * The names of the matches of `$pages`, in order.
	 * @param list<array{matches: list<array{name: string, ...}>, ...}> $pages
	 * @return list<string>
	 */
	private static function names(array $pages): array {
		return array_merge(...array_map(static fn (array $page): array => array_column($page['matches'], 'name'), $pages));
	}

	/** @return list<string> `$count` JPEG names from `IMG_<$from>` on */
	private static function jpegs(int $from, int $count, string $prefix = 'IMG_'): array {
		return array_map(static fn (int $number): string => sprintf('%s%04d.JPG', $prefix, $number), range($from, $from + $count - 1));
	}

	/**
	 * Thirty folders of 100 photos each below `/Photos`, `F2` before `F10`, with the pairs `$extra` added by folder number.
	 * @param array<int, list<string>> $extra
	 */
	private function library(array $extra = []): void {
		$this->rows->add('/Photos');
		for ($number = 0; $number < 30; $number++) {
			$this->rows->add('/Photos/F' . $number, [...self::jpegs($number * 100, 100), ...($extra[$number] ?? [])]);
		}
	}

	// spec: SEARCH-004.1
	public function testTheFirstPageAnswersTheMatchesScannedAndTheNextCursor(): void {
		$this->library([0 => ['IMG_0042.CR3']]);

		$page = $this->service()->page($this->user(), '0042', '', '', '');

		$this->assertSame([['root' => '/Photos', 'folder' => '/Photos/F0', 'permissions' => Constants::PERMISSION_ALL, 'name' => 'IMG_0042']], array_map(static fn (array $match): array => array_diff_key($match, ['files' => true]), $page['matches']));
		$this->assertSame([['IMG_0042.CR3', 'raw', 'image/x-canon-cr3'], ['IMG_0042.JPG', 'rendered', 'image/jpeg']], array_map(static fn (array $file): array => [$file['name'], $file['kind'], $file['mime']], $page['matches'][0]['files']));
		$this->assertSame(998, $page['scanned']);
		$this->assertSame('/Photos/F9', $page['folder']);
		$this->assertNotNull($page['nextCursor']);
		$this->assertSame([], $page['unreadable']);
	}

	// spec: SEARCH-004.14
	public function testAMatchCarriesItsFolderPermissionsAndItsFilesFlags(): void {
		$this->rows->add('/Photos');
		$this->rows->add('/Photos/Locked', ['IMG_0042.JPG', 'IMG_0042.CR3'], null, Constants::PERMISSION_READ);
		$this->rows->add('/Photos/Open', ['IMG_0420.JPG']);
		$picked = $this->rows->idOf('IMG_0042.JPG');
		$this->flags->rows[$picked] = new FileFlag($picked, Flag::Picked, true, 1_700_000_100, 'alice', 'xmp-etag');

		$page = $this->service()->page($this->user(), '042', '', '', '');

		$this->assertSame([['/Photos/Locked', Constants::PERMISSION_READ], ['/Photos/Open', Constants::PERMISSION_ALL]], array_map(static fn (array $match): array => [$match['folder'], $match['permissions']], $page['matches']));
		$flagsOf = static fn (array $file): array => [$file['name'], $file['flag'], $file['keepRaw'], $file['flagUpdated'], $file['sidecarEtag']];
		$this->assertSame([['IMG_0042.CR3', null, null, null, null], ['IMG_0042.JPG', 'picked', true, 1_700_000_100, 'xmp-etag']], array_map($flagsOf, $page['matches'][0]['files']));
		$this->assertSame([['IMG_0420.JPG', null, null, null, null]], array_map($flagsOf, $page['matches'][1]['files']));
	}

	// spec: SEARCH-004.2
	public function testFollowingTheCursorsFindsEveryMatchOnceInTheTreeOrder(): void {
		$extra = [];
		for ($number = 0; $number < 12; $number++) {
			$extra[$number * 2] = $number % 2 === 0 ? ["DOLO_$number.CR3", "DOLO_$number.JPG"] : ["DOLO_$number.JPG"];
		}
		$this->library($extra);

		$pages = $this->pages($this->service(), 'dolo');

		$this->assertSame(array_map(static fn (int $number): string => "DOLO_$number", range(0, 11)), self::names($pages));
		$this->assertSame(3012, array_sum(array_column($pages, 'scanned')));
		$this->assertGreaterThan(3, count($pages));
		$this->assertNull($pages[array_key_last($pages)]['nextCursor']);
	}

	// spec: SEARCH-004.3
	public function testAPageReadsAtMostAThousandRows(): void {
		$this->rows->add('/Photos')->add('/Photos/Big', self::jpegs(0, 2500));
		$service = $this->service();

		$first = $service->page($this->user(), 'img', '', '', '');

		$this->assertSame(1000, $this->rows->read);
		$this->assertLessThanOrEqual(3, $this->rows->calls);
		$this->assertCount(999, $first['matches']);
		$this->rows->reset();
		$second = $service->page($this->user(), 'img', '', '', (string)$first['nextCursor']);
		$this->assertSame(1000, $this->rows->read);
		$this->assertSame('IMG_0999', $second['matches'][0]['name']);
	}

	// spec: SEARCH-004.4
	public function testAPairAtThePageBoundaryIsOneMatchOnOnePage(): void {
		$this->rows->add('/Photos')->add('/Photos/A', [...self::jpegs(0, 999), 'IMG_0999.CR3', 'IMG_0999.JPG']);

		$pages = $this->pages($this->service(), '0999');

		$this->assertCount(2, $pages);
		$this->assertSame([], $pages[0]['matches']);
		$this->assertSame(999, $pages[0]['scanned']);
		$this->assertSame(['IMG_0999.CR3', 'IMG_0999.JPG'], array_column($pages[1]['matches'][0]['files'], 'name'));
		$this->assertSame(1000, array_sum(array_column($pages, 'scanned')));
	}

	// spec: SEARCH-004.5
	public function testAPathLimitsTheWalkToItsFolderAndBelow(): void {
		$this->rows->add('/Photos')->add('/Photos/2025')->add('/Photos/2025/A', ['DOLO_1.JPG'])->add('/Photos/2026')->add('/Photos/2026/B', ['DOLO_2.JPG'])->add('/Photos/2026B', ['DOLO_3.JPG']);

		$pages = $this->pages($this->service(nodes: ['/Photos/2026' => $this->folder('/Photos/2026')]), 'dolo', '/Photos', 'Photos/2026');

		$this->assertSame([['root' => '/Photos', 'folder' => '/Photos/2026/B', 'permissions' => Constants::PERMISSION_ALL, 'name' => 'DOLO_2']], array_map(static fn (array $match): array => array_diff_key($match, ['files' => true]), $pages[0]['matches']));
		$this->assertNull($pages[0]['nextCursor']);
	}

	// spec: SEARCH-004.5
	public function testWithoutARootEveryRootIsWalkedInTheOrderOfTheList(): void {
		$this->rows->add('/A', ['DOLO_A.JPG'])->add('/B', ['DOLO_B.JPG']);

		$pages = $this->pages($this->service(['/B', '/A']), 'dolo');

		$this->assertSame(['DOLO_B', 'DOLO_A'], self::names($pages));
		$this->assertSame(['/B', '/A'], array_merge(...array_map(static fn (array $page): array => array_column($page['matches'], 'root'), $pages)));
	}

	// spec: SEARCH-004.5
	public function testWithoutLibraryRootsTheWholeHomeFolderIsWalked(): void {
		$this->rows->add('/', ['DOLO_0.JPG'])->add('/Any/Where', ['DOLO_1.JPG']);

		$this->assertSame(['DOLO_0', 'DOLO_1'], self::names($this->pages($this->service([]), 'dolo')));
		$this->assertSame(['DOLO_1'], self::names($this->pages($this->service([], ['/Any' => $this->folder('/Any')]), 'dolo', '/', '/Any')));
	}

	// spec: SEARCH-004.7
	public function testAnUnreadableFolderIsNamedAndTheWalkGoesOn(): void {
		$this->rows->add('/Photos')->add('/Photos/ext', [], SearchFolder::UNAVAILABLE)->add('/Photos/locked', [], SearchFolder::NOT_READABLE)->add('/Photos/z', ['DOLO_1.JPG']);

		$page = $this->service()->page($this->user(), 'dolo', '', '', '');

		$this->assertSame([['path' => '/Photos/ext', 'reason' => 'unavailable'], ['path' => '/Photos/locked', 'reason' => 'not-readable']], $page['unreadable']);
		$this->assertSame(['DOLO_1'], self::names([$page]));
		$this->assertSame('/Photos/z', $page['folder']);
	}

	// spec: SEARCH-004.7
	public function testAFolderThatBecameUnreadableWhereThePageStoppedIsNamed(): void {
		$this->rows->add('/Photos')->add('/Photos/A', self::jpegs(0, 1500));
		$service = $this->service();
		$first = $service->page($this->user(), 'img', '', '', '');
		$this->rows->add('/Photos/A', [], SearchFolder::NOT_READABLE);

		$second = $service->page($this->user(), 'img', '', '', (string)$first['nextCursor']);

		$this->assertSame([['path' => '/Photos/A', 'reason' => 'not-readable']], $second['unreadable']);
		$this->assertNull($second['nextCursor']);
	}

	// spec: SEARCH-004.7
	public function testARemovedLibraryRootIsNamedAndTheRunGoesOn(): void {
		$this->rows->add('/Photos', ['DOLO_1.JPG']);

		$pages = $this->pages($this->service(['/Gone', '/Photos']), 'dolo');

		$this->assertSame([['path' => '/Gone', 'reason' => 'unavailable']], array_merge(...array_column($pages, 'unreadable')));
		$this->assertSame(['DOLO_1'], self::names($pages));
	}

	// spec: SEARCH-004.7
	public function testALibraryRootTheUserMayNoLongerReadIsNamed(): void {
		$pages = $this->pages($this->service(['/Photos'], ['/Photos' => $this->folder('/Photos', false)]), 'dolo');

		$this->assertSame([['path' => '/Photos', 'reason' => 'not-readable']], $pages[0]['unreadable']);
		$this->assertNull($pages[0]['nextCursor']);
	}

	// spec: SEARCH-004.8
	public function testACursorOfAnotherQueryIsABadCursor(): void {
		$this->library();
		$service = $this->service();
		$cursor = (string)$service->page($this->user(), 'dolo', '', '', '')['nextCursor'];

		$this->assertBad(Reason::BadCursor, fn () => $service->page($this->user(), 'img', '', '', $cursor));
		$this->assertBad(Reason::BadCursor, fn () => $service->page($this->user(), 'dolo', '/Photos', '/Photos/F1', $cursor));
		$this->assertBad(Reason::BadCursor, fn () => $service->page($this->user(), 'dolo', '', '', 'forged.cursor'));
	}

	// spec: SEARCH-004.8
	public function testACursorFromBeforeTheRootsChangedIsABadCursor(): void {
		$this->library();
		$cursor = (string)$this->service(['/Photos', '/Other'])->page($this->user(), 'dolo', '', '', '')['nextCursor'];

		$this->assertBad(Reason::BadCursor, fn () => $this->service(['/Photos'])->page($this->user(), 'dolo', '', '', $cursor));
	}

	// spec: SEARCH-004.9
	public function testACursorWhoseFolderWasRemovedGoesOnWithTheNextFolder(): void {
		$this->rows->add('/Photos')->add('/Photos/A', self::jpegs(0, 1000))->add('/Photos/B', ['DOLO_B.JPG'])->add('/Photos/C', ['DOLO_C.JPG']);
		$service = $this->service();
		$first = $service->page($this->user(), 'dolo', '', '', '');
		$this->rows->remove('/Photos/B');

		$second = $service->page($this->user(), 'dolo', '', '', (string)$first['nextCursor']);

		$this->assertSame('/Photos/A', $first['folder']);
		$this->assertSame(1000, $first['scanned']);
		$this->assertSame(['DOLO_C'], self::names([$second]));
		$this->assertSame(1, $second['scanned']);
	}

	// spec: SEARCH-004.9
	public function testACursorInsideARemovedFolderGoesOnWithTheNextFolder(): void {
		$this->rows->add('/Photos')->add('/Photos/A', self::jpegs(0, 1500))->add('/Photos/B', ['DOLO_B.JPG']);
		$service = $this->service();
		$first = $service->page($this->user(), 'dolo', '', '', '');
		$this->rows->remove('/Photos/A');

		$second = $service->page($this->user(), 'dolo', '', '', (string)$first['nextCursor']);

		$this->assertSame(['DOLO_B'], self::names([$second]));
		$this->assertSame(1, $second['scanned']);
	}

	// spec: SEARCH-004.10
	public function testAShortQueryIsABadValue(): void {
		$this->assertBad(Reason::BadValue, fn () => $this->service()->page($this->user(), ' a ', '', '', ''));
	}

	// spec: SEARCH-004.11
	public function testARootThatIsNoLibraryRootIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);

		$this->service(['/Photos'], ['/Other' => $this->folder('/Other')])->page($this->user(), 'dolo', '/Other', '', '');
	}

	// spec: SEARCH-004.11
	public function testAPathOutsideTheRootIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);

		$this->service(['/Photos'], ['/PhotosB' => $this->folder('/PhotosB')])->page($this->user(), 'dolo', '/Photos', '/PhotosB', '');
	}

	// spec: SEARCH-004.11
	public function testAPathThatDoesNotExistIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);

		$this->service()->page($this->user(), 'dolo', '/Photos', '/Photos/none', '');
	}

	// spec: SEARCH-004.11
	public function testAChosenRootThatWasRemovedIsNotFound(): void {
		$this->expectException(FolderNotFoundException::class);

		$this->service(['/Photos', '/Gone'])->page($this->user(), 'dolo', '/Gone', '', '');
	}

	// spec: SEARCH-004.11
	public function testAChosenRootTheUserMayNotReadIsRefused(): void {
		$this->expectException(FolderNotReadableException::class);

		$this->service(['/Photos'], ['/Photos' => $this->folder('/Photos', false)])->page($this->user(), 'dolo', '/Photos', '', '');
	}

	public function testAPathWithoutARootIsABadValue(): void {
		$this->assertBad(Reason::BadValue, fn () => $this->service()->page($this->user(), 'dolo', '', '/Photos', ''));
	}

	public function testADatabaseFailureMidPageFailsThePageSoTheCursorCanBeSentAgain(): void {
		$this->rows->add('/Photos')->add('/Photos/A', self::jpegs(0, 1500));
		$service = $this->service();
		$cursor = (string)$service->page($this->user(), 'img', '', '', '')['nextCursor'];
		$this->rows->failing = 'filesAfter';

		try {
			$service->page($this->user(), 'img', '', '', $cursor);
			$this->fail('the page was answered');
		} catch (GenericFileException $e) {
			$this->assertInstanceOf(DbException::class, $e->getPrevious());
		}
		$this->rows->failing = null;
		$this->assertSame('IMG_0999', $service->page($this->user(), 'img', '', '', $cursor)['matches'][0]['name']);
	}

	public function testADatabaseFailureReadingWholeFoldersFailsThePage(): void {
		$this->library();
		$this->rows->failing = 'files';

		$this->expectException(GenericFileException::class);

		$this->service()->page($this->user(), 'img', '', '', '');
	}

	private function assertBad(Reason $reason, \Closure $page): void {
		try {
			$page();
			$this->fail('the page was answered');
		} catch (InvalidRequestException $e) {
			$this->assertSame($reason, $e->reason);
		}
	}
}
