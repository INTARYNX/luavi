# Concept — Luavi Operations

> **Flight operations: online slot booking and authorisation management for a
> Swiss UAS operator — pilots' club, drone company or public administration.**
>
> Concept document, intended to be read by the Federal Office of Civil Aviation
> (FOCA), the air navigation service provider (Skyguide), aerodrome operators
> and cantonal authorities.
>
> Version 1.0 — December 2026 — INTARYNX

---

## 1. Executive summary

Luavi is a Swiss drone flight planner. It queries the official airspace layers of
swisstopo (FOCA), checks compliance with Implementing Regulation (EU) 2019/947
and offers a 3D simulator.

The **Operations** module adds what was missing for an operator to actually fly
its drones: **authorisation management**. A flight slot is no longer a calendar
entry. It is an **authorisation envelope**: a volume, a ceiling, a time window,
an aircraft, a pilot — and the list of permissions this flight requires, with
the competent authority, the legal basis, the official notice period and the
filing deadline.

The central idea is simple and verifiable:

> **The operator does not sell flight hours; it books slots whose authorisation
> is established.**

The system prepares the file, computes the deadlines, tracks the state of each
request and — after the flight — compares the flown track with the authorised
volume to produce a conformity note. It grants no authorisation: that decision
belongs to the competent authority, and the application says so on screen.

---

## 2. The operator: a legal entity before it is software

Swiss regulation rests on a distinction that the concept follows strictly:

