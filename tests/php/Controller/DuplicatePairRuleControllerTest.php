<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\DuplicatePairRuleController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\FolderPair;
use OCA\Honeycomb\Domain\KeeperRule;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\FolderPairFinder;
use OCA\Honeycomb\Service\Duplicates\PairRulePreviewer;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class DuplicatePairRuleControllerTest extends TestCase {
	use FakeFiles;

	private const string TRIP = 'Photos/2020/2020-08 Gardasee';
	private const string BACKUP = 'Photos/Backup';
	private const string OTHER = 'Photos/Other';
	private const string SELECTION = 'Photos/Auswahl 2011';

	private FakePairRuleStore $store;
	/** @var array<string, string> the user's settings values by key */
	private array $stored = ['library_roots' => '["/Photos"]'];

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakePairRuleStore();
	}

	/** @return array{DuplicatePairRuleController, DuplicateFinder, FolderPairFinder} */
	private function wired(): array {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->user());
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(fn (string $userId, string $app, string $key, string $default = ''): string => $this->stored[$key] ?? $default);
		$config->method('deleteUserConfig')->willReturnCallback(function (string $userId, string $app, string $key): void {
			unset($this->stored[$key]);
		});
		$settings = new SettingsService($config);
		$library = new FakeLibraryFiles();
		$library->folders = [
			new LibraryFolder(500, '', 'r', Constants::PERMISSION_ALL),
			new LibraryFolder(601, '/2020/2020-08 Gardasee', 't', Constants::PERMISSION_ALL),
			new LibraryFolder(602, '/Backup', 'b', Constants::PERMISSION_ALL),
			new LibraryFolder(603, '/Auswahl 2011', 's', Constants::PERMISSION_ALL),
			new LibraryFolder(604, '/Other', 'o', Constants::PERMISSION_ALL),
		];
		$hashes = new FakeContentHashStore();
		foreach ([[1, 601, 'g1'], [2, 602, 'g1'], [3, 601, 'g2'], [4, 602, 'g2'], [5, 602, 'g3'], [6, 604, 'g3']] as [$fileId, $parent, $key]) {
			$library->hashable[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => "$key.jpg", 'size' => 100, 'etag' => "e$fileId"];
			$hashes->rows[$fileId] = new ContentHash($fileId, "e$fileId", 100, hash('sha256', $key));
		}
		$root = $this->rootWith([
			'/Photos' => $this->folder('/Photos', fileId: 500),
			'/' . self::TRIP => $this->folder('/' . self::TRIP, fileId: 601),
			'/' . self::BACKUP => $this->folder('/' . self::BACKUP, fileId: 602),
			'/' . self::SELECTION => $this->folder('/' . self::SELECTION, fileId: 603),
			'/' . self::OTHER => $this->folder('/' . self::OTHER, fileId: 604),
			'/Photos/x.jpg' => $this->file(700, '/Photos/x.jpg'),
			'/Archive/x' => $this->folder('/Archive/x', fileId: 605),
		]);
		$kinds = new FakeFolderKindStore();
		$folders = new UserFolderResolver($root);
		$rules = new PairRules($this->store, $settings, $folders, new LibraryRootsGuard($settings), $kinds);
		$finder = new DuplicateFinder($settings, new LibraryRoot($folders), $library, $hashes, new FakeVisualHashStore(), new FakeFlagStore(), new FakeXmpCacheStore(), new PhotoFacts($this->createStub(IFilesMetadataManager::class)), new FakeDuplicateDismissalStore(), $kinds, $rules);
		$request = $this->createStub(IRequest::class);
		$controller = new DuplicatePairRuleController(Application::APP_ID, $request, ApiResponseFixture::make($session, $request), $rules, new PairRulePreviewer($rules, $finder));
		return [$controller, $finder, new FolderPairFinder($finder)];
	}

	/** @return array<string, mixed> */
	private static function body(Http\Response $response): array {
		/** @var array<string, mixed> */
		return json_decode($response->render(), true);
	}

	/**
	 * The kept folder of each group, by the group's first lead.
	 * @return array<int, array{string, ?KeeperRule}>
	 */
	private function keepers(DuplicateFinder $finder): array {
		$kept = [];
		foreach ($finder->groups($this->user(), '') as $group) {
			/** @var DuplicateGroup $group */
			$kept[$group->copies[0]->lead] = [$group->copies[$group->keeper ?? 0]->folder, $group->rule];
		}
		ksort($kept);
		return $kept;
	}

	/** @return array<string, array{?string, string}> the pair of each two folders by id: its keep side and state */
	private function states(FolderPairFinder $pairs): array {
		return array_merge(...array_map(static fn (FolderPair $pair): array => [$pair->a->folderId . '-' . $pair->b->folderId => [$pair->keep, $pair->state()]], $pairs->pairs($this->user(), '')));
	}

	// spec: DUPLICATES-007.7, DUPLICATES-007.9
	public function testASavedRulePicksTheKeeperAndSetsThePairsState(): void {
		[$controller, $finder, $pairs] = $this->wired();

		$put = $controller->put(self::TRIP, '/' . self::BACKUP, self::BACKUP);

		$this->assertSame(Http::STATUS_OK, $put->getStatus());
		$this->assertSame(['a' => self::TRIP, 'b' => self::BACKUP, 'keep' => self::BACKUP], self::body($put));
		$this->assertEquals([new PairRule(601, 602, 602, 0)], $this->store->rules('alice'));
		$this->assertSame([1 => [self::BACKUP, KeeperRule::Folder], 3 => [self::BACKUP, KeeperRule::Folder], 5 => [self::BACKUP, KeeperRule::Oldest]], $this->keepers($finder));
		$this->assertSame(['601-602' => ['b', FolderPair::RULE], '604-602' => [null, FolderPair::NO_RULE]], $this->states($pairs));
	}

	// spec: DUPLICATES-007.7
	public function testDecidePerGroupReplacesTheRuleAndLeavesTheOtherRules(): void {
		[$controller, $finder, $pairs] = $this->wired();
		$controller->put(self::TRIP, self::BACKUP, self::BACKUP);

		$put = $controller->put(self::BACKUP, self::TRIP, null);

		$this->assertSame(['a' => self::BACKUP, 'b' => self::TRIP, 'keep' => null], self::body($put));
		$this->assertEquals([new PairRule(601, 602, null, 0)], $this->store->rules('alice'));
		$this->assertSame([1 => [self::TRIP, KeeperRule::Oldest], 3 => [self::TRIP, KeeperRule::Oldest], 5 => [self::BACKUP, KeeperRule::Oldest]], $this->keepers($finder));
		$this->assertSame(['601-602' => [null, FolderPair::NO_RULE], '604-602' => [null, FolderPair::NO_RULE]], $this->states($pairs));
	}

	/** @return array<string, array{mixed, mixed, mixed, int, string}> */
	public static function badRules(): array {
		return [
			'the same folder twice' => [self::TRIP, '/' . self::TRIP, self::TRIP, Http::STATUS_BAD_REQUEST, 'bad-value'],
			'keep outside the pair' => [self::TRIP, self::BACKUP, self::OTHER, Http::STATUS_BAD_REQUEST, 'bad-value'],
			'keep no path' => [self::TRIP, self::BACKUP, 5, Http::STATUS_BAD_REQUEST, 'bad-value'],
			'outside the roots' => ['Archive/x', self::BACKUP, self::BACKUP, Http::STATUS_BAD_REQUEST, 'bad-path'],
			'empty path' => ['', self::BACKUP, self::BACKUP, Http::STATUS_BAD_REQUEST, 'bad-path'],
			'no path' => [null, self::BACKUP, self::BACKUP, Http::STATUS_BAD_REQUEST, 'bad-path'],
			'a selection folder' => [self::SELECTION, self::BACKUP, self::BACKUP, Http::STATUS_BAD_REQUEST, 'locked'],
		];
	}

	// spec: DUPLICATES-007.9
	#[DataProvider('badRules')]
	public function testABadRuleStoresNothing(mixed $a, mixed $b, mixed $keep, int $status, string $reason): void {
		[$controller] = $this->wired();

		$put = $controller->put($a, $b, $keep);

		$this->assertSame([$status, ['error' => 'request', 'reason' => $reason]], [$put->getStatus(), self::body($put)]);
		$this->assertSame([], $this->store->rules('alice'));
	}

	// spec: DUPLICATES-007.9
	public function testAPathThatIsNoFolderIsNotFound(): void {
		[$controller] = $this->wired();

		$put = $controller->put('Photos/Nope', self::BACKUP, null);

		$this->assertSame(Http::STATUS_NOT_FOUND, $put->getStatus());
		$this->assertSame('folder-not-found', self::body($put)['error']);
		$this->assertSame([], $this->store->rules('alice'));
	}

	// spec: DUPLICATES-007.8
	public function testTheFolderPriorityMigratesIntoRulesOnce(): void {
		$this->stored['duplicate_folders'] = '["/Photos/Backup", "/Gone", "Photos/Other"]';
		[, $finder] = $this->wired();

		$kept = $this->keepers($finder);

		$this->assertEquals([new PairRule(602, 0, 602, 0), new PairRule(604, 0, 604, 2)], $this->store->rules('alice'));
		$this->assertArrayNotHasKey('duplicate_folders', $this->stored);
		$this->assertSame([1 => [self::BACKUP, KeeperRule::Folder], 3 => [self::BACKUP, KeeperRule::Folder], 5 => [self::BACKUP, KeeperRule::Folder]], $kept);
		$this->assertSame($kept, $this->keepers($finder));
		$this->assertCount(2, $this->store->rules('alice'));
	}

	// spec: DUPLICATES-002.18
	public function testARuleNamingAFolderThatIsGoneTakesNoPart(): void {
		$this->store->set('alice', new PairRule(601, 999, 999, 0));
		$this->store->set('alice', new PairRule(998, 0, 998, 0));
		[, $finder, $pairs] = $this->wired();

		$this->assertSame([1 => [self::TRIP, KeeperRule::Oldest], 3 => [self::TRIP, KeeperRule::Oldest], 5 => [self::BACKUP, KeeperRule::Oldest]], $this->keepers($finder));
		$this->assertSame(['601-602' => [null, FolderPair::NO_RULE], '604-602' => [null, FolderPair::NO_RULE]], $this->states($pairs));
	}

	// spec: DUPLICATES-007.10
	public function testThePreviewCountsTheRuleWithoutStoringIt(): void {
		$this->store->set('alice', new PairRule(601, 602, 601, 0));
		[$controller] = $this->wired();

		$preview = $controller->preview(self::TRIP, self::BACKUP, self::BACKUP);

		$this->assertSame(Http::STATUS_OK, $preview->getStatus());
		$this->assertSame(['groups' => 2, 'follow' => 2, 'decide' => 0, 'check' => 0, 'reasons' => [], 'merge' => ['ratings' => 0, 'tagSets' => 0, 'flags' => 0, 'labels' => 0, 'keepRaw' => 0]], self::body($preview));
		$this->assertEquals([new PairRule(601, 602, 601, 0)], $this->store->rules('alice'));
	}

	// spec: DUPLICATES-007.9
	public function testThePreviewNeedsARuleAndRefusesALockedPair(): void {
		[$controller] = $this->wired();

		$this->assertSame(['error' => 'request', 'reason' => 'bad-value'], self::body($controller->preview(self::TRIP, self::BACKUP, null)));
		$this->assertSame(['error' => 'request', 'reason' => 'locked'], self::body($controller->preview(self::SELECTION, self::BACKUP, self::BACKUP)));
	}

	public function testTheRoutesAreAWriteAndARead(): void {
		$put = new ReflectionMethod(DuplicatePairRuleController::class, 'put');
		$preview = new ReflectionMethod(DuplicatePairRuleController::class, 'preview');

		$this->assertSame(['verb' => 'PUT', 'url' => '/api/v1/duplicates/folders/rule'], $put->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertSame(['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS], $put->getAttributes(UserRateLimit::class)[0]->getArguments());
		$this->assertSame(['verb' => 'GET', 'url' => '/api/v1/duplicates/folders/preview'], $preview->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertSame(['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS], $preview->getAttributes(UserRateLimit::class)[0]->getArguments());
		$this->assertCount(1, $put->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $preview->getAttributes(NoAdminRequired::class));
	}
}
