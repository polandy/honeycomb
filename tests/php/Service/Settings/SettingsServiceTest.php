<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Settings;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use OCP\Config\IUserConfig;
use OCP\IUser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;

final class SettingsServiceTest extends TestCase {
	/** @var array<string, string> */
	private array $stored = [];

	private function service(): SettingsService {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => $this->stored["$userId/$app/$key"] ?? $default,
		);
		$config->method('setValueString')->willReturnCallback(
			function (string $userId, string $app, string $key, string $value): bool {
				$this->stored["$userId/$app/$key"] = $value;
				return true;
			},
		);
		$config->method('deleteUserConfig')->willReturnCallback(
			function (string $userId, string $app, string $key): void {
				unset($this->stored["$userId/$app/$key"]);
			},
		);
		return new SettingsService($config);
	}

	/** The value stored under the key, decoded; a method so psalm does not narrow the property. */
	private function storedValue(string $key): mixed {
		return json_decode($this->stored["alice/honeycomb/$key"] ?? 'null', true);
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	// spec: SETTINGS-001.1
	public function testNothingStoredIsAnEmptyObject(): void {
		$this->assertEquals(new stdClass(), $this->service()->get($this->user()));
	}

	// spec: SETTINGS-001.2
	public function testStoresTheObjectAsJsonUnderTheSettingsKey(): void {
		$service = $this->service();

		$service->save($this->user(), ['viKeys' => true, 'rawExtensions' => ['nef']]);

		$this->assertSame('{"viKeys":true,"rawExtensions":["nef"]}', $this->stored['alice/honeycomb/settings']);
		$this->assertSame('{"viKeys":true,"rawExtensions":["nef"]}', json_encode($service->get($this->user())));
	}

	// spec: SETTINGS-001.2
	public function testAnEmptyObjectIsStoredAsAnObject(): void {
		$service = $this->service();

		$service->save($this->user(), []);

		$this->assertSame('{}', $this->stored['alice/honeycomb/settings']);
	}

	// spec: SETTINGS-001.3
	public function testCorruptStoredJsonReadsAsAnEmptyObject(): void {
		$this->stored['alice/honeycomb/settings'] = '{"viKeys":';

		$this->assertEquals(new stdClass(), $this->service()->get($this->user()));
	}

	// spec: SETTINGS-001.3
	public function testAStoredListReadsAsAnEmptyObject(): void {
		$this->stored['alice/honeycomb/settings'] = '[1,2]';

		$this->assertEquals(new stdClass(), $this->service()->get($this->user()));
	}

	/** @return array<string, array{mixed}> */
	public static function invalidSettings(): array {
		return ['a list' => [[1, 2]], 'a string' => ['viKeys'], 'a number' => [3], 'null' => [null]];
	}

	// spec: SETTINGS-001.4
	#[DataProvider('invalidSettings')]
	public function testRefusesSettingsThatAreNotAnObject(mixed $settings): void {
		$this->expectException(InvalidRequestException::class);

		$this->service()->save($this->user(), $settings);
	}

	// spec: SETTINGS-001.4
	public function testRefusesSettingsOverTheSizeLimit(): void {
		$service = $this->service();

		$this->assertSame(Reason::TooLarge, ReasonOf::call(fn () => $service->save($this->user(), ['note' => str_repeat('x', SettingsService::MAX_BYTES)])));
		$this->assertSame([], $this->stored);
	}

	// spec: SETTINGS-001.4
	public function testAcceptsSettingsAtTheSizeLimit(): void {
		$settings = ['note' => str_repeat('x', SettingsService::MAX_BYTES - strlen('{"note":""}'))];

		$this->service()->save($this->user(), $settings);

		$this->assertSame(SettingsService::MAX_BYTES, strlen($this->stored['alice/honeycomb/settings']));
	}

	// spec: SETTINGS-001.2
	public function testTheObjectIsStoredWithoutTheLists(): void {
		$this->service()->save($this->user(), ['viKeys' => true, 'moveRecent' => ['/A'], 'moveFavourites' => ['/B'], 'moveJobCodes' => ['Shoot'], 'libraryRoots' => ['/C']]);

		$this->assertSame(['alice/honeycomb/settings' => '{"viKeys":true}'], $this->stored);
	}

	// spec: SETTINGS-001.31
	public function testAListIsStoredUnderItsOwnKeyAndReadInTheObject(): void {
		$service = $this->service();
		$service->save($this->user(), ['viKeys' => true]);

		$saved = $service->saveList($this->user(), 'moveRecent', ['/B', '/A']);
		$service->saveList($this->user(), 'moveFavourites', []);
		$service->saveList($this->user(), 'moveJobCodes', ['Hochzeit Müller']);
		$service->saveList($this->user(), 'libraryRoots', ['/Photos']);

		$this->assertSame(['/B', '/A'], $saved);
		$this->assertSame(['/B', '/A'], $this->storedValue('move_recent'));
		$this->assertSame(['Hochzeit Müller'], $this->storedValue('move_job_codes'));
		$this->assertEquals((object)['viKeys' => true, 'moveRecent' => ['/B', '/A'], 'moveFavourites' => [], 'moveJobCodes' => ['Hochzeit Müller'], 'libraryRoots' => ['/Photos']], $service->get($this->user()));
	}

	// spec: DUPLICATES-007.8
	public function testTheOldFolderPriorityIsReadForItsMigrationAndThenForgotten(): void {
		$service = $this->service();
		$this->assertNull($service->legacyDuplicateFolders('alice'));
		$this->stored['alice/honeycomb/duplicate_folders'] = '["/A",1,"/B"]';

		$this->assertSame(['/A', '/B'], $service->legacyDuplicateFolders('alice'));
		$this->assertObjectNotHasProperty('duplicateFolders', $service->get($this->user()));
		$service->forgetDuplicateFolders('alice');
		$this->assertNull($service->legacyDuplicateFolders('alice'));
	}

	// spec: DUPLICATES-007.8
	public function testABrokenOldFolderPriorityReadsAsEmptyAndTheListRouteIsGone(): void {
		$this->stored['alice/honeycomb/duplicate_folders'] = '"nope"';

		$this->assertSame([], $this->service()->legacyDuplicateFolders('alice'));
		$this->assertSame(Reason::UnknownName, ReasonOf::call(fn () => $this->service()->saveList($this->user(), 'duplicateFolders', ['/A'])));
	}

	// spec: SETTINGS-001.31
	public function testAListIsStoredUnderItsOwnKeyAndReadInTheObject(): void {
		$service = $this->service();
		$service->save($this->user(), ['viKeys' => true]);

		$saved = $service->saveList($this->user(), 'moveRecent', ['/B', '/A']);
		$service->saveList($this->user(), 'moveFavourites', []);
		$service->saveList($this->user(), 'moveJobCodes', ['Hochzeit Müller']);
		$service->saveList($this->user(), 'libraryRoots', ['/Photos']);

		$this->assertSame(['/B', '/A'], $saved);
		$this->assertSame(['/B', '/A'], $this->storedValue('move_recent'));
		$this->assertSame(['Hochzeit Müller'], $this->storedValue('move_job_codes'));
		$this->assertEquals((object)['viKeys' => true, 'moveRecent' => ['/B', '/A'], 'moveFavourites' => [], 'moveJobCodes' => ['Hochzeit Müller'], 'libraryRoots' => ['/Photos']], $service->get($this->user()));
	}

	// spec: SETTINGS-001.42
	public function testTheDuplicateFolderPriorityIsAListInItsOwnKey(): void {
		$service = $this->service();
		$this->assertSame([], $service->duplicateFolders('alice'));

		$saved = $service->saveList($this->user(), 'duplicateFolders', ['/Photos/Originals', '/Backup']);

		$this->assertSame(['/Photos/Originals', '/Backup'], $saved);
		$this->assertSame(['/Photos/Originals', '/Backup'], $this->storedValue('duplicate_folders'));
		$this->assertSame(['/Photos/Originals', '/Backup'], $service->duplicateFolders('alice'));
		$this->assertEquals(['/Photos/Originals', '/Backup'], $service->get($this->user())->duplicateFolders);
	}

	// spec: SETTINGS-001.42
	public function testABrokenDuplicateFolderPriorityReadsAsEmpty(): void {
		$this->stored['alice/honeycomb/duplicate_folders'] = '"nope"';

		$this->assertSame([], $this->service()->duplicateFolders('alice'));
		$this->stored['alice/honeycomb/duplicate_folders'] = '["/A",1,"/B"]';
		$this->assertSame(['/A', '/B'], $this->service()->duplicateFolders('alice'));
	}

	// spec: SETTINGS-001.31
	public function testSavingTheObjectKeepsTheListsOfAnotherTab(): void {
		$service = $this->service();
		$service->saveList($this->user(), 'moveRecent', ['/New']);

		$service->save($this->user(), ['viKeys' => true, 'moveRecent' => ['/Old']]);

		$this->assertSame(['/New'], $service->get($this->user())->moveRecent);
	}

	/** @return array<string, array{string, mixed, Reason}> */
	public static function invalidLists(): array {
		return [
			'an unknown name' => ['moveTemplate', ['/A'], Reason::UnknownName],
			'an object' => ['moveRecent', ['a' => '/A'], Reason::NotAList],
			'a number in it' => ['moveRecent', ['/A', 3], Reason::NotAList],
			'a string' => ['libraryRoots', '/A', Reason::NotAList],
			'null' => ['moveFavourites', null, Reason::NotAList],
			'over the size limit' => ['moveRecent', [str_repeat('x', SettingsService::MAX_BYTES)], Reason::TooLarge],
			'a root twice' => ['libraryRoots', ['/Photos', '/Photos/'], Reason::Duplicate],
			'a root inside another' => ['libraryRoots', ['/Photos', '/Photos/2019'], Reason::BadValue],
			'a root holding another' => ['libraryRoots', ['/Photos/2019', '/Photos'], Reason::BadValue],
			'the home folder' => ['libraryRoots', ['/'], Reason::BadValue],
		];
	}

	// spec: SETTINGS-001.31, SETTINGS-001.35
	#[DataProvider('invalidLists')]
	public function testRefusesAnythingButAKnownListOfStrings(string $name, mixed $items, Reason $reason): void {
		$this->assertSame($reason, ReasonOf::call(fn () => $this->service()->saveList($this->user(), $name, $items)));
		$this->assertSame([], $this->stored);
	}

	// spec: SETTINGS-001.35
	public function testAcceptsRootsThatShareOnlyAPrefix(): void {
		$this->assertSame(['/Photos', '/Photos2'], $this->service()->saveList($this->user(), 'libraryRoots', ['/Photos', '/Photos2']));
		$this->assertSame([], $this->service()->saveList($this->user(), 'libraryRoots', []));
	}

	// spec: SETTINGS-001.35
	public function testOtherListsMayRepeat(): void {
		$this->assertSame(['/A', '/A/B', '/A'], $this->service()->saveList($this->user(), 'moveRecent', ['/A', '/A/B', '/A']));
	}

	// spec: SETTINGS-001.31
	public function testAcceptsAListAtTheSizeLimit(): void {
		$this->service()->saveList($this->user(), 'moveRecent', [str_repeat('x', SettingsService::MAX_BYTES - strlen('[""]'))]);

		$this->assertSame(SettingsService::MAX_BYTES, strlen($this->stored['alice/honeycomb/move_recent']));
	}

	// spec: SETTINGS-001.32
	public function testAListStillInTheObjectIsReadAndCarriedOverOnTheNextSave(): void {
		$this->stored['alice/honeycomb/settings'] = '{"viKeys":true,"moveRecent":["/A"],"libraryRoots":["/Photos"]}';
		$this->stored['alice/honeycomb/library_roots'] = '["/Phone"]';
		$service = $this->service();

		$read = $service->get($this->user());
		$service->save($this->user(), ['viKeys' => false]);

		$this->assertEquals((object)['viKeys' => true, 'moveRecent' => ['/A'], 'libraryRoots' => ['/Phone']], $read);
		$this->assertSame(['viKeys' => false], $this->storedValue('settings'));
		$this->assertSame(['/A'], $this->storedValue('move_recent'));
		$this->assertSame(['/Phone'], $this->storedValue('library_roots'));
		$this->assertNull($this->storedValue('move_favourites'));
	}

	// spec: SETTINGS-001.3
	public function testABrokenStoredListReadsAsEmpty(): void {
		$this->stored['alice/honeycomb/move_recent'] = '{"a":1}';

		$this->assertSame([], $this->service()->get($this->user())->moveRecent);
	}

	// spec: LISTING-004.8
	public function testThePairingListsAreTheStoredOnesOrTheDefaults(): void {
		$this->stored['alice/honeycomb/settings'] = '{"rawExtensions":["X3F"],"renderedExtensions":["jpg"]}';
		$this->stored['bob/honeycomb/settings'] = '{"rawExtensions":["jpg"],"renderedExtensions":["jpg"]}';

		$this->assertSame(['raw', null], [$this->service()->pairing('alice')->roleOf('x3f'), $this->service()->pairing('alice')->roleOf('nef')]);
		$this->assertSame(['raw', 'rendered'], [$this->service()->pairing('bob')->roleOf('nef'), $this->service()->pairing('bob')->roleOf('jpg')]);
		$this->assertSame('raw', $this->service()->pairing('carol')->roleOf('NEF'));
	}
}