| Party                                   | Regulatory role                                                                                                                                     | In the application |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| **The operator** (often a pilots' club) | **UAS operator** — registered with FOCA on the dLIS platform, holder of the operator number, of the insurance and of the operational authorisations | `operator`         |
| **The members**                         | **Remote pilots** — holding the required competence, responsible for the flights they perform                                                       | `members`          |
| **The fleet**                           | The aircraft, with their class mark (C0–C4), which determines the sub-category                                                                      | `fleet`            |
| **The flight bases**                    | The departure points managed by the operator, with the consent of the landowner                                                                     | `hubs`             |

This is not a modelling choice: it is the structure that FOCA's dLIS platform
requires. Organisations (companies, associations and so on) can only be UAS
operators, while their employees or members are remote pilots.

In practice, **the responsibility for the operation rests with the operator**,
not with the member who flies. The operator holds the insurance, the airspace
authorisations and the flight log; the member who flies must be qualified and
stay within the operator's framework.

---

## 3. Applicable legal framework

### 3.1 The texts

| Reference                                                    | Scope                                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SR 0.748.127.192.68**                                      | Air Transport Agreement: EU regulations apply in Switzerland as in an EASA member state.                                                                                                                                                  |
| **SR 748.941**                                               | DETEC Ordinance on special categories of aircraft: the national law on drone operation.                                                                                                                                                   |
| SR 748.941 art. 22                                           | Law applicable to unmanned aircraft; reference to Regulations (EU) 2018/1139, 2019/945 and 2019/947.                                                                                                                                      |
| SR 748.941 art. 23                                           | Aerodromes: an exemption from the restriction is granted **by air traffic control, in agreement with the aerodrome operator**; for other aerodromes, by the operator. It requires that flight safety is ensured and may carry conditions. |
| SR 748.941 art. 24                                           | Restrictions for military areas and airspace security.                                                                                                                                                                                    |
| SR 748.941 art. 26                                           | Minimum age of the remote pilot: 12 in the open category, 14 in the specific category.                                                                                                                                                    |
| SR 748.941 art. 29a–29c                                      | U-space volumes: designation by FOCA, certification of U-space service providers, data exchange and interoperability.                                                                                                                     |
| SR 748.132.3                                                 | Landings outside aerodromes: **does not apply to drones**; landowner consent is a matter of private law.                                                                                                                                  |
| **Regulation (EU) 2019/947**                                 | Implementing Regulation: categories of operation (open, specific, certified) and operational requirements.                                                                                                                                |
| Delegated Regulation (EU) 2019/945                           | Technical requirements and class marking (C0–C4).                                                                                                                                                                                         |
| Regulation (EU) 2021/664                                     | U-space.                                                                                                                                                                                                                                  |
| **FOCA-UAS-GM-SORA2.5** (ISS 03/REV 01, in force 14.12.2026) | The SORA 2.5 method adopted by FOCA for the specific risk assessment.                                                                                                                                                                     |
| FOCA-UAS-APP-SORA2.5-P1 / P2                                 | Template of the application for operational authorisation (eligibility, then safety portfolio).                                                                                                                                           |
| FOCA GM CBO §9                                               | Third-party liability: **a guaranteed sum of at least CHF 1,000,000** for any drone over 250 g, valid in Switzerland.                                                                                                                     |

### 3.2 Categories of operation

The engine (`site/app/js/operations/rules.js`) derives the category from the
flight plan and the operator, and cites the rule that imposes it:

- **Open category** (art. 4) — ceiling at most 120 m AGL, VLOS, no overflight of
  assemblies of people, A1 / A2 / A3 safety distances according to the class of
  the aircraft. No FOCA operational authorisation is required, but the operator
  must be registered and the pilot qualified.
- **Specific category** (art. 5 and 11) — as soon as the plan leaves the open
  framework: ceiling above 120 m, beyond visual line of sight, overflight of an
  assembly, missing remote identification. The engine then recommends the
  lightest applicable route — a **standard scenario (STS)**, a **pre-defined
  risk assessment (PDRA)** or a **SORA 2.5** — and states that **classifying the
  operation is FOCA's competence**.
- **Certified category** — outside the scope of the module.

The engine also applies the Swiss adaptation of air risk: outside atypical
airspace and aerodrome environments, operations below 150 m AGL are classed
initial ARC-c, lowered by one class in VLOS or with an airspace observer.

### 3.3 Who grants what

A frequently misunderstood point, which the application displays as it is:
**FOCA never grants the airspace authorisation.** It grants the operational
authorisation (specific category). The authorisation to fly in a restricted zone
belongs to the authority designated **in the zone itself**:

| Zone concerned                             | Competent authority                                                                                                         | Basis                                      |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Aerodrome perimeter, 5 km zone             | Air traffic control (Skyguide) **in agreement with the aerodrome operator**; the operator alone for uncontrolled aerodromes | SR 748.941 art. 23                         |
| CTR (control zone) above 120 m AGL         | Air navigation service provider (Skyguide)                                                                                  | SR 748.941 art. 22; 2019/947 art. 4 (2)    |
| Military zones                             | FOCA / Armed Forces                                                                                                         | SR 748.941 art. 24                         |
| Parks, nature reserves, technical networks | Operator of the zone, cantonal or communal authority                                                                        | 2019/947 art. 5                            |
| Ground, noise, repeated flights            | Canton and commune (environmental assessment), landowner                                                                    | Environmental Protection Act; SR 748.132.3 |

---

## 4. The data that makes the system credible

The concept does not rest on a hand-typed rule base. It reads **the official
FOCA layer published by swisstopo** (`ch.bazl.einschraenkungen-drohnen`, updated
four times a day), which carries for each zone:

- the **competent authority** and its contact details (`auth_name`,
  `auth_service`, `auth_email`, `auth_phone`, `auth_url`);
- the official **notice period** (`auth_intervalbefore`, an ISO-8601 duration —
  values found across Switzerland: P01DT00H, P03DT00H, P05DT00H, P10DT00H,
  P14DT00H, P20DT00H);
- the **restriction** and the applicable **vertical band**
  (`air_vol_lower_limit`, `air_vol_upper_limit` and their AGL / AMSL reference);
- whether the restriction is **permanent or temporary**.

As a result, the application does not say "Skyguide should be asked" out of
habit. It reads the zone, derives the authority from it, applies the notice
period published by FOCA, and computes the **filing deadline**:

> Flight planned on 12.01, zone subject to a 10-day notice → file to be submitted
> by 02.01.

This is the mechanism that makes slot booking credible: a slot is not a promise,
it is a deadline the application knows how to compute.

---

## 5. The product

The Operations module is not an application next to Luavi: it is a mode of Luavi.
Same page, same shell, same map, same flight. The planner draws the volume and
queries the airspace; the module reads that flight, checks it against the
obligations of the operator, books it in its calendar and prepares the SORA file.
**One volume, one map, one set of parameters**: what was drawn cannot diverge
from what is booked.

### 5.1 Flight plan

The preparation screen draws the flight volume on the map (polygon or circle),
sets the ceiling, the contingency buffer and the ground risk buffer, then runs
the analysis:

1. reading of the six Swiss airspace layers (same rules and same code as the
   planner);
2. determination of the category and of the authorisation route;
3. check of the operator's obligations (registration, insurance, pilot
   competence, aircraft class, landowner consent);
