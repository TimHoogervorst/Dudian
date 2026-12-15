# Everyday Articles at story level 2.5

**Design brief for grilling with docs.** The product decision is to introduce Articles at **2.5 inclusive**. Below 2.5, the app must not generate an Article. At 2.5, an Article becomes an eligible reading choice. On this app’s decimal scale, 2.5 falls in the HSK 3 audience band. The remaining proposals in this brief are inputs to the specification.

## What the learner is practicing

A learner encounters a document in everyday life and uses it to decide what to do. Each chapter opens with a short English situation, shows the Chinese document, and asks a question with the document still visible. The situation gives the reader a reason to look. The Chinese supplies the information they need. The English setup must leave the answer for the learner to discover.

Plan one practical goal for the session. A chapter should work as a complete reading task, and its outcome should explain why the next document appears. A writer can keep the same recipe in use across shopping and cooking, or introduce a different document when circumstances change. Variety is welcome when the errand calls for it.

## The worked example

Open [Potato pancakes for four](../work/article-reader-medium.html) for the complete three-chapter Medium session. Open the [Article reader gallery](../work/article-reader.html) to compare individual documents, difficulty, typography, and paper treatments.

| Chapter | What the learner knows on arrival | What only the document tells them |
| --- | --- | --- |
| Auntie Wang’s handwritten recipe | Four family members are coming to dinner. There is flour at home. | The recipe serves two and makes four pancakes. Double it to buy four potatoes and make eight pancakes. |
| Printed notice at the east gate | The learner is walking to the market at 4:30. | The gate is closed until six. Take the south gate, follow the river, and turn left at the bridge. The detour still applies on the way home at 5:20. |
| Mum’s handwritten kitchen note | The groceries are home and the potatoes are mashed. | Reserve two pancakes’ worth before adding scallions. Fry Grandpa’s portion when he arrives so he can eat it hot. |

The recipe creates the trip, the closure changes the route, and Mum’s note changes the original cooking instructions. This is the reference for cohesion and presentation. A level-2.5 version needs a vocabulary rewrite.

## Paper and reader behavior

Start with handwritten and printed paper. A recipe is a document purpose and can use a handwritten card with aligned quantities and numbered steps. Letters can use a greeting, body and signature. Printed residential, municipal, or clinic notices can use a heading, issuer, dates, locations, and lists where readers would naturally scan them. A clinic slip might ask where to go or when to arrive. Leave the phone presentation out of the initial scope.

Use live Chinese text inside reusable layouts. The handwritten examples use Long Cang, Zhi Mang Xing and Ma Shan Zheng. The proposed generator picks a suitable hand when it creates a story, persists the choice, and uses the same hand for a recurring writer. Offer the standard-print switch on handwritten documents. Printed notices use the app’s ordinary Chinese print type. The paper can expand for longer text, pinyin, larger type, and narrow screens. Optional tape, fold lines, pen scratches, and cup rings sit behind the text and allow pointer events through. [Reusable paper marks](../work/paper-marks/)

Use the existing reader’s chapter navigation and dictionary. Render headings, ingredient names, quantities with Chinese units, body text and signatures through the shared word and character system. Preserve hover and keyboard preview, tap lookup, contextual meaning, pronunciation audio, pinyin preferences, difficult-word marking, and new or struggling character highlights. Changing typeface should preserve the selected word and reading position. The HTML examples demonstrate local interactions. Production behavior belongs in the shared reader and its normal progress tracking. [Reader interactions](reader-interactions.md) · [Reader layout](../public/reader-layout.js) · [Word actions](../public/features/word-actions.js)

## Difficulty and comprehension

Story level determines the vocabulary pool. Easy, Medium, and Hard determine how much the learner reads and what they must connect. The gallery illustrates a progression:

| Difficulty | Example reading task | Comprehension |
| --- | --- | --- |
| Easy | Find one actionable fact on a short note or notice, such as when to start a timer. | One check per chapter. |
| Medium | Connect two details, such as the number of servings and the number of guests, or a closing time and a return time. | Two checks per chapter. |
| Hard | Read a longer document and apply an exception, sequence, or change of plan. | Three checks per chapter. |

The handwritten comparison has one, two, and three body paragraphs, following the current letter convention. A short table may communicate a printed schedule better than three paragraphs. Use the gallery’s lengths as examples while deciding format-specific limits. Useful question patterns include “Does this apply to your building?”, “Which step comes next?”, “What did the office approve, and what must you still do?”, and “What changes if you arrive after the deadline?” At the first unlock, favor familiar language for the condition that determines the answer. [Difficulty budgets](../src/story-difficulty.ts) · [Existing format rules](../src/reading-format.ts)

## Proposed vocabulary allowance

For a three-chapter Medium Article, start the discussion at **four distinct out-of-range characters across the story**, with a possible fifth when it enables a necessary term. Choose specific words before drafting, identify each unfamiliar character, and reuse the terms naturally across chapters. Seeing 土豆 three times costs two character slots if both are unfamiliar. Approval of 土豆 would authorize that word in this story. Other compounds containing 土 or 豆 still need their own eligibility check and dictionary sense.

The proposal counts these characters **within** the existing Medium focus budget of seven for three chapters. The current generator already plans near-future introductions and verifies chapter assignments. The spec needs to define how topic words share those slots, especially when a word is several bands ahead or contains an unlisted character. Give approved words reliable pinyin, contextual definitions and audio. Decide separately how they affect HSK credit. [Story levels](story-levels.md) · [Chapter verification](catalog-chapter-verification.md)

