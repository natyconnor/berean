# Changelog

## Unreleased


### Features

* From Memory only requires 100% on the last recall; earlier memory reps bank at 85%
* Reviewing verses show progress toward mastered instead of a full bar
* Review close-retries name the current interval and the stretch a perfect recall would earn
* Review summaries average every recitation, including a retry after a close first try

* Passage mode on eligible scope packs with a scaffolded rope and opt-in migration
* Pack creation walks type → scope or verses → name before create

### Bug Fixes

* Passage "Pick up after" cue uses the phrase before the retry verse, not the ending of the verse you are about to type
* Passage recall action row no longer shows a white bar under Continue / Check answer
* Pack scope chapter pickers start empty (whole book by default) and no longer clip selected chapter chips
* Scoped pack create again allows whole-book and multi-book scopes; passage memorize stays eligibility-gated
* Pack wizard keeps actions under the step content, right-aligned, with a capped chapter grid and clearer create tooltips
* Learn-as-a-passage copy says "not a list of individual verses"
* Passage practice after a miss no longer stacks a duplicate letter Starting hint on Guided/Challenge
* Passage learning starts at the first verse, prompts the next verse after Guided, and keeps the Mode Dock from covering bottom actions
* Soft-locked verses prompt a rolling pair connect after every new part from the second on
* Passage learning connects neighboring verses after Challenge and From Memory, not only after Guided attach
* Passage learning sections pack to about 5–8 verses and ignore ESV headings
* Soft-lock copy says the verse is down for the day
* Pack wizard actions sit under the step content with clearer create icons
* Passage sessions warm up with practiced verses before new learning, with optional practice after verses are done for the day

## [1.34.1](https://github.com/natyconnor/berean/compare/v1.34.0...v1.34.1) (2027-01-02)


### Bug Fixes