4. construction of the **authorisation chain**: for each zone that actually
   applies to this flight, the authority, its contact, the legal basis, the
   notice period and the deadline.

The drawn volume is passed to the Operations module as it is: it is the same
mission object, not a copy.

### 5.2 Slots

The operations calendar shows the day, one row per aircraft, with a colour code
per state: `DRAFT`, `PENDING`, `AUTHORISED`, `REFUSED`, `FLOWN`.

Each slot opens on its **authorisation chain**: one card per required permission,
with the authority, the subject (the zones concerned and their official wording),
the legal basis, the notice period, the deadline, the contacts, and the actions
to file, accept or refuse. The history of the slot keeps every step with its
timestamp and author.

The state of a slot is **derived** from the chain, never typed in: a slot is
`AUTHORISED` when all required permissions are granted, `PENDING` while a request
is in progress, `REFUSED` as soon as one has been refused.

### 5.3 Operator

The "Operator" screen shows the operator (UAS operator number, UID, address), the
insurance (amount, validity, compliance with the CHF 1,000,000 threshold), the
landowner consent, the members and their certificates, the fleet with the class of
each aircraft, the flight bases, and the **standing authorisations** the operator
holds.

### 5.4 Flight log

This is what most tools lack: after the flight, the flown track is compared with
the authorised volume — footprint, ceiling, time window — and the application
produces a **conformity note**:

- `CONFORM`: the track stayed within the volume, below the ceiling and within the
  window;
- `DEVIATION`: the detail of each departure (footprint, ceiling, time).

A deviation is not a failure: it is a record to keep. After an incident it is the
first document requested, and it is also what distinguishes a professional
operator from a hobbyist.

### 5.5 SORA 2.5 assistant

A specific-category operation that fits neither a standard scenario (STS) nor a
pre-defined risk assessment (PDRA) requires a full SORA assessment: the operator
cannot avoid this work, only be better equipped for it. The SORA 2.5 assistant
produces the file FOCA expects, without ever replacing the operator's analysis or
the authority's decision.

#### 5.5.1 First: is SORA the right procedure?

The first question is not "what is the iGRC?" but "which procedure applies?". An
authority asks it before anything else: filing a full SORA for an operation that
falls under a standard scenario makes no sense. The assistant therefore answers it
first, comparing the described operation with the entry criteria of each route:

