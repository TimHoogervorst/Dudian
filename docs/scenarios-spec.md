# Scenarios in Dùdiǎn

Integration specification. The subject progression is agreed for launch trials. The paper asset table identifies existing artwork and proposed additions.

## Reading experience

Use **Scenario** for the reading type and **Scenarios** for the collection. Open a chapter with a short English situation explaining what the learner is trying to do. Leave the decisive information in the Chinese document and keep it available during the chapter check.

Give each session a practical goal. For multiple chapters, plan a simple reason to encounter each successive document. In the [Medium prototype](../work/article-reader-medium.html), a recipe establishes the shopping list, a gate notice changes the route and a kitchen note changes the cooking order. Each chapter should supply enough context to answer its own questions. This release needs that degree of continuity. The broader design for generating coherence across chapters belongs to the subsequent PR.

Render the document as live text in the shared chapter reader. Headings, ingredient rows, units, times and signatures use the same word occurrences as body text. Hover and focus update the existing dictionary preview, and tapping opens the usual lookup. Preserve pronunciation, pinyin preferences, difficult-word marking and character highlights. Use the existing chapter-check language policy, answer controls, translation reveal, feedback and scoring. At 2.5 a typical question has a Chinese prompt and Chinese choices. Meaning-in-context questions use English choices.

Enter through the usual story introduction and chapter navigation. A single-chapter Scenario completes one practical task. Longer sessions use the requested chapter count. Keep the existing question count per chapter and let difficulty shape the decision the reader makes. [Difficulty rules](../src/story-difficulty.ts)

| Difficulty | Questions per chapter | Example task |
| --- | ---: | --- |
| Easy | 1 | Find the pickup gate on a short school notice. |
| Medium | 2 | Connect a recipe’s yield with the number of people coming to dinner. |
| Hard | 3 | Apply a closure notice’s exception to a particular route and time. |

## What generation saves

| Scope | Required information | How it is used |
| --- | --- | --- |
| Story plan | Subject, permitted topic characters, practical goal and ordered chapter decisions | A resumed job uses the vocabulary and goal saved when it was queued. |
| Chapter plan | English situation, document purpose, writer or issuer, paper treatment and facts carried into the next chapter | A repair can change the wording while preserving a time, quantity or instruction that a later document relies on. |
| Published chapter | Situation, ordered document sections with their verified word tokens, saved appearance and chapter questions | The reader and milestone test can present the same document and lookup targets. |

Give each Chinese section a layout role alongside its tokenized text. A recipe needs quantities and ordered steps, a letter needs a greeting and signature, and a clinic slip may need labeled rows. Preserve the chapter’s reading order and token addresses across paper and clean views. Render section roles through shared layouts so headings and table cells receive the same dictionary and scoring behavior as prose. [Format rules](../src/reading-format.ts) · [Reader layout](../public/reader-layout.js)

Build questions from the verified chapter using the shared question templates and scored evidence occurrence. For a question that connects two facts, check both facts and cite the decisive occurrence for feedback. If a repair changes a fact used later, recheck affected chapters and their questions before publication. For example, changing a recipe’s yield requires checking the shopping quantity and its answer key. [Quiz generation](../src/quiz-generation.ts) · [Chapter verification](catalog-chapter-verification.md)

## Generation and access

Replace the Article reading type with Scenario throughout the platform, including the stored type identifier (`scenario`), generation, catalog filters, reader, achievements and milestone assembly. The platform owner will manually remove the existing Articles. Story deletion is an operator action outside this change. The release requires neither a data-wiping migration nor regeneration of those stories.

Disable Scenario in the admin generator whenever any selected story level is below 2.5. Show “Available from story level 2.5”. A range of 2.3–2.7 disables Scenario for the whole selection. A range of 2.5–2.7 enables it. Enforce the same condition on the server before creating any jobs.

The floor applies to generating a story. A learner at 2.0 can select the Scenario reading type. The existing catalog access policy determines which stories they can open, including by direct link. Selecting a type with no accessible stories should report that shelf state accurately.

## Vocabulary and verification

When an errand needs to identify someone by name, the planner chooses from the shared catalog roster and uses that name throughout the documents. The reader treats it as a person and its characters consume zero focus slots.

