<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** The namespaces and property keys of the tag writer, as `src/logic/xmp/model.ts` has them. */
final class XmpNames {
	public const string X = 'adobe:ns:meta/';
	public const string RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
	public const string XML = 'http://www.w3.org/XML/1998/namespace';
	private const string DC = 'http://purl.org/dc/elements/1.1/';
	private const string XMP = 'http://ns.adobe.com/xap/1.0/';
	private const string XMP_DM = 'http://ns.adobe.com/xmp/1.0/DynamicMedia/';
	private const string PHOTOSHOP = 'http://ns.adobe.com/photoshop/1.0/';
	private const string LIGHTROOM = 'http://ns.adobe.com/lightroom/1.0/';
	private const string DARKTABLE = 'http://darktable.sf.net/';
	private const string DIGIKAM = 'http://www.digikam.org/ns/1.0/';
	private const string MICROSOFT_PHOTO = 'http://ns.microsoft.com/photo/1.0/';
	private const string MEDIAPRO = 'http://ns.iview-multimedia.com/mediapro/1.0/';
	private const string ACDSEE = 'http://ns.acdsee.com/iptc/1.0/';
	private const string HONEYCOMB = 'https://github.com/polandy/honeycomb/xmp/1.0/';
	private const string TIFF = 'http://ns.adobe.com/tiff/1.0/';
	private const string CAMERA_RAW = 'http://ns.adobe.com/camera-raw-settings/1.0/';
	private const string XMP_NOTE = 'http://ns.adobe.com/xmp/note/';

	public const string TAGS_LIST = self::DIGIKAM . ' TagsList';
	public const string LAST_KEYWORD = self::MICROSOFT_PHOTO . ' LastKeywordXMP';
	public const string HIERARCHICAL_SUBJECT = self::LIGHTROOM . ' hierarchicalSubject';
	public const string CATALOG_SETS = self::MEDIAPRO . ' CatalogSets';
	public const string SUBJECT = self::DC . ' subject';
	public const string ACDSEE_CATEGORIES = self::ACDSEE . ' categories';
	public const string RATING = self::XMP . ' Rating';
	public const string LABEL = self::XMP . ' Label';
	public const string METADATA_DATE = self::XMP . ' MetadataDate';
	public const string PICK_LABEL = self::DIGIKAM . ' PickLabel';
	public const string COLOR_LABEL = self::DIGIKAM . ' ColorLabel';
	public const string PICK = self::XMP_DM . ' pick';
	public const string GOOD = self::XMP_DM . ' good';
	public const string URGENCY = self::PHOTOSHOP . ' Urgency';
	public const string DARKTABLE_LABELS = self::DARKTABLE . ' colorlabels';
	public const string DARKTABLE_VERSION = self::DARKTABLE . ' xmp_version';
	public const string KEEP_RAW = self::HONEYCOMB . ' KeepRaw';
	public const string ORIENTATION = self::TIFF . ' Orientation';
	private const string EXTENDED_XMP = self::XMP_NOTE . ' HasExtendedXMP';
	public const string RDF_VALUE = self::RDF . ' value';
	public const string LANGUAGE = self::XML . ' lang';

	/** The prefix written for each known namespace; `TagWriterParityTest` holds it against `PREFERRED_PREFIXES`. */
	public const array PREFIXES = [
		self::DC => 'dc',
		self::XMP => 'xmp',
		'http://ns.adobe.com/xap/1.0/rights/' => 'xmpRights',
		'http://ns.adobe.com/xap/1.0/mm/' => 'xmpMM',
		'http://ns.adobe.com/xap/1.0/bj/' => 'xmpBJ',
		'http://ns.adobe.com/xap/1.0/t/pg/' => 'xmpTPg',
		self::XMP_DM => 'xmpDM',
		'http://ns.adobe.com/xmp/Identifier/qual/1.0/' => 'xmpidq',
		'http://ns.adobe.com/xap/1.0/sType/ResourceEvent#' => 'stEvt',
		'http://ns.adobe.com/xap/1.0/sType/ResourceRef#' => 'stRef',
		'http://ns.adobe.com/xap/1.0/sType/Dimensions#' => 'stDim',
		'http://ns.adobe.com/xmp/sType/Area#' => 'stArea',
		self::PHOTOSHOP => 'photoshop',
		self::TIFF => 'tiff',
		'http://ns.adobe.com/exif/1.0/' => 'exif',
		'http://cipa.jp/exif/1.0/' => 'exifEX',
		'http://ns.adobe.com/exif/1.0/aux/' => 'aux',
		self::CAMERA_RAW => 'crs',
		self::LIGHTROOM => 'lr',
		'http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/' => 'Iptc4xmpCore',
		'http://iptc.org/std/Iptc4xmpExt/2008-02-29/' => 'Iptc4xmpExt',
		'http://ns.useplus.org/ldf/xmp/1.0/' => 'plus',
		'http://www.metadataworkinggroup.com/schemas/regions/' => 'mwg-rs',
		'http://www.metadataworkinggroup.com/schemas/keywords/' => 'mwg-kw',
		'http://www.metadataworkinggroup.com/schemas/collections/' => 'mwg-coll',
		self::DARKTABLE => 'darktable',
		self::DIGIKAM => 'digiKam',
		self::MICROSOFT_PHOTO => 'MicrosoftPhoto',
		'https://polandy.github.io/framehive/ns/1.0/' => 'framehive',
		self::HONEYCOMB => 'honeycomb',
	];

	/** The digiKam properties honeycomb writes itself (`src/logic/stats-counts.ts`). */
	private const array OWN_DIGIKAM = [self::TAGS_LIST, self::PICK_LABEL, self::COLOR_LABEL];

	/** Develop settings and history are in the JPEG's pixels already (`src/logic/xmp/embedded-start.ts`). */
	private const array DEVELOPED = [self::CAMERA_RAW, self::DARKTABLE, self::HONEYCOMB];

	/** The key of a property: URIs and local names hold no space. */
	public static function key(string $namespace, string $local): string {
		return "$namespace $local";
	}

	/** @return array{string, string} the namespace and the local name of a key */
	public static function split(string $key): array {
		$space = (int)strrpos($key, ' ');
		return [substr($key, 0, $space), substr($key, $space + 1)];
	}

	/** Whether no sidecar takes the property over from the embedded XMP: a develop setting, or the pointer to the JPEG's extended XMP. */
	public static function staysInJpeg(string $key): bool {
		return $key === self::EXTENDED_XMP || in_array(self::split($key)[0], self::DEVELOPED, true);
	}

	/** Whether the property is one only digiKam or darktable writes (STATS-001.38). */
	public static function isForeign(string $key): bool {
		return $key === self::DARKTABLE_VERSION || (self::split($key)[0] === self::DIGIKAM && !in_array($key, self::OWN_DIGIKAM, true));
	}
}