### Evidence at the chosen unlock

For each of 24 candidate subjects, take the four terms listed below and count distinct Han characters absent from the cumulative sub-level rows. The middle columns show how many subjects fit each allowance. The last column counts distinct missing characters across the **full Chinese text** of the pancake prototype, including headings and signatures. [Sub-level data](../data/story-sublevels.json)

| Level | Familiar characters | 0 extra | Up to 3 | Up to 4 | Up to 5 | Missing in full prototype |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2.2, earlier proposal | 427 | 1 | 10 | 15 | 23 | 55 |
| **2.5, chosen unlock** | **509** | **3** | **14** | **19** | **24** | **48** |
| 2.9 | 618 | 3 | 15 | 20 | 24 | 39 |
| 4.9 | 1,710 | 20 | 24 | 24 | 24 | 5 |

At 2.5, four extra characters bring the core terms of 19 subjects within reach. Full sentences, formal wording, word senses, and three connected documents add demands beyond those four terms. The 48-character gap in the example shows the size of that difference. Test launch variety by generating and verifying complete stories. For example, retain potatoes and pan-frying as planned vocabulary, simplify the gate notice, and have Mum ask the learner to save two pancakes for Grandpa.

<details>
<summary>The 24 subject samples used in the estimate</summary>

| Subject | Sample terms |
| --- | --- |
| Breakfast shopping | 鸡蛋、牛奶、商店、价钱 |
| School pickup | 放学、校门、家长、接孩子 |
| Family train trip | 火车票、车站、上车、时间 |
| Restaurant booking | 订桌、人数、菜单、晚餐 |
| Library return | 借书、还书、日期、图书馆 |
| Apartment water outage | 停水、住户、楼、水龙头 |
| Community dinner | 邻居、活动室、厨房、报名 |
| Clinic appointment | 预约、门诊、挂号、楼层 |
| Parcel pickup | 快递、取件码、柜子、包裹 |
| Potato pancakes | 土豆、煎、饼、面粉 |
| Street detour | 施工、封路、路口、绕行 |
| Waste collection | 垃圾、分类、投放、回收 |
| Lost property | 失物、招领、领取、服务台 |
| Building repair | 报修、漏水、维修、上门 |
| Pharmacy pickup | 药店、处方、取药、药师 |
| Rent and utilities | 房租、水费、电费、缴费 |
| Residence registration | 居住、登记、证件、地址 |
| Museum visit | 门票、展览、入口、开放 |
| Supermarket refund | 小票、退款、商品、服务台 |
| Bike hire | 租车、押金、还车、车锁 |
| Hospital examination visit | 检查、报到、候诊、取报告 |
| Community volunteering | 志愿者、报名、集合、分组 |
| Fire drill | 消防、演习、疏散、出口 |
| Recycling bulky furniture | 旧家具、预约、搬运、回收 |

</details>

## Possible introduction into the app

1. **Agree on the 2.5 gate across entry points.** The existing progression starts notices at 0.0, replaces them with letters at 0.5, then adds recipes and news. The current document picker draws from the eligible types. Reconcile the new rule with the progression cards, Create flow, server-side generation, admin catalog and batch generation, and existing shared stories. [Current reading types](reading-types.md) · [Milestones and document selection](../src/reading-types.ts)
2. **Plan the errand before writing the chapters.** Record the goal, the sequence of documents, the facts carried forward, and the decision each chapter asks the reader to make. Choose document purpose, paper style, writer, and vocabulary together. Preserve these choices when repairing a chapter. Verify times, names, quantities, locations, and answer evidence across the completed story.
3. **Try the shared reader with representative stories.** Start with a shopping or family errand, a residential notice, and an appointment or office reply. Generate candidates at 2.5 with the actual validator. Check whether each has a plausible reason for every document, readable Chinese within budget, and questions answerable from the situation and text. Verify dictionary interaction on every paper treatment, including narrow screens.
4. **Use the results to set the launch catalog.** Select subjects that produce enough distinct, natural stories at 2.5. As the familiar pool grows, revisit those same subjects with more realistic wording, longer letters and exceptions, alongside adding new subjects.

## Decisions for the grilling session

- **Eligibility and existing content.** The generation boundary is settled at 2.5. Which score drives the learner-facing unlock when displayed progress is capped at a milestone? How should the shelf, existing links, in-progress stories, guests, and old catalog entries below 2.5 behave? What does a learner see before the unlock? [Milestone decision](adr/0004-gate-displayed-hsk-progress-on-milestone-tests.md)
- **Launch formats.** Which handwritten and printed document purposes ship first? Do short news reports keep a role? Should the learner-facing label stay “Article” or become “Everyday Chinese”?
- **Vocabulary accounting.** Is “out of range” relative to the familiar sub-level, the planned lookahead, or the whole-band ceiling? Who authorizes a fifth character, and under what condition? How do caps scale with difficulty and session length? How are approved words exposed, verified, reused, and credited?
- **Story contract.** What must generation store about document structure, writer and appearance, shared facts, and question evidence? When one chapter fails, what is rechecked in later chapters? How should a one-chapter task and longer sessions satisfy the same coherence rule?
- **Release evidence.** Which complete level-2.5 stories will demonstrate enough variety? What would count as excessive lookup burden, an answer given away in English, inaccessible handwriting, or a chapter that works even if the learner skips the document?
