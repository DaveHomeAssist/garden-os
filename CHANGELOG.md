# Changelog

All notable changes to Garden OS are documented here.
Format: Keep a Changelog. Versioning: per-line product versions (Planner v4.x)
per docs/VERSIONING_POLICY.md; work with no published version number is grouped
in dated [Unversioned] blocks. Newest first.
Backfilled 2026-08-09 from git history, the archived v4 changelog, version
reports, FEATURES.md, progress.md, and Notion release records. Entries before
2026-03-11 are reconstructed and marked (reconstructed).

## [Unreleased]

- Made the large props in Story Mode's outer zones solid: stalls, the fountain, tables, trees, boulders, berry bushes, hay bales and the stage. The gardener walks around them, and choosing a Market Square stall on the minimap stops beside it instead of hiding you inside.
- Fixed the Story Mode objective banner on tablets and laptops so it stays fully readable beside an open Skills, Backpack or inspect sheet instead of running under it.
- Drew the gardener in the Meadow, Greenhouse, Forest Edge, Market Square and Riverside in Story Mode, so you can see who you are walking there, as in the Village and Festival Grounds.
- Fixed the "Why this placement" panel in Painting so it lists only what the score uses: one Position fit row replaces the matching Support fit and Access fit rows, and the made-up Protection fit row is gone. A new Neighbors row shows the points that touching crops add or take away. Scores are unchanged.
- Added soft opening and closing sounds to every Story Mode window, including the pause menu, journal, story log, gardener profile, backpack, map and quest log. They follow the game's mute and sound effects volume.
- Hid Village house, shop and shed roofs while the camera looks inside, so the cutaway shows the room instead of a flat roof slab, and brought the roof back when the cutaway ends.
- Added town-kit detail to the Village models: roof overhang and trim, chimneys on some houses, window and door frames, porch steps, varied siding, plank lines on the compost bin, seed box and market stand, chamfered box edges, and lumpier hedges, keeping every footprint, trigger and collision the same.
- Fixed Story Mode camera controls: dragging or scrolling in another zone no longer turns the garden view, a phone swipe no longer turns the Village view during a conversation, Z and X no longer stick after Cmd+Z or switching windows, rolling from one direction key to the next in an outer zone walks the way the screen shows, and a slightly shaky phone tap no longer nudges the view.
- Changed the Fairness Tester's season flexibility test to compare each crop with its own best season: a season counts when it scores within 0.5 points of that best. Seven crops now show one season, ten show two and three show all.
- Replaced the remaining Village graybox buildings and plots with town-kit models: seed box, tool shed, seed stand, shop, all seven houses with varied roofs and doors, hedges, and garden lots, keeping every footprint, trigger and collision the same.
- Replaced the Village compost bin's plain brown cube with a slatted cedar bin that matches the town-kit houses, keeping the same spot, size and compost prompt.
- Fixed Story Mode so walking back from Festival Grounds lands the gardener on the open road north of Maya's house, facing into the Village, instead of hidden behind the house.
- Changed season scoring in the v4 season simulator and the Fairness Tester to use each crop's own season multiplier inside season fit, as Story Mode does. Crops planted out of season now lose some score instead of most of it.
- Fixed Story Mode Festival Grounds arrival so the gardener stands on the open side of the stage and is drawn there, and eased the camera when returning to the Village instead of jumping to a new angle.
- Fixed planting in Story Mode when Calvin or ARIA walks past the bed: clicking a square behind their Inspect prompt now plants it instead of opening the pet's card.
- Fixed Painting so erasing a crop and pressing Undo brings back all of its planting details, including its source planting, location and label.
- Corrected the Season fit card in How It Thinks: it now explains that every crop has its own multiplier for each season, which is how Story Mode scores it.
- Fixed the Story Mode backpack so pressing Enter on a focused tab, Close, Use or Drop button works that button instead of using the selected item.
- Unified Story Mode camera feel: the garden, Village and outer zones share the same frame-rate-independent damping, Z/X orbit and drag-to-orbit, and the outer zones now follow the gardener's heading the way the Village camera does. The garden still has its four preset angles, free orbit around the bed, pinch and wheel zoom, and a left-side touch area kept clear for the joystick.
- Fixed the sprite viewer so unusual file and folder names always show as plain text.
- Added the seed vendor booth to the Greenhouse and the notice board to Market Square in Story Mode, both from the world map spec. Right click (or long press) either one to inspect it.
- Finished right-click inspect in Story Mode: the menu (long press on touch) now opens in Story chapters as well as Free Play, walks around the bed and houses instead of getting stuck, opens a full sheet for bed cells with score, best and weakest factor, light and soil, and covers scenery in the yard, cottage, Village and every outer zone.
- Clicking or tapping the Story Mode minimap now walks the gardener to that spot, or to the station, exit, forage spot or neighbour under the pointer. The full World Map opens from the minimap's Map button or the M key.
- Added a phone check-in page (`mom-garden-survey.html`) where Mom records how 2026 went and what she wants from 2027, then texts the answers to David.
- Kept sync credentials and destinations out of backups, added destination confirmation, preserved recovery details on failed revocation, and excluded archived tools from Pages.
- When the Planner cannot load its crop list, it no longer marks plantings saved under the full crop names (tomato, basil, lettuce, radish, pepper, cucumber, onion, spinach, chives and marigold) as "Unknown crop". Painting now shows plantings it does not list instead of drawing their squares as empty, and its Details tool opens on them instead of blanking the page. Saved crop IDs and their saved icon and color stay as they were.
- Painting no longer lets a tab with an older copy of a bed silently overwrite newer changes from another tab or the Planner. It now shows "This bed changed in another tab" with Reload saved bed or Keep my edits, and saves nothing until you choose.

