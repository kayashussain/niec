# What the best agent and partner portals do (research, 10 Dec 2026)

Public pages only (no logins, no forms). Adds to AGENT-PORTAL-BENCHMARK.md and SIC-REFERENCE.md. Vendor pages are marketing:
treat their claims as claims.

## 1. Portals and their standout features

| Portal | Standout features (public pages) | Source |
|---|---|---|
| ApplyBoard | Dashboard with Tasks, Applications, Accepted, Rejected, Students; Business Insights (processing times, revenue); Elevate status earned over a rolling 12 months of students reaching "Ready for Visa", with higher commission and priority service; vetting before full access (about 24% of sign ups never get access); ongoing sanctions, watchlist and registration checks; graded actions: guidance, warning, enhanced monitoring, suspension, termination | [Dashboard help](https://assist.applyboard.com/hc/en-us/articles/36549486152077-Recruiters-Navigating-your-Recruitment-Partner-Dashboard), [Elevate](https://www.applyboard.com/elevate-partner), [How ApplyBoard monitors partners](https://www.applyboard.com/applyinsights-article/applyboard-monitors-our-partner-network) |
| Adventus.io | Commission directory per institution, revenue calculator, Promotions Hub (search by destination, check eligibility), 24 hour lodgement promise, Document Manager to cut rejections, Regional Manager and helpdesk, destination and application training | [Recruiters](https://adventus.io/recruiters-2/), [Promotions Hub](https://blog.adventus.io/introducing-the-promotions-hub), [Training](https://adventus.io/recruiters/application-support-training/) |
| KC Overseas | Eligibility filter that shows only courses a student qualifies for; one application for several programmes; white label branding for the partner | [KC recruiter page](https://studies-overseas.com/partners/study-abroad-recruiter) |
| Leverage Edu | Service promise on its partner portal ("1-1-1": to the university in a day, decision in a week) with a wallet credit to the partner when it is late | [PIE News](https://thepienews.com/leverage-announces-new-initiatives-for-students-partners/) |
| Study Group | "Manage my applications" with outstanding actions; upload any time with an automatic receipt; support tickets inside the portal; e-learning and a guidance library | [Agent portal](https://www.studygroup.com/blog/innovating-to-create-an-industry-leading-agent-portal), [Enhanced support](https://www.studygroup.com/blog/study-group-innovates-to-provide-enhanced-support-for-education-consultants) |
| INTO | Pipeline view, resume a saved application, upload missing documents to an active application, course search | [Agent training PDF](https://media.intostudy.com/image/upload/v1705403211/RO%20ELearning%20Videos/AAP/PartnerPortal_Agent_Training.pdf) |
| Kaplan | A separate commission platform: statements and bank details | [Commission platform guide](https://downloads.kaplanpathways.com/downloads/kaplan-commission-platform-quick-training-guide) |
| StudyLink / Flywire | One login, many institutions; "Latest News" on the dashboard; one admin user over several agent logins; import and export | [Flywire agent platform](https://flywire.com/industries/education/agent-platform) |
| University portals (York, Exeter, connectUC) | "More information required" status that says what is needed; status history per application | [York](https://york.ac.uk/study/international/agents-area), [connectUC](https://www.canterbury.ac.nz/study/getting-started/getting-started-for-international-students/agent-toolkit/connectuc-agent-portal) |
| Study Info Centre | Payment ledger, invoice based release requests with status and receipt, announcements, notification switches (see SIC-REFERENCE.md) | SIC-REFERENCE.md |
| PartnerStack | Earnings in one table with a Status column (pending, paid, withdrawn); lifetime earned shown small at the top; payout box at the top of the page; announcement banner | [Portal redesign](https://partnerstack.com/articles/partner-portal-redesign) |
| Impartner | Partner health score from performance, training, portal logins and contact frequency; scorecards the partner and partner manager both see; tiering | [Health score](https://impartner.com/glossary/what-is-a-partner-health-score/), [Scorecards](https://impartner.com/resources/blog/how-to-create-a-partner-scorecard) |
| Salesforce PRM | Partner scorecard; a separate channel manager dashboard; flag partners who need help | [Partner performance](https://www.salesforce.com/sales/partner-relationship-management/partner-performance-management/) |
| Crossbeam | Finds overlap between partners' records without sharing raw data | [Account mapping](https://www.crossbeam.com/lp/account-mapping-software) |
| UK Agent Quality Framework | Selection, due diligence, contracting, training, reviews and renewal across the agent's contract; certified counsellor training | [UKCISA](https://www.ukcisa.org.uk/news/agent-quality-framework-resources/), [Surrey AQF pledge](https://www.surrey.ac.uk/sites/default/files/2025-06/AQF-pledge.pdf) |
| Nielsen Norman Group | Operational dashboards are for action now; status trackers ("pull") work best with updates ("push"); indicators only where a user would miss them | [Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/), [Indicators and notifications](https://nngroup.com/articles/indicators-validations-notifications), [Visibility of status](https://nngroup.com/articles/visibility-system-status) |

Not found on public pages: Crizac, Shorelight, Route2Uni, Studyportals and Navitas publish no portal features; Baymard has no B2B
portal guidance (its work is on shops).

## 2. Best ideas for our agent portal (most valuable first)

1. **Earnings as one statement with a status per student**
   - What: one table per intake: student, university, the agent's share, and a status (Expected, Confirmed by NIEC, Requested,
     Paid) with the payment request, its invoice, NIEC's receipt and comment on the same row. Total earned at the top, small.
   - Why: agents stop phoning to ask "when do we get paid"; NIEC answers once, in writing. PartnerStack, SIC and Kaplan all do this.
   - Effort: medium. Stored data: yes (status and receipt per request; amounts stay what Admin confirms).
2. **Agent checks before approval (KYC) and a yearly re-check**
   - What: registration asks for the business registration certificate, the owner's ID, office address, and any counsellor
     certificate; Admin ticks each as seen before approving; a reminder a year later to re-check.
   - Why: protects NIEC with its partner universities (the UK Agent Quality Framework expects due diligence). ApplyBoard refuses
     about a quarter of sign ups.
   - Effort: medium. Stored data: yes (files and ticks on the request).
3. **"Waiting on you" counts on the pipeline**
   - What: on the agent's Dashboard, under each step, how many students wait on the agent (an open NIEC task, a missing document
     type), red only when above zero; a click lists them.
   - Why: the agent's first question is "what must I do today". Adventus and Study Group lead with it.
   - Effort: small. Stored data: no (from tasks and documents already saved).
4. **Upload receipt and what is still missing**
   - What: each upload shows "Received by NIEC, 10 Dec 14:02, by Name"; the card's fixed document types (answer 34) show which are
     still empty for the student's stage.
   - Why: ends "did you get the passport?" messages. Study Group sends an automatic receipt.
   - Effort: small. Stored data: no (the upload already has a date and person).
5. **NIEC's own response time, shown honestly**
   - What: each request shows "Sent 2 days ago, waiting on NIEC" or "Answered in 5 hours"; Admin sees the slowest first.
   - Why: agents trust a partner that shows its speed (Adventus 24 hours, Leverage Edu "1-1-1"). It also makes NIEC faster.
   - Effort: small. Stored data: no (the dates are saved).
6. **Status history per application**
   - What: a short line of saved events with dates (Applied, Offer, Payment, CAS, Visa), newest first, plus a bell entry when one
     is added.
   - Why: a status tracker the agent can pull, with a push when it changes (NN/g). Only recorded events count (decision 2).
   - Effort: small. Stored data: no.
7. **Announcements and intake deadlines**
   - What: Admin posts short notices (a university closing an intake, a scholarship, a holiday) shown on the agent's Today and in
     the bell until read.
   - Why: replaces WhatsApp broadcasts (StudyLink, SIC, Adventus' Promotions Hub).
   - Effort: small to medium. Stored data: yes (the notices and who has read them).
8. **Training and resources library**
   - What: guides, university brochures, the UK visa checklist, short videos, each marked new; optional "read" tick per team member.
   - Why: fewer weak applications and repeated questions (Study Group, Adventus, ApplyBoard).
   - Effort: medium. Stored data: yes (files).
9. **Eligibility filter on course search**
   - What: enter the student's qualification, grade and English score; Universities shows the courses whose entry rules fit.
   - Why: fewer refused applications (KC Overseas, SIC). Needs entry rules per course, which we only partly hold.
   - Effort: large. Stored data: yes.

## 3. Best ideas for Business Development (account managers)

1. **Agent health list**
   - What: one row per agent: last login, students added in 30 and 90 days, applications, payments, visas (saved events only),
     visa refusals, open requests and their age, last contact by BD. Sorted with the agents needing attention first.
   - Why: BD sees in one minute who is slipping (Impartner health score, Salesforce channel manager view).
   - Effort: medium. Stored data: no, except "last contact" (from BD's notes).
2. **Quiet agent alerts on BD's Today**
   - What: "No login for 30 days", "No new student for 60 days", "Request unanswered for 3 days". A line to act on, never an
     automatic message or task.
   - Why: catches agents before they move to a rival aggregator.
   - Effort: small (after 1). Stored data: no.
3. **Agent onboarding checklist**
   - What: per new agent: checks done, agreement signed, commission share set, first training, first student, first application.
     BD ticks each; the list shows how long each agent has been stuck.
   - Why: most agents that never send a student stall in the first month. Matches the AQF steps.
   - Effort: medium. Stored data: yes (ticks with date and person).
4. **Contact log on each agent**
   - What: calls, visits and meetings as dated notes with the next step and its date.
   - Why: any BD member can pick up an agent; feeds "last contact" in idea 1.
   - Effort: small. Stored data: yes.
5. **Quality signals and graded actions**
   - What: per agent: withdrawal rate, visa refusal rate, documents sent back, duplicate students. Actions recorded by BD in steps
     (guidance, warning, closer watch, Admin pauses the login), as ApplyBoard does.
   - Why: one bad agent can harm NIEC's standing with its universities.
   - Effort: medium. Stored data: yes (the action notes).
6. **Duplicate student check**
   - What: an agent's new student whose passport number, phone or email matches an existing student is flagged to Admin before it
     counts; Admin decides who owns it.
   - Why: stops two agents (or an agent and a branch) claiming one student and commission disputes. Crossbeam's overlap idea.
   - Effort: medium. Stored data: no (a flag on the request).
7. **Intake review report (QBR) per agent**
   - What: one printable page per agent per intake: pipeline, conversion, refusals, earnings, open issues, targets.
   - Why: makes the BD call with the agent's owner short and factual.
   - Effort: medium. Stored data: no.
8. **Targets and internal leaderboard**
   - What: a target per agent per intake (students to visa), progress shown to BD and Admin, and to that agent's owner for its own
     figure only.
   - Why: gives the conversation a goal. Effort: medium. Stored data: yes (targets).
9. **Tiers decided by Admin**
   - What: Bronze, Silver, Gold suggested from 12 months of visas (ApplyBoard Elevate); Admin confirms any tier and any change of
     commission share.
   - Why: rewards good agents. Effort: large. Stored data: yes.

## 4. What not to copy

- **Automatic moves or dates:** no stage moved by an upload, an offer or a payment; no tier or commission share changed by a
  formula (decisions 2 and 3). Tiers and shares stay Admin's choice.
- **Anything written without confirmation:** no passport or CV auto-fill written straight into the student, no AI summary saved
  as a note, no automatic tasks or reminder messages sent to agents (rule of 16 Nov, answer 8).
- **Automatic payouts or wallets** (PartnerStack, Leverage Edu): payments stay requested by the agent and confirmed by Admin.
- **Student logins:** KC's white label student portal, Adventus' Student Portal and Flywire's payment links to students (decision 5).
- **NIEC's own rates or partners:** Adventus' full commission directory and revenue calculator show the institution's rate; ours
  shows only the agent's share, never NIEC's rate, the partner, or "through Apply Board" (answers 68, 70, 76).
- **Agents seeing each other:** no public leaderboard naming other agents.
- **Automatic blocklisting:** flags only; Admin decides any pause.
- **Phone apps, phone layouts and live chat widgets:** laptop only (answer 44 and the screen rule); requests and tasks already do
  the messaging.
- **AI interview practice in place of the Mock Team:** our real mock interview is already ahead.
