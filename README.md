# Port Verano

Original low-poly open-world crime sandbox for the browser (Three.js r160, plain ES modules, no build step, no asset files). All six milestones are in: city, vehicles, combat/police, economy, aircraft/boats/drones, missions.

## Run
ES modules need HTTP (not `file://`). From this folder:

```powershell
pwsh -File serve.ps1 -Port 8080
```
Open http://localhost:8080. Any static server works too (`npx serve`, `python -m http.server`).
For a phone on the same Wi-Fi: `pwsh -File serve.ps1 -Port 8080 -Lan` (admin shell), then open `http://<PC-IP>:8080`.
Progress saves to the browser (localStorage) every 30 s, after purchases and missions. Clear site data to start over.

## Controls
| | Desktop | Touch |
|---|---|---|
| On foot | WASD move · mouse look · Shift sprint (hold) / Caps Lock run toggle · Space jump · LMB shoot · RMB aim · R reload · Q weapon wheel / mouse wheel cycle · F interact · E or F enter vehicle | Left joystick · right-side drag · RUN · JUMP · FIRE · AIM · WPN · USE · ENTER |
| Car / bike | W/S gas, brake/reverse · A/D steer · Space brake · Shift drift · H horn · N radio · E or F exit | Joystick · BRAKE · DRIFT · HORN · RADIO · EXIT |
| Plane | Space/Shift engine power up/down · W climb / S dive (brake on ground) · A/D bank | Joystick · THR+ · THR− |
| Helicopter | Space rise · Shift sink · W/S tilt · A/D yaw | Joystick · UP · DOWN |
| Boat | Like a car | Joystick |
| Drone | G launch/recall · WASD fly · Space/Shift up/down · LMB fire (attack drone) | Phone → Stats → Launch · UP · DOWN · FIRE · EXIT |
| No mouse capture (embedded browsers) | Cursor aims and shoots where you point · push the cursor to a screen edge to turn | |
| Menus | Tab/M map · T phone · Esc pause | MAP / tap minimap · ☎ · II |

## Modules (`js/`)
| File | Role |
|---|---|
| `main.js` | Renderer, shared game context `G`, state machine (loading → ready → playing ⇄ paused / map / menu / dead), main loop |
| `citymap.js` | Deterministic layout: districts, road grid, traffic lights, runways, GPS, 2D city drawing |
| `world.js` | Chunk streaming, seeded generation, InstancedMesh buildings/trees/signals, collision & raycasts, LOD |
| `environment.js` | Day/night, sun/moon, fog, weather (clear/rain/fog) with rain streaks |
| `player.js`, `camera.js`, `input.js` | Character, chase/aim camera, unified keyboard/mouse/touch input with draggable layout |
| `vehicles.js`, `traffic.js` | 8 road vehicle types, arcade handling, stunt-ramp jumps; traffic AI, pursuit AI, collisions, damage → fire → explosion |
| `craft.js` | Planes, helicopters, boats (shared vehicle interface), player scout/attack drone, airport/marina spawns |
| `combat.js`, `peds.js`, `police.js`, `gangs.js` | Weapons & explosions; pedestrians & armed AI; 1–5★ wanted with search zone; gang turfs & takeovers |
| `economy.js`, `casino.js`, `clubs.js` | Shops, properties, businesses, garages, hangar, trafficking, couriers, phone; casino games; club interiors with the 18+ VIP lounge |
| `missions.js` | Mission engine, 9-mission story, races, taxi, vigilante, armored-truck heist, stunt jumps, 30 seashells |
| `particles.js`, `audio.js` | Particles; procedural engine, skid, crash, horn, guns, siren, club music and 3 radio stations |
| `menus.js`, `ui.js`, `save.js`, `data.js`, `settings.js`, `i18n.js`, `utils.js` | Panels & weapon wheel, HUD/maps, save system, static data, quality presets, EN/DE text, helpers |

## Content overview
- **Story** (orange beam on the map, F to start): Fresh Off the Ferry → Collections → Hot Wheels → Dock Rats → First Shipment → Heat Wave → Sky Courier → The Gilded Job → King of Port Verano → Northgate Welcome → Cedar Ridge Cookout → Wrong Number → Velvet Rope → Dust Devil → Penthouse (15 missions).
- **Side activities** (phone → Missions): 3 street races with medals, taxi fares, vigilante levels, armored-truck heist; 6 unique stunt jumps (yellow ramps); 30 golden seashells.
- **Shops**: 2 gun shops, 2 clothing stores, food stands (heal), pharmacy (first aid, vest, energy drink), Sunline Motors car dealer, respray, garages, hangar.
- **City**: Meridian Center, Palm Hollow, Ironwake Docks, Coral Strip, airport, Dustline Flats, plus Cedar Ridge (west) and the Northgate skyline in the far north.
- **Clubs**: entry, drinks, VIP lounge and private dances are free for now; the 18+ VIP lounge is the gold door at the back left of The Velvet Room. Booths 2–3 play a 30-second private dance scene, booth 4 a 38-second two-dancer VIP experience (dimmed room, slow track, push-in camera; clothed, no contact; E/F skips). Dancers wear matte, sequined or latex-look outfits, some with fishnet stockings.
- **Vehicles**: sedan, hatchback, SUV, pickup, muscle car, sports car, taxi, limousine, city bus, van, truck, motorbike, plus police/SWAT/army; buy them at Sunline Motors.
- **Storefronts**: every shop, casino, club and business has its own building with a lit name sign, awning and shop window.
- **Police**: crimes need a witness; carjacking is reported only sometimes, parked cars may set off an alarm. Pursuit cars intercept, flank and ram (PIT); cops on foot strafe, flank and spread out.
- **Realism**: street lamps with light pools at night, headlights on your car, wet darkened roads in rain, muzzle flashes that light the scene, car body pitch and roll, speed-based field of view, filmic tone mapping and gradient sky, blood and bullet-impact effects, bodies fall and bleed, wounded people limp, civilians cower when aimed at, hip fire is less accurate than aiming, damage falls off with range, badly hurt player moves slower.
- **Skills** (phone → Stats): driving (grip), shooting (accuracy), flying (turn rate), stamina (sprint drain) improve as you play.
- **Performance**: instanced buildings/trees/markers, one draw call per vehicle and pedestrian, pooled particles/peds/vehicles/projectiles, chunk streaming with view-distance fog, quality presets (Low/Medium/High) for phones.
