<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** Reads and sets the tag fields of a packet, as `src/logic/xmp/tags.ts` does (`docs/dev/07-tags.md`). */
final class PacketTags {
	private const string SEPARATOR = '/';
	private const string HIERARCHY_SEPARATOR = '|';
	/** Stands for a separator a field cannot hold inside a name, as digiKam reads it. */
	private const string ESCAPED_SEPARATOR = '\\';
	/** How each field splits an item into names; `dc:subject` holds one name per item. */
	private const array READ_ORDER = [
		XmpNames::TAGS_LIST => self::SEPARATOR,
		XmpNames::LAST_KEYWORD => self::SEPARATOR,
		XmpNames::HIERARCHICAL_SUBJECT => self::HIERARCHY_SEPARATOR,
		XmpNames::CATALOG_SETS => self::HIERARCHY_SEPARATOR,
		XmpNames::SUBJECT => null,
	];

	/**
	 * The tags of every source, sorted: of each the first tag field that holds one.
	 * @param list<XmpPacket> $sources
	 * @return list<string>
	 */
	public static function of(array $sources): array {
		return self::sorted(array_merge(...array_map(self::ofPacket(...), $sources)));
	}

	/**
	 * The tags with the change applied, sorted.
	 * @param list<string> $tags
	 * @return list<string>
	 */
	public static function changed(array $tags, TagChange $change): array {
		return self::sorted([...array_diff($tags, $change->removed), ...$change->added]);
	}

	/**
	 * The packet holding exactly the tags in its tag fields and everything else as it was; the leaves of removed tags leave `dc:subject`.
	 * @param list<string> $tags sorted
	 * @param list<string> $removed
	 */
	public static function merged(XmpPacket $packet, array $tags, array $removed): XmpPacket {
		$properties = $packet->properties;
		$hierarchy = array_map(static fn (string $tag): string => str_replace(self::SEPARATOR, self::HIERARCHY_SEPARATOR, $tag), $tags);
		$fields = [XmpNames::TAGS_LIST => ['Seq', $tags], XmpNames::HIERARCHICAL_SUBJECT => ['Bag', $hierarchy]];
		// digiKam's copies stay in step where the file has them.
		$fields += array_intersect_key([XmpNames::LAST_KEYWORD => ['Bag', $tags], XmpNames::CATALOG_SETS => ['Bag', $hierarchy]], $properties);
		foreach ($fields as $key => [$array, $texts]) {
			if ($texts === []) {
				unset($properties[$key]);
			} else {
				$properties[$key] = XmpNode::texts($array, $texts);
			}
		}
		unset($properties[XmpNames::ACDSEE_CATEGORIES]);
		$existing = $properties[XmpNames::SUBJECT] ?? null;
		$items = self::keywords($existing, $tags, $removed);
		unset($properties[XmpNames::SUBJECT]);
		if ($items !== []) {
			$subject = XmpNode::list('Bag', $items)->qualified($existing->qualifiers ?? []);
			$properties = $existing === null ? [...$properties, XmpNames::SUBJECT => $subject] : self::replaced($packet->properties, $properties, $subject);
		}
		return $packet->with($properties);
	}

	/**
	 * The properties with `dc:subject` back in its place, as the order decides where a new declaration lands.
	 * @param array<string, XmpNode> $before
	 * @param array<string, XmpNode> $properties
	 * @return array<string, XmpNode>
	 */
	private static function replaced(array $before, array $properties, XmpNode $subject): array {
		$ordered = [];
		foreach (array_keys($before + $properties) as $key) {
			if ($key === XmpNames::SUBJECT) {
				$ordered[$key] = $subject;
			} elseif (isset($properties[$key])) {
				$ordered[$key] = $properties[$key];
			}
		}
		return $ordered;
	}

	/**
	 * The keywords there that are not only the leaf of a removed tag, each once, then the missing leaves.
	 * @param list<string> $tags
	 * @param list<string> $removed
	 * @return list<XmpNode>
	 */
	private static function keywords(?XmpNode $existing, array $tags, array $removed): array {
		$leaves = array_values(array_unique(array_map(self::leaf(...), $tags)));
		$gone = array_diff(array_map(self::leaf(...), $removed), $leaves);
		$present = [];
		$kept = [];
		foreach (self::items($existing) as $item) {
			$keyword = XmpText::trim($item->text);
			if ($item->kind !== XmpNode::TEXT || (!in_array($keyword, $gone, true) && !in_array($keyword, $present, true))) {
				$kept[] = $item;
			}
			if ($item->kind === XmpNode::TEXT) {
				$present[] = $keyword;
			}
		}
		return [...$kept, ...array_map(XmpNode::text(...), array_values(array_diff($leaves, $present)))];
	}

	/** @return list<string> */
	private static function ofPacket(XmpPacket $packet): array {
		foreach (self::READ_ORDER as $key => $separator) {
			$items = array_filter(self::items($packet->properties[$key] ?? null), static fn (XmpNode $item): bool => $item->kind === XmpNode::TEXT);
			$tags = array_filter(array_map(static fn (XmpNode $item): string => self::ofItem($item->text, $separator), $items), static fn (string $tag): bool => $tag !== '');
			if ($tags !== []) {
				return array_values($tags);
			}
		}
		return [];
	}

	/** The tag an item names: other separators read as `\`, empty names dropped. */
	private static function ofItem(string $item, ?string $separator): string {
		$names = $separator === null || $separator === '' ? [$item] : explode($separator, $item);
		$names = array_map(static fn (string $name): string => XmpText::trim(str_replace([self::SEPARATOR, self::HIERARCHY_SEPARATOR], self::ESCAPED_SEPARATOR, $name)), $names);
		return implode(self::SEPARATOR, array_filter($names, static fn (string $name): bool => $name !== ''));
	}

	/** @return list<XmpNode> the items of a list, or the field itself */
	private static function items(?XmpNode $node): array {
		return $node === null ? [] : ($node->kind === XmpNode::LIST ? $node->items : [$node]);
	}

	/**
	 * @param array<array-key, string> $tags
	 * @return list<string>
	 */
	private static function sorted(array $tags): array {
		$once = array_values(array_unique($tags));
		usort($once, XmpText::compare(...));
		return $once;
	}

	private static function leaf(string $tag): string {
		$slash = strrpos($tag, self::SEPARATOR);
		return $slash === false ? $tag : substr($tag, $slash + 1);
	}
}
