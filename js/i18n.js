import { settings } from './settings.js';

const D = {
  en: {
    loading: 'Building the city…', tapToPlay: 'Tap to play', clickToPlay: 'Click to play',
    clickHint: 'Rise from nobody to kingpin of Port Verano.',
    paused: 'PAUSED', resume: 'Resume', settings: 'Settings', controls: 'Controls', back: 'Back',
    quality: 'Graphics quality', low: 'Low', medium: 'Medium', high: 'High',
    sensitivity: 'Look sensitivity', invertY: 'Invert look Y', volume: 'Master volume',
    language: 'Language', en: 'English', de: 'Deutsch',
    weather: 'Weather', auto: 'Auto', clear: 'Clear', rain: 'Rain', fog: 'Fog',
    touchMode: 'Touch controls', on: 'On', off: 'Off',
    btnScale: 'Button size', btnOpacity: 'Button opacity', showFps: 'Show FPS',
    editLayout: 'Edit touch layout', fullscreen: 'Fullscreen / landscape',
    layoutHint: 'Drag buttons to move them', done: 'Done', reset: 'Reset',
    rotate: 'Rotate your device to landscape (tap to dismiss)',
    mapHelp: 'Click/tap to set or clear a waypoint · Tab/Esc closes', close: 'Close',
    fists: 'Fists', objM1: 'Explore Port Verano. Open the map (Tab or tap the minimap) and set a waypoint.',
    arrived: 'Destination reached', waypointSet: 'Waypoint set',
    jump: 'JUMP', sprint: 'RUN', map: 'MAP', pause: 'II', interact: 'USE', enter: 'ENTER', exit: 'EXIT', fire: 'FIRE', aim: 'AIM', weapon: 'WPN',
    brake: 'BRAKE', handbrake: 'DRIFT', horn: 'HORN',
    objM2: 'Grab a ride: press E (or ENTER) next to any car. Set a waypoint and drive there.',
    objM3: 'Build your empire: glowing markers are shops, businesses and traders. T opens your phone, Q the weapon wheel.',
    objWanted: 'Wanted! Break line of sight and leave the red search zone, or get a respray.',
    objCargo: 'You are carrying contraband — sell it at a buyer (green markers). Watch for checkpoints.',
    hintEnter: 'E / F – get in the', hintEnterTouch: 'ENTER – get in the', bailed: 'Bailed out!',
    flatlined: 'FLATLINED', hospital: 'Patched up at St. Aurel Hospital. Bill: $100',
    controlsDesktop: '<b>Desktop – on foot</b><br>WASD / arrows – move · Mouse – look · Shift – sprint · Space – jump<br>F – interact · E – enter vehicle · Left click – shoot · Right click – aim<br>Q / mouse wheel – switch weapon · Tab – map · Esc – pause<br><b>Desktop – driving</b><br>W – throttle · S – brake/reverse · A/D – steer · Space – brake · Shift – handbrake/drift · H – horn · E – exit',
    controlsTouch: '<b>Touch</b><br>Left side – virtual joystick (in a vehicle: up = gas, down = brake/reverse, sideways = steer) · Right side – drag to look<br>RUN toggles sprint · JUMP · ENTER/EXIT · BRAKE · DRIFT · HORN · MAP / tap minimap · II pause',
  },
  de: {
    loading: 'Stadt wird gebaut…', tapToPlay: 'Tippen zum Spielen', clickToPlay: 'Klicken zum Spielen',
    clickHint: 'Steig vom Niemand zum Paten von Port Verano auf.',
    paused: 'PAUSE', resume: 'Weiter', settings: 'Einstellungen', controls: 'Steuerung', back: 'Zurück',
    quality: 'Grafikqualität', low: 'Niedrig', medium: 'Mittel', high: 'Hoch',
    sensitivity: 'Blickempfindlichkeit', invertY: 'Y-Achse invertieren', volume: 'Lautstärke',
    language: 'Sprache', en: 'English', de: 'Deutsch',
    weather: 'Wetter', auto: 'Auto', clear: 'Klar', rain: 'Regen', fog: 'Nebel',
    touchMode: 'Touch-Steuerung', on: 'An', off: 'Aus',
    btnScale: 'Tastengröße', btnOpacity: 'Tastendeckkraft', showFps: 'FPS anzeigen',
    editLayout: 'Touch-Layout bearbeiten', fullscreen: 'Vollbild / Querformat',
    layoutHint: 'Tasten ziehen zum Verschieben', done: 'Fertig', reset: 'Zurücksetzen',
    rotate: 'Gerät ins Querformat drehen (tippen zum Schließen)',
    mapHelp: 'Klicken/tippen setzt oder löscht Wegpunkt · Tab/Esc schließt', close: 'Schließen',
    fists: 'Fäuste', objM1: 'Erkunde Port Verano. Öffne die Karte (Tab oder Minimap antippen) und setze einen Wegpunkt.',
    arrived: 'Ziel erreicht', waypointSet: 'Wegpunkt gesetzt',
    jump: 'SPRUNG', sprint: 'RENNEN', map: 'KARTE', pause: 'II', interact: 'NUTZEN', enter: 'EINST.', exit: 'AUSST.', fire: 'FEUER', aim: 'ZIELEN', weapon: 'WAFFE',
    brake: 'BREMSE', handbrake: 'DRIFT', horn: 'HUPE',
    objM2: 'Besorg dir ein Auto: E (oder EINST.) neben einem Fahrzeug drücken. Wegpunkt setzen und hinfahren.',
    objM3: 'Bau dein Imperium auf: Leuchtmarker sind Läden, Geschäfte und Händler. T öffnet das Handy, Q das Waffenrad.',
    objWanted: 'Gesucht! Sichtkontakt brechen und die rote Suchzone verlassen – oder neu lackieren lassen.',
    objCargo: 'Du hast Schmuggelware dabei – verkauf sie bei einem Käufer (grüne Marker). Achtung vor Kontrollen.',
    hintEnter: 'E / F – einsteigen:', hintEnterTouch: 'EINST. – einsteigen:', bailed: 'Abgesprungen!',
    flatlined: 'NULLLINIE', hospital: 'Im St.-Aurel-Krankenhaus zusammengeflickt. Rechnung: $100',
    controlsDesktop: '<b>Desktop – zu Fuß</b><br>WASD / Pfeile – laufen · Maus – umsehen · Shift – sprinten · Leertaste – springen<br>F – interagieren · E – einsteigen · Linksklick – schießen · Rechtsklick – zielen<br>Q / Mausrad – Waffe wechseln · Tab – Karte · Esc – Pause<br><b>Desktop – Fahren</b><br>W – Gas · S – Bremse/Rückwärts · A/D – lenken · Leertaste – Bremse · Shift – Handbremse/Drift · H – Hupe · E – aussteigen',
    controlsTouch: '<b>Touch</b><br>Links – Joystick (im Fahrzeug: hoch = Gas, runter = Bremse/Rückwärts, seitlich = lenken) · Rechts – ziehen zum Umsehen<br>RENNEN · SPRUNG · EINST./AUSST. · BREMSE · DRIFT · HUPE · KARTE / Minimap · II Pause',
  },
};

export function t(key) {
  const lang = D[settings.language] || D.en;
  return lang[key] ?? D.en[key] ?? key;
}

export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach(e => { e.innerHTML = t(e.dataset.i18nHtml); });
  document.documentElement.lang = settings.language;
}
