# Our agent portal against our partners' agent portals (10 Dec 2026)

The owner asked (10 Dec 2026): log in to our B2B partners' portals, where NIEC itself is the agent, see what they give an agent, and
make our agent portal better than any of them. Read only: logged in with the logins saved on Partners, looked, took screenshots
(kept out of the repository: they hold real students), changed nothing. Route2Uni (Real Dreams), Adventus and Apply Board have
logins; Nissus, Awarded Edu and The Official Representative have none saved (skipped, the owner's choice).

## What each gives its agent

| | Route2Uni | Adventus | Apply Board | Ours (branch claude/b-bd-agents) |
|---|---|---|---|---|
| Home | Tiles (students, applications, offers, visas) with change this month; the application journey as a line with % per step | Pipeline: Submitted, Lodged, Offers, Accepted, Visa lodged, Visa granted, each with its **"needs action" count** under it (Info requested, Awaiting acceptance, Awaiting lodgement) | Tasks, applications, accepted, rejected, students; **tasks by intake and priority** | Tiles; requests waiting / answered; offers and visas lately |
| What the agent must do | (notes) | **Priority Tasks**: student, status, "Upload SOP", "Emergency contact details", with the date | **Task management**: High, Medium, Low per intake | Nothing: the agent only sends requests to NIEC |
| Contact | | **Account manager** card (name, phone, email), technical support, training | **Account manager**, live chat, WhatsApp, knowledge base | None |
| Students list | Search, filters (nationality, university, intake, status, stage, dates), **Export CSV**, "2 Applications" per student, New / Updated marks | All / **My Students / Unassigned** (a team member's own), Import leads | | Search and intake only |
| A student | (opens the applications) | Overview with **profile completed %**, Tasks, Saved courses, **Documents**, Applications, Timeline | | Stage, applications, requests, notes |
| Add student | **4 steps: University & course, Student details, Documents, Review** | Add student, then shortlist and apply | Add new student | One form (details only) |
| Applications | **Per application**: offer, conditional documents, interview, payment, CAS, visa, final status (CRM page, Export CSV) | Application stages menu | Paid, final offers, visas per intake | One university and course per row |
| Courses | Universities and 1,188 courses: fees, scholarships, intake, **deadline passed** | Course search with fee, duration, intake, turnaround | Programs | Universities (our approved pages, with start months and Open for applications) |
| Money | | Estimate commission (Help) | **Commission balance** and "Request withdrawal" | Commission rates (owner only, our share of NIEC's) |
| Interview | | AI interview practice | UK credibility practice (AI) | **A real mock interview with NIEC's Mock Team** (Booking) |
| Team | | Teams | | My team (owner adds staff) |
| Alerts | Bell (56) | Bell, messages | 334 important updates | None for the agent |

## Where ours is already ahead
- A real mock interview with NIEC's Mock Team, booked for one of the agent's students (the others offer AI practice only).
- The agent's own commission per university, already its share (80% of 15% = 12%), and nothing of NIEC's rate or partner shown.
- Team members never see the commission or the agreement (the server refuses them, not only the menu).

## What they have that ours lacks (proposals, each for the owner to choose)
1. **"What NIEC needs from you"** on the agent's Today: NIEC (Admin, the Application Team) asks the agent for something on a student
   (a document, a detail); the agent answers or uploads, and NIEC sees it. Like Adventus' Priority Tasks and Apply Board's tasks.
2. **Your contact at NIEC**: a card with the person NIEC names for the agent (name, phone, email, WhatsApp), set by Admin on the agent.
3. **The journey line with needs-action counts** on the agent's Dashboard: Application, Offer, Payment, CAS, Visa, each with how many
   wait on the agent (Route2Uni's journey plus Adventus' red counts). Counts from saved events only (decision 2).
4. **Documents on the agent's student**: the agent uploads the student's documents into the card's fixed document types (answer 34);
   NIEC's teams see them on the card. Add student gets the steps Student details, Course, Documents, Review.
5. **Each application in its own row** on the agent's student and in All Students (university, course, offer, payment, CAS, visa),
   with filters (stage, university, intake) and Export.
6. **Notifications for the agent**: the bell counts what changed on its students (offer, CAS, visa, an answer from NIEC).
7. **My students / Unassigned** for the agent's team: each student given to one team member; a member sees its own first.

## Study Info Centre (agentsic.com), looked at on the owner's computer (10 Dec 2026)

The full reference is SIC-REFERENCE.md (read only, by the owner's other Claude account; NIEC has no students there yet). What it has
that ours already matches since answer 80: Ctrl K search, the account manager with Call and Email, the agent's own team, the
commission table by intake, the agreement to download, Add student in steps. What it adds:
- **A payment ledger**: commission earned per student, payouts, invoice-based release requests with status and receipt.
- **A public intake link** (QR code, website embed) bringing the agent's own leads in as Inquiry students.
- **Passport and CV auto-fill** on Add student.
- **Lost students by reason** (Visa refusal, Withdraw, Loss) and **Applications as their own list** with an application number.
- **Course search by the student's profile** (qualification, grades, English test) with Compare.
- **A Certificate of Representation** the agent can show its students, and the signed agreement's status.
- **Login devices** for the agent's own logins, **notification switches** per email type, **Download** of the commission table.
