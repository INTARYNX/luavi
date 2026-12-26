/* Planner, landing page and pre-flight report messages, looked up by id.
   Each entry is [fr, de, en]. */
const MESSAGES = {
  'app.title': [
    'Planifier un vol de drone en Suisse : zones interdites et 3D | Luavi',
    'Drohnenflug in der Schweiz planen: Flugverbotszonen und 3D | Luavi',
    'Swiss drone flight planner: no-fly zones and 3D | Luavi'
  ],
  'app.tag': ['Préparation de vol · Suisse', 'Flugvorbereitung · Schweiz', 'Flight preparation · Switzerland'],
  'app.demo': [
    'Démonstration — ne pas utiliser pour voler',
    'Demonstration — nicht zum Fliegen verwenden',
    'Demonstration — do not use for real flights'
  ],
  'nav.plan': ['Plan de vol', 'Flugplan', 'Flight plan'],
  'nav.ops': ['Opérations', 'Betrieb', 'Operations'],
  'nav.help': ['Aide', 'Hilfe', 'Help'],
  'nav.menu': ['Menu', 'Menü', 'Menu'],
  'nav.lang': ['Langue', 'Sprache', 'Language'],
  'nav.data': ['Mes données', 'Meine Daten', 'My data'],
  'nav.privacy': ['Confidentialité', 'Datenschutz', 'Privacy'],

  'l.title': [
    'Luavi — Préparation de vol drone en Suisse (démonstration)',
    'Luavi — Drohnenflüge in der Schweiz vorbereiten (Demonstration)',
    'Luavi — Drone flight preparation in Switzerland (demonstration)'
  ],
  'l.skip': ['Aller au contenu', 'Zum Inhalt', 'Skip to content'],
  'l.navCheck': ['Contrôles', 'Prüfung', 'Checks'],
  'l.navSim': ['Simulateur', 'Simulator', 'Simulator'],
  'l.navDocs': ['Documents', 'Dokumente', 'Documents'],
  'l.navOps': ['Exploitants', 'Betreiber', 'Operators'],
  'l.launchApp': ['Ouvrir l’app', 'App öffnen', 'Open the app'],
  'l.launch': ['Ouvrir la démonstration', 'Demo öffnen', 'Open the demo'],
  'l.seeSim': ['Voir le simulateur', 'Simulator ansehen', 'See the simulator'],
  'l.h1': [
    'Sachez ce qui bloque votre vol avant de décoller',
    'Wissen, was Ihren Flug verhindert, bevor Sie starten',
    'Know what blocks your flight before you take off'
  ],
  'l.sub': [
    'Tracez un vol de drone en Suisse. Luavi interroge les zones officielles, contrôle les règles de la catégorie ouverte et vous dit ce qu’il reste à obtenir.',
    'Zeichnen Sie einen Drohnenflug in der Schweiz. Luavi fragt die amtlichen Zonen ab, prüft die Regeln der offenen Kategorie und zeigt, was noch einzuholen ist.',
    'Draw a drone flight in Switzerland. Luavi queries the official zones, checks the Open category rules and tells you what is still to be obtained.'
  ],
  'l.altPlan': [
    'Le planificateur : un volume de vol à Berne, en bordure de la zone de l’aéroport, et son analyse',
    'Der Planer: ein Flugraum in Bern am Rand der Flughafenzone, mit Analyse',
    'The planner: a flight volume in Bern on the edge of the airport zone, with its analysis'
  ],
  'l.capPlan': [
    'Un relevé de 130 ha à Berne : le volume mord sur la zone de l’aéroport, trois autorisations sont à demander à Skyguide.',
    'Eine Aufnahme von 130 ha in Bern: Der Flugraum ragt in die Flughafenzone, drei Bewilligungen sind bei Skyguide einzuholen.',
    'A 130 ha survey in Bern: the volume cuts into the airport zone, so three authorisations are needed from Skyguide.'
  ],
  'l.h2check': [
    'Un contrôle non fait n’est jamais affiché comme réussi',
    'Was nicht geprüft wurde, gilt nie als bestanden',
    'A check that was not made is never shown as passed'
  ],
  'l.checkd': [
    'Une couche qui ne répond pas n’est pas une zone libre. Chaque vol reçoit l’un de ces trois verdicts, avec les raisons et l’heure du contrôle.',
    'Eine Ebene ohne Antwort ist keine freie Zone. Jeder Flug erhält eines dieser drei Ergebnisse, mit Begründung und Zeitpunkt der Prüfung.',
    'A layer that does not answer is not a clear zone. Every flight gets one of these three verdicts, with the reasons and the time of the check.'
  ],
  'l.vok': [
    'Toutes les couches ont répondu, aucune zone ne touche le volume et les conditions du vol sont déclarées.',
    'Alle Ebenen haben geantwortet, keine Zone berührt den Flugraum und die Flugbedingungen sind angegeben.',
    'Every layer answered, no zone touches the volume and the flight conditions are declared.'
  ],
  'l.vverify': [
    'Une autorisation manque, une couche est illisible ou une condition n’est pas renseignée.',
    'Eine Bewilligung fehlt, eine Ebene ist nicht lesbar oder eine Angabe ist offen.',
    'An authorisation is missing, a layer cannot be read or a condition is not filled in.'
  ],
  'l.vforbidden': [
    'Zone d’interdiction, hauteur au-dessus de 120 m ou vol hors vue : la catégorie ouverte ne suffit pas.',
    'Verbotszone, Höhe über 120 m oder Flug ausser Sichtweite: Die offene Kategorie genügt nicht.',
    'A no-fly zone, a height above 120 m or a flight beyond visual line of sight: the Open category is not enough.'
  ],
  'l.layers': [
    'Six couches fédérales interrogées à chaque contrôle : restrictions drones, aérodromes et héliports, infrastructure aéronautique, réserves d’oiseaux, parcs et autres aires protégées.',
    'Sechs Ebenen des Bundes bei jeder Prüfung: Drohneneinschränkungen, Flugplätze und Heliports, Luftfahrtinfrastruktur, Vogelreservate, Pärke und weitere Schutzgebiete.',
    'Six federal layers queried at every check: drone restrictions, aerodromes and heliports, aviation infrastructure, bird reserves, parks and other protected areas.'
  ],
  'l.h2sim': [
    'Volez la mission avant de vous déplacer',
    'Fliegen Sie die Mission, bevor Sie hinfahren',
    'Fly the mission before you travel'
  ],
  'l.simd': [
    'Votre trajet exact, sur le relief et entre les bâtiments. Les instruments suivent la hauteur, la vitesse et la batterie ; une alerte s’affiche dès que le drone entre dans une zone.',
    'Ihre genaue Route über Gelände und zwischen Gebäuden. Die Instrumente zeigen Höhe, Tempo und Akku; eine Warnung erscheint, sobald die Drohne in eine Zone fliegt.',
    'Your exact route, over the terrain and between the buildings. The instruments follow height, speed and battery; an alert appears as soon as the drone enters a zone.'
  ],
  'l.altSim': [
    'Le simulateur : le drone survole Lauterbrunnen, avec instruments, mini-carte et alerte de zone',
    'Der Simulator: Die Drohne über Lauterbrunnen, mit Instrumenten, Minikarte und Zonenwarnung',
    'The simulator: the drone over Lauterbrunnen, with instruments, mini-map and zone alert'
  ],
  'l.h3vol': ['Le volume à sa vraie hauteur', 'Der Flugraum in echter Höhe', 'The volume at its true height'],
  'l.vold': [
    'La zone de vol, la marge de contingence et la marge de risque au sol se lisent d’un coup d’œil sur le terrain.',
    'Flugzone, Notfallpuffer und Bodenrisikopuffer sind im Gelände auf einen Blick erkennbar.',
    'The flight zone, contingency buffer and ground-risk buffer can be read at a glance on the terrain.'
  ],
  'l.altVol': [
    'Le volume de vol et ses marges, en 3D dans la vallée de Lauterbrunnen',
    'Flugraum und Puffer in 3D im Lauterbrunnental',
    'The flight volume and its buffers in 3D in the Lauterbrunnen valley'
  ],
  'l.h2docs': ['La demande est déjà rédigée', 'Das Gesuch ist schon geschrieben', 'The request is already written'],
  'l.docsd': [
    'Pour chaque zone soumise à autorisation, Luavi prépare le message à l’autorité compétente avec la position, la hauteur et la classe du drone. Le reste du dossier s’exporte aussi.',
    'Für jede bewilligungspflichtige Zone bereitet Luavi die Nachricht an die zuständige Stelle vor, mit Position, Höhe und Drohnenklasse. Auch der Rest des Dossiers lässt sich exportieren.',
    'For each zone that needs an authorisation, Luavi prepares the message to the competent authority with the position, height and drone class. The rest of the file can be exported too.'
  ],
  'l.fPdf': ['Rapport de mission', 'Missionsbericht', 'Mission report'],
  'l.fKml': [
    'Volume et marges pour Google Earth',
    'Flugraum und Puffer für Google Earth',
    'Volume and buffers for Google Earth'
  ],
  'l.fGeo': ['Géométrie pour un SIG', 'Geometrie für ein GIS', 'Geometry for a GIS'],
  'l.fIcs': ['Échéances dans votre calendrier', 'Termine in Ihrem Kalender', 'Deadlines in your calendar'],
  'l.altReq': [
    'Brouillon de demande d’autorisation à Skyguide pour la zone de Berne-Belp',
    'Entwurf eines Gesuchs an Skyguide für die Zone Bern-Belp',
    'Draft authorisation request to Skyguide for the Bern-Belp zone'
  ],
  'l.h2ops': [
    'Pour les exploitants, jusqu’au dossier SORA 2.5',
    'Für Betreiber, bis zum SORA-2.5-Dossier',
    'For operators, all the way to the SORA 2.5 file'
  ],
  'l.opsd': [
    'Pilotes, flotte, créneaux et journal de vol au même endroit. L’assistant SORA mène l’évaluation en treize étapes et signale ce qui manque encore.',
    'Piloten, Flotte, Zeitfenster und Flugbuch an einem Ort. Der SORA-Assistent führt in dreizehn Schritten durch die Bewertung und zeigt, was noch fehlt. Dieser Teil ist nur auf Französisch verfügbar.',
    'Pilots, fleet, slots and flight log in one place. The SORA assistant leads the assessment in thirteen steps and shows what is still missing. This part is available in French only.'
  ],
  'l.altOps': [
    'L’assistant SORA 2.5, première étape sur treize',
    'Der SORA-2.5-Assistent, Schritt 1 von 13',
    'The SORA 2.5 assistant, step 1 of 13'
  ],
  'l.capOps': [
    'Exploitant fictif, fourni avec la démonstration.',
    'Fiktiver Betreiber aus der Demonstration.',
    'Fictitious operator supplied with the demonstration.'
  ],
  'l.h2end': [
    'Essayez avec votre prochain lieu de vol',
    'Testen Sie es mit Ihrem nächsten Flugort',
    'Try it with your next flight location'
  ],
  'l.endd': [
    'Sans compte ni installation. Vos missions restent dans votre navigateur.',
    'Ohne Konto und ohne Installation. Ihre Missionen bleiben in Ihrem Browser.',
    'No account, nothing to install. Your missions stay in your browser.'
  ],
  'l.license': ['Licence MIT', 'MIT-Lizenz', 'MIT licence'],
  'l.credits': ['Images :', 'Bilder:', 'Images:'],
  'l.disc': [
    'Démonstration : ne pas utiliser pour décider d’un vol réel. Données aériennes swisstopo / OFAC, Suisse et Liechtenstein seulement. L’exploitant reste seul responsable de la sécurité et de la légalité du vol.',
    'Demonstration: nicht für echte Flugentscheide verwenden. Luftraumdaten swisstopo / BAZL, nur Schweiz und Liechtenstein. Für Sicherheit und Rechtmässigkeit ist allein der Betreiber verantwortlich.',
    'Demonstration: do not rely on it to decide a real flight. Airspace data from swisstopo / FOCA, Switzerland and Liechtenstein only. The operator alone is responsible for safety and legality.'
  ],

  'tab.map': ['Carte', 'Karte', 'Map'],
  'tab.analysis': ['Analyse', 'Analyse', 'Analysis'],

  'step.draw': ['Tracer', 'Zeichnen', 'Draw'],
  'step.check': ['Vérifier', 'Prüfen', 'Check'],
  'step.auth': ['Autoriser', 'Bewilligen', 'Authorise'],
  'step.fly': ['Voler', 'Fliegen', 'Fly'],
  'step.log': ['Consigner', 'Protokollieren', 'Log'],

  'search.ph': ['Rechercher une adresse ou un lieu', 'Adresse oder Ort suchen', 'Search an address or place'],
  'search.none': ['Aucun résultat', 'Keine Treffer', 'No result'],
  'search.fail': ['Recherche indisponible', 'Suche nicht verfügbar', 'Search unavailable'],

  'sec.mission': ['Mission', 'Mission', 'Mission'],
  'f.flightType': ['Type de vol', 'Flugart', 'Flight type'],
  'o.area': ['Survol de zone', 'Flächenaufnahme', 'Area survey'],
  'o.path': ['Trajet linéaire', 'Linienflug', 'Linear path'],
  'f.droneClass': ['Classe du drone (UE)', 'Drohnenklasse (EU)', 'Drone class (EU)'],
  'sec.geometry': ['Géométrie', 'Geometrie', 'Geometry'],
  'g.polygon': ['Polygone', 'Polygon', 'Polygon'],
  'g.path': ['Trajet', 'Linie', 'Path'],
  'g.circle': ['Cercle', 'Kreis', 'Circle'],
  'g.takeoff': ['Décollage', 'Startpunkt', 'Takeoff'],
  'sec.declare': ['Conditions du vol', 'Flugbedingungen', 'Flight conditions'],
  'f.sight': ['Vue directe du pilote', 'Sichtverbindung', 'Line of sight'],
  'o.vlos': ['À vue (VLOS)', 'In Sichtweite (VLOS)', 'Within sight (VLOS)'],
  'o.bvlos': ['Hors vue (BVLOS)', 'Ausser Sichtweite (BVLOS)', 'Beyond sight (BVLOS)'],
  'f.assembly': [
    'Rassemblement de personnes sous le volume ?',
    'Menschenansammlung unter dem Flugraum?',
    'Assembly of people under the volume?'
  ],
  'f.builtUp': [
    'Habitations, commerces ou loisirs à moins de 150 m ?',
    'Wohn-, Gewerbe- oder Erholungsgebiet näher als 150 m?',
    'Residential, commercial or recreational area within 150 m?'
  ],
  'o.unknown': ['Je ne sais pas', 'Unbekannt', 'Not sure'],
  'o.yes': ['Oui', 'Ja', 'Yes'],
  'o.no': ['Non', 'Nein', 'No'],
  'sec.params': ['Paramètres', 'Parameter', 'Parameters'],
  'f.maxAlt': ['Hauteur maximale AGL', 'Maximale Höhe über Grund', 'Max height AGL'],
  'f.contBuf': ['Marge de contingence', 'Notfallpuffer', 'Contingency buffer'],
  'f.grndBuf': ['Marge de risque au sol', 'Bodenrisikopuffer', 'Ground risk buffer'],
  'f.pattern': ['Motif (survol de zone)', 'Flugmuster (Fläche)', 'Pattern (area survey)'],
  'o.survey': ['Lignes de relevé', 'Messstreifen', 'Survey lines'],
  'o.perimeter': ['Périmètre', 'Umrandung', 'Perimeter'],
  'f.spacing': ['Espacement des lignes', 'Linienabstand', 'Line spacing'],
  'f.wind': ['Vitesse du vent', 'Windgeschwindigkeit', 'Wind speed'],
  'f.windFrom': ['Vent venant de (0° = N)', 'Wind aus (0° = N)', 'Wind from (0° = N)'],

  'b.clear': ['Effacer', 'Löschen', 'Clear'],
  'b.save': ['Enregistrer', 'Speichern', 'Save mission'],
  'b.export': ['Exporter', 'Exportieren', 'Export'],
  'b.book': ['Réserver un créneau', 'Zeitfenster buchen', 'Book a slot'],
  'b.volume': ['Volume 3D', '3D-Flugraum', '3D volume'],
  'b.sim': ['Simulateur de vol', 'Flugsimulator', 'Flight simulator'],
  'b.free': ['Vol libre', 'Freiflug', 'Free flight'],
  'b.close': ['Fermer', 'Schliessen', 'Close'],
  'b.understand': ['J’ai compris', 'Verstanden', 'I understand'],
  'b.gotit': ['Compris', 'Alles klar', 'Got it'],
  'sec.saved': ['Missions enregistrées', 'Gespeicherte Missionen', 'Saved missions'],

  'ap.title': ['Analyse du vol', 'Fluganalyse', 'Flight analysis'],
  'ap.category': ['Catégorie UE', 'EU-Kategorie', 'EU category'],
  'ap.open': ['Ouverte', 'Offen', 'Open'],
  'ap.maxAlt': ['Hauteur maximale', 'Maximale Höhe', 'Max height'],
  'ap.area': ['Surface / longueur', 'Fläche / Länge', 'Area / length'],
  'ap.perim': ['Périmètre', 'Umfang', 'Perimeter'],
  'ap.airspace': ['Espace aérien', 'Luftraum', 'Airspace'],
  'ap.refresh': ['Actualiser', 'Aktualisieren', 'Refresh'],
  'ap.checks': [
    'Catégorie ouverte · règl. (UE) 2019/947',
    'Offene Kategorie · VO (EU) 2019/947',
    'Open category · Reg. (EU) 2019/947'
  ],
  'ap.footer': [
    'Aide à la préparation. La décision appartient à l’autorité compétente.',
    'Vorbereitungshilfe. Die Entscheidung liegt bei der zuständigen Behörde.',
    'Preparation aid. The decision belongs to the competent authority.'
  ],
  'ap.draw': [
    'Tracez une forme pour analyser les zones.',
    'Zeichnen Sie eine Form, um Zonen zu prüfen.',
    'Draw a shape to scan the zones.'
  ],
  'ap.checkedAt': ['Contrôle du {when}', 'Geprüft am {when}', 'Checked {when}'],

  'v.forbidden': ['Interdit en l’état', 'So nicht zulässig', 'Not allowed as planned'],
  'v.forbidden.sub': [
    'Au moins un point bloque ce vol : dérogation ou autre catégorie nécessaire.',
    'Mindestens ein Punkt verhindert diesen Flug: Ausnahmebewilligung oder andere Kategorie nötig.',
    'At least one point blocks this flight: an exemption or another category is needed.'
  ],
  'v.verify': ['À vérifier', 'Zu prüfen', 'To be verified'],
  'v.verify.sub': [
    'Des autorisations ou des informations manquent.',
    'Es fehlen Bewilligungen oder Angaben.',
    'Authorisations or information are missing.'
  ],
  'v.ok': ['Conforme sur les points vérifiés', 'In den geprüften Punkten konform', 'Compliant on the points checked'],
  'v.ok.sub': [
    'NOTAM, météo et conditions locales restent à contrôler.',
    'NOTAM, Wetter und örtliche Bedingungen bleiben zu prüfen.',
    'NOTAM, weather and local conditions remain to be checked.'
  ],

  'chk.alt.ok': [
    'Hauteur de {alt} m AGL dans la limite de 120 m',
    'Höhe {alt} m ü. Grund innerhalb von 120 m',
    'Height {alt} m AGL within the 120 m limit'
  ],
  'chk.alt.fail': [
    '{alt} m AGL dépasse 120 m : catégorie spécifique',
    '{alt} m ü. Grund über 120 m: spezielle Kategorie',
    '{alt} m AGL exceeds 120 m: specific category'
  ],
  'chk.vlos': ['Vol à vue obligatoire', 'Sichtflug vorgeschrieben', 'Visual line of sight required'],
  'chk.bvlos': [
    'Vol hors vue interdit en catégorie ouverte',
    'Flug ausser Sichtweite in der offenen Kategorie verboten',
    'Beyond line of sight is not allowed in the open category'
  ],
  'chk.assembly.yes': [
    'Survol d’un rassemblement interdit',
    'Überflug von Menschenansammlungen verboten',
    'Flying over an assembly is prohibited'
  ],
  'chk.assembly.no': ['Aucun rassemblement déclaré', 'Keine Menschenansammlung deklariert', 'No assembly declared'],
  'chk.assembly.unknown': [
    'Rassemblements : à vérifier sur place',
    'Menschenansammlungen: vor Ort prüfen',
    'Assemblies: check on site'
  ],
  'chk.built.a3yes': [
    'A3 interdit à moins de 150 m des zones habitées, commerciales ou de loisirs',
    'A3 näher als 150 m an Wohn-, Gewerbe- oder Erholungsgebieten verboten',
    'A3 is prohibited within 150 m of residential, commercial or recreational areas'
  ],
  'chk.built.a3no': [
    'Distance de 150 m aux zones habitées déclarée respectée',
    '150 m Abstand zu bebauten Gebieten deklariert',
    '150 m distance to built-up areas declared'
  ],
  'chk.built.a3unknown': [
    'A3 : distance de 150 m aux zones habitées à vérifier',
    'A3: 150 m Abstand zu bebauten Gebieten prüfen',
    'A3: check the 150 m distance to built-up areas'
  ],
  'chk.a2': [
    'A2 : 30 m des personnes non impliquées (5 m en mode basse vitesse)',
    'A2: 30 m Abstand zu Unbeteiligten (5 m im Langsamflugmodus)',
    'A2: 30 m from uninvolved people (5 m in low-speed mode)'
  ],
  'chk.a1c0': [
    'A1 : survol de personnes isolées possible, jamais de rassemblement',
    'A1: Überflug einzelner Personen möglich, nie von Ansammlungen',
    'A1: overflight of individuals possible, never of assemblies'
  ],
  'chk.a1c1': [
    'A1 (C1) : pas de survol intentionnel de personnes non impliquées',
    'A1 (C1): kein absichtlicher Überflug Unbeteiligter',
    'A1 (C1): no intentional overflight of uninvolved people'
  ],
  'chk.grb.ok': [
    'Marge au sol {grb} m ≥ hauteur {alt} m (règle 1:1)',
    'Bodenpuffer {grb} m ≥ Höhe {alt} m (1:1-Regel)',
    'Ground buffer {grb} m ≥ height {alt} m (1:1 rule)'
  ],
  'chk.grb.small': [
    'Marge au sol {grb} m inférieure à la hauteur {alt} m (règle 1:1)',
    'Bodenpuffer {grb} m kleiner als Höhe {alt} m (1:1-Regel)',
    'Ground buffer {grb} m below the {alt} m height (1:1 rule)'
  ],
  'chk.registration': [
    'Numéro d’exploitant requis (sauf C0 sans caméra)',
    'Betreibernummer nötig (ausser C0 ohne Kamera)',
    'Operator number required (except C0 without camera)'
  ],
  'chk.pilotA2': [
    'Certificat de pilote A2 requis',
    'A2-Fernpilotenzeugnis nötig',
    'A2 certificate of competency required'
  ],
  'chk.pilotA1A3': [
    'Formation en ligne et examen A1/A3 requis',
    'Online-Schulung und Prüfung A1/A3 nötig',
    'A1/A3 online training and test required'
  ],

  'z.scanning': ['Analyse…', 'Prüfung…', 'Scanning…'],
  'z.querying': ['Interrogation de swisstopo…', 'Abfrage bei swisstopo…', 'Querying swisstopo…'],
  'z.failed': [
    'Contrôle de l’espace aérien impossible : {err}',
    'Luftraumprüfung fehlgeschlagen: {err}',
    'Airspace check failed: {err}'
  ],
  'z.unavailable': ['Indisponible', 'Nicht verfügbar', 'Unavailable'],
  'z.idle': ['En attente', 'Bereit', 'Idle'],
  'z.outside': ['Hors de la zone couverte', 'Ausserhalb des Datengebiets', 'Outside the data area'],
  'z.partlyOutside': [
    'En partie hors de la zone couverte',
    'Teilweise ausserhalb des Datengebiets',
    'Partly outside the data area'
  ],
  'z.unverified': ['Couverture non vérifiée', 'Abdeckung nicht geprüft', 'Coverage not verified'],
  'z.noDataTag': ['PAS DE DONNÉE', 'KEINE DATEN', 'NO DATA'],
  'z.unknownCov': [
    'La frontière nationale n’a pas pu être contrôlée : on ignore si les couches suisses s’appliquent ici.',
    'Die Landesgrenze konnte nicht geprüft werden: Es ist unklar, ob die Schweizer Ebenen hier gelten.',
    'The national boundary could not be checked, so it is unknown whether the Swiss layers apply here.'
  ],
  'z.noCov': [
    'Les couches ne couvrent que la Suisse et le Liechtenstein. Ailleurs, un résultat vide signifie « pas de donnée », pas « libre ».',
    'Die Ebenen decken nur die Schweiz und Liechtenstein ab. Anderswo bedeutet ein leeres Ergebnis „keine Daten“, nicht „frei“.',
    'The layers only cover Switzerland and Liechtenstein. Elsewhere an empty result means no data, not free airspace.'
  ],
  'z.nodata': ['Sans donnée', 'Keine Daten', 'No data'],
  'z.partial': ['Partiel', 'Teilweise', 'Partial'],
  'z.incomplete': ['Résultat incomplet', 'Ergebnis unvollständig', 'Result incomplete'],
  'z.incompleteTxt': [
    '{n} couche(s) sur {total} illisible(s) ({names}). La mission n’est pas validée.',
    '{n} von {total} Ebenen nicht lesbar ({names}). Die Mission ist nicht freigegeben.',
    '{n} of {total} layers could not be read ({names}). The mission is not cleared.'
  ],
  'z.clear': ['Libre', 'Frei', 'Clear'],
  'z.none': ['Aucune restriction détectée', 'Keine Einschränkung gefunden', 'No restriction detected'],
  'z.noneAbove': [
    '{total} couches lues — {n} zone(s) commencent au-dessus de votre plafond de {alt} m.',
    '{total} Ebenen gelesen — {n} Zone(n) beginnen über Ihrer Höhe von {alt} m.',
    '{total} layers read — {n} zone(s) start above your ceiling of {alt} m.'
  ],
  'z.noneTxt': [
    '{total} couches lues, aucune zone n’intersecte le volume.',
    '{total} Ebenen gelesen, keine Zone schneidet den Flugraum.',
    '{total} layers read, no zone intersects the flight area.'
  ],
  'z.restricted': ['Restreint', 'Eingeschränkt', 'Restricted'],
  'z.caution': ['Prudence', 'Vorsicht', 'Caution'],
  'z.above': ['AU-DESSUS', 'DARÜBER', 'ABOVE CEILING'],
  'z.auth': ['Autorisation : ', 'Bewilligung: ', 'Authorisation: '],
  'z.reason': ['Motif : ', 'Grund: ', 'Reason: '],
  'z.more': ['+ {n} autre(s) zone(s)', '+ {n} weitere Zone(n)', '+ {n} more zone(s)'],
  'z.notReached': ['Non atteintes à {alt} m AGL', 'Bei {alt} m nicht erreicht', 'Not reached at {alt} m AGL'],
  'z.request': ['Préparer la demande', 'Gesuch vorbereiten', 'Draft the request'],

  'st.begin': [
    'Choisissez un outil de dessin pour commencer.',
    'Wählen Sie ein Zeichenwerkzeug.',
    'Select a drawing tool to begin.'
  ],
  'st.deselected': ['Outil désélectionné.', 'Werkzeug abgewählt.', 'Drawing tool deselected.'],
  'st.polygon': [
    'Cliquez les sommets, puis le premier point pour fermer.',
    'Eckpunkte setzen, ersten Punkt zum Schliessen anklicken.',
    'Click the vertices, then the first point to close.'
  ],
  'st.polyline': [
    'Cliquez les points, double-clic sur le dernier.',
    'Punkte setzen, letzten doppelt anklicken.',
    'Click the points, double-click the last one.'
  ],
  'st.circle': [
    'Placez le centre puis le rayon.',
    'Mittelpunkt, dann Radius setzen.',
    'Set the centre, then the radius.'
  ],
  'st.takeoff': [
    'Touchez l’intérieur de la forme pour placer le décollage.',
    'Startpunkt innerhalb der Form setzen.',
    'Tap inside the shape to set the takeoff point.'
  ],
  'st.radius': ['Indiquez le rayon.', 'Radius antippen.', 'Tap the radius point.'],
  'st.tooSmall': [
    'Rayon trop petit, éloignez-vous du centre.',
    'Radius zu klein.',
    'Radius too small, tap further from the centre.'
  ],
  'st.takeoffSet': ['Point de décollage placé.', 'Startpunkt gesetzt.', 'Takeoff point set.'],
  'st.takeoffOut': [
    'Le décollage doit être dans la forme.',
    'Der Startpunkt muss in der Form liegen.',
    'Takeoff must be inside the shape.'
  ],
  'st.analyzing': [
    'Forme définie. Analyse de l’espace aérien…',
    'Form gesetzt. Luftraum wird geprüft…',
    'Geometry set. Analysing airspace…'
  ],
  'st.cleared': ['Effacé. Dessinez une nouvelle forme.', 'Gelöscht. Neue Form zeichnen.', 'Cleared. Draw a new shape.'],
  'st.found': ['{n} zone(s) trouvée(s)', '{n} Zone(n) gefunden', '{n} zone(s) found'],
  'st.above': ['{n} au-dessus du plafond', '{n} über der Höhe', '{n} above your ceiling'],
  'st.unreach': ['{n} couche(s) injoignable(s)', '{n} Ebene(n) nicht erreichbar', '{n} layer(s) unreachable'],
  'st.nodata': [
    'Pas de donnée pour ce secteur : non validé.',
    'Keine Daten für dieses Gebiet: nicht freigegeben.',
    'No airspace data for this area — not cleared.'
  ],
  'st.higher': [
    'Aucune restriction à votre plafond · {n} zone(s) plus haut.',
    'Keine Einschränkung auf Ihrer Höhe · {n} Zone(n) darüber.',
    'No restriction at your ceiling · {n} zone(s) start higher.'
  ],
  'st.partial': [
    'Analyse partielle · {n}/{total} couches injoignables',
    'Teilprüfung · {n}/{total} Ebenen nicht erreichbar',
    'Partial scan · {n}/{total} layers unreachable'
  ],
  'st.norestriction': ['Aucune restriction détectée.', 'Keine Einschränkung gefunden.', 'No restriction found.'],
  'st.saved': ['Mission « {name} » enregistrée.', 'Mission „{name}“ gespeichert.', 'Mission "{name}" saved.'],
  'st.loaded': ['Mission « {name} » chargée.', 'Mission „{name}“ geladen.', 'Mission "{name}" loaded.'],
  'st.drawFirst': ['Dessinez d’abord une mission.', 'Zuerst eine Mission zeichnen.', 'Draw a mission first.'],
  'st.handover': [
    'Mission transmise aux Opérations.',
    'Mission an den Betrieb übergeben.',
    'Mission handed over to Operations.'
  ],
  'q.name': ['Nom de la mission ?', 'Name der Mission?', 'Mission name?'],
  'q.delete': ['Supprimer cette mission ?', 'Diese Mission löschen?', 'Delete this mission?'],

  'disc.title': ['Version de démonstration', 'Demoversion', 'Demonstration version'],
  'disc.lead': [
    'Luavi montre ce que pourrait être un poste de préparation de vol. Ne l’utilisez pas pour décider d’un vol réel.',
    'Luavi zeigt, wie ein Flugvorbereitungs-Arbeitsplatz aussehen könnte. Nicht für echte Flugentscheide verwenden.',
    'Luavi shows what a flight preparation desk could be. Do not rely on it to decide a real flight.'
  ],
  'disc.1': [
    'Données aériennes swisstopo / OFAC, Suisse et Liechtenstein seulement.',
    'Luftraumdaten swisstopo / BAZL, nur Schweiz und Liechtenstein.',
    'Airspace data from swisstopo / FOCA, Switzerland and Liechtenstein only.'
  ],
  'disc.2': [
    'Vos données restent dans ce navigateur.',
    'Ihre Daten bleiben in diesem Browser.',
    'Your data stays in this browser.'
  ],
  'disc.3': [
    'L’exploitant reste seul responsable de la sécurité et de la légalité du vol.',
    'Für Sicherheit und Rechtmässigkeit ist allein der Betreiber verantwortlich.',
    'The operator alone is responsible for safety and legality.'
  ],
  'disc.again': ['Ne plus afficher', 'Nicht mehr anzeigen', 'Don’t show again'],
  'ht.title': ['Mode d’emploi', 'Kurzanleitung', 'How to use'],
  'ht.1': [
    'Choisissez le type de vol et la classe du drone.',
    'Flugart und Drohnenklasse wählen.',
    'Choose the flight type and drone class.'
  ],
  'ht.2': [
    'Cherchez un lieu puis dessinez le volume sur la carte.',
    'Ort suchen und Flugraum zeichnen.',
    'Search a place, then draw the volume on the map.'
  ],
  'ht.3': [
    'Déclarez les conditions du vol et réglez les marges.',
    'Flugbedingungen angeben und Puffer einstellen.',
    'Declare the flight conditions and set the buffers.'
  ],
  'ht.4': [
    'Lisez le verdict, les zones et les contrôles.',
    'Ergebnis, Zonen und Prüfpunkte lesen.',
    'Read the verdict, zones and checks.'
  ],
  'ht.5': [
    'Simulez, puis réservez un créneau dans Opérations.',
    'Simulieren, dann im Betrieb ein Zeitfenster buchen.',
    'Simulate, then book a slot in Operations.'
  ],

  'del.title': ['Livrables', 'Unterlagen', 'Deliverables'],
  'del.report': ['Rapport PDF', 'PDF-Bericht', 'PDF report'],
  'del.kml': ['KML', 'KML', 'KML'],
  'del.geojson': ['GeoJSON', 'GeoJSON', 'GeoJSON'],
  'del.check': ['Checklist avant vol', 'Vorflug-Checkliste', 'Pre-flight checklist'],
  'del.weather': ['Météo au point', 'Wetter am Ort', 'Weather here'],

  'net.offline': [
    'Hors ligne — carte et zones peuvent être anciennes ou absentes.',
    'Offline — Karte und Zonen können veraltet sein oder fehlen.',
    'Offline — map and zones may be stale or missing.'
  ],
  'check.1': ['NOTAM et bulletin DABS consultés', 'NOTAM und DABS geprüft', 'NOTAM and DABS checked'],
  'check.2': [
    'Météo : vent, rafales, pluie, visibilité',
    'Wetter: Wind, Böen, Regen, Sicht',
    'Weather: wind, gusts, rain, visibility'
  ],
  'check.3': [
    'Batteries drone et radiocommande chargées',
    'Akkus von Drohne und Fernsteuerung geladen',
    'Aircraft and controller batteries charged'
  ],
  'check.4': [
    'Hélices et structure inspectées',
    'Propeller und Struktur kontrolliert',
    'Propellers and airframe inspected'
  ],
  'check.5': [
    'Hauteur de retour automatique réglée au-dessus des obstacles',
    'Rückkehrhöhe über den Hindernissen eingestellt',
    'Return-to-home height set above obstacles'
  ],
  'check.6': [
    'Identification à distance active et numéro d’exploitant affiché',
    'Fernidentifikation aktiv, Betreibernummer angebracht',
    'Remote ID active and operator number displayed'
  ],
  'check.7': [
    'Zone de décollage dégagée, personnes informées',
    'Startplatz frei, Personen informiert',
    'Takeoff area clear, people informed'
  ],
  'check.8': [
    'Assurance et certificat du pilote sur soi',
    'Versicherung und Pilotenausweis dabei',
    'Insurance and pilot certificate at hand'
  ],
  'check.9': [
    'Procédure d’urgence et numéros connus',
    'Notfallverfahren und Nummern bekannt',
    'Emergency procedure and numbers known'
  ],
  'req.subject': [
    'Demande d’autorisation de vol drone — {zone}',
    'Gesuch für einen Drohnenflug — {zone}',
    'Drone flight authorisation request — {zone}'
  ],
  'req.intro': [
    'Bonjour,\n\nNous souhaitons effectuer un vol drone concernant la zone « {zone} ».',
    'Guten Tag\n\nWir möchten einen Drohnenflug im Zusammenhang mit der Zone „{zone}“ durchführen.',
    'Hello,\n\nWe would like to fly a drone affecting the zone "{zone}".'
  ],
  'req.position': ['Position', 'Position', 'Position'],
  'req.height': ['Hauteur maximale', 'Maximale Höhe über Grund', 'Maximum height AGL'],
  'req.class': ['Classe du drone', 'Drohnenklasse', 'Drone class'],
  'req.mode': ['Mode', 'Modus', 'Mode'],
  'req.fill': [
    'Date et heure souhaitées : [à compléter]\nNuméro d’exploitant UAS : [à compléter]\nPilote et téléphone : [à compléter]',
    'Gewünschtes Datum und Zeit: [ergänzen]\nUAS-Betreibernummer: [ergänzen]\nPilot und Telefon: [ergänzen]',
    'Requested date and time: [fill in]\nUAS operator number: [fill in]\nPilot and phone: [fill in]'
  ],
  'req.regards': ['Meilleures salutations', 'Freundliche Grüsse', 'Kind regards'],
  'del.popup': ['Pop-up bloqué', 'Pop-up blockiert', 'Pop-up blocked'],
  'data.intro': [
    'Vos missions, l’exploitant et les brouillons SORA sont enregistrés dans ce navigateur uniquement.',
    'Ihre Missionen, der Betreiber und die SORA-Entwürfe werden nur in diesem Browser gespeichert.',
    'Your missions, the operator and the SORA drafts are stored in this browser only.'
  ],
  'data.last': ['Dernière sauvegarde : {date}', 'Letzte Sicherung: {date}', 'Last backup: {date}'],
  'data.never': ['jamais', 'nie', 'never'],
  'data.download': ['Télécharger une sauvegarde', 'Sicherung herunterladen', 'Download a backup'],
  'data.restoreFile': ['Restaurer un fichier', 'Datei wiederherstellen', 'Restore a file'],
  'data.snapshots': ['Copies automatiques', 'Automatische Kopien', 'Automatic copies'],
  'data.confirm': ['Remplacer les données actuelles ?', 'Aktuelle Daten ersetzen?', 'Replace the current data?'],
  'data.none': ['Aucune.', 'Keine.', 'None.'],
  'data.restore': ['Restaurer', 'Wiederherstellen', 'Restore'],
  'data.unavailable': ['Indisponibles.', 'Nicht verfügbar.', 'Unavailable.'],
  'backup.invalidJson': [
    'Fichier illisible (JSON invalide).',
    'Datei nicht lesbar (ungültiges JSON).',
    'Unreadable file (invalid JSON).'
  ],
  'backup.notBackup': [
    'Ce fichier n’est pas une sauvegarde Luavi.',
    'Diese Datei ist keine Luavi-Sicherung.',
    'This file is not a Luavi backup.'
  ],
  'backup.newer': [
    'Sauvegarde créée par une version plus récente.',
    'Sicherung mit einer neueren Version erstellt.',
    'Backup created by a newer version.'
  ],
  'backup.empty': [
    'Sauvegarde vide ou incomplète.',
    'Leere oder unvollständige Sicherung.',
    'Empty or incomplete backup.'
  ],
  'backup.unexpected': ['Contenu inattendu : {key}', 'Unerwarteter Inhalt: {key}', 'Unexpected content: {key}'],
  'p.title': [
    'Luavi — Confidentialité et mentions',
    'Luavi — Datenschutz und Impressum',
    'Luavi — Privacy and legal notice'
  ],
  'p.h1': ['Confidentialité et mentions', 'Datenschutz und Impressum', 'Privacy and legal notice'],
  'p.demo': ['Luavi est une démonstration', 'Luavi ist eine Demonstration', 'Luavi is a demonstration'],
  'p.publisher': ['éditée par INTARYNX', 'herausgegeben von INTARYNX', 'published by INTARYNX'],
  'p.noAuth': [
    'Elle ne délivre aucune autorisation et ne doit pas servir à décider d’un vol réel.',
    'Sie erteilt keine Bewilligung und darf nicht für Entscheidungen über echte Flüge verwendet werden.',
    'It grants no authorisation and must not be used to decide on a real flight.'
  ],
  'p.dataTitle': ['Vos données', 'Ihre Daten', 'Your data'],
  'p.data': [
    'Missions, exploitant, membres, créneaux et brouillons SORA sont enregistrés dans ce navigateur (stockage local et copies automatiques). Aucun serveur Luavi ne les reçoit. « Mes données » permet de les exporter ; effacer les données du site les supprime.',
    'Missionen, Betreiber, Mitglieder, Zeitfenster und SORA-Entwürfe werden in diesem Browser gespeichert (lokaler Speicher und automatische Kopien). Kein Luavi-Server erhält sie. Über „Meine Daten“ lassen sie sich exportieren; das Löschen der Websitedaten entfernt sie.',
    'Missions, operator, members, slots and SORA drafts are stored in this browser (local storage and automatic copies). No Luavi server receives them. “My data” exports them; clearing the site data deletes them.'
  ],
  'p.services': ['Services contactés', 'Kontaktierte Dienste', 'Services contacted'],
  'p.service': ['Service', 'Dienst', 'Service'],
  'p.when': ['Quand', 'Wann', 'When'],
  'p.sent': ['Ce qui est transmis', 'Was übermittelt wird', 'What is sent'],
  'p.geoWhen': ['Carte, recherche, analyse', 'Karte, Suche, Analyse', 'Map, search, analysis'],
  'p.geoSent': [
    'Secteur affiché, texte cherché, géométrie de la mission',
    'Angezeigter Ausschnitt, Suchtext, Geometrie der Mission',
    'Displayed area, search text, mission geometry'
  ],
  'p.osmWhen': ['Fond de carte', 'Hintergrundkarte', 'Base map'],
  'p.area': ['Secteur affiché', 'Angezeigter Ausschnitt', 'Displayed area'],
  'p.cesiumWhen': ['Vues 3D et simulateur', '3D-Ansichten und Simulator', '3D views and simulator'],
  'p.meteoWhen': ['Seulement sur « Météo au point »', 'Nur bei „Wetter am Punkt“', 'Only on “Weather at the point”'],
  'p.meteoSent': [
    'Position arrondie à environ 1 km',
    'Auf etwa 1 km gerundete Position',
    'Position rounded to about 1 km'
  ],
  'p.umamiWhen': ['Visite d’une page', 'Besuch einer Seite', 'Page visit'],
  'p.umamiSent': [
    'Mesure d’audience sans cookie : page, navigateur, pays',
    'Reichweitenmessung ohne Cookie: Seite, Browser, Land',
    'Cookie-less audience measurement: page, browser, country'
  ],
  'p.ip': [
    'Comme pour tout site web, ces services voient votre adresse IP. La géolocalisation n’est demandée que pour centrer la carte et reste dans le navigateur.',
    'Wie bei jeder Website sehen diese Dienste Ihre IP-Adresse. Der Standort wird nur zum Zentrieren der Karte abgefragt und bleibt im Browser.',
    'As with any website, these services see your IP address. Geolocation is only requested to centre the map and stays in the browser.'
  ],
  'p.licences': ['Licences', 'Lizenzen', 'Licences'],
  'p.code': ['Code sous', 'Code unter', 'Code under the'],
  'p.mit': ['licence MIT', 'MIT-Lizenz', 'MIT licence'],
  'p.libs': [
    '. Bibliothèques : Leaflet (BSD-2), Turf (MIT), three.js (MIT), maptalks (BSD-3), CesiumJS (Apache-2.0), polices Inter et JetBrains Mono (OFL).',
    '. Bibliotheken: Leaflet (BSD-2), Turf (MIT), three.js (MIT), maptalks (BSD-3), CesiumJS (Apache-2.0), Schriften Inter und JetBrains Mono (OFL).',
    '. Libraries: Leaflet (BSD-2), Turf (MIT), three.js (MIT), maptalks (BSD-3), CesiumJS (Apache-2.0), Inter and JetBrains Mono fonts (OFL).'
  ]
};

export { MESSAGES };