Each topic permits characters needed for its everyday documents. Include those characters in the vocabulary available to the writer and verifier alongside the ordinary chapter vocabulary. Apply character eligibility inside natural dictionary words, including compounds formed with otherwise eligible characters. A permitted character can recur across chapters. Each word occurrence still goes through the shared dictionary and sense checks. Topic permission consumes zero focus slots and supplies no substitute for a missing assigned focus character. [Chapter verification](catalog-chapter-verification.md)

Maintain a small editable character list per subject. Its contents define the extra allowance for the entire Scenario. Reuse across chapters is unrestricted. A compound passes the character check when each character is eligible for that chapter, including any permitted by the subject. Reading or marking a topic word receives the usual learning credit under the existing rules.

## Launch subjects and progression

Launch with all 24 subjects in the [design brief and sample term list](everyday-articles-design-brief.md). Each subject becomes eligible at its listed minimum story level and remains available at higher levels. Use this progression for the launch trials.

| Minimum story level | HSK audience | Subjects added | Total available |
| --- | --- | --- | ---: |
| 2.5 | 3 | Breakfast shopping, school pickup, family train trip, library return | 4 |
| 2.9 | 3 | Community dinner, potato pancakes, restaurant booking, street detour | 8 |
| 3.0 | 4 | Apartment water outage, pharmacy pickup, museum visit, clinic appointment | 12 |
| 3.5 | 4 | Waste collection, building repair, community volunteering, recycling bulky furniture | 16 |
| 4.0 | 5 | Lost property, supermarket refund, rent and utilities, residence registration | 20 |
| 4.5 | 5 | Parcel pickup, bike hire, hospital examination visit, fire drill | 24 |

Use the existing Book and Dialogue subject workflow in admin. For one Scenario, the administrator can pick an eligible Scenario subject or choose **Any subject** for a random eligible one. For a batch, queue one story per tenth in the selected range. Draw a random Scenario subject separately at each story’s decimal level. Prefer eligible subjects unused so far in that batch. Once all currently eligible subjects have appeared, any eligible subject can repeat. Save the selected subject on each queued job so its chapters, repairs and retries use the same topic and character allowance. Reuse the [batch selection logic](../src/admin/job-history.ts) with the Scenario subject pool.

Thresholds reflect both vocabulary and what the document asks the reader to do. At 2.5, the four sample terms for school pickup, family train trip and library return need zero extra characters. Breakfast shopping needs one, 价. Potato pancakes deliberately tests the allowance early: at 2.9 its terms still need 土、豆、煎、饼、粉, but the recipe supplies a concrete purpose for all five. At 4.0 every character in the refund samples is familiar, making room for the harder task of applying a return condition. Counts use the cumulative [character rows](../data/story-sublevels.json). The four sample terms seed each subject’s editable list. Trials must also cover the vocabulary needed for the surrounding documents.

<details>
<summary>Trial story outline for each subject</summary>