* let search engines fetch the sitemap ([875c620](https://github.com/natyconnor/berean/commit/875c620c753b7e655c77c765d78675c0997e42c0))
* let search engines fetch the sitemap ([#696](https://github.com/natyconnor/berean/issues/696)) ([a6de1b5](https://github.com/natyconnor/berean/commit/a6de1b574286c5b2675d4639de5ed35e2bbc9a95))

## [1.34.0](https://github.com/natyconnor/berean/compare/v1.33.0...v1.34.0) (2027-01-02)


### Features

* add a sample chapter people can try without an account ([79dd36c](https://github.com/natyconnor/berean/commit/79dd36c8849f63890e61d90f1dd240c59512bac8))
* add lamp light and larger screenshots to the home page ([18b7b8e](https://github.com/natyconnor/berean/commit/18b7b8e71e703b7d650d22bfc287db8c60df738b))
* describe Berean on the home page and add a sample chapter ([#695](https://github.com/natyconnor/berean/issues/695)) ([18affc5](https://github.com/natyconnor/berean/commit/18affc5cc82634f9037d5867321b3da182bf079c))
* describe Berean on the home page, for visitors and search engines ([7abe91a](https://github.com/natyconnor/berean/commit/7abe91a9969ba33dcd1661f79636950aacf8aa69))
* say on the home page that Berean is made for larger screens ([2f6dda6](https://github.com/natyconnor/berean/commit/2f6dda6ad166747bdf5614dca366ce49f9ca3b81))


### Bug Fixes

* let the home page about arrow receive clicks ([3e06f6f](https://github.com/natyconnor/berean/commit/3e06f6f5d4e58eb27d3d437feb30aeac06b59ce4))
* remove Focus mode from the reader ([#689](https://github.com/natyconnor/berean/issues/689)) ([d6625e3](https://github.com/natyconnor/berean/commit/d6625e307ddbbde25883ca3bcd354dfd7a2794ed))

## [1.33.0](https://github.com/natyconnor/berean/compare/v1.32.1...v1.33.0) (2026-12-31)


### Features

* add private admin stats page ([#691](https://github.com/natyconnor/berean/issues/691)) ([ffc8925](https://github.com/natyconnor/berean/commit/ffc89256f3ea1b580a63073bb64af528e5b2e1ab))
* cap Year in Review ESV loading to 1–3 chapters ([#688](https://github.com/natyconnor/berean/issues/688)) ([11db0d1](https://github.com/natyconnor/berean/commit/11db0d1dbe07e5db2d1b73f90bf0b1aef05b0bf8))
* **pwa:** make Berean installable and suggest Add to Home Screen on iPad ([#428](https://github.com/natyconnor/berean/issues/428)) ([792790a](https://github.com/natyconnor/berean/commit/792790a4b555489719d23a0a74f51c26e51195a6))

## [1.32.1](https://github.com/natyconnor/berean/compare/v1.32.0...v1.32.1) (2026-12-30)


### Bug Fixes

* say everything the app stores in the privacy policy ([#682](https://github.com/natyconnor/berean/issues/682)) ([5f15db9](https://github.com/natyconnor/berean/commit/5f15db9dd8dd7eec5769da003da0971ffd13912b))
* say so in the popover when a heart can't be saved ([#681](https://github.com/natyconnor/berean/issues/681)) ([b6153ee](https://github.com/natyconnor/berean/commit/b6153ee7588c0412a3d89f8c6d8f48b3cc1c1359))

## [1.32.0](https://github.com/natyconnor/berean/compare/v1.31.1...v1.32.0) (2026-12-30)


### Features

* require 3 of 12 slides for a Year in Review ([#664](https://github.com/natyconnor/berean/issues/664)) ([1294dc7](https://github.com/natyconnor/berean/commit/1294dc76983601f5ba985262e58df2d440a523ec))


### Bug Fixes

* delete large accounts in batches ([#668](https://github.com/natyconnor/berean/issues/668)) ([7971590](https://github.com/natyconnor/berean/commit/7971590d43f81aa84c38b2de2c8ced10dc784ad9))
* keep fast typing in a note from hitting React's update limit ([#675](https://github.com/natyconnor/berean/issues/675)) ([f021b58](https://github.com/natyconnor/berean/commit/f021b58b06554164a78d757593c7c47f02310a08))
* leave due verses out of Practice ([#674](https://github.com/natyconnor/berean/issues/674)) ([bd3565a](https://github.com/natyconnor/berean/commit/bd3565ad2e95d94f8b830dcfb25fcd77bc8ae03d))
* past Year in Review recaps use that year's progress ([#669](https://github.com/natyconnor/berean/issues/669)) ([3005a37](https://github.com/natyconnor/berean/commit/3005a37f602cde5e38e2c9c29a9d63871e3102ec))
* Settings save errors, a stuck refresher button and a needless prompt ([#670](https://github.com/natyconnor/berean/issues/670)) ([e4b5bd7](https://github.com/natyconnor/berean/commit/e4b5bd76007b7dd781f0af976f49134005b0f40e))

## [1.31.1](https://github.com/natyconnor/berean/compare/v1.31.0...v1.31.1) (2026-12-29)


### Bug Fixes

* a dozen small bugs on the memory screens ([#646](https://github.com/natyconnor/berean/issues/646)) ([ba44c95](https://github.com/natyconnor/berean/commit/ba44c95199e96bd3b02e6ec08f5a07f38b6a860e))
* require a setting before the sample data tools run ([#642](https://github.com/natyconnor/berean/issues/642)) ([806a9d0](https://github.com/natyconnor/berean/commit/806a9d05c21da2c5e52722f7f378d38ece5dc3bf))
* review message after one verse or pack, and passages opening early ([#649](https://github.com/natyconnor/berean/issues/649)) ([608c8ae](https://github.com/natyconnor/berean/commit/608c8ae9cc3cdfa2c51f9d10a9026ea6994169f4))
* six small bugs in memory practice ([#647](https://github.com/natyconnor/berean/issues/647)) ([8b6e2f6](https://github.com/natyconnor/berean/commit/8b6e2f65e1bef9ece873b49fb3d302d5e9767b73))
* Teach card saves in one step, and three Year in Review bugs ([#645](https://github.com/natyconnor/berean/issues/645)) ([d8131d2](https://github.com/natyconnor/berean/commit/d8131d2645902198971a00f1a7b1a49806793486))
* two bugs that needed database indexes ([#643](https://github.com/natyconnor/berean/issues/643)) ([f2105fe](https://github.com/natyconnor/berean/commit/f2105fe76badc457cb84edacc5019baa348ac182))

## [1.31.0](https://github.com/natyconnor/berean/compare/v1.30.5...v1.31.0) (2026-12-29)


### Features

* **year-in-review:** open Year in Review fullscreen edge-to-edge ([#615](https://github.com/natyconnor/berean/issues/615)) ([e53a29d](https://github.com/natyconnor/berean/commit/e53a29d67996d4e860b9ec72aa620ffc73310744))


### Bug Fixes

* **deps:** bump the production-dependencies group with 4 updates ([#641](https://github.com/natyconnor/berean/issues/641)) ([3e8f7ad](https://github.com/natyconnor/berean/commit/3e8f7ad98a811100ec585211228b9f5c2cd38544))
* five Memory bugs ([#631](https://github.com/natyconnor/berean/issues/631)) ([4cf0431](https://github.com/natyconnor/berean/commit/4cf0431ea08d588218882681f504aad9d18aa91a))
* five reader and search bugs ([#630](https://github.com/natyconnor/berean/issues/630)) ([1ce54ac](https://github.com/natyconnor/berean/commit/1ce54ac8b2aefde11a4d443c9888e64201f32851))
* keep reviews and typed answers through queue jumps, reloads and midnight ([#632](https://github.com/natyconnor/berean/issues/632)) ([856a07b](https://github.com/natyconnor/berean/commit/856a07b40c6ea54719f3d671edefb525d5a916f3))
* keep Year in Review ranking bars in their rows ([#627](https://github.com/natyconnor/berean/issues/627)) ([8ebc028](https://github.com/natyconnor/berean/commit/8ebc0289d65994ad96bfa056a5a972565cb5e3d4))
* save a new note and its verse in one step ([#639](https://github.com/natyconnor/berean/issues/639)) ([f90797d](https://github.com/natyconnor/berean/commit/f90797d8723ef97a55b1186fa0d2c443bd73d94f))
* small bugs in search, pasting, verse clicks, Teach and account deletion ([#628](https://github.com/natyconnor/berean/issues/628)) ([3488fdd](https://github.com/natyconnor/berean/commit/3488fddd80075054c29de915692d26e0c1a3c405))
* small note draft, editor, reader and hint bugs ([#638](https://github.com/natyconnor/berean/issues/638)) ([e89dc7f](https://github.com/natyconnor/berean/commit/e89dc7f77f487a11942a98dc4c8449b9cacd358e))
* small reader, navigation, tag and import bugs ([#636](https://github.com/natyconnor/berean/issues/636)) ([1143cfc](https://github.com/natyconnor/berean/commit/1143cfc59e3d2d76b3cf0f6dd9742209270b6fe7))
* small seed, scripture text, desktop and tooling bugs ([#637](https://github.com/natyconnor/berean/issues/637)) ([2c56156](https://github.com/natyconnor/berean/commit/2c5615604355c4a2c6e1092af5fa5c8c5287d9d7))
* small Study and Year in Review bugs ([#635](https://github.com/natyconnor/berean/issues/635)) ([d523a19](https://github.com/natyconnor/berean/commit/d523a1970fac3681f9cccef9a9b3cde4d79c387b))
* stop drafts, tabs and new verses getting lost ([#616](https://github.com/natyconnor/berean/issues/616)) ([d745d00](https://github.com/natyconnor/berean/commit/d745d00cbbe23ab4e6b6433b87c5fbb78326f04d))
* tag search, whole-chapter Study notes and failed desktop updates ([#634](https://github.com/natyconnor/berean/issues/634)) ([b074e57](https://github.com/natyconnor/berean/commit/b074e57655902124feaa822ce3f2f2c29bbe8e71))
* three Year in Review bugs ([#633](https://github.com/natyconnor/berean/issues/633)) ([d752579](https://github.com/natyconnor/berean/commit/d7525793a0035bb6751ba863498ded6237276533))


### Performance Improvements

* find local midnights with far fewer date lookups ([#609](https://github.com/natyconnor/berean/issues/609)) ([befdaf7](https://github.com/natyconnor/berean/commit/befdaf77b284fa4963fe8a73f63c9242bc228bce))
* load chapters faster ([#600](https://github.com/natyconnor/berean/issues/600)) ([1de4d30](https://github.com/natyconnor/berean/commit/1de4d308f6f37e06562521a0c0370a4e325e2152))

## [1.30.5](https://github.com/natyconnor/berean/compare/v1.30.4...v1.30.5) (2026-12-25)


### Bug Fixes

* only show the new Memorize popover to existing users ([#593](https://github.com/natyconnor/berean/issues/593)) ([2f79ac6](https://github.com/natyconnor/berean/commit/2f79ac673b524bf1da6ac335896b9024a852fe7e))


### Performance Improvements

* make hovering, typing and the first visit much lighter ([#595](https://github.com/natyconnor/berean/issues/595)) ([c92d642](https://github.com/natyconnor/berean/commit/c92d6426c306336eae7847958f8900da3d17ad24))

## [1.30.4](https://github.com/natyconnor/berean/compare/v1.30.3...v1.30.4) (2026-12-25)


### Bug Fixes

* **deps-dev:** bump typescript-eslint from 8.76.0 to 8.77.0 in the development-dependencies group ([#586](https://github.com/natyconnor/berean/issues/586)) ([d38b5ce](https://github.com/natyconnor/berean/commit/d38b5ce8665b52ecba5b526360fa2c4d671f5c14))
* **deps:** bump the production-dependencies group across 1 directory with 3 updates ([#585](https://github.com/natyconnor/berean/issues/585)) ([07e1f91](https://github.com/natyconnor/berean/commit/07e1f917ade8cb96f0c4bccbe0064df2e3ac30ed))
* save a missed recital after the passage was finished on another device ([#590](https://github.com/natyconnor/berean/issues/590)) ([884b7c2](https://github.com/natyconnor/berean/commit/884b7c2fa87c344e6c760d2913513d8dc11eb198))


### Performance Improvements

* stop re-rendering every verse when hovering or typing in the reader ([#592](https://github.com/natyconnor/berean/issues/592)) ([5f9c91e](https://github.com/natyconnor/berean/commit/5f9c91eadeef50f2a2db9d9082894c981fa6a6fb))

## [1.30.3](https://github.com/natyconnor/berean/compare/v1.30.2...v1.30.3) (2026-12-25)


### Bug Fixes

* drop a held miss when you stop memorizing its verse ([#584](https://github.com/natyconnor/berean/issues/584)) ([b40ca61](https://github.com/natyconnor/berean/commit/b40ca61a0bc473a3e7f9b1683dd12c1382017544))
* show each verse once when passage notes overlap ([#571](https://github.com/natyconnor/berean/issues/571)) ([01715c8](https://github.com/natyconnor/berean/commit/01715c85c406cac350189251188f27ff2b0125f0))

## [1.30.2](https://github.com/natyconnor/berean/compare/v1.30.1...v1.30.2) (2026-12-24)


### Bug Fixes

* import notes with the same text on different verses ([#568](https://github.com/natyconnor/berean/issues/568)) ([d5dbf7a](https://github.com/natyconnor/berean/commit/d5dbf7a9803824ffc470a0218c2950a96041dd49))
* keep Year in Review letters private and dates on the day they happened ([#562](https://github.com/natyconnor/berean/issues/562)) ([4edf97c](https://github.com/natyconnor/berean/commit/4edf97c5a9de875a1a2a5d55f7caf932a1ed14a9))
* save pending tag colors, show failed practice saves, reject writes from deleted accounts ([#558](https://github.com/natyconnor/berean/issues/558)) ([32cccc4](https://github.com/natyconnor/berean/commit/32cccc4684c3235da73960700b3dd9b01e938d58))

## [1.30.1](https://github.com/natyconnor/berean/compare/v1.30.0...v1.30.1) (2026-12-24)


### Bug Fixes

* keep verse links when a note's range changes ([#555](https://github.com/natyconnor/berean/issues/555)) ([0f645d9](https://github.com/natyconnor/berean/commit/0f645d95c2567364776d12357670edd22072f334))
* list Year in Review years from nightly stats instead of scanning history ([#556](https://github.com/natyconnor/berean/issues/556)) ([680f4d4](https://github.com/natyconnor/berean/commit/680f4d4ec60d01282e6fafcca2787aae6cf4afc3))

## [1.30.0](https://github.com/natyconnor/berean/compare/v1.29.0...v1.30.0) (2026-12-24)


### Features

* launch Year in Review for eligible signed-in users ([#549](https://github.com/natyconnor/berean/issues/549)) ([35b231e](https://github.com/natyconnor/berean/commit/35b231e8ed10a64906de063d5a8bac158564ce7b))
* replace Year in Review hold card with time-to-learn and remove preview chrome ([#546](https://github.com/natyconnor/berean/issues/546)) ([#548](https://github.com/natyconnor/berean/issues/548)) ([bd6890e](https://github.com/natyconnor/berean/commit/bd6890e409dc1d406f19c8e6bf40feaf44dc7da5))


### Bug Fixes

* delete all user rows when an account is deleted ([#504](https://github.com/natyconnor/berean/issues/504)) ([#552](https://github.com/natyconnor/berean/issues/552)) ([c658919](https://github.com/natyconnor/berean/commit/c65891932ebef1db5a9912e1df5138586735b97e))
* **deps:** patch vulnerable web and desktop dependencies ([#553](https://github.com/natyconnor/berean/issues/553)) ([17bdf0c](https://github.com/natyconnor/berean/commit/17bdf0cf106a2060cc367870ef580ac2724de9dd))

## [1.29.0](https://github.com/natyconnor/berean/compare/v1.28.2...v1.29.0) (2026-12-22)


### Features

* add back/forward navigation and pinch zoom to the desktop app ([8e4f490](https://github.com/natyconnor/berean/commit/8e4f490c6e4de32dbb942702b03f2f51a70f7a32))
* add back/forward navigation and pinch zoom to the desktop app ([#532](https://github.com/natyconnor/berean/issues/532)) ([18a7170](https://github.com/natyconnor/berean/commit/18a7170c89f1a5846a9bfbc86fd4885e7948e37d))
* replace Compose/Read modes with Expand all and drag-to-open notes ([6032bf0](https://github.com/natyconnor/berean/commit/6032bf0bb75599bd98d15ec02d33085b76ba9231))
* replace Compose/Read modes with Expand all and drag-to-open notes ([#540](https://github.com/natyconnor/berean/issues/540)) ([31f1cd0](https://github.com/natyconnor/berean/commit/31f1cd0391f1b395cda4159a109bb750dd4fb30f))
* update memorization review spacing to 2+2 early reps and 30-day cap ([#541](https://github.com/natyconnor/berean/issues/541)) ([#542](https://github.com/natyconnor/berean/issues/542)) ([be3cb57](https://github.com/natyconnor/berean/commit/be3cb57be35b8ff99dca1bea1d4bfa7b3ee8a48f))


### Bug Fixes

* **deps-dev:** bump the development-dependencies group across 1 directory with 8 updates ([#538](https://github.com/natyconnor/berean/issues/538)) ([062c86f](https://github.com/natyconnor/berean/commit/062c86f294f5d8f53371f5c9854bc582a45d6175))
* **deps:** bump the production-dependencies group with 10 updates ([500420e](https://github.com/natyconnor/berean/commit/500420ed69ab43bf08412ce8ed2d9c1debc86f20))
* **deps:** bump the production-dependencies group with 10 updates ([#537](https://github.com/natyconnor/berean/issues/537)) ([c437e44](https://github.com/natyconnor/berean/commit/c437e440cc68d429766fa26b1297c89e9f5ebc94))
* keep dismissals and clock across pre-check-in reads ([#530](https://github.com/natyconnor/berean/issues/530) slice 2) ([e4759b4](https://github.com/natyconnor/berean/commit/e4759b4e98e180921b77a5d98532631dfc689cfd))
* keep today carry through an empty write on a shifted day ([#530](https://github.com/natyconnor/berean/issues/530) slice 2) ([6e71da7](https://github.com/natyconnor/berean/commit/6e71da74b36712d4f52391f0c00ac1fbae07f00b))
* note drafts and passage zone names ([#530](https://github.com/natyconnor/berean/issues/530) slice 3) ([b2b38c9](https://github.com/natyconnor/berean/commit/b2b38c90c2402f65f52297366f7d3a738e022588))
* note drafts and passage zone names ([#530](https://github.com/natyconnor/berean/issues/530) slice 3) ([#536](https://github.com/natyconnor/berean/issues/536)) ([c9b085c](https://github.com/natyconnor/berean/commit/c9b085c39120ae9835c3472d2a96203c44d21914))
* reading screens use the checked clock ([#530](https://github.com/natyconnor/berean/issues/530) slice 2) ([77e0d1b](https://github.com/natyconnor/berean/commit/77e0d1b3681580a01f2e9047b05b4255849a6b19))
* reading screens use the checked clock ([#530](https://github.com/natyconnor/berean/issues/530) slice 2) ([#534](https://github.com/natyconnor/berean/issues/534)) ([2a55c90](https://github.com/natyconnor/berean/commit/2a55c90e96ac625966bb40ab34373c37971650d6))
* restore Today carry after a pre-check-in mount on a shifted day ([#530](https://github.com/natyconnor/berean/issues/530) slice 2) ([f259bf0](https://github.com/natyconnor/berean/commit/f259bf0ad974925285a35f1824861eb62df40866))
* saves use server time ([#530](https://github.com/natyconnor/berean/issues/530) slice 1) ([3963796](https://github.com/natyconnor/berean/commit/3963796e5e8fa4715d6081e7dd37bcf317604fe8))
* saves use server time ([#530](https://github.com/natyconnor/berean/issues/530) slice 1) ([#531](https://github.com/natyconnor/berean/issues/531)) ([40f99a3](https://github.com/natyconnor/berean/commit/40f99a3bb54a61234e1f0550e6cedfdf92f3dc57))

## [1.28.2](https://github.com/natyconnor/berean/compare/v1.28.1...v1.28.2) (2026-12-18)


### Bug Fixes

* remove old per-zone practice tables and finish practice backfill ([#519](https://github.com/natyconnor/berean/issues/519) slice 3b) ([2c92bd0](https://github.com/natyconnor/berean/commit/2c92bd031bb18172ff578e706ff762878eda0b6d))
* remove old per-zone practice tables and finish practice backfill ([#519](https://github.com/natyconnor/berean/issues/519) slice 3b) ([#528](https://github.com/natyconnor/berean/issues/528)) ([05b9823](https://github.com/natyconnor/berean/commit/05b98239b557b3152ff58a43309da2cf42961f59))

## [1.28.1](https://github.com/natyconnor/berean/compare/v1.28.0...v1.28.1) (2026-12-16)


### Bug Fixes

* keep the space in one-chapter verse chips ([4148ed9](https://github.com/natyconnor/berean/commit/4148ed932e829e72ede9b3c10caaea95d357b552))
* keep the space in one-chapter verse chips ([#526](https://github.com/natyconnor/berean/issues/526)) ([4dc1b60](https://github.com/natyconnor/berean/commit/4dc1b6062bd4d927395c4a888f96e755034d7e2e))

## [1.28.0](https://github.com/natyconnor/berean/compare/v1.27.0...v1.28.0) (2026-12-16)


### Features

* backfill practice days and switch Progress reads ([#519](https://github.com/natyconnor/berean/issues/519) slice 2) ([#524](https://github.com/natyconnor/berean/issues/524)) ([32ab424](https://github.com/natyconnor/berean/commit/32ab4243d5b8f294e8ba88d166cfb3b034fbb714))
* stamp practice, notes and highlights with date and zone ([#519](https://github.com/natyconnor/berean/issues/519) slice 1) ([#521](https://github.com/natyconnor/berean/issues/521)) ([17a57f8](https://github.com/natyconnor/berean/commit/17a57f81b5be2f563fd63ed1679d0069a1b73826))

## [1.27.0](https://github.com/natyconnor/berean/compare/v1.26.4...v1.27.0) (2026-12-15)


### Features

* year in review preview behind a Labs flag ([#511](https://github.com/natyconnor/berean/issues/511)) ([c9d5db8](https://github.com/natyconnor/berean/commit/c9d5db8f1b93703837c14012197ab6e13e9f41ae))


### Bug Fixes

* **deps:** bump @convex-dev/auth from 0.0.98 to 0.0.100 ([#516](https://github.com/natyconnor/berean/issues/516)) ([516d540](https://github.com/natyconnor/berean/commit/516d540fc8aa95c56bb3ecc87b53946137f1eb32))
* drop the 1: from verse labels in one-chapter books ([#518](https://github.com/natyconnor/berean/issues/518)) ([5c6f772](https://github.com/natyconnor/berean/commit/5c6f772d0e8f91139b90abe9787cf0aa8e72e49c))

## [1.26.4](https://github.com/natyconnor/berean/compare/v1.26.3...v1.26.4) (2026-12-15)


### Bug Fixes

* Memory badge counts down during sessions again ([#509](https://github.com/natyconnor/berean/issues/509)) ([1845cb5](https://github.com/natyconnor/berean/commit/1845cb573af635b02e2aefcd55354db2fc830537))
* Only a fresh Enter or click moves on from a practice result ([#508](https://github.com/natyconnor/berean/issues/508)) ([92177be](https://github.com/natyconnor/berean/commit/92177bebaf78a46b4d558d8f618aa6789db0f301))
* passage practice counts toward your streak and heatmap ([#514](https://github.com/natyconnor/berean/issues/514)) ([38a3861](https://github.com/natyconnor/berean/commit/38a3861a551942aa00c68ceeba3540b94876a302))

## [1.26.3](https://github.com/natyconnor/berean/compare/v1.26.2...v1.26.3) (2026-12-10)


### Bug Fixes

* Escape closes @ passage suggestions and no double space after a pick ([#500](https://github.com/natyconnor/berean/issues/500)) ([bd104be](https://github.com/natyconnor/berean/commit/bd104be84158bcc21001fabbf1778662104c026e))

## [1.26.2](https://github.com/natyconnor/berean/compare/v1.26.1...v1.26.2) (2026-12-10)


### Bug Fixes

* open @ passage suggestions after punctuation ([#497](https://github.com/natyconnor/berean/issues/497)) ([95dc113](https://github.com/natyconnor/berean/commit/95dc113c95e3cf2183b07f530111ba0c4e18ea5d))

## [1.26.1](https://github.com/natyconnor/berean/compare/v1.26.0...v1.26.1) (2026-12-06)


### Bug Fixes

* Close gaps in how passage note editors open, reopen and close ([a043713](https://github.com/natyconnor/berean/commit/a0437133d310f27ab8e3785a08f7a62b98d74ebf))
* Close gaps in how passage note editors open, reopen and close ([#488](https://github.com/natyconnor/berean/issues/488)) ([961bb0c](https://github.com/natyconnor/berean/commit/961bb0cfd7ca5ba26ec517933f3f897b6907f7d3))
* Close the other device's editor unless it typed ([#489](https://github.com/natyconnor/berean/issues/489)) ([6cbe773](https://github.com/natyconnor/berean/commit/6cbe7732c75c1b0c751392ec5e9dece92ed6f16b))
* Count unified pack reviews in the activity heatmap ([#485](https://github.com/natyconnor/berean/issues/485)) ([3b58b6b](https://github.com/natyconnor/berean/commit/3b58b6bccf36b85740ebd4739b8899838da0da98))
* **deps-dev:** bump the development-dependencies group across 1 directory with 3 updates ([#460](https://github.com/natyconnor/berean/issues/460)) ([554fcc1](https://github.com/natyconnor/berean/commit/554fcc1a05e68459b6c4077879d252748eb8fda6))
* Show server error messages written for users in production ([#483](https://github.com/natyconnor/berean/issues/483)) ([e3ebe20](https://github.com/natyconnor/berean/commit/e3ebe208ee395525b9137556c6d0feb42d3463de))
* Sort a note's verse refs in Bible order ([#482](https://github.com/natyconnor/berean/issues/482)) ([3f7a99e](https://github.com/natyconnor/berean/commit/3f7a99e0feab75482eacd72549c62a81a2917a7a))

## [1.26.0](https://github.com/natyconnor/berean/compare/v1.25.1...v1.26.0) (2026-12-03)


### Features

* Autosave chapter-note drafts and show the chapter ring ([#474](https://github.com/natyconnor/berean/issues/474)) ([fe98b71](https://github.com/natyconnor/berean/commit/fe98b717cb9f3a57b88824af5198ff2316e3887e))
* Autosave unfinished notes as drafts ([#466](https://github.com/natyconnor/berean/issues/466)) ([8a09afb](https://github.com/natyconnor/berean/commit/8a09afb4c286976209705d6c1a7efbf78e0aa26d))
* Close stale auto-opened drafts without taking the cursor ([#473](https://github.com/natyconnor/berean/issues/473)) ([8ac2998](https://github.com/natyconnor/berean/commit/8ac299884469e9715a10eabdafc3fdc280923de2))
* Done button, one Cancel confirm, and save before close ([#469](https://github.com/natyconnor/berean/issues/469)) ([a64660d](https://github.com/natyconnor/berean/commit/a64660d9107a1598de453a1d5ec77f114ebb4771))
* Draft rings on verses, ranges, and the Edit pencil ([#471](https://github.com/natyconnor/berean/issues/471)) ([6e2576f](https://github.com/natyconnor/berean/commit/6e2576f09a0343d984800c4d987aa757fb9e305e))


### Bug Fixes

* Keep the Memorize button in Focus mode ([#468](https://github.com/natyconnor/berean/issues/468)) ([0f2826c](https://github.com/natyconnor/berean/commit/0f2826ccde66de435390eaac137ed3f91b861d62))
* Open the Learn step for a verse memorized late in a sitting ([#476](https://github.com/natyconnor/berean/issues/476)) ([5fdd02d](https://github.com/natyconnor/berean/commit/5fdd02d85bbd5394f713ecba47204c133ae975a5))
* Restore the gap between the note box and the tag row ([#477](https://github.com/natyconnor/berean/issues/477)) ([694f329](https://github.com/natyconnor/berean/commit/694f3299048ce32f645ec2e6ba6bdfec35ea1ec8))

## [1.25.1](https://github.com/natyconnor/berean/compare/v1.25.0...v1.25.1) (2026-12-02)


### Bug Fixes

* Let preview testers load a small sample set ([#353](https://github.com/natyconnor/berean/issues/353) Slice 1b) ([#455](https://github.com/natyconnor/berean/issues/455)) ([5911ae4](https://github.com/natyconnor/berean/commit/5911ae4967f6a4b18f93914398e1aa597778f70a))
* Use a theme well for the chapter Memorize button ([#463](https://github.com/natyconnor/berean/issues/463)) ([e5ef9fc](https://github.com/natyconnor/berean/commit/e5ef9fcec50500e9e05963b79dae85e5dc878e74))
* **web:** never ship an empty production build ID ([#457](https://github.com/natyconnor/berean/issues/457)) ([f39d9b9](https://github.com/natyconnor/berean/commit/f39d9b97125501980f82814f5f589041c9424f23))

## [1.25.0](https://github.com/natyconnor/berean/compare/v1.24.0...v1.25.0) (2026-11-26)


### Features

* Add Download for Mac, /download, and a Settings row ([f58b307](https://github.com/natyconnor/berean/commit/f58b3076feb59114ea04752b43ff88ac58487f2f))


### Bug Fixes

* **desktop:** Release the Mac app with release-please ([6141a16](https://github.com/natyconnor/berean/commit/6141a1689a6e3e7ad4025afea085ce178054dbdf))
* **desktop:** Release the Mac app with release-please ([b30b840](https://github.com/natyconnor/berean/commit/b30b840794bb59e38f142c6d99e8c7df23df10bd))
* Keep the website home page as a landing page with Enter Berean ([9d793e4](https://github.com/natyconnor/berean/commit/9d793e44d6eef60a4cbaf0cd287168b103a2ba4b))

## [1.24.0](https://github.com/natyconnor/berean/compare/v1.23.0...v1.24.0) (2026-11-26)


### Features

* Calm the Start something new rail and add a hearts page ([2cf6d6f](https://github.com/natyconnor/berean/commit/2cf6d6f1f599915a635415898244befa82d49584))


### Bug Fixes

* Calm the Start something new rail and add a hearts page ([6f0ece8](https://github.com/natyconnor/berean/commit/6f0ece836104d2c6b259249f068d620797765565))

## [1.23.0](https://github.com/natyconnor/berean/compare/v1.22.1...v1.23.0) (2026-11-25)


### Features

* **desktop:** open berean:// links to app routes ([#438](https://github.com/natyconnor/berean/issues/438)) ([22e1847](https://github.com/natyconnor/berean/commit/22e18479279818b9a8e517cbf641bc8f38397e2b))
* **desktop:** signed release build, self-update and release workflow ([#439](https://github.com/natyconnor/berean/issues/439)) ([5817dd5](https://github.com/natyconnor/berean/commit/5817dd53ca929efbcefed9f5f04f781aa0f08101))


### Bug Fixes

* Count tutorial notes from a per-user rollup row ([3a0f3a9](https://github.com/natyconnor/berean/commit/3a0f3a9ef9653eb16ea0be8a8d56fb9919d00394))
* Show an update arrow in the Mac app instead of a restart dialog ([3e6591e](https://github.com/natyconnor/berean/commit/3e6591e57913d6e8c7f05bcd76b534758c058a12))

## [1.22.1](https://github.com/natyconnor/berean/compare/v1.22.0...v1.22.1) (2026-11-24)


### Bug Fixes

* Full lower step after a slip, plus practice-only Practice more ([#435](https://github.com/natyconnor/berean/issues/435)) ([b27e731](https://github.com/natyconnor/berean/commit/b27e7318aa55a4b98987c59b5193933ad3745155))

## [1.22.0](https://github.com/natyconnor/berean/compare/v1.21.1...v1.22.0) (2026-11-24)


### Features

* **desktop:** add Mac desktop shell with browser sign-in ([#419](https://github.com/natyconnor/berean/issues/419)) ([58782e1](https://github.com/natyconnor/berean/commit/58782e19903fb6d3a0b8d11a1e02827fe58740cb))


### Bug Fixes

* **desktop:** check the shell in CI and accept the newer tab after Open browser again ([#427](https://github.com/natyconnor/berean/issues/427)) ([f4809a6](https://github.com/natyconnor/berean/commit/f4809a6390032c093c8528703967c3f13ae33883))
* Remove the Hearted tab from Go to passage ([#425](https://github.com/natyconnor/berean/issues/425)) ([4049485](https://github.com/natyconnor/berean/commit/4049485f0568e715f79a393415bcee9df23a01ed))

## [1.21.1](https://github.com/natyconnor/berean/compare/v1.21.0...v1.21.1) (2026-11-13)


### Bug Fixes

* Blank only the missed spots on Fix a tricky spot ([#409](https://github.com/natyconnor/berean/issues/409)) ([f26ce47](https://github.com/natyconnor/berean/commit/f26ce47e69a7e52df24a1f02567e9e9659e258ad))
* Keep the rail's group counts after a Today reload ([#406](https://github.com/natyconnor/berean/issues/406)) ([9a27f44](https://github.com/natyconnor/berean/commit/9a27f4462403bd356e519845f4cc6c5cf19507aa))
* Make the app's copy sound like a person wrote it ([#407](https://github.com/natyconnor/berean/issues/407)) ([764fe95](https://github.com/natyconnor/berean/commit/764fe954bfb522058eec448f2e5030479574bdf1))
* Quick fix placeholder says Type the missing words ([#411](https://github.com/natyconnor/berean/issues/411)) ([#412](https://github.com/natyconnor/berean/issues/412)) ([56014eb](https://github.com/natyconnor/berean/commit/56014eb5b464c70a4c8a48b88a245127189774c8))

## [1.21.0](https://github.com/natyconnor/berean/compare/v1.20.0...v1.21.0) (2026-11-12)


### Features

* Lighter first-letter hints on Refresh ([#372](https://github.com/natyconnor/berean/issues/372)) ([#374](https://github.com/natyconnor/berean/issues/374)) ([c0da2d4](https://github.com/natyconnor/berean/commit/c0da2d48712c74db9acb4d85f9512712fb25462b))


### Bug Fixes

* Count a 100% warm-up refresher as the warm-up ([#404](https://github.com/natyconnor/berean/issues/404)) ([58f61c2](https://github.com/natyconnor/berean/commit/58f61c2e78fa364b2d194605869c839f8c54aaed))
* Leave set-aside passages out of the due counts ([#399](https://github.com/natyconnor/berean/issues/399)) ([68a811d](https://github.com/natyconnor/berean/commit/68a811d3f92d172fc5fcab746edd5a074e76c125))
* Restart the warm-up when reloading mid-warm-up ([#387](https://github.com/natyconnor/berean/issues/387)) ([da4bffa](https://github.com/natyconnor/berean/commit/da4bffa8931bed86a8267271c028b44e87a7236e))
* Reveal step 1 when a refresher opens; start the next verse at the top ([#400](https://github.com/natyconnor/berean/issues/400)) ([277d07b](https://github.com/natyconnor/berean/commit/277d07b161b13afd41ed7e50b277603e153d5706))
* Say a lapsed summary row will be learned again ([#401](https://github.com/natyconnor/berean/issues/401)) ([de76082](https://github.com/natyconnor/berean/commit/de760825e592bc05d067ea4cd08bdc77e6293ef8))
* Scroll the next refresher step's label into view on Continue ([#384](https://github.com/natyconnor/berean/issues/384)) ([9dd62c2](https://github.com/natyconnor/berean/commit/9dd62c23919d48673abd779e3282473a75838834))
* Show the score on clean scheduled verse summary rows ([#376](https://github.com/natyconnor/berean/issues/376)) ([#385](https://github.com/natyconnor/berean/issues/385)) ([13a343e](https://github.com/natyconnor/berean/commit/13a343e7a1fc72b66d6ea9e7b9659ff40f8bb2e2))
* Use the verse's word count for every learned percent ([#402](https://github.com/natyconnor/berean/issues/402)) ([aae1c49](https://github.com/natyconnor/berean/commit/aae1c49ecdf4050caf6d9608ef970c48fe88a4af))
* Use Today's goal on the pack page ([#405](https://github.com/natyconnor/berean/issues/405)) ([31337b8](https://github.com/natyconnor/berean/commit/31337b877b01a8185214520aa5353c4c29e05133))

## [1.20.0](https://github.com/natyconnor/berean/compare/v1.19.1...v1.20.0) (2026-11-09)


### Features

* Memory: score reviews in four bands ([#346](https://github.com/natyconnor/berean/issues/346) S1) ([#347](https://github.com/natyconnor/berean/issues/347)) ([4917993](https://github.com/natyconnor/berean/commit/491799319bf40f961cf195389309538a3f6ee601))
* Memory: Start over for passages and pack rows ([#346](https://github.com/natyconnor/berean/issues/346) S3) ([#349](https://github.com/natyconnor/berean/issues/349)) ([cde5834](https://github.com/natyconnor/berean/commit/cde5834c5e80c25a5eb47c909574356667e69ef3))
* **memory:** pre-try refresher for a due Memorized verse ([#351](https://github.com/natyconnor/berean/issues/351)) ([64ba5fe](https://github.com/natyconnor/berean/commit/64ba5fedc1160e22675e3cae576d6b1de25dfacf))
* **memory:** quiet practice-only refresher pass copy ([#355](https://github.com/natyconnor/berean/issues/355)) ([dd925ea](https://github.com/natyconnor/berean/commit/dd925ead30e79109fad74154e76143b232e8bfe3))
* **memory:** show where a from-memory passage recall stops ([#356](https://github.com/natyconnor/berean/issues/356)) ([6da2f0b](https://github.com/natyconnor/berean/commit/6da2f0b8ae2a17eeddbf552c2149ca4623d3a689))
* S10: Refresh it first on stale Memorized verses ([#346](https://github.com/natyconnor/berean/issues/346)) ([#363](https://github.com/natyconnor/berean/issues/363)) ([3c20e76](https://github.com/natyconnor/berean/commit/3c20e7685a56db0ac8e1bccf4cf5b8b7c95bf43c))
* S12: passage Practice anytime and stale prompt ([#346](https://github.com/natyconnor/berean/issues/346)) ([#367](https://github.com/natyconnor/berean/issues/367)) ([111a579](https://github.com/natyconnor/berean/commit/111a579dd02ebe278fd20f3c14a62a4331fdcf58))
* S13: passage ••• Refresh and summary Refresh ([#346](https://github.com/natyconnor/berean/issues/346)) ([#368](https://github.com/natyconnor/berean/issues/368)) ([df2075c](https://github.com/natyconnor/berean/commit/df2075c0b537425b303d8b4f1de43882080ddf4e))
* S14: Learning passage ••• Refresh over the learned verses ([#346](https://github.com/natyconnor/berean/issues/346)) ([#373](https://github.com/natyconnor/berean/issues/373)) ([9d45fa8](https://github.com/natyconnor/berean/commit/9d45fa8259c339aa4d44d70e8738f256b0b6419b))
* S15: Learning-passage refreshers in warm-up and section recital ([#346](https://github.com/natyconnor/berean/issues/346)) ([#366](https://github.com/natyconnor/berean/issues/366)) ([415cb17](https://github.com/natyconnor/berean/commit/415cb179d008660846ac3ffa92dd03a2c9f4bebe))


### Bug Fixes

* **memory:** finish passage Review with a summary after Continue ([#359](https://github.com/natyconnor/berean/issues/359)) ([bacab3c](https://github.com/natyconnor/berean/commit/bacab3cb0a00029bcc04e0519592ac1f652b3008))
* **memory:** sync refresher progress display ([#358](https://github.com/natyconnor/berean/issues/358)) ([36a6fe8](https://github.com/natyconnor/berean/commit/36a6fe87855447381db151717d2e094cee4094b0))

## [1.19.1](https://github.com/natyconnor/berean/compare/v1.19.0...v1.19.1) (2026-10-28)


### Bug Fixes

* **study:** keep close-call leads off lapse attempts ([#344](https://github.com/natyconnor/berean/issues/344)) ([4c4eaa1](https://github.com/natyconnor/berean/commit/4c4eaa158c2cce924a6453cacc90fa7f814091bb))

## [1.19.0](https://github.com/natyconnor/berean/compare/v1.18.1...v1.19.0) (2026-10-23)


### Features

* **memory:** rewrite Welcome to Memory banner body ([#340](https://github.com/natyconnor/berean/issues/340)) ([f42b1c6](https://github.com/natyconnor/berean/commit/f42b1c6987406c982e73d42ee0a647e32fbedc33))
* **passage:** replace verse heart CSS label with shared tooltip ([#332](https://github.com/natyconnor/berean/issues/332)) ([43941b3](https://github.com/natyconnor/berean/commit/43941b351b857a4d99352d4190e23a21908705f7))


### Bug Fixes

* **memory:** keep Today's queue panel for every item ([#339](https://github.com/natyconnor/berean/issues/339)) ([570a8ca](https://github.com/natyconnor/berean/commit/570a8ca693ada3badb0806d2ef6b02fad85be9de))
* **memory:** send session Back to a named destination ([#335](https://github.com/natyconnor/berean/issues/335)) ([6f551e9](https://github.com/natyconnor/berean/commit/6f551e94f18d4d61f14f978899e3a51bbd5e9ed6))
* **memory:** show Welcome to Memory on first Today visit ([#329](https://github.com/natyconnor/berean/issues/329)) ([9b547a6](https://github.com/natyconnor/berean/commit/9b547a683bd187d104871e740165a565cc091e76))

## [1.18.1](https://github.com/natyconnor/berean/compare/v1.18.0...v1.18.1) (2026-10-21)


### Bug Fixes

* **chapter-header:** keep Memorize and note buttons icon-only ([#325](https://github.com/natyconnor/berean/issues/325)) ([7fe30e1](https://github.com/natyconnor/berean/commit/7fe30e15ac3cae3d3cb0f3decccf65986dd22e71))
* Fill reviewing mastery per remaining exact ([#306](https://github.com/natyconnor/berean/issues/306)) ([272b97c](https://github.com/natyconnor/berean/commit/272b97c047c55227796675bb21c3d91ae638667d))
* **mode-dock:** remove Memory lives here FeatureCallout ([#327](https://github.com/natyconnor/berean/issues/327)) ([2f331af](https://github.com/natyconnor/berean/commit/2f331afe518ac7edc7ae5beec48fdc730b9d57de))

## [1.18.0](https://github.com/natyconnor/berean/compare/v1.17.22...v1.18.0) (2026-10-20)


### Features

* Memory redesign — one Memorize action and a Today home ([#289](https://github.com/natyconnor/berean/issues/289)) ([28f5e63](https://github.com/natyconnor/berean/commit/28f5e638ac8f5120d9c51e5aeb5dd37bcf2f81c8))

## [1.17.22](https://github.com/natyconnor/berean/compare/v1.17.21...v1.17.22) (2026-10-20)


### Bug Fixes

* **memory:** compare due labels by local calendar day ([#310](https://github.com/natyconnor/berean/issues/310)) ([1b5d635](https://github.com/natyconnor/berean/commit/1b5d63551ac8fc4f1f1f3a447a2623b5fd68a01a))
* **memory:** land DST-crossing reviews at local midnight ([#312](https://github.com/natyconnor/berean/issues/312)) ([c7ebb63](https://github.com/natyconnor/berean/commit/c7ebb63f3f5ae7e5f7db6803a91b21c0ae71e565))
* **memory:** show Later today for same-day learning unlocks ([#317](https://github.com/natyconnor/berean/issues/317)) ([c1a490f](https://github.com/natyconnor/berean/commit/c1a490fb3e98845465a4b64017241e5946d436e7))

## [1.17.21](https://github.com/natyconnor/berean/compare/v1.17.20...v1.17.21) (2026-10-19)


### Bug Fixes

* **verse-ref:** register Song of Solomon extra aliases ([#308](https://github.com/natyconnor/berean/issues/308)) ([3f90f80](https://github.com/natyconnor/berean/commit/3f90f80a523d7c1f4d7b20e081041b7fc28e1a2f))

## [1.17.20](https://github.com/natyconnor/berean/compare/v1.17.19...v1.17.20) (2026-10-18)


### Bug Fixes

* **routes:** keep providers until the legal match commits ([#301](https://github.com/natyconnor/berean/issues/301)) ([abc05ff](https://github.com/natyconnor/berean/commit/abc05ffc27bb48a15d9cd39649f18eef4a009a0e))

## [1.17.19](https://github.com/natyconnor/berean/compare/v1.17.18...v1.17.19) (2026-10-17)


### Bug Fixes

* **verse-ref:** label one-chapter books by name ([#298](https://github.com/natyconnor/berean/issues/298)) ([11e17a0](https://github.com/natyconnor/berean/commit/11e17a0948d66a67b4d1d9b782eb203a8ffe67e9))

## [1.17.18](https://github.com/natyconnor/berean/compare/v1.17.17...v1.17.18) (2026-10-17)


### Bug Fixes

* **verse-ref:** show verse-0 and reversed-range errors ([#294](https://github.com/natyconnor/berean/issues/294)) ([9872626](https://github.com/natyconnor/berean/commit/98726266f83882d66446938b8dcfd8690c0b583b))

## [1.17.17](https://github.com/natyconnor/berean/compare/v1.17.16...v1.17.17) (2026-10-17)


### Bug Fixes

* **verse-ref:** parse single-chapter Book N as a verse ([#291](https://github.com/natyconnor/berean/issues/291)) ([e901539](https://github.com/natyconnor/berean/commit/e90153946d5501e9d25f730d0e22b9d64c27f7eb))

## [1.17.16](https://github.com/natyconnor/berean/compare/v1.17.15...v1.17.16) (2026-10-16)


### Bug Fixes

* Unstick splash after legal pages and serve /license ([#287](https://github.com/natyconnor/berean/issues/287)) ([c82aa0a](https://github.com/natyconnor/berean/commit/c82aa0ab460cc944e02cb914d2912b2fee75647b)), closes [#283](https://github.com/natyconnor/berean/issues/283)

## [1.17.15](https://github.com/natyconnor/berean/compare/v1.17.14...v1.17.15) (2026-10-13)


### Bug Fixes

* Always show the Mode Dock; hide it on Settings and legal pages ([#279](https://github.com/natyconnor/berean/issues/279)) ([097980c](https://github.com/natyconnor/berean/commit/097980c3e07e33211b369d89f589d013de13552f))

## [1.17.14](https://github.com/natyconnor/berean/compare/v1.17.13...v1.17.14) (2026-10-12)


### Bug Fixes

* Wrap long URLs inside Read-mode note cards ([#280](https://github.com/natyconnor/berean/issues/280)) ([8b60914](https://github.com/natyconnor/berean/commit/8b6091455ce5e7e09eaaa1c493e49b0db31f7404))

## [1.17.13](https://github.com/natyconnor/berean/compare/v1.17.12...v1.17.13) (2026-10-12)


### Bug Fixes

* Restore wide notes column defaults after [#255](https://github.com/natyconnor/berean/issues/255) ([#277](https://github.com/natyconnor/berean/issues/277)) ([d8106a9](https://github.com/natyconnor/berean/commit/d8106a90463cb7e97c097a882e06320e226dd3cc))

## [1.17.12](https://github.com/natyconnor/berean/compare/v1.17.11...v1.17.12) (2026-10-11)


### Bug Fixes

* Compact passage header chrome on tight columns ([#255](https://github.com/natyconnor/berean/issues/255)) ([ea1a116](https://github.com/natyconnor/berean/commit/ea1a116ac6347de6b6a13ff55b9a12352b220d62))

## [1.17.11](https://github.com/natyconnor/berean/compare/v1.17.10...v1.17.11) (2026-10-10)


### Bug Fixes

* Give passage chapter and add-note buttons accessible names ([#270](https://github.com/natyconnor/berean/issues/270)) ([30e1397](https://github.com/natyconnor/berean/commit/30e13972ef0698e566459e1e72f0ff37705030f2))

## [1.17.10](https://github.com/natyconnor/berean/compare/v1.17.9...v1.17.10) (2026-10-10)


### Bug Fixes

* Memory clock follow-ups from [#256](https://github.com/natyconnor/berean/issues/256) review ([#264](https://github.com/natyconnor/berean/issues/264)) ([96b23e8](https://github.com/natyconnor/berean/commit/96b23e81b76d5b3000fc834a40d78fd79861c239))

## [1.17.9](https://github.com/natyconnor/berean/compare/v1.17.8...v1.17.9) (2026-10-10)


### Bug Fixes

* End Learn when the learner is done for the day ([#261](https://github.com/natyconnor/berean/issues/261)) ([5690c17](https://github.com/natyconnor/berean/commit/5690c170a293393b3b19b5fcf1893af94c2cfbbe))

## [1.17.8](https://github.com/natyconnor/berean/compare/v1.17.7...v1.17.8) (2026-10-10)


### Bug Fixes

* Serve unknown routes as a real 404 page ([#262](https://github.com/natyconnor/berean/issues/262)) ([d203d68](https://github.com/natyconnor/berean/commit/d203d680de0107129ac334f44d6b4635b0580a0b))

## [1.17.7](https://github.com/natyconnor/berean/compare/v1.17.6...v1.17.7) (2026-10-10)


### Bug Fixes

* Catch up the Memory session clock overnight so Learn unlocks ([#256](https://github.com/natyconnor/berean/issues/256)) ([05270c9](https://github.com/natyconnor/berean/commit/05270c91fbc41ac6c86c76ee71ea3f30d07cd2c0))

## [1.17.6](https://github.com/natyconnor/berean/compare/v1.17.5...v1.17.6) (2026-10-09)


### Bug Fixes

* Ignore standalone punctuation in memory recall scoring ([#257](https://github.com/natyconnor/berean/issues/257)) ([77b6717](https://github.com/natyconnor/berean/commit/77b67172ed95761c720f2ebf69c23900c6507f04))

## [1.17.5](https://github.com/natyconnor/berean/compare/v1.17.4...v1.17.5) (2026-10-03)


### Bug Fixes

* Keep passage warmup on contiguous neighbors ([#249](https://github.com/natyconnor/berean/issues/249)) ([8fd2445](https://github.com/natyconnor/berean/commit/8fd24453c6a939f5d3119c3d5dafabc57e5d6762))
* Skip live dueCount on Memory session routes ([#245](https://github.com/natyconnor/berean/issues/245)) ([846f879](https://github.com/natyconnor/berean/commit/846f879ca7bc489aedfbb230fd91eeefb3240ee9))
* Split Mastery status totals off the memory due query ([#244](https://github.com/natyconnor/berean/issues/244)) ([f983c12](https://github.com/natyconnor/berean/commit/f983c1234f90c60b4b51b98cadf9ad47a9219654))


### Performance Improvements

* Denorm Practice heatmap to per-day review aggregates ([#247](https://github.com/natyconnor/berean/issues/247)) ([611e0e1](https://github.com/natyconnor/berean/commit/611e0e137324baeb081512af49660dd85335016d))
* Load scoped Memory sessions without the full library ([#250](https://github.com/natyconnor/berean/issues/250)) ([ad8979e](https://github.com/natyconnor/berean/commit/ad8979e736e0f5c6d02cbca1d16f4b09f9b5d0e7))
* Skinny passage due reads without collecting pieces ([#246](https://github.com/natyconnor/berean/issues/246)) ([f5a912e](https://github.com/natyconnor/berean/commit/f5a912e666911e6e2e064c99988e6bfb1fa92360))

## [1.17.4](https://github.com/natyconnor/berean/compare/v1.17.3...v1.17.4) (2026-10-02)


### Bug Fixes

* Keep recall Saving... from scaling with the hearted library ([#241](https://github.com/natyconnor/berean/issues/241)) ([d3432f7](https://github.com/natyconnor/berean/commit/d3432f79493cc9c5a9cdd81ab7926b0526e060b3))

## [1.17.3](https://github.com/natyconnor/berean/compare/v1.17.2...v1.17.3) (2026-09-30)


### Bug Fixes

* Show Saving... after recall grading and celebrate 100% reviews ([#239](https://github.com/natyconnor/berean/issues/239)) ([b1e7ad7](https://github.com/natyconnor/berean/commit/b1e7ad77808bf992a919976fda790c978c5f44a6))

## [1.17.2](https://github.com/natyconnor/berean/compare/v1.17.1...v1.17.2) (2026-09-28)


### Bug Fixes

* Show Checking... while a memory recall is still grading ([#237](https://github.com/natyconnor/berean/issues/237)) ([a22e329](https://github.com/natyconnor/berean/commit/a22e329c10e750c1d949113741d592606d68e872))

## [1.17.1](https://github.com/natyconnor/berean/compare/v1.17.0...v1.17.1) (2026-09-25)


### Bug Fixes

* Show previous-verse pick-up cues in passage recall and let long passages grow ([#233](https://github.com/natyconnor/berean/issues/233)) ([cb2b888](https://github.com/natyconnor/berean/commit/cb2b888d6696006ae94008db1c4ba5e6abcb3c81))

## [1.17.0](https://github.com/natyconnor/berean/compare/v1.16.2...v1.17.0) (2026-09-24)


### Features

* Add preset memory packs for chapters and verse collections ([#226](https://github.com/natyconnor/berean/issues/226)) ([7da9949](https://github.com/natyconnor/berean/commit/7da994922f0d6ad336d694e00f4004f3869c0592))

## [1.16.2](https://github.com/natyconnor/berean/compare/v1.16.1...v1.16.2) (2026-09-24)


### Bug Fixes

* return memory sessions to the previous screen ([#229](https://github.com/natyconnor/berean/issues/229)) ([67b6d66](https://github.com/natyconnor/berean/commit/67b6d661b0bf47e0717f965316c3d6e77e78dea2))

## [1.16.1](https://github.com/natyconnor/berean/compare/v1.16.0...v1.16.1) (2026-09-24)


### Bug Fixes

* split learning and mastery progress bars ([#227](https://github.com/natyconnor/berean/issues/227)) ([638305d](https://github.com/natyconnor/berean/commit/638305da29a101410043a233e3d28ca5b5844f28))

## [1.16.0](https://github.com/natyconnor/berean/compare/v1.15.5...v1.16.0) (2026-09-24)


### Features

* Adjust verse ranges from the note badge ([#224](https://github.com/natyconnor/berean/issues/224)) ([d9d793b](https://github.com/natyconnor/berean/commit/d9d793b85205f8d7daa6f20af66fd7302ae4b208))

## [1.15.5](https://github.com/natyconnor/berean/compare/v1.15.4...v1.15.5) (2026-09-24)


### Bug Fixes

* Memory review tweaks: last-step 100%, skip retry, average retries, mastered bar ([#223](https://github.com/natyconnor/berean/issues/223)) ([1101860](https://github.com/natyconnor/berean/commit/11018605c81ff65ae297d4c315ba151f60adbdc6))

## [1.15.4](https://github.com/natyconnor/berean/compare/v1.15.3...v1.15.4) (2026-09-22)


### Bug Fixes

* treat enrolled-but-unread passage verses as not started ([#221](https://github.com/natyconnor/berean/issues/221)) ([6c49255](https://github.com/natyconnor/berean/commit/6c4925586c95ad0f7f6ff1ebc71d36d6f86d5686))

## [1.15.3](https://github.com/natyconnor/berean/compare/v1.15.2...v1.15.3) (2026-09-19)


### Bug Fixes

* **memory:** advance journey UI on check and focus after Read ([#216](https://github.com/natyconnor/berean/issues/216)) ([b13cab3](https://github.com/natyconnor/berean/commit/b13cab38792f4683648f105575d18d35c710f6ae))

## [1.15.2](https://github.com/natyconnor/berean/compare/v1.15.1...v1.15.2) (2026-09-19)


### Bug Fixes

* Connect neighboring verses and pack sections to 5–8 verses ([#214](https://github.com/natyconnor/berean/issues/214)) ([de6a175](https://github.com/natyconnor/berean/commit/de6a17560a8e56ac09fcf638e1a3b577b0414b2b))

## [1.15.1](https://github.com/natyconnor/berean/compare/v1.15.0...v1.15.1) (2026-09-18)


### Bug Fixes

* take Pick up after cue from the verse before the retry ([#213](https://github.com/natyconnor/berean/issues/213)) ([865eff1](https://github.com/natyconnor/berean/commit/865eff1ac70d315939ba4cb7eee54b08794c5a0b))

## [1.15.0](https://github.com/natyconnor/berean/compare/v1.14.0...v1.15.0) (2026-09-16)


### Features

* chapter level notes ([3dc3151](https://github.com/natyconnor/berean/commit/3dc31517ab68f6f51b1e0d269c519d3e880c6c2c))

## [1.14.0](https://github.com/natyconnor/berean/compare/v1.13.6...v1.14.0) (2026-09-14)


### Features

* Passage memory: full stack (single PR) ([#206](https://github.com/natyconnor/berean/issues/206)) ([8f27b00](https://github.com/natyconnor/berean/commit/8f27b00641e6ea2d2f6d79d91316dec9ffe2ad82))

## [1.13.6](https://github.com/natyconnor/berean/compare/v1.13.5...v1.13.6) (2026-09-09)


### Bug Fixes

* Retry review at 80% and lapse one ladder step ([#194](https://github.com/natyconnor/berean/issues/194)) ([fc9269d](https://github.com/natyconnor/berean/commit/fc9269da4a923b98d9e02cb56f0fe78f527f15c2))

## [1.13.5](https://github.com/natyconnor/berean/compare/v1.13.4...v1.13.5) (2026-09-06)


### Bug Fixes

* Show a loading spinner on recall submit buttons ([#195](https://github.com/natyconnor/berean/issues/195)) ([efe2fc7](https://github.com/natyconnor/berean/commit/efe2fc702eeddc357005ed720eda44c84d4bc959))

## [1.13.4](https://github.com/natyconnor/berean/compare/v1.13.3...v1.13.4) (2026-09-03)


### Bug Fixes

* Keep learning and review verses in Scripture order ([#192](https://github.com/natyconnor/berean/issues/192)) ([d80ca77](https://github.com/natyconnor/berean/commit/d80ca77a638314a2413dd2e01fa322fdacc0265d))

## [1.13.3](https://github.com/natyconnor/berean/compare/v1.13.2...v1.13.3) (2026-09-01)


### Bug Fixes

* Restore last Notes and Memory screens from the Mode Dock ([#190](https://github.com/natyconnor/berean/issues/190)) ([448c66c](https://github.com/natyconnor/berean/commit/448c66c9977fbbb634b0256fa84cd4466cf3f063))

## [1.13.2](https://github.com/natyconnor/berean/compare/v1.13.1...v1.13.2) (2026-08-31)


### Bug Fixes

* Offer Practice on verses that are not due for review ([#188](https://github.com/natyconnor/berean/issues/188)) ([dbf7f0e](https://github.com/natyconnor/berean/commit/dbf7f0e101645d7eee83611fb8672780a1533dc6))

## [1.13.1](https://github.com/natyconnor/berean/compare/v1.13.0...v1.13.1) (2026-08-31)


### Bug Fixes

* allow Enter to continue from the learning Read step ([#186](https://github.com/natyconnor/berean/issues/186)) ([53b5d8b](https://github.com/natyconnor/berean/commit/53b5d8bf6e024070545cd0399a961a9561b40b93))

## [1.13.0](https://github.com/natyconnor/berean/compare/v1.12.14...v1.13.0) (2026-08-28)


### Features

* Scope-pack auto-heart, cohort learning, and unified recitation ([#174](https://github.com/natyconnor/berean/issues/174)) ([8e7e67d](https://github.com/natyconnor/berean/commit/8e7e67d30faf6e9e7a993a71538d11747f8602bd))

## [1.12.14](https://github.com/natyconnor/berean/compare/v1.12.13...v1.12.14) (2026-08-26)


### Bug Fixes

* Clarify From Memory needs a perfect recall to advance ([#181](https://github.com/natyconnor/berean/issues/181)) ([240b596](https://github.com/natyconnor/berean/commit/240b5963faf8bbb069319f9a5f60de535dadff30))

## [1.12.13](https://github.com/natyconnor/berean/compare/v1.12.12...v1.12.13) (2026-08-25)


### Bug Fixes

* Slow post-graduation review spacing ([#179](https://github.com/natyconnor/berean/issues/179)) ([d5b302e](https://github.com/natyconnor/berean/commit/d5b302eeb3e6c8e201f49f9e5a600f977fd0ae54))

## [1.12.12](https://github.com/natyconnor/berean/compare/v1.12.11...v1.12.12) (2026-08-25)


### Bug Fixes

* Label grouped passage notes with the union range ([#177](https://github.com/natyconnor/berean/issues/177)) ([05faf33](https://github.com/natyconnor/berean/commit/05faf336251ebc563df78ceccd8070d2137236de))

## [1.12.11](https://github.com/natyconnor/berean/compare/v1.12.10...v1.12.11) (2026-08-20)


### Bug Fixes

* Show hovered mastery segment in the donut hole ([#171](https://github.com/natyconnor/berean/issues/171)) ([282eb84](https://github.com/natyconnor/berean/commit/282eb84a5b9eaff90519678922baa9d730b5aef8))

## [1.12.10](https://github.com/natyconnor/berean/compare/v1.12.9...v1.12.10) (2026-08-20)


### Bug Fixes

* Exclude unstarted verses from the Memory mastery widget ([#169](https://github.com/natyconnor/berean/issues/169)) ([87507c7](https://github.com/natyconnor/berean/commit/87507c756facbfafccfb06df2e0fbf05ac99d54b))

## [1.12.9](https://github.com/natyconnor/berean/compare/v1.12.8...v1.12.9) (2026-08-20)


### Bug Fixes

* cap Challenge at 5 reps and keep learning due until the session ends ([#167](https://github.com/natyconnor/berean/issues/167)) ([b04df7c](https://github.com/natyconnor/berean/commit/b04df7c9a718717d2e966bc5a08dcf356ca81b71))

## [1.12.8](https://github.com/natyconnor/berean/compare/v1.12.7...v1.12.8) (2026-08-20)


### Bug Fixes

* restore Continue and review summary after a queued review ([#164](https://github.com/natyconnor/berean/issues/164)) ([88b6871](https://github.com/natyconnor/berean/commit/88b687138e1e1e54320807f3bc38b543c96b9041))

## [1.12.7](https://github.com/natyconnor/berean/compare/v1.12.6...v1.12.7) (2026-08-20)


### Bug Fixes

* Memory verse picker and Library views ([#160](https://github.com/natyconnor/berean/issues/160)) ([9139704](https://github.com/natyconnor/berean/commit/9139704496c4c88484fb54b11d5ffb6cebcdadf6))
* Polish Memory dashboard heatmap and accuracy tooltips ([#161](https://github.com/natyconnor/berean/issues/161)) ([9d1065c](https://github.com/natyconnor/berean/commit/9d1065c1f868caf32ed6fc0fe8e2ef7125d58683))

## [1.12.6](https://github.com/natyconnor/berean/compare/v1.12.5...v1.12.6) (2026-08-19)


### Bug Fixes

* Unify review UX with practice board layout ([#162](https://github.com/natyconnor/berean/issues/162)) ([d1d2dd0](https://github.com/natyconnor/berean/commit/d1d2dd0545e393d062358c3f9bccaca5969a2814))

## [1.12.5](https://github.com/natyconnor/berean/compare/v1.12.4...v1.12.5) (2026-08-18)


### Bug Fixes

* schedule reviews at midnight and keep Memory due counts in sync ([#157](https://github.com/natyconnor/berean/issues/157)) ([53b36c4](https://github.com/natyconnor/berean/commit/53b36c42c594d15987a28ecb95e7189a9c75faf7))

## [1.12.4](https://github.com/natyconnor/berean/compare/v1.12.3...v1.12.4) (2026-08-18)


### Bug Fixes

* make From Memory two strict recalls ([#155](https://github.com/natyconnor/berean/issues/155)) ([d567c33](https://github.com/natyconnor/berean/commit/d567c33e3a9aeff49093c7b65882652c1f39acd3))

## [1.12.3](https://github.com/natyconnor/berean/compare/v1.12.2...v1.12.3) (2026-08-18)


### Bug Fixes

* Cite a single psalm as Psalm, not Psalms ([#153](https://github.com/natyconnor/berean/issues/153)) ([01babba](https://github.com/natyconnor/berean/commit/01babba9fd6d110294336909a8e830b344dceaa6))

## [1.12.2](https://github.com/natyconnor/berean/compare/v1.12.1...v1.12.2) (2026-08-10)


### Bug Fixes

* pace verse learning across multi-day sessions ([#148](https://github.com/natyconnor/berean/issues/148)) ([b059e68](https://github.com/natyconnor/berean/commit/b059e68434af27866e4d059aee877a01c43ebfe1))

## [1.12.1](https://github.com/natyconnor/berean/compare/v1.12.0...v1.12.1) (2026-08-05)


### Bug Fixes

* keep passage tabs scrollable and actions reachable ([#144](https://github.com/natyconnor/berean/issues/144)) ([908d3bb](https://github.com/natyconnor/berean/commit/908d3bb20407231073397a56b6051288863bfd6a))

## [1.12.0](https://github.com/natyconnor/berean/compare/v1.11.4...v1.12.0) (2026-08-05)


### Features

* Switch ESV passages to HTML API for headings and structure ([#142](https://github.com/natyconnor/berean/issues/142)) ([1ff42c1](https://github.com/natyconnor/berean/commit/1ff42c11d2364fe2f501ecc4f220b1370a37dc28))

## [1.11.4](https://github.com/natyconnor/berean/compare/v1.11.3...v1.11.4) (2026-07-29)


### Bug Fixes

* keep dark mode highlight text readable and match swatches ([#138](https://github.com/natyconnor/berean/issues/138)) ([2985caa](https://github.com/natyconnor/berean/commit/2985caab3dc15f1bc02f82430ac9ad09261a6b61))

## [1.11.3](https://github.com/natyconnor/berean/compare/v1.11.2...v1.11.3) (2026-07-29)


### Bug Fixes

* lift dark mode surfaces and replace passage gold with plum ([#136](https://github.com/natyconnor/berean/issues/136)) ([25ae84b](https://github.com/natyconnor/berean/commit/25ae84b430badbe790825567ee205535b40e18fa))

## [1.11.2](https://github.com/natyconnor/berean/compare/v1.11.1...v1.11.2) (2026-07-28)


### Bug Fixes

* split chapter reference into book and chapter pickers ([#134](https://github.com/natyconnor/berean/issues/134)) ([1c6674c](https://github.com/natyconnor/berean/commit/1c6674c3467417db281c0a626a34312be23543d8))

## [1.11.1](https://github.com/natyconnor/berean/compare/v1.11.0...v1.11.1) (2026-07-27)


### Bug Fixes

* add Learn/Review actions on hearted verse list rows ([#132](https://github.com/natyconnor/berean/issues/132)) ([16a376e](https://github.com/natyconnor/berean/commit/16a376e79300aff5fb620f5756b5995792896079))

## [1.11.0](https://github.com/natyconnor/berean/compare/v1.10.2...v1.11.0) (2026-07-22)


### Features

* Add optional ESV section headers with animated toggle. ([#124](https://github.com/natyconnor/berean/issues/124)) ([9f7d378](https://github.com/natyconnor/berean/commit/9f7d3786cb829c78508e1cbb259aa99fb996a828))

## [1.10.2](https://github.com/natyconnor/berean/compare/v1.10.1...v1.10.2) (2026-07-22)


### Bug Fixes

* improve inline verse reference links ([#122](https://github.com/natyconnor/berean/issues/122)) ([1cd909e](https://github.com/natyconnor/berean/commit/1cd909e67c419c523afd7a350154fe412f2ea21a))

## [1.10.1](https://github.com/natyconnor/berean/compare/v1.10.0...v1.10.1) (2026-07-18)


### Bug Fixes

* Always show the Mode Dock so Memory is discoverable without hearting first. ([#118](https://github.com/natyconnor/berean/issues/118)) ([9b505b2](https://github.com/natyconnor/berean/commit/9b505b219e715f74d33912d741e4770c54cd404b))

## [1.10.0](https://github.com/natyconnor/berean/compare/v1.9.0...v1.10.0) (2026-07-16)


### Features

* Overhaul Memory experience to be a dedicated parallel scripture memory experience ([#116](https://github.com/natyconnor/berean/issues/116)) ([afb43c0](https://github.com/natyconnor/berean/commit/afb43c031332499d3992b68c4499f5b36049d71a))

## [1.9.0](https://github.com/natyconnor/berean/compare/v1.8.0...v1.9.0) (2026-06-26)


### Features

* add edge auto-scroll for verse drag selection ([#109](https://github.com/natyconnor/berean/issues/109)) ([42512e8](https://github.com/natyconnor/berean/commit/42512e8319dc08c716c5494d42ac6839b184efcd))

## [1.8.0](https://github.com/natyconnor/berean/compare/v1.7.9...v1.8.0) (2026-06-17)


### Features

* Nathanc/order memory verses ([#104](https://github.com/natyconnor/berean/issues/104)) ([9867d05](https://github.com/natyconnor/berean/commit/9867d057bc9f56f1ca18157eca00b0a6ceda8ab1))

## [1.7.9](https://github.com/natyconnor/berean/compare/v1.7.8...v1.7.9) (2026-05-20)


### Bug Fixes

* first enter press doesn't create a new line ([#93](https://github.com/natyconnor/berean/issues/93)) ([2a0b7f4](https://github.com/natyconnor/berean/commit/2a0b7f4027db47a47c1c94f7f43654457e7e254c))

## [1.7.8](https://github.com/natyconnor/berean/compare/v1.7.7...v1.7.8) (2026-05-14)


### Bug Fixes

* fix Enter doubling newlines; whitespace-only empty handling ([#88](https://github.com/natyconnor/berean/issues/88)) ([fe3b263](https://github.com/natyconnor/berean/commit/fe3b263afe485acba0f8a140db1aa4d691d8eda2))

## [1.7.7](https://github.com/natyconnor/berean/compare/v1.7.6...v1.7.7) (2026-05-11)


### Bug Fixes

* normalize for all kinds of quotes so that they don't appear as difference when grading verse memory ([#84](https://github.com/natyconnor/berean/issues/84)) ([734a7ed](https://github.com/natyconnor/berean/commit/734a7ed720024df271305fa9f465dd06b0462ada))

## [1.7.6](https://github.com/natyconnor/berean/compare/v1.7.5...v1.7.6) (2026-05-07)


### Bug Fixes

* **ui:** chapter header gap and passage notes bubble layout animation ([#81](https://github.com/natyconnor/berean/issues/81)) ([99ec732](https://github.com/natyconnor/berean/commit/99ec73254fb37532d1d783888b867793d85dd578))

## [1.7.5](https://github.com/natyconnor/berean/compare/v1.7.4...v1.7.5) (2026-05-05)


### Bug Fixes

* Nathanc/clean up tooltips correctly ([#79](https://github.com/natyconnor/berean/issues/79)) ([c8fca95](https://github.com/natyconnor/berean/commit/c8fca955ffab0b4fb53493b43edc4f676a098c2b))

## [1.7.4](https://github.com/natyconnor/berean/compare/v1.7.3...v1.7.4) (2026-05-05)


### Bug Fixes

* remove the chapter navigator in the toolbar since the plus button does the same thing. Also remove right border on plus button ([#77](https://github.com/natyconnor/berean/issues/77)) ([abb7ff0](https://github.com/natyconnor/berean/commit/abb7ff0221d22ffd9ccaa46ce2e28a00ccf70089))

## [1.7.3](https://github.com/natyconnor/berean/compare/v1.7.2...v1.7.3) (2026-05-02)


### Bug Fixes

* staged tutorial experience ([#73](https://github.com/natyconnor/berean/issues/73)) ([b9ec9f2](https://github.com/natyconnor/berean/commit/b9ec9f29d58f318feb2f3313d250bc3b8cdb6e80))

## [1.7.2](https://github.com/natyconnor/berean/compare/v1.7.1...v1.7.2) (2026-05-02)


### Bug Fixes

* fix up word by word comparison for showing diff, and make a nice design that more clearly shows what was wrong where ([#71](https://github.com/natyconnor/berean/issues/71)) ([084b466](https://github.com/natyconnor/berean/commit/084b4662860c8348b1fb8120651b9047d43ee4fc))

## [1.7.1](https://github.com/natyconnor/berean/compare/v1.7.0...v1.7.1) (2026-05-01)


### Bug Fixes

* Align passage header with heart gutter ([#69](https://github.com/natyconnor/berean/issues/69)) ([99819ce](https://github.com/natyconnor/berean/commit/99819cef8fa24a93a081f002ba8f90770014fd43))

## [1.7.0](https://github.com/natyconnor/berean/compare/v1.6.1...v1.7.0) (2026-05-01)


### Features

* Nathanc/study mode v1 ([#65](https://github.com/natyconnor/berean/issues/65)) ([2ec9be3](https://github.com/natyconnor/berean/commit/2ec9be3912931608d264a70c1e2cd77488934d93))

## [1.6.1](https://github.com/natyconnor/berean/compare/v1.6.0...v1.6.1) (2026-04-13)


### Bug Fixes

* allow the user to type chapter numbers when navigating ([#60](https://github.com/natyconnor/berean/issues/60)) ([6a217a6](https://github.com/natyconnor/berean/commit/6a217a6c731810e85f218a3a1cfeaccdd504c716))

## [1.6.0](https://github.com/natyconnor/berean/compare/v1.5.2...v1.6.0) (2026-04-10)


### Features

* create saved verses table and add heart interaction to save verses or passages as hearted. Still working on the UX for passages ([c9a7ecd](https://github.com/natyconnor/berean/commit/c9a7ecd4bd0e48926c4e17b3b0500154df2a70fc))

## [1.5.2](https://github.com/natyconnor/berean/compare/v1.5.1...v1.5.2) (2026-04-09)


### Bug Fixes

* hovering over a single verse only highlights the verse, even if it's an anchor verse for a passage note. Hovering over the passage note highlights the whole passage (including the anchor verse) ([04b2f60](https://github.com/natyconnor/berean/commit/04b2f60e80cf2ce8c59739b6891950aa3ad25dd5))

## [1.5.1](https://github.com/natyconnor/berean/compare/v1.5.0...v1.5.1) (2026-04-02)


### Bug Fixes

* use vercel headers to enforce proper refresh when refresh button is clicked ([#49](https://github.com/natyconnor/berean/issues/49)) ([e191e49](https://github.com/natyconnor/berean/commit/e191e495157958f909db2565d0d099051e3b5ab0))

## [1.5.0](https://github.com/natyconnor/berean/compare/v1.4.1...v1.5.0) (2026-04-02)


### Features

* add a build id from vercel deploy or git sha and use to compare to see if client is out of date. Show refresh message if so ([#46](https://github.com/natyconnor/berean/issues/46)) ([5b4df2f](https://github.com/natyconnor/berean/commit/5b4df2f2a60e72ddfe8f13fff86e11000c295056))

## [1.4.1](https://github.com/natyconnor/berean/compare/v1.4.0...v1.4.1) (2026-03-30)


### Bug Fixes

* update note tag field to not be as wide so note controls can be seen when dropdown is open. Also ensure that modifiers with Enter don't get registered as Enter to select a tag from the dropdown ([#42](https://github.com/natyconnor/berean/issues/42)) ([309b220](https://github.com/natyconnor/berean/commit/309b220d25a803a173c0f322758ebdc159629bce))

## [1.4.0](https://github.com/natyconnor/berean/compare/v1.3.2...v1.4.0) (2026-03-30)


### Features

* implement optimizations for esv passage fetching for search so we don't get blocked for large search results: ([#40](https://github.com/natyconnor/berean/issues/40)) ([f024b5c](https://github.com/natyconnor/berean/commit/f024b5c8361ddfdb5cac682d9eb9779bd7d9e50c))

## [1.3.2](https://github.com/natyconnor/berean/compare/v1.3.1...v1.3.2) (2026-03-30)


### Bug Fixes

* update react-refresh eslint to new version which now requires routes/ folder and update app so all routes are within there and follow new component export rule ([#37](https://github.com/natyconnor/berean/issues/37)) ([fe2aa06](https://github.com/natyconnor/berean/commit/fe2aa06cf92dd64252c571b70bab6594af8cf739))

## [1.3.1](https://github.com/natyconnor/berean/compare/v1.3.0...v1.3.1) (2026-03-30)


### Bug Fixes

* fix skipping tutorial going to settings page and going back from settings page tutorial steps jumping back to step 1 ([#22](https://github.com/natyconnor/berean/issues/22)) ([ba6b2dd](https://github.com/natyconnor/berean/commit/ba6b2dda9817b8eba078c8491873abd325824b21))

## [1.3.0](https://github.com/natyconnor/berean/compare/v1.2.0...v1.3.0) (2026-03-28)


### Features

* set up anonymous auth for vercel preview env ([88796bb](https://github.com/natyconnor/berean/commit/88796bbc0ecf9c4edeb8a53171c067d07e4c0fe9))
* set up release-please ([e3f844b](https://github.com/natyconnor/berean/commit/e3f844b4d25ac4ba0c24d27ef06cb0139b747841))

## [1.2.0](https://github.com/natyconnor/berean/compare/v1.1.0...v1.2.0) (2026-03-28)


### Features

* set up anonymous auth for vercel preview env ([88796bb](https://github.com/natyconnor/berean/commit/88796bbc0ecf9c4edeb8a53171c067d07e4c0fe9))
* set up release-please ([e3f844b](https://github.com/natyconnor/berean/commit/e3f844b4d25ac4ba0c24d27ef06cb0139b747841))

## [1.1.0](https://github.com/natyconnor/berean/compare/v1.0.0...v1.1.0) (2026-03-28)


### Features

* set up anonymous auth for vercel preview env ([88796bb](https://github.com/natyconnor/berean/commit/88796bbc0ecf9c4edeb8a53171c067d07e4c0fe9))
* set up release-please ([e3f844b](https://github.com/natyconnor/berean/commit/e3f844b4d25ac4ba0c24d27ef06cb0139b747841))

## 1.0.0 (2026-03-28)


### Features

* set up release-please ([e3f844b](https://github.com/natyconnor/berean/commit/e3f844b4d25ac4ba0c24d27ef06cb0139b747841))
