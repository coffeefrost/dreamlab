/**
 * One ordered vocabulary for local compilation and prompt review. Specific
 * compounds precede their nouns; style words (stealth, industrial) don't
 * take over. Patterns are stateless because the review path reuses them.
 */
export const ARCHETYPES = {
  vtol: /\b(?:e?vtols?|drop[ -]?ships?|tilt[ -]?rotors?|ospreys?|twin[ -](?:ducted[ -])?rotor(?:s| helicopter)|air ambulances?)\b/i,
  drone: /\b(?:quad[ -]?(?:copters?|rotors?)|drones?|uavs?|multirotors?)\b/i,
  formula: /\b(?:formula[ -]?(?:one|1)|f1|indy[ -]?cars?|open[ -]?wheels?|grand prix)\b/i,
  helicopter: /\b(?:helicopters?|choppers?(?! bike)|gunships?|helis?)\b/i,
  jet: /\b(?:jets?(?![ -]?skis?)|fighters?|planes?|aircraft|bombers?|interceptors?|f-?(?:22|35)|airplanes?|aeroplanes?)\b/i,
  rocket: /\b(?:rockets?(?![ -](?:engines?|boosters?|motors?)| pods?| launchers?)|launch vehicles?)\b/i,
  saucer: /\b(?:ufos?|saucers?)\b/i,
  spaceship: /\b(?:space[ -]?ships?|star[ -]?ships?|shuttles?|spacecraft|star[ -]?fighters?|space cruisers?)\b/i,
  sailboat: /\b(?:pirate ships?|galleons?|sail[ -]?boats?|frigates?|tall ships?|schooners?)\b/i,
  boat: /\b(?:boats?|yachts?|speedboats?|vessels?|jet[ -]?skis?|cruisers?|ships?)\b/i,
  train: /\b(?:trains?|locomotives?|subways?|railcars?)\b/i,
  excavator: /\b(?:excavators?|bulldozers?|diggers?|cranes?|backhoes?|loaders?|forklifts?)\b/i,
  motorcycle: /\b(?:motor[ -]?(?:cycles?|bikes?)|bikes?|speeders?|scooters?|motos?|cycles?)\b/i,
  tank: /\b(?:tanks?|panzers?|apcs?|howitzers?|halftracks?|armou?red vehicles?)\b/i,
  rover: /\b(?:rovers?|moon bugg(?:y|ies)|lunar bugg(?:y|ies))\b/i,
  truck: /\b(?:trucks?|pickups?|suvs?|jeeps?|hummers?|cybertrucks?|vans?|bus(?:es)?)\b/i,
  car: /\b(?:(?:super|hyper|race|sports?)?cars?|coup[eé]s?|sedans?|ferraris?|porsches?|lambos?|lamborghinis?|mustangs?|bugg(?:y|ies))\b/i,
  dragon: /\b(?:dragons?|wyverns?|wyrms?|drakes?)\b/i,
  spider: /\b(?:spiders?|hexapods?|scorpions?|crabs?|arachnids?|walkers?|striders?|beetles?)\b/i,
  dinosaur: /\b(?:dinosaurs?|dinos?|t[ -]?rex|tyrannosaurus|raptors?|kaiju)\b/i,
  shark: /\b(?:sharks?|whales?|dolphins?|orcas?|fish)\b/i,
  bird: /\b(?:birds?|eagles?|hawks?|falcons?|owls?|phoenix(?:es)?|ravens?|griffins?)\b/i,
  quadruped: /\b(?:cats?|dogs?|wol(?:f|ves)|horses?|lions?|tigers?|panthers?|pupp(?:y|ies)|kittens?|fox(?:es)?|bears?|unicorns?|stallions?)\b/i,
  machine: /\b(?:robot(?:ic)? arms?|cnc|mills?|milling|lathes?|routers?|press(?:es)?|printers?|welders?|machines?|factor(?:y|ies))\b/i,
  mech: /\b(?:mechs?|mechas?|titans?|robots?|cyborgs?|androids?|bots?|golems?|monsters?|beasts?)\b/i,
  sword: /\b(?:swords?|katanas?|blades?|excalibur|daggers?|sabr?e(?:r)?s?|lightsabers?)\b/i,
  axe: /\b(?:axes?|axs?|hatchets?|halberds?|hammers?|mallets?)\b/i,
  computer: /\b(?:pcs?|computers?|battlestations?|workstations?|monitors?|desktops?|laptops?|server racks?)\b/i,
  guitar: /\bguitars?\b/i,
  lighthouse: /\b(?:lighthouses?|light towers?)\b/i,
  windmill: /\bwind[ -]?mills?\b/i,
  turbine: /\b(?:wind[ -]?)?turbines?\b/i,
  satellite: /\b(?:satellites?|radar dishes|radar dish|radio telescopes?)\b/i,
  bridge: /\bbridges?\b/i,
  cabin: /\b(?:cabins?|cottages?|chalets?|shacks?|huts?)\b/i,
  house: /\b(?:houses?|villas?|mansions?|homes?)\b/i,
  pyramid: /\bpyramids?\b/i,
  castle: /\b(?:castles?|forts?|fortress(?:es)?|bunkers?|hangars?|temples?|citadels?|outposts?|bases?)\b/i,
  tower: /\b(?:buildings?|skyscrapers?|towers?|high[ -]?rises?|city|cities)\b/i,
  portal: /\b(?:portals?|gates?|stargates?|wormholes?)\b/i,
  reactor: /\b(?:reactors?|cores?|generators?|forges?|beacons?|tesla|coils?)\b/i,
  turret: /\b(?:turrets?|railguns?|cannons?|lasers?|artillery|flak|mortars?|sentr(?:y|ies)|guns?|weapons?|blasters?|rifles?)\b/i,
  crate: /\b(?:crates?|containers?|boxes|box|chests?)\b/i,
  ramp: /\b(?:ramps?|half[ -]?pipes?)\b/i,
  padded: /\b(?:beds?|cots?|futons?|sofas?|couches|couch|loveseats?)\b/i,
  chair: /\b(?:(?:arm|office )?chairs?|stools?|thrones?)\b/i,
  table: /\b(?:tables?|desks?|benches|bench)\b/i,
  lamp: /\b(?:lamps?|street[ -]?(?:lights?|lamps?)|lanterns?)\b/i,
  mug: /\b(?:mugs?|cups?|teacups?)\b/i,
  barrel: /\b(?:barrels?|drums?|casks?)\b/i,
  tent: /\b(?:tents?|teepees?)\b/i,
  mushroom: /\b(?:mushrooms?|toadstools?)\b/i,
  cactus: /\b(?:cact(?:us|i|uses)|saguaros?)\b/i,
  palm: /\bpalm(?:s| trees?)?\b/i,
  tree: /\b(?:trees?|pines?|oaks?|forests?|plants?|flora|bush(?:es)?|bonsai|spruces?|firs?|conifers?)\b/i,
  crown: /\b(?:crowns?|tiaras?)\b/i,
  trophy: /\b(?:troph(?:y|ies)|goblets?|awards?|chalices?)\b/i,
  crystal: /\b(?:crystals?|gems?|obelisks?|monoliths?|diamonds?)\b/i,
} as const;

export type ArchetypeKey = keyof typeof ARCHETYPES;
const keys = Object.keys(ARCHETYPES) as ArchetypeKey[];

export function identifyArchetype(prompt: string): ArchetypeKey | null {
  // Look at the subject before interpreting named fittings as standalone assets.
  const head = prompt.split(/\b(?:with(?:out)?|featuring|equipped|carrying|wearing|holding|made of|mounted on)\b/i, 1)[0];
  return keys.find(key => ARCHETYPES[key].test(head))
    ?? (head === prompt ? null : keys.find(key => ARCHETYPES[key].test(prompt)) ?? null);
}
