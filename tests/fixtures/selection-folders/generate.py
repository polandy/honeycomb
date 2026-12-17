# SPDX-FileCopyrightText: 2026 honeycomb contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes the selection-folders fixtures (SELFOLDERS-002): small photos with the EXIF and XMP shapes of
Lightroom, digiKam and a camera, and a DNG. Run with Pillow: `python3 -I generate.py` in this folder."""
import io
import struct
import sys
from pathlib import Path

from PIL import Image

HERE = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
EXIF_IFD = 0x8769
DATE_TIME_ORIGINAL = 0x9003
SUBSEC_TIME_ORIGINAL = 0x9291
BODY_SERIAL_NUMBER = 0xA431
IMAGE_NUMBER = 0x9211
MAKE = 0x010F
MODEL = 0x0110
CAMERA_MAKE = 'Maker'
CAMERA_MODEL = 'Body One'
XMP_TAG = 700
LIGHTROOM_ORIGINAL = 'xmp.did:6f1c2e3a-0b0c-4d5e-8f90-a1b2c3d4e5f6'
LIGHTROOM_EXPORT = 'xmp.did:0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d'
CAMERA_ORIGINAL = '8D5C7E1A0F3B2C4D6E7F8091A2B3C4D5'
DIGIKAM_ID = 'uuid:3f2504e0-4f89-11d3-9a0c-0305e82c3301'


ASCII = 2
LONG = 4
UNDEFINED = 7
BYTE = 1
SHORT = 3


def entry_bytes(tag, kind, value):
    if kind == ASCII:
        data = value.encode('ascii') + b'\x00'
    elif kind == LONG:
        data = struct.pack('<I', value)
    elif kind == SHORT:
        data = struct.pack('<H', value) + b'\x00\x00'
    else:
        data = value
    return tag, kind, data


def ifd(entries, start, next_offset=0):
    """One little-endian IFD at `start` with its values after it."""
    entries = sorted(entries)
    table = struct.pack('<H', len(entries))
    values = b''
    data_at = start + 2 + 12 * len(entries) + 4
    for tag, kind, data in entries:
        size = {ASCII: 1, BYTE: 1, UNDEFINED: 1, SHORT: 2, LONG: 4}[kind]
        count = len(data) // size if kind not in (SHORT,) else 1
        if kind == ASCII:
            count = len(data)
        if len(data) <= 4:
            table += struct.pack('<HHI', tag, kind, count) + data.ljust(4, b'\x00')
        else:
            table += struct.pack('<HHII', tag, kind, count, data_at + len(values))
            values += data + (b'\x00' if len(data) % 2 else b'')
    return table + struct.pack('<I', next_offset) + values


def exif_fields(time, subsec=None, serial=None, number=None):
    fields = [entry_bytes(DATE_TIME_ORIGINAL, ASCII, time)]
    if subsec is not None:
        fields.append(entry_bytes(SUBSEC_TIME_ORIGINAL, ASCII, subsec))
    if serial is not None:
        fields.append(entry_bytes(BODY_SERIAL_NUMBER, ASCII, serial))
    if number is not None:
        fields.append(entry_bytes(IMAGE_NUMBER, LONG, number))
    return fields


def tiff(ifd0_fields, exif_fields_list):
    """A TIFF header, IFD0 with the Exif IFD pointer, then the Exif IFD."""
    first = ifd(ifd0_fields + [(EXIF_IFD, LONG, b'\x00\x00\x00\x00')], 8)
    exif_at = 8 + len(first)
    first = ifd(ifd0_fields + [(EXIF_IFD, LONG, struct.pack('<I', exif_at))], 8)
    return b'II*\x00' + struct.pack('<I', 8) + first + ifd(exif_fields_list, exif_at)


def camera(make=CAMERA_MAKE, model=CAMERA_MODEL):
    """Make and Model, which cameras write into IFD0."""
    fields = []
    if make is not None:
        fields.append(entry_bytes(MAKE, ASCII, make))
    if model is not None:
        fields.append(entry_bytes(MODEL, ASCII, model))
    return fields


def exif(time, subsec=None, serial=None, number=None, make=CAMERA_MAKE, model=CAMERA_MODEL):
    return b'Exif\x00\x00' + tiff(camera(make, model), exif_fields(time, subsec, serial, number))


def packet(description):
    return (
        '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>'
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        + description + '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>'
    ).encode('utf-8')


# Lightroom writes the ids as attributes and the source in xmpMM:DerivedFrom.
LIGHTROOM_ORIGINAL_XMP = packet(
    '<rdf:Description rdf:about="" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"'
    f' xmpMM:DocumentID="{LIGHTROOM_ORIGINAL}" xmpMM:OriginalDocumentID="{CAMERA_ORIGINAL}"'
    ' xmpMM:InstanceID="xmp.iid:11111111-2222-4333-8444-555555555555"/>'
)
LIGHTROOM_EXPORT_XMP = packet(
    '<rdf:Description rdf:about="" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"'
    ' xmlns:stRef="http://ns.adobe.com/xap/1.0/sType/ResourceRef#"'
    f' xmpMM:DocumentID="{LIGHTROOM_EXPORT}" xmpMM:OriginalDocumentID="{CAMERA_ORIGINAL}"'
    ' xmpMM:InstanceID="xmp.iid:66666666-7777-4888-9999-000000000000">'
    f'<xmpMM:DerivedFrom stRef:instanceID="xmp.iid:11111111-2222-4333-8444-555555555555" stRef:documentID="{LIGHTROOM_ORIGINAL}"'
    f' stRef:originalDocumentID="{CAMERA_ORIGINAL}"/></rdf:Description>'
)
# digiKam writes elements, with other prefixes, and its own ingredient list that is no source.
DIGIKAM_XMP = packet(
    '<rdf:Description rdf:about="" xmlns:mm="http://ns.adobe.com/xap/1.0/mm/"'
    ' xmlns:ref="http://ns.adobe.com/xap/1.0/sType/ResourceRef#">'
    f'<mm:DocumentID>{DIGIKAM_ID}</mm:DocumentID>'
    '<mm:DerivedFrom rdf:parseType="Resource"><ref:documentID>uuid:derived-from-digikam</ref:documentID></mm:DerivedFrom>'
    '<mm:Ingredients><rdf:Bag><rdf:li rdf:parseType="Resource"><ref:documentID>uuid:ingredient-not-a-source</ref:documentID></rdf:li></rdf:Bag></mm:Ingredients>'
    '</rdf:Description>'
)


def photo(pixel=None):
    image = Image.new('RGB', (16, 12), (180, 120, 60))
    for x in range(16):
        image.putpixel((x, 0), (x * 10, 40, 200))
    if pixel is not None:
        image.putpixel((5, 5), pixel)
    return image


def jpeg(name, image, exif_data=None, xmp=None, comment=None):
    out = io.BytesIO()
    options = {'quality': 90}
    if xmp is not None:
        options['xmp'] = xmp
    if comment is not None:
        options['comment'] = comment
    image.save(out, 'JPEG', **options)
    data = out.getvalue()
    if exif_data is not None:
        data = data[:2] + b'\xff\xe1' + struct.pack('>H', 2 + len(exif_data)) + exif_data + data[2:]
    (HERE / name).write_bytes(data)
    return data


def dng(name, fields, xmp):
    """A DNG header as cameras write it: IFD0 with the XMP packet (tag 700) and the Exif IFD."""
    (HERE / name).write_bytes(tiff([(XMP_TAG, BYTE, xmp)] + camera(), fields))


def resaved(source, name):
    """The same scan data with one more APP segment: other bytes, equal decoded pixels."""
    extra = b'\xff\xee' + struct.pack('>H', 2 + 13) + b'resaved-by-x\x00'
    (HERE / name).write_bytes(source[:2] + extra + source[2:])


def main():
    camera_key = exif('2009:05:01 10:00:00', '12', '2051234', 3107)
    original = jpeg('lightroom-original.jpg', photo(), camera_key, LIGHTROOM_ORIGINAL_XMP)
    jpeg('lightroom-export.jpg', photo(), camera_key, LIGHTROOM_EXPORT_XMP)
    jpeg('digikam.jpg', photo(), exif('2010:07:02 08:30:15', serial='998877'), DIGIKAM_XMP)
    jpeg('camera.jpg', photo(), camera_key)
    jpeg('camera-no-model.jpg', photo(), exif('2009:05:01 10:00:00', '12', '2051234', 3107, model=None))
    jpeg('camera-zero-serial.jpg', photo(), exif('2009:05:01 10:00:00', '12', '0000000000', 3107))
    # An HDR merge keeps its first frame's capture time and camera but not its image number; the exporting tool copies the frame's EXIF.
    frame_key = exif('2012:08:09 18:00:00', '50', '2051234', 4410)
    jpeg('hdr-frame.jpg', photo(), frame_key)
    jpeg('hdr-merged.jpg', photo((250, 250, 250)), exif('2012:08:09 18:00:00', '5', '2051234'))
    jpeg('hdr-export.jpg', photo((240, 240, 240)), frame_key)
    # Two frames of one second without subseconds, a re-encoded copy of the first and a copy of a third shot.
    burst_key = exif('2020:05:10 12:00:00')
    first = jpeg('burst-1.jpg', photo((10, 10, 10)), burst_key)
    jpeg('burst-2.jpg', photo((20, 200, 20)), burst_key)
    resaved(first, 'burst-copy-a.jpg')
    jpeg('burst-copy-b.jpg', photo((200, 20, 20)), burst_key)
    jpeg('edited-one-pixel.jpg', photo((0, 255, 0)), camera_key)
    resaved(original, 'resaved.jpg')
    dng('camera.dng', exif_fields('2011:03:04 05:06:07', serial='4455', number=42), LIGHTROOM_ORIGINAL_XMP)
    (HERE / 'not-a-photo.jpg').write_bytes(b'\xff\xd8\xff\xe1\x00\x08Exif\x00\x00II')


main()