## [Unversioned - 2026-12-25] Village world, Story Mode performance, and WebP crop sprites

### Added
- Story Mode now eases graphics cost on a struggling device: after about a second and a half of slow frames it first caps pixel ratio, then rebuilds a smaller shadow map. Auto graphics only; a Graphics or `?quality=` choice, `?governor=0`, and art-review test mode leave the picture as chosen.
- Art-review captures can step the yard on a fixed clock (`window.__TEST.run` / `shot`) so before-and-after shots no longer depend on wall-clock waits. The review hold also pauses the simulation worker, and camera or mood transitions follow that same clock.
- Tapping or clicking to walk in the Village now shows a gold ring on the ground at the spot you picked. It pulses, moves if you pick a new spot, and fades when you arrive or stop the walk.
- Sounds that were missing now play: petting ARIA or Calvin and the cheer emote (their chime was never loaded), planting, watering and harvesting with the tool bar, protecting and mulching, switching tools, foraging, removing a crop, and tapping to walk in the Village.
- The Village's four stations (Seed Stand, Seed Box, Tool Shed, Compost Bin) now have a lettered sign beside them and a gold ring on the ground where their E prompt opens. The signs and rings are part of the existing sign mesh, so the Village draws no extra calls.
- The minimap marks your garden with a little house, puts a letter on each station (S Seed Stand, B Seed Box, T Tool Shed, C Compost Bin; the cottage's kitchen, shelf, Calvin, journal and wardrobe too), and on a mouse or pen shows a name tag over any marker you hover. Phones keep their tap-to-open map and auto-fold.
- Your Cottage now has its own card and node on the World Map beside Your Garden, so it shows "you are here" inside. It is reached through the garden door, not by fast travel.
- The cottage follows the year outside: the window sky already changed with the season; now the hearth, sun and room light do too (a low fire and bright sun in summer, a roaring fire and gold light in fall, a fire-lit room under pale light in winter). Spring keeps the original look.
- The gardener waves when you start talking to a neighbour.
- Seamless walking, first slice (opt in with ?seamless=1): walk east from the Village down the Clover Street trail straight into the Sun-drenched Meadow with no loading fade. The Meadow streams in as you approach and is freed when you walk away; a rail gate holds the trail until Foraging 2, and zone travel still works as before without the flag.

### Changed
- Crop sprites load about 70% smaller: the 57 crop and growth-stage images now ship as WebP (1.27 MB in all, down from 4.18 MB of PNG) with their transparent edges unchanged.
- Set the story in Oaklyn, New Jersey instead of South Philadelphia: neighbours, events and the chapter 2 intro now talk about Oaklyn, the borough, Newton Avenue, the White Horse Pike and a seed swap on Haddon Avenue in Collingswood. The Phillies stay. The summer track is now "Oaklyn Sun". A proposed map for extending the world toward Oaklyn Public School and downtown Collingswood is in `docs/let-it-grow/40-world-narrative/oaklyn-world-plan.md`.
- The gardener's wave now uses the empty hand, so the tool stays down instead of being waved overhead.
- Continue in the Village puts you on the street: a saved spot more than a couple of metres beyond a sidewalk slides to the sidewalk beside the nearest street (and your garden's exit if that is blocked), instead of resuming in the middle of a lawn. Streets and sidewalks are kept as saved.
- The Story Mode HUD is less cluttered, most of all on phones. The quest's next step and the distance arrow are one line under the season calendar (with the season goal when no quest is active). Zone tips such as the Village's "walk to the seed stand…" show once per zone, fade after a few seconds or your first move, and come back from the pause menu's Show hint. The minimap starts folded on phones (tap + to open; your choice is remembered). The map credit is a small "© OpenStreetMap" link to the licence page. Phones drop the phase dots, which repeated the calendar's phase. Neighbors' name tags fade while they sit under a HUD box. "Back to village" shows in the yard (including after you return from the cottage) and no longer stays on screen after you walk out into the Village. Arrival toasts sit above the minimap so they don't cover the + button, and the folded minimap title ("Village") fits on a phone. A new HUD layout check fails the build if HUD boxes overlap, a toast covers a control, or a phone shows more than five HUD items. On larger screens the bug-report button sits below the score, and Back to village sits below the quest list, so those boxes no longer overlap.
- In the Village the camera now turns to follow the gardener: it starts at the usual view and, while you walk, eases round behind you (never faster than a quarter turn a second, and not when you walk toward the camera). Drag the view sideways, or press Z / X, to turn it yourself; it waits a moment before swinging back. Forward on WASD and the touch stick is always forward on screen, and held keys keep walking straight while the view turns. The camera also looks a little ahead as you speed up, ignores small shuffles, and cuts straight to you after a teleport. Sign captions now read from behind too. Reduced motion, or `?camera=fixed`, keeps the old fixed view.
- The gardener's face shows when she walks toward the camera: the sun hat now sits pushed back (brim front tipped up 20°), so the eyes and brows clear the brim from the 50° camera instead of hiding under it. The Village refreshes the sun shadow map when she moves (the shared renderer leaves auto-update off). Her default shirt is now brick red (`#6c2d1f`) instead of sage, so she stands out on the spring lawn (3.4:1 contrast, was 1.03:1). The model draws as 8 meshes (one per joint, baked vertex colours, one material) instead of 46, with the same 9,724 triangles and the same animations. The scene budget gate now reports the shadow-map pass on its own and ratchets it. The Sun Shirt is now toasted gold (`#623608`, 3.36:1 on the spring lawn, was `#d59046` at 1.15:1) and Work Denim is navy (`#1e3a5c`, 3.79:1, was `#5d7894` at 1.50:1), so both outfits read against the grass the way the default brick shirt does. Contrast also improves in summer, fall and winter; draw-call budgets are unchanged.
- When the meadow is still locked, Maya waits in her yard west of the door, not on the Hollyhock and Bramble junction.
- Gus's house, Maya's house and Lila's cottage now stand in the yards beside Bramble Lane and Hollyhock Avenue, not on the pavement. The mailbox, corner bed, curb stones, notice board, big oak, and the neighbors who stand with them moved off the streets with the houses.
- The next step now shows an arrow and a distance, on the screen, the minimap, and the World Map. Tap the arrow to walk that way. Village signs name the gardens and the streets, and each Village gate names where it goes, including when that place is still locked.
- The Neighborhood is no longer a place you travel to. Its houses, notice board, big oak, forage, and neighbors are on the Village street just south of home, and the World Map, quests, and old saves follow them there. You can talk to those neighbors during a story. Fast travel only offers places you have already walked to.
- The Village now includes Gus's house, Maya's house, Lila's cottage, the corner bed, the mailbox row and the curb stones, just south of the home plot.
- Story and Sandbox now play by the same rules. Goals, bounties, and the almanac are on every save. A story still draws its chapter events and keeps chapter-gated quests until it ends; Keep Gardening stays on that save and then uses the sandbox event pool. The chapter label stays on the HUD while a story is active.
- Made the town props kit (houses, the Corner Bed, mailbox row, curb stones) far cheaper to draw with no visible change: each prop is merged into one opaque and one lit-window mesh on two shared vertex-colour materials, taking the Neighborhood's phone frame from 290 to 164 draw calls and its 16:9 frame from 286 to 161. Each zone now gets its own resource tracker, so freeing one zone can't free a neighbour's geometry. `village-session.js` binds the Village instance whatever the active zone id reads, and its restore takes an optional `isWalkable` check; a seamless crossing no longer resets the player. These are the groundwork for walking between areas without a fade.
- Story slots and the Free Play world now share one save. Opening an older save keeps a backup and continues it, and the title lists Story and Sandbox together. The title logo stays visible on a phone.
- Rebuilt the Neighborhood's plain blocks as Gus's and Maya's houses (roofs, doors, name plaques, lit windows), Lila's cottage with a striped food-stall awning, a wildflower Corner Bed, a mailbox row with mint, and curb stones, so every forage spot has something to look at.
- Made arriving in the Neighborhood or the Village say what is there, matching the World Map cards.
- Refined the 3D gardener character model with a shirt collar, rolled sleeve and ankle cuffs, apron shoulder straps, stitched front pocket, back waist sash with tied bow, ears, upturned hat brim with tucked garden sprout, and handcrafted miniature held tools (watering can, trowel, harvest basket, glass cloche, mulch scoop); added seven expressive non-blocking animations (`water`, `harvest`, `mulch`, `protect`, `pet`, `wave` on `V`, and `celebrate` on `C` + keepsake awards) across the yard, Village, Neighborhood, and Cottage.
- Added a smooth player-follow camera (`zone-camera.js`) across Story Mode's Neighborhood and outer exploration zones (Meadow, Forest Edge, Market Square, Riverside, Greenhouse, Festival Grounds) so the camera tracks the gardener while walking instead of staying fixed, while keeping portrait phone framing intact.
- Upgraded Old Gus's 3D character model in Story Mode and the Free Play Village to match the stylized gardener rig proportions, adding weathered overalls with brass hardware, a neckerchief, silver hair/beard/eyebrows, a wide-brim sun hat with leather band and wheat sprig, a gnarled walking cane, animated stride legs, and aligned Village resident sizing.
- Story Mode's high-quality yard is cheaper to draw without changing the layout or controls: pixel ratio caps at 1.5, antialiasing lives only on the colour-grade pass (2x, not a second full-screen MSAA buffer), the 2048² sun shadow updates when the sun or a moving character changes rather than every frame, grass no longer samples that shadow map, and the lawn mesh is 32×32 instead of 128×128. A Mid graphics preset now sits between High and Low in the pause menu.

### Added
- Added a CI scene budget gate (`story-mode/tests/scene-budget.mjs`, `scene-budget.json`) that renders every scene at phone size and fails when draw calls or triangles regress, or pass the 30 fps budget for a ~2020 phone. Added the `world` block to `specs/WORLD_MAP.json` (chunk offsets and seams for seamless walking, not read by the game yet) with a checker, `src/scene/world/world-layout.js`.
- Added ARIA, a calico cat who lives in Mom's Garden: she walks a fixed loop of favourite yard spots to nap in the sun, watch the birdhouse, groom by the rain barrel and loaf on the porch, and you can walk up to pet her and open her inspect sheet.
- Added a Garden OS logo (an isometric raised bed with a leaf cursor) to the title screen, and a full-screen loading screen with the logo, a stage label, a progress bar and a Reload button if loading stalls.
- Added a Skills tab to the Backpack (press `K`): each skill's level, progress, next unlock and how to earn XP, in a Backpack that now docks full height in the right sidebar on tablets and desktops.
- Added a Where you are map to the top of the pause menu and a drawn map of places and paths to the World Map sheet; the Free Play map now lists The Village next to Your Garden.
- Marked the Neighborhood exit to Your Garden and showed feedback when a tap-to-walk route is blocked.
- Added a playable V1 Cottage Interior (`Your Cottage`, entered via `E` or click at the backyard porch steps in Story Mode and Free Play) with a sunlit Kitchen & Mudroom diorama, smooth follow camera, indoor minimap floorplan, and six interactive stations: Kitchen Counter (Crafting/Recipes), Brick Hearth & Keepsake Mantel Shelf (displays earned trophies), Calvin's Hearth Bed (inspect & pet Calvin indoors), Garden Journal Desk, Mudroom Wardrobe Mirror (live Gardener Profile customizer), and the Back Porch Doormat exit.
- Made Calvin and seven backyard objects (Cedar Wheelbarrow, Cedar Rain Barrel, Oak-Shade Garden Bench, Fence-Post Birdhouse, Copper Watering Can, Garden Tool Corner, and Cottage Doorstep Pots) inspectable in Story Mode and Free Play via walk-up `E` prompts, direct click/tap, or right-click menu — complete with Calvin's portrait, season-aware field notes, and a live `Pet Calvin` reaction with happy tail wag and hop animations.
- Added a collapsible 2D corner minimap HUD (`#hud-minimap`) for the Free Play Village and Story Mode exploration zones showing streets, buildings, plots, shops/exits, live NPC locations with `!`/`?` quest markers, player facing cone, and one-click World Map (`M`) access.
- Added Calvin's 3D-scan fur coat texture (`#111`), remappable keyboard shortcuts with a `?` / `F1` Controls overlay (`#95`), and portrait camera aspect preservation when entering Story Mode zones (`#88`).
- Added a kneeling planting animation for the gardener in Story Mode (`#90`), an origin-agnostic `GOS_SITE_BASE` Pages build plus planner-wide checksummed backup/restore on `journal.html` (`#69`), and `MISSING_PART` yard-prop diagnostics with regression coverage (`prop-kit.test.js`).
- Added opt-in M2.1 Cloud Save support for Free Play in the Pause menu (`Cloud Save`), with Privacy Note v1 gating, anonymous Supabase auth + handle rules, optimistic revision conflict resolution, data export, account deletion, and local-only offline fallback; cleared the default unauthenticated authority meta URL so live play stays local-only unless opted in.
- Added Daily Crossword to the Story Mode title screen, opening Cross-Pollinate in a new tab.
- Replaced the droning seasonal ambient hum with a 6-track procedural Web Audio soundtrack (*Porch Coffee & First Sprouts*, *South Philly Sun*, *Cedar Bed Gold*, *Still Soil*, *Bramble Lane Bounce*, and *Block Party Jam*), warmer filtered SFX, automatic season/village/festival switching, and a Music Jukebox control in the Pause menu.
- Added four Story Mode street neighbors (Pat, Sam, Jo and Robin) who live in the Neighborhood all year and hand out 15 small town errands, at least one every chapter, paid in reputation, XP and garden supplies.
- Added click and tap to walk in Story Mode: tap open ground to walk there (a ring marks the spot), or tap a neighbor, sign or exit to walk up and use it; the stick and WASD still take over, and bed taps still plant.
- Added a "Next:" line to the Story Mode quest tracker plus a bobbing beacon and ground arrow that point to the next thing to do: a neighbor with a request, a turn-in, or the exit toward them.
- Saved Free Play as an independent world that resumes after refresh, with checksummed save export/import kept separate from the three Story slots.
- Added a walkable village to Free Play, where you can walk or tap your way to your garden, the Seed stand, the Seed box, the Tool shed and the Compost bin. The shops spend your coins, harvests leave compost scraps for the bin, and the yard gained a wheelbarrow, rain barrel, bench and birdhouse.
- Added maskable app icons to the Garden OS and Story Mode manifests, so Android's adaptive launcher shows the whole tulip on a cream tile instead of cropping or letterboxing it.

### Fixed
- Corrected the how to play page and the feature list: Free Play saves as its own Sandbox world and resumes after a refresh. Only Story Planner is session-only.
- The optional Village e2e job now passes on a slow-GPU self-hosted runner (walter-garden-os, or any name in the `GARDEN_OS_SLOW_GPU_RUNNERS` repo variable): there the screenshot scenarios run in one lane instead of three and every browser wait timeout is stretched x3 (`tests/slow-gpu.mjs`), the seamless e2e waits too. Fixed "let it settle" sleeps before captures now wait for the game to draw its next frames instead. Screenshots, assertions and budgets are unchanged; other runners keep 3 lanes and the same timeouts. The job limit is 60 minutes.
- On phones, the walk-up "Tap" prompt now steps aside when it would sit on the "Back to village" button or another HUD button or panel. Desktop and tablet placement is unchanged.
- Walk-up prompts ("E" / "Tap", including ARIA the cat, Calvin, neighbours, forage patches, exits and yard objects) now show in every season phase while you can move, not only in Planning. They still hide during pauses, cutscenes and dialogue, and while a panel locks movement. Bed squares still only offer their prompt in Planning, when planting and tools work.
- ARIA the calico cat is easier to find and pet. She now naps, grooms and loafs behind the bed where a phone can see her from the start, her sleep Zs are clear blue letters that rise from her head instead of tiny dots, and tapping her walks the gardener over to pet her even when she is just behind the bed.
- Fixed three HUD overlaps on larger screens: the Village arrival toast no longer runs under the minimap on desktop and landscape tablets, the open minimap on portrait tablets shows the full zone name (it read "VILLA…"), and on portrait tablets the zone hint now sits under the objective line instead of on top of it.
- Fixed the zone minimap: it no longer shows a wrong fixed North badge, draws trees as trees instead of houses, shows the foraging spots the objective counts, and has an Exit key.
- Fixed walk-up prompts covering the gardener on tablets: the prompt now steps above the head (or below the feet near the top of the screen).
- Kept long Story Mode garden-bed labels inside their markers without moving the labels.
- Returned players from the Neighborhood to a clear spot beside the raised bed and recovered saves that placed players inside the bed.
- Fixed Free Play village NPC prompts (`Talk to Old Gus`, etc.) failing to open dialogue by preserving `npcId` and `plotId` in the village trigger adapter and ignoring duplicate `E` presses while a dialogue panel is open.
- Hid the Free Play village prompt while NPC dialogue is open and disabled public production source maps by default in `story-mode/` (`VITE_SOURCEMAP=true` opts in).
- On a phone-shaped screen, the village camera sits lower and a little closer so the character reads as a person and the street ahead stays in view, instead of a near top-down sliver. Desktop and landscape framing is unchanged.
- Fixed the Story Mode backpack sheet running under a phone browser's URL bar: its height now follows the visible screen.
- Replaced the arrow glyph on weak Garden Painting cells with a drawn marker, so it looks the same on every font and screen readers no longer announce "down arrow".
- Fixed a Story Mode market loop where buying in one season and selling or bartering in another made free credits. Sell prices now stay under the cheapest buy price of any season, and every trade settles on the save authority.
- Fixed Story Mode travel snapping back to the previous zone when the save confirmation for an earlier trip arrived late.
- Fixed Story Mode switching to a second home plot bed when the player arrived at the home plot.
- Fixed the quest tracker covering the world map and trade panel.
- Fixed the Story Mode shop and compost sheets running under a phone browser's URL bar: their height now follows the visible screen.
- Story Mode How To Play × now dismisses the full blur overlay (not only the inner sheet), so Continue is clickable again without a reload.
- Harvest dialogue now uses singular/plural correctly ("1 thing" / "N things", "1 pull" / "N pulls") instead of always pluralizing.
- Story Mode hides the floating light/dark toggle during play and offers Theme in the pause menu, so the toggle no longer covers panel close or Travel buttons.
- Story Mode now links its own unhashed `manifest.webmanifest` with icons shipped under `story-mode/icons/`, fixing the manifest icon 404 (doubled `assets/assets/...` path) on both GitHub Pages and local `vite preview`; the root `manifest.json` keeps its relative icon paths.
- Story Mode pause menu scrolls inside short viewports (e.g. 1024×570) with the title and × pinned, so the close button is always reachable without Esc.
- Story Mode pause menu now follows the dark theme when switched from the pause Session panel.
- How To Play table cells, pills, callout labels, and grades use dark ink on the paper sheet so Overview/Controls text is readable in both themes.
- Calvin's dialogue portrait resolves via `import.meta.url` so it loads under the Story Mode base path instead of the site root.
- Fixed Story Mode never loading the 40 new crop textures: they are now registered in the sprite loader manifest, so crops render their authored art instead of procedural stand-ins.
- Story Mode pause menu, profile editor, journal, story log, and bug-reports sheets now play the `ui_click` SFX when opened or closed, routing through the existing audioManager guard so sounds are silent before the first user gesture.
- Fixed story-mode supportFit to return 2.0 for climbing crops placed in the trellis row when the trellis is disabled, matching the SCORING_RULES.md Factor 2 spec (previously returned 1.0, losing the proximity bonus). Score-explain now shows a distinct "partial credit" verdict for the 2.0 state instead of the full-penalty bad message.
- Story Mode: Main Menu then Continue no longer leaks the previous game session. Click listeners on the static HUD and pause buttons are now removed at session cleanup (one AbortController per session), the old renderer's WebGL context and the startup WebGL probe context are released, and stale handlers no longer fire again on each click. Six round trips now leave 0 live WebGL contexts and a flat heap (headless Chrome probe: 4 live contexts and 13.8 MB before, 0 and 5.2 MB after).
- Story Mode: weather, day/night, atmosphere animation and camera easing now follow real frame time (capped) instead of a fixed 1/60 s step, so they no longer run at double speed on 120 Hz displays. Manual ticks (`window.advanceTime`, tests) still step 1/60 s.
- Added explicit SVG favicon link tag to all five user-track pages so the browser resolves the tab icon from assets/ instead of requesting the missing /favicon.ico, eliminating a console 404 on every cold load.
- Fixed the Free Play village showing no prompt, and E doing nothing, after you reloaded while standing at the Seed stand or the compost bin.
- Fixed Free Play harvests losing all their compost scraps when the backpack was nearly full. The scraps now fill the free space, and a "Your backpack is full." message tells you when some were left behind.
- Fixed the open world phases smoke failing silently on a Windows CI runner: it now starts npm through a shell there, as `verify-all` already does, and prints the error if npm cannot start.
- Fixed the Village e2e CI job starting its dev server before taking the machine's browser lock. With two runners on one machine, a second job could find the first job's server on port 4318 and test code it never checked out. The lock now covers the whole step, and the job refuses to test a server it did not start.

### Added
- Added two authored choices to all 25 Story Mode quests, and neighbors in other zones now remark on the choice you made.
- Added more garden beds to Story Mode: craft a raised bed kit, build up to 3 beds in the home plot, and switch beds from the pause menu. Each bed keeps its own crops, soil, and history, and parked beds carry into the next season.
- Added installable content packs to Story Mode: install pack files from the pause menu, find modded crops, quests, and neighbors tagged in play, and read the reasons when a pack is refused.
- Added trade previews with Confirm, barter, named traders with rotating stock, and a 3 season price history to the Story Mode market.
- Added forage spots in every Story Mode zone with seasonal finds, so every crafting material can be gathered in play.
- Added lock reasons and wild crop progress to the Story Mode world map.
- Maintenance: generated the save authority's reward, market, crafting, and world tables from specs with a drift check, removed a stale duplicate world map spec, and extended the post deploy live smoke to 8 zones, 3 forage spots, and a parked bed, and stamped Story Mode's build-meta.json with the commit it was built from.
- Added Story Mode crop textures for the remaining 26 crops (parsley, cilantro, dill, chives, broccoli, compact_cabbage, kohlrabi, pole_beans, beit_cucumber, bush_cucumber, nasturtium, mizuna, tatsoi, mustard_greens, ghost_pepper, lemon_tree, vanilla_orchid, wild_rice, shiitake_mushroom, watercress, wild_clover, wild_garlic, woodland_strawberry, prairie_onion, meadow_sage, marsh_marigold), so every crop in the spec now renders an authored texture (256×256 RGBA, Grok batch 4).
- Added Story Mode crop textures for beet, garlic, scallion, and turnip (256×256 RGBA, white-background removed, Grok batch 3 of 40 missing crops).
- Added Story Mode crop textures for kale, chard, head_lettuce, red_lettuce, and bok_choy (256×256 RGBA, white-background removed, Grok batch 2 of 40 missing crops).
- Added Story Mode crop textures for compact_tomato, pepper, slicing_cucumber, zucchini, and eggplant (256×256 RGBA, white-background removed, Grok batch 1 of 40 missing crops).
- Added scripts/smoke-live.cjs: Playwright live-site smoke test for the five user-track pages. Runs through the CCR agent proxy by passing proxy CA SPKI hashes via --ignore-certificate-errors-spki-list, so B4 checks no longer fall back to curl-only.
- Added one visible, light-default light/dark preference across all canonical
  public routes, including Story Mode, with saved cross-route selection and
  WCAG AA token/browser contrast gates.
- Added one shared PWA registration path, a suite-level manifest identity, and
  a browser release gate that proves service-worker activation and offline Home
  reload.
- Added keyboard-native Story Mode selection, arrow navigation, explicit
  persistent versus session-only mode copy, and in-session Free Play/Story
  Planner reminders.

### Changed
- Sped up the first load of Home, Planner, Doctor, Beds and How It Thinks on phones: the deploy now compiles their JSX ahead of time, so the browser no longer downloads and runs the 650 KiB babel-standalone compiler before drawing the page.
- Reconciled v4 references in HANDOFF.md, FEATURES.md, and README: active v5 surfaces now listed correctly in Root Track table, nav track updated to current two-track model, crop count updated to 51, recipe count corrected to 8, Cross-Runtime Scoring updated to reference gos-suitability-core.js, Code Entry Points and Roadmap sections reflect shipped Phases 1-9, Season Engine and Today Coach sections marked as archived references.
- Reconciled the implementation plan, progression roster, gameplay guide,
  hosted-route inventory, brand theme policy, and UI backlog with current v5 and
  Story Mode reality; printable plan is the next bounded active-v5 slice and
  live weather follows under explicit offline/privacy contracts.

## [Unversioned - 2026-09-06] Story Mode Pages recovery, save durability, and release hardening
### Added
- Added transparent Story Mode crop textures for cherry tomato, carrot, onion,
  bush beans, and peas so the highest-priority missing crops render as authored
  plants instead of procedural stand-ins.
- Added Export Save Backup and Import Save Backup to the Story Mode pause menu
  so a save slot can be downloaded as JSON and restored later, closing the
  data-loss path where Danger Zone deletes destroyed the only copy of a save.
- Added an Export Reports button to the Story Mode Bug Reports sheet that
  downloads every saved report as one JSON file, so filed bugs can finally
  reach a maintainer instead of staying trapped in localStorage; the save
  toast now points at the export path. (audit M-4, issue #41)
### Changed
- Hardened the public authority API: request bodies are capped at 64KB,
  session ids, seeds, and game ids are validated before storage writes,
  Upstash session and per-session ledger keys expire (default 60 days,
  `GOS_AUTHORITY_SESSION_TTL_SECONDS`), the global ledger is length-capped
  (`GOS_AUTHORITY_LEDGER_MAX_ENTRIES`), and the Vercel handler enforces a
  per-caller fixed-window rate limit (`GOS_AUTHORITY_RATE_LIMIT`,
  `GOS_AUTHORITY_RATE_WINDOW_SECONDS`) plus an optional origin allowlist
  (`GOS_AUTHORITY_ALLOWED_ORIGINS`).
### Fixed
- Made the Story Mode context-menu release gate target a rendered, unobstructed
  bed cell with a real browser right-click after viewport resize, removing the
  timing-sensitive synthetic event that blocked Pages despite a working menu;
  secondary-clicks now also preserve the control to which Escape returns focus.
- Updated crop-count regression assertions to the canonical 51-crop roster so
  the Pages deploy gate passes again after the red_lettuce spec addition.
- `scripts/verify-all.mjs` now runs on Windows by spawning npm through a shell
  (npm is `npm.cmd` there and cannot be spawned directly).
- Replaced U+2713 check mark glyph in planner score chip with ASCII '+' per brand-rule no-Unicode policy.
- Maintenance: converted the shop-panel test to the standard
  `@vitest-environment jsdom` pragma, removing the dynamic jsdom import that
  could exceed the 10s beforeEach hook timeout on a cold start. (audit M-3)

## [Unversioned - 2026-08-09] Story Mode field-kit design language
### Added
- Added a versioned design-audit deployment prompt with explicit run controls,
  a four-part source-mapping gate, and measurable release acceptance checks.
- Added arrow, Home, End, and Escape navigation to Free Play context actions,
  including disabled-item semantics and focus return to the prior control.
- Added a release-blocking Story Mode field-kit check across four desktop and
  two supported phone viewports, with the same gate repeated after deployment.
### Changed
- Unified the Story Mode HUD, current task, season calendar, tool dock, context
  menu, and progression action into one warmer and more legible field-kit
  design language across desktop, ultrawide, and supported phone layouts.
### Fixed
- Removed duplicate progression emphasis and aligned the planning objective
  copy with the visible Start Season action.
- Kept the mobile tool tray above Plant, Backpack, and progression controls so
  every action remains visible and independently targetable.

## [Unversioned - 2026-08-09] Field Companion update and Free Play right-click menu
### Added
- Added a RuneScape-style right-click menu to Story Mode Free Play: context
  actions on bed cells and world objects (Plant, Water, Harvest, Protect,
  Mulch, Remove, Examine, travel, forage, Walk here) with walk-then-act
  auto-movement to the target.
### Changed
- Shipped 15 Field Companion improvements across Home, Beds, Planner, Doctor,
  Journal, Story Mode, and the guides: canonical entry point, truthful empty
  first-run state, single date and season authority, and outdoor mobile
  usability at 320, 375, and 430 px widths.
- Replaced Story Mode's noise-based seasonal ambience with deterministic
  generative pentatonic pads per season.
### Fixed
- Hardened the right-click menu against 15 verified defects: Escape no longer
  toggles the pause menu, dismissal clicks no longer fire the equipped tool,
  interior bed rows are reachable via a bed-edge reach fallback, and queued
  actions re-validate phase and zone on arrival.
- Fixed a brand-rule violation by replacing the score-key check glyph with the
  Icons.check SVG.
- Restored the registry sync script lost in the Desktop-to-Code migration.

## [Unversioned - 2026-07-11 to 2026-07-20] v5 recovery and economy authority
### Changed
- Routed crafting spend, recipe validation, and quest, festival, and harvest
  reward derivation through the authoritative game server.
### Fixed
- Restored the v5 What-If experiments and family recipe bridge lost during a
  rebase, with a fresh service-worker cache.
- Fixed broken PWA installs caused by the service worker precaching deleted
  v4 pages; removed dead sitemap and doc links.

## [Unversioned - 2026-07-06 to 2026-07-09] Server authority, v5 cutover, Story Mode visual overhaul
### Added
- Added an authoritative game server for Story Mode (engine core, worker,
  IndexedDB cache, deployable API on Vercel KV) with saves restored from
  authority.
- Added camera-relative movement and gardener profiles with palette variants.
### Changed
- Cut the user track fully over to v5: archived the v4 planner, doctor, and
  How It Thinks pages and repointed all links.
- Routed planting, watering, harvest, protection, cooldowns, tool durability,
  and item grants through server authority.
- Overhauled Story Mode visuals: golden-hour title art, fixed tone mapping,
  procedural growth-stage sprites for all 43 crops, watered-soil tint, and
  planting pop-in effects; rebuilt the player character and Calvin the
  sheepdog models.

## [Unversioned - 2026-07-03 to 2026-07-04] Graphical sprint and SEO
### Added
- Added a Why-this-score suitability explanation to the v5 planner.
- Added the cast portrait strip and visual reward gates to Story Mode zones.
### Changed
- Improved SEO metadata coverage across pages; polished the Philly backyard.
- Maintenance: pinned GitHub Pages deploy actions, fixed smoke verifiers.

## [Unversioned - 2026-06-22 to 2026-06-24] Reasoned export and open-world phases 5 to 8
### Added
- Added schema-backed reasoned export to the v4 planner.
- Added a market economy with price schedules, a content-pack loader and
  validator with example packs, and an expanded quest deck to Story Mode.
### Fixed
- Fixed open-world QA blockers and added an open-world smoke check.

## [Unversioned - 2026-04-25 to 2026-04-30] v5 user-track suite
### Added
- Added the v5 mobile-first suite: Hub, tap-to-paint Beds, vertical-timeline
  Planner, Doctor, and a local-first Garden Journal with per-cell logs.
- Added cross-device sync with hardened worker and import security.
- Added the mom's-garden beds workflow with plant profiles and safer editing.
### Changed
- Reordered navigation to HUB | PAINT | PLAN | DOCTOR | JOURNAL with
  cold-start routing and tablet and desktop breakpoints.
- Unified one shared suitability model across Painting and Doctor.
- Refreshed the landing page around the v5 Hub.

## [Planner v4.5] - 2026-04-22
### Added
- Added Today's Garden Coach: live Open-Meteo forecasts, a frost alert
  banner, and a Today task panel with Mark done, Snooze, and Undo.
- Added persistent weather site settings with City, ST lookup and fallback.
### Changed
- Refactored the world into 8 zones behind a shared contract module.
- Maintenance: version bump, service-worker cache refresh, FEATURES entry.

## [Unversioned - 2026-03-29 to 2026-04-05] Story Mode public release
### Added
- Released Story Mode to the public site at /story-mode-live/ alongside the
  finalized hub and planner roadmap.
- Added the Garden Doctor symptom-triage page.
- Added focus-visible and reduced-motion accessibility support to Story Mode.
### Fixed
- Fixed the Story Mode deploy path and CSS base path; fixed a startup crash.

## [Unversioned - 2026-03-21 to 2026-03-26] Story Mode buildout
### Added
- Added Story Mode, a mobile-first 3D garden game (Vite + Three.js): title
  screen with 3 save slots, pause menu, backpack, full Philly backyard
  environment, 35 authored cutscenes, and Calvin the sheepdog.
- Added the Let It Grow layer: 8-zone world map, 25 quests, skills, crafting,
  foraging, NPCs, reputation, festivals, market shop, day-night cycle, and a
  sandbox mode.
### Changed
- Aligned Story Mode scoring with the planner as ground truth, with 170+
  integration tests and save migration.

## [Unversioned - 2026-03-16 to 2026-03-20] v4 hardening, brand, and PWA
### Added
- Added the brand identity: shared theme, brand imagery, video hero home
  page, and brand guide.
- Added PWA support: manifest, service worker, offline capability.
- Added planner phases 1 to 3: scoring explainer, planting calendar with
  print layout, and per-cell harvest tracker.
### Changed
- Expanded the crop roster from 19 to 38 crops, reconciled across surfaces.
### Fixed
- Patched 23 bugs across Planner v4 and Season Engine v3; hardened engine
  saves with crash-safe parsing and APP_VERSION stamps.

## [Planner v4.4] - 2026-03-15
### Added
- Added the Score Explanation panel: each cell's score broken into six
  weighted factors plus a full adjacency report, with the limiting factor
  highlighted.
- Added workspace export and import as .gos.json with schema validation and
  version migration; published gos-schema.json as the formal data contract.
- Added the sun direction model with directional light scoring.
- Added the Fairness Tester and the How It Thinks scoring guide.
- Released the Season Engine v3 campaign game as its own hub entry.
### Changed
- Split navigation into user and dev tracks; accessibility pass (skip links,
  contrast, semantics).

## [Planner v4.3] - 2026-03-14
Ported from the archived changelog; long-form detail (including v4.3.1
patches and stats) in archive/DOC garden-os-changelog.md.
### Added
- Added derived cell traits (trellis row, protected, critter safe, access
  priority) computed in one zone pass and stamped onto cells.
- Added crop validity with hard and advisory severities and per-cell issue
  icons.
- Added the scoring system map and interactive scoring visualizer pages.
- Added a cross-page nav bar across index, planner, build guide, ops guide.
### Changed
- Replaced ad hoc cage checks with trait-based scoring and autofill.
- Migrated persistence to the schema v1 workspace envelope with legacy
  gardenOS_v4 and URL-hash loading; cage wall behavior now uses runtime
  overrides instead of mutating stored settings.
- Replaced the ops guide with the complete 7-section expandable version.

## [Planner v4.2] - 2026-03-14 (reconstructed)
Absent from the archived changelog; reconstructed from the release commit.
### Added
- Added the Cage tab: cage, rear-trellis, and wire-side toggles with cage
  visuals, door indicator, and zone-aware scoring bonuses.
- Added cherry tomato (crop 44), TRELLIS and PROTECTED palette badges, the
  Mom's Sanctuary goal, and an 8x4 default bed with compatible saves.
- Folded the cage build guide and ops guide into the Garden OS suite.

## [Unversioned - 2026-03-12] Repository goes public
### Added
- Published the v1 to v4 planner lineage to GitHub with Pages hosting and a
  deploy-on-push workflow.

## [Planner v4.1] - 2026-03-11
Ported from the archived changelog. Stability and security release.
### Fixed
- Fixed the share link dropping the USDA zone setting.
- Fixed the N-S orientation penalty over-selecting columns on narrow beds.
- Fixed division-by-zero in sun scoring, stale cell selection after resize,
  duplicate water-mismatch warnings, undo-stack pollution on first visit,
  double cellIssues computation, and live-bed mutation during scoring.
### Security
- Added escapeHtml across all render paths, a Content Security Policy,
  payload size limits, full settings validation with allowlists, prototype
  pollution guards, and removed all 22 inline event handlers.

## [Planner v4.0] - undated (reconstructed; documented 2026-03-11)
Ported from the archived changelog. Initial release of the raised bed
planner: 43 crops in 8 categories, 3-panel layout, scoring engine (sun,
companions, water, season, goals), auto-fill by goal, undo and redo,
variable bed sizes, zone map, per-cell inspect, crop search, succession
badges, share by URL, localStorage persistence, responsive layout.