| Subject | How one document leads to the next decision |
| --- | --- |
| Breakfast shopping | A breakfast list sets quantities. A shelf label gives the pack size. Check the receipt against what the family needs. |
| School pickup | A family note names the child. A school notice changes the pickup gate. A sign at that gate gives the meeting point for the child’s class. |
| Family train trip | A ticket gives the departure. A station board changes the platform. A carriage sign shows where the family should wait. |
| Library return | A reminder identifies the book due. A door notice redirects returns. The return-box label says which items it accepts. |
| Community dinner | An invitation gives the headcount. A kitchen note assigns a dish. A delivery sign identifies where to leave it before dinner. |
| Potato pancakes | A recipe determines the shopping quantity. A closure changes the route to market. A kitchen note reserves a portion for Grandpa. |
| Restaurant booking | A family note sets the party size. A booking slip gives the time. A door sign directs reserved parties to the right room. |
| Street detour | An appointment card sets a destination. A closure notice redirects walkers. A temporary sign identifies the final turn. |
| Apartment water outage | An outage notice names the affected floors. A lobby sheet lists collection times. A sign at collection states how much each household can take. |
| Pharmacy pickup | A pickup slip gives the order number. A counter sign directs prepaid orders. A collection note identifies the item still awaiting pickup. |
| Museum visit | A ticket gives the entry time. A gallery notice announces a closure. A revised schedule identifies the next available tour. |
| Clinic appointment | A confirmation gives the department. A lobby notice moves registration. The queue slip directs the learner to the waiting area. |
| Waste collection | A collection calendar sets the day. A sorting guide identifies the bin. A gate notice moves that day’s collection point. |
| Building repair | A household note reports a leak. A repair slip gives the visit window. A technician’s note identifies the follow-up appointment. |
| Community volunteering | A signup sheet assigns a shift. A team list gives the meeting point. A duty card identifies the supplies to collect. |
| Recycling bulky furniture | A booking slip names the accepted item. A building notice gives the freight-lift window. A collection label gives the drop-off point. |
| Lost property | A lost-property notice describes a bag. A counter list distinguishes similar items. A claim slip specifies the proof needed for collection. |
| Supermarket refund | A receipt dates the purchase. A returns notice gives the exchange window. A counter slip identifies where to take the item. |
| Rent and utilities | A bill separates rent and water charges. A receipt shows the rent already paid. A payment notice gives the deadline for the outstanding charge. |
| Residence registration | An appointment card gives the office. A checklist identifies a missing copy. An office sign says where to make the copy before returning. |
| Parcel pickup | A pickup notice gives the code. A locker sign redirects oversized parcels. A counter slip gives the collection window. |
| Bike hire | A hire slip gives the return deadline. A dock notice closes the planned return point. A map legend identifies the nearest eligible dock. |
| Hospital examination visit | A booking sheet sets the check-in time. A queue slip identifies the examination room. A collection slip says when and where to collect the report. |
| Fire drill | A drill notice gives the start time. A floor sign assigns an exit. An assembly list identifies where the learner’s group checks in. |

</details>

For release review, generate one complete three-chapter Medium Scenario for each subject at its proposed minimum. Run the normal verifier and play through the result. For each chapter, record the decision, the Chinese evidence for its answer, and why the next document appears. Check that the English situation leaves the answer to discover, that names, quantities and times agree across chapters, and that reading the answer-bearing sentence is feasible with the subject list. If a subject struggles, identify the cause, revise the documents or character list, or raise its minimum and retry. Keep all 24 subjects in launch scope. The outlines above are trial inputs; verified story results are still pending.

## Paper treatments

The [gallery](../work/article-reader.html) supplies the visual reference. Vary wear between documents. Allow a faint crease, scratch or water mark to cross printed strokes while keeping the underlying character readable and interactive. A visible time, quantity or place name must remain distinguishable at ordinary size on a narrow screen. The following table identifies possible assets and their origins.

| Treatment | Where it would appear | Asset source |
| --- | --- | --- |
| Fold line | A recipe unfolded on the way to market | Adapt [fold-lines.svg](../work/paper-marks/fold-lines.svg) |
| Pen scratches | The margin or last line of a handwritten handoff | Adapt [pen-scratches.svg](../work/paper-marks/pen-scratches.svg) |
| Cup ring | The corner of a recipe kept on a kitchen counter | Reuse [cup-ring.svg](../work/paper-marks/cup-ring.svg) |
| Water damage | A faint irregular tide line on a note left near the sink | Proposed new translucent SVG wash |
| Wrinkle | A shallow ridge across a paper slip carried in a pocket | Proposed paired light and shadow gradients based on the gallery fold treatment |
| Tape or torn edge | A gate notice taped up at its corners or a kitchen note torn from a pad | Proposed CSS edge treatments |
| Ink smudges and stray pen strokes | A reminder written in a hurry | Proposed ink marks |
| Droplets, dried edges and coffee or tea splashes | A note left beside a mug | Proposed translucent stains |
| Folded corners and torn notebook edges | A page pulled from a pocket notebook | Proposed paper edge treatments |
| Tape residue, faded patches and pinholes | A notice on a weathered board | Proposed surface and edge treatments |
| Grease spots and fingerprints | A recipe handled while cooking | Proposed translucent stains |

