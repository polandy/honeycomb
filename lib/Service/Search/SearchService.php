<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Search;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchMatches;
use OCA\Honeycomb\Domain\SearchPosition;
use OCA\Honeycomb\Domain\SearchQuery;
use OCA\Honeycomb\Domain\SearchRow;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\SearchRows;
use OCA\Honeycomb\Domain\TreeOrder;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\DB\Exception as DbException;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\IUser;

/**
 * Answers one page of a search run: walks the folders in the tree's order and reads at most PAGE_ROWS file cache rows (SEARCH-004).
 * @psalm-import-type SearchAnswer from SearchPage
 */
final class SearchService {
	public const int PAGE_ROWS = 1_000;
	public const int FOLDER_BATCH = 100;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private UserFolderResolver $folders,
		private SearchRows $rows,
		private SearchCursors $cursors,
		private SearchScope $scope,
		private SettingsService $settings,
		private FlagStore $flags,
	) {
	}

	/**
	 * The page of the run for `$q` in the scope `$root` and `$path` that starts at `$cursor`, the first when it is empty.
	 * @return SearchAnswer
	 * @throws InvalidRequestException with `bad-value` for a bad query or scope, `bad-cursor` for a bad cursor
	 * @throws FolderNotFoundException for an unknown or vanished `root` or `path`
	 * @throws FolderNotReadableException when the user may not read the chosen `root` or `path`
	 * @throws GenericFileException when the file cache cannot be read
	 */
	public function page(IUser $user, string $q, string $root, string $path, string $cursor): array {
		$query = SearchQuery::fromRequest($q);
		$scope = $this->scope->of($user, $root, $path);
		$fingerprint = hash('sha256', json_encode([$query->words, $scope], JSON_THROW_ON_ERROR));
		$position = $cursor === '' ? new SearchPosition(0) : $this->cursors->open($cursor, $fingerprint);
		if ($position->root >= count($scope)) {
			throw InvalidRequestException::because(Reason::BadCursor, 'the cursor points past the scope');
		}
		$page = new SearchPage(self::PAGE_ROWS, $query, $this->settings->pairing($user->getUID()));
		$chosen = $root !== '';
		try {
			for ($index = $position->root; $index < count($scope); $index++) {
				$start = $this->start($user, $scope[$index]['start'], $chosen, $page);
				if ($start === null) {
					continue;
				}
				$at = $index === $position->root ? $position : new SearchPosition($index);
				$next = $this->walk($user, $scope[$index]['root'], $start, $at, $page);
				if ($next === null && $index + 1 < count($scope)) {
					$next = new SearchPosition($index + 1);
				}
				return $this->answer($page, $next === null ? null : $this->cursors->issue($next, $fingerprint));
			}
			return $this->answer($page, null);
		} catch (DbException $e) {
			throw new GenericFileException('The file cache could not be read', 0, $e);
		}
	}

	/**
	 * `$page` with the flag rows of its files.
	 * @return SearchAnswer
	 * @throws DbException
	 */
	private function answer(SearchPage $page, ?string $nextCursor): array {
		$ids = $page->fileIds();
		return $page->answer($nextCursor, $ids === [] ? [] : $this->flags->find($ids));
	}

	/** The start folder at the user path `$path`, or null when a library root of the whole run has gone or cannot be read, which the page names. */
	private function start(IUser $user, string $path, bool $chosen, SearchPage $page): ?Folder {
		try {
			return $path === '/' ? $this->folders->userFolder($user) : $this->folders->folder($user, ltrim($path, '/'));
		} catch (FolderNotFoundException|FolderNotReadableException $e) {
			if ($chosen) {
				throw $e;
			}
			$page->unreadable(new SearchFolder(0, $path, $e instanceof FolderNotFoundException ? SearchFolder::UNAVAILABLE : SearchFolder::NOT_READABLE));
			return null;
		}
	}

	/**
	 * Reads one batch of folders below `$start` from `$at`; the position to go on from, or null when the root is done.
	 * @throws DbException
	 */
	private function walk(IUser $user, string $root, Folder $start, SearchPosition $at, SearchPage $page): ?SearchPosition {
		$tree = $this->rows->folders($this->folders->userFolder($user), $start);
		usort($tree, static fn (SearchFolder $a, SearchFolder $b): int => TreeOrder::compare($a->path, $b->path));
		$index = 0;
		$after = '';
		if ($at->folder !== null) {
			while ($index < count($tree) && TreeOrder::compare($tree[$index]->path, $at->folder) < 0) {
				$index++;
			}
			$after = $index < count($tree) && $tree[$index]->path === $at->folder ? $at->after : '';
		}
		$batch = array_slice($tree, $index, self::FOLDER_BATCH);
		if ($batch !== [] && $after !== '') {
			$resumed = $batch[0];
			if ($resumed->unreadable === null) {
				$stop = $this->part($root, $resumed, $after, $at, $page);
				if ($stop !== null) {
					return $stop;
				}
			} else {
				$page->unreadable($resumed);
			}
			array_shift($batch);
			$index++;
		}
		$stopper = $this->whole($root, $batch, $page);
		if ($stopper !== null) {
			$stop = $this->part($root, $batch[$stopper], '', $at, $page);
			if ($stop !== null) {
				return $stop;
			}
		}
		$next = $index + ($stopper === null ? count($batch) : $stopper + 1);
		return $next < count($tree) ? new SearchPosition($at->root, $tree[$next]->path) : null;
	}

	/**
	 * Reads the folders of `$batch` in order that fit into the page whole; the offset of the first that does not, if any.
	 * @param list<SearchFolder> $batch
	 * @throws DbException
	 */
	private function whole(string $root, array $batch, SearchPage $page): ?int {
		$readable = array_values(array_filter($batch, static fn (SearchFolder $folder): bool => $folder->unreadable === null));
		$counts = $readable === [] ? [] : $this->rows->counts(array_map(static fn (SearchFolder $folder): int => $folder->id, $readable));
		$left = $page->left();
		$fit = [];
		$stopper = null;
		foreach ($batch as $offset => $folder) {
			$count = $counts[$folder->id] ?? 0;
			if ($folder->unreadable === null && $count > $left) {
				$stopper = $offset;
				break;
			}
			$left -= $folder->unreadable === null ? $count : 0;
			$fit[] = $folder;
		}
		$filled = array_values(array_filter($fit, static fn (SearchFolder $folder): bool => $folder->unreadable === null && ($counts[$folder->id] ?? 0) > 0));
		$byFolder = [];
		foreach ($filled === [] ? [] : $this->rows->files(array_map(static fn (SearchFolder $folder): int => $folder->id, $filled)) as $row) {
			$byFolder[$row->parent][] = $row;
		}
		foreach ($fit as $folder) {
			if ($folder->unreadable !== null) {
				$page->unreadable($folder);
				continue;
			}
			$rows = $byFolder[$folder->id] ?? [];
			$page->read($root, $folder, $rows, count($rows));
		}
		return $stopper;
	}

	/**
	 * Reads what is left of the page from `$folder` after the name `$after`; the position after the last whole photo, or null when the folder is done.
	 * @throws DbException
	 */
	private function part(string $root, SearchFolder $folder, string $after, SearchPosition $at, SearchPage $page): ?SearchPosition {
		$left = $page->left();
		if ($left === 0) {
			return new SearchPosition($at->root, $folder->path, $after);
		}
		$rows = $this->rows->filesAfter($folder->id, $after, $left);
		if (count($rows) < $left) {
			$page->read($root, $folder, $rows, count($rows));
			return null;
		}
		/** @var non-empty-list<SearchRow> $kept a full read keeps at least one row */
		$kept = array_slice($rows, 0, SearchMatches::kept($rows));
		$page->read($root, $folder, $kept, count($rows));
		return new SearchPosition($at->root, $folder->path, self::last($kept));
	}

	/** @param non-empty-list<SearchRow> $rows */
	private static function last(array $rows): string {
		return $rows[count($rows) - 1]->name;
	}
}