| Route    | Headline conditions                                                                                | Reference                                  |
| -------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| STS-01   | VLOS over a controlled ground area, populated environment possible, 120 m at most, UAS marked C5   | Regulation (EU) 2019/947, Appendix 1       |
| STS-02   | BVLOS with airspace observers over a controlled ground area, sparsely populated, UAS marked C6     | Regulation (EU) 2019/947, Appendix 1       |
| PDRA-S01 | Equivalent of STS-01 without C5 marking                                                            | AMC to art. 11 of Regulation (EU) 2019/947 |
| PDRA-S02 | Equivalent of STS-02 without C6 marking                                                            | AMC to art. 11 of Regulation (EU) 2019/947 |
| PDRA-G01 | BVLOS with observers, sparsely populated, UA of 3 m at most, uncontrolled airspace below 150 m AGL | AMC to art. 11 of Regulation (EU) 2019/947 |
| PDRA-G02 | BVLOS in reserved or segregated airspace, sparsely populated, UA of 3 m at most                    | AMC to art. 11 of Regulation (EU) 2019/947 |
| PDRA-G03 | BVLOS very close to obstacles, sparsely populated, UA of 3 m at most                               | AMC to art. 11 of Regulation (EU) 2019/947 |
| SORA 2.5 | Default route: the full file is produced                                                           | JARUS SORA Main Body 2.5, JAR_doc_25       |

This screening states the headline conditions only, not the full texts.
Availability of each route in Switzerland has to be confirmed with FOCA.

#### 5.5.2 The path: ten steps of the method, thirteen screens

The path follows the ten steps of the method, in the order the JARUS SORA Main
Body 2.5 defines them, and the engine computes what the method computes:

| Step            | What the assistant does                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| #1 ConOps       | Flight geography, contingency volume, ground risk buffer, controlled ground area, population density grid (Table 4) |
| #2 iGRC         | Intrinsic ground risk class: dimension/speed column and density band of Table 2                                     |
| #3 GRC          | Mitigations M1(A), M1(B), M1(C), M2 and their credit (Table 5), column floor                                        |
| #4 ARC          | Initial air risk class and encounter category (AEC, Figure 6)                                                       |
| #5 Residual ARC | Strategic mitigations, including the one-level reduction for a crew with an airspace observer                       |
| #6 TMPR         | Tactical mitigation performance requirement and its level of robustness (Table 6)                                   |
| #7 SAIL         | Specific Assurance and Integrity Level (Table 7)                                                                    |
| #8 Containment  | Adjacent area, operational limits, required containment robustness (Tables 8 to 13)                                 |
| #9 OSO          | The 17 safety objectives and their level of robustness (Table 14)                                                   |
| #10 Portfolio   | Complete file: eligibility (P1), full file (P2), compliance matrix, document list                                   |

Each screen shows what the step must provide, the values that follow from it and
the reasoning that leads there.

#### 5.5.3 What the file contains

The file is not a list of fields: it is the document the operator attaches to the
application, structured as the FOCA-UAS-APP-SORA2.5-P2 form expects it:

