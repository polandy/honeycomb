<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/**
 * What a change of tags writes into the sidecars of one picture, as `planSaves` in `src/logic/sidecar-sync.ts` plans it.
 * A sidecar that cannot be read refuses the picture whole: its tags would otherwise be missing in the others (ADR 0134).
 * @psalm-type Save = array{path: string, bytes: string, source: ?SidecarSource, foreign: bool}
 */
final readonly class TagPlan {
	/**
	 * @param list<array{source: SidecarSource, packet: XmpPacket}> $sidecars
	 * @param PacketDecision $decision what the picture's newest source states
	 */
	private function __construct(
		private PictureFiles $files,
		private array $sidecars,
		private ?XmpPacket $embedded,
		private PacketDecision $decision,
	) {
	}

	/**
	 * Reads every source; embedded XMP that cannot be read counts as none.
	 * @param list<SidecarSource> $sources the bytes of each existing sidecar of the picture
	 * @param ?string $embedded the JPEG's embedded XMP while it counts
	 * @param int $embeddedMtime the JPEG's modification time
	 * @throws XmpRefusedException naming the sidecar that cannot be read
	 */
	public static function of(PictureFiles $files, array $sources, ?string $embedded, int $embeddedMtime): self {
		$sidecars = [];
		$stating = [];
		foreach ($sources as $source) {
			$packet = self::readable($source);
			$sidecars[] = ['source' => $source, 'packet' => $packet];
			$stating[] = [$source->mtime, $files->isOfRaw($source->path), $packet];
		}
		$inJpeg = $embedded === null ? null : self::embedded($embedded);
		if ($inJpeg !== null) {
			$stating[] = [$embeddedMtime, false, $inJpeg];
		}
		$newest = null;
		foreach ($stating as $candidate) {
			if ($newest === null || [$candidate[0], $candidate[1]] > [$newest[0], $newest[1]]) {
				$newest = $candidate;
			}
		}
		return new self($files, $sidecars, $inJpeg, $newest === null ? PacketDecision::undecided() : PacketDecision::of($newest[2], $files->isPair()));
	}

	/** @return list<string> the tags of every source, sorted */
	public function tags(): array {
		return PacketTags::of($this->packets());
	}

	/**
	 * The sidecars to save; none for one that would stay the same, and a missing one is created while tags are left or it must hide removed embedded ones.
	 * @return list<Save>
	 * @throws XmpRefusedException when what would be written does not read back as meant
	 */
	public function saves(TagChange $change, \DateTimeInterface $time): array {
		$tags = PacketTags::changed($this->tags(), $change);
		$saves = [];
		foreach ($this->sidecars as ['source' => $source, 'packet' => $packet]) {
			$merged = PacketTags::merged($packet, $tags, $change->removed);
			if (XmpNode::sameFields($merged->properties, $packet->properties)) {
				continue;
			}
			$bytes = XmpPatch::of($source->bytes, $packet, $merged) ?? XmpWriter::packet($merged, $time);
			$saves[] = ['path' => $source->path, 'bytes' => self::checked($source->path, $bytes, $merged), 'source' => $source, 'foreign' => $packet->isForeign()];
		}
		$hides = $this->embedded !== null && PacketTags::of([$this->embedded]) !== [] ? $this->files->embeddedPath() : null;
		foreach ($this->files->created as $path) {
			if ($tags !== [] || $path === $hides) {
				$merged = PacketTags::merged($this->start($path), $tags, $change->removed);
				$saves[] = ['path' => $path, 'bytes' => self::checked($path, XmpWriter::packet($merged, $time), $merged), 'source' => null, 'foreign' => false];
			}
		}
		return $saves;
	}

	/** What the new sidecar at the path starts from; without embedded XMP the decision of the newest source. */
	private function start(string $path): XmpPacket {
		return match (true) {
			$this->embedded === null => new XmpPacket($this->decision->properties()),
			$path === $this->files->embeddedPath() => EmbeddedStart::hiding($this->embedded, $this->files->isPair()),
			default => EmbeddedStart::beside($this->embedded, $this->files->isPair()),
		};
	}

	/** @return list<XmpPacket> */
	private function packets(): array {
		return [...array_column($this->sidecars, 'packet'), ...($this->embedded === null ? [] : [$this->embedded])];
	}

	private static function readable(SidecarSource $source): XmpPacket {
		try {
			$packet = XmpReader::read($source->bytes);
		} catch (XmpRefusedException $refused) {
			throw $refused->at($source->path);
		}
		return $packet->conflicting ? throw new XmpRefusedException(XmpRefusedException::CONFLICT, $source->path) : $packet;
	}

	private static function embedded(string $bytes): ?XmpPacket {
		try {
			return XmpReader::read($bytes);
		} catch (XmpRefusedException) {
			return null;
		}
	}

	/** The bytes once they read back with every property as merged; the date is the write's own. */
	private static function checked(string $path, string $bytes, XmpPacket $merged): string {
		$read = self::embedded($bytes);
		$undated = static fn (XmpPacket $packet): array => array_diff_key($packet->properties, [XmpNames::METADATA_DATE => true]);
		if ($read === null || $read->conflicting || !XmpNode::sameFields($undated($read), $undated($merged))) {
			throw new XmpRefusedException(XmpRefusedException::SELF_CHECK, $path);
		}
		return $bytes;
	}
}