At generation time, select the wear and its placement for each document. Persist the selected marks, positions, scale, rotation and intensity in the story. For handwritten documents, choose among Long Cang, Zhi Mang Xing and Ma Shan Zheng and store the chosen font with the writer. Reuse that hand when the writer recurs. Printed documents use the reader’s print face. Save these choices with the generation plan so chapter repair and job resume produce the same sheet. The reader draws the saved treatment on every visit. Position marks relative to the paper so text can reflow with screen size and pinyin.

Only newly generated stories receive richer wear. Typically combine two to five subtle marks per sheet, leaving some sheets nearly pristine. Match marks to the setting. A kitchen recipe might have a cup ring and water stains, a reminder might have pen scratches and ink smudges, a receipt might have several creases, and a posted notice might have tape residue and weathered edges. Keep existing stories’ saved marks unchanged across reading, repair and resume.

Apply a pointer-transparent decorative layer and keep the original text available for selection, lookup and assistive technology.

## Document controls

Use the same controls for existing and new Scenario documents. Place **Listen and Translate** on the left below the sheet and **Clean View** on the right of the same row for handwritten documents only. Printed documents keep their wear. Respect existing restrictions on audio and translation in assessments.

Expand **Listen and Translate** inline below the row. Reveal the entire English translation together, preserving paragraph breaks and document structure. Provide one play/stop control for the whole Chinese document in reading order. Opening the panel leaves playback stopped. Read only the Chinese text, excluding pinyin and status labels.

**Clean View** removes wear and replaces handwriting with the regular reader’s print face at normal weight. Match the original note’s character size and line spacing closely enough to keep line breaks, paragraph positions and sheet height stable. Allow minor differences in font metrics. Preserve the sheet width, background, alignment and word interactions. **Original View** restores the handwriting and saved wear.

Switching views preserves the reading position, the open or closed state of the translation panel and any ongoing playback. Closing the panel stops playback.

Keep the same character and word highlights and floating **New** and **Struggling** animations as Books, including when pinyin is enabled. Confine the background highlight to the Chinese text. Leave enough room for the pinyin and tone marks to remain visible throughout the animation and afterwards in both views.

## Milestones

Use the same passage counts for catalog coverage and test assembly. Each passage retains its paired word-practice section. For HSK 3 and above, include the Scenario chapter’s situation alongside the Chinese document so its questions work outside the original session. [Milestone assembly](../src/milestone-test.ts)

| Milestone | Books | Dialogues | Scenarios |
| --- | ---: | ---: | ---: |
| HSK 1 | 3 | 2 | 0 |
| HSK 2 | 2 | 3 | 0 |
| HSK 3–6 | 2 | 2 | 1 |

## Acceptance examples

- At 2.4 the admin cannot submit a Scenario generation request. At 2.5 the same request is eligible. A learner at 2.0 can select Scenarios and receives the ordinary catalog access result.
- Queue a 2.5–2.9 Scenario batch. The first four jobs draw the four starting subjects in random order. The 2.9 job draws one of the four newly eligible subjects, and resuming it preserves that choice.
- On the gate notice, preview a place name, tap a time for lookup and answer the route question with the notice visible. Check the same interactions on a narrow screen with pinyin enabled.
- Verify a recipe with an approved out-of-range ingredient and all required focus assignments. Remove a required focus occurrence and confirm verification still reports it.
- Assemble fresh HSK 1 and 2 tests from a catalog containing zero Scenarios below 2.5.
- Reopen the same handwritten recipe after a refresh and on another device. Its writer, font and paper marks match the saved document. Turn on clean view and verify that word lookup still opens the same occurrence.
- Open a previously generated printed notice. Its original mark remains and Clean View is absent. Expand Listen and Translate and verify the full English text appears without starting audio.
- On a narrow screen, play a newly generated handwritten note with pinyin enabled. Verify one control reads all paragraphs in order and pinyin remains readable when switching views.
- In 下星期还, highlight 星期 as a new word. Verify that xīng and qī remain fully visible above the highlight. Repeat with one highlighted character and with struggling characters.
- Switch views mid-playback on a long note. The same passage stays in view, the sheet stays close to its original height, the translation stays open and audio continues uninterrupted. Close the panel and verify playback stops.