| Heading               | Content                                                                                                                                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eligibility           | Six eligibility checks, the procedure screening, the insurance (insurer, policy, sum insured, validity)                                                                                                                                                                                        |
| Operator and aircraft | Operator identity, dLIS number, aircraft (MTOM, characteristic dimension, speed, category, marking), contacts                                                                                                                                                                                  |
| ConOps                | Description of the operation, type of authorisation requested, flight geography, contingency, operations manual                                                                                                                                                                                |
| Volumes and figures   | The six figures of Annex I (F1 to F6): flight volume, contingency volume, iGRC footprint, adjacent area, restriction zones crossed, population density measurement grid                                                                                                                        |
| Ground risk           | iGRC, M1(A)/M1(B)/M1(C)/M2 mitigations and their credit, final GRC and column floor                                                                                                                                                                                                            |
| Air risk              | Initial ARC, encounter category, strategic mitigations, residual ARC, TMPR and its robustness                                                                                                                                                                                                  |
| SAIL                  | Specific Assurance and Integrity Level, justification                                                                                                                                                                                                                                          |
| Containment           | Adjacent area, operational limits, required robustness (Tables 8 to 13), retained column and its justification                                                                                                                                                                                 |
| Safety objectives     | The 17 OSOs of Table 14, their level of robustness, evidence or self-declaration                                                                                                                                                                                                               |
| Safety portfolio      | Safety claims (C1 ground risk, C2 air risk, C3 containment) with argument and sources; emergency response plan (OSO#08, eight items); HAZID (eight hazards); compliance matrix (one line per requirement, with reference, evidence, owner and status); master document list (MDL-01 to MDL-09) |
| Blocking points       | What is still missing and what falls outside the scope of SORA                                                                                                                                                                                                                                 |

#### 5.5.4 Four principles

**The rules are read, not paraphrased.** The normative tables are encoded with
their reference (JARUS SORA Main Body 2.5, JAR_doc_25, edition 2.5 of
13.05.2024; FOCA-UAS-GM-SORA2.5, ISS 03/REV 01 of 14.12.2026) and the automated
tests (`tests/unit/sora-engine.test.mjs` and `sora-draft.test.mjs`) lock the
values: a mistranscribed table shows up in the tests, not in the file submitted
to the authority.

**The file says what it cannot do.** The assistant flags the situations where
SORA does not apply — grey cell of Table 2, GRC above 7, "out of scope" cell of
Tables 8 to 13, missing HAZID in BVLOS, insurance below CHF 1,000,000, missing
UAS operator number — and still produces the file: it is for the authority to say
whether the operation belongs to the certified category.

**The assistant measures its own completeness.** A gauge shows at any time how
many expected headings are filled in and which steps remain incomplete. A file is
not "done" because the form is full: it is done when an authority can read it
without coming back with a question.

**The export follows the application.** The file is exported as JSON (for the
operator's software), Markdown (for submission and review), CSV for the
compliance matrix (for the operator's spreadsheet) and a printable HTML document —
cover page, table of contents, numbered sections, sources — for printing and
archiving.

The assistant is pre-filled from the operator record (operator, dLIS number,
insurance) and from the chosen slot (aircraft, area, ceiling, buffer). The file
accompanies the application; it does not replace it.

---

## 6. Standing authorisations: what makes operation viable

The "one request per flight" model is heavy: with a 10-day notice and one
authorisation per slot, an operator cannot run a fleet.

The concept therefore provides two regimes:

1. **Authorisation per slot** — the general case: one request per flight, with
   its notice period and deadline.
2. **Standing authorisation** — the operator files a request for a **defined
   volume** and **fixed conditions** (ceiling, time windows, restriction to a
   sector). As long as the flight stays within the volume and meets the
   conditions, it is **covered**: no request per flight.

FOCA explicitly provides that measures may be set for repeated flights on the same
route — optimised path, altitude, time windows — to limit nuisance to residents. A
standing authorisation is the digital form of such a measure.

In the application, a standing authorisation covers the zones it names; the
analysis reports it and then requires no further request. The engine checks the
conditions (ceiling, window) before treating a flight as covered: **above the
ceiling of the standing authorisation, the flight falls back into the per-slot
regime.**

---

## 7. What the application does not do

This section is deliberately explicit: it is what protects the credibility of the
system.

- **It grants no authorisation.** It prepares the file, sets out the requirements
  and tracks the state of requests. The decision belongs to the competent
  authority, and the application repeats this on screen.
- **It does not replace the DABS.** The _Daily Airspace Bulletin Switzerland_ is
  published by Skyguide and is authoritative on the day of the flight. The file
  lists it as a check to perform before take-off. A temporary restriction may
  therefore appear after a slot has been accepted.
- **It does not replace dLIS registration.** The UAS operator number is typed in;
  it comes from FOCA and the application cannot create it.
- **It does not certify pilot competence.** Certificates are declared by the
  operator; FOCA issues the certificates of competency.
- **It does not replace the risk assessment (SORA).** It prepares the headings of
  the file and the recommended route; the safety portfolio remains engineering
  work.
- **Outside Switzerland and Liechtenstein it concludes nothing.** The Swiss
  airspace layers are not valid there: the absence of a zone means "no data", and
  the flight is marked **to be verified**, never "clear".

---

## 8. Data protection

The module stores only what operating requires:

| Data                                                  | Purpose                                                                | Basis                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------- |
| Name, e-mail and phone of members                     | Keeping the register of remote pilots                                  | Performance of the contract |
| Certificate of competency, year of birth              | Checking eligibility (SR 748.941 art. 26)                              | Performance of the contract |
| Volume, ceiling, window, aircraft and pilot of a slot | Preparing and keeping the authorisation request                        | Legal operating obligation  |
| Flown track of a flight                               | Conformity note, operator obligations, investigation after an incident | Legal operating obligation  |
| Contact details of authorities                        | Contacting them about a request                                        | Performance of the request  |

The exported file contains no superfluous data. The application transmits no data
to third parties: it prepares files that the operator submits to the authorities
itself. In real operation, the client-side module would become a hosted service;
it would then need hosting in Switzerland, a legal basis under the Federal Act on
Data Protection, defined retention periods for the flight log and a data
protection impact assessment.

---

## 9. Safety and security

The system inherits the safety logic already present in Luavi: zone check, respect
of the ceiling, contingency and ground risk buffers, energy and return-to-home
check by the flight model. The Operations module adds three elements specific to
shared operation:

- **one aircraft, one pilot, one slot** — the module refuses a double booking;
- **one authorisation per slot, not per person** — the flight is authorised
  because the volume and the window are, not because a member asks for it;
- **a record that is kept** — proof that the flight performed is the one that was
  authorised.

For operation in the specific category, the SORA process remains mandatory: the
module prepares its file, it does not replace it.

---

## 10. Roadmap

| Phase                          | Content                                                                                                                                                                | State   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| **1 — Preparation**            | Regulatory engine, reading of the FOCA layer, exportable file, computation of deadlines.                                                                               | Done    |
| **2 — Operations**             | Slots, authorisation chain, register of members and fleet, flight log.                                                                                                 | Done    |
| **3 — Filing**                 | Request in the format expected by each authority, semi-automatic filing. The SORA 2.5 assistant already produces the specific-category file; submission remains to do. | Planned |
| **4 — Standing authorisation** | Request for a recurring volume, conditions, tracking of the covered perimeter.                                                                                         | Planned |
| **5 — U-space**                | Interfaces with U-space services (SR 748.941 art. 29a–29c): remote identification, data sharing, automated access requests.                                            | Planned |
| **6 — Operation**              | Hosted service, roles and permissions, electronic signature of files, tamper-proof log.                                                                                | Planned |

---

## 11. Sources

- FOCA — _Flight rules for drones_, _Specific category_, _SORA_, _U-space_,
  _Registration as a drone operator_, _FAQ drones_: <https://www.bazl.admin.ch>
- FOCA dLIS platform: <https://www.dlis.bazl.admin.ch>
- swisstopo / geo.admin.ch — FOCA layer of drone restrictions:
  <https://api3.geo.admin.ch/rest/services/all/MapServer>
- JARUS — _Specific Operations Risk Assessment (SORA) Main Body 2.5_, JAR_doc_25,
  edition 2.5 of 13.05.2024: <https://jarus-rpas.org/publications/>
- FOCA — SORA 2.5 guidance material (FOCA-UAS-GM-SORA2.5, ISS 03/REV 01) and
  application forms FOCA-UAS-APP-SORA2.5-P1 / P2: <https://www.bazl.admin.ch/en/sora-en>
- Skyguide — drone flights and special flights: <https://www.skyguide.ch>
- Fedlex, Classified Compilation of Federal Legislation: SR 748.941, SR 748.132.3,
  SR 0.748.127.192.68
- EU Regulations 2018/1139, 2019/945, 2019/947, 2021/664 (through the Air
  Transport Agreement)

_The legal citations in this document serve preparation, not decision: only the
competent authority can qualify an operation and grant an authorisation._
