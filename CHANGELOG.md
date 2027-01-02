# Changelog

## [0.24.2](https://github.com/polandy/honeycomb/compare/v0.24.1...v0.24.2) (2027-01-01)


### Bug Fixes

* **loupe:** no button of the title row is cut beside the info panel ([#1210](https://github.com/polandy/honeycomb/issues/1210)) ([d9519ad](https://github.com/polandy/honeycomb/commit/d9519adaa05243f15aa3f946088fef3b3adaa10c))

## [0.24.1](https://github.com/polandy/honeycomb/compare/v0.24.0...v0.24.1) (2026-12-30)


### Bug Fixes

* **loupe:** the double tap that opens the loupe decides nothing ([#1209](https://github.com/polandy/honeycomb/issues/1209)) ([d0fe045](https://github.com/polandy/honeycomb/commit/d0fe045c411351b0209c7e8c3e16785dcd31908e))

## [0.24.0](https://github.com/polandy/honeycomb/compare/v0.23.0...v0.24.0) (2026-12-29)


### Features

* **immich:** copy two photos at a time and show those moved before ([#1204](https://github.com/polandy/honeycomb/issues/1204)) ([a658a0a](https://github.com/polandy/honeycomb/commit/a658a0a7f6cf5ea149f40bfa0ff6c82777df53ad))
* **immich:** filter an Immich library by screenshots and messenger images ([0cbb603](https://github.com/polandy/honeycomb/commit/0cbb6031867d7981e6bc0620a00772d5917611d4))
* **immich:** restore the moved photos in Immich from the end panel ([#1203](https://github.com/polandy/honeycomb/issues/1203)) ([f43640e](https://github.com/polandy/honeycomb/commit/f43640ef3898d85f4959a15ee61eadd23a8e9353))
* **loupe:** keep the loupe and its bar when a view runs empty ([#1196](https://github.com/polandy/honeycomb/issues/1196)) ([76b78ca](https://github.com/polandy/honeycomb/commit/76b78cae25c4ced910fb8cb428a933be6311162a))


### Bug Fixes

* **ci:** bound the screenshots check on long tag lines and exit 2 on a killed tool ([822ad5d](https://github.com/polandy/honeycomb/commit/822ad5d435d28955601fc798669b4d8ab698d841))
* **immich:** keep the values a JPEG embeds when it moves to Nextcloud ([#1199](https://github.com/polandy/honeycomb/issues/1199)) ([088efab](https://github.com/polandy/honeycomb/commit/088efab2777214b62426e910515f47a41d5e8ee9))
* **loupe:** keep a zoom pressed before the stage has settled ([#1198](https://github.com/polandy/honeycomb/issues/1198)) ([d312be0](https://github.com/polandy/honeycomb/commit/d312be04dd98b2e450ec9c1257dd88cfb64c94ae))
* **loupe:** the info sheet starts closed on phone and tablet portrait ([2132d24](https://github.com/polandy/honeycomb/commit/2132d242495c2ba8d1073bd4088756dad86613a0))
* **selection-folders:** hash the pixels of large photos within the memory limit and only when whole ([#1200](https://github.com/polandy/honeycomb/issues/1200)) ([917f3a7](https://github.com/polandy/honeycomb/commit/917f3a77ab82a4223317a1533f3df03bac0cceaa))

## [0.23.0](https://github.com/polandy/honeycomb/compare/v0.22.0...v0.23.0) (2026-12-29)


### Features

* **browse:** the series not done on the end card ([#1181](https://github.com/polandy/honeycomb/issues/1181)) ([7705978](https://github.com/polandy/honeycomb/commit/7705978934df37eb71a3f7927b1011fe73658929))
* **browse:** Try again on the end card's last change not saved ([#1178](https://github.com/polandy/honeycomb/issues/1178)) ([61242c0](https://github.com/polandy/honeycomb/commit/61242c05c825495e5ca7afdb56b1570b9741c36f))
* **delete:** say Series in Review rejects for a photo rejected with its series ([#1190](https://github.com/polandy/honeycomb/issues/1190)) ([6b8f5f6](https://github.com/polandy/honeycomb/commit/6b8f5f6088b0acae379d489ff72ad2cb37ded389))
* **duplicates:** keep digiKam versions, never offer them for removal ([#1176](https://github.com/polandy/honeycomb/issues/1176)) ([3d383e8](https://github.com/polandy/honeycomb/commit/3d383e88c0a10c34aee7ef17c98d3f836cdf9fd2))
* **duplicates:** leave a copy that cannot go to the trash bin out of every batch ([#1171](https://github.com/polandy/honeycomb/issues/1171)) ([0ed6946](https://github.com/polandy/honeycomb/commit/0ed6946a6951b77b4ea6deafcbae4730dcc401fb))
* **immich:** mark albums done and reopen them in the Immich source list ([fb244e5](https://github.com/polandy/honeycomb/commit/fb244e5499f634007708cab671e017918a4400eb))
* **immich:** tell screenshots and messenger images apart in a background job ([#1179](https://github.com/polandy/honeycomb/issues/1179)) ([0bc6354](https://github.com/polandy/honeycomb/commit/0bc6354b22284aa233f255fd541fcd2ce7701d38))
* **search:** a search has its own address and its steps in the browser history ([#1169](https://github.com/polandy/honeycomb/issues/1169)) ([53af02c](https://github.com/polandy/honeycomb/commit/53af02c4cd8d04c8230ae380db7010e8ed2cab95))
* **search:** the flag chips and the filter bar narrow the photo results ([#1163](https://github.com/polandy/honeycomb/issues/1163)) ([23ccaad](https://github.com/polandy/honeycomb/commit/23ccaad75072bdd94ba6fefc0d8d7d6a4738728f))


### Bug Fixes

* **ci:** close the gaps left in the quiet-pipe checks ([872cf3c](https://github.com/polandy/honeycomb/commit/872cf3cfc44cccc14e283853d8ac2382aaf04174))
* **ci:** the screenshots check reads the first src and is red on a failed read ([#1185](https://github.com/polandy/honeycomb/issues/1185)) ([e19e81d](https://github.com/polandy/honeycomb/commit/e19e81de1bd2e208a0e7a82427a0daa5250574e7))
* **edit:** undo tries a locked sidecar again and names one that keeps the edit ([#1182](https://github.com/polandy/honeycomb/issues/1182)) ([c3e7f87](https://github.com/polandy/honeycomb/commit/c3e7f87110bbfeac0013da22396002644770c8a4))
* **immich:** keep the grid in its place when an album's counts arrive ([#1193](https://github.com/polandy/honeycomb/issues/1193)) ([7bd64dc](https://github.com/polandy/honeycomb/commit/7bd64dc27120ad28be340338af1c06386db354b4))
* **loupe:** end card with the info sheet open, position after a Cull address ([#1187](https://github.com/polandy/honeycomb/issues/1187)) ([9c05e15](https://github.com/polandy/honeycomb/commit/9c05e1514d2fb1e2b22b998c3182474eea0eb194))
* **sidecars:** the library root settles again: sidecar lookups that fit their time-out ([#1184](https://github.com/polandy/honeycomb/issues/1184)) ([5036de5](https://github.com/polandy/honeycomb/commit/5036de51a53ed88ce008d7895e7fae47e5a450dd))


### Performance Improvements

* **trash:** re-check orphaned sidecars with one file cache query ([195c9b8](https://github.com/polandy/honeycomb/commit/195c9b8401f77c3eb5778d7dee40db389fd917e0))
* **trash:** the rejects listing reads the user's shares once ([1967fe0](https://github.com/polandy/honeycomb/commit/1967fe007917092960bbcb7423c3834ea907ec20))

## [0.22.0](https://github.com/polandy/honeycomb/compare/v0.21.0...v0.22.0) (2026-12-29)


### Features

* **browse:** looking in Browse stores no resume position, the switch to Cull does ([#1156](https://github.com/polandy/honeycomb/issues/1156)) ([d62cc3d](https://github.com/polandy/honeycomb/commit/d62cc3d83d5805ffbb504b76942053686af2f06d))
* **search:** starting a search writes the waiting sidecars ([#1158](https://github.com/polandy/honeycomb/issues/1158)) ([858da08](https://github.com/polandy/honeycomb/commit/858da08b1248c733844018e9e45994266daaa389))
* **selection-folders:** a pair's thumbnails open the compare ([#1164](https://github.com/polandy/honeycomb/issues/1164)) ([db943ef](https://github.com/polandy/honeycomb/commit/db943ef5a05133b708b0e16a3b98673ee8b57c04))
* **selection-folders:** edited copies and copies with only a DNG original can be moved too ([#1118](https://github.com/polandy/honeycomb/issues/1118)) ([2363928](https://github.com/polandy/honeycomb/commit/2363928603bdee868b05ba706d5338f355dccd5f))
* **selection-folders:** tagging runs on the server and goes on with the page closed ([#1124](https://github.com/polandy/honeycomb/issues/1124)) ([a2b0ad9](https://github.com/polandy/honeycomb/commit/a2b0ad907cff43a7e42a59ffdf614fcaad66dacc))
* **selection-folders:** tagging runs on the server and goes on with the page closed ([#1124](https://github.com/polandy/honeycomb/issues/1124)) ([3494600](https://github.com/polandy/honeycomb/commit/34946007f7f274d2d562f7e5f69112bbefc2a3c8))
* **selection-folders:** the scan runs on the server and goes on with the page closed ([#1074](https://github.com/polandy/honeycomb/issues/1074)) ([50b83f5](https://github.com/polandy/honeycomb/commit/50b83f5d08210d89dbfc2c14ab6b779d718b399f))
* **whatsnew:** release text, its reader, the check and the skill ([#1119](https://github.com/polandy/honeycomb/issues/1119)) ([73ca5b9](https://github.com/polandy/honeycomb/commit/73ca5b9b4a746d30f57792ea58f3c96542f5b725))
* **whatsnew:** show once after an update what is new ([#1128](https://github.com/polandy/honeycomb/issues/1128)) ([e8927be](https://github.com/polandy/honeycomb/commit/e8927bec891fc545d1b78cbb9635f4aad04eb554))


### Bug Fixes

* a long user id no longer overflows the per-user lock keys ([#1089](https://github.com/polandy/honeycomb/issues/1089)) ([c81108a](https://github.com/polandy/honeycomb/commit/c81108a9907565b33a2419c68b84df0cf674df79))
* **access:** a user reaches flags, quality and folder names only of files they may see ([#1097](https://github.com/polandy/honeycomb/issues/1097)) ([5ca1e95](https://github.com/polandy/honeycomb/commit/5ca1e956ae8a3ab14808dafae400d1b18de590c9))
* **browse:** do not report a folder gone while a scan can still add it ([#1135](https://github.com/polandy/honeycomb/issues/1135)) ([97d1038](https://github.com/polandy/honeycomb/commit/97d1038a2e9392361fde97e0c7aad85900e4a312))
* **ci:** answer right on a quiet pipe and a silent image host ([#1167](https://github.com/polandy/honeycomb/issues/1167)) ([fb60d49](https://github.com/polandy/honeycomb/commit/fb60d491f054ee1f28f463fcaf5067c6ff4466b1))
* **ci:** the nightly mutation report gets past its initial test run ([#1151](https://github.com/polandy/honeycomb/issues/1151)) ([f16b17a](https://github.com/polandy/honeycomb/commit/f16b17ab977b6134aa8a0b826bc1b85f884b5d5a))
* **copy:** tear the file system down before each copy job ([#1132](https://github.com/polandy/honeycomb/issues/1132)) ([e2de2e1](https://github.com/polandy/honeycomb/commit/e2de2e172e664c689800874141645fe9af82efd0))
* **cull:** no decision is lost or turned back while a save is on its way ([#1106](https://github.com/polandy/honeycomb/issues/1106)) ([74a9648](https://github.com/polandy/honeycomb/commit/74a9648ecc191cd5f68b1f82f0854a0d7ba000c1))
* **cull:** picks stay in step with sidecars after rescue and foreign edits ([#1105](https://github.com/polandy/honeycomb/issues/1105)) ([318da6b](https://github.com/polandy/honeycomb/commit/318da6b07d55443ddcf9e4cab9cc4a1db4d316cb))
* **cull:** the library root settles without reading every sidecar again ([#1087](https://github.com/polandy/honeycomb/issues/1087)) ([f1f4d0f](https://github.com/polandy/honeycomb/commit/f1f4d0f0cb832bb1a55c5a1ba8d79ff1ecccb64d))
* **delete:** a background delete puts every user's photos in that user's own trash bin ([#1092](https://github.com/polandy/honeycomb/issues/1092)) ([ce3fd1c](https://github.com/polandy/honeycomb/commit/ce3fd1ceb6166704b6838ce7e3146d67bc05cf4f))
* **delete:** a delete takes only what the page showed and what can be restored ([#1103](https://github.com/polandy/honeycomb/issues/1103)) ([ba704c0](https://github.com/polandy/honeycomb/commit/ba704c0c6fdc9b6d35375cd0c9e29c478a1a0630))
* **delete:** a delete that goes on in the background is attributed to the user ([#1091](https://github.com/polandy/honeycomb/issues/1091)) ([a86812f](https://github.com/polandy/honeycomb/commit/a86812f7c9ba450897b15b3ee2627190726ea354))
* **delete:** Remove RAWs inside a folder keeps a RAW whose JPEG is gone ([#1112](https://github.com/polandy/honeycomb/issues/1112)) ([8ec96f5](https://github.com/polandy/honeycomb/commit/8ec96f508db1a005627221276d97e4a003b9c81f))
* **deps:** update minimatch and glob past their advisories ([#1154](https://github.com/polandy/honeycomb/issues/1154)) ([feac81b](https://github.com/polandy/honeycomb/commit/feac81bb543e8eaf9e05b15a89eb113cb1f4c6e7))
* **duplicates:** remove a folder as empty only when nothing is in it, not only nothing the user can see ([#1125](https://github.com/polandy/honeycomb/issues/1125)) ([68b8a57](https://github.com/polandy/honeycomb/commit/68b8a576c235db2509ed61bc05f705462dc18177))
* **duplicates:** say the rule preview's merge counts can be incomplete ([#1129](https://github.com/polandy/honeycomb/issues/1129)) ([ade1709](https://github.com/polandy/honeycomb/commit/ade1709349fc5c981dd26f8007220531df7f0f5a))
* **duplicates:** show no internal id in a pair rule choice's tooltip ([#1136](https://github.com/polandy/honeycomb/issues/1136)) ([a5e67f2](https://github.com/polandy/honeycomb/commit/a5e67f20ae0c612c2d817e4a997d707f0bcae6a5))
* **duplicates:** the cleanup keeps the better file and its rating ([#1107](https://github.com/polandy/honeycomb/issues/1107)) ([7bd1dba](https://github.com/polandy/honeycomb/commit/7bd1dbacf48fa18e607c489f27bb23a63cc5f92b))
* **edit:** every crop ratio is visible on desktop, and the loupe menu lines up ([#1099](https://github.com/polandy/honeycomb/issues/1099)) ([dd2f120](https://github.com/polandy/honeycomb/commit/dd2f12072262b6e9904e8d1f5c0880e1adfa2214))
* **edit:** keep the capture metadata when exporting a RAW-only CR3 ([#1162](https://github.com/polandy/honeycomb/issues/1162)) ([58b1c42](https://github.com/polandy/honeycomb/commit/58b1c42e2c478bdbc1f94ba022e3388780282af5))
* **edit:** Undo of a saved edit restores the sidecar ([#1090](https://github.com/polandy/honeycomb/issues/1090)) ([b4d5789](https://github.com/polandy/honeycomb/commit/b4d578979c1155e2f8e82a46906c0ab6e66ed90a))
* **export:** an exported copy never pairs with the RAW it came from ([#1086](https://github.com/polandy/honeycomb/issues/1086)) ([72ef3ff](https://github.com/polandy/honeycomb/commit/72ef3ffc8ac60b60670b5f18f1581aacb5870b9b))
* **export:** Original size works for photos over 33 megapixels ([#1085](https://github.com/polandy/honeycomb/issues/1085)) ([8588356](https://github.com/polandy/honeycomb/commit/8588356ad1b89d45c549b7e9d939a21e5868cfed))
* **flags:** a pick in a sidecar appearing after an unflagged photo is taken over ([#1111](https://github.com/polandy/honeycomb/issues/1111)) ([e7193f4](https://github.com/polandy/honeycomb/commit/e7193f488decb1d4fe219c18445bff90f6f6bb16))
* **folder-picker:** Choose folders stays in place while its folders load ([#1082](https://github.com/polandy/honeycomb/issues/1082)) ([873d695](https://github.com/polandy/honeycomb/commit/873d6950555e3c7a2d643b521395654ed151ac52))
* **immich:** removals and shares without download keep every file safe ([#1104](https://github.com/polandy/honeycomb/issues/1104)) ([eeb56a9](https://github.com/polandy/honeycomb/commit/eeb56a99dd96c1ccd951bec68bc6d0cd6da31de9))
* **loupe:** paging through photos never piles up lookalike look-ups on the server ([#1081](https://github.com/polandy/honeycomb/issues/1081)) ([2a5a9b9](https://github.com/polandy/honeycomb/commit/2a5a9b9d79c228df78cb081f7df56042d98ada71))
* **loupe:** Right past the last photo answers at once, also while the folder tree is read ([#1096](https://github.com/polandy/honeycomb/issues/1096)) ([38b63ec](https://github.com/polandy/honeycomb/commit/38b63ec384fb64a6d5cb4cc7ad746ea01e9bcf4f))
* **loupe:** the end never claims the library's last folder while the scan runs ([#1120](https://github.com/polandy/honeycomb/issues/1120)) ([555b76a](https://github.com/polandy/honeycomb/commit/555b76a51b1fe19c5433d991a0a5bb1a7959301c))
* **move:** recover holds the name while it renames a stranded file ([#1133](https://github.com/polandy/honeycomb/issues/1133)) ([2baa443](https://github.com/polandy/honeycomb/commit/2baa443ae33cd4edf1949d388d563495a33b5dfc))
* **move:** report a file already in place as moved, not moved back ([#1137](https://github.com/polandy/honeycomb/issues/1137)) ([e1d7d66](https://github.com/polandy/honeycomb/commit/e1d7d663bf883001163a25ea97b9310896d53819))
* **release:** the release pull request folds pending schema rows into its own version ([#1083](https://github.com/polandy/honeycomb/issues/1083)) ([1f6bbbf](https://github.com/polandy/honeycomb/commit/1f6bbbff013ce4c5a9c7d2f661be4fd89a2356b8))
* **selection-folders:** a scan never fails with "database is locked" ([#1115](https://github.com/polandy/honeycomb/issues/1115)) ([ecb21a8](https://github.com/polandy/honeycomb/commit/ecb21a80bc8f2fb0e4f79011378afadcad2a5b3b))
* **selection-folders:** the reading ahead no longer runs out of memory on a large library ([#1159](https://github.com/polandy/honeycomb/issues/1159)) ([2316466](https://github.com/polandy/honeycomb/commit/2316466a4645985978881488f79491d1d4fe37fc))
* **selection-folders:** the steps never end in a dead end, and a running step is visible ([#1075](https://github.com/polandy/honeycomb/issues/1075)) ([d52cd5a](https://github.com/polandy/honeycomb/commit/d52cd5ab84af419b7319d7c5ab171c508c67de86))
* **sidecar:** a new sidecar never overwrites one that appears after the check ([#1113](https://github.com/polandy/honeycomb/issues/1113)) ([790a808](https://github.com/polandy/honeycomb/commit/790a808e2a1dcf4f34a0d5060504bfca3cd55201))
* **sidecars:** read, merge and save a new sidecar once more when its path is taken ([#1131](https://github.com/polandy/honeycomb/issues/1131)) ([1859d53](https://github.com/polandy/honeycomb/commit/1859d53d231efc086040ec12735e0b7ae3f2e38f))
* **stats:** count a moved picture once when it is sent again ([#1130](https://github.com/polandy/honeycomb/issues/1130)) ([78d9913](https://github.com/polandy/honeycomb/commit/78d99135b924c6ff19af55f151bce29654e9a239))
* **stats:** count active time from the first decision of a Browse visit ([#1160](https://github.com/polandy/honeycomb/issues/1160)) ([8cfd6a3](https://github.com/polandy/honeycomb/commit/8cfd6a323b8a04646ca9d8101f432550398b562a))
* **test:** the e2e names test no longer pipes into a grep that stops early ([#1122](https://github.com/polandy/honeycomb/issues/1122)) ([b6e6d6b](https://github.com/polandy/honeycomb/commit/b6e6d6b4e461bbb6d83dac91249af3fafc57518d))
* **test:** the held decided count case waits for the sidecar read, so only the folder rows hold the count ([#1123](https://github.com/polandy/honeycomb/issues/1123)) ([4f278dc](https://github.com/polandy/honeycomb/commit/4f278dc4d535084f72d3960a786854e333528394))
* **test:** the nested-folder delete case no longer copies sample files it never reads ([#1121](https://github.com/polandy/honeycomb/issues/1121)) ([c56f68e](https://github.com/polandy/honeycomb/commit/c56f68e2825cdb2558cb49f2cc7078749a38bab6))
* **test:** wait for the compare's layout and the delete's answer before asserting ([#1116](https://github.com/polandy/honeycomb/issues/1116)) ([a9d8d85](https://github.com/polandy/honeycomb/commit/a9d8d8572eeb5df33981b0d04b2d36b005e54c3f))
* the default verify run lints changed test files alone, and a busy database leaves no job locked ([#1095](https://github.com/polandy/honeycomb/issues/1095)) ([eb50e1f](https://github.com/polandy/honeycomb/commit/eb50e1f2169ab4652ad5fd419ce2097f2e221ff0))
* **tree:** show the note of a user without folders outside the folder tree ([e558387](https://github.com/polandy/honeycomb/commit/e5583875084f0ffa07404efe4b3362fbb5185066))
* **verify:** a UI push to an open PR without screenshots fails before it is pushed ([#1101](https://github.com/polandy/honeycomb/issues/1101)) ([067242f](https://github.com/polandy/honeycomb/commit/067242ff96d558e58ebf30f7979e0b4fed0b32e0))
* **xmp:** an ambiguous single creates its own sidecar in a shared-naming folder ([#1098](https://github.com/polandy/honeycomb/issues/1098)) ([3b2d9ae](https://github.com/polandy/honeycomb/commit/3b2d9ae258f2f7f51f8db8045432701e4750b538))
* **xmp:** paste, copy and move take in the sidecars saved since the page listed them ([#1108](https://github.com/polandy/honeycomb/issues/1108)) ([023f8e7](https://github.com/polandy/honeycomb/commit/023f8e7f7ef55e4c24bba54c1236ba3f092fb2e0))
* **xmp:** seed a new shared sidecar from the JPEG's embedded XMP ([#1161](https://github.com/polandy/honeycomb/issues/1161)) ([4d1d0ee](https://github.com/polandy/honeycomb/commit/4d1d0ee4c416b400c41ccd6225a0fe17ddb625ad))
* **xmp:** start a new sidecar from all of the JPEG's embedded XMP ([3faa99f](https://github.com/polandy/honeycomb/commit/3faa99f857fe7775b11fa36d3cbc8fa992399459))


### Performance Improvements

* **selection-folders:** photos are read ahead, so a scan only matches ([#1076](https://github.com/polandy/honeycomb/issues/1076)) ([f00cf3b](https://github.com/polandy/honeycomb/commit/f00cf3bdcd6d95cb8dc378fcd962694689ef8d1d))

## [0.21.0](https://github.com/polandy/honeycomb/compare/v0.20.0...v0.21.0) (2026-12-26)


### Features

* **app:** a tooltip on every control ([#1058](https://github.com/polandy/honeycomb/issues/1058)) ([154e0fc](https://github.com/polandy/honeycomb/commit/154e0fc0d4037f9fef75543dae5ee0c1ebfc7e5d))
* **edit:** Auto from the statistics of a picture ([#1039](https://github.com/polandy/honeycomb/issues/1039)) ([2bfc1a4](https://github.com/polandy/honeycomb/commit/2bfc1a472aac840daaf48e3b674171b3a8e23377))
* **edit:** copy settings dialog, paste and copy to next ([#1051](https://github.com/polandy/honeycomb/issues/1051)) ([6369f90](https://github.com/polandy/honeycomb/commit/6369f900fa9b7241f44990f7ad17ecca307e0952))
* **edit:** crop, straighten, turn and flip in Edit ([#1047](https://github.com/polandy/honeycomb/issues/1047)) ([e280434](https://github.com/polandy/honeycomb/commit/e280434f1c1a12443c91e29adf4187df49acf31f))
* **edit:** edit in the loupe ([#1044](https://github.com/polandy/honeycomb/issues/1044)) ([dda4895](https://github.com/polandy/honeycomb/commit/dda4895ec373371f057d6e80c9a2996cfecfbe24))
* **edit:** export a photo with its edit as a JPEG download ([#1054](https://github.com/polandy/honeycomb/issues/1054)) ([4d194d5](https://github.com/polandy/honeycomb/commit/4d194d59c548aa8d24c2f8af824b81ec27cf0517))
* **edit:** export an edited copy into a Nextcloud folder ([#1061](https://github.com/polandy/honeycomb/issues/1061)) ([d995796](https://github.com/polandy/honeycomb/commit/d99579640087c6770a9dc954cd8c7636fb632e32))
* **edit:** export name, size and JPEG metadata ([#1035](https://github.com/polandy/honeycomb/issues/1035)) ([94f9d62](https://github.com/polandy/honeycomb/commit/94f9d626f4b2677db94e90b3ed40ced71c1561e3))
* **edit:** export the selected photos into one folder as a job ([#1068](https://github.com/polandy/honeycomb/issues/1068)) ([df78dd4](https://github.com/polandy/honeycomb/commit/df78dd42928ef7c3d0978e71d0e40120ae8c34eb))
* **edit:** Highlights, Shadows, Whites, Blacks and the blurred luminance maps ([#1032](https://github.com/polandy/honeycomb/issues/1032)) ([feac34b](https://github.com/polandy/honeycomb/commit/feac34bd573ac1d8e60a6b8f79e1780c0fb6a9af))
* **edit:** history, clipboard and session of an open edit ([#1029](https://github.com/polandy/honeycomb/issues/1029)) ([ef6645e](https://github.com/polandy/honeycomb/commit/ef6645e23e4acdedfed94a3ced29b9312d1b534b))
* **edit:** hold for Before and a split view in Edit ([#1049](https://github.com/polandy/honeycomb/issues/1049)) ([1395db3](https://github.com/polandy/honeycomb/commit/1395db3794b726ea9e1a1e421f78e18ffcaa8cdb))
* **edit:** info overlay logic: RGB histogram, two-finger tap and state ([#1037](https://github.com/polandy/honeycomb/issues/1037)) ([ed10bb6](https://github.com/polandy/honeycomb/commit/ed10bb688477ba86ce8157a7fb5dcf5323816004))
* **edit:** keep the edit of a sidecar in the XMP cache ([#1043](https://github.com/polandy/honeycomb/issues/1043)) ([c2fd098](https://github.com/polandy/honeycomb/commit/c2fd0983664d44ea38ea865b88ca01ce1de91946))
* **edit:** name settings from other programs with the Edited elsewhere chip ([#1050](https://github.com/polandy/honeycomb/issues/1050)) ([72773d4](https://github.com/polandy/honeycomb/commit/72773d49cd8a9ef961681a0a3f698ea09e3440d6))
* **edit:** panel components ([#1041](https://github.com/polandy/honeycomb/issues/1041)) ([1436640](https://github.com/polandy/honeycomb/commit/14366405e7150c844e53054d5989444cb1ee6571))
* **edit:** read and write an edit as crs properties, per input kind ([#1031](https://github.com/polandy/honeycomb/issues/1031)) ([0169a2e](https://github.com/polandy/honeycomb/commit/0169a2ec6c1b9c4189c7f397ebed6aa7ce6ce85c))
* **edit:** reference renderer with a head per input kind, Exposure and Contrast ([#1028](https://github.com/polandy/honeycomb/issues/1028)) ([3167190](https://github.com/polandy/honeycomb/commit/3167190e5874e38b27afa804e52dec885e866140))
* **edit:** show edited thumbnails and the Edited mark in grid and filmstrip ([#1048](https://github.com/polandy/honeycomb/issues/1048)) ([97370f9](https://github.com/polandy/honeycomb/commit/97370f98b665cc04a492e09a8eee8efe3b4fc85d))
* **edit:** show edited thumbnails in the other views, folder covers aside ([#1053](https://github.com/polandy/honeycomb/issues/1053)) ([40355b3](https://github.com/polandy/honeycomb/commit/40355b35cfad1be3398d23c4053e7342f996feeb))
* **edit:** show the histogram or the details of the photo over it ([#1057](https://github.com/polandy/honeycomb/issues/1057)) ([89ccda8](https://github.com/polandy/honeycomb/commit/89ccda81b7a1402579bfee3195f81584867c328e))
* **edit:** Texture, Clarity, Dehaze, Vignette and Sharpening ([#1036](https://github.com/polandy/honeycomb/issues/1036)) ([ce72b65](https://github.com/polandy/honeycomb/commit/ce72b65a6d44ecbd965bc6fa42ef345b8abdae43))
* **edit:** the crop geometry as pure functions ([#1025](https://github.com/polandy/honeycomb/issues/1025)) ([3051995](https://github.com/polandy/honeycomb/commit/30519951d104ed0bc3a43176b04f293316e05514))
* **edit:** WebGL renderer from the registry ([#1038](https://github.com/polandy/honeycomb/issues/1038)) ([a91cdaa](https://github.com/polandy/honeycomb/commit/a91cdaad2e1744dda43c995c44cfb9432cef50ca))
* **edit:** white balance increments, Vibrance, Saturation and Black and white ([#1034](https://github.com/polandy/honeycomb/issues/1034)) ([8895710](https://github.com/polandy/honeycomb/commit/8895710ba88c29a98ab53b0e211d0245dc8bd932))
* **edit:** write and read an edit in the sidecars through the sidecar sync ([#1033](https://github.com/polandy/honeycomb/issues/1033)) ([09391c7](https://github.com/polandy/honeycomb/commit/09391c7a56db98b7a4f1faa0975dc29f7e162300))
* **raw:** decode RAW files in a worker and pack the decoder's licences ([#1030](https://github.com/polandy/honeycomb/issues/1030)) ([58c7c14](https://github.com/polandy/honeycomb/commit/58c7c14f4818b9a5d5d7056c07ece00b5c61db78))


### Bug Fixes

* **app:** settle the page only with the final decided count and the hand-off focus ([#1066](https://github.com/polandy/honeycomb/issues/1066)) ([612e9ae](https://github.com/polandy/honeycomb/commit/612e9aef53d60c7fcdc151e68f22941cc5bb5a4a))
* **app:** the tooltip of the focused control is there after a keyboard walk ([#1077](https://github.com/polandy/honeycomb/issues/1077)) ([8abb4fb](https://github.com/polandy/honeycomb/commit/8abb4fb153a75ca8a620fd681b2e454d9a71ec15))
* **browse:** add no history entry while Back or Forward opens its entry ([#1062](https://github.com/polandy/honeycomb/issues/1062)) ([c16d1cb](https://github.com/polandy/honeycomb/commit/c16d1cbfd3f6d251683506096874df4dd1a7caa7))
* **duplicates:** keep the differing segment in folder pair paths ([#1040](https://github.com/polandy/honeycomb/issues/1040)) ([3e12a0a](https://github.com/polandy/honeycomb/commit/3e12a0a6531ab87cd6c34eeae9e9474f55ffa998))
* **e2e:** the copy journeys seed their photos on the server and fit their time budget ([#1026](https://github.com/polandy/honeycomb/issues/1026)) ([9052edb](https://github.com/polandy/honeycomb/commit/9052edbf0de870f3f1666ce5bcd8b3610d8a1e43))
* **edit:** keep the page usable while an edited thumbnail renders ([#1072](https://github.com/polandy/honeycomb/issues/1072)) ([3c628de](https://github.com/polandy/honeycomb/commit/3c628de76afa80abf851b2e6ee5f13543804bc38))
* **edit:** leave a photo edited elsewhere when the paste job is undone ([#1060](https://github.com/polandy/honeycomb/issues/1060)) ([0ff2d45](https://github.com/polandy/honeycomb/commit/0ff2d45a9328c626d742289a3ad41fca9188422c))
* **folders:** keep the stored count while the count state is unknown ([#1073](https://github.com/polandy/honeycomb/issues/1073)) ([86b1f9e](https://github.com/polandy/honeycomb/commit/86b1f9eb7dae485f9d211bade3d4e414f1f02d8b))
* **folders:** list the folder of a level without subfolders in All ([#1045](https://github.com/polandy/honeycomb/issues/1045)) ([09c4eb4](https://github.com/polandy/honeycomb/commit/09c4eb4eb830200fc99d476f5de0668ba366862d))
* **folders:** show the edit on folder covers ([#1070](https://github.com/polandy/honeycomb/issues/1070)) ([20ecf0c](https://github.com/polandy/honeycomb/commit/20ecf0cbbc04ac11c0e2e758cfbf5f63c0c12452))
* **grid:** keep the end row above a job strip on a phone ([#1063](https://github.com/polandy/honeycomb/issues/1063)) ([59d47ba](https://github.com/polandy/honeycomb/commit/59d47bac65b367bc7594d8a776fc67e3ebf933de))
* **ui:** video tiles in the filmstrip, a clear loupe toast and a polling runs card ([#1069](https://github.com/polandy/honeycomb/issues/1069)) ([1df3d27](https://github.com/polandy/honeycomb/commit/1df3d279e8bc186a8e27449dd3fcd35b43509416))

## [0.20.0](https://github.com/polandy/honeycomb/compare/v0.19.0...v0.20.0) (2026-12-23)


### Features

* **browse:** offer no Mark done while only viewing photos ([#983](https://github.com/polandy/honeycomb/issues/983)) ([1d3ccde](https://github.com/polandy/honeycomb/commit/1d3ccde42345dc7dda592da37a975cb584b5556c))
* **browse:** prove Back and Forward walk Browse folders and photos on phone and tablet (BROWSE-006) ([#987](https://github.com/polandy/honeycomb/issues/987)) ([707f245](https://github.com/polandy/honeycomb/commit/707f2456a8cda48dbd8c1d813f3b8d155833f3c7))
* **browse:** prove protected originals offer no file action in Browse and a refused decision write is reported ([#984](https://github.com/polandy/honeycomb/issues/984)) ([de47532](https://github.com/polandy/honeycomb/commit/de475326236b53c1292e2ef014c698dcc4408ba3))
* **browse:** switch Browse and Cull from the app navigation ([#1004](https://github.com/polandy/honeycomb/issues/1004)) ([104e051](https://github.com/polandy/honeycomb/commit/104e0510615553a5554c21fe42deeb9cff6e9bb0))
* **edit:** settings schema and adjustment registry per input kind ([#1011](https://github.com/polandy/honeycomb/issues/1011)) ([6bd68b8](https://github.com/polandy/honeycomb/commit/6bd68b8ff6a9378bb912a2594da6d7f79e80b5b1))
* **listing:** show videos in the grid and the loupe, their sidecar named after the file ([#989](https://github.com/polandy/honeycomb/issues/989)) ([7b76bbf](https://github.com/polandy/honeycomb/commit/7b76bbf100051c16928c60dceabf3ae6635c9c0b))
* **loupe:** compare the photos without a hash from the group view ([#982](https://github.com/polandy/honeycomb/issues/982)) ([dc6c6ec](https://github.com/polandy/honeycomb/commit/dc6c6ec7c0cf7cc800d3c3c26779113d86ae1ee8))
* **loupe:** flag similar photos in the group view, also outside the folder set ([#978](https://github.com/polandy/honeycomb/issues/978)) ([f745d32](https://github.com/polandy/honeycomb/commit/f745d325078c623f4f058827a7f76a047b290ff8))
* **loupe:** move copies to the trash bin from the group view, with Restore and the hand-off ([#980](https://github.com/polandy/honeycomb/issues/980)) ([07aaedf](https://github.com/polandy/honeycomb/commit/07aaedf42b1c006a8441d15cf6af124ca00bf283))
* **loupe:** open the copies and similar photos of a photo in a read-only group view ([#976](https://github.com/polandy/honeycomb/issues/976)) ([6366b45](https://github.com/polandy/honeycomb/commit/6366b45fd6c02fc16db689d7d5690511de0a0f92))
* **loupe:** show copies and similar photos as a chip in the loupe title row ([#972](https://github.com/polandy/honeycomb/issues/972)) ([2993761](https://github.com/polandy/honeycomb/commit/299376159cdf917ba996d9caf706fcbcce635adc))
* **raw:** add LibRaw as a pinned WebAssembly module ([#1007](https://github.com/polandy/honeycomb/issues/1007)) ([3d7e2b7](https://github.com/polandy/honeycomb/commit/3d7e2b7af5faadb03c31d36cada9110beca5a5ea))


### Bug Fixes

* **browse:** hide the end row's key caps on a phone so a wide font keeps its buttons in view ([#988](https://github.com/polandy/honeycomb/issues/988)) ([5fe4e70](https://github.com/polandy/honeycomb/commit/5fe4e700c75ec14e69a5a6a5b256cdd98cc690d9))
* **ci:** rebalance the e2e shards from fresh timings so no shard hits the 20-minute job limit ([#990](https://github.com/polandy/honeycomb/issues/990)) ([2907dcc](https://github.com/polandy/honeycomb/commit/2907dcc30d62e9fad2c74029e89db8257305e93a))
* **ci:** run the e2e on ten shards so no shard reaches the 20-minute job limit ([#991](https://github.com/polandy/honeycomb/issues/991)) ([be18175](https://github.com/polandy/honeycomb/commit/be18175d886657da39d07ddfa8f6f7cd18fc9d0b))
* **ci:** run the release pull request's full set by re-running its own run ([#1018](https://github.com/polandy/honeycomb/issues/1018)) ([1a7f324](https://github.com/polandy/honeycomb/commit/1a7f3246489726f3776176ce6280a1afa0610683))
* **delete:** send a created shared sidecar with its picture ([#1021](https://github.com/polandy/honeycomb/issues/1021)) ([393f07e](https://github.com/polandy/honeycomb/commit/393f07e8d8378ebf07e64db4f5e74ed3b14d5f4f))
* **e2e:** every spec that deletes its user waits for its open requests first ([#1024](https://github.com/polandy/honeycomb/issues/1024)) ([560cbfb](https://github.com/polandy/honeycomb/commit/560cbfb6a28710cebdf183148a187a2d92690e19))
* **e2e:** wait for the undo request before running the copy job, so the job is queued when cron runs ([#1001](https://github.com/polandy/honeycomb/issues/1001)) ([f2a6234](https://github.com/polandy/honeycomb/commit/f2a6234ccedf1dd6f720aede3309e66915bf5c68))
* **edit:** keep the as-shot white balance on the slider steps ([#1019](https://github.com/polandy/honeycomb/issues/1019)) ([93f3c5d](https://github.com/polandy/honeycomb/commit/93f3c5dc14c037ad58fe002286ca4a08ae3dd7be))
* **grid:** a hash waiting for a worker holds no image request ([#1023](https://github.com/polandy/honeycomb/issues/1023)) ([cd17a4a](https://github.com/polandy/honeycomb/commit/cd17a4a54557f33781a8da1f202535a756b3e74f))
* **grid:** give the settled series badge opaque colours so its contrast never depends on the photo ([#1000](https://github.com/polandy/honeycomb/issues/1000)) ([76c1294](https://github.com/polandy/honeycomb/commit/76c129434fa3f69e9dbfd6fd87284bb78e4edcd7))
* **loupe:** keep a rotated photo turned after its first sidecar is written ([#1008](https://github.com/polandy/honeycomb/issues/1008)) ([1d34a23](https://github.com/polandy/honeycomb/commit/1d34a23d26574fc41bac7065322414b6ef4148a0))
* **recent:** save the toolbar's count of a stored position whose picture is gone ([#975](https://github.com/polandy/honeycomb/issues/975)) ([9a0ab52](https://github.com/polandy/honeycomb/commit/9a0ab528752eb9383c8adb4f8a9b723d9dec8c95))
* **sidecars:** keep a created sidecar with its file, not with its path ([#1014](https://github.com/polandy/honeycomb/issues/1014)) ([23ceee4](https://github.com/polandy/honeycomb/commit/23ceee4f8f558b65aad0bd7d7dd70a6aaf3414f4))
* **sidecars:** keep a saved sidecar with its file, not with its path ([#1020](https://github.com/polandy/honeycomb/issues/1020)) ([5ca1654](https://github.com/polandy/honeycomb/commit/5ca16548a07e5359dfc376b97d2d233c22f473c7))
* **test:** copy the uploaded photo in the jump-loads spec, not the first listed entry ([#1003](https://github.com/polandy/honeycomb/issues/1003)) ([2829fde](https://github.com/polandy/honeycomb/commit/2829fde23c54a3a17432f60deccffb66c22866f4))
* **test:** give the jump-loads spec four cores, so the background fills its share on any runner ([#1002](https://github.com/polandy/honeycomb/issues/1002)) ([a7f2532](https://github.com/polandy/honeycomb/commit/a7f253227f76a4fab371ea7e5a2a94397348a7ac))
* **test:** keep the Choose folders focus walk off controls that load late ([#1005](https://github.com/polandy/honeycomb/issues/1005)) ([5aba86c](https://github.com/polandy/honeycomb/commit/5aba86c933ea201c31fef7f1ea62b29e9ef3f55e))
* **ui:** job strip on a phone stays clear of the selection action bar ([#974](https://github.com/polandy/honeycomb/issues/974)) ([fa444fc](https://github.com/polandy/honeycomb/commit/fa444fce4bc4f0c9a8129ccf58208663ae39f32e))
* **ui:** set data-settled only after the Duplicates hand-off focus has landed ([#977](https://github.com/polandy/honeycomb/issues/977)) ([9e26505](https://github.com/polandy/honeycomb/commit/9e26505f365ad390e07dc1609d4ca5e766fb3ac5))
* **ui:** shortened pair paths keep the segment that differs ([#979](https://github.com/polandy/honeycomb/issues/979)) ([6c3b02e](https://github.com/polandy/honeycomb/commit/6c3b02e9f609ff8f2bc3de54383a450a7e641bbe))
* **verify:** take the Playwright image tag from package-lock.json, never a literal version ([#999](https://github.com/polandy/honeycomb/issues/999)) ([0393260](https://github.com/polandy/honeycomb/commit/039326048175046c59bfbb91aea850c37afaecc5))
* **video:** a video takes no part in lookalikes ([#1012](https://github.com/polandy/honeycomb/issues/1012)) ([45f36ff](https://github.com/polandy/honeycomb/commit/45f36ffec5d0dc964d04acc0fc4a7b277126789f))

## [0.19.0](https://github.com/polandy/honeycomb/compare/v0.18.0...v0.19.0) (2026-12-20)


### Features

* **duplicates:** classify dated trips under month folders and camera card dumps ([#967](https://github.com/polandy/honeycomb/issues/967)) ([f242ab5](https://github.com/polandy/honeycomb/commit/f242ab5552e8487e0de8c6c60afe223f8615e580))
* **duplicates:** look up the copies and similar photos of one photo on the server ([#952](https://github.com/polandy/honeycomb/issues/952)) ([be4ba48](https://github.com/polandy/honeycomb/commit/be4ba48573b566084710500a666f1db708f45160))
* **folders:** show the selection-folders entry of the folder menu only once the candidates are read ([#963](https://github.com/polandy/honeycomb/issues/963)) ([a4b43b4](https://github.com/polandy/honeycomb/commit/a4b43b4a4b4f2577eaa7bf788145f3294e4bae7d))
* **loupe:** look up copies and similar photos after a dwell, cached and abortable (LOUPE-005) ([#970](https://github.com/polandy/honeycomb/issues/970)) ([bffc09d](https://github.com/polandy/honeycomb/commit/bffc09d5021e040d9052e67bc28b9d51cc126ca4))


### Bug Fixes

* **acceptance:** the end card walk dismisses the first-series hint before Esc closes the loupe ([#959](https://github.com/polandy/honeycomb/issues/959)) ([d59be73](https://github.com/polandy/honeycomb/commit/d59be734071064af806f77f907ec8cd030fa4140))
* **duplicates:** count the open pair's groups on the group tabs from its server totals ([#961](https://github.com/polandy/honeycomb/issues/961)) ([6ec40c5](https://github.com/polandy/honeycomb/commit/6ec40c5ec35f27cd0bf72f552847c4eddb69c7b1))
* **duplicates:** keep folder pairs apart when their paths are cut in the middle ([#965](https://github.com/polandy/honeycomb/issues/965)) ([b002f13](https://github.com/polandy/honeycomb/commit/b002f1373affcc8b46220c6b7bd76e88aa7ad13d))
* **e2e:** the Immich toolbar spec waits for its open requests before it deletes its user ([#971](https://github.com/polandy/honeycomb/issues/971)) ([4b99c45](https://github.com/polandy/honeycomb/commit/4b99c450bbfcdd1029ff53e82e36a4d0dcf1ece3))
* **recent:** take the decided count of Recent, the picker and Continue from the grid toolbar ([#962](https://github.com/polandy/honeycomb/issues/962)) ([1d8570f](https://github.com/polandy/honeycomb/commit/1d8570f287c4692f91ae93a944f9656a0bcbd8c2))
* **selection-folders:** show a focus ring on Scan 1 folder after Check as selection folder… ([#958](https://github.com/polandy/honeycomb/issues/958)) ([9dbcb3e](https://github.com/polandy/honeycomb/commit/9dbcb3e492a17b1a5df5c439a6e321a674833641))
* **statistics:** keep the navigation toggle clear of the content after scrolling ([#957](https://github.com/polandy/honeycomb/issues/957)) ([6c25e09](https://github.com/polandy/honeycomb/commit/6c25e091d756bb058d268cef6fdf7a61b2bd532d))
* **ui:** focus the Selection folders heading and settle after the hand-off from Duplicates ([#583](https://github.com/polandy/honeycomb/issues/583)) ([#964](https://github.com/polandy/honeycomb/issues/964)) ([41f4029](https://github.com/polandy/honeycomb/commit/41f40299e5b404eeede7b812eba630f35e63e1e9))
* **ui:** keep the page behind a bottom sheet in place on a phone ([#954](https://github.com/polandy/honeycomb/issues/954)) ([ac14b40](https://github.com/polandy/honeycomb/commit/ac14b4079c830461f3bcc5c5c15ae2f37f08468a))
* **ui:** keep toasts off the actions of an open bottom sheet on a phone ([#956](https://github.com/polandy/honeycomb/issues/956)) ([38370ae](https://github.com/polandy/honeycomb/commit/38370ae1e9d70a8995298875bee34b039f62b263))

## [0.18.0](https://github.com/polandy/honeycomb/compare/v0.17.0...v0.18.0) (2026-12-19)


### Features

* **duplicates:** count removed duplicates in the statistics, subtracted on restore ([#950](https://github.com/polandy/honeycomb/issues/950)) ([70ee6da](https://github.com/polandy/honeycomb/commit/70ee6dac1082c5cd722c8a59d197ea631ed46596))
* **duplicates:** folder kinds by name with a per-user override and its routes ([#938](https://github.com/polandy/honeycomb/issues/938)) ([8f18127](https://github.com/polandy/honeycomb/commit/8f18127d44bed51caf7f08dda68ad4a274e985e2))
* **duplicates:** folder pairs endpoint with counts, coverage, state and paging ([#940](https://github.com/polandy/honeycomb/issues/940)) ([8b3e351](https://github.com/polandy/honeycomb/commit/8b3e35142e42b660bb01b914e376b5508583f927))
* **duplicates:** folder-pair page with By folder and By group tabs ([#942](https://github.com/polandy/honeycomb/issues/942)) ([97fa222](https://github.com/polandy/honeycomb/commit/97fa222fa99ebe9961042957e9a131d456a42a85))
* **duplicates:** group detail as vertical copy rows without the phone pager ([#945](https://github.com/polandy/honeycomb/issues/945)) ([7d4dee2](https://github.com/polandy/honeycomb/commit/7d4dee22f84f5ff77b250857aae83b703fb3becf))
* **duplicates:** lock copies in selection and slideshow folders and hand them off to Selection folders ([#947](https://github.com/polandy/honeycomb/issues/947)) ([78be88b](https://github.com/polandy/honeycomb/commit/78be88bc876d9531ad5012868a783852ad0edc83))
* **duplicates:** pair rule with preview replaces the folder priority ([#944](https://github.com/polandy/honeycomb/issues/944)) ([43485bc](https://github.com/polandy/honeycomb/commit/43485bc8c657b59113962ffac837691cd8db4f7f))
* **duplicates:** review and move by pair, a cleanup run log with Restore after a reload, and Remove empty folder ([#948](https://github.com/polandy/honeycomb/issues/948)) ([b23719a](https://github.com/polandy/honeycomb/commit/b23719a0281f68816d557b345fb68106dc64a8b3))


### Bug Fixes

* **immich:** the Nextcloud source's Folders page shows no Immich section ([#941](https://github.com/polandy/honeycomb/issues/941)) ([431bb4d](https://github.com/polandy/honeycomb/commit/431bb4d365b3f64230b7208d1fa8638a7d4efc4f))
* **recent:** one decided count for a folder set across Recent, the picker, Continue and the toolbar ([#946](https://github.com/polandy/honeycomb/issues/946)) ([2bec65c](https://github.com/polandy/honeycomb/commit/2bec65c4068ffee0ac1eb354b2ea636dd6814208))
* **ui:** Escape closes the Cull finished card; focus and settled signal for the Selection folders screen ([#949](https://github.com/polandy/honeycomb/issues/949)) ([4e319e4](https://github.com/polandy/honeycomb/commit/4e319e4b5723839079a37104c6d7af4d45f471c6))

## [0.17.0](https://github.com/polandy/honeycomb/compare/v0.16.0...v0.17.0) (2026-12-18)


### Features

* **app:** show the installed honeycomb version in the navigation footer and in Settings › About ([#927](https://github.com/polandy/honeycomb/issues/927)) ([173ab19](https://github.com/polandy/honeycomb/commit/173ab195eb05a241733136a08bd7e821e886dd8a))
* **cull:** decide the RAWs before a folder counts as done ([#923](https://github.com/polandy/honeycomb/issues/923)) ([85e9cc2](https://github.com/polandy/honeycomb/commit/85e9cc22c5d24f9293070e297652b19c37b45b0e))
* **folders:** Delete folder… and Check as selection folder… in the grouped folder menu ([#935](https://github.com/polandy/honeycomb/issues/935)) ([a3a0267](https://github.com/polandy/honeycomb/commit/a3a0267ab81d9fd6f615428ff251934eb6e54e0b))
* **library:** RAWs to decide — catch up on removing RAWs in done folders ([#919](https://github.com/polandy/honeycomb/issues/919)) ([5d8f8e0](https://github.com/polandy/honeycomb/commit/5d8f8e0fca8818bf5f932434718daba840898ca0))
* **selection-folders:** find a copy's original without the DocumentID ([#926](https://github.com/polandy/honeycomb/issues/926)) ([835fc19](https://github.com/polandy/honeycomb/commit/835fc1918ed22ba6ad5f062e78b12ef19135d944))
* **selection-folders:** nothing ticked by default, with Select all and Select none ([#932](https://github.com/polandy/honeycomb/issues/932)) ([9235da8](https://github.com/polandy/honeycomb/commit/9235da80885f53ec477940ccbf3c02f2a612fd78))
* **selection-folders:** slideshow folders as a second kind of selection folder, tagged Diashow/&lt;trip&gt; ([#936](https://github.com/polandy/honeycomb/issues/936)) ([9a848b0](https://github.com/polandy/honeycomb/commit/9a848b0a946499cd659928d38826dea7393720e9))


### Bug Fixes

* **ci:** screenshots gate hint names the PR comment that §2.7 asks for ([#925](https://github.com/polandy/honeycomb/issues/925)) ([00cd6b0](https://github.com/polandy/honeycomb/commit/00cd6b0c699325e73fc484dc32b793d74522763c))
* **decisions:** a late flag save of a page no longer overwrites the decisions flushed on leaving ([#922](https://github.com/polandy/honeycomb/issues/922)) ([383f5a8](https://github.com/polandy/honeycomb/commit/383f5a89e538946a32bcf616f1ea9a653e3da97f))
* **e2e:** wait for the header to slide out before the phone scrolls back up ([#934](https://github.com/polandy/honeycomb/issues/934)) ([ae60c3c](https://github.com/polandy/honeycomb/commit/ae60c3c4a5e766046e00278f6d1554f0022b8338))
* **folders:** the header slid out of view is inert ([#930](https://github.com/polandy/honeycomb/issues/930)) ([2d74090](https://github.com/polandy/honeycomb/commit/2d74090205e850262e08d5b0138012f353ba64da))
* **nav:** the Nextcloud source shows nothing of Immich ([#924](https://github.com/polandy/honeycomb/issues/924)) ([30a4961](https://github.com/polandy/honeycomb/commit/30a4961fe62b57112f887da7f02ec3a2591b0308))
* **ui:** low findings of the 0.15.0 acceptance ([#929](https://github.com/polandy/honeycomb/issues/929)) ([676bd65](https://github.com/polandy/honeycomb/commit/676bd65488e181dc339097fe00e42ad55c8a9ed7))
* **ui:** phone/touch findings of the 0.16.0 acceptance ([#931](https://github.com/polandy/honeycomb/issues/931)) ([e68eb92](https://github.com/polandy/honeycomb/commit/e68eb923b074068a89888dc1c5ba9ae6bc76e966))

## [0.16.0](https://github.com/polandy/honeycomb/compare/v0.15.0...v0.16.0) (2026-12-17)


### Features

* **folders:** the header slides out on a scroll down on a phone and back on a scroll up ([#913](https://github.com/polandy/honeycomb/issues/913)) ([3d2055f](https://github.com/polandy/honeycomb/commit/3d2055f1d99891ba8edcfffb6483ad2cedd2c411))
* **loupe:** a status line under the control row of the phone header (LOUPE-001.35) ([#917](https://github.com/polandy/honeycomb/issues/917)) ([6ede497](https://github.com/polandy/honeycomb/commit/6ede49740ad740f80414f47810bf4c5e2f5e3525))

## [0.15.0](https://github.com/polandy/honeycomb/compare/v0.14.0...v0.15.0) (2026-12-17)


### Features

* **duplicates:** the page reads Loading groups and the scan button follows the run ([#898](https://github.com/polandy/honeycomb/issues/898)) ([9a6bdef](https://github.com/polandy/honeycomb/commit/9a6bdefdfdf294bd131f587f69958a748769a5db))
* **move:** copy the grid selection to any folder as a server job (Copy…, server part) ([#899](https://github.com/polandy/honeycomb/issues/899)) ([ff4fa02](https://github.com/polandy/honeycomb/commit/ff4fa023c4254e0cdadfe937787c028a3dfe4392))
* **move:** Copy… copies the grid selection to any Nextcloud folder as a server job (UI) ([#901](https://github.com/polandy/honeycomb/issues/901)) ([8dcc433](https://github.com/polandy/honeycomb/commit/8dcc43355a381e04a0601ea427d79e7664574ffe))
* **similarity:** the server runs card shows its result, coverage and failed photos ([#893](https://github.com/polandy/honeycomb/issues/893)) ([6527a1a](https://github.com/polandy/honeycomb/commit/6527a1ae5e263acd4f35c82dc727d5c44c35ff72))


### Bug Fixes

* `test.slow()` and a 60 s timeout on the run-end wait, as `move-big.spec.ts` does for its server runs. ([7e48756](https://github.com/polandy/honeycomb/commit/7e48756f250dcef19c09c270f429b3a0486f412c))
* **delete:** send a large delete-rejected or orphaned-sidecar start in parts of at most 16 KiB ([#911](https://github.com/polandy/honeycomb/issues/911)) ([2471514](https://github.com/polandy/honeycomb/commit/2471514287a818a2117759ef6ce90f2d36750d34))
* **delete:** send a trash start without an answer once more and name why it did not start ([#906](https://github.com/polandy/honeycomb/issues/906)) ([4deacba](https://github.com/polandy/honeycomb/commit/4deacba8d09af59577dc255555a191984a311a23))
* **e2e:** the nested-folder rejected delete test waits for the server run on the slow timeout ([#894](https://github.com/polandy/honeycomb/issues/894)) ([7e48756](https://github.com/polandy/honeycomb/commit/7e48756f250dcef19c09c270f429b3a0486f412c))
* **loupe:** one tap on the path opener toggles the context sheet exactly once ([#903](https://github.com/polandy/honeycomb/issues/903)) ([1676811](https://github.com/polandy/honeycomb/commit/16768111d3ee47c44fc2e3161f063322cf9f8e11))
* **release:** add the 0.15.0 schema fixture rows the release workflow cannot derive ([#900](https://github.com/polandy/honeycomb/issues/900)) ([3cb8ddd](https://github.com/polandy/honeycomb/commit/3cb8ddd1c7fe7cecab21d0f232e47c526b020871))
* **release:** serve the app page right after occ app:enable in the package smoke ([#907](https://github.com/polandy/honeycomb/issues/907)) ([52855c5](https://github.com/polandy/honeycomb/commit/52855c565800536113b94cc449210d910d11c645))


### Performance Improvements

* **selection-folders:** search originals outward from each selection folder and show where folders lie ([#909](https://github.com/polandy/honeycomb/issues/909)) ([e3f842e](https://github.com/polandy/honeycomb/commit/e3f842eb948bc3324022b07108bdc4e4402539bd))

## [0.14.0](https://github.com/polandy/honeycomb/compare/v0.13.0...v0.14.0) (2026-12-16)


### Features

* **ci:** one local mirror command for workers (scripts/mirror.sh) ([#872](https://github.com/polandy/honeycomb/issues/872)) ([8eca424](https://github.com/polandy/honeycomb/commit/8eca424b03f5864ed870f3abdbfcf437c95c570f))
* **duplicates:** tell copies from series and link near-duplicates to the cull ([#870](https://github.com/polandy/honeycomb/issues/870)) ([1df0553](https://github.com/polandy/honeycomb/commit/1df0553e976f55373e4c8da0459048990a08af46))
* **hash:** record files that cannot be hashed instead of retrying them forever ([#890](https://github.com/polandy/honeycomb/issues/890)) ([2e81649](https://github.com/polandy/honeycomb/commit/2e816491455d88b0b8376cedad2f6478d598a8dd))


### Bug Fixes

* **acceptance:** Browse tests follow the end card dialog and the Browse open without a switch toast ([#879](https://github.com/polandy/honeycomb/issues/879)) ([17da5c4](https://github.com/polandy/honeycomb/commit/17da5c46d674c642ac604045425a4a7efe767dc4))
* **browse:** one decided count for a subfolder set ([#882](https://github.com/polandy/honeycomb/issues/882)) ([2605271](https://github.com/polandy/honeycomb/commit/2605271f2d22ee44b188b549ea8828dbb28650eb))
* **cull:** a decision pressed right before leaving the page reaches the server (XMP-008.20) ([#865](https://github.com/polandy/honeycomb/issues/865)) ([29752ab](https://github.com/polandy/honeycomb/commit/29752ab10c58134fa7f95a0f1b6e5ff02259f048))
* **cull:** the next visit writes the sidecar of a flag saved on leave at once (XMP-008.21) ([#886](https://github.com/polandy/honeycomb/issues/886)) ([d7b783f](https://github.com/polandy/honeycomb/commit/d7b783f853b0fde8d0d11b58bc44495006516fbe))
* **cull:** the save state says Saving… only while a decision is saving ([#888](https://github.com/polandy/honeycomb/issues/888)) ([f3fc365](https://github.com/polandy/honeycomb/commit/f3fc3655ffd1a7d04865dbfba0031c302902c1ad))
* **delete:** a rejected delete names every result and logs a chunk that moves nothing ([#881](https://github.com/polandy/honeycomb/issues/881)) ([48892c7](https://github.com/polandy/honeycomb/commit/48892c702d6609198039c54c561fc851182f5687))
* **duplicates:** burst frames never form a clear group, also for renamed names and letter-digit prefixes ([#867](https://github.com/polandy/honeycomb/issues/867)) ([49d58ff](https://github.com/polandy/honeycomb/commit/49d58ffd221aa51bb631de18618a04f57942f167))
* **duplicates:** the open duplicate row stays readable in every state of its overlay button ([#868](https://github.com/polandy/honeycomb/issues/868)) ([de7c4c6](https://github.com/polandy/honeycomb/commit/de7c4c61079df73886ef18d5d381741587575607))
* **e2e:** the Immich specs leave the page before deleting their user ([#880](https://github.com/polandy/honeycomb/issues/880)) ([9bd7186](https://github.com/polandy/honeycomb/commit/9bd71866f3bdb16a9b9b156040f8170f0a3cb367))
* **loupe:** the first click on Reject right after the loupe opens counts ([#885](https://github.com/polandy/honeycomb/issues/885)) ([7f84b26](https://github.com/polandy/honeycomb/commit/7f84b26dfa308ece5e5f9ab7d7b210dc92f64f8d))
* **release:** add the 0.14.0 schema fixture rows the release workflow cannot derive ([#891](https://github.com/polandy/honeycomb/issues/891)) ([2993b2a](https://github.com/polandy/honeycomb/commit/2993b2ac7293a7972fd88a8618d3c708a70f6b69))
* **selection:** selection-bar actions are 44 px tall on touch devices ([#887](https://github.com/polandy/honeycomb/issues/887)) ([c061c82](https://github.com/polandy/honeycomb/commit/c061c82cb2ab6b0d8a91d256d92fd2bc683d83be))
* **ui:** polish from the 0.12.0 acceptance: library context, compare footer, breadcrumb, preview fallback ([#884](https://github.com/polandy/honeycomb/issues/884)) ([db4b5e9](https://github.com/polandy/honeycomb/commit/db4b5e9114192b9f2056a796ac26413f025f7a2a))


### Performance Improvements

* **duplicates:** the duplicates list loads in about a second at 50,000 photos and comes in pages ([#869](https://github.com/polandy/honeycomb/issues/869)) ([fb186cc](https://github.com/polandy/honeycomb/commit/fb186cc9eba632e1b90545bd61771aec44cd8260))
* **specs:** scripts/specs.sh runs in 0.6 s instead of 36 s ([#873](https://github.com/polandy/honeycomb/issues/873)) ([8472863](https://github.com/polandy/honeycomb/commit/847286360516efc11fbe530a87695a7c75d230d5))

## [0.13.0](https://github.com/polandy/honeycomb/compare/v0.12.0...v0.13.0) (2026-12-15)


### Features

* **cron:** the delete-rejected cron job gives every user an equal share of its budget ([#864](https://github.com/polandy/honeycomb/issues/864)) ([afb48b5](https://github.com/polandy/honeycomb/commit/afb48b5d6a687d21b65f28c2f114033e984cfc2d))
* **delete:** run delete rejected on the server, independent of the page ([#857](https://github.com/polandy/honeycomb/issues/857)) ([b567975](https://github.com/polandy/honeycomb/commit/b5679753dadc92aed2ae8d76685c9100b9c5e409))
* **grid:** selection row takes the filter row's slot, one action row ([#860](https://github.com/polandy/honeycomb/issues/860)) ([37f533d](https://github.com/polandy/honeycomb/commit/37f533d9652abbd96aa09dab76955af34c7a0e20))


### Bug Fixes

* **browse:** offer the next open folder at the end of a folder, not a done one ([#861](https://github.com/polandy/honeycomb/issues/861)) ([5cfdc3c](https://github.com/polandy/honeycomb/commit/5cfdc3c345966842ebfc28c8c01258d79c12179b))
* **download:** open a ticketed download in the page so iPadOS saves it ([#858](https://github.com/polandy/honeycomb/issues/858)) ([e2d2535](https://github.com/polandy/honeycomb/commit/e2d25350ca2d4feef74ba9799a472b8c9c0d29de))
* **duplicates:** burst frames never form a same-image group ([#862](https://github.com/polandy/honeycomb/issues/862)) ([64ea758](https://github.com/polandy/honeycomb/commit/64ea7587caa758290c5408441db122995589c294))
* **folders:** keep the folder header's breadcrumb, title, meta and Cull apart on a phone ([#863](https://github.com/polandy/honeycomb/issues/863)) ([5044a8c](https://github.com/polandy/honeycomb/commit/5044a8c66d5f2103ffa17d84e61e87412d1aae29))

## [0.12.0](https://github.com/polandy/honeycomb/compare/v0.11.0...v0.12.0) (2026-12-15)


### Features

* **compare:** compact compare header, one toolbar row (variant B) ([#833](https://github.com/polandy/honeycomb/issues/833)) ([2693a4f](https://github.com/polandy/honeycomb/commit/2693a4fea40043cc55814df3be75fd320b45c69e))
* **loupe:** a compact header: the source in the title row, the status floats over the photo ([#830](https://github.com/polandy/honeycomb/issues/830)) ([646bc0e](https://github.com/polandy/honeycomb/commit/646bc0e6e83f8456bb2e76f396e7798547df901a))
* **selection-folders:** phase P1, scan, match and a read-only preview ([#835](https://github.com/polandy/honeycomb/issues/835)) ([3c9c39b](https://github.com/polandy/honeycomb/commit/3c9c39b36a36ecdcf39212e8c7fc2ea21bea70df))
* **selection-folders:** phase P2 – Tag step and tag removal ([#840](https://github.com/polandy/honeycomb/issues/840)) ([23b474d](https://github.com/polandy/honeycomb/commit/23b474d2f088d38fda4559ca3c510aba70d488cd))
* **selection-folders:** phase P3 – Trash step with re-check ([#851](https://github.com/polandy/honeycomb/issues/851)) ([3d7ed5c](https://github.com/polandy/honeycomb/commit/3d7ed5c733889ef94456cc419132f17d5e4a40b1))
* **selection-folders:** phase P4 – Move step and folder states ([#854](https://github.com/polandy/honeycomb/issues/854)) ([95cf321](https://github.com/polandy/honeycomb/commit/95cf3217791c14aedf8d7f431e7744e5e02020b9))


### Bug Fixes

* `serviceWorkers: 'block'` in `playwright.acceptance.config.ts` and `playwright.smoke.config.ts` (both use `routeContext`). `tests/js/playwright-real-instance-config.test.ts` requires it for every project of both suites (red first). The write guard is unchanged. ([228c649](https://github.com/polandy/honeycomb/commit/228c6497a9499abec9b56850631d0f64cddbf07a))
* **ci:** keep the e2e WebKit system-deps cache warm across lockfile changes ([#853](https://github.com/polandy/honeycomb/issues/853)) ([87b0c97](https://github.com/polandy/honeycomb/commit/87b0c97a950df42d6829984159261aedcbf64197))
* **ci:** shard the nightly TypeScript mutation report and merge the shards ([#837](https://github.com/polandy/honeycomb/issues/837)) ([4f0f7a6](https://github.com/polandy/honeycomb/commit/4f0f7a680327706bb7f2ac74077c4d01e6018738))
* **grid:** the Compare action is findable on a phone ([#834](https://github.com/polandy/honeycomb/issues/834)) ([23b27c7](https://github.com/polandy/honeycomb/commit/23b27c71e8c0268f91a2646509a79699d6027766))
* **loupe:** a tap on Pick or Reject in an idle loupe decides, the overlays show only after it ([#821](https://github.com/polandy/honeycomb/issues/821)) ([76bf29b](https://github.com/polandy/honeycomb/commit/76bf29b3dddcbd41f0e14a0e5917fb698d661d1f))
* **release:** add the rows fixture of release 0.12.0 so the release PR stays green ([#839](https://github.com/polandy/honeycomb/issues/839)) ([cf7bfe8](https://github.com/polandy/honeycomb/commit/cf7bfe8af73a701bf7705ce1fe38b7a2eb56ac84))
* **series:** a menu reports each open state once, so the compare stays locked while it is open ([#838](https://github.com/polandy/honeycomb/issues/838)) ([1fe4f1d](https://github.com/polandy/honeycomb/commit/1fe4f1dc426262baec45ed9c3ab5b040e9bbc167))
* **smoke:** the write guard lets the read-only Immich counts and assets POSTs through ([#826](https://github.com/polandy/honeycomb/issues/826)) ([32a26a2](https://github.com/polandy/honeycomb/commit/32a26a2fc1a9c6e3f85a11b6e16ae1ab2f958f44))
* **toast:** a toast keeps clear of a bottom sheet on a phone ([#852](https://github.com/polandy/honeycomb/issues/852)) ([c5bb4a0](https://github.com/polandy/honeycomb/commit/c5bb4a00a64af3a6dc50e592858914ff3631b303))
* **verify:** the cull-grid journey opens Folders by its exact name ([#836](https://github.com/polandy/honeycomb/issues/836)) ([aa93c1c](https://github.com/polandy/honeycomb/commit/aa93c1cb8e744d28f8427c6fa49ffde2706e5eaf))


### Performance Improvements

* **grid:** measure deep-scroll tile loading on a phone and an iPad, with and without the comparison ([#832](https://github.com/polandy/honeycomb/issues/832)) ([1524e8e](https://github.com/polandy/honeycomb/commit/1524e8ea908037fb2c798a5e68e74ecc3b5d2446))

## [0.11.0](https://github.com/polandy/honeycomb/compare/v0.10.0...v0.11.0) (2026-12-13)


### Features

* **browse:** end card summary with RAW that stay, folder size, attention line and a fixed button grid ([#815](https://github.com/polandy/honeycomb/issues/815)) ([35ba443](https://github.com/polandy/honeycomb/commit/35ba443619eefce3e40ae1c5d74b2bd034d331f6))
* **duplicates:** batch Keep suggested, Select all suggested and the folder priority setting ([#816](https://github.com/polandy/honeycomb/issues/816)) ([579efb5](https://github.com/polandy/honeycomb/commit/579efb59efda3e7f3ad906e20348ce344ee29747))
* **duplicates:** group detail, keeper override and Not duplicates, desktop and phone ([#812](https://github.com/polandy/honeycomb/issues/812)) ([31918bb](https://github.com/polandy/honeycomb/commit/31918bb1eae812536abf6e790197981dfc6b3217))
* **duplicates:** group the copies of the library and suggest the keeper ([#800](https://github.com/polandy/honeycomb/issues/800)) ([7424455](https://github.com/polandy/honeycomb/commit/7424455f163b65aa0660dda701ef29fca1da2639))
* **duplicates:** hash the whole library on the server for finding duplicates ([#788](https://github.com/polandy/honeycomb/issues/788)) ([7fe8f56](https://github.com/polandy/honeycomb/commit/7fe8f5655afff6ba82efe47b8634be47799aca87))
* **duplicates:** merge into the keeper, confirm, trash job with report and Restore, server keeper re-check ([#814](https://github.com/polandy/honeycomb/issues/814)) ([20cb2e9](https://github.com/polandy/honeycomb/commit/20cb2e903c265cde4a06e0b0b3c9051c831fdbd4))
* **duplicates:** the Duplicates page with run status, group list and tier tabs ([#811](https://github.com/polandy/honeycomb/issues/811)) ([c5e8af7](https://github.com/polandy/honeycomb/commit/c5e8af79b0971478d989a1eb19cca088e398476e))
* **folders:** align the Immich section with the folder cards ([#773](https://github.com/polandy/honeycomb/issues/773)) ([cccf11b](https://github.com/polandy/honeycomb/commit/cccf11b93df28458bca44a4fb4903e819fd7152b))
* **folders:** count the unflagged photos of a done folder as decided ([#787](https://github.com/polandy/honeycomb/issues/787)) ([0a20532](https://github.com/polandy/honeycomb/commit/0a205325d34ba8b2b269035470750499f367c194))
* **immich:** jump to a year and month in the filter, open it in place and as a sheet below 900 px ([#790](https://github.com/polandy/honeycomb/issues/790)) ([50b52fb](https://github.com/polandy/honeycomb/commit/50b52fbcc6de0251e30ac9b3dc077313e377182a))
* **immich:** move to Nextcloud, phase 1: copy and verify Immich photos into a target folder ([#817](https://github.com/polandy/honeycomb/issues/817)) ([7e2145e](https://github.com/polandy/honeycomb/commit/7e2145e0598013b5a92991f4f87321904f990dc8))
* **immich:** move to Nextcloud, phase 2: remove verified photos from Immich ([#818](https://github.com/polandy/honeycomb/issues/818)) ([c84f85a](https://github.com/polandy/honeycomb/commit/c84f85ad6d4d125f4de698ebc2828e2f7cc9c304))
* **immich:** one toolbar row on phones, flag chips in the top row ([#775](https://github.com/polandy/honeycomb/issues/775)) ([eb405b5](https://github.com/polandy/honeycomb/commit/eb405b5aa43b074833edc8c72a7580cbba38fac8))
* **loupe:** context line under the title row shows where the photo comes from ([#813](https://github.com/polandy/honeycomb/issues/813)) ([e53b16c](https://github.com/polandy/honeycomb/commit/e53b16cc83419c6a0dace989b13c5031ba0a9e4a))
* **loupe:** propose a context line for the loupe, concept and mockup ([#798](https://github.com/polandy/honeycomb/issues/798)) ([2cc1323](https://github.com/polandy/honeycomb/commit/2cc1323c391bceaed977e72eee0f5d521c1ea5b5))
* **loupe:** Reject the rest without a pick in the rating row's series slot ([#799](https://github.com/polandy/honeycomb/issues/799)) ([007eb07](https://github.com/polandy/honeycomb/commit/007eb07c4e917f5b9720a7b116da38ee650ea6c0))
* **loupe:** reject-first bar Undo, Reject, Next with a Pick toggle and a status line ([#789](https://github.com/polandy/honeycomb/issues/789)) ([481653b](https://github.com/polandy/honeycomb/commit/481653be42ef84d6fc68a8d38aac0852c0d76ab4))
* **loupe:** reject-first controls at the edges in landscape on touch, with a mirrored setting ([#793](https://github.com/polandy/honeycomb/issues/793)) ([8cba40e](https://github.com/polandy/honeycomb/commit/8cba40e4cb349bc8ce31af43ad6a425e72e67797))
* **loupe:** rotate photos left and right, stored as XMP orientation ([#785](https://github.com/polandy/honeycomb/issues/785)) ([cf96a8e](https://github.com/polandy/honeycomb/commit/cf96a8ee31cb3b0cd83ebeab261d3fb8be9947d6))
* **loupe:** Space shows the next photo and Shift+Space the previous one, Z keeps fit and 100 % ([#796](https://github.com/polandy/honeycomb/issues/796)) ([b82e9ea](https://github.com/polandy/honeycomb/commit/b82e9ea9cadda0a89e90b476c0f78034f1990051))
* **loupe:** title row shows the position and the flags set in Cull ([#797](https://github.com/polandy/honeycomb/issues/797)) ([29ea67a](https://github.com/polandy/honeycomb/commit/29ea67ac4f35c8c2e59c342cc12832ef9ebdbfff))
* **orphans:** move orphaned sidecars to the trash bin in a server background job ([#795](https://github.com/polandy/honeycomb/issues/795)) ([81eef75](https://github.com/polandy/honeycomb/commit/81eef759d8074018623d3ebdefba8c646aa14b36))
* **similarity:** compute the visual hashes on the server in a background job ([#792](https://github.com/polandy/honeycomb/issues/792)) ([ec915e1](https://github.com/polandy/honeycomb/commit/ec915e1026b5832623a77d22a092d520be55feb1))
* **stats:** three-count bar on the end card and Cull finished, keep rate of what stays, reject rate ([#810](https://github.com/polandy/honeycomb/issues/810)) ([fbd6b9a](https://github.com/polandy/honeycomb/commit/fbd6b9a0b57ca1df46e10d1f316980c6d09f7940))


### Bug Fixes

* **browse:** the Include subfolders switch waits for the open folder, and its e2e waits for it ([#801](https://github.com/polandy/honeycomb/issues/801)) ([f240366](https://github.com/polandy/honeycomb/commit/f2403661d40fd107b50dda070b9f58463ee19272))
* **cull:** keep the end card open until the user presses one of its buttons ([#774](https://github.com/polandy/honeycomb/issues/774)) ([c215b92](https://github.com/polandy/honeycomb/commit/c215b92fdab76f1cf02d60f5017b38b8239e1196))
* **delete:** keep the library figures stable while a background delete runs ([#783](https://github.com/polandy/honeycomb/issues/783)) ([c473708](https://github.com/polandy/honeycomb/commit/c4737085b9b3f62ac6750a937df94ff54992a37a))
* **immich:** refresh the Recent entry's total from the live library count ([#772](https://github.com/polandy/honeycomb/issues/772)) ([bd8ee27](https://github.com/polandy/honeycomb/commit/bd8ee27a61b3e151f873678bdc68cfba25399a53))
* **release:** add the rows fixture of release 0.11.0 so the release PR stays green ([#794](https://github.com/polandy/honeycomb/issues/794)) ([364d4f1](https://github.com/polandy/honeycomb/commit/364d4f10d3068c175688f2791f9476feee056e74))
* **rotation:** a failed write while a second turn is in flight shows the orientation last written ([#803](https://github.com/polandy/honeycomb/issues/803)) ([44253c5](https://github.com/polandy/honeycomb/commit/44253c5b5412fb8e29842e1aead98d364159ffd6))
* **scripts:** containers that mount the checkout must not write root-owned files ([#769](https://github.com/polandy/honeycomb/issues/769)) ([0ab67b9](https://github.com/polandy/honeycomb/commit/0ab67b96f64998384f72aaf17e10c61e529396ab))
* **verify-skill:** verify-honeycomb runs within fanin's verify permissions ([#776](https://github.com/polandy/honeycomb/issues/776)) ([c8145c8](https://github.com/polandy/honeycomb/commit/c8145c830fadc8980325c7ec05b7a8fac4806fad))
* **verify:** assert the Folders album row counts without the CSS separators in the immich-albums journey ([#780](https://github.com/polandy/honeycomb/issues/780)) ([4245ded](https://github.com/polandy/honeycomb/commit/4245ded2e8a9314bdeac4aa3319e770f35242162))
* **verify:** drive the Folders album rows and Mark done in the immich-albums journey ([#777](https://github.com/polandy/honeycomb/issues/777)) ([4384fbb](https://github.com/polandy/honeycomb/commit/4384fbba9376f19019d5e72eaf9771cf9679e20f))
* **verify:** press Nextcloud before reloading in the immich-albums journey ([#778](https://github.com/polandy/honeycomb/issues/778)) ([3e1eb96](https://github.com/polandy/honeycomb/commit/3e1eb96ebe5c519a99e36f10affb16dd1ae39ac8))
* **verify:** store the library root through the list endpoint in the immich-albums journey ([#779](https://github.com/polandy/honeycomb/issues/779)) ([524ee80](https://github.com/polandy/honeycomb/commit/524ee80ac49b14be690d9e99fee1fdb5f4618148))

## [0.10.0](https://github.com/polandy/honeycomb/compare/v0.9.0...v0.10.0) (2026-12-10)


### Features

* **browse:** mark a folder with its subfolders done from the loupe end card and the grid end row ([#763](https://github.com/polandy/honeycomb/issues/763)) ([0ac28da](https://github.com/polandy/honeycomb/commit/0ac28dafeed980b8fa346d9ebfe14dabfab64e90))
* **browse:** offer Previous folder at the end of a folder in the grid and the loupe ([#757](https://github.com/polandy/honeycomb/issues/757)) ([61d4540](https://github.com/polandy/honeycomb/commit/61d45407da95e28d2e8dfdd4b6b65595ca5f9cd4))
* **grid:** explain the file marker's state in a bubble with a legend, on every surface ([#764](https://github.com/polandy/honeycomb/issues/764)) ([40ba6f5](https://github.com/polandy/honeycomb/commit/40ba6f53294769fdf284149880ecb56ca66528dd))
* **grid:** Remove RAWs for the selected photos from the selection bar ([#758](https://github.com/polandy/honeycomb/issues/758)) ([f513f76](https://github.com/polandy/honeycomb/commit/f513f76996f24f3e35b823edfb95006cae4eee19))
* **immich:** album rows in the Folders view and the per-user Done state ([#752](https://github.com/polandy/honeycomb/issues/752)) ([1e2dc50](https://github.com/polandy/honeycomb/commit/1e2dc50640eafe6a54823e1f777039e6f3e387d3))
* **series:** compare two photos side by side, phase 1 ([#765](https://github.com/polandy/honeycomb/issues/765)) ([990d570](https://github.com/polandy/honeycomb/commit/990d570c40e2166394dcfa264cc291863c819669))
* **series:** compare two photos, phase 2: focus peaking, the sharper hint and the face jump ([#766](https://github.com/polandy/honeycomb/issues/766)) ([8713bc9](https://github.com/polandy/honeycomb/commit/8713bc984a6987c824ab6954f1cab7191adf476f))


### Bug Fixes

* **browse:** normalise the Browse position path to a leading slash ([#755](https://github.com/polandy/honeycomb/issues/755)) ([e6ab17c](https://github.com/polandy/honeycomb/commit/e6ab17c1a5c064be2ad084aa96ca084a439342ba))
* **decide:** one press decides, a slow tap on a decision control no longer shows a tooltip instead ([#760](https://github.com/polandy/honeycomb/issues/760)) ([b04f7fe](https://github.com/polandy/honeycomb/commit/b04f7fecc79a2fe8e4fb61ef4bd4f732f5fd1a83))
* **release:** keep the release PR green when its rows fixture landed before the release ([#754](https://github.com/polandy/honeycomb/issues/754)) ([ea55489](https://github.com/polandy/honeycomb/commit/ea55489d41996749287be7442a0c82cb102ca88e))
* **series:** keep Compare 2 photos open when Escape closes its key list ([#767](https://github.com/polandy/honeycomb/issues/767)) ([22b2ae4](https://github.com/polandy/honeycomb/commit/22b2ae4b14eca7aa0bd6b88f7dba432cbbd52583))

## [0.9.0](https://github.com/polandy/honeycomb/compare/v0.8.0...v0.9.0) (2026-12-09)


### Features

* **cull:** mark done on the folder end card and end row ([#733](https://github.com/polandy/honeycomb/issues/733)) ([9a165d1](https://github.com/polandy/honeycomb/commit/9a165d13f8c1b367ad586bcf50ce5e4243d15968))
* **grid:** download the selected photos, several as one ZIP ([#742](https://github.com/polandy/honeycomb/issues/742)) ([1edb493](https://github.com/polandy/honeycomb/commit/1edb493d1bcb97318a8d90f8945edeb2cb7561e2))
* **search:** deciding from search results with the file actions off ([#746](https://github.com/polandy/honeycomb/issues/746)) ([4cfe6d7](https://github.com/polandy/honeycomb/commit/4cfe6d724692a572b7174195affcd9957a489f5c))
* **search:** phone and tablet layout of the search ([#748](https://github.com/polandy/honeycomb/issues/748)) ([0da6586](https://github.com/polandy/honeycomb/commit/0da6586aba31e55bd869b350009d4470f9cef9e6))
* **search:** photo results in the grid, loupe over results, back to results ([#736](https://github.com/polandy/honeycomb/issues/736)) ([02235f6](https://github.com/polandy/honeycomb/commit/02235f61e0ff88c8311e1b3c12d9892d914dde1f))
* **search:** search field, scope segment, folder-name matches and results shell ([#724](https://github.com/polandy/honeycomb/issues/724)) ([5a243f9](https://github.com/polandy/honeycomb/commit/5a243f96a70398ee45b3cac71f825e7a0576abce))
* **search:** search keys and announcements ([#735](https://github.com/polandy/honeycomb/issues/735)) ([d7c7fa5](https://github.com/polandy/honeycomb/commit/d7c7fa5c4f292350118f2109c01377300fc206a9))
* **search:** search run with Stop, Search the rest and Try again, and the strip's states ([#728](https://github.com/polandy/honeycomb/issues/728)) ([56540b8](https://github.com/polandy/honeycomb/commit/56540b8d37478bac7644139bbcd5b385e2212344))
* **trash:** delete queue module for background delete runs ([#743](https://github.com/polandy/honeycomb/issues/743)) ([f908353](https://github.com/polandy/honeycomb/commit/f908353ff6475d50c6cb0bc4889f2d5f0880e885))
* **trash:** job strip and panel for background delete runs ([#749](https://github.com/polandy/honeycomb/issues/749)) ([2b7041d](https://github.com/polandy/honeycomb/commit/2b7041d0aee260911576e21e238b2b00911ae41d))
* **trash:** resume an interrupted background delete run after reload ([#750](https://github.com/polandy/honeycomb/issues/750)) ([6beafd8](https://github.com/polandy/honeycomb/commit/6beafd88074899601522507af1499c4f6fa93673))
* **ui:** hide the app's top bar while the user scrolls down, show it again on scroll up ([#747](https://github.com/polandy/honeycomb/issues/747)) ([aa00bbe](https://github.com/polandy/honeycomb/commit/aa00bbe14dae14ecd0c79cc1092627fb50faa89f)), closes [#311](https://github.com/polandy/honeycomb/issues/311)


### Bug Fixes

* **api:** PUT view-state can clear browse_position ([#737](https://github.com/polandy/honeycomb/issues/737)) ([1f90a0b](https://github.com/polandy/honeycomb/commit/1f90a0b072bc63e5aa09fb330248108dc9ca70b2))
* **browse:** clean folder steps (focus guard and position fileId) ([#729](https://github.com/polandy/honeycomb/issues/729)) ([58245d3](https://github.com/polandy/honeycomb/commit/58245d3bbe86940f7fd21531a1e9f9db487f747c))
* **cull:** the phone cull toolbar fits into two rows ([#731](https://github.com/polandy/honeycomb/issues/731)) ([7aaebcb](https://github.com/polandy/honeycomb/commit/7aaebcb9bb8b3c92058b9dcf0112439160a3f479))
* **grid:** fallback for photos whose preview cannot be generated ([#732](https://github.com/polandy/honeycomb/issues/732)) ([bbf4e0f](https://github.com/polandy/honeycomb/commit/bbf4e0fcf3093e209c4abc1a0988aeeffe170ed9))
* **library:** Mark all done in every open row with subfolders, with every label in reach on a phone ([#738](https://github.com/polandy/honeycomb/issues/738)) ([a756664](https://github.com/polandy/honeycomb/commit/a7566649593e9994f40b0702f3e43b5dbcf4658f))
* **test:** give the move-big Undo test the time its three move requests need ([#734](https://github.com/polandy/honeycomb/issues/734)) ([dba7bba](https://github.com/polandy/honeycomb/commit/dba7bba306406f7c1376410745284b3802c93bee))
* **trash:** the delete report's retry button is named Try again ([#744](https://github.com/polandy/honeycomb/issues/744)) ([96da79a](https://github.com/polandy/honeycomb/commit/96da79aed38a0af5dd275d76cdc666e268b3be2d))
* **trash:** the library-wide rejects listing walks only folders with a rejected file ([#730](https://github.com/polandy/honeycomb/issues/730)) ([3bfc45e](https://github.com/polandy/honeycomb/commit/3bfc45ee5096804bd3a706424335f74d5758dd1d))
* **trash:** thumbnails in the library-wide reject review load ([#726](https://github.com/polandy/honeycomb/issues/726)) ([2dbf88d](https://github.com/polandy/honeycomb/commit/2dbf88d68f30f8e2d0eb78fcc0436dcca32f9b19))

## [0.8.0](https://github.com/polandy/honeycomb/compare/v0.7.0...v0.8.0) (2026-12-08)


### Features

* **browse:** a folder switch writes waiting sidecars and asks only when a write fails ([#722](https://github.com/polandy/honeycomb/issues/722)) ([2375c51](https://github.com/polandy/honeycomb/commit/2375c512651a647e8a1616f571dcc7a5d4730e3e))
* **browse:** address and history for folder and photo; Browse position per user ([#721](https://github.com/polandy/honeycomb/issues/721)) ([31e57d2](https://github.com/polandy/honeycomb/commit/31e57d24d56506bca63b01cde602bf194e4721a6))
* **browse:** Browse navigation entry and folder tree sidebar ([#717](https://github.com/polandy/honeycomb/issues/717)) ([3d6acd5](https://github.com/polandy/honeycomb/commit/3d6acd50ecbedd02f71738c940e7c6ef8dd623b5))
* **browse:** Browse preset and the Browse | Cull switch ([#715](https://github.com/polandy/honeycomb/issues/715)) ([ccb1bc4](https://github.com/polandy/honeycomb/commit/ccb1bc4fc2d5b2ba5376cec9c9278e68b18679e7))
* **browse:** folder stepping with end card and Alt+Up/Down ([#719](https://github.com/polandy/honeycomb/issues/719)) ([3fb411d](https://github.com/polandy/honeycomb/commit/3fb411d6203f76a6d75f2f9291f9f39838ac4d40))
* **browse:** folder tree as drawer on phone and tablet portrait, two-row phone toolbar ([#720](https://github.com/polandy/honeycomb/issues/720)) ([1caa09f](https://github.com/polandy/honeycomb/commit/1caa09fd78efbe8d2b967d9e74ddf487dbb1c552))
* **browse:** large subtrees load section by section with stable counts ([#723](https://github.com/polandy/honeycomb/issues/723)) ([fd80ee1](https://github.com/polandy/honeycomb/commit/fd80ee10f7b5e97db10d1ce3bac360338ed8ea5e))
* **immich:** album list and selection, an album opens as a cull ([#700](https://github.com/polandy/honeycomb/issues/700)) ([14e263a](https://github.com/polandy/honeycomb/commit/14e263aaf61ce9629fd86e461801d9e998ef97de))
* **immich:** carry an album scope through the listing and counts ([#695](https://github.com/polandy/honeycomb/issues/695)) ([39b9be2](https://github.com/polandy/honeycomb/commit/39b9be210e92dab8367a6559472e13cfd2858797))
* **library:** delete rejected photos across folders from the library screen ([#707](https://github.com/polandy/honeycomb/issues/707)) ([8082345](https://github.com/polandy/honeycomb/commit/80823452e460de047681e3b6ab2cc4c01ca73c4e))
* **search:** cursor-paged search endpoint over the file cache ([#716](https://github.com/polandy/honeycomb/issues/716)) ([400c657](https://github.com/polandy/honeycomb/commit/400c6575254d8d55e39cfbebc591c37f58c4c053))
* **ui:** a quiet Mark done button left of Cull in every open folder row ([#705](https://github.com/polandy/honeycomb/issues/705)) ([398c1d9](https://github.com/polandy/honeycomb/commit/398c1d98fc9964a8ccb1216d2723964ccb97fea0))
* **ui:** show RAW, RAW+JPEG and JPEG only at a glance with a two-slot chip ([#706](https://github.com/polandy/honeycomb/issues/706)) ([43da563](https://github.com/polandy/honeycomb/commit/43da56310be6d964eb783b0f83db1038e15db1bf))


### Bug Fixes

* **ci:** the WebKit libraries install from cached .debs without an apt mirror ([#704](https://github.com/polandy/honeycomb/issues/704)) ([9a0eb30](https://github.com/polandy/honeycomb/commit/9a0eb30efda1d994304a0e230e126dd22fbc1176))
* **cull:** a rating pressed before its sidecar read answers still gets its toast ([#713](https://github.com/polandy/honeycomb/issues/713)) ([1b7c52e](https://github.com/polandy/honeycomb/commit/1b7c52e956afdd6ae6b3c107edd3b64976ae72ba))
* **grid:** tiles load quickly after a deep scroll on desktop ([#703](https://github.com/polandy/honeycomb/issues/703)) ([3dae151](https://github.com/polandy/honeycomb/commit/3dae151bdf7efabe3395d535256165501281739c))
* **release:** the publish job waits for the CI gate of the released commit ([#698](https://github.com/polandy/honeycomb/issues/698)) ([1b3091e](https://github.com/polandy/honeycomb/commit/1b3091e67c36beed72be9bea37ba7c58e6e80b6f))
* **series:** Compare series is reachable on phone and tablet ([#708](https://github.com/polandy/honeycomb/issues/708)) ([b363fa8](https://github.com/polandy/honeycomb/commit/b363fa831dbff995465f4a6bdfc0afaf24ca5be8))
* **trash:** concurrent trash requests answer instead of failing on a busy SQLite database ([#718](https://github.com/polandy/honeycomb/issues/718)) ([21d86c9](https://github.com/polandy/honeycomb/commit/21d86c9d2f9782c528e1ee2448373104290f1041))
* **ui:** four small findings of the 0.7.0 release acceptance ([#711](https://github.com/polandy/honeycomb/issues/711)) ([f7b475d](https://github.com/polandy/honeycomb/commit/f7b475d2e2954ce37b45acd574c20e95fcc28e9b))
* **xmp:** a flag write keeps the existing sidecar format ([#702](https://github.com/polandy/honeycomb/issues/702)) ([f6e4c88](https://github.com/polandy/honeycomb/commit/f6e4c88231619e42c42f4a526c4da563709d01d1))

## [0.7.0](https://github.com/polandy/honeycomb/compare/v0.6.0...v0.7.0) (2026-12-07)


### Features

* **cull:** opening a folder set can be stopped and shows its step ([#670](https://github.com/polandy/honeycomb/issues/670)) ([81c3529](https://github.com/polandy/honeycomb/commit/81c3529682ab28e8a1bad95738dd190afe960c51))
* **folders:** hide done folders in the library and keep the breadcrumb as the sticky top row ([#667](https://github.com/polandy/honeycomb/issues/667)) ([f22d5bb](https://github.com/polandy/honeycomb/commit/f22d5bb4b369cf8f2cd062cf41f4be512d237e42))
* **folders:** show folder size and sort the library by name, size and progress with a direction ([#663](https://github.com/polandy/honeycomb/issues/663)) ([68bca17](https://github.com/polandy/honeycomb/commit/68bca17a6714240d3aa40d50501b95eb016ce839))
* **grid:** mark the open folder done from the grid toolbar ([#664](https://github.com/polandy/honeycomb/issues/664)) ([8acf3d5](https://github.com/polandy/honeycomb/commit/8acf3d5695d77359637628e82d58e17b9e1da8f4))
* **images:** serve images on one fixed path so crawl detection does not ban a grid load ([#626](https://github.com/polandy/honeycomb/issues/626)) ([b896829](https://github.com/polandy/honeycomb/commit/b89682920a08e1f6a8004b9ec68f2735ee60dbe8)), closes [#210](https://github.com/polandy/honeycomb/issues/210)
* **immich:** the loupe says whether the photo is written to Immich (IMMICH-004.44) ([#642](https://github.com/polandy/honeycomb/issues/642)) ([def9f24](https://github.com/polandy/honeycomb/commit/def9f247c5dd6b720c61ad4b5ee4c1e8a5499d15))
* **lint:** warn on magic strings compared, switched on or repeated across files ([#689](https://github.com/polandy/honeycomb/issues/689)) ([2fa5283](https://github.com/polandy/honeycomb/commit/2fa5283177fad2ca4b4433987d22bc09286331a8))
* **log:** one audit line per trash, delete, move and sidecar write ([#646](https://github.com/polandy/honeycomb/issues/646)) ([9908112](https://github.com/polandy/honeycomb/commit/99081129464a82269b7da3468f92136d6fc64116))
* **log:** report unexpected browser errors to the server log ([#680](https://github.com/polandy/honeycomb/issues/680)) ([4edc255](https://github.com/polandy/honeycomb/commit/4edc25538300cbfdfb7c5455def49b59054d5441))
* **move:** guide the move dialog in three steps ([#666](https://github.com/polandy/honeycomb/issues/666)) ([eca0d01](https://github.com/polandy/honeycomb/commit/eca0d0151b4e26a5d289df1746e75cee4e79e732))
* **move:** keep the move report across a page reload ([#674](https://github.com/polandy/honeycomb/issues/674)) ([1777523](https://github.com/polandy/honeycomb/commit/17775231b53e8c706119f50dc9ee92286f0cff61))
* **move:** the name template can write the month name, e.g. "01_Januar" or "01_januar" ([#662](https://github.com/polandy/honeycomb/issues/662)) ([7371278](https://github.com/polandy/honeycomb/commit/7371278b7f345fb74a6a57efacc6be0bae1babeb))
* **safety:** admin switch that forbids permanent deletion ([#647](https://github.com/polandy/honeycomb/issues/647)) ([55e0db2](https://github.com/polandy/honeycomb/commit/55e0db2d217cc265dd81fa0c78d1043b2d21584b))
* **smoke:** run the smoke and acceptance suites behind an SSO proxy ([#644](https://github.com/polandy/honeycomb/issues/644)) ([7c660da](https://github.com/polandy/honeycomb/commit/7c660da4784287990ddb1dbce380b75fa33fadab))
* **trash:** show the trash run as a counted progress view with stop and background ([#673](https://github.com/polandy/honeycomb/issues/673)) ([46e0fd4](https://github.com/polandy/honeycomb/commit/46e0fd49560be9c5cc3b66757ae28d5bba3412e9))
* **ux:** background jobs in the app shell; Similarity becomes an in-app view that takes several folders ([#665](https://github.com/polandy/honeycomb/issues/665)) ([e26ba15](https://github.com/polandy/honeycomb/commit/e26ba15a8bfa11d348afd9abbe66b947af372f32))
* **ux:** land the binding feedback concept and its shared building blocks ([#660](https://github.com/polandy/honeycomb/issues/660)) ([8ef9cdc](https://github.com/polandy/honeycomb/commit/8ef9cdc95107c2762b3ee868593e89177a29873b))
* **ux:** move shows progress from the first frame, Stop and background; the grid dims photos ([#671](https://github.com/polandy/honeycomb/issues/671)) ([f33f43c](https://github.com/polandy/honeycomb/commit/f33f43c8216f5993533d68bfd0c6713b230b8ae9))
* **ux:** orphaned sidecars as an in-app view with scan and trash as background jobs ([#672](https://github.com/polandy/honeycomb/issues/672)) ([5794127](https://github.com/polandy/honeycomb/commit/5794127d4052d3f0d2ab90e3eedfac425aa17b0d))


### Bug Fixes

* **api:** answer unknown server errors as JSON with a logged reference ([#668](https://github.com/polandy/honeycomb/issues/668)) ([f0fdd5e](https://github.com/polandy/honeycomb/commit/f0fdd5e826463bdf01c87baf275075b7c2aad177))
* **api:** PUT /flags rejects entries that are not images ([#653](https://github.com/polandy/honeycomb/issues/653)) ([e90ce08](https://github.com/polandy/honeycomb/commit/e90ce08de53733bc471679b7dbbd7a630afbc43d))
* **e2e:** leave the page before the Immich toolbar test deletes its user ([#690](https://github.com/polandy/honeycomb/issues/690)) ([f490392](https://github.com/polandy/honeycomb/commit/f490392824058cb24078d76b9d89c7c3306cc9ac))
* **e2e:** leave the page before the other Immich specs delete their user ([#692](https://github.com/polandy/honeycomb/issues/692)) ([2b5d2f4](https://github.com/polandy/honeycomb/commit/2b5d2f46e9ccd4c33804777c166182f7df9abd40))
* **e2e:** root-cause the recurring red e2e cases; the Immich resume position saves one at a time ([#688](https://github.com/polandy/honeycomb/issues/688)) ([3dd81ba](https://github.com/polandy/honeycomb/commit/3dd81ba0708a573286fdeba7f75ac689b71f11fb))
* **flags:** unflag removes the flag row instead of storing "unflagged" ([#654](https://github.com/polandy/honeycomb/issues/654)) ([fc5a296](https://github.com/polandy/honeycomb/commit/fc5a2967d55b12e7700337f4dea8386fd9e58f9b))
* **folders:** choosing the filter All or Suggested no longer freezes a large library ([#658](https://github.com/polandy/honeycomb/issues/658)) ([66ff867](https://github.com/polandy/honeycomb/commit/66ff8679372f5ba920ad71b943497c95d5681bd5))
* **grid:** visible tiles get their previews first while the similarity comparison runs ([#652](https://github.com/polandy/honeycomb/issues/652)) ([3363a89](https://github.com/polandy/honeycomb/commit/3363a8967db470399fcb30b9b20e3962e047c2ed))
* **immich:** cut off oversized Immich answers while reading and key cached images by asset version ([#685](https://github.com/polandy/honeycomb/issues/685)) ([be0de4a](https://github.com/polandy/honeycomb/commit/be0de4a93d934286bbdc525472511ed6d983d594))
* **immich:** keep the decisions of a removed connection for 30 days ([#645](https://github.com/polandy/honeycomb/issues/645)) ([a2bc27b](https://github.com/polandy/honeycomb/commit/a2bc27b7c216bc65075fb44b5ace0c7ef344991a))
* **immich:** never drop decisions on an empty Immich answer ([#641](https://github.com/polandy/honeycomb/issues/641)) ([5c45836](https://github.com/polandy/honeycomb/commit/5c45836ad9087f5ab41a77d7f4eeff499b7700d5))
* **occ:** honeycomb:cleanup --all and --drop ask before they delete ([#639](https://github.com/polandy/honeycomb/issues/639)) ([5c83a97](https://github.com/polandy/honeycomb/commit/5c83a972ca98232a030eae915b1db7c49503581f))
* **preview:** refuse embedded RAW previews above a pixel limit ([#640](https://github.com/polandy/honeycomb/issues/640)) ([bc481f1](https://github.com/polandy/honeycomb/commit/bc481f164309ad17e130c3ddc8ee6d1fde8721ac))
* **sidecars:** trashing orphaned sidecars fails on the first request and reports every sidecar as skipped ([#656](https://github.com/polandy/honeycomb/issues/656)) ([ebf12e3](https://github.com/polandy/honeycomb/commit/ebf12e3b09ad62ed8d410eafb5a4f98029004f36))
* **similarity:** the orphaned-sidecars action obeys protect-originals ([#659](https://github.com/polandy/honeycomb/issues/659)) ([322f2f6](https://github.com/polandy/honeycomb/commit/322f2f6d4a9218e42f8466ba94dbfff60d37526c))
* **ui:** the page title clears the navigation toggle beside an open navigation ([#677](https://github.com/polandy/honeycomb/issues/677)) ([5b8b13e](https://github.com/polandy/honeycomb/commit/5b8b13eba28d2c7684a8c8490f6ef24f97302d15))


### Performance Improvements

* **cull:** stop copying the decisions map on every decision ([#638](https://github.com/polandy/honeycomb/issues/638)) ([c6bacee](https://github.com/polandy/honeycomb/commit/c6bacee3c2b12655ee0f43c2e6658f64377fb61d))
* **hashes:** compute visual hashes in parallel, publish batched ([#636](https://github.com/polandy/honeycomb/issues/636)) ([a5bd0ed](https://github.com/polandy/honeycomb/commit/a5bd0ed3dbcc1e9b4ae44a6280c1c4b6ab81466f))
* **trash:** send small trash requests three at a time so progress moves at once ([#657](https://github.com/polandy/honeycomb/issues/657)) ([d119fe0](https://github.com/polandy/honeycomb/commit/d119fe05a4d2cb8f6de37f0c5c816c8ed2e4e46d))

## [0.6.0](https://github.com/polandy/honeycomb/compare/v0.5.0...v0.6.0) (2026-12-06)


### Features

* **acceptance:** add a release acceptance suite with a reversible-write guard ([#622](https://github.com/polandy/honeycomb/issues/622)) ([388e6d4](https://github.com/polandy/honeycomb/commit/388e6d4167c56a9bea3f93acb4b34cb04163c53b))
* **app:** show one toast for unexpected errors, not only a log ([#634](https://github.com/polandy/honeycomb/issues/634)) ([ae32a58](https://github.com/polandy/honeycomb/commit/ae32a5859064a863fb9d38b2787500797f08346d))
* **cull:** ask before leaving a cull with pending saves and keep the address on the shown view ([#620](https://github.com/polandy/honeycomb/issues/620)) ([ea23f25](https://github.com/polandy/honeycomb/commit/ea23f2513bf7b614ffc07cc9f5f979a6acc92a9e))
* **cull:** show whether every decision is saved ([#615](https://github.com/polandy/honeycomb/issues/615)) ([f131c4e](https://github.com/polandy/honeycomb/commit/f131c4e59b1b799b9ec671454ea47a0f2d16a364))
* **folders:** failure and counting states must not read like an empty list ([#610](https://github.com/polandy/honeycomb/issues/610)) ([6bb0d86](https://github.com/polandy/honeycomb/commit/6bb0d8603ab911bac0b69c13800711f659aef7e6))
* **layout:** compact select mode, loupe header and cull toolbar on a phone ([#629](https://github.com/polandy/honeycomb/issues/629)) ([30b011b](https://github.com/polandy/honeycomb/commit/30b011b7ada4096795e5310f4617bf1bf95e0550))
* **series:** estimate, cancel and keep culling on the similarity page ([#614](https://github.com/polandy/honeycomb/issues/614)) ([362f34c](https://github.com/polandy/honeycomb/commit/362f34c4f6b4a324d46d87d7a0fedaf43f97c037))
* **ui:** Continue card, JPG only badge only where it tells something, quieter phone More menu ([#613](https://github.com/polandy/honeycomb/issues/613)) ([7ebebc7](https://github.com/polandy/honeycomb/commit/7ebebc7f60279d1d3199b2dd24cc9c8f9597eed4))
* **ui:** folder picker counts photos, lists library roots first and eases the root setup ([#611](https://github.com/polandy/honeycomb/issues/611)) ([f143829](https://github.com/polandy/honeycomb/commit/f143829c4b41400a9b7d0d6ce5d605b4a0291c19))


### Bug Fixes

* **api:** sidecar requests get a timeout, 429 pause, bounded fan-out ([#633](https://github.com/polandy/honeycomb/issues/633)) ([8c280e2](https://github.com/polandy/honeycomb/commit/8c280e23e1be88cc042488d19cc45b67490aa354))
* **cull:** a rating waits for its photo's sidecar read instead of acting on an unread rating ([#623](https://github.com/polandy/honeycomb/issues/623)) ([9a65553](https://github.com/polandy/honeycomb/commit/9a65553b50a908b446c3a4f17de59759417d6988))
* **cull:** a timed-out flag save asks the server before take-back ([#637](https://github.com/polandy/honeycomb/issues/637)) ([589d6f5](https://github.com/polandy/honeycomb/commit/589d6f53f733afa3a08db9fdf5c3182366be0411))
* **cull:** cut a combined folder set at the picture cap and note it ([#631](https://github.com/polandy/honeycomb/issues/631)) ([300d05a](https://github.com/polandy/honeycomb/commit/300d05a64183d0ce9c44f1008bb059ae3ff77120))
* **cull:** flush flag saves with keepalive when the page is hidden ([#616](https://github.com/polandy/honeycomb/issues/616)) ([689f3ee](https://github.com/polandy/honeycomb/commit/689f3ee94bef14546e1a360ea32a8df9e4e61c22))
* **delete:** keep parallel trashes of one name apart when a request has ended ([#607](https://github.com/polandy/honeycomb/issues/607)) ([4f2b5e0](https://github.com/polandy/honeycomb/commit/4f2b5e06d1136099dee2ce9ba1343900390286e9))
* **grid:** fold the duplicate-name warnings of a big cull into one banner ([#630](https://github.com/polandy/honeycomb/issues/630)) ([c944c04](https://github.com/polandy/honeycomb/commit/c944c042df263fc80b5a1111204ac3dd7e62f3fa))
* **grid:** keep the cull toolbar on one row at desktop widths with a filter active ([#632](https://github.com/polandy/honeycomb/issues/632)) ([bc04bb3](https://github.com/polandy/honeycomb/commit/bc04bb3fd0af28e481006eccbd79dd6cd4a23961))
* **images:** warm-up has its own limit and retries a 429 after Retry-After ([#621](https://github.com/polandy/honeycomb/issues/621)) ([c7daa59](https://github.com/polandy/honeycomb/commit/c7daa5969090a697cc5b946c0d9963eb750460ad))
* **listing:** a cut listing never separates the files of one picture ([#606](https://github.com/polandy/honeycomb/issues/606)) ([1b5e74b](https://github.com/polandy/honeycomb/commit/1b5e74b13e67fb70a74a0ea2d46b8de7bc92ccb2))
* **listing:** cut a set of 120,000 files within a small server's memory ([#619](https://github.com/polandy/honeycomb/issues/619)) ([90adcf3](https://github.com/polandy/honeycomb/commit/90adcf327fc023028b647a3b1f6b5e3b432e6f96))
* **move:** keep a replacing move recoverable after a crash ([#602](https://github.com/polandy/honeycomb/issues/602)) ([3c5a160](https://github.com/polandy/honeycomb/commit/3c5a1606712be982c0e279daad3c65f6dc6ac3ad))
* **navigation:** draw the phone drawer opaque over a scrim and move the year hint below Recent ([#605](https://github.com/polandy/honeycomb/issues/605)) ([e12f14f](https://github.com/polandy/honeycomb/commit/e12f14fdd024e010f5a3362d9689b05f0901d341))
* **save:** page-hide flag flush stays inside the keepalive budget ([#618](https://github.com/polandy/honeycomb/issues/618)) ([dbb4548](https://github.com/polandy/honeycomb/commit/dbb45488b2e4e13a7be89e8bbb54e31f4c2ab1b8))
* **sidecar:** cap the total bytes of one sidecar request ([#617](https://github.com/polandy/honeycomb/issues/617)) ([72052a8](https://github.com/polandy/honeycomb/commit/72052a8b3beac391fa7af7a94dec1004180b6e50))
* **sidecar:** verify the saved size, ADR on write guarantees ([#601](https://github.com/polandy/honeycomb/issues/601)) ([335d162](https://github.com/polandy/honeycomb/commit/335d16200d17c1b27edfa42efadcbefd72c19a57))
* **statistics:** format dates in the UI language, not the Nextcloud locale ([#628](https://github.com/polandy/honeycomb/issues/628)) ([0165756](https://github.com/polandy/honeycomb/commit/0165756ab120d3e89b7740db0ecd6f3170c292fe))


### Performance Improvements

* **cull:** index pictures by file id, scale guard at 20k ([#635](https://github.com/polandy/honeycomb/issues/635)) ([8b0c6f0](https://github.com/polandy/honeycomb/commit/8b0c6f0b17b4e90d04765c0829a19b4c5f668908))
* **listing:** build entries from file cache rows, not nodes ([#600](https://github.com/polandy/honeycomb/issues/600)) ([d4be539](https://github.com/polandy/honeycomb/commit/d4be539af6a8f3222e15b57c0cf1d03ab7f611e2))

## [0.5.0](https://github.com/polandy/honeycomb/compare/v0.4.0...v0.5.0) (2026-12-06)


### Features

* **cull:** tell the user when a cull set hits the 20,000-photo cap ([#581](https://github.com/polandy/honeycomb/issues/581)) ([8e0f23c](https://github.com/polandy/honeycomb/commit/8e0f23c09ec435a116b0f274ff4c1e7dd77aac31))
* **grid:** say in the progress and the finished card when the folder set was cut ([#590](https://github.com/polandy/honeycomb/issues/590)) ([633d30e](https://github.com/polandy/honeycomb/commit/633d30e14404cc059435d3e48bfc22722c338796))
* **loupe:** More menu, dark stage, dot-breaking names, compare height and 100 % crop ([#574](https://github.com/polandy/honeycomb/issues/574)) ([88b46c0](https://github.com/polandy/honeycomb/commit/88b46c0102dfa5374f3bf6d50bbd103a74a183db))
* **safety:** hide delete and move while originals are protected ([#598](https://github.com/polandy/honeycomb/issues/598)) ([32e9b96](https://github.com/polandy/honeycomb/commit/32e9b96b60d85ae82424c9e4de749e9f1469979a))
* **safety:** protect-originals switch refuses trash and move ([#589](https://github.com/polandy/honeycomb/issues/589)) ([35112b1](https://github.com/polandy/honeycomb/commit/35112b1654d3c8b4cf43306e945d5ac0d4308d0f))
* **stats:** keep statistics ten years and record the A9 architecture decisions ([#562](https://github.com/polandy/honeycomb/issues/562)) ([1231018](https://github.com/polandy/honeycomb/commit/1231018cbbc4a1f8fde8b213acc65f0ce28b0e92))


### Bug Fixes

* **api:** send XMP cache rows, flags and take-over in bounded requests ([#592](https://github.com/polandy/honeycomb/issues/592)) ([07b9530](https://github.com/polandy/honeycomb/commit/07b953056bb0b1f8181954ea65282ed4f35259b5))
* **cull:** answer too-large for a huge subtree and show a failed listing as an error ([#573](https://github.com/polandy/honeycomb/issues/573)) ([7158afe](https://github.com/polandy/honeycomb/commit/7158afe53ba854c127f612d71beebfa0470da16e))
* **cull:** ask before leaving while decisions are still unsaved ([#591](https://github.com/polandy/honeycomb/issues/591)) ([f71c414](https://github.com/polandy/honeycomb/commit/f71c4140bb8075ac0a7f7c0bfc9bc5489411b33a))
* **cull:** show first-use dialogs one at a time, the digiKam note after the cull guide ([#582](https://github.com/polandy/honeycomb/issues/582)) ([91de7d0](https://github.com/polandy/honeycomb/commit/91de7d0adb1267b7efc144f0c586a8dc071238cf))
* **sidecar:** never overwrite a sidecar changed behind the cache ([#599](https://github.com/polandy/honeycomb/issues/599)) ([062a423](https://github.com/polandy/honeycomb/commit/062a423d521189c838351e865b57fd323e0b0544))
* **sidecar:** refuse sidecar content that is not an XMP packet ([#593](https://github.com/polandy/honeycomb/issues/593)) ([1b9fa9b](https://github.com/polandy/honeycomb/commit/1b9fa9b440ea732d57280297635ebfc23b99b60d))
* **ui:** fit the tablet portrait cull toolbar, fold filters in select mode ([#585](https://github.com/polandy/honeycomb/issues/585)) ([63756f9](https://github.com/polandy/honeycomb/commit/63756f9dd37b336dd5cecc7b8216b3962ae6a67c))
* **xmp:** drop XML-invalid characters, re-read before sending ([#586](https://github.com/polandy/honeycomb/issues/586)) ([d9ec5ca](https://github.com/polandy/honeycomb/commit/d9ec5cae4aec88a1f39ba12a5d5a33d7c3136a39))

## [0.4.0](https://github.com/polandy/honeycomb/compare/v0.3.0...v0.4.0) (2026-12-05)


### Features

* **admin:** add troubleshooting, delete-state occ, weekly Dependabot, pinned ocp ([#563](https://github.com/polandy/honeycomb/issues/563)) ([11feb1c](https://github.com/polandy/honeycomb/commit/11feb1c90fa3e8e085cda134257019efca5b721c))
* **ui:** outlined flag chips with counts and ringed selected tiles (review D1, D4) ([#545](https://github.com/polandy/honeycomb/issues/545)) ([4d5e6a1](https://github.com/polandy/honeycomb/commit/4d5e6a10f11527b76459c85827ee4beb96b426c8))
* **xmp:** take over a changed sidecar's flag with the setting off, state matrix and listener evaluation (A5) ([#549](https://github.com/polandy/honeycomb/issues/549)) ([2036803](https://github.com/polandy/honeycomb/commit/2036803f180b66893183caa254b7c22859331a97))


### Bug Fixes

* **folders:** treat a zero capture date as unknown and tolerate a bad stored shot day in the overview ([#558](https://github.com/polandy/honeycomb/issues/558)) ([409506b](https://github.com/polandy/honeycomb/commit/409506ba55ffb54c046f4b76ce4f652d6fc8ad60))
* **l10n:** show numbers with a thousands separator unescaped in every locale ([#555](https://github.com/polandy/honeycomb/issues/555)) ([b53265e](https://github.com/polandy/honeycomb/commit/b53265e32688d823e9c09e59063dfecfa5d9921b))
* **listing:** cut an oversized folder set by capture time, not storage order ([#560](https://github.com/polandy/honeycomb/issues/560)) ([16914fa](https://github.com/polandy/honeycomb/commit/16914fa1c7070371b4cd17755a4c795d3b62d0e9))
* **trash:** keep a name for the next second too, since Nextcloud may read its clock after the boundary ([#557](https://github.com/polandy/honeycomb/issues/557)) ([0eab46e](https://github.com/polandy/honeycomb/commit/0eab46eebc442edbb7f90e538c89c9c1e13c313d))
* **ui:** folder picker says why Choose is disabled, shows counting and a retry and aborts a replaced count ([#556](https://github.com/polandy/honeycomb/issues/556)) ([d5aff53](https://github.com/polandy/honeycomb/commit/d5aff53726858355225d1a489802d9e77a3e5f73))
* **ui:** review 2026-12-02 U4, U5, U6, U8 cull finished, rejects, job code, flags ([#553](https://github.com/polandy/honeycomb/issues/553)) ([d0e5545](https://github.com/polandy/honeycomb/commit/d0e55454008c1ad2d86afa5d12f8225f44debd30))
* **ui:** UI polish for buttons, reject tiles, scan pickers, counters and wording ([#552](https://github.com/polandy/honeycomb/issues/552)) ([e3075a8](https://github.com/polandy/honeycomb/commit/e3075a8313009bab844942be824f3fea40bcb467))

## [0.3.0](https://github.com/polandy/honeycomb/compare/v0.2.0...v0.3.0) (2026-12-04)


### Features

* **delete:** tell done, failed and not-sent files apart, guard the run, retry a failed flag save ([#537](https://github.com/polandy/honeycomb/issues/537)) ([c10b8fd](https://github.com/polandy/honeycomb/commit/c10b8fd250be51f8bd113fe857c474871181151f))
* **folders:** scan the library as a background job and save sidecars with keepalive on page hide (A2, F4) ([#541](https://github.com/polandy/honeycomb/issues/541)) ([9217ba7](https://github.com/polandy/honeycomb/commit/9217ba73248e0b7f7fe76dab400cf8c79bf74b8f))
* **resume:** a Resume button in the toolbar replaces the never-closing toast (review U1) ([#528](https://github.com/polandy/honeycomb/issues/528)) ([d059ecf](https://github.com/polandy/honeycomb/commit/d059ecf43cf15c5d90b47d8ba990df4d3d56609c))
* **ui:** one-row grid toolbar and bottom-sheet loupe info on a tablet in portrait (D6) ([#536](https://github.com/polandy/honeycomb/issues/536)) ([b438896](https://github.com/polandy/honeycomb/commit/b438896166704d2215276e4a70a6c8f76abe0215))
* **xmp:** digiKam setup note, stale-sidecar warning and rating -1 list in the delete dialog ([#522](https://github.com/polandy/honeycomb/issues/522)) ([766735a](https://github.com/polandy/honeycomb/commit/766735a148f7ffc48ee9d91f2913aa6a80a9ea80))


### Bug Fixes

* **e2e:** the occ helper names its exit code, stdout and stderr when it fails ([#547](https://github.com/polandy/honeycomb/issues/547)) ([8e3cc09](https://github.com/polandy/honeycomb/commit/8e3cc0922fbe7de5f4d5cf255811703a32c8ca01))
* **immich:** answer busy and rejected, store each write success, cache counts and rate limit reads ([#540](https://github.com/polandy/honeycomb/issues/540)) ([22d353b](https://github.com/polandy/honeycomb/commit/22d353b4dc2382456f9dd367b6b6cdda1b864840))
* **immich:** counts leave trashed and archived assets out of the flag groups and never go below 0 (review I1) ([#534](https://github.com/polandy/honeycomb/issues/534)) ([d4c67ff](https://github.com/polandy/honeycomb/commit/d4c67ff180a1b58edf150151515cb50454e0cea7))
* **immich:** sweep a changed connection and deleted assets, proxy only small raster previews ([#548](https://github.com/polandy/honeycomb/issues/548)) ([b251641](https://github.com/polandy/honeycomb/commit/b251641dc851a1a22e53603e626e078a8d4ac46f))
* **keys:** hotkeys stay quiet behind any open modal dialog, such as the toast Details (review F2) ([#535](https://github.com/polandy/honeycomb/issues/535)) ([159afab](https://github.com/polandy/honeycomb/commit/159afabba5955dd1f8c0103e3796cc3408b7651f))
* **preview:** read a RAW as a capped stream, no preview over 512 MiB (review B4) ([#530](https://github.com/polandy/honeycomb/issues/530)) ([257992c](https://github.com/polandy/honeycomb/commit/257992c8607530bdf43fead99d0cb3e5c2d9343e))
* **progress:** one decided number for toolbar and folders, and a note for folders without photos ([#529](https://github.com/polandy/honeycomb/issues/529)) ([a94bf18](https://github.com/polandy/honeycomb/commit/a94bf18262370495d6fd8003a197ce1cbb779d5f))
* **review-2026-12-02:** one overview query, JSON storage errors, locked trash names (B7) ([#543](https://github.com/polandy/honeycomb/issues/543)) ([903fb77](https://github.com/polandy/honeycomb/commit/903fb770d3d1711999ba8364773fec09ccfa0dc7))
* **review-2026-12-02:** safe replace-on-move, rate-limited warm-up and trusted hash and sharpness values (B3, B5, B6) ([#531](https://github.com/polandy/honeycomb/issues/531)) ([270a2fd](https://github.com/polandy/honeycomb/commit/270a2fd4aa684485d86f225e884932a3d157dcbe))
* **review-2026-12-02:** smaller frontend findings, headers, hotkeys, resume, undo, hash run (F6) ([#546](https://github.com/polandy/honeycomb/issues/546)) ([c874e63](https://github.com/polandy/honeycomb/commit/c874e63c693155f4a415fc5ca3fbec219818b391))
* **xmp:** tolerant two-value read, depth limit, kept xpacket wrapper, Urgency label, folder sidecar naming ([#542](https://github.com/polandy/honeycomb/issues/542)) ([feab6fb](https://github.com/polandy/honeycomb/commit/feab6fb8bbcea588b76628c85365605f3d1decdc))

## [0.2.0](https://github.com/polandy/honeycomb/compare/v0.1.0...v0.2.0) (2026-12-03)


### Features

* **adr:** one user rule for shared and per-user rows ([#375](https://github.com/polandy/honeycomb/issues/375)) ([293165e](https://github.com/polandy/honeycomb/commit/293165e4e4591786a5c4e15c3cfec00ef473709a))
* **api:** name the reason of a malformed request in the 400 body ([#392](https://github.com/polandy/honeycomb/issues/392)) ([edc5ec7](https://github.com/polandy/honeycomb/commit/edc5ec79334ed5f1ab757d9f199e5ca619e61891))
* **api:** one {error: code} body and one cursor convention ([#376](https://github.com/polandy/honeycomb/issues/376)) ([9195f13](https://github.com/polandy/honeycomb/commit/9195f13e734b650e5a65ebfd6c859c2b2b2d0df3))
* **api:** XMP cache, clear cache, versions and permissions per folder ([#219](https://github.com/polandy/honeycomb/issues/219)) ([4a24ee6](https://github.com/polandy/honeycomb/commit/4a24ee6e26c8e7a1cc4f0d2be9e69d9a00a3e6ce))
* **app:** a browser reload keeps folder and picture, Reload folder on stale-state messages (E6/U6) ([#329](https://github.com/polandy/honeycomb/issues/329)) ([a954f69](https://github.com/polandy/honeycomb/commit/a954f69c53b9e0a1060747d5b7011d58693f0c34))
* **app:** modal gesture guide and tag entry, safe areas, 44 px series tab, stricter a11y gate ([#397](https://github.com/polandy/honeycomb/issues/397)) ([27c6e42](https://github.com/polandy/honeycomb/commit/27c6e42aa230464f0de674f7e6083b0aec22e763))
* **app:** one page title row that clears the navigation toggle ([#411](https://github.com/polandy/honeycomb/issues/411)) ([c8d3e8a](https://github.com/polandy/honeycomb/commit/c8d3e8a9ad0cae006959c758bf3c19e932b12254))
* **app:** say what honeycomb does to the files at the first run and at the first reject ([#385](https://github.com/polandy/honeycomb/issues/385)) ([d3ed476](https://github.com/polandy/honeycomb/commit/d3ed4761123357dbb6039c4a8d05374485813b9e))
* **app:** the navigation on every page from one app layout, collapsible and kept per user ([#420](https://github.com/polandy/honeycomb/issues/420)) ([7f86af0](https://github.com/polandy/honeycomb/commit/7f86af059deed97a802f9b4a1881f521bece3b5d))
* **app:** time out listing, move and trash requests (E23/U7) ([#338](https://github.com/polandy/honeycomb/issues/338)) ([04799e5](https://github.com/polandy/honeycomb/commit/04799e512d213416b0ba42f8f829f14b7e410219))
* **app:** version the reload address, ignore an unknown one ([#187](https://github.com/polandy/honeycomb/issues/187) H7) ([#342](https://github.com/polandy/honeycomb/issues/342)) ([b6178d8](https://github.com/polandy/honeycomb/commit/b6178d85fafb07a8411c8f8362b7c877859315e6))
* **cleanup:** drop the app's data on request and reinstall before 0.2.0 (ADR 0053) ([#382](https://github.com/polandy/honeycomb/issues/382)) ([4fd9643](https://github.com/polandy/honeycomb/commit/4fd9643bbc5e21abb654d19a4912b28e5016cfd5))
* **cleanup:** occ honeycomb:cleanup --all and --dry-run empty all honeycomb data (E16/B17) ([#321](https://github.com/polandy/honeycomb/issues/321)) ([03d9ce2](https://github.com/polandy/honeycomb/commit/03d9ce2a431a55391bb7bd727036e30dab6fa5b8))
* **cull:** flags from the listing, take-over, take-back and clear ([#283](https://github.com/polandy/honeycomb/issues/283)) ([93c59e5](https://github.com/polandy/honeycomb/commit/93c59e5ba8c041528d295b4116f9c139f3c12687))
* **cull:** read decisions through the XMP cache ([#263](https://github.com/polandy/honeycomb/issues/263)) ([f045c39](https://github.com/polandy/honeycomb/commit/f045c3948fd4144c5f1e74b0454c0255b82fddbf))
* **db:** extend the 0.2.0 baseline with updated_by, hash method, wider asset ids and indexes ([#381](https://github.com/polandy/honeycomb/issues/381)) ([dc503db](https://github.com/polandy/honeycomb/commit/dc503dbee479f536df0e6e07da943af1834e2d0d))
* **db:** flags per picture in honeycomb_flags (M8 PR 5) ([#282](https://github.com/polandy/honeycomb/issues/282)) ([3f45379](https://github.com/polandy/honeycomb/commit/3f45379e26f674de7e284339d8990ade42639cb0))
* **db:** one baseline migration creates today's schema (A1) ([#379](https://github.com/polandy/honeycomb/issues/379)) ([b20fa4d](https://github.com/polandy/honeycomb/commit/b20fa4d063e64817da61dfd7f1a69aa8c0500258))
* **db:** one decision table for files and Immich assets (A7 part 1) ([#377](https://github.com/polandy/honeycomb/issues/377)) ([8ee7a49](https://github.com/polandy/honeycomb/commit/8ee7a490d2336436805f7b16fdcfcb57ff1cfaa3))
* **delete:** ask before deleting photos the fresh check could not read ([#274](https://github.com/polandy/honeycomb/issues/274)) ([2a359d7](https://github.com/polandy/honeycomb/commit/2a359d70b6aa11628c440b8088e39dcbab43472e))
* **delete:** delete for good what the trash bin would not keep, after a warning ([#254](https://github.com/polandy/honeycomb/issues/254)) ([257b50c](https://github.com/polandy/honeycomb/commit/257b50cdf697e0e65c1cfe85e1dbdf70325f2588))
* **delete:** guardrails for deleting for good: no key confirms, matching reasons, audit log ([#273](https://github.com/polandy/honeycomb/issues/273)) ([de53814](https://github.com/polandy/honeycomb/commit/de53814d39476ca24b7106cdfc6ada58de7727e5))
* **delete:** review the rejects from the More menu at every width ([#233](https://github.com/polandy/honeycomb/issues/233)) ([cdd63da](https://github.com/polandy/honeycomb/commit/cdd63da37d5aff63635e9d439fac23ab7f6c1f1f))
* **flags:** run the flag buttons Pick, Unflag, Reject everywhere ([#154](https://github.com/polandy/honeycomb/issues/154)) ([450149a](https://github.com/polandy/honeycomb/commit/450149a9d249bca1c45d0a2987a7f7513d7adebf))
* **flags:** write flags to the XMP sidecars by default and take over digiKam's changes ([#384](https://github.com/polandy/honeycomb/issues/384)) ([ffe5aab](https://github.com/polandy/honeycomb/commit/ffe5aabf573f4138e0435e213c4e29457226713c))
* **folders:** a pure folder hierarchy module with sums, derived state and breadcrumb (ADR 0060, PR 2) ([#404](https://github.com/polandy/honeycomb/issues/404)) ([325efe2](https://github.com/polandy/honeycomb/commit/325efe2c8722e70afb1dbc7b0a3487f07b8970c7))
* **folders:** a RAW-only folder's cover shows its RAW's embedded JPEG (FOLDERS-005.18, .24) ([#476](https://github.com/polandy/honeycomb/issues/476)) ([ed1da1d](https://github.com/polandy/honeycomb/commit/ed1da1d474a38a3585d93aea5c6b3b0459d3b09e))
* **folders:** library progress on the statistics page and library roots in Settings ([#372](https://github.com/polandy/honeycomb/issues/372)) ([b63a51f](https://github.com/polandy/honeycomb/commit/b63a51fae0f418afd75e210c1f93d0c4a8e1d370))
* **folders:** list and scan only the library roots, check a candidate root apart ([#421](https://github.com/polandy/honeycomb/issues/421)) ([bc69f74](https://github.com/polandy/honeycomb/commit/bc69f7483ba1af79ed625462f5b8aa360ccbb25b))
* **folders:** mark a folder done and reopen it, count folders_done ([#361](https://github.com/polandy/honeycomb/issues/361)) ([cea5c5c](https://github.com/polandy/honeycomb/commit/cea5c5cb8d1c898e0ecf7788d337102ca1312844))
* **folders:** Mark all done and Reopen all in one batch call (ADR 0060, PR 4) ([#409](https://github.com/polandy/honeycomb/issues/409)) ([fa632f7](https://github.com/polandy/honeycomb/commit/fa632f7d2970d53a0e45f1cebf172699fa65b627))
* **folders:** mark done, reopen, Cull new and the undo toast ([#368](https://github.com/polandy/honeycomb/issues/368)) ([7e48c88](https://github.com/polandy/honeycomb/commit/7e48c880c79336e4211ade6557beb7408a7de23f))
* **folders:** Move folder… on the Folders screen opens the folder's grid and its Move all (MOVE-005.12) ([#475](https://github.com/polandy/honeycomb/issues/475)) ([aec4b35](https://github.com/polandy/honeycomb/commit/aec4b357bd57d1db785a770abbcfedf41593dc4e))
* **folders:** open on the Folders list, with the library setup on the first run ([#364](https://github.com/polandy/honeycomb/issues/364)) ([472d06b](https://github.com/polandy/honeycomb/commit/472d06bc53437f43996868d63b09c76ffe45a06f))
* **folders:** previews of a subtree row, the large-subtree line and Cull new with subfolders (ADR 0060, PR 5) ([#410](https://github.com/polandy/honeycomb/issues/410)) ([b1b5e30](https://github.com/polandy/honeycomb/commit/b1b5e3096ce322d023a8f3b57081abc22bac0def))
* **folders:** score, list, progress and library roots as pure logic (M12 PR 4) ([#359](https://github.com/polandy/honeycomb/issues/359)) ([ef69cb5](https://github.com/polandy/honeycomb/commit/ef69cb5cb4767f0bcc533fd5116abe0dd13f89de))
* **folders:** show preview thumbnails on the Folders rows ([#405](https://github.com/polandy/honeycomb/issues/405)) ([23899a9](https://github.com/polandy/honeycomb/commit/23899a98793251dd2d6f766805cbd545564d1c43))
* **folders:** summarise the library folders and list them with live decisions ([#358](https://github.com/polandy/honeycomb/issues/358)) ([5c1e0d8](https://github.com/polandy/honeycomb/commit/5c1e0d86056daaedee6ffc41555e4381f3235003))
* **folders:** the drill-down with breadcrumb, level card and Include subfolders (ADR 0060, PR 3) ([#408](https://github.com/polandy/honeycomb/issues/408)) ([e6e69d4](https://github.com/polandy/honeycomb/commit/e6e69d43fd8619cdd3b98d11173f3a4df3a3ab09))
* **grid:** a failed preview shows a broken tile and loads again on a tap (E8/U4) ([#332](https://github.com/polandy/honeycomb/issues/332)) ([bfcbd4d](https://github.com/polandy/honeycomb/commit/bfcbd4d6ac2785d5580d0d9d3bf705e1769fff4f))
* **grid:** bracket every series run, badge its first tile and jump between series ([#249](https://github.com/polandy/honeycomb/issues/249)) ([6ae6efe](https://github.com/polandy/honeycomb/commit/6ae6efe01f175e2d622a082de355c61906a51816))
* **grid:** give the empty states a way out ([#380](https://github.com/polandy/honeycomb/issues/380)) ([b071eef](https://github.com/polandy/honeycomb/commit/b071eef34f6bc7b36ea60b3e80625d0d36ea1506))
* **grid:** open the folders home from the toolbar's house icon (FOLDERS-007.15) ([#489](https://github.com/polandy/honeycomb/issues/489)) ([f58a589](https://github.com/polandy/honeycomb/commit/f58a589a42bca1b9950b1ea65aaf716b1a343d9c))
* **grid:** open the tile info by an ⓘ button on touch ([#259](https://github.com/polandy/honeycomb/issues/259)) ([4c88c01](https://github.com/polandy/honeycomb/commit/4c88c01df91a68fc8c677cabc133eebf7c32c20b))
* **grid:** put flags, Move and Delete first when the action bar wraps (UX L6) ([#144](https://github.com/polandy/honeycomb/issues/144)) ([2858046](https://github.com/polandy/honeycomb/commit/28580461f8714c1e4390f2f865fad36539ed9208))
* **grid:** show file names above the tiles and the tile info on a mouse rest ([#246](https://github.com/polandy/honeycomb/issues/246)) ([0610792](https://github.com/polandy/honeycomb/commit/0610792c679866267fa5dc012d7b60b9a44eea8c))
* **immich:** asset to picture, filters, paging and local counts (M10 PR 8) ([#319](https://github.com/polandy/honeycomb/issues/319)) ([8ec2e77](https://github.com/polandy/honeycomb/commit/8ec2e77d0a6f33f80ecce2c05d43fdd7afdfb489))
* **immich:** connections, status, listing and preview proxy (M10 PR 6) ([#313](https://github.com/polandy/honeycomb/issues/313)) ([2f97f77](https://github.com/polandy/honeycomb/commit/2f97f770a0c32dfa8abaf7713e9d9f2c035b78a3))
* **immich:** count what Write to Immich writes in the statistics ([#490](https://github.com/polandy/honeycomb/issues/490)) ([31707f0](https://github.com/polandy/honeycomb/commit/31707f0fa0da1556718ff1503819ed9f4307ec24))
* **immich:** decision table, decided paging, counts and the connection sweep (M10 PR 7) ([#317](https://github.com/polandy/honeycomb/issues/317)) ([049646d](https://github.com/polandy/honeycomb/commit/049646ddb503ec23c984b4d5e3cc843c22b83b2c))
* **immich:** disable the trash choice of Write to Immich for a key without asset.delete (IMMICH-004.12) ([#484](https://github.com/polandy/honeycomb/issues/484)) ([bf69e77](https://github.com/polandy/honeycomb/commit/bf69e77834ebbf825470bc7a363668dce81c8169))
* **immich:** filter the uploads by time, device and kind and keep the filters per connection ([#391](https://github.com/polandy/honeycomb/issues/391)) ([061f1fc](https://github.com/polandy/honeycomb/commit/061f1fc4d2ac50fa1bc7b0327e8ec4747b5e0aad))
* **immich:** grid and loupe with Immich data, paged from the server (M10 PR 10b) ([#330](https://github.com/polandy/honeycomb/issues/330)) ([52d2d78](https://github.com/polandy/honeycomb/commit/52d2d78d614027f97bcb029624fe74ddbf95cac1))
* **immich:** grid keys, selection and decisions on a selection in the Immich grid (M10 PR 10c) ([#427](https://github.com/polandy/honeycomb/issues/427)) ([573746a](https://github.com/polandy/honeycomb/commit/573746a719f94d844e9ce83bedd38ecb8dc68c23))
* **immich:** Keep Immich's saves Immich's rating in honeycomb (ADR 0041, PR 13 Phase 2) ([#482](https://github.com/polandy/honeycomb/issues/482)) ([d0c2f66](https://github.com/polandy/honeycomb/commit/d0c2f6684d7efc737ac4d9ee10cd7c46120bd6c9))
* **immich:** keep the Immich decisions in honeycomb_decisions (A7 part 2) ([#378](https://github.com/polandy/honeycomb/issues/378)) ([1c64917](https://github.com/polandy/honeycomb/commit/1c649179a6a10b673cc5c778ee480d13ab82d623))
* **immich:** mark pending tiles from the written state and name why each asset failed (IMMICH-004.31, .32) ([#485](https://github.com/polandy/honeycomb/issues/485)) ([3a9e77a](https://github.com/polandy/honeycomb/commit/3a9e77a7f2bcc6765e47fbafceb81339cb2f4ca2))
* **immich:** offer I only use Immich in the folder picker ([#363](https://github.com/polandy/honeycomb/issues/363)) ([62a1d5e](https://github.com/polandy/honeycomb/commit/62a1d5e6153d93fab505be9942446faacb7eb04f))
* **immich:** resume a connection at its position and list it under Recent ([#423](https://github.com/polandy/honeycomb/issues/423)) ([c671f98](https://github.com/polandy/honeycomb/commit/c671f9861d68713439606d6c391be7ab6960c2ea))
* **immich:** say what to do per state and add the admin page on the connections ([#388](https://github.com/polandy/honeycomb/issues/388)) ([e2230a5](https://github.com/polandy/honeycomb/commit/e2230a5b6d9a138c1bdbf0d6d4b415d9833e7675))
* **immich:** source and connection switcher with the read-only connection dialog (M10 PR 10a) ([#328](https://github.com/polandy/honeycomb/issues/328)) ([3fe99e2](https://github.com/polandy/honeycomb/commit/3fe99e264ecd93fd7d462dc8d57e5b5d510237e7))
* **immich:** take a trash write back with the toast's Undo, restoring and unflagging (IMMICH-004.33, .34) ([#487](https://github.com/polandy/honeycomb/issues/487)) ([2b62651](https://github.com/polandy/honeycomb/commit/2b626510775f302a3e9df67a4d4851dd287ee082))
* **immich:** the browser checks and writes the write plan in blocks of 100 (ADR 0041, PR 13 step 5) ([#457](https://github.com/polandy/honeycomb/issues/457)) ([bee539c](https://github.com/polandy/honeycomb/commit/bee539c2ce76d2c5affdcfb66059b3e3a6f7b124))
* **immich:** the pending count on Write to Immich (ADR 0041, PR 13 step 7) ([#462](https://github.com/polandy/honeycomb/issues/462)) ([346761c](https://github.com/polandy/honeycomb/commit/346761c49c80f28b551f0ad4adfc78e8fa66166a))
* **immich:** the rating filter on the Immich filter bar ([#425](https://github.com/polandy/honeycomb/issues/425)) ([7f6bc4c](https://github.com/polandy/honeycomb/commit/7f6bc4cf296b5b7c859d81aa1efb1254e98454bf))
* **immich:** the thumbnail strips of a small write in the Write to Immich dialog (ADR 0041, PR 13 step 8) ([#468](https://github.com/polandy/honeycomb/issues/468)) ([b6f1ff4](https://github.com/polandy/honeycomb/commit/b6f1ff4fff233ad7f76f23d33b7ca3b540120fec))
* **immich:** the write candidates come from honeycomb's tables in pages of 500 (ADR 0041, PR 13 step 4) ([#455](https://github.com/polandy/honeycomb/issues/455)) ([bfda999](https://github.com/polandy/honeycomb/commit/bfda999539b61225e2a24a19d44fda8bfda3b77f))
* **immich:** the write check reloads the assets from Immich (ADR 0041, PR 13 step 2) ([#451](https://github.com/polandy/honeycomb/issues/451)) ([7aaca85](https://github.com/polandy/honeycomb/commit/7aaca857f72f3d4ffee305afe18ec0414af3f4f0))
* **immich:** the write plan of Write to Immich in pure TypeScript (ADR 0041, PR 13 step 1) ([#437](https://github.com/polandy/honeycomb/issues/437)) ([47bf3fb](https://github.com/polandy/honeycomb/commit/47bf3fbd6a0c6671a022317b6437438ea129d24d))
* **immich:** the write sends the planned changes to Immich and stores what it wrote (ADR 0041, PR 13 step 3) ([#454](https://github.com/polandy/honeycomb/issues/454)) ([cd44bb0](https://github.com/polandy/honeycomb/commit/cd44bb09fcc9f71317995bb82b94ba9f5692804d))
* **immich:** the Write to Immich dialog checks, plans and writes the changes (ADR 0041, PR 13 step 6) ([#459](https://github.com/polandy/honeycomb/issues/459)) ([4601b88](https://github.com/polandy/honeycomb/commit/4601b883873db3dc1bbd1dcf85239975ed4207fb))
* **immich:** tile pills and the failed page naming the connection's state (M10 PR 10c) ([#429](https://github.com/polandy/honeycomb/issues/429)) ([24ae787](https://github.com/polandy/honeycomb/commit/24ae787b2a8c69d009d606e8400c5882595a06cd))
* **immich:** undo and redo the Immich decisions with Ctrl+Z ([#187](https://github.com/polandy/honeycomb/issues/187) M4) ([#348](https://github.com/polandy/honeycomb/issues/348)) ([40adc17](https://github.com/polandy/honeycomb/commit/40adc17f72f5716358d3ed0ba4c2f5353acd42bc))
* **jobs:** occ honeycomb:jobs shows status, last run and last error of each background job (E22/B30) ([#326](https://github.com/polandy/honeycomb/issues/326)) ([fe68e39](https://github.com/polandy/honeycomb/commit/fe68e39c900a80c14eebed748e47c2690f1c8f66))
* **keys:** lay out the shortcut sheet as one table with a shared key column (UX L1) ([#138](https://github.com/polandy/honeycomb/issues/138)) ([d825421](https://github.com/polandy/honeycomb/commit/d82542176a09c6927f01f9e2d6c35299bceade0e))
* **keys:** Shift+P picks this and rejects the rest of its series ([#417](https://github.com/polandy/honeycomb/issues/417)) ([75e8e95](https://github.com/polandy/honeycomb/commit/75e8e9568abdc123549775cb9a88c09358e64c93))
* **listing:** backfill the RAW header key of existing RAW files from the listing and the scan ([#450](https://github.com/polandy/honeycomb/issues/450)) ([c2deec8](https://github.com/polandy/honeycomb/commit/c2deec86b2fb933afa9517b757e4f34fdf8a9a1f))
* **listing:** badge the folders above a ticked one in the folder tree ([#240](https://github.com/polandy/honeycomb/issues/240)) ([46160ff](https://github.com/polandy/honeycomb/commit/46160ff5e5701b95ba60b3b68ee296a37d5784d4))
* **listing:** count the photo files below a collapsed folder in the folder tree ([#244](https://github.com/polandy/honeycomb/issues/244)) ([ecc1072](https://github.com/polandy/honeycomb/commit/ecc107256a0bfbd35f33ca72f26a6349ef203842))
* **listing:** exclude a folder below a ticked one with Include subfolders ([#245](https://github.com/polandy/honeycomb/issues/245)) ([a781f15](https://github.com/polandy/honeycomb/commit/a781f15b8e94ac6961f75b15a9acebe17c0698e2))
* **listing:** mark a folder count that may be incomplete with a tilde ([#258](https://github.com/polandy/honeycomb/issues/258)) ([ff56be6](https://github.com/polandy/honeycomb/commit/ff56be6bb307c7842e0313c58d13dc6820fe047e))
* **listing:** mark the folders included by Include subfolders in the folder tree ([#242](https://github.com/polandy/honeycomb/issues/242)) ([fe45f01](https://github.com/polandy/honeycomb/commit/fe45f015b40c1248f6d7813944b74412a1f1d2fb))
* **listing:** read the capture time and camera of RAW headers into honeycomb-raw_exif (ADR 0061, PR 2) ([#433](https://github.com/polandy/honeycomb/issues/433)) ([4df0eb7](https://github.com/polandy/honeycomb/commit/4df0eb705bcd5ecce8389884ff1eefdac4e7b038))
* **listing:** show at most three recent folder sets under the folder tree ([#182](https://github.com/polandy/honeycomb/issues/182)) ([0168e01](https://github.com/polandy/honeycomb/commit/0168e01b775d91c389d6bf7a246ab2c38341cf7e))
* **listing:** show the photo files of each folder in the folder tree ([#243](https://github.com/polandy/honeycomb/issues/243)) ([4a9cac5](https://github.com/polandy/honeycomb/commit/4a9cac546049b4955a20ae4793c93cd8ee7f5588))
* **listing:** take the RAW header's capture time and camera for a file without Photos' values (ADR 0061, PR 3) ([#435](https://github.com/polandy/honeycomb/issues/435)) ([9260ef7](https://github.com/polandy/honeycomb/commit/9260ef7e078cc967343d4427d21c148256b955bc))
* **listing:** the folder picker as an expandable tree ([#234](https://github.com/polandy/honeycomb/issues/234)) ([c6ef60f](https://github.com/polandy/honeycomb/commit/c6ef60f100fcceac280f15e40eb4a279ac063225))
* **loupe:** a white ring with a dark edge marks the shown photo in the filmstrip ([#151](https://github.com/polandy/honeycomb/issues/151)) ([a689c6d](https://github.com/polandy/honeycomb/commit/a689c6d05fb55b1735c1050f4d3a64769e1a5722))
* **loupe:** first-series hint under the series chip ([#161](https://github.com/polandy/honeycomb/issues/161)) ([2d438de](https://github.com/polandy/honeycomb/commit/2d438de1fcf290dbf0e5a122987151424d0781af))
* **loupe:** frame each series run in the filmstrip ([#157](https://github.com/polandy/honeycomb/issues/157)) ([3c6573c](https://github.com/polandy/honeycomb/commit/3c6573c2a604a0bce30741759e7d3fa03b7f9cd5))
* **loupe:** give Unflag at the right edge its word, like Pick and Reject (UX L5) ([#143](https://github.com/polandy/honeycomb/issues/143)) ([9197b74](https://github.com/polandy/honeycomb/commit/9197b74343fee94b4473b3db90467894e3139b30))
* **loupe:** keep the picture's name visible in the title row on a phone (LOUPE-001.29) ([#479](https://github.com/polandy/honeycomb/issues/479)) ([6cc6933](https://github.com/polandy/honeycomb/commit/6cc6933d2461034a9b193b67775b218032e73d41))
* **loupe:** note the embedded preview of a RAW-only picture at 100 % (E17/B18) ([#327](https://github.com/polandy/honeycomb/issues/327)) ([9b03d5f](https://github.com/polandy/honeycomb/commit/9b03d5fdb3d3835476fd6584101e124117599103))
* **loupe:** Pick this, reject the rest and Shift+K in the loupe ([#159](https://github.com/polandy/honeycomb/issues/159)) ([f282139](https://github.com/polandy/honeycomb/commit/f282139aee3c33f544e8ebeee6483c4235af86df))
* **loupe:** show the Not saved yet ring in the loupe's title row ([#255](https://github.com/polandy/honeycomb/issues/255)) ([0fe803b](https://github.com/polandy/honeycomb/commit/0fe803b3597dd9c2d7fccd5be5ea8bed3c77c099))
* **loupe:** start the filmstrip at its left edge until the shown photo reaches the middle (UX L7) ([#145](https://github.com/polandy/honeycomb/issues/145)) ([434c690](https://github.com/polandy/honeycomb/commit/434c690d5c3b760f7beff67167b82d8a5b862b30))
* **loupe:** the series chip and N open the compare on one series ([#158](https://github.com/polandy/honeycomb/issues/158)) ([f7f3ad5](https://github.com/polandy/honeycomb/commit/f7f3ad53b25282fb6519a5f3df2e678c712bf2b6))
* **modal:** the gesture guide and the tag entry on ModalPanel, closing by the backdrop ([#470](https://github.com/polandy/honeycomb/issues/470)) ([978a1c2](https://github.com/polandy/honeycomb/commit/978a1c22cad144b7249331ea04343301dcc38f15))
* **move:** create a new folder right in the folder picker of Move to folder ([#505](https://github.com/polandy/honeycomb/issues/505)) ([983a394](https://github.com/polandy/honeycomb/commit/983a3941469b1d2e450604f28093e40f9ae287a4))
* **move:** Move all in the More menu moves every picture of the folder set (ADR 0063, MOVE-005 step 3) ([#461](https://github.com/polandy/honeycomb/issues/461)) ([547ffff](https://github.com/polandy/honeycomb/commit/547ffff564464216796548c8e18def2361a27e0b))
* **move:** one move dialog with the job code, a name template per move and New names by folder ([#495](https://github.com/polandy/honeycomb/issues/495)) ([5b951ea](https://github.com/polandy/honeycomb/commit/5b951ead4d3f424187439f557f3ed9f7da466e20))
* **move:** sidecars keep their digiKam and darktable names on a move, and the folder move plan (ADR 0063) ([#456](https://github.com/polandy/honeycomb/issues/456)) ([2479171](https://github.com/polandy/honeycomb/commit/247917198dc272593780a618aff2be12c4e3f479))
* **move:** the {job} token and the Job code field in the move dialog (ADR 0063, MOVE-005 step 2) ([#458](https://github.com/polandy/honeycomb/issues/458)) ([3d532f7](https://github.com/polandy/honeycomb/commit/3d532f797d01f47e983382a75f28ac3c61b1db8f))
* **move:** the move summary in pages of 200 and one undo over every request of a big move (MOVE-005) ([#473](https://github.com/polandy/honeycomb/issues/473)) ([f81d808](https://github.com/polandy/honeycomb/commit/f81d808f036646c0421a0739b4b9c38204639b34))
* **navigation:** start closed below 1280 px and remember the user's choice (UX L3) ([#141](https://github.com/polandy/honeycomb/issues/141)) ([538f754](https://github.com/polandy/honeycomb/commit/538f7543a1c4eb59ffd14b3ca68fb4a20fbe454b))
* **pages:** share the column and put Back to the cull in the title row (STATS-001.88) ([#483](https://github.com/polandy/honeycomb/issues/483)) ([36936a6](https://github.com/polandy/honeycomb/commit/36936a641841798793fc8eaf0d7c4313f1150d20))
* **picker:** count pictures and note orphaned sidecars in the folder picker ([#339](https://github.com/polandy/honeycomb/issues/339)) ([51b0cf6](https://github.com/polandy/honeycomb/commit/51b0cf6b8dc63d007e0a546b9361726fe25c724b))
* **picker:** count pictures with the user's extension lists ([#345](https://github.com/polandy/honeycomb/issues/345)) ([8a85729](https://github.com/polandy/honeycomb/commit/8a85729dec1f12457d02e7a7141c871153c48eef))
* **picker:** mute the status line and give every folder row one height (UX L2) ([#140](https://github.com/polandy/honeycomb/issues/140)) ([35680da](https://github.com/polandy/honeycomb/commit/35680da3d184455eefdf76b1e29040983ca13725))
* **positions:** leave covered folders out of the folder set key ([#241](https://github.com/polandy/honeycomb/issues/241)) ([7823f39](https://github.com/polandy/honeycomb/commit/7823f39f90cc7ead1f9862faaee03be48bb7564f))
* **quality:** hint at a shake risk from the EXIF exposure facts (M11 PR 5) ([#351](https://github.com/polandy/honeycomb/issues/351)) ([4994131](https://github.com/polandy/honeycomb/commit/49941315dd0a177d84bc71f49e68b9a23a975c65))
* **quality:** mark the sharpest photo of a series and zoom onto its focus tile (M11 PR 3) ([#320](https://github.com/polandy/honeycomb/issues/320)) ([3e2c0e7](https://github.com/polandy/honeycomb/commit/3e2c0e7029e2c50e10ae8d7e6d04a272eae1ffff))
* **quality:** measure the sharpness of series members and store it per file (M11 PR 2) ([#318](https://github.com/polandy/honeycomb/issues/318)) ([7b7b031](https://github.com/polandy/honeycomb/commit/7b7b0312fbc05c86db6486010ea7ce8a74512759))
* **series:** a series ends 60 seconds after its first picture ([#152](https://github.com/polandy/honeycomb/issues/152)) ([07003c7](https://github.com/polandy/honeycomb/commit/07003c7bb116dd902a4b23dae6a44f92ace3421f))
* **series:** badge a stored series and subtitle the compare ([#264](https://github.com/polandy/honeycomb/issues/264)) ([0ea481f](https://github.com/polandy/honeycomb/commit/0ea481f5002461f24ba48cca9fc39548d15c3f1c))
* **series:** full screen from the compare — View full screen, double tap, Enter ([#156](https://github.com/polandy/honeycomb/issues/156)) ([d02426d](https://github.com/polandy/honeycomb/commit/d02426dc7c6f7982f6fa1426743f8eed253a8de3))
* **series:** hash the visual hashes of a folder tree on a similarity page ([#177](https://github.com/polandy/honeycomb/issues/177)) ([4d107a3](https://github.com/polandy/honeycomb/commit/4d107a3416afb86397e8df4cec012cbf299a6c44))
* **series:** limit the visual hash saves per user and wait out a 429 ([#179](https://github.com/polandy/honeycomb/issues/179)) ([166a368](https://github.com/polandy/honeycomb/commit/166a36842b254c4ad8e67fb9e95d89dbdd98e8d8))
* **series:** make, add to, merge and leave series from the grid's Series… menu ([#226](https://github.com/polandy/honeycomb/issues/226)) ([c2dd885](https://github.com/polandy/honeycomb/commit/c2dd885d3f7eaf1396a5a90ff4dba1f33eddf561))
* **series:** mark a series done and reopen it from the compare ([#230](https://github.com/polandy/honeycomb/issues/230)) ([f925a55](https://github.com/polandy/honeycomb/commit/f925a55e4a5076e880c7b97f95805fca727a4626))
* **series:** merge with the next or previous series in the compare ([#227](https://github.com/polandy/honeycomb/issues/227)) ([0254962](https://github.com/polandy/honeycomb/commit/025496243a46d5c0a877ae73ab3c3a9fd9de4167))
* **series:** read stored series and keep them out of the automatic rule ([#202](https://github.com/polandy/honeycomb/issues/202)) ([eaba875](https://github.com/polandy/honeycomb/commit/eaba875077be1f0a207a98a16719e550b4556188))
* **series:** reduce every series to its sharpest photo in one reviewed step (M11 PR 4) ([#350](https://github.com/polandy/honeycomb/issues/350)) ([122bfad](https://github.com/polandy/honeycomb/commit/122bfad028764bc906a6ec5390c086d61300ff5c))
* **series:** Reject the other N in the undo toast after a plain Pick ([#160](https://github.com/polandy/honeycomb/issues/160)) ([b1e75a1](https://github.com/polandy/honeycomb/commit/b1e75a19b8c6a074f8822e480aa0797e48a59d82))
* **series:** remove from and dissolve a series in the compare ([#203](https://github.com/polandy/honeycomb/issues/203)) ([343598b](https://github.com/polandy/honeycomb/commit/343598bdcc7b87025997a3f936930527f256f3cd))
* **series:** Series done and Reopen series in the grid's Series… menu ([#257](https://github.com/polandy/honeycomb/issues/257)) ([389a359](https://github.com/polandy/honeycomb/commit/389a3594f693c246079d01ed3e1ea91b692a5f61))
* **series:** show a whole burst as one series, scrolling the compare row sideways ([#147](https://github.com/polandy/honeycomb/issues/147)) ([6ab4cf1](https://github.com/polandy/honeycomb/commit/6ab4cf1b5a0094e2762b6030f558b3d3810f53fb))
* **series:** show the similarity progress of the visual hashes ([#176](https://github.com/polandy/honeycomb/issues/176)) ([7360761](https://github.com/polandy/honeycomb/commit/736076120b79cbf30f3d28b88eb9e353737ae749))
* **series:** similarity strip over the grid and a dashed badge on series that may still change ([#191](https://github.com/polandy/honeycomb/issues/191)) ([649d7a4](https://github.com/polandy/honeycomb/commit/649d7a4dd5c2c5742e61ffffb83daae01708cf3e))
* **series:** store series on the server (backend) ([#201](https://github.com/polandy/honeycomb/issues/201)) ([b6c3a24](https://github.com/polandy/honeycomb/commit/b6c3a2497b7146c5dd30625fdc07827e3e4c0814))
* **series:** store visual hashes on the server per file version ([#175](https://github.com/polandy/honeycomb/issues/175)) ([e6bb045](https://github.com/polandy/honeycomb/commit/e6bb04592c8ef08071710ac6509ac482090f6427))
* **series:** the compare as a full-screen grid that fits the screen ([#155](https://github.com/polandy/honeycomb/issues/155)) ([3b56d3a](https://github.com/polandy/honeycomb/commit/3b56d3a04856dda42cf1f68d4587b7f8aed3bf9c))
* **series:** the viewer preloads the loupe's window and the compare names the active photo ([#153](https://github.com/polandy/honeycomb/issues/153)) ([48e5bd6](https://github.com/polandy/honeycomb/commit/48e5bd642f960c6aa8baff63119f1c38ea2437bd))
* **settings:** keep library roots apart and offer only folders inside them ([#407](https://github.com/polandy/honeycomb/issues/407)) ([afac08c](https://github.com/polandy/honeycomb/commit/afac08c22a8eb6e2970d9b167108ea0c5f66a1a6))
* **settings:** store the settings lists under their own keys and version the object ([#373](https://github.com/polandy/honeycomb/issues/373)) ([af1973c](https://github.com/polandy/honeycomb/commit/af1973c8b7ec478fb83f88b9c4285b4fc3f89f38))
* **sidecars:** clean up orphaned sidecars ([#333](https://github.com/polandy/honeycomb/issues/333)) ([a393854](https://github.com/polandy/honeycomb/commit/a393854347def971e25b2657e94ddfe794ccd2bd))
* **similarity:** the similarity page measures the sharpness of its series members (SERIES-004, ADR 0046) ([#464](https://github.com/polandy/honeycomb/issues/464)) ([4b493e5](https://github.com/polandy/honeycomb/commit/4b493e5b5f0b36c64f2a674644cbc453df01cdb6))
* **stats:** a skeleton while loading, the empty card with Open Folders and the December banner (R7) ([#453](https://github.com/polandy/honeycomb/issues/453)) ([6a33163](https://github.com/polandy/honeycomb/commit/6a33163e99ac2d308b805806bd4b864bd4b61634))
* **stats:** browser counts with the flag, sidecar and position saves (M9 PR 5) ([#298](https://github.com/polandy/honeycomb/issues/298)) ([329cf0c](https://github.com/polandy/honeycomb/commit/329cf0ca241e687e075fcf4417871d09bbbd54a9))
* **stats:** Clean-up and Work done cards on the statistics page (statistics redesign R5) ([#447](https://github.com/polandy/honeycomb/issues/447)) ([e20692c](https://github.com/polandy/honeycomb/commit/e20692c4c256b372734a3628afff7de688c8cb10))
* **stats:** Cull finished card with the session's numbers (M9 PR 4) ([#294](https://github.com/polandy/honeycomb/issues/294)) ([ac8a496](https://github.com/polandy/honeycomb/commit/ac8a496b6c437b4f79ed96c977b81740b98f6005))
* **stats:** daily counters in honeycomb_stats, read and reset API, Keep statistics (M9 PR 2) ([#287](https://github.com/polandy/honeycomb/issues/287)) ([0d1f131](https://github.com/polandy/honeycomb/commit/0d1f131cb69e68980425b99b273782d0ffd4d3ba))
* **stats:** five highlights below the tiles (statistics redesign R3) ([#430](https://github.com/polandy/honeycomb/issues/430)) ([5a83c17](https://github.com/polandy/honeycomb/commit/5a83c176cf03c202bc61c704e661de476b9a31ab))
* **stats:** keep the statistics period in the address hash and open a period by it ([#422](https://github.com/polandy/honeycomb/issues/422)) ([54e265e](https://github.com/polandy/honeycomb/commit/54e265e5ceeb0812ab87a897c326b5aa1b3a055b))
* **stats:** library card as a ring with a net-pace forecast and RAW space (R6) ([#452](https://github.com/polandy/honeycomb/issues/452)) ([5d943ed](https://github.com/polandy/honeycomb/commit/5d943edf7c9e7f4a789935fcd74d820c949887b6))
* **stats:** photos added from the library's shot days in the chart, the detail panel and the intake line ([#449](https://github.com/polandy/honeycomb/issues/449)) ([8fb5ebd](https://github.com/polandy/honeycomb/commit/8fb5ebd4cf1eda9f7fa7f05e25d09c4b5898ebd0))
* **stats:** reset the statistics with occ honeycomb:stats:reset, not from the settings ([#424](https://github.com/polandy/honeycomb/issues/424)) ([52a42e7](https://github.com/polandy/honeycomb/commit/52a42e76ba48b428351623fa7164c5513cd61fa9))
* **stats:** start value of done series and the state of the pictures read so far (M9 PR 7) ([#304](https://github.com/polandy/honeycomb/issues/304)) ([7cccea6](https://github.com/polandy/honeycomb/commit/7cccea6a2502305d1a76765035b26b801bd1b4bc))
* **stats:** statistics page with periods, tiles, bars and folder sets (M9 PR 6) ([#302](https://github.com/polandy/honeycomb/issues/302)) ([458a3f3](https://github.com/polandy/honeycomb/commit/458a3f3582acdaeedad4a69b109fa63bdb6533e1))
* **stats:** step through calendar weeks, months and years on the statistics page ([#418](https://github.com/polandy/honeycomb/issues/418)) ([336a3a1](https://github.com/polandy/honeycomb/commit/336a3a1417a684f2ce86d085acb45a9e777c82e3))
* **stats:** the activity calendar of every period, one level function with the year in review ([#436](https://github.com/polandy/honeycomb/issues/436)) ([efbc376](https://github.com/polandy/honeycomb/commit/efbc37637ca0039ab21594654618efcef55af4f0))
* **stats:** the main chart with Decided, Space freed and Active time, a detail panel, drill-down and a table ([#428](https://github.com/polandy/honeycomb/issues/428)) ([bf927d3](https://github.com/polandy/honeycomb/commit/bf927d30add84fe9f4c4c3448102fcf8f194a645))
* **stats:** the server counts trash, Remove RAWs, sidecars, series done and moves (M9 PR 3) ([#289](https://github.com/polandy/honeycomb/issues/289)) ([793bd6e](https://github.com/polandy/honeycomb/commit/793bd6ea3ddadfbab859d4515a369d083739ce60))
* **stats:** the statistics overview with the Photos decided hero and four tiles ([#426](https://github.com/polandy/honeycomb/issues/426)) ([3d700c2](https://github.com/polandy/honeycomb/commit/3d700c29b8c2730a18510b081ec782a0769caf05))
* **stats:** year in review, its one-time hint from 1 December and sidecars from digiKam or darktable (M9 PR 8) ([#311](https://github.com/polandy/honeycomb/issues/311)) ([205702e](https://github.com/polandy/honeycomb/commit/205702e7c191df0cbcb7f4ba57beae74c93d3ad5))
* **toast:** error toasts stay until closed; details open in a dialog ([#288](https://github.com/polandy/honeycomb/issues/288)) ([43976f1](https://github.com/polandy/honeycomb/commit/43976f18f09af65b8baf2e40bf839ba5fea6ccad))
* **verify:** print each step's duration and the total ([#290](https://github.com/polandy/honeycomb/issues/290)) ([16fdd22](https://github.com/polandy/honeycomb/commit/16fdd222e8a485598a9ecfd16d53faa2bee57ae2))
* **workflow:** check the pull request title and trailers locally before every push ([#478](https://github.com/polandy/honeycomb/issues/478)) ([cfbbf87](https://github.com/polandy/honeycomb/commit/cfbbf878e2385889eb0a08dc02ff525604f9f7b5))
* **xmp:** bundle sidecar writes per picture and pack the requests ([#228](https://github.com/polandy/honeycomb/issues/228)) ([99e3f85](https://github.com/polandy/honeycomb/commit/99e3f85e519a396a436504be932e145451490d63))
* **xmp:** decide the writable pictures of a step and name every refusal ([#253](https://github.com/polandy/honeycomb/issues/253)) ([cc82bc3](https://github.com/polandy/honeycomb/commit/cc82bc378be60dbaa6bb37ff37201bc22a04e1a5))
* **xmp:** migrate the stored decisions and tags to sidecars ([#220](https://github.com/polandy/honeycomb/issues/220)) ([5c65222](https://github.com/polandy/honeycomb/commit/5c6522206e375213fa963c46d99fc2abfa47e493))
* **xmp:** read the decision from the JPEG's embedded XMP ([#218](https://github.com/polandy/honeycomb/issues/218)) ([40c5a4e](https://github.com/polandy/honeycomb/commit/40c5a4eb39265392c352e3d02411bec28f053b9a))
* **xmp:** refuse to overwrite a sidecar without file versions ([#207](https://github.com/polandy/honeycomb/issues/207)) ([6a7d98f](https://github.com/polandy/honeycomb/commit/6a7d98f4b05b8fd2f6d1553dd914a230e570aeef))
* **xmp:** sidecar writing is opt-in ([#206](https://github.com/polandy/honeycomb/issues/206)) ([1efa87b](https://github.com/polandy/honeycomb/commit/1efa87baba89f94ca0ff6882a778d1fb936dde00))
* **xmp:** the switch: decide only where the sidecars can be written ([#221](https://github.com/polandy/honeycomb/issues/221)) ([b931cf1](https://github.com/polandy/honeycomb/commit/b931cf1c1e885ff90021869a116cfb4cea77366c))
* **xmp:** write picks/rejects to XMP from the More menu (M8 PR 7) ([#285](https://github.com/polandy/honeycomb/issues/285)) ([4ef8b81](https://github.com/polandy/honeycomb/commit/4ef8b8113b1c34e66724d4ce8aeaacbebb669373))


### Bug Fixes

* **api:** move and trash requests in chunks of whole pictures ([#209](https://github.com/polandy/honeycomb/issues/209)) ([c6bc5ae](https://github.com/polandy/honeycomb/commit/c6bc5ae03aeaef32d423fb13aa873df8165ad16c))
* **app:** centre the navigation toggle in the toolbar row, alone and opaque on hover ([#248](https://github.com/polandy/honeycomb/issues/248)) ([7f54da2](https://github.com/polandy/honeycomb/commit/7f54da284e5a98453a884d45deae2fc2c8e6bc2f))
* **app:** load each page's script by its content-hashed name ([#239](https://github.com/polandy/honeycomb/issues/239)) ([18ae70e](https://github.com/polandy/honeycomb/commit/18ae70e6e61b5761b8bf8a040329751d8eeb485d))
* **app:** skip the focus trap of a dialog closed while it opens ([#265](https://github.com/polandy/honeycomb/issues/265)) ([ce1588a](https://github.com/polandy/honeycomb/commit/ce1588af3647613495ed9ff1de96fc21da94b531))
* **ci:** run the e2e job in 5 shards so the busiest shard fits its 20-minute limit ([#504](https://github.com/polandy/honeycomb/issues/504)) ([29e5137](https://github.com/polandy/honeycomb/commit/29e513773cc617076cda509d9f1c5532b0c290e9))
* **cleanup:** empty the folder summary and folder done tables with cleanup --all ([#365](https://github.com/polandy/honeycomb/issues/365)) ([4248531](https://github.com/polandy/honeycomb/commit/4248531d77638c850e4e5eb495ec68021bb67e4f))
* **cull:** a flag save that never answers is aborted and no longer blocks Delete and Move ([#508](https://github.com/polandy/honeycomb/issues/508)) ([3ec6dbc](https://github.com/polandy/honeycomb/commit/3ec6dbcdce2669e8124f07f65d48dba98ac9f4e7))
* **delete:** an unexpected error fails its file, not the whole request ([#513](https://github.com/polandy/honeycomb/issues/513)) ([339318d](https://github.com/polandy/honeycomb/commit/339318d04ebf1fe41d2e86ae225e527e362ba7c3))
* **delete:** check the sidecars afresh before deleting by decision ([#229](https://github.com/polandy/honeycomb/issues/229)) ([5ebd2af](https://github.com/polandy/honeycomb/commit/5ebd2afbd917dca167c06d7c531d86eeddc53018))
* **delete:** delete what honeycomb knows when the fresh check cannot read ([#256](https://github.com/polandy/honeycomb/issues/256)) ([14f2b6d](https://github.com/polandy/honeycomb/commit/14f2b6dcb39dea308efae0c617fcd5b9df1806c5))
* **delete:** keep digiKam's pick fields in the seeded JPEG sidecar ([#187](https://github.com/polandy/honeycomb/issues/187) H6) ([#341](https://github.com/polandy/honeycomb/issues/341)) ([68d4d59](https://github.com/polandy/honeycomb/commit/68d4d59014ad12ef5858442684423be29dd77ef4))
* **delete:** name the running step and start with small requests ([#238](https://github.com/polandy/honeycomb/issues/238)) ([e59a5b1](https://github.com/polandy/honeycomb/commit/e59a5b1a2e9ed5bcaf7853bb15b9125a1fc9d1b5))
* **delete:** read a trash bin size of -1 as the owner's free quota ([#344](https://github.com/polandy/honeycomb/issues/344)) ([2906141](https://github.com/polandy/honeycomb/commit/29061417b22952bea9605ff1cde6215daa7c6875))
* **delete:** seed the JPEG sidecar from the RAW sidecar read again before Remove RAWs ([#187](https://github.com/polandy/honeycomb/issues/187) D68) ([#322](https://github.com/polandy/honeycomb/issues/322)) ([994be7e](https://github.com/polandy/honeycomb/commit/994be7ec324514d191720cd523e05ea613ae2cab))
* **delete:** send the sidecars as honeycomb last saved them ([#231](https://github.com/polandy/honeycomb/issues/231)) ([7c2e695](https://github.com/polandy/honeycomb/commit/7c2e6951eea7fce688f67a9e3cdff793ee21eed3))
* **delete:** the server deletes only while the flags still say so (M8 PR 8) ([#286](https://github.com/polandy/honeycomb/issues/286)) ([37607b0](https://github.com/polandy/honeycomb/commit/37607b0ddc3c5e80f601014a5cbc077d006d0b2a))
* **delete:** trash files of one name in different seconds ([#262](https://github.com/polandy/honeycomb/issues/262)) ([87e1b97](https://github.com/polandy/honeycomb/commit/87e1b97133c9cb402d574eeb1b1cd6b036a562ae))
* **e2e:** a drain drops the requests of the document the page has left ([#503](https://github.com/polandy/honeycomb/issues/503)) ([40a6a06](https://github.com/polandy/honeycomb/commit/40a6a06813845828cf3d89b26500fc9700fc85f9))
* **e2e:** remove the test containers' anonymous volumes and fail a run that leaves one behind ([#497](https://github.com/polandy/honeycomb/issues/497)) ([66ceab8](https://github.com/polandy/honeycomb/commit/66ceab86600f9e0c47784b7763f74b5d53ad5183))
* **e2e:** start WebKit before its cases and name the requests a drain waits for ([#493](https://github.com/polandy/honeycomb/issues/493)) ([9b62ece](https://github.com/polandy/honeycomb/commit/9b62ece81f18374d770110c8d29963a8426c738a))
* **flags:** take-over needs write permission, so a read-only share cannot set flags ([#517](https://github.com/polandy/honeycomb/issues/517)) ([bcc1e83](https://github.com/polandy/honeycomb/commit/bcc1e83f5da1e9dc9d173fb3ef22b3d12f389f0d))
* **folders:** align the folder rows, add the bar's legend and keep the title row in view ([#416](https://github.com/polandy/honeycomb/issues/416)) ([df572d6](https://github.com/polandy/honeycomb/commit/df572d61af0c4abfde28a3906514e8c3acb4c206))
* **folders:** count every filter chip over the folders of the level ([#415](https://github.com/polandy/honeycomb/issues/415)) ([0302c22](https://github.com/polandy/honeycomb/commit/0302c22a543c7c2a21ae44abb64d54e83c23f357))
* **folders:** open Folders on the hierarchy as the signed-off concept shows it ([#414](https://github.com/polandy/honeycomb/issues/414)) ([48c857c](https://github.com/polandy/honeycomb/commit/48c857c6d4f33fd47c093c497283418d776e2739))
* **folders:** remove a deleted user's done statuses ([#366](https://github.com/polandy/honeycomb/issues/366)) ([31ccf06](https://github.com/polandy/honeycomb/commit/31ccf06b27028633bc4a5232acf2a6d49dd2f3f6))
* **folders:** show the folder cover after an update from summaries without previews ([#412](https://github.com/polandy/honeycomb/issues/412)) ([3e300de](https://github.com/polandy/honeycomb/commit/3e300ded9c2b0a1cae440b9ca07745072dfd36db))
* **grid:** clarify the review, rating, Immich and tag icons and labels ([#393](https://github.com/polandy/honeycomb/issues/393)) ([d7db61f](https://github.com/polandy/honeycomb/commit/d7db61f18de072f6503f110a14fed479337cc46b))
* **grid:** keep the capture time of the tile info on one line ([#247](https://github.com/polandy/honeycomb/issues/247)) ([be91e72](https://github.com/polandy/honeycomb/commit/be91e72de4399ff731fbfcbfee930a911fe25fa3))
* harden error handling, narrow catches and log fire-and-forget promises ([#386](https://github.com/polandy/honeycomb/issues/386)) ([bcf70c0](https://github.com/polandy/honeycomb/commit/bcf70c07b7339e8d992605ceb32f6e799bab416d))
* hug the filmstrip photo row with the series frame and repair a test server's first 0.2.0 baseline ([#402](https://github.com/polandy/honeycomb/issues/402)) ([aea2ed5](https://github.com/polandy/honeycomb/commit/aea2ed548b0aab4c8bcc166b8b12401819b6404c))
* **images:** lock a file's preview renders through core's file locking ([#369](https://github.com/polandy/honeycomb/issues/369)) ([70c6722](https://github.com/polandy/honeycomb/commit/70c67225c6572cb61c877af4484449a07b2e2797))
* **immich:** delete a decision row only for an asset Immich reports as deleted ([#347](https://github.com/polandy/honeycomb/issues/347)) ([cd9988d](https://github.com/polandy/honeycomb/commit/cd9988d2b2eaef8dbe20629cba0e76acb68cb8ec))
* **immich:** fold filters, wrap the write footer, drop trashed photos, keep the source ([#488](https://github.com/polandy/honeycomb/issues/488)) ([e5418df](https://github.com/polandy/honeycomb/commit/e5418df1ac5fd583f946291a14829e8339645c2a))
* **immich:** one-row Immich toolbar built from the folder grid toolbar parts ([#502](https://github.com/polandy/honeycomb/issues/502)) ([37a5e1f](https://github.com/polandy/honeycomb/commit/37a5e1f48b1fb85a1918143f3c93caceac1f20a9))
* **immich:** send the decision saves one at a time and stop e2e flakes ([#374](https://github.com/polandy/honeycomb/issues/374)) ([6938b12](https://github.com/polandy/honeycomb/commit/6938b124e3dc60714b65b2bbb97dde6035ac8524))
* **immich:** take a refused decision out of the grid once the loupe closes ([#362](https://github.com/polandy/honeycomb/issues/362)) ([b472b77](https://github.com/polandy/honeycomb/commit/b472b775c7d1bbaf716997066dec2bf14ecbdf26))
* **legacy:** clear legacy notice with folder links, forget, progress and result ([#250](https://github.com/polandy/honeycomb/issues/250)) ([302fd55](https://github.com/polandy/honeycomb/commit/302fd55437f70368c754b966d1678fd92d814a6e))
* **legacy:** skip shared folders not confirmed when migrating to sidecars ([#252](https://github.com/polandy/honeycomb/issues/252)) ([0f8f99d](https://github.com/polandy/honeycomb/commit/0f8f99de25e338930417aeec50bc204286fe9e0d))
* **log:** no path or file name in any log line (E18/B25) ([#323](https://github.com/polandy/honeycomb/issues/323)) ([bad853f](https://github.com/polandy/honeycomb/commit/bad853fae106a663c19f50003f450c496d3fee22))
* **loupe:** keep the undo toast's buttons readable on hover and focus ([#165](https://github.com/polandy/honeycomb/issues/165)) ([003cfa9](https://github.com/polandy/honeycomb/commit/003cfa93d045aa5d96e24d87d5849e990e8acc2c))
* **loupe:** wait for the decoded loupe tiers before timing the prefetched page ([#325](https://github.com/polandy/honeycomb/issues/325)) ([8dcbd25](https://github.com/polandy/honeycomb/commit/8dcbd25f44cb4988612577ab7ea59fb679432102))
* **move:** carry every user's rows over to a new file id in one transaction ([#394](https://github.com/polandy/honeycomb/issues/394)) ([d82d242](https://github.com/polandy/honeycomb/commit/d82d2421ed63fe231fa073345fd1dac7d03921b7))
* **move:** keep moves inside their storage ([#208](https://github.com/polandy/honeycomb/issues/208)) ([2dbc08c](https://github.com/polandy/honeycomb/commit/2dbc08c3741046bc713666d1e149fa241f5f783d))
* **move:** replace a file for good after the permanent replace warning ([#352](https://github.com/polandy/honeycomb/issues/352)) ([1ad2acc](https://github.com/polandy/honeycomb/commit/1ad2accf4aa3205008b719d09efa512039cb2d24))
* **move:** replace only a file the trash bin would keep (F2) ([#340](https://github.com/polandy/honeycomb/issues/340)) ([97630e0](https://github.com/polandy/honeycomb/commit/97630e0a0ca372b71b66f197d5dd9d508ae99f67))
* **move:** send the sidecars honeycomb saved or created after a decision ([#251](https://github.com/polandy/honeycomb/issues/251)) ([df91ff9](https://github.com/polandy/honeycomb/commit/df91ff9c7652896b5169d0559cba561f8fd7219a))
* **move:** wait while another request holds a file instead of failing its move ([#496](https://github.com/polandy/honeycomb/issues/496)) ([2f63b9d](https://github.com/polandy/honeycomb/commit/2f63b9de187d80cd4869710a65bf0c575c9a88bd))
* retry a held preview lock every 50 ms and load the e2e Nextcloud image from a CI cache ([#446](https://github.com/polandy/honeycomb/issues/446)) ([9d1c744](https://github.com/polandy/honeycomb/commit/9d1c74444bb4d08ec6150d849d4b8a419db4e66c))
* **security:** check access and rate-limit every write route ([#211](https://github.com/polandy/honeycomb/issues/211)) ([15392cc](https://github.com/polandy/honeycomb/commit/15392cc47a1229114f114ef4fe3d8ade38c050c5))
* **series:** frame a series in one across its rejected photos, as pick-rest acts on it ([#413](https://github.com/polandy/honeycomb/issues/413)) ([2e3e415](https://github.com/polandy/honeycomb/commit/2e3e415f2f4f3b1c39e2583b1f394d28dd803d5f))
* **series:** start the series write with a write, so reopening a series does not fail on SQLite ([#237](https://github.com/polandy/honeycomb/issues/237)) ([77ff79d](https://github.com/polandy/honeycomb/commit/77ff79deba240539b2fc0fefe43aaf8d0333c79c))
* **settings:** start every settings text line at its section heading (UX L4) ([#142](https://github.com/polandy/honeycomb/issues/142)) ([137ef8d](https://github.com/polandy/honeycomb/commit/137ef8d3feed1c74c583166a9e4c8178afc30b8c))
* **sidecars:** save a sidecar in place so Nextcloud 35.0.3 accepts it ([#261](https://github.com/polandy/honeycomb/issues/261)) ([b131205](https://github.com/polandy/honeycomb/commit/b131205eb12501971ce5a4ff709b38992d79e423))
* **stats:** a month's day ticks on a phone are shown whole, not cut to their bar ([#477](https://github.com/polandy/honeycomb/issues/477)) ([811eb67](https://github.com/polandy/honeycomb/commit/811eb67774553398897b16b905efb0f64d8a9065))
* **stats:** one centred 1040 px column for the title row and the page, Back to the cull in the title row ([#438](https://github.com/polandy/honeycomb/issues/438)) ([2aaa72a](https://github.com/polandy/honeycomb/commit/2aaa72a5bbbe32688da2d1c2e557941ada81c4ed))
* **stats:** the chart as a card with a header row, a footer row and a filled detail panel ([#442](https://github.com/polandy/honeycomb/issues/442)) ([557bb6a](https://github.com/polandy/honeycomb/commit/557bb6a012d31723ffe5e9d172d3f7ae93d5fd8b))
* **stats:** the five highlights as one card with a strip from 880 px and rows below ([#445](https://github.com/polandy/honeycomb/issues/445)) ([7828772](https://github.com/polandy/honeycomb/commit/78287727e43365290f841a6e14e0eb84b7612bee))
* **stats:** the hero beside the bars on four columns, its figures as rows below the bar ([#440](https://github.com/polandy/honeycomb/issues/440)) ([c499a67](https://github.com/polandy/honeycomb/commit/c499a677c325c6ebfa00f5ef6af8c2285ec8bf0a))
* **stats:** the period segment at the left, Today before a stepper of fixed width at the right ([#439](https://github.com/polandy/honeycomb/issues/439)) ([ed9463a](https://github.com/polandy/honeycomb/commit/ed9463a8adb49bc2c1c79b3f1e55bb416ee23538))
* **stats:** the statistics tiles as cards, label first, without the padding that made them tall ([#444](https://github.com/polandy/honeycomb/issues/444)) ([2c5425d](https://github.com/polandy/honeycomb/commit/2c5425da76f82f96128d333515ca2168971f3be0))
* **storage:** repeat a save after a deadlock or lock wait timeout ([#166](https://github.com/polandy/honeycomb/issues/166)) ([c3449ee](https://github.com/polandy/honeycomb/commit/c3449ee2ccd361e7f912325df5cc0a53ef43deb6))
* **trash:** a picture trashed while the warm-up renders its previews must not fail as locked ([#507](https://github.com/polandy/honeycomb/issues/507)) ([ab2425f](https://github.com/polandy/honeycomb/commit/ab2425f317bbd64f67096e33121e8400aa9d091a))
* **trash:** refuse files the trash bin would not keep ([#210](https://github.com/polandy/honeycomb/issues/210)) ([1f6e57d](https://github.com/polandy/honeycomb/commit/1f6e57de94081f5aacc40d8f829e4c8cf9889aa0))
* **ui:** element colours for the read bar, the reject frame and the Immich result ([#474](https://github.com/polandy/honeycomb/issues/474)) ([d768305](https://github.com/polandy/honeycomb/commit/d7683057e594dfc7c5551225756c30ac029d4036))
* **ui:** one modal panel for every dialog, so Choose folders closes by every path ([#419](https://github.com/polandy/honeycomb/issues/419)) ([b2ab75b](https://github.com/polandy/honeycomb/commit/b2ab75bbf24546fb5be1edcaa502d48eb0f7539b))
* **verify:** keep Docker's bridge still while the e2e runs, so Chromium aborts no load ([#434](https://github.com/polandy/honeycomb/issues/434)) ([52acbae](https://github.com/polandy/honeycomb/commit/52acbae1e41da333265e1734a08c4584eafcab41))
* **xmp:** removing the last keyword also removes digiKam's own copies of the tags ([#512](https://github.com/polandy/honeycomb/issues/512)) ([3b73b57](https://github.com/polandy/honeycomb/commit/3b73b57640841918bf70d9da9cd111b527ccf1c7))


### Performance Improvements

* **decisions:** page the clean-up of vanished files by row id ([#178](https://github.com/polandy/honeycomb/issues/178)) ([2ed8eaf](https://github.com/polandy/honeycomb/commit/2ed8eaf5a4cb58fb2fd59d8b1e3d10077964d516))
* **decisions:** send one decision and tag save at a time per tab ([#172](https://github.com/polandy/honeycomb/issues/172)) ([500b593](https://github.com/polandy/honeycomb/commit/500b593e68143193e2625800177c7ad115e6eaab))
* **folders:** list only the subfolders of each child folder ([#171](https://github.com/polandy/honeycomb/issues/171)) ([38623e7](https://github.com/polandy/honeycomb/commit/38623e7e299f8723e2f5f6930aacf34547f438ab))
* **images:** render written photos in the background and gate the first sharp image ([#271](https://github.com/polandy/honeycomb/issues/271)) ([#306](https://github.com/polandy/honeycomb/issues/306)) ([2eb23e2](https://github.com/polandy/honeycomb/commit/2eb23e2068022ff1f65bcccd3b88d0ed672c75d7))
* **images:** stop the warm-up on a new folder set and skip warmed previews ([#170](https://github.com/polandy/honeycomb/issues/170)) ([fce9e6d](https://github.com/polandy/honeycomb/commit/fce9e6d3b824457d793b9eaf04936a36935d4ceb))
* **listing:** count a folder shared with the user as shared without a share query ([#174](https://github.com/polandy/honeycomb/issues/174)) ([30ea3c8](https://github.com/polandy/honeycomb/commit/30ea3c873a6c044ef14c45a3808bf1846d6f9d3a))
* **listing:** read the shares once per listing, not per folder ([#267](https://github.com/polandy/honeycomb/issues/267)) ([d4eabac](https://github.com/polandy/honeycomb/commit/d4eabacde191ebdb2355ae0ca6af1c78c3a5dd1a))
* **listing:** walk the folders below instead of paging a search by offset ([#164](https://github.com/polandy/honeycomb/issues/164)) ([ad1a753](https://github.com/polandy/honeycomb/commit/ad1a753b89bf203f90654ccdcb2987835e994142))
* **photos:** look the file ids of a save up in batches ([#268](https://github.com/polandy/honeycomb/issues/268)) ([d5ec51d](https://github.com/polandy/honeycomb/commit/d5ec51dfa1736c037719d419a6839bd5197076bb))
* **sidecars:** save each sidecar once per pass and skip unchanged ones ([#173](https://github.com/polandy/honeycomb/issues/173)) ([4a79b16](https://github.com/polandy/honeycomb/commit/4a79b163ecfcef6a02e447c1b91774bc38b4311e))
* **storage:** insert decisions and tags with one statement per 1,000 rows ([#167](https://github.com/polandy/honeycomb/issues/167)) ([871f194](https://github.com/polandy/honeycomb/commit/871f1940aeffc7197e0aebe9539fe5b1bf6ecaeb))
* **verify:** run the e2e runs, the upgrade test and the JS checks in parallel ([#291](https://github.com/polandy/honeycomb/issues/291)) ([dd76471](https://github.com/polandy/honeycomb/commit/dd76471cab1f1411e5dd3652caf6c31483dc338d))

## 0.1.0 (2026-11-13)


### Features

* add the app skeleton with PHP and TypeScript tooling ([#31](https://github.com/polandy/honeycomb/issues/31)) ([97dc214](https://github.com/polandy/honeycomb/commit/97dc214bc8c3f62a3bd0f81f585de1194d20c37e))
* add the Vue frontend skeleton with translation checks and Playwright e2e ([#39](https://github.com/polandy/honeycomb/issues/39)) ([db2c344](https://github.com/polandy/honeycomb/commit/db2c34481958315520ba723b51cdcf62a065ab6d))
* apply the owner review of 2026-11-10 (sidecars, shared folders, per-user view state) ([#65](https://github.com/polandy/honeycomb/issues/65)) ([1582607](https://github.com/polandy/honeycomb/commit/1582607e284646d68bc3d54b1807fdbf4ba30425))
* **brand:** add logo, app icon and Nextcloud icons for the framed pair ([#2](https://github.com/polandy/honeycomb/issues/2)) ([7311787](https://github.com/polandy/honeycomb/commit/73117876c78a1f19d2baca03df61864c43346249))
* **decisions:** remove rows of files deleted for good and of deleted users ([#76](https://github.com/polandy/honeycomb/issues/76)) ([5bdfe94](https://github.com/polandy/honeycomb/commit/5bdfe943ed7eacb1f1f42dd344430a26f951eb8f))
* **decisions:** store decisions and resume positions per user ([#42](https://github.com/polandy/honeycomb/issues/42)) ([11f8ef6](https://github.com/polandy/honeycomb/commit/11f8ef6d8adcd88d88931ca4875b6d8ee46b01c5))
* **delete:** review rejects with rescue and delete with a summary and report ([#52](https://github.com/polandy/honeycomb/issues/52)) ([29848fb](https://github.com/polandy/honeycomb/commit/29848fbef5ddc17f4d59e253b3751102304bd80e))
* **dialogs:** show ConfirmDialog as a bottom sheet on a phone ([#77](https://github.com/polandy/honeycomb/issues/77)) ([ad899e1](https://github.com/polandy/honeycomb/commit/ad899e1a7699a59683d0011bfa58986ff05c70b5))
* **filters:** add the filter bar, scope, progress and sort ([#43](https://github.com/polandy/honeycomb/issues/43)) ([ae4cad7](https://github.com/polandy/honeycomb/commit/ae4cad7f7e84b2e8b69ca20d32b91eae56704d3f))
* **grid:** add the folder picker and the virtual-scrolling grid ([#41](https://github.com/polandy/honeycomb/issues/41)) ([d630058](https://github.com/polandy/honeycomb/commit/d630058778935bfe0b716dce812216b4363610d3))
* **grid:** drag to select a range after a long-press, with auto-scroll ([#106](https://github.com/polandy/honeycomb/issues/106)) ([be730d2](https://github.com/polandy/honeycomb/commit/be730d22ac286465a43400c9832adf2f01c1297a))
* **grid:** drop the pair badge on a complete pair ([#131](https://github.com/polandy/honeycomb/issues/131)) ([c3083f5](https://github.com/polandy/honeycomb/commit/c3083f595d24ce321ef79d9dbc9e3c688491cf98))
* **grid:** make the toolbar count badges neutral, primary only while pressed ([#93](https://github.com/polandy/honeycomb/issues/93)) ([e7c988e](https://github.com/polandy/honeycomb/commit/e7c988e4cf3771d52d52d0f2368f98a29febe500))
* **grid:** name the toolbar progress's scope while the filters hide photos ([#130](https://github.com/polandy/honeycomb/issues/130)) ([3a73a8d](https://github.com/polandy/honeycomb/commit/3a73a8d7af4020afd55b42564c34ae4bffb607a4))
* **grid:** replace the scope control with a combinable flag filter ([#99](https://github.com/polandy/honeycomb/issues/99)) ([3a22f0b](https://github.com/polandy/honeycomb/commit/3a22f0bc671318bd28f7a4b520b9c35af5e13f7a))
* **grid:** separate view options from actions in the More menu and close it on an action (UX M7) ([#135](https://github.com/polandy/honeycomb/issues/135)) ([438eb50](https://github.com/polandy/honeycomb/commit/438eb50a7fb9e14637fe6b3804330a1094ebe93e))
* **grid:** show a notice for each ambiguous base name of a folder (LISTING-002.11) ([#70](https://github.com/polandy/honeycomb/issues/70)) ([fba1428](https://github.com/polandy/honeycomb/commit/fba1428d47fb1cf8be212017684a99714a7115a2))
* **grid:** show skeleton tiles while the listing and thumbnails arrive ([#80](https://github.com/polandy/honeycomb/issues/80)) ([dc89e11](https://github.com/polandy/honeycomb/commit/dc89e11b170c677d9aa3d2fc3f8d8bfc5966d151))
* **grid:** slim the toolbar, Review rejects and Compare series in More below 900 px ([#129](https://github.com/polandy/honeycomb/issues/129)) ([cb358d6](https://github.com/polandy/honeycomb/commit/cb358d6a4f9e3685be9285fc1d95acc8d89882fa))
* **images:** serve preview tiers under immutable URLs and warm them in the background ([#40](https://github.com/polandy/honeycomb/issues/40)) ([d87ae54](https://github.com/polandy/honeycomb/commit/d87ae54fc7d696a6c899bc5c66fa7de022579dd6))
* **keys:** one shared key map with undo, redo and the shortcut sheet ([#50](https://github.com/polandy/honeycomb/issues/50)) ([cb13605](https://github.com/polandy/honeycomb/commit/cb136050906895b2e1ee8655dcc5ddb3f8b51308))
* **listing:** list a folder set's files as flat entries from the file cache ([#37](https://github.com/polandy/honeycomb/issues/37)) ([f589b17](https://github.com/polandy/honeycomb/commit/f589b170394da51cbcbd548c0d7084aa2f740c9e))
* **listing:** list, serve and preview .CR3 and .SRW files by their extension ([#96](https://github.com/polandy/honeycomb/issues/96)) ([ab64a9d](https://github.com/polandy/honeycomb/commit/ab64a9d1905a9e67da30b962f01f3f07ec51c4b8))
* **loupe:** add a fullscreen button, shown only where the browser can ([#102](https://github.com/polandy/honeycomb/issues/102)) ([9d432a1](https://github.com/polandy/honeycomb/commit/9d432a1a3a2b00bd24bbb25bf1b468db8a368a60))
* **loupe:** compact the info panel without the preloading section (UX M6) ([#134](https://github.com/polandy/honeycomb/issues/134)) ([468b3e9](https://github.com/polandy/honeycomb/commit/468b3e92594bbe8cbe69fb692594a576f7dde4d7))
* **loupe:** decide in the loupe with flag buttons, swipes, auto-advance and an undo toast ([#49](https://github.com/polandy/honeycomb/issues/49)) ([4782bb3](https://github.com/polandy/honeycomb/commit/4782bb3b59ef5f18f65714c94a59687c057dc030))
* **loupe:** full-screen loupe with paging, zoom, prefetch and panels ([#45](https://github.com/polandy/honeycomb/issues/45)) ([60c0e9d](https://github.com/polandy/honeycomb/commit/60c0e9dd2ce598da380513c9d77346619b0827f5))
* **loupe:** Lightroom-like filmstrip, pinnable filmstrip and rating row ([#105](https://github.com/polandy/honeycomb/issues/105)) ([34b58bb](https://github.com/polandy/honeycomb/commit/34b58bba90c97a2cdaf261a9fd6faa2684e70482))
* **loupe:** order the gesture guide by pointer type (UX M8) ([#137](https://github.com/polandy/honeycomb/issues/137)) ([ac29b79](https://github.com/polandy/honeycomb/commit/ac29b7933bcdf9e87c1d9d82c928b083d1131950))
* **loupe:** show the gesture guide on the first loupe opening ([#47](https://github.com/polandy/honeycomb/issues/47)) ([f512147](https://github.com/polandy/honeycomb/commit/f5121476e87a8a68fe4cd4dd33f89263dc7a8592))
* **loupe:** show the Nextcloud navigation above the loupe by a toggle ([#46](https://github.com/polandy/honeycomb/issues/46)) ([5d9aedc](https://github.com/polandy/honeycomb/commit/5d9aedcb9f09d9c7463df18be7742468e354bb70))
* **mockup:** add a settings entry that shows the gesture guide again ([#90](https://github.com/polandy/honeycomb/issues/90)) ([3b2ceb7](https://github.com/polandy/honeycomb/commit/3b2ceb7bee16cfc3b880ce2b521fdf1fbe69e5fe))
* **mockup:** fit *Pick this, reject the rest* on two lines in the phone series compare ([#82](https://github.com/polandy/honeycomb/issues/82)) ([66b4846](https://github.com/polandy/honeycomb/commit/66b48464d26698ae9fa0e27af501f1c023f98b12))
* **mockup:** hold the undo toast while it has focus or is pressed ([#85](https://github.com/polandy/honeycomb/issues/85)) ([e719e36](https://github.com/polandy/honeycomb/commit/e719e366d2a2b163538590ad76f86a03ebee122b))
* **mockup:** make the app bar light in the light theme ([#94](https://github.com/polandy/honeycomb/issues/94)) ([13ca58a](https://github.com/polandy/honeycomb/commit/13ca58a591e929ce46f3f6842ab6a1a91a15e9d3))
* **mockup:** make the toolbar count badges neutral, honey only while pressed ([#92](https://github.com/polandy/honeycomb/issues/92)) ([c90f067](https://github.com/polandy/honeycomb/commit/c90f067e10c33ba06bf5b27a9dc9fff97c02b8a7))
* **mockup:** name the active scope at phone width ([#81](https://github.com/polandy/honeycomb/issues/81)) ([4e2a35e](https://github.com/polandy/honeycomb/commit/4e2a35e487085dfd680dc619315bc55422ac024e))
* **mockup:** stop dimming the photo in filmstrip and grid tile states ([#87](https://github.com/polandy/honeycomb/issues/87)) ([20f90f1](https://github.com/polandy/honeycomb/commit/20f90f150c7a486fde9859c2d40a3eccdf8812b9))
* **move:** carry decision rows over to the new file id after a move across storages ([#75](https://github.com/polandy/honeycomb/issues/75)) ([d66c110](https://github.com/polandy/honeycomb/commit/d66c110f4e506b5fc92968638c7971c6b6713301))
* **move:** move dialog and move summary with targets, conflicts and undo (M7.3) ([#64](https://github.com/polandy/honeycomb/issues/64)) ([dece1d9](https://github.com/polandy/honeycomb/commit/dece1d976082314ae156c86d986232970de02c3d))
* **move:** move whole pictures with conflict handling, rollback and undo (M7.2) ([#63](https://github.com/polandy/honeycomb/issues/63)) ([3e33ac7](https://github.com/polandy/honeycomb/commit/3e33ac7efd9b383a53a22fefe3fb0843169b40e9))
* **name-template:** parse, render, sanitise and suffix name templates ([#62](https://github.com/polandy/honeycomb/issues/62)) ([65a3d9d](https://github.com/polandy/honeycomb/commit/65a3d9df69f148608b9a45179d9724334349eaf3))
* **navigation:** close the navigation after a tap on a narrow screen (DECISIONS-002.12) ([#69](https://github.com/polandy/honeycomb/issues/69)) ([370abbb](https://github.com/polandy/honeycomb/commit/370abbbbc272ffc834ef39172dc4aa86abc58e6a))
* **pairing:** group listing entries into pictures in TypeScript ([#38](https://github.com/polandy/honeycomb/issues/38)) ([2ba6300](https://github.com/polandy/honeycomb/commit/2ba6300d6699cc31d507c5939d420f285913adb3))
* **previews:** render the tiers right after the listing, a few requests at a time ([#107](https://github.com/polandy/honeycomb/issues/107)) ([84c39ad](https://github.com/polandy/honeycomb/commit/84c39adb854ffa96f31ee19d6d72e2042e8b608e))
* **recent:** list recent folder sets in the navigation and the folder picker ([#68](https://github.com/polandy/honeycomb/issues/68)) ([1ad6caa](https://github.com/polandy/honeycomb/commit/1ad6caad5c48027eb8c8be1a693dcf3e385775cd))
* **resume:** close the resume toast when the user opens a photo, decides or scrolls ([#132](https://github.com/polandy/honeycomb/issues/132)) ([10378ba](https://github.com/polandy/honeycomb/commit/10378ba20be4a89b075516f74894d5e6e470825c))
* **resume:** save the resume position while culling and offer to continue there (DECISIONS-002.7) ([#67](https://github.com/polandy/honeycomb/issues/67)) ([530b6eb](https://github.com/polandy/honeycomb/commit/530b6eb52711ca6776a66e5c2ab925165991347c))
* **selection:** add selection mode and bulk rate, label, flag and Keep RAW ([#44](https://github.com/polandy/honeycomb/issues/44)) ([3b4d9d4](https://github.com/polandy/honeycomb/commit/3b4d9d425f6accab1407277d76e647438ec1a80f))
* **series:** compare a series side by side and pick the rest in one step ([#60](https://github.com/polandy/honeycomb/issues/60)) ([0d6805e](https://github.com/polandy/honeycomb/commit/0d6805e7de7567179c741e92b898e5d7904829f1))
* **series:** compare the images, not only the capture time ([#117](https://github.com/polandy/honeycomb/issues/117)) ([737ccb7](https://github.com/polandy/honeycomb/commit/737ccb762d36c5eb807c67fec009698a6ebf9c3f))
* **series:** one primary button and photos filling the series compare (UX M5) ([#133](https://github.com/polandy/honeycomb/issues/133)) ([f4cdd3a](https://github.com/polandy/honeycomb/commit/f4cdd3a5479a59181ea408d9e91df3e02489f7cd))
* **series:** open a series fullscreen in the series viewer and badge its tiles ([#61](https://github.com/polandy/honeycomb/issues/61)) ([f31db01](https://github.com/polandy/honeycomb/commit/f31db014615591611bafa5e5aec6d5ca48e2cc1b))
* **settings:** name template setting with presets, live preview and favourite targets (M7.4) ([#66](https://github.com/polandy/honeycomb/issues/66)) ([9c2486e](https://github.com/polandy/honeycomb/commit/9c2486e76bbaf9bab2b07d8b5ca12b028b4f030d))
* **settings:** per-user settings for pairing, singles, gestures, flag buttons and vi keys ([#54](https://github.com/polandy/honeycomb/issues/54)) ([fa8ef35](https://github.com/polandy/honeycomb/commit/fa8ef35cff2dcca78b6422d31126d4cba3d559c7))
* **settings:** show the gesture guide again from the settings ([#91](https://github.com/polandy/honeycomb/issues/91)) ([5803ff3](https://github.com/polandy/honeycomb/commit/5803ff37957b0cd68eac98ea045e22553959dce4))
* **tags:** filter the grid by tags and show the tag count on tiles ([#125](https://github.com/polandy/honeycomb/issues/125)) ([1625a75](https://github.com/polandy/honeycomb/commit/1625a75bdfbce6a1382be0ac6d57daf1b24e535b))
* **tags:** list the tags and where they are written in the loupe's info panel ([#126](https://github.com/polandy/honeycomb/issues/126)) ([55c84b0](https://github.com/polandy/honeycomb/commit/55c84b014cfb7b578743307e9002b2cc518e5283))
* **tags:** read and write tags in digiKam's sidecar fields ([#118](https://github.com/polandy/honeycomb/issues/118)) ([960d41f](https://github.com/polandy/honeycomb/commit/960d41f1df8abaf8862268da75d8b3c58ac4b2eb))
* **tags:** store tags per file id and user, with the tag list ([#119](https://github.com/polandy/honeycomb/issues/119)) ([6dfc942](https://github.com/polandy/honeycomb/commit/6dfc9420cb54019cfcbe09a60ea59d66023d3e42))
* **tags:** tag entry with autocomplete, bulk tagging and undo ([#124](https://github.com/polandy/honeycomb/issues/124)) ([508eca0](https://github.com/polandy/honeycomb/commit/508eca04889372f6f73901245ea2f8a43efcad8b))
* **tags:** take sidecar tags over and write tag changes through ([#121](https://github.com/polandy/honeycomb/issues/121)) ([5804153](https://github.com/polandy/honeycomb/commit/5804153c9523b6fe982c909ed0d2780f2dfa69df))
* **tags:** take tags over from a JPEG's embedded XMP ([#123](https://github.com/polandy/honeycomb/issues/123)) ([bc364c4](https://github.com/polandy/honeycomb/commit/bc364c4a708ff40deda10116de719392647701a8))
* **toast:** hold the toast while it has focus or is pressed ([#86](https://github.com/polandy/honeycomb/issues/86)) ([9d95f45](https://github.com/polandy/honeycomb/commit/9d95f45d10ade117b02c0212ec0f3b4950cc9f3d))
* **tooltip:** show a shared tooltip on the icon-only controls ([#78](https://github.com/polandy/honeycomb/issues/78)) ([c008ad0](https://github.com/polandy/honeycomb/commit/c008ad079daad88118e1846b01f2f14f55b3cbfe))
* **trash:** move whole pictures into the trash bin with a per-file report ([#51](https://github.com/polandy/honeycomb/issues/51)) ([b11f3b6](https://github.com/polandy/honeycomb/commit/b11f3b6eba7ab14a3ebf9767c206d341ff71c765))
* **trash:** remove the RAWs of a view with a summary and Keep RAW toggles ([#53](https://github.com/polandy/honeycomb/issues/53)) ([596abe4](https://github.com/polandy/honeycomb/commit/596abe4c93386006a7140052ab10117a08c75274))
* **xmp:** read and save sidecars through checked endpoints ([#58](https://github.com/polandy/honeycomb/issues/58)) ([f3272cb](https://github.com/polandy/honeycomb/commit/f3272cbffe80a9895d5c8c1b6b9a70ec7219d441))
* **xmp:** read, map, merge and write XMP sidecars in a pure module ([#57](https://github.com/polandy/honeycomb/issues/57)) ([93923cb](https://github.com/polandy/honeycomb/commit/93923cb102f3c40ccf4c7e7b723468542b12e437))
* **xmp:** take over and write through sidecars in the cull ([#59](https://github.com/polandy/honeycomb/issues/59)) ([9b36350](https://github.com/polandy/honeycomb/commit/9b3635050fe20a1bbe1cb6e5e2c9bfae9f97461a))


### Bug Fixes

* **ci:** drain stdin when exempting release-please pull requests from the spec trailers check ([#128](https://github.com/polandy/honeycomb/issues/128)) ([275be94](https://github.com/polandy/honeycomb/commit/275be948d39e0aa2be6c5c331cdb0cf8f8f3a567))
* **ci:** exempt release-please pull requests from the spec trailers check ([#122](https://github.com/polandy/honeycomb/issues/122)) ([9c19325](https://github.com/polandy/honeycomb/commit/9c19325916c3ce512da065c2edbed41d58181607))
* **decisions:** save again when a concurrent save of the same file wins the insert ([#98](https://github.com/polandy/honeycomb/issues/98)) ([1324194](https://github.com/polandy/honeycomb/commit/13241941e467ccb3d55d6bedd38033034bdfe11e))
* **flags:** fill a pressed pick and reject with readable app colours ([#110](https://github.com/polandy/honeycomb/issues/110)) ([af91cd8](https://github.com/polandy/honeycomb/commit/af91cd87ab461cfe6b435435b8218d1c2a76bc2b))
* **grid:** compact the toolbar and count the progress over the filtered pictures ([#104](https://github.com/polandy/honeycomb/issues/104)) ([11b6d10](https://github.com/polandy/honeycomb/commit/11b6d105c59ff1b925f7db7658a1040f5c8af29c))
* **grid:** put a tile's marks on one dark bottom shade ([#111](https://github.com/polandy/honeycomb/issues/111)) ([6c7db78](https://github.com/polandy/honeycomb/commit/6c7db782928b4ec6d052b3b0f9cde6c789c4b791))
* **loupe:** act on the owner's iPad feedback of 2026-11-12 ([#115](https://github.com/polandy/honeycomb/issues/115)) ([f29b3e7](https://github.com/polandy/honeycomb/commit/f29b3e7a6a2fca3983be66b15281d8b502545e09))
* **loupe:** draw the title row's zoom, move, info and fullscreen as icon buttons ([#112](https://github.com/polandy/honeycomb/issues/112)) ([bab2aea](https://github.com/polandy/honeycomb/commit/bab2aeae48d4342898b4bbac93bb5921cf534f36))
* **loupe:** fit the photo between the title row and a pinned filmstrip (H5) ([#114](https://github.com/polandy/honeycomb/issues/114)) ([698e4fc](https://github.com/polandy/honeycomb/commit/698e4fc3080425e74f9a44d0c0013e68e4f50c6f))
* **loupe:** hint the swipe, pin the filmstrip at the strip, fill Unflag ([#116](https://github.com/polandy/honeycomb/issues/116)) ([bb345a7](https://github.com/polandy/honeycomb/commit/bb345a70b09cf7657c93af73ab0ea52096fe1edc))
* **loupe:** open the info panel as a bottom sheet on a phone ([#113](https://github.com/polandy/honeycomb/issues/113)) ([5ebb504](https://github.com/polandy/honeycomb/commit/5ebb504d862d3d0a4ce99f4b3cda1904bc1dec4d))
* **loupe:** show every filmstrip photo at full opacity ([#89](https://github.com/polandy/honeycomb/issues/89)) ([b293b6a](https://github.com/polandy/honeycomb/commit/b293b6a9b8c8a651eb449b6b889940e7f4648be1))
* **loupe:** show exactly one photo in view, a rotated one upright ([#101](https://github.com/polandy/honeycomb/issues/101)) ([c09bb62](https://github.com/polandy/honeycomb/commit/c09bb622a486bc77de47a301ffbec8c21a6f033b))
* **mockup:** open the loupe on a tap on iPad and align the scope control ([#20](https://github.com/polandy/honeycomb/issues/20)) ([ca97e6c](https://github.com/polandy/honeycomb/commit/ca97e6c34cd771bd8f88e4792458030f56e38dfd))
* **release:** bump 0.x versions and start at 0.1.0 ([#120](https://github.com/polandy/honeycomb/issues/120)) ([87164a8](https://github.com/polandy/honeycomb/commit/87164a8ef6751afdeb38889945f585e33f47f052))
* **series:** wrap Pick this, reject the rest to two lines in a phone compare card ([#83](https://github.com/polandy/honeycomb/issues/83)) ([c417d19](https://github.com/polandy/honeycomb/commit/c417d19036d859398ca090db06b7732e01269caa))


### Performance Improvements

* **grid:** load a few images at a time at core's preview sizes ([#103](https://github.com/polandy/honeycomb/issues/103)) ([1c0a90c](https://github.com/polandy/honeycomb/commit/1c0a90c6e866ab8a729bcefa558b36f4e3269466))
