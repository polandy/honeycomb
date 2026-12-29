<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FlagMapper;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Trash\RejectsListing;
use OCP\Constants;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\IGroupManager;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use PHPUnit\Framework\Attributes\Group;

/** The `shared` of the rejects listing against the share providers of each Nextcloud (DELETE-005.5; ADR 0135). */
#[Group('canary')]
final class RejectsListingSharesTest extends DbTestCase {
	use UserFiles;

	private const string PASSWORD = 'honeycomb-shares-Passw0rd-long!';
	private const string GROUP = 'hc-reject-shares';
	private const string PAST = '2020-01-01 00:00:00';

	private IUserManager $users;
	private static int $usersMade = 0;
	private string $uid = '';
	private string $otherUid = '';

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		// Users per test: Nextcloud keeps the mounts of a deleted user for the rest of the process.
		$number = ++self::$usersMade;
		$this->uid = "hc-reject-shares-$number";
		$this->otherUid = "hc-reject-sharer-$number";
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
			$this->users->createUser($uid, self::PASSWORD);
		}
		Server::get(IGroupManager::class)->createGroup(self::GROUP);
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
		}
		Server::get(IGroupManager::class)->get(self::GROUP)?->delete();
		parent::tearDown();
	}

	// spec: DELETE-005.5
	public function testEveryKindOfShareOnAFileAFolderOrAFolderAboveCounts(): void {
		$names = ['Plain', 'UserFile', 'GroupFolder', 'LinkFile', 'LinkFolder', 'Above/Kids', 'MailFile', 'RemoteFolder', 'TeamFile', 'Expired', 'Note', 'Child'];
		$photos = $this->rejectIn($names);
		$this->shareWith($photos->get('UserFile/A.jpg'), IShare::TYPE_USER, $this->otherUid);
		$this->shareWith($photos->get('GroupFolder'), IShare::TYPE_GROUP, self::GROUP);
		$this->shareWith($photos->get('LinkFile/A.jpg'), IShare::TYPE_LINK);
		$this->shareWith($photos->get('LinkFolder'), IShare::TYPE_LINK);
		$this->shareWith($photos->get('Above'), IShare::TYPE_USER, $this->otherUid);
		$this->shareRow($photos->get('MailFile/A.jpg'), IShare::TYPE_EMAIL, 'lena@example.com');
		$this->shareRow($photos->get('RemoteFolder'), IShare::TYPE_REMOTE, 'lena@cloud.example.com');
		$this->shareRow($photos->get('TeamFile/A.jpg'), IShare::TYPE_CIRCLE, 'hc-team');
		$this->shareRow($photos->get('Expired/A.jpg'), IShare::TYPE_USER, $this->otherUid, self::PAST);
		$this->shareWith($this->folderAt($photos, 'Note')->newFile('note.txt', 'x'), IShare::TYPE_USER, $this->otherUid);
		$this->shareWith($this->folderAt($photos, 'Child/Prints'), IShare::TYPE_USER, $this->otherUid);

		$this->assertEquals(array_replace(array_fill_keys($names, true), ['Plain' => false]), $this->sharedByFolder());
		$this->assertSame(1, $this->sharesOf($photos->get('Expired/A.jpg')), 'the listing deletes no expired share');
	}

	// spec: DELETE-005.5
	public function testAReceivedShareCountsOnlyOnceTheUserSharesItOn(): void {
		$this->rejectIn(['Trip', 'Plain']);
		$lent = $this->folderAt($this->home($this->otherUid), 'Lent');
		$this->share($lent, Constants::PERMISSION_ALL, '/Photos/Trip/Lent');

		$received = $this->sharedByFolder();
		$this->shareWith($this->home($this->uid)->get('Photos/Trip/Lent'), IShare::TYPE_GROUP, self::GROUP);

		$this->assertEquals(['Trip' => false, 'Plain' => false], $received);
		$this->assertEquals(['Trip' => true, 'Plain' => false], $this->sharedByFolder());
	}

	/**
	 * A rejected `A.jpg` in each folder of the user's `Photos`.
	 * @param list<string> $folders
	 */
	private function rejectIn(array $folders): Folder {
		$photos = $this->files($this->uid, array_map(static fn (string $folder): string => "Photos/$folder/A.jpg", $folders))->get('Photos');
		assert($photos instanceof Folder);
		(new FlagMapper($this->db))->save(array_map(static fn (string $folder): FileFlag => new FileFlag($photos->get("$folder/A.jpg")->getId(), Flag::Rejected, false, 1), $folders));
		return $photos;
	}

	/** @return array<string, bool> by folder below `Photos` */
	private function sharedByFolder(): array {
		$user = $this->users->get($this->uid);
		assert($user instanceof IUser);
		$folders = Server::get(RejectsListing::class)->list($user, '/Photos', '', true)['folders'];
		return array_combine(array_map(static fn (string $path): string => substr($path, strlen('/Photos/')), array_column($folders, 'path')), array_column($folders, 'shared'));
	}

	/** @param IShare::TYPE_* $type */
	private function shareWith(Node $node, int $type, ?string $with = null): void {
		$shares = Server::get(IShareManager::class);
		$share = $shares->newShare()->setNode($node)->setShareType($type)->setSharedBy($this->uid)->setPermissions(Constants::PERMISSION_READ);
		if ($with !== null) {
			$share->setSharedWith($with);
		}
		$shares->createShare($share);
	}

	/** Stores a share as its provider does, without the mail, the remote server or the team it needs. */
	private function shareRow(Node $node, int $type, string $with, ?string $expires = null): void {
		$insert = $this->db->getQueryBuilder();
		$insert->insert('share')->values([
			'share_type' => $insert->createNamedParameter($type, IQueryBuilder::PARAM_INT),
			'share_with' => $insert->createNamedParameter($with),
			'uid_owner' => $insert->createNamedParameter($this->uid),
			'uid_initiator' => $insert->createNamedParameter($this->uid),
			'item_type' => $insert->createNamedParameter($node instanceof Folder ? 'folder' : 'file'),
			'item_source' => $insert->createNamedParameter((string)$node->getId()),
			'file_source' => $insert->createNamedParameter($node->getId(), IQueryBuilder::PARAM_INT),
			'file_target' => $insert->createNamedParameter('/' . $node->getName()),
			'permissions' => $insert->createNamedParameter(Constants::PERMISSION_READ, IQueryBuilder::PARAM_INT),
			'stime' => $insert->createNamedParameter(1, IQueryBuilder::PARAM_INT),
			'token' => $insert->createNamedParameter("hc-reject-$type"),
			...($expires === null ? [] : ['expiration' => $insert->createNamedParameter($expires)]),
		])->executeStatement();
	}

	private function sharesOf(Node $node): int {
		$query = $this->db->getQueryBuilder();
		$query->select('id')->from('share')->where($query->expr()->eq('file_source', $query->createNamedParameter($node->getId(), IQueryBuilder::PARAM_INT)));
		return count($query->executeQuery()->fetchAll());
	}
}
